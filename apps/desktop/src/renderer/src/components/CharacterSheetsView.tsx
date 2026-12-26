import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { CharacterSheet, DiceKind, MediaItem, PdfFormField, SheetField, SheetFieldKind, SheetTableColumn, SheetTableColumnKind, SheetTableRow, SimpleSheetData, SpreadsheetSheetData } from '@atlas/core'
import { cellRefName, displayCellValue, evaluateSheet, evaluateSheetFormula, formatSheetNumber, localizedSheetTemplates, SHEET_TEMPLATES, sheetFieldNumericValue, spreadsheetBounds, spreadsheetMergeMap, templateAppliesToCardType, templateCardTypeNames } from '@atlas/core/browser'
import { translateError } from '@atlas/core/locales'
import { safeCall } from '../lib/safeApi'
import { useLocale, useT } from '../store/locale'
import { useWorkspace } from '../store/workspace'
import { ConfirmDialog } from './ConfirmDialog'
import { PdfViewer } from './PdfViewer'
import { SheetEditor } from './SheetEditor'

/**
 * Fichas de personagem (0.4.1, revista na 0.4.2): seção própria na barra
 * lateral. A ficha BASE (modelo pronto ou importada de fora) não é
 * editada direto — no card de personagem, "Escolher ficha" cria uma
 * CÓPIA com o nome do card, vinculada a ele, e é a cópia que se edita.
 * A ficha simples é montada como uma parte de card: seções com campos
 * de rótulo + valor, com adicionar/remover campos e seções. A planilha
 * só existe importada de um .xlsx (não há mais "Planilha em branco").
 */

function kindLabel(t: ReturnType<typeof useT>, kind: string): string {
  if (kind === 'simples') return t('sheets.kind.simples')
  if (kind === 'planilha') return t('sheets.kind.planilha')
  if (kind === 'pdf') return t('sheets.kind.pdf')
  return kind
}

/** Tipos de campo da ficha simples (0.4.2) — o que o "+ Campo" oferece. */
const FIELD_KINDS: { kind: SheetFieldKind; labelKey: string; hintKey: string }[] = [
  { kind: 'text', labelKey: 'sheets.fieldKind.text.label', hintKey: 'sheets.fieldKind.text.hint' },
  { kind: 'notes', labelKey: 'sheets.fieldKind.notes.label', hintKey: 'sheets.fieldKind.notes.hint' },
  { kind: 'dots', labelKey: 'sheets.fieldKind.dots.label', hintKey: 'sheets.fieldKind.dots.hint' },
  { kind: 'number', labelKey: 'sheets.fieldKind.number.label', hintKey: 'sheets.fieldKind.number.hint' },
  { kind: 'date', labelKey: 'sheets.fieldKind.date.label', hintKey: 'sheets.fieldKind.date.hint' },
  { kind: 'checkbox', labelKey: 'sheets.fieldKind.checkbox.label', hintKey: 'sheets.fieldKind.checkbox.hint' },
  { kind: 'select', labelKey: 'sheets.fieldKind.select.label', hintKey: 'sheets.fieldKind.select.hint' },
  { kind: 'resource', labelKey: 'sheets.fieldKind.resource.label', hintKey: 'sheets.fieldKind.resource.hint' },
  { kind: 'uses', labelKey: 'sheets.fieldKind.uses.label', hintKey: 'sheets.fieldKind.uses.hint' },
  { kind: 'table', labelKey: 'sheets.fieldKind.table.label', hintKey: 'sheets.fieldKind.table.hint' },
  { kind: 'calculated', labelKey: 'sheets.fieldKind.calculated.label', hintKey: 'sheets.fieldKind.calculated.hint' },
]

/** Dados do botão de rolar da ficha (0.6.56). */
const ROLL_DICE: Exclude<DiceKind, 'especial'>[] = ['d20', 'd12', 'd10', 'd8', 'd6', 'd4', 'd100']

function fieldKindLabel(t: ReturnType<typeof useT>, kind: SheetFieldKind): string {
  return t(FIELD_KINDS.find((k) => k.kind === kind)?.labelKey ?? 'sheets.fieldKind.text.label')
}

/** Bolinhas clicáveis: `value` é o nº de bolinhas marcadas, em texto. */
function DotsInput({ field, onChange }: { field: SheetField; onChange: (value: string) => void }) {
  const t = useT()
  const total = field.dots ?? 5
  // Se a quantidade diminuiu depois de marcar, mostra no máximo o total.
  const marked = Math.min(Number(field.value) || 0, total)
  return (
    <span className="flex min-w-0 flex-1 items-center gap-1" role="group" aria-label={t('sheets.simple.dotsGroupAria', { label: field.label, marked, total })}>
      {Array.from({ length: total }, (_, i) => (
        <button
          key={i}
          type="button"
          className="text-xl leading-none text-accent"
          onClick={() => onChange(String(marked === i + 1 ? 0 : i + 1))}
          aria-label={`${t(i + 1 === 1 ? 'sheets.simple.dot.one' : 'sheets.simple.dot.other', { label: field.label, n: i + 1 })}${marked === i + 1 ? t('sheets.simple.dot.marked') : ''}`}
        >
          {i < marked ? '●' : '○'}
        </button>
      ))}
      <span className="ml-1 text-xs text-muted">
        {marked}/{total}
      </span>
    </span>
  )
}

/**
 * Recurso atual/máximo (0.6.54): PV, PM, Sanidade… Botões − e +
 * (o − gasta o temporário primeiro, como na mesa), atual/máximo/
 * temporário editáveis e barrinha de quanto resta.
 */
function ResourceInput({ field, onChange }: { field: SheetField; onChange: (patch: Partial<SheetField>) => void }) {
  const t = useT()
  const max = field.max ?? 10
  const temp = field.temp ?? 0
  const current = field.value === '' ? 0 : Number(field.value) || 0
  const pct = max > 0 ? Math.max(0, Math.min(100, (current / max) * 100)) : 0
  const minus = () => {
    if (temp > 0) onChange({ temp: temp - 1 })
    else onChange({ value: String(current - 1) })
  }
  const plus = () => onChange({ value: String(max > 0 ? Math.min(max, current + 1) : current + 1) })
  const num = (v: string) => Math.max(0, Math.min(9999, Math.floor(Number(v) || 0)))
  return (
    <span className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
      <button type="button" className="rounded border border-line px-2.5 py-1 text-base leading-none" onClick={minus} aria-label={t('sheets.simple.resource.minusAria', { label: field.label })}>
        −
      </button>
      <input
        type="number"
        className="w-20 rounded bg-raised px-2 py-1.5 text-center text-base font-medium outline-none"
        value={field.value}
        onChange={(e) => onChange({ value: e.target.value })}
        placeholder="0"
        aria-label={t('sheets.simple.resource.currentAria', { label: field.label })}
      />
      <span className="text-muted">/</span>
      <input
        type="number"
        min={0}
        className="w-20 rounded bg-raised px-2 py-1.5 text-center outline-none"
        value={max}
        onChange={(e) => onChange({ max: num(e.target.value) })}
        aria-label={t('sheets.simple.resource.maxAria', { label: field.label })}
      />
      <button type="button" className="rounded border border-line px-2.5 py-1 text-base leading-none" onClick={plus} aria-label={t('sheets.simple.resource.plusAria', { label: field.label })}>
        +
      </button>
      <label className="flex items-center gap-1 text-xs text-muted">
        {t('sheets.simple.resource.tempLabel')}
        <input
          type="number"
          min={0}
          className="w-16 rounded bg-raised px-2 py-1 text-center text-sm outline-none"
          value={temp}
          onChange={(e) => onChange({ temp: num(e.target.value) })}
          aria-label={t('sheets.simple.resource.tempAria', { label: field.label })}
        />
      </label>
      <span
        className="h-2.5 min-w-24 flex-1 overflow-hidden rounded-full bg-raised"
        role="progressbar"
        aria-label={t('sheets.simple.resource.barAria', { label: field.label, current, max })}
        aria-valuenow={current}
        aria-valuemin={0}
        aria-valuemax={max}
      >
        <span className={`block h-full rounded-full ${pct <= 25 ? 'bg-danger' : 'bg-accent'}`} style={{ width: `${pct}%` }} />
      </span>
    </span>
  )
}

/**
 * Caixinhas de uso (0.6.54): provisões, tochas, espaços de magia.
 * Clicar marca até ali (usado); clicar na última marcada desmarca.
 * "Restaurar tudo" limpa as marcas (descanso, reabastecer…).
 */
function UsesInput({ field, onChange }: { field: SheetField; onChange: (value: string) => void }) {
  const t = useT()
  const total = field.uses ?? 6
  const marked = Math.min(Number(field.value) || 0, total)
  return (
    <span className="flex min-w-0 flex-1 flex-wrap items-center gap-1" role="group" aria-label={t('sheets.simple.usesGroupAria', { label: field.label, marked, total })}>
      {Array.from({ length: total }, (_, i) => (
        <button
          key={i}
          type="button"
          className="text-xl leading-none text-accent"
          onClick={() => onChange(String(marked === i + 1 ? i : i + 1))}
          aria-label={t('sheets.simple.usesBoxAria', { label: field.label, n: i + 1 })}
          aria-pressed={i < marked}
        >
          {i < marked ? '☑' : '☐'}
        </button>
      ))}
      <span className="ml-1 text-xs text-muted">
        {marked}/{total}
      </span>
      <button
        type="button"
        className="ml-2 rounded border border-line px-2 py-1 text-xs"
        onClick={() => onChange('0')}
        aria-label={t('sheets.simple.usesRestoreAria', { label: field.label })}
      >
        {t('sheets.simple.usesRestore')}
      </button>
    </span>
  )
}

/**
 * Campo de tabela (0.6.55): linhas que a pessoa adiciona, apaga e
 * reordena (↑ ↓), colunas que ela escolhe (nome + texto/número/
 * caixinha). É a base de perícias, ataques, magias e inventário.
 */
function TableInput({ field, onChange, onRollRow }: { field: SheetField; onChange: (patch: Partial<SheetField>) => void; onRollRow?: (row: SheetTableRow) => void }) {
  const t = useT()
  const columns: SheetTableColumn[] = field.columns ?? []
  const rows: SheetTableRow[] = field.rows ?? []
  const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
  const setCell = (rowId: string, colId: string, value: string) =>
    onChange({ rows: rows.map((r) => (r.id === rowId ? { ...r, cells: { ...r.cells, [colId]: value } } : r)) })
  const moveRow = (index: number, delta: number) => {
    const target = index + delta
    if (target < 0 || target >= rows.length) return
    const next = [...rows]
    const [row] = next.splice(index, 1)
    next.splice(target, 0, row)
    onChange({ rows: next })
  }
  return (
    <span className="flex min-w-0 flex-1 flex-col gap-2">
      <span className="overflow-x-auto">
        <table className="w-full table-fixed border-collapse text-sm" aria-label={t('sheets.simple.table.aria', { label: field.label })}>
          <colgroup>
            {columns.map((col, ci) => (
              <col key={col.id} style={{ width: ci === 0 ? '34%' : `${66 / Math.max(1, columns.length - 1)}%` }} />
            ))}
            <col style={{ width: '7.5rem' }} />
          </colgroup>
          <thead>
            <tr>
              {columns.map((col) => (
                <th key={col.id} className="border border-line bg-raised px-1 py-1 text-left align-top">
                  <span className="flex items-center gap-1">
                    <input
                      className="min-w-0 flex-1 rounded bg-panel px-2 py-1 text-sm font-medium outline-none"
                      value={col.label}
                      onChange={(e) => onChange({ columns: columns.map((c) => (c.id === col.id ? { ...c, label: e.target.value } : c)) })}
                      aria-label={t('sheets.simple.table.columnLabelAria', { label: col.label })}
                    />
                    <select
                      className="rounded bg-panel px-1 py-1 text-xs outline-none"
                      value={col.kind}
                      onChange={(e) =>
                        onChange({ columns: columns.map((c) => (c.id === col.id ? { ...c, kind: e.target.value as SheetTableColumnKind } : c)) })
                      }
                      aria-label={t('sheets.simple.table.columnKindAria', { label: col.label })}
                    >
                      <option value="text">{t('sheets.simple.table.kindText')}</option>
                      <option value="number">{t('sheets.simple.table.kindNumber')}</option>
                      <option value="checkbox">{t('sheets.simple.table.kindCheckbox')}</option>
                    </select>
                    {columns.length > 1 && (
                      <button
                        type="button"
                        className="shrink-0 rounded border border-line px-1.5 py-0.5 text-xs text-danger"
                        onClick={() =>
                          onChange({
                            columns: columns.filter((c) => c.id !== col.id),
                            rows: rows.map((r) => {
                              const cells = { ...r.cells }
                              delete cells[col.id]
                              return { ...r, cells }
                            }),
                          })
                        }
                        aria-label={t('sheets.simple.table.removeColumnAria', { label: col.label })}
                      >
                        ×
                      </button>
                    )}
                  </span>
                </th>
              ))}
              <th className="w-24 border border-line bg-raised px-1 py-1" />
            </tr>
          </thead>
          <tbody>
            {rows.map((row, ri) => (
              <tr key={row.id}>
                {columns.map((col) => (
                  <td key={col.id} className="border border-line px-1 py-1">
                    {col.kind === 'checkbox' ? (
                      <input
                        type="checkbox"
                        className="mx-auto block"
                        checked={row.cells[col.id] === 'true'}
                        onChange={(e) => setCell(row.id, col.id, e.target.checked ? 'true' : 'false')}
                        aria-label={t('sheets.simple.table.cellAria', { column: col.label, n: ri + 1 })}
                      />
                    ) : (
                      <input
                        type={col.kind === 'number' ? 'number' : 'text'}
                        className="w-full min-w-0 rounded bg-raised px-2 py-1 outline-none"
                        value={row.cells[col.id] ?? ''}
                        onChange={(e) => setCell(row.id, col.id, e.target.value)}
                        aria-label={t('sheets.simple.table.cellAria', { column: col.label, n: ri + 1 })}
                      />
                    )}
                  </td>
                ))}
                <td className="border border-line px-1 py-1">
                  <span className="flex items-center gap-1">
                    <button type="button" className="rounded border border-line px-1.5 py-0.5 text-xs disabled:opacity-30" disabled={ri === 0} onClick={() => moveRow(ri, -1)} aria-label={t('sheets.simple.table.moveRowUpAria', { label: field.label, n: ri + 1 })}>
                      ↑
                    </button>
                    <button type="button" className="rounded border border-line px-1.5 py-0.5 text-xs disabled:opacity-30" disabled={ri === rows.length - 1} onClick={() => moveRow(ri, 1)} aria-label={t('sheets.simple.table.moveRowDownAria', { label: field.label, n: ri + 1 })}>
                      ↓
                    </button>
                    {field.rollDie && onRollRow && (
                      <button
                        type="button"
                        className="rounded border border-line px-1.5 py-0.5 text-xs"
                        onClick={() => onRollRow(row)}
                        aria-label={t('sheets.simple.roll.rowButtonAria', { name: row.cells[columns[0]?.id ?? ''] || field.label })}
                      >
                        🎲
                      </button>
                    )}
                    <button
                      type="button"
                      className="rounded border border-line px-1.5 py-0.5 text-xs text-danger"
                      onClick={() => onChange({ rows: rows.filter((r) => r.id !== row.id) })}
                      aria-label={t('sheets.simple.table.removeRowAria', { label: field.label, n: ri + 1 })}
                    >
                      ×
                    </button>
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </span>
      <span className="flex gap-2">
        <button
          type="button"
          className="rounded border border-line px-2.5 py-1 text-xs"
          onClick={() => onChange({ rows: [...rows, { id: newId(), cells: Object.fromEntries(columns.map((c) => [c.id, c.kind === 'checkbox' ? 'false' : ''])) }] })}
        >
          {t('sheets.simple.table.addRow')}
        </button>
        {columns.length < 8 && (
          <button
            type="button"
            className="rounded border border-line px-2.5 py-1 text-xs"
            onClick={() => onChange({ columns: [...columns, { id: newId(), label: t('sheets.simple.table.newColumnLabel'), kind: 'text' }] })}
          >
            {t('sheets.simple.table.addColumn')}
          </button>
        )}
      </span>
    </span>
  )
}

/* ---------------- editor da ficha simples ---------------- */

function SimpleSheetEditor({ sheet }: { sheet: CharacterSheet }) {
  const t = useT()
  const locale = useLocale((s) => s.locale)
  const initial = (sheet.data as SimpleSheetData).sections ?? []
  const [sections, setSections] = useState(initial)
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [addingTo, setAddingTo] = useState<number | null>(null)
  const [newFieldLabel, setNewFieldLabel] = useState('')
  const [newFieldKind, setNewFieldKind] = useState<SheetFieldKind>('text')
  const [newFieldDots, setNewFieldDots] = useState(5)
  const [newFieldOptions, setNewFieldOptions] = useState('')
  const [newFieldMax, setNewFieldMax] = useState(10)
  const [newFieldUses, setNewFieldUses] = useState(6)
  const [newFieldFormula, setNewFieldFormula] = useState('')
  const [rollResult, setRollResult] = useState<{ key: string; text: string } | null>(null)
  const timerRef = useRef<number | undefined>(undefined)
  const sheetIdRef = useRef(sheet.id)

  // Trocar de ficha recarrega as seções.
  useEffect(() => {
    if (sheetIdRef.current !== sheet.id) {
      sheetIdRef.current = sheet.id
      setSections((sheet.data as SimpleSheetData).sections ?? [])
      setAddingTo(null)
    }
  }, [sheet.id, sheet.data])

  const scheduleSave = useCallback(
    (next: SimpleSheetData['sections']) => {
      window.clearTimeout(timerRef.current)
      setSaveState('saving')
      timerRef.current = window.setTimeout(() => {
        void (async () => {
          try {
            await safeCall(t('sheets.simple.saveError'), () => window.atlas.fichas.update(sheet.id, { data: { sections: next } }))
            setSaveState('saved')
          } catch {
            setSaveState('error')
          }
        })()
      }, 700)
    },
    [sheet.id],
  )

  const setNext = (next: SimpleSheetData['sections']) => {
    setSections(next)
    scheduleSave(next)
  }

  const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`

  const allFields = sections.flatMap((s) => s.fields)

  /**
   * Rolar da ficha (0.6.56): o dado configurado no campo, com o valor
   * dele (ou da coluna de bônus da linha) somado, usando os dados da
   * Mesa — a jogada entra no histórico com o nome da ficha e do campo.
   */
  const rollFromSheet = async (key: string, field: SheetField, bonus: number, label: string) => {
    if (!field.rollDie) return
    const modifier = Math.max(-100, Math.min(100, Math.floor(bonus) || 0))
    try {
      const roll = await safeCall(t('sheets.simple.roll.error'), () =>
        window.atlas.dice.roll({
          worldId: sheet.worldId,
          selection: [{ kind: field.rollDie!, count: 1 }],
          modifier,
          label: `${sheet.name}: ${label}`,
        }),
      )
      const face = roll.items[0]?.value ?? 0
      const text =
        modifier === 0
          ? t('sheets.simple.roll.resultNoBonus', { die: field.rollDie, total: roll.total ?? face })
          : t('sheets.simple.roll.result', {
              die: field.rollDie,
              face,
              bonus: modifier > 0 ? `+ ${modifier}` : `− ${Math.abs(modifier)}`,
              total: roll.total ?? face + modifier,
            })
      setRollResult({ key, text })
    } catch {
      setRollResult(null)
    }
  }

  const updateField = (si: number, fi: number, patch: Partial<SheetField>) => {
    const next = sections.map((s, i) => (i === si ? { ...s, fields: s.fields.map((f, j) => (j === fi ? { ...f, ...patch } : f)) } : s))
    setNext(next)
  }

  const addField = (si: number) => {
    if (!newFieldLabel.trim()) return
    const field: SheetField = { id: newId(), label: newFieldLabel.trim(), kind: newFieldKind, value: '' }
    if (newFieldKind === 'dots') field.dots = Math.max(1, Math.min(10, newFieldDots))
    if (newFieldKind === 'resource') {
      field.max = Math.max(0, Math.min(9999, newFieldMax))
      field.temp = 0
      field.value = String(field.max)
    }
    if (newFieldKind === 'calculated') field.formula = newFieldFormula.trim()
    if (newFieldKind === 'table') {
      const nameCol = { id: newId(), label: t('sheets.simple.table.defaultNameColumn'), kind: 'text' as SheetTableColumnKind }
      const valueCol = { id: newId(), label: t('sheets.simple.table.defaultValueColumn'), kind: 'number' as SheetTableColumnKind }
      field.columns = [nameCol, valueCol]
      field.rows = [{ id: newId(), cells: { [nameCol.id]: '', [valueCol.id]: '' } }]
    }
    if (newFieldKind === 'uses') {
      field.uses = Math.max(1, Math.min(60, newFieldUses))
      field.value = '0'
    }
    if (newFieldKind === 'select') {
      field.options = newFieldOptions
        .split(',')
        .map((o) => o.trim())
        .filter((o) => o !== '')
        .slice(0, 20)
    }
    const next = sections.map((s, i) => (i === si ? { ...s, fields: [...s.fields, field] } : s))
    setNext(next)
    setNewFieldLabel('')
    setNewFieldOptions('')
    setNewFieldFormula('')
    setAddingTo(null)
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-xs text-muted">
        {saveState === 'saving' ? t('common.save.saving') : saveState === 'saved' ? t('sheets.saved') : saveState === 'error' ? t('sheets.simple.notSaved') : t('sheets.simple.autosaveHint')}
      </p>
      {sections.map((section, si) => (
        <section key={section.id} className="flex flex-col gap-2 rounded-xl border border-line bg-panel p-4" aria-label={t('sheets.simple.sectionAria', { title: section.title })}>
          <div className="flex items-center gap-2">
            <input
              className="min-w-0 flex-1 rounded bg-raised px-3 py-1.5 font-serif text-lg outline-none"
              value={section.title}
              onChange={(e) => {
                const next = sections.map((s, i) => (i === si ? { ...s, title: e.target.value } : s))
                setNext(next)
              }}
              aria-label={t('sheets.simple.sectionTitleAria')}
            />
            <button
              className="shrink-0 rounded border border-line px-2 py-1 text-xs text-danger"
              onClick={() => setNext(sections.filter((_, i) => i !== si))}
              aria-label={t('sheets.simple.removeSectionAria', { title: section.title })}
            >
              {t('sheets.simple.removeSection')}
            </button>
          </div>
          {section.fields.map((field, fi) => {
            const kind: SheetFieldKind = field.kind ?? 'text'
            return (
              <div key={field.id} className="flex flex-col gap-1">
                <div className="flex items-center gap-2">
                  <input
                    className="w-44 shrink-0 rounded bg-raised px-3 py-2 text-sm outline-none"
                    value={field.label}
                    onChange={(e) => updateField(si, fi, { label: e.target.value })}
                    placeholder={t('sheets.simple.fieldLabelPlaceholder')}
                    aria-label={t('sheets.simple.fieldLabelAria')}
                  />
                  {kind === 'notes' ? (
                    <textarea
                      spellCheck
                      lang={locale}
                      className="min-w-0 flex-1 resize-y rounded bg-raised px-3 py-2 text-sm outline-none"
                      rows={4}
                      value={field.value}
                      onChange={(e) => updateField(si, fi, { value: e.target.value })}
                      placeholder={t('sheets.simple.notesPlaceholder')}
                      aria-label={t('sheets.simple.notesAria', { label: field.label || t('sheets.simple.unnamedField') })}
                    />
                  ) : kind === 'dots' ? (
                    <DotsInput field={field} onChange={(value) => updateField(si, fi, { value })} />
                  ) : kind === 'resource' ? (
                    <ResourceInput field={field} onChange={(patch) => updateField(si, fi, patch)} />
                  ) : kind === 'uses' ? (
                    <UsesInput field={field} onChange={(value) => updateField(si, fi, { value })} />
                  ) : kind === 'table' ? (
                    <TableInput
                      field={field}
                      onChange={(patch) => updateField(si, fi, patch)}
                      onRollRow={(row) => {
                        const bonusCol = (field.columns ?? []).find((c) => c.id === field.rollBonusColumnId)
                        const bonus = bonusCol ? Number(String(row.cells[bonusCol.id] ?? '').replace(',', '.')) || 0 : 0
                        const name = row.cells[(field.columns ?? [])[0]?.id ?? ''] || field.label
                        void rollFromSheet(`${field.id}:${row.id}`, field, bonus, name)
                      }}
                    />
                  ) : kind === 'calculated' ? (
                    <span className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                      {(() => {
                        const result = evaluateSheetFormula(field.formula ?? '', allFields)
                        return (
                          <>
                            <span className="min-w-16 rounded bg-raised px-3 py-2 text-center text-lg font-semibold" aria-label={field.label}>
                              {result.value !== null ? formatSheetNumber(result.value) : '—'}
                            </span>
                            <input
                              className="min-w-40 flex-1 rounded bg-raised px-3 py-2 text-sm outline-none"
                              value={field.formula ?? ''}
                              onChange={(e) => updateField(si, fi, { formula: e.target.value })}
                              placeholder={t('sheets.simple.calculated.formulaPlaceholder')}
                              aria-label={t('sheets.simple.calculated.formulaAria', { label: field.label })}
                            />
                            {result.error && (
                              <span className="w-full text-xs text-danger">
                                {t(
                                  result.error === 'formula-campo'
                                    ? 'sheets.simple.calculated.errorField'
                                    : result.error === 'formula-ciclo'
                                      ? 'sheets.simple.calculated.errorCycle'
                                      : result.error === 'formula-divisao'
                                        ? 'sheets.simple.calculated.errorDivision'
                                        : 'sheets.simple.calculated.errorSyntax',
                                )}
                              </span>
                            )}
                          </>
                        )
                      })()}
                    </span>
                  ) : kind === 'checkbox' ? (
                    <label className="flex min-w-0 flex-1 items-center gap-2 text-sm">
                      <input type="checkbox" checked={field.value === 'true'} onChange={(e) => updateField(si, fi, { value: e.target.checked ? 'true' : 'false' })} aria-label={field.label || t('sheets.fieldKind.checkbox.label')} />
                      {field.value === 'true' ? t('common.yes') : t('common.no')}
                    </label>
                  ) : kind === 'select' ? (
                    <select
                      className="min-w-0 flex-1 rounded bg-raised px-3 py-2 text-sm outline-none"
                      value={field.value}
                      onChange={(e) => updateField(si, fi, { value: e.target.value })}
                      aria-label={t('sheets.simple.valueAria', { label: field.label || t('sheets.simple.unnamedField') })}
                    >
                      <option value="">—</option>
                      {(field.options ?? []).map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  ) : kind === 'date' ? (
                    <input
                      type="date"
                      className="min-w-0 flex-1 rounded bg-raised px-3 py-2 text-sm outline-none"
                      value={field.value}
                      onChange={(e) => updateField(si, fi, { value: e.target.value })}
                      aria-label={t('sheets.simple.dateAria', { label: field.label || t('sheets.simple.unnamedField') })}
                    />
                  ) : kind === 'number' ? (
                    <input
                      type="number"
                      className="min-w-0 flex-1 rounded bg-raised px-3 py-2 text-sm outline-none"
                      value={field.value}
                      onChange={(e) => updateField(si, fi, { value: e.target.value })}
                      placeholder="0"
                      aria-label={t('sheets.simple.numberAria', { label: field.label || t('sheets.simple.unnamedField') })}
                    />
                  ) : (
                    <input
                      className="min-w-0 flex-1 rounded bg-raised px-3 py-2 text-sm outline-none"
                      value={field.value}
                      onChange={(e) => updateField(si, fi, { value: e.target.value })}
                      placeholder={t('sheets.simple.valuePlaceholder')}
                      aria-label={t('sheets.simple.valueAria', { label: field.label || t('sheets.simple.unnamedField') })}
                    />
                  )}
                  {(kind === 'number' || kind === 'calculated') && field.rollDie && (
                    <button
                      type="button"
                      className="shrink-0 rounded border border-line px-2 py-1 text-sm"
                      onClick={() => void rollFromSheet(field.id, field, sheetFieldNumericValue(field, allFields) ?? 0, field.label)}
                      aria-label={t('sheets.simple.roll.buttonAria', { label: field.label })}
                    >
                      🎲 {field.rollDie}
                    </button>
                  )}
                  <button
                    className="shrink-0 rounded border border-line px-2 py-1 text-xs text-danger"
                    onClick={() => {
                      const next = sections.map((s, i) => (i === si ? { ...s, fields: s.fields.filter((_, j) => j !== fi) } : s))
                      setNext(next)
                    }}
                    aria-label={t('sheets.simple.removeFieldAria', { label: field.label })}
                  >
                    ×
                  </button>
                </div>
                <div className="flex items-center gap-2 pl-48 text-xs text-muted">
                  <span>{fieldKindLabel(t, kind)}</span>
                  {(kind === 'number' || kind === 'calculated' || kind === 'table') && (
                    <label className="flex items-center gap-1">
                      {t('sheets.simple.roll.label')}
                      <select
                        className="rounded bg-raised px-1 py-1 text-xs outline-none"
                        value={field.rollDie ?? ''}
                        onChange={(e) => updateField(si, fi, { rollDie: e.target.value === '' ? undefined : (e.target.value as SheetField['rollDie']) })}
                        aria-label={t('sheets.simple.roll.dieAria', { label: field.label })}
                      >
                        <option value="">{t('sheets.simple.roll.none')}</option>
                        {ROLL_DICE.map((die) => (
                          <option key={die} value={die}>
                            {die}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  {kind === 'table' && field.rollDie && (
                    <label className="flex items-center gap-1">
                      {t('sheets.simple.roll.bonusColumnLabel')}
                      <select
                        className="rounded bg-raised px-1 py-1 text-xs outline-none"
                        value={field.rollBonusColumnId ?? ''}
                        onChange={(e) => updateField(si, fi, { rollBonusColumnId: e.target.value === '' ? undefined : e.target.value })}
                        aria-label={t('sheets.simple.roll.bonusColumnAria', { label: field.label })}
                      >
                        <option value="">—</option>
                        {(field.columns ?? [])
                          .filter((c) => c.kind === 'number')
                          .map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.label}
                            </option>
                          ))}
                      </select>
                    </label>
                  )}
                  {kind === 'calculated' && <span>{t('sheets.simple.calculated.hint')}</span>}
                  {kind === 'dots' && (
                    <label className="flex items-center gap-1">
                      {t('sheets.simple.dotsLabel')}
                      <input
                        type="number"
                        min={1}
                        max={10}
                        className="w-14 rounded bg-raised px-2 py-1 text-xs outline-none"
                        value={field.dots ?? 5}
                        onChange={(e) => {
                          const dots = Math.max(1, Math.min(10, Number(e.target.value) || 5))
                          // Diminuir a quantidade não deixa marcado além do total.
                          updateField(si, fi, { dots, value: String(Math.min(Number(field.value) || 0, dots)) })
                        }}
                        aria-label={t('sheets.simple.dotsCountAria', { label: field.label })}
                      />
                    </label>
                  )}
                  {kind === 'uses' && (
                    <label className="flex items-center gap-1">
                      {t('sheets.simple.usesCountLabel')}
                      <input
                        type="number"
                        min={1}
                        max={60}
                        className="w-14 rounded bg-raised px-2 py-1 text-xs outline-none"
                        value={field.uses ?? 6}
                        onChange={(e) => {
                          const uses = Math.max(1, Math.min(60, Number(e.target.value) || 6))
                          updateField(si, fi, { uses, value: String(Math.min(Number(field.value) || 0, uses)) })
                        }}
                        aria-label={t('sheets.simple.usesCountAria', { label: field.label })}
                      />
                    </label>
                  )}
                  {kind === 'select' && (
                    <label className="flex min-w-0 flex-1 items-center gap-1">
                      {t('sheets.simple.optionsLabel')}
                      <input
                        className="min-w-0 flex-1 rounded bg-raised px-2 py-1 text-xs outline-none"
                        value={(field.options ?? []).join(', ')}
                        onChange={(e) =>
                          updateField(si, fi, {
                            options: e.target.value
                              .split(',')
                              .map((o) => o.trim())
                              .filter((o) => o !== '')
                              .slice(0, 20),
                          })
                        }
                        placeholder={t('sheets.simple.optionsPlaceholder')}
                        aria-label={t('sheets.simple.optionsAria', { label: field.label })}
                      />
                    </label>
                  )}
                </div>
                {rollResult && (rollResult.key === field.id || rollResult.key.startsWith(`${field.id}:`)) && (
                  <p className="pl-48 text-sm font-medium text-accent" role="status">
                    🎲 {rollResult.text}
                  </p>
                )}
              </div>
            )
          })}
          {addingTo === si ? (
            <div className="flex flex-col gap-2 rounded-lg border border-line bg-raised p-3" role="group" aria-label={t('sheets.simple.newFieldGroupAria')}>
              <p className="text-sm font-medium">{t('sheets.simple.newFieldTitle')}</p>
              <input
                className="rounded bg-panel px-3 py-2 text-sm outline-none"
                value={newFieldLabel}
                onChange={(e) => setNewFieldLabel(e.target.value)}
                placeholder={t('sheets.simple.newFieldNamePlaceholder')}
                aria-label={t('sheets.simple.newFieldNameAria')}
              />
              <div className="flex flex-col gap-1">
                {FIELD_KINDS.map((k) => (
                  <label key={k.kind} className="flex cursor-pointer items-center gap-2 text-sm">
                    <input type="radio" name={`field-kind-${section.id}`} checked={newFieldKind === k.kind} onChange={() => setNewFieldKind(k.kind)} />
                    <span className="font-medium">{t(k.labelKey)}</span>
                    <span className="text-muted">{t(k.hintKey)}</span>
                  </label>
                ))}
              </div>
              {newFieldKind === 'dots' && (
                <label className="flex items-center gap-2 text-sm">
                  {t('sheets.simple.newFieldDotsLabel')}
                  <input
                    type="number"
                    min={1}
                    max={10}
                    className="w-16 rounded bg-panel px-2 py-1 text-sm outline-none"
                    value={newFieldDots}
                    onChange={(e) => setNewFieldDots(Math.max(1, Math.min(10, Number(e.target.value) || 5)))}
                    aria-label={t('sheets.simple.newFieldDotsAria')}
                  />
                </label>
              )}
              {newFieldKind === 'calculated' && (
                <label className="flex flex-col gap-1 text-sm">
                  {t('sheets.simple.newFieldFormulaLabel')}
                  <input
                    className="rounded bg-panel px-3 py-2 text-sm outline-none"
                    value={newFieldFormula}
                    onChange={(e) => setNewFieldFormula(e.target.value)}
                    placeholder={t('sheets.simple.calculated.formulaPlaceholder')}
                    aria-label={t('sheets.simple.newFieldFormulaAria')}
                  />
                  <span className="text-xs text-muted">{t('sheets.simple.calculated.hint')}</span>
                </label>
              )}
              {newFieldKind === 'resource' && (
                <label className="flex items-center gap-2 text-sm">
                  {t('sheets.simple.newFieldMaxLabel')}
                  <input
                    type="number"
                    min={0}
                    className="w-20 rounded bg-panel px-2 py-1 text-sm outline-none"
                    value={newFieldMax}
                    onChange={(e) => setNewFieldMax(Math.max(0, Math.min(9999, Number(e.target.value) || 0)))}
                    aria-label={t('sheets.simple.newFieldMaxAria')}
                  />
                </label>
              )}
              {newFieldKind === 'uses' && (
                <label className="flex items-center gap-2 text-sm">
                  {t('sheets.simple.newFieldUsesLabel')}
                  <input
                    type="number"
                    min={1}
                    max={60}
                    className="w-16 rounded bg-panel px-2 py-1 text-sm outline-none"
                    value={newFieldUses}
                    onChange={(e) => setNewFieldUses(Math.max(1, Math.min(60, Number(e.target.value) || 6)))}
                    aria-label={t('sheets.simple.newFieldUsesAria')}
                  />
                </label>
              )}
              {newFieldKind === 'select' && (
                <input
                  className="rounded bg-panel px-3 py-2 text-sm outline-none"
                  value={newFieldOptions}
                  onChange={(e) => setNewFieldOptions(e.target.value)}
                  placeholder={t('sheets.simple.newFieldOptionsPlaceholder')}
                  aria-label={t('sheets.simple.newFieldOptionsAria')}
                />
              )}
              <div className="flex gap-2">
                <button
                  className="rounded bg-accent px-3 py-1.5 text-sm font-medium text-accent-ink disabled:opacity-40"
                  disabled={!newFieldLabel.trim()}
                  onClick={() => addField(si)}
                >
                  {t('sheets.simple.createField')}
                </button>
                <button className="rounded border border-line px-3 py-1.5 text-sm" onClick={() => setAddingTo(null)}>
                  {t('common.cancel')}
                </button>
              </div>
            </div>
          ) : (
            <button
              className="self-start rounded border border-line px-3 py-1.5 text-sm"
              onClick={() => {
                setNewFieldLabel('')
                setNewFieldKind('text')
                setAddingTo(si)
              }}
            >
              {t('sheets.simple.addField')}
            </button>
          )}
        </section>
      ))}
      <button
        className="self-start rounded border border-line px-3 py-2 text-sm"
        onClick={() => setNext([...sections, { id: newId(), title: t('sheets.simple.newSectionTitle'), fields: [] }])}
      >
        {t('sheets.simple.addSection')}
      </button>
    </div>
  )
}

/* ---------------- visualizador e campos do PDF ---------------- */

function PdfSheetPanel({ sheet, onSaved }: { sheet: CharacterSheet; onSaved: (updated: CharacterSheet) => void }) {
  const t = useT()
  const locale = useLocale((s) => s.locale)
  const [mediaItem, setMediaItem] = useState<MediaItem | null>(null)
  const [fields, setFields] = useState<PdfFormField[]>([])
  const [fillable, setFillable] = useState(false)
  const [fieldsError, setFieldsError] = useState<string | null>(null)
  const [values, setValues] = useState<Record<string, string | boolean>>({})
  const [saving, setSaving] = useState(false)
  const [savedAt, setSavedAt] = useState<number | null>(null)

  useEffect(() => {
    let alive = true
    setMediaItem(null)
    setFields([])
    setValues({})
    setSavedAt(null)
    if (!sheet.fileMediaId) return
    void (async () => {
      const item = await safeCall(t('sheets.pdf.loadError'), () => window.atlas.media.get(sheet.fileMediaId!))
      if (!alive) return
      setMediaItem(item)
      const info = await safeCall(t('sheets.pdf.fieldsError'), () => window.atlas.fichas.pdfFields(sheet.id))
      if (!alive) return
      setFields(info.fields)
      setFillable(info.fillable)
      setFieldsError(info.error)
      const next: Record<string, string | boolean> = {}
      for (const f of info.fields) next[f.name] = f.value
      setValues(next)
    })()
    return () => {
      alive = false
    }
  }, [sheet.id, sheet.fileMediaId, sheet.updatedAt])

  const saveFill = async () => {
    setSaving(true)
    try {
      const updated = await safeCall(t('sheets.pdf.saveError'), () => window.atlas.fichas.fillPdf(sheet.id, values))
      setSavedAt(updated.updatedAt)
      onSaved(updated)
    } finally {
      setSaving(false)
    }
  }

  if (!mediaItem) {
    return <p className="text-sm text-muted">{t('sheets.pdf.loading')}</p>
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      {fieldsError && <p className="text-sm text-danger">{translateError(locale, fieldsError)}</p>}
      <PdfViewer
        filePath={mediaItem.filePath}
        fields={fields}
        values={values}
        onChange={(name, value) => setValues((prev) => ({ ...prev, [name]: value }))}
        onSave={() => void saveFill()}
        saving={saving}
        savedAt={savedAt}
      />
      {!fillable && <p className="text-sm text-muted">{t('sheets.pdf.noFields')}</p>}
    </div>
  )
}

/* ---------------- impressão da ficha ---------------- */

function fieldPrintValue(field: SheetField, t: ReturnType<typeof useT>, allFields: SheetField[] = []): string {
  const kind = field.kind ?? 'text'
  if (kind === 'dots') {
    const total = field.dots ?? 5
    const marked = Number(field.value) || 0
    return Array.from({ length: total }, (_, i) => (i < marked ? '●' : '○')).join(' ')
  }
  if (kind === 'resource') {
    const temp = field.temp ?? 0
    return `${field.value === '' ? '0' : field.value}/${field.max ?? 10}${temp > 0 ? ` (+${temp} ${t('sheets.simple.resource.tempLabel')})` : ''}`
  }
  if (kind === 'uses') {
    const total = field.uses ?? 6
    const marked = Math.min(Number(field.value) || 0, total)
    return Array.from({ length: total }, (_, i) => (i < marked ? '☑' : '☐')).join(' ')
  }
  if (kind === 'calculated') {
    const result = evaluateSheetFormula(field.formula ?? '', allFields)
    return result.value !== null ? formatSheetNumber(result.value) : '—'
  }
  if (kind === 'checkbox') return field.value === 'true' ? t('common.yes') : t('common.no')
  return field.value === '' ? '—' : field.value
}

function PrintCharacterSheet({ sheet, onClose }: { sheet: CharacterSheet; onClose: () => void }) {
  const t = useT()
  const locale = useLocale((s) => s.locale)
  // Os dados da ficha no estado do pai ficam desatualizados quando o
  // editor salva (a planilha e a ficha simples salvam direto no banco) —
  // a prévia busca os dados frescos ao abrir, senão imprimiria vazio.
  const [fresh, setFresh] = useState<CharacterSheet>(sheet)
  const linkedCard = useWorkspace((s) => s.cards.find((c) => c.id === fresh.cardId)) ?? null
  useEffect(() => {
    let alive = true
    void (async () => {
      const latest = await safeCall(t('sheets.print.loadError'), () => window.atlas.fichas.get(sheet.id))
      if (alive && latest) setFresh(latest)
    })()
    return () => {
      alive = false
    }
  }, [sheet.id])
  const simple = fresh.kind === 'simples' ? ((fresh.data as SimpleSheetData).sections ?? []) : []
  const sheetData = fresh.kind === 'planilha' ? ((fresh.data as SpreadsheetSheetData) ?? { cells: {} }) : { cells: {} }
  const cells = sheetData.cells
  const results = useMemo(() => evaluateSheet(cells), [cells])
  const bounds = useMemo(() => spreadsheetBounds(sheetData), [sheetData])
  const mergeMap = useMemo(() => spreadsheetMergeMap(sheetData), [sheetData])

  // Portal no <body> (0.6.2): igual à ficha do card — ver PrintSheet.
  return createPortal(
    <div id="print-overlay" className="fixed inset-0 z-50 flex flex-col items-center overflow-auto bg-black/70 p-6" role="dialog" aria-modal="true" aria-label={t('sheets.print.previewAria', { name: fresh.name })}>
      <div className="print-controls mb-4 flex w-full max-w-3xl items-center justify-between">
        <h2 className="font-serif text-xl text-white">{t('sheets.print.previewTitle', { name: fresh.name })}</h2>
        <div className="flex gap-2">
          <button className="rounded bg-accent px-4 py-2 text-sm font-medium text-accent-ink" onClick={() => window.print()}>
            {t('sheets.print.print')}
          </button>
          <button className="rounded border border-line bg-panel px-4 py-2 text-sm" onClick={onClose}>
            {t('common.close')}
          </button>
        </div>
      </div>
      <div id="print-sheet" className="w-full max-w-3xl rounded-lg bg-white p-8 text-black shadow-xl">
        <header className="border-b-2 border-black pb-4">
          <p className="text-sm uppercase tracking-wide text-neutral-500">{kindLabel(t, fresh.kind)}</p>
          <h1 className="mt-1 font-serif text-3xl font-bold">{fresh.name}</h1>
          {linkedCard && <p className="mt-1 text-sm text-neutral-500">{t('sheets.print.linkedCard', { title: linkedCard.title })}</p>}
        </header>
        {fresh.kind === 'simples' &&
          simple.map((section) => (
            <section key={section.id} className="mt-6">
              <h2 className="font-serif text-lg font-bold">{section.title}</h2>
              <dl className="mt-2 grid grid-cols-2 gap-x-6 gap-y-2">
                {section.fields.map((field) =>
                  field.kind === 'table' ? (
                    <div key={field.id} className="col-span-2 flex flex-col">
                      <dt className="text-sm text-neutral-500">{field.label}</dt>
                      <dd>
                        <table className="mt-1 w-full border-collapse text-sm">
                          <thead>
                            <tr>
                              {(field.columns ?? []).map((col) => (
                                <th key={col.id} className="border border-neutral-300 bg-neutral-100 px-2 py-1 text-left font-medium">
                                  {col.label}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {(field.rows ?? []).map((row) => (
                              <tr key={row.id}>
                                {(field.columns ?? []).map((col) => (
                                  <td key={col.id} className="border border-neutral-300 px-2 py-1">
                                    {col.kind === 'checkbox' ? (row.cells[col.id] === 'true' ? '☑' : '☐') : row.cells[col.id] || '—'}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </dd>
                    </div>
                  ) : (
                    <div key={field.id} className="flex flex-col">
                      <dt className="text-sm text-neutral-500">{field.label}</dt>
                      <dd className={`font-medium ${(field.kind ?? 'text') === 'notes' ? 'whitespace-pre-wrap font-normal' : ''}`}>{fieldPrintValue(field, t, simple.flatMap((s) => s.fields))}</dd>
                    </div>
                  ),
                )}
              </dl>
            </section>
          ))}
        {fresh.kind === 'planilha' && bounds.cols > 0 && bounds.rows > 0 && (
          <section className="mt-6">
            <h2 className="font-serif text-lg font-bold">{t('sheets.print.spreadsheetTitle')}</h2>
            <table className="mt-2 w-full border-collapse text-sm">
              <thead>
                <tr>
                  <th className="border border-neutral-300 bg-neutral-100 px-2 py-1" />
                  {Array.from({ length: bounds.cols }, (_, c) => (
                    <th key={c} className="border border-neutral-300 bg-neutral-100 px-2 py-1 font-medium">
                      {cellRefName(c, 0).replace(/[0-9]/g, '')}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: bounds.rows }, (_, r) => (
                  <tr key={r}>
                    <th className="border border-neutral-300 bg-neutral-100 px-2 py-1 font-medium">{r + 1}</th>
                    {Array.from({ length: bounds.cols }, (_, c) => {
                      const ref = cellRefName(c, r)
                      const merged = mergeMap.get(ref)
                      if (merged && 'covered' in merged) return null
                      const raw = cells[ref] ?? ''
                      const style = sheetData.styles?.[ref]
                      return (
                        <td
                          key={ref}
                          className="border border-neutral-300 px-2 py-1"
                          colSpan={merged && !('covered' in merged) ? merged.colSpan : undefined}
                          rowSpan={merged && !('covered' in merged) ? merged.rowSpan : undefined}
                          style={{ fontWeight: style?.bold ? 700 : undefined, backgroundColor: style?.fill, color: style?.fontColor, textAlign: style?.align }}
                        >
                          {translateError(locale, displayCellValue(results[ref], raw))}
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
        {fresh.kind === 'pdf' && (
          <section className="mt-6">
            <p className="text-sm">{t('sheets.print.pdfNote')}</p>
          </section>
        )}
      </div>
    </div>,
    document.body,
  )
}

/* ---------------- tela principal ---------------- */

export function CharacterSheetsView({ worldId, openSheetId }: { worldId: string; openSheetId?: string | null }) {
  const t = useT()
  const locale = useLocale((s) => s.locale)
  const cards = useWorkspace((s) => s.cards)
  const cardTypes = useWorkspace((s) => s.cardTypes)
  const [sheets, setSheets] = useState<CharacterSheet[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [showTemplates, setShowTemplates] = useState(false)
  const [newName, setNewName] = useState('')
  const [sheetToDelete, setSheetToDelete] = useState<CharacterSheet | null>(null)
  const [showPrint, setShowPrint] = useState(false)
  const [importWarnings, setImportWarnings] = useState<string[] | null>(null)
  const [copySource, setCopySource] = useState<CharacterSheet | null>(null)
  // Pasta fixa "Fichas de cards" (0.4.3): nasce fechada.
  const [cardCopiesOpen, setCardCopiesOpen] = useState(false)
  const pdfInputRef = useRef<HTMLInputElement | null>(null)
  const xlsxInputRef = useRef<HTMLInputElement | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const list = await safeCall(t('sheets.loadError'), () => window.atlas.fichas.list(worldId))
      setSheets(list)
      if (list.length > 0) setSelectedId((prev) => (list.some((s) => s.id === prev) ? prev : list[0].id))
    } finally {
      setLoading(false)
    }
  }, [worldId])

  useEffect(() => {
    void load()
  }, [load])

  // Abrir uma ficha direto (ex.: "Abrir ficha" no card).
  useEffect(() => {
    if (openSheetId && sheets.some((s) => s.id === openSheetId)) setSelectedId(openSheetId)
  }, [openSheetId, sheets])

  // A pasta "Fichas de cards" nasce fechada; abrir uma cópia (ex.:
  // "Abrir ficha" no card, ou uma cópia recém-criada) abre ela para a
  // ficha aparecer na lista.
  useEffect(() => {
    if (selectedId && sheets.some((s) => s.id === selectedId && s.cardId !== null)) setCardCopiesOpen(true)
  }, [selectedId, sheets])

  const selected = sheets.find((s) => s.id === selectedId) ?? null

  /** Bases (cardId null) ficam na lista principal; cópias criadas a partir
      de um card (cardId ligado) vão para a pasta fixa "Fichas de cards".
      O agrupamento deriva do vínculo com o card — sem coluna nova no banco. */
  const bases = sheets.filter((s) => s.cardId === null)
  const cardCopies = sheets.filter((s) => s.cardId !== null)

  const renderSheetItem = (sheet: CharacterSheet) => {
    const linkedCard = sheet.cardId ? cards.find((c) => c.id === sheet.cardId) : null
    const template = sheet.templateId ? SHEET_TEMPLATES.find((t) => t.id === sheet.templateId) : null
    return (
      <li key={sheet.id} className="flex items-center gap-1">
        <button
          className={`min-w-0 flex-1 rounded-lg border px-3 py-2 text-left ${sheet.id === selectedId ? 'border-accent bg-raised font-medium' : 'border-line bg-panel hover:bg-raised'}`}
          onClick={() => setSelectedId(sheet.id)}
        >
          <span className="block truncate">{sheet.name}</span>
          <span className="block truncate text-xs text-muted">
            {kindLabel(t, sheet.kind)}
            {sheet.cardId
              ? ` · ${t('sheets.listItem.cardCopy', { title: linkedCard?.title ?? t('sheets.listItem.cardFallback') })}`
              : template?.cardTypes?.length
                ? ` · ${t('sheets.listItem.forCardTypes', { types: templateCardTypeNames(locale, template).join(` ${t('sheets.or')} `) })}`
                : ` · ${t('sheets.listItem.base')}`}
          </span>
        </button>
        <button
          className="shrink-0 rounded border border-line px-2 py-1 text-xs text-danger"
          onClick={() => setSheetToDelete(sheet)}
          aria-label={t('sheets.deleteAria', { name: sheet.name })}
        >
          ×
        </button>
      </li>
    )
  }

  /** Nome do tipo do card, para filtrar os modelos que servem para ele. */
  const cardTypeName = useCallback(
    (cardId: string): string | null => {
      const card = cards.find((c) => c.id === cardId)
      if (!card?.typeId) return null
      return cardTypes.find((t) => t.id === card.typeId)?.name ?? null
    },
    [cards, cardTypes],
  )

  /** Fichas base que servem para um card: modelos do tipo dele + importadas (qualquer card). */
  const basesForCard = useCallback(
    (cardId: string): CharacterSheet[] => {
      const typeName = cardTypeName(cardId)
      return sheets.filter((s) => {
        if (s.cardId !== null) return false
        if (!s.templateId) return true // PDF/Excel importado serve para qualquer card
        const template = SHEET_TEMPLATES.find((t) => t.id === s.templateId)
        if (!template) return true
        return typeName !== null && templateAppliesToCardType(template, typeName)
      })
    },
    [sheets, cardTypeName],
  )

  const createFromTemplate = async (templateId: string) => {
    if (!newName.trim()) return
    const created = await safeCall(t('sheets.createError'), () => window.atlas.fichas.create(worldId, { name: newName.trim(), templateId }))
    setSheets((prev) => [...prev, created])
    setSelectedId(created.id)
    setShowTemplates(false)
    setNewName('')
  }

  const deleteSheet = async () => {
    if (!sheetToDelete) return
    await safeCall(t('sheets.deleteError'), () => window.atlas.fichas.remove(sheetToDelete.id))
    setSheets((prev) => prev.filter((s) => s.id !== sheetToDelete.id))
    if (selectedId === sheetToDelete.id) setSelectedId(null)
    setSheetToDelete(null)
  }

  const copySheetForCard = async (cardId: string) => {
    if (!copySource) return
    const card = cards.find((c) => c.id === cardId)
    if (!card) return
    const copy = await safeCall(t('sheets.copyError'), () => window.atlas.fichas.copy(copySource.id, { name: t('sheets.copyName', { title: card.title }), cardId }))
    setSheets((prev) => [...prev, copy])
    setSelectedId(copy.id)
    setCopySource(null)
  }

  const importXlsxFile = async (file: File) => {
    const path = window.atlas.media.getPathForFile(file)
    const result = await safeCall(t('sheets.importXlsxError'), () => window.atlas.fichas.importXlsx(worldId, { filePath: path, name: file.name.replace(/\.xlsx$/i, '') }))
    setSheets((prev) => [...prev, result.sheet])
    setSelectedId(result.sheet.id)
    const notes: string[] = []
    if (result.sheetCount > 1) notes.push(t('sheets.importXlsx.multiSheet', { count: result.sheetCount, name: result.sheetName }))
    if (result.warnings.length > 0) {
      notes.push(
        t(result.warnings.length === 1 ? 'sheets.importXlsx.formulaValues.one' : 'sheets.importXlsx.formulaValues.other', {
          name: result.sheetName,
          count: result.warnings.length,
        }),
      )
      notes.push(...result.warnings.slice(0, 8).map((w) => `${w.ref}: ${w.reason}`))
    }
    if (notes.length > 0) setImportWarnings(notes)
  }

  const importPdfFile = async (file: File) => {
    const path = window.atlas.media.getPathForFile(file)
    const result = await safeCall(t('sheets.importPdfError'), () => window.atlas.fichas.importPdf(worldId, { filePath: path, name: file.name.replace(/\.pdf$/i, '') }))
    setSheets((prev) => [...prev, result.sheet])
    setSelectedId(result.sheet.id)
    // O PDF importado vira um item da Biblioteca de mídia — recarrega a
    // lista do mundo para ele aparecer lá (e no seletor de capa) sem
    // precisar trocar de mundo ou reiniciar.
    void useWorkspace.getState().loadMedia(worldId)
    if (!result.fillable) {
      setImportWarnings([t('sheets.importPdf.noFields')])
    }
  }

  const exportXlsx = async () => {
    if (!selected || selected.kind !== 'planilha') return
    const result = await safeCall(t('sheets.exportXlsxError'), () => window.atlas.fichas.exportXlsx(selected.id))
    if (!result.cancelled) {
      if (result.warnings.length > 0) {
        setImportWarnings([t('sheets.exportXlsx.formulaValues'), ...result.warnings.slice(0, 8).map((w) => `${w.ref}: ${w.reason}`)])
      }
    }
  }

  const spreadsheetLoadData = useCallback(async (): Promise<SpreadsheetSheetData> => {
    if (!selectedId) return { cells: {} }
    const sheet = await safeCall(t('sheets.spreadsheetLoadError'), () => window.atlas.fichas.get(selectedId))
    return (sheet?.data as SpreadsheetSheetData) ?? { cells: {} }
  }, [selectedId])

  const spreadsheetSaveData = useCallback(
    async (data: SpreadsheetSheetData): Promise<void> => {
      if (!selectedId) return
      await safeCall(t('sheets.spreadsheetSaveError'), () => window.atlas.fichas.update(selectedId, { data }))
    },
    [selectedId],
  )

  if (loading) {
    return <p className="text-muted">{t('sheets.loading')}</p>
  }

  return (
    <div className="flex min-h-0 flex-1 gap-4">
      <aside className="flex w-72 shrink-0 flex-col gap-4 overflow-auto" aria-label={t('nav.fichas')}>
        <section>
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-serif text-2xl">{t('nav.fichas')}</h2>
            <button className="rounded bg-accent px-3 py-1.5 text-sm font-medium text-accent-ink" onClick={() => setShowTemplates((v) => !v)}>
              {t('sheets.newSheet')}
            </button>
          </div>
          <p className="mt-1 text-sm text-muted">{t('sheets.intro')}</p>
          <div className="mt-3 flex flex-col gap-2">
            <button className="rounded border border-line px-3 py-2 text-sm" onClick={() => pdfInputRef.current?.click()}>
              {t('sheets.importPdf')}
            </button>
            <button className="rounded border border-line px-3 py-2 text-sm" onClick={() => xlsxInputRef.current?.click()}>
              {t('sheets.importXlsx')}
            </button>
            <input
              ref={pdfInputRef}
              type="file"
              accept=".pdf,application/pdf"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (file) void importPdfFile(file)
              }}
              aria-label={t('sheets.importPdfAria')}
            />
            <input
              ref={xlsxInputRef}
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (file) void importXlsxFile(file)
              }}
              aria-label={t('sheets.importXlsxAria')}
            />
          </div>
        </section>
        {showTemplates && (
          <section className="flex flex-col gap-2 rounded-xl border border-line bg-panel p-3" aria-label={t('sheets.chooseTemplateAria')}>
            <h3 className="font-serif text-lg">{t('sheets.chooseTemplate')}</h3>
            <input
              className="rounded bg-raised px-3 py-2 text-sm outline-none"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder={t('sheets.newNamePlaceholder')}
              aria-label={t('sheets.newNameAria')}
            />
            <div className="flex flex-col gap-2">
              {localizedSheetTemplates(locale).map((template) => (
                <button
                  key={template.id}
                  className="rounded-lg border border-line bg-raised px-3 py-2 text-left hover:bg-panel disabled:opacity-40"
                  disabled={!newName.trim()}
                  onClick={() => void createFromTemplate(template.id)}
                >
                  <span className="block font-medium">{template.name}</span>
                  <span className="block text-sm text-muted">{template.description}</span>
                  <span className="block text-xs text-muted">
                    {t('sheets.templateSimpleKind')}
                    {(template.cardTypes ?? []).length > 0 ? ` · ${t('sheets.templateForCardTypes', { types: (template.cardTypes ?? []).join(` ${t('sheets.or')} `) })}` : ''}
                  </span>
                </button>
              ))}
            </div>
            <p className="text-xs text-muted">{t('sheets.templateHint')}</p>
          </section>
        )}
        <section>
          <ul className="flex flex-col gap-1">
            {bases.map((sheet) => renderSheetItem(sheet))}
            {bases.length === 0 && <li className="text-sm text-muted">{t('sheets.noBases')}</li>}
          </ul>
        </section>
        {/* Pasta fixa "Fichas de cards" (0.4.3): toda cópia criada a partir
            de um card cai aqui dentro; as bases continuam na lista acima.
            Nasce fechada — clica para abrir e ver as fichas dos personagens. */}
        <section aria-label={t('sheets.cardCopies')}>
          <button
            className="flex w-full items-center gap-2 rounded-lg border border-line bg-panel px-3 py-2 text-left hover:bg-raised"
            onClick={() => setCardCopiesOpen((v) => !v)}
            aria-expanded={cardCopiesOpen}
            aria-label={t(cardCopies.length === 1 ? 'sheets.cardCopiesAria.one' : 'sheets.cardCopiesAria.other', {
              count: cardCopies.length,
              action: t(cardCopiesOpen ? 'sheets.cardCopiesAria.collapse' : 'sheets.cardCopiesAria.expand'),
            })}
          >
            <span aria-hidden>{cardCopiesOpen ? '▾' : '▸'}</span>
            <span className="font-medium">{t('sheets.cardCopies')}</span>
            <span className="text-xs text-muted">({cardCopies.length})</span>
          </button>
          {cardCopiesOpen && (
            <ul className="mt-1 flex flex-col gap-1 pl-3">
              {cardCopies.map((sheet) => renderSheetItem(sheet))}
              {cardCopies.length === 0 && <li className="text-sm text-muted">{t('sheets.noCardCopies')}</li>}
            </ul>
          )}
        </section>
      </aside>

      <section className="flex min-w-0 flex-1 flex-col gap-3 overflow-auto" aria-label={t('sheets.editorAria')}>
        {selected ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <input
                className="min-w-0 flex-1 rounded-lg bg-panel px-4 py-2 font-serif text-xl outline-none"
                value={selected.name}
                onChange={(e) => {
                  const name = e.target.value
                  setSheets((prev) => prev.map((s) => (s.id === selected.id ? { ...s, name } : s)))
                }}
                onBlur={(e) => {
                  // Salva ao sair do campo (o nome digitado já está no estado).
                  if (e.target.value.trim() !== '') {
                    void safeCall(t('sheets.renameError'), () => window.atlas.fichas.update(selected.id, { name: e.target.value.trim() }))
                  }
                }}
                aria-label={t('sheets.nameAria')}
              />
              <span className="shrink-0 rounded border border-line px-2 py-1 text-xs text-muted">{kindLabel(t, selected.kind)}</span>
              {selected.cardId === null && (
                <button className="shrink-0 rounded bg-accent px-3 py-1.5 text-sm font-medium text-accent-ink" onClick={() => setCopySource(selected)}>
                  {t('sheets.useAsBase')}
                </button>
              )}
              <button className="shrink-0 rounded border border-line px-3 py-1.5 text-sm" onClick={() => setShowPrint(true)}>
                {t('sheets.printSheet')}
              </button>
              {selected.kind === 'planilha' && (
                <button className="shrink-0 rounded border border-line px-3 py-1.5 text-sm" onClick={() => void exportXlsx()}>
                  {t('sheets.exportXlsx')}
                </button>
              )}
            </div>
            {selected.cardId ? (
              <p className="text-sm text-muted">
                {t('sheets.copyNote', { title: cards.find((c) => c.id === selected.cardId)?.title ?? t('sheets.listItem.cardFallback') })}
              </p>
            ) : (
              <p className="text-sm text-muted">{t('sheets.baseNote')}</p>
            )}
            <label className="flex items-center gap-2 text-sm">
              <span className="text-muted">{t('sheets.linkedCard')}</span>
              <select
                className="rounded bg-panel px-3 py-2 outline-none"
                value={selected.cardId ?? ''}
                onChange={(e) => {
                  const cardId = e.target.value === '' ? null : e.target.value
                  void (async () => {
                    const updated = await safeCall(t('sheets.linkCardError'), () => window.atlas.fichas.update(selected.id, { cardId }))
                    setSheets((prev) => prev.map((s) => (s.id === updated.id ? updated : s)))
                  })()
                }}
                aria-label={t('sheets.linkedCardAria')}
              >
                <option value="">{t('sheets.noCard')}</option>
                {cards.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
            </label>
            {selected.kind === 'simples' && <SimpleSheetEditor key={selected.id} sheet={selected} />}
            {selected.kind === 'planilha' && <SheetEditor key={selected.id} loadData={spreadsheetLoadData} saveData={spreadsheetSaveData} />}
            {selected.kind === 'pdf' && (
              <PdfSheetPanel
                key={selected.id}
                sheet={selected}
                onSaved={(updated) => setSheets((prev) => prev.map((s) => (s.id === updated.id ? updated : s)))}
              />
            )}
          </>
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
            <h3 className="font-serif text-2xl">{t('sheets.chooseSheet')}</h3>
            <p className="text-muted">{t('sheets.chooseSheetHint')}</p>
          </div>
        )}
      </section>

      {sheetToDelete !== null && (
        <ConfirmDialog
          title={t('sheets.deleteTitle')}
          message={`${t('sheets.deleteMessage', { name: sheetToDelete.name })}${sheetToDelete.kind === 'pdf' ? t('sheets.deleteMessagePdf') : ''}`}
          confirmLabel={t('sheets.deleteConfirm')}
          onCancel={() => setSheetToDelete(null)}
          onConfirm={() => void deleteSheet()}
        />
      )}
      {copySource !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-label={t('sheets.copyDialogAria', { name: copySource.name })}>
          <div className="w-full max-w-lg rounded-lg bg-panel p-5 shadow-xl">
            <h2 className="font-serif text-xl">{t('sheets.copyDialogTitle', { name: copySource.name })}</h2>
            <p className="mt-1 text-sm text-muted">{t('sheets.copyDialogHint')}</p>
            <div className="mt-3 flex max-h-72 flex-col gap-1 overflow-auto">
              {cards.map((card) => {
                const eligible = basesForCard(card.id).some((s) => s.id === copySource.id)
                const typeName = cardTypeName(card.id)
                return (
                  <button
                    key={card.id}
                    className="rounded-lg border border-line bg-raised px-3 py-2 text-left hover:bg-panel disabled:opacity-40"
                    disabled={!eligible}
                    onClick={() => void copySheetForCard(card.id)}
                  >
                    <span className="block font-medium">{card.title}</span>
                    <span className="block text-xs text-muted">
                      {typeName ? t('sheets.copyDialog.cardType', { type: typeName }) : t('sheets.copyDialog.cardNoType')}
                      {!eligible ? ` — ${t('sheets.copyDialog.notEligible')}` : ''}
                    </span>
                  </button>
                )
              })}
              {cards.length === 0 && <p className="text-sm text-muted">{t('sheets.copyDialog.noCards')}</p>}
            </div>
            <div className="mt-5 flex justify-end">
              <button className="rounded border border-line px-4 py-2" onClick={() => setCopySource(null)}>
                {t('common.cancel')}
              </button>
            </div>
          </div>
        </div>
      )}
      {showPrint && selected && <PrintCharacterSheet sheet={selected} onClose={() => setShowPrint(false)} />}
      {importWarnings !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-label={t('sheets.warningsAria')}>
          <div className="w-full max-w-lg rounded-lg bg-panel p-5 shadow-xl">
            <h2 className="font-serif text-xl">{t('sheets.warningsTitle')}</h2>
            <ul className="mt-2 flex flex-col gap-1 text-sm text-muted">
              {importWarnings.map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
            <div className="mt-5 flex justify-end">
              <button className="rounded bg-accent px-4 py-2 font-medium text-accent-ink" onClick={() => setImportWarnings(null)}>
                {t('sheets.warningsOk')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
