import { useT } from '../../store/locale'
import type { DiceKind, SheetField, SheetFieldKind, SheetTableColumn, SheetTableColumnKind, SheetTableRow } from '@atlas/core'

/** Tipos de campo e inputs da ficha simples (bolinhas, recurso, usos e tabela), extraídos da tela de Fichas na 1.0.20 (Fase 5, item 33) sem mudar comportamento. */

export function kindLabel(t: ReturnType<typeof useT>, kind: string): string {
  if (kind === 'simples') return t('sheets.kind.simples')
  if (kind === 'planilha') return t('sheets.kind.planilha')
  if (kind === 'pdf') return t('sheets.kind.pdf')
  return kind
}

/** Tipos de campo da ficha simples (0.4.2) — o que o "+ Campo" oferece. */
export const FIELD_KINDS: { kind: SheetFieldKind; labelKey: string; hintKey: string }[] = [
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
export const ROLL_DICE: Exclude<DiceKind, 'especial'>[] = ['d20', 'd12', 'd10', 'd8', 'd6', 'd4', 'd100']

export function fieldKindLabel(t: ReturnType<typeof useT>, kind: SheetFieldKind): string {
  return t(FIELD_KINDS.find((k) => k.kind === kind)?.labelKey ?? 'sheets.fieldKind.text.label')
}

/** Bolinhas clicáveis: `value` é o nº de bolinhas marcadas, em texto. */
export function DotsInput({ field, onChange }: { field: SheetField; onChange: (value: string) => void }) {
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
export function ResourceInput({ field, onChange }: { field: SheetField; onChange: (patch: Partial<SheetField>) => void }) {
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
export function UsesInput({ field, onChange }: { field: SheetField; onChange: (value: string) => void }) {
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
export function TableInput({ field, onChange, onRollRow }: { field: SheetField; onChange: (patch: Partial<SheetField>) => void; onRollRow?: (row: SheetTableRow) => void }) {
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
