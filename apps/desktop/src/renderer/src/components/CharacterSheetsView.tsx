import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { CharacterSheet, MediaItem, PdfFormField, SheetField, SheetFieldKind, SimpleSheetData, SpreadsheetSheetData } from '@atlas/core'
import { cellRefName, displayCellValue, evaluateSheet, localizedSheetTemplates, SHEET_TEMPLATES, spreadsheetBounds, spreadsheetMergeMap, templateAppliesToCardType, templateCardTypeNames } from '@atlas/core/browser'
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
]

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

  const updateField = (si: number, fi: number, patch: Partial<SheetField>) => {
    const next = sections.map((s, i) => (i === si ? { ...s, fields: s.fields.map((f, j) => (j === fi ? { ...f, ...patch } : f)) } : s))
    setNext(next)
  }

  const addField = (si: number) => {
    if (!newFieldLabel.trim()) return
    const field: SheetField = { id: newId(), label: newFieldLabel.trim(), kind: newFieldKind, value: '' }
    if (newFieldKind === 'dots') field.dots = Math.max(1, Math.min(10, newFieldDots))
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

function fieldPrintValue(field: SheetField, t: ReturnType<typeof useT>): string {
  const kind = field.kind ?? 'text'
  if (kind === 'dots') {
    const total = field.dots ?? 5
    const marked = Number(field.value) || 0
    return Array.from({ length: total }, (_, i) => (i < marked ? '●' : '○')).join(' ')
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
                {section.fields.map((field) => (
                  <div key={field.id} className="flex flex-col">
                    <dt className="text-sm text-neutral-500">{field.label}</dt>
                    <dd className={`font-medium ${(field.kind ?? 'text') === 'notes' ? 'whitespace-pre-wrap font-normal' : ''}`}>{fieldPrintValue(field, t)}</dd>
                  </div>
                ))}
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
