import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { CharacterSheet, MediaItem, PdfFormField, SheetField, SheetFieldKind, SimpleSheetData, SpreadsheetSheetData } from '@atlas/core'
import { cellRefName, displayCellValue, evaluateSheet, SHEET_TEMPLATES, spreadsheetBounds, spreadsheetMergeMap } from '@atlas/core/browser'
import { safeCall } from '../lib/safeApi'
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

const KIND_LABEL: Record<string, string> = {
  simples: 'Ficha simples',
  planilha: 'Planilha',
  pdf: 'PDF importado',
}

/** Tipos de campo da ficha simples (0.4.2) — o que o "+ Campo" oferece. */
const FIELD_KINDS: { kind: SheetFieldKind; label: string; hint: string }[] = [
  { kind: 'text', label: 'Texto (1 linha)', hint: 'Nome, local, um valor curto' },
  { kind: 'notes', label: 'Bloco de notas', hint: 'Texto longo, anotações livres' },
  { kind: 'dots', label: 'Bolinhas', hint: 'Ex.: Carisma ○○○○○ — clica para marcar' },
  { kind: 'number', label: 'Número', hint: 'Vida, nível, ouro…' },
  { kind: 'date', label: 'Data', hint: 'Uma data' },
  { kind: 'checkbox', label: 'Caixa de seleção', hint: 'Sim ou não' },
  { kind: 'select', label: 'Lista de opções', hint: 'Uma opção entre várias' },
]

function fieldKindLabel(kind: SheetFieldKind): string {
  return FIELD_KINDS.find((k) => k.kind === kind)?.label ?? 'Texto (1 linha)'
}

/** Bolinhas clicáveis: `value` é o nº de bolinhas marcadas, em texto. */
function DotsInput({ field, onChange }: { field: SheetField; onChange: (value: string) => void }) {
  const total = field.dots ?? 5
  // Se a quantidade diminuiu depois de marcar, mostra no máximo o total.
  const marked = Math.min(Number(field.value) || 0, total)
  return (
    <span className="flex min-w-0 flex-1 items-center gap-1" role="group" aria-label={`${field.label}: ${marked} de ${total} bolinhas marcadas`}>
      {Array.from({ length: total }, (_, i) => (
        <button
          key={i}
          type="button"
          className="text-xl leading-none text-accent"
          onClick={() => onChange(String(marked === i + 1 ? 0 : i + 1))}
          aria-label={`${field.label}: ${i + 1} bolinha${i + 1 === 1 ? '' : 's'}${marked === i + 1 ? ' (marcada)' : ''}`}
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
            await safeCall('Não foi possível salvar a ficha', () => window.atlas.fichas.update(sheet.id, { data: { sections: next } }))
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
        {saveState === 'saving' ? 'Salvando…' : saveState === 'saved' ? 'Salvo' : saveState === 'error' ? 'Não salvo — tente de novo' : 'Os campos salvam sozinhos.'}
      </p>
      {sections.map((section, si) => (
        <section key={section.id} className="flex flex-col gap-2 rounded-xl border border-line bg-panel p-4" aria-label={`Seção ${section.title}`}>
          <div className="flex items-center gap-2">
            <input
              className="min-w-0 flex-1 rounded bg-raised px-3 py-1.5 font-serif text-lg outline-none"
              value={section.title}
              onChange={(e) => {
                const next = sections.map((s, i) => (i === si ? { ...s, title: e.target.value } : s))
                setNext(next)
              }}
              aria-label="Título da seção"
            />
            <button
              className="shrink-0 rounded border border-line px-2 py-1 text-xs text-danger"
              onClick={() => setNext(sections.filter((_, i) => i !== si))}
              aria-label={`Remover seção ${section.title}`}
            >
              Remover seção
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
                    placeholder="Rótulo"
                    aria-label="Rótulo do campo"
                  />
                  {kind === 'notes' ? (
                    <textarea
                      spellCheck
                      lang="pt-BR"
                      className="min-w-0 flex-1 resize-y rounded bg-raised px-3 py-2 text-sm outline-none"
                      rows={4}
                      value={field.value}
                      onChange={(e) => updateField(si, fi, { value: e.target.value })}
                      placeholder="Escreva aqui…"
                      aria-label={`Anotações de ${field.label || 'campo'}`}
                    />
                  ) : kind === 'dots' ? (
                    <DotsInput field={field} onChange={(value) => updateField(si, fi, { value })} />
                  ) : kind === 'checkbox' ? (
                    <label className="flex min-w-0 flex-1 items-center gap-2 text-sm">
                      <input type="checkbox" checked={field.value === 'true'} onChange={(e) => updateField(si, fi, { value: e.target.checked ? 'true' : 'false' })} aria-label={field.label || 'Caixa de seleção'} />
                      {field.value === 'true' ? 'Sim' : 'Não'}
                    </label>
                  ) : kind === 'select' ? (
                    <select
                      className="min-w-0 flex-1 rounded bg-raised px-3 py-2 text-sm outline-none"
                      value={field.value}
                      onChange={(e) => updateField(si, fi, { value: e.target.value })}
                      aria-label={`Valor de ${field.label || 'campo'}`}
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
                      aria-label={`Data de ${field.label || 'campo'}`}
                    />
                  ) : kind === 'number' ? (
                    <input
                      type="number"
                      className="min-w-0 flex-1 rounded bg-raised px-3 py-2 text-sm outline-none"
                      value={field.value}
                      onChange={(e) => updateField(si, fi, { value: e.target.value })}
                      placeholder="0"
                      aria-label={`Número de ${field.label || 'campo'}`}
                    />
                  ) : (
                    <input
                      className="min-w-0 flex-1 rounded bg-raised px-3 py-2 text-sm outline-none"
                      value={field.value}
                      onChange={(e) => updateField(si, fi, { value: e.target.value })}
                      placeholder="Valor"
                      aria-label={`Valor de ${field.label || 'campo'}`}
                    />
                  )}
                  <button
                    className="shrink-0 rounded border border-line px-2 py-1 text-xs text-danger"
                    onClick={() => {
                      const next = sections.map((s, i) => (i === si ? { ...s, fields: s.fields.filter((_, j) => j !== fi) } : s))
                      setNext(next)
                    }}
                    aria-label={`Remover campo ${field.label}`}
                  >
                    ×
                  </button>
                </div>
                <div className="flex items-center gap-2 pl-48 text-xs text-muted">
                  <span>{fieldKindLabel(kind)}</span>
                  {kind === 'dots' && (
                    <label className="flex items-center gap-1">
                      Bolinhas:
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
                        aria-label={`Quantas bolinhas em ${field.label}`}
                      />
                    </label>
                  )}
                  {kind === 'select' && (
                    <label className="flex min-w-0 flex-1 items-center gap-1">
                      Opções (separadas por vírgula):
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
                        placeholder="Vivo, Morto, Desconhecido"
                        aria-label={`Opções de ${field.label}`}
                      />
                    </label>
                  )}
                </div>
              </div>
            )
          })}
          {addingTo === si ? (
            <div className="flex flex-col gap-2 rounded-lg border border-line bg-raised p-3" role="group" aria-label="Escolher o tipo do novo campo">
              <p className="text-sm font-medium">Novo campo — que tipo?</p>
              <input
                className="rounded bg-panel px-3 py-2 text-sm outline-none"
                value={newFieldLabel}
                onChange={(e) => setNewFieldLabel(e.target.value)}
                placeholder="Nome do campo…"
                aria-label="Nome do novo campo"
              />
              <div className="flex flex-col gap-1">
                {FIELD_KINDS.map((k) => (
                  <label key={k.kind} className="flex cursor-pointer items-center gap-2 text-sm">
                    <input type="radio" name={`field-kind-${section.id}`} checked={newFieldKind === k.kind} onChange={() => setNewFieldKind(k.kind)} />
                    <span className="font-medium">{k.label}</span>
                    <span className="text-muted">{k.hint}</span>
                  </label>
                ))}
              </div>
              {newFieldKind === 'dots' && (
                <label className="flex items-center gap-2 text-sm">
                  Quantas bolinhas?
                  <input
                    type="number"
                    min={1}
                    max={10}
                    className="w-16 rounded bg-panel px-2 py-1 text-sm outline-none"
                    value={newFieldDots}
                    onChange={(e) => setNewFieldDots(Math.max(1, Math.min(10, Number(e.target.value) || 5)))}
                    aria-label="Quantas bolinhas no novo campo"
                  />
                </label>
              )}
              {newFieldKind === 'select' && (
                <input
                  className="rounded bg-panel px-3 py-2 text-sm outline-none"
                  value={newFieldOptions}
                  onChange={(e) => setNewFieldOptions(e.target.value)}
                  placeholder="Opções separadas por vírgula: Vivo, Morto, Desconhecido"
                  aria-label="Opções do novo campo"
                />
              )}
              <div className="flex gap-2">
                <button
                  className="rounded bg-accent px-3 py-1.5 text-sm font-medium text-accent-ink disabled:opacity-40"
                  disabled={!newFieldLabel.trim()}
                  onClick={() => addField(si)}
                >
                  Criar campo
                </button>
                <button className="rounded border border-line px-3 py-1.5 text-sm" onClick={() => setAddingTo(null)}>
                  Cancelar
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
              + Campo
            </button>
          )}
        </section>
      ))}
      <button
        className="self-start rounded border border-line px-3 py-2 text-sm"
        onClick={() => setNext([...sections, { id: newId(), title: 'Nova seção', fields: [] }])}
      >
        + Seção
      </button>
    </div>
  )
}

/* ---------------- visualizador e campos do PDF ---------------- */

function PdfSheetPanel({ sheet, onSaved }: { sheet: CharacterSheet; onSaved: (updated: CharacterSheet) => void }) {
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
      const item = await safeCall('Não foi possível carregar o PDF', () => window.atlas.media.get(sheet.fileMediaId!))
      if (!alive) return
      setMediaItem(item)
      const info = await safeCall('Não foi possível ler os campos do PDF', () => window.atlas.fichas.pdfFields(sheet.id))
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
      const updated = await safeCall('Não foi possível salvar o preenchimento', () => window.atlas.fichas.fillPdf(sheet.id, values))
      setSavedAt(updated.updatedAt)
      onSaved(updated)
    } finally {
      setSaving(false)
    }
  }

  if (!mediaItem) {
    return <p className="text-sm text-muted">Carregando o PDF…</p>
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      {fieldsError && <p className="text-sm text-danger">{fieldsError}</p>}
      <PdfViewer
        filePath={mediaItem.filePath}
        fields={fields}
        values={values}
        onChange={(name, value) => setValues((prev) => ({ ...prev, [name]: value }))}
        onSave={() => void saveFill()}
        saving={saving}
        savedAt={savedAt}
      />
      {!fillable && <p className="text-sm text-muted">Este PDF não tem campos para preencher — dá para visualizar e guardar, mas os campos não são editáveis.</p>}
    </div>
  )
}

/* ---------------- impressão da ficha ---------------- */

function fieldPrintValue(field: SheetField): string {
  const kind = field.kind ?? 'text'
  if (kind === 'dots') {
    const total = field.dots ?? 5
    const marked = Number(field.value) || 0
    return Array.from({ length: total }, (_, i) => (i < marked ? '●' : '○')).join(' ')
  }
  if (kind === 'checkbox') return field.value === 'true' ? 'Sim' : 'Não'
  return field.value === '' ? '—' : field.value
}

function PrintCharacterSheet({ sheet, onClose }: { sheet: CharacterSheet; onClose: () => void }) {
  // Os dados da ficha no estado do pai ficam desatualizados quando o
  // editor salva (a planilha e a ficha simples salvam direto no banco) —
  // a prévia busca os dados frescos ao abrir, senão imprimiria vazio.
  const [fresh, setFresh] = useState<CharacterSheet>(sheet)
  const linkedCard = useWorkspace((s) => s.cards.find((c) => c.id === fresh.cardId)) ?? null
  useEffect(() => {
    let alive = true
    void (async () => {
      const latest = await safeCall('Não foi possível carregar a ficha para imprimir', () => window.atlas.fichas.get(sheet.id))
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
    <div id="print-overlay" className="fixed inset-0 z-50 flex flex-col items-center overflow-auto bg-black/70 p-6" role="dialog" aria-modal="true" aria-label={`Prévia da ficha ${fresh.name}`}>
      <div className="print-controls mb-4 flex w-full max-w-3xl items-center justify-between">
        <h2 className="font-serif text-xl text-white">Prévia da ficha — {fresh.name}</h2>
        <div className="flex gap-2">
          <button className="rounded bg-accent px-4 py-2 text-sm font-medium text-accent-ink" onClick={() => window.print()}>
            Imprimir
          </button>
          <button className="rounded border border-line bg-panel px-4 py-2 text-sm" onClick={onClose}>
            Fechar
          </button>
        </div>
      </div>
      <div id="print-sheet" className="w-full max-w-3xl rounded-lg bg-white p-8 text-black shadow-xl">
        <header className="border-b-2 border-black pb-4">
          <p className="text-sm uppercase tracking-wide text-neutral-500">{KIND_LABEL[fresh.kind] ?? fresh.kind}</p>
          <h1 className="mt-1 font-serif text-3xl font-bold">{fresh.name}</h1>
          {linkedCard && <p className="mt-1 text-sm text-neutral-500">Card ligado: {linkedCard.title}</p>}
        </header>
        {fresh.kind === 'simples' &&
          simple.map((section) => (
            <section key={section.id} className="mt-6">
              <h2 className="font-serif text-lg font-bold">{section.title}</h2>
              <dl className="mt-2 grid grid-cols-2 gap-x-6 gap-y-2">
                {section.fields.map((field) => (
                  <div key={field.id} className="flex flex-col">
                    <dt className="text-sm text-neutral-500">{field.label}</dt>
                    <dd className={`font-medium ${(field.kind ?? 'text') === 'notes' ? 'whitespace-pre-wrap font-normal' : ''}`}>{fieldPrintValue(field)}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        {fresh.kind === 'planilha' && bounds.cols > 0 && bounds.rows > 0 && (
          <section className="mt-6">
            <h2 className="font-serif text-lg font-bold">Planilha</h2>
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
                          {displayCellValue(results[ref], raw)}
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
            <p className="text-sm">Ficha em PDF importada — para imprimir o documento, abra o visualizador do PDF e use a impressão dele.</p>
          </section>
        )}
      </div>
    </div>,
    document.body,
  )
}

/* ---------------- tela principal ---------------- */

export function CharacterSheetsView({ worldId, openSheetId }: { worldId: string; openSheetId?: string | null }) {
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
      const list = await safeCall('Não foi possível carregar as fichas', () => window.atlas.fichas.list(worldId))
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
            {KIND_LABEL[sheet.kind] ?? sheet.kind}
            {sheet.cardId ? ` · Ficha de ${linkedCard?.title ?? 'card'}` : template?.cardTypes?.length ? ` · Para card de ${template.cardTypes.join(' ou ')}` : ' · Base'}
          </span>
        </button>
        <button
          className="shrink-0 rounded border border-line px-2 py-1 text-xs text-danger"
          onClick={() => setSheetToDelete(sheet)}
          aria-label={`Apagar ficha ${sheet.name}`}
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
        return typeName !== null && (template.cardTypes ?? []).includes(typeName)
      })
    },
    [sheets, cardTypeName],
  )

  const createFromTemplate = async (templateId: string) => {
    if (!newName.trim()) return
    const created = await safeCall('Não foi possível criar a ficha', () => window.atlas.fichas.create(worldId, { name: newName.trim(), templateId }))
    setSheets((prev) => [...prev, created])
    setSelectedId(created.id)
    setShowTemplates(false)
    setNewName('')
  }

  const deleteSheet = async () => {
    if (!sheetToDelete) return
    await safeCall('Não foi possível apagar a ficha', () => window.atlas.fichas.remove(sheetToDelete.id))
    setSheets((prev) => prev.filter((s) => s.id !== sheetToDelete.id))
    if (selectedId === sheetToDelete.id) setSelectedId(null)
    setSheetToDelete(null)
  }

  const copySheetForCard = async (cardId: string) => {
    if (!copySource) return
    const card = cards.find((c) => c.id === cardId)
    if (!card) return
    const copy = await safeCall('Não foi possível criar a cópia da ficha', () => window.atlas.fichas.copy(copySource.id, { name: `Ficha de ${card.title}`, cardId }))
    setSheets((prev) => [...prev, copy])
    setSelectedId(copy.id)
    setCopySource(null)
  }

  const importXlsxFile = async (file: File) => {
    const path = window.atlas.media.getPathForFile(file)
    const result = await safeCall('Não foi possível importar o Excel', () => window.atlas.fichas.importXlsx(worldId, { filePath: path, name: file.name.replace(/\.xlsx$/i, '') }))
    setSheets((prev) => [...prev, result.sheet])
    setSelectedId(result.sheet.id)
    const notes: string[] = []
    if (result.sheetCount > 1) notes.push(`O arquivo tem ${result.sheetCount} planilhas — só a primeira ("${result.sheetName}") foi importada.`)
    if (result.warnings.length > 0) {
      notes.push(`Planilha "${result.sheetName}" importada — ${result.warnings.length} ${result.warnings.length === 1 ? 'célula ficou' : 'células ficaram'} só com o valor calculado:`)
      notes.push(...result.warnings.slice(0, 8).map((w) => `${w.ref}: ${w.reason}`))
    }
    if (notes.length > 0) setImportWarnings(notes)
  }

  const importPdfFile = async (file: File) => {
    const path = window.atlas.media.getPathForFile(file)
    const result = await safeCall('Não foi possível importar o PDF', () => window.atlas.fichas.importPdf(worldId, { filePath: path, name: file.name.replace(/\.pdf$/i, '') }))
    setSheets((prev) => [...prev, result.sheet])
    setSelectedId(result.sheet.id)
    // O PDF importado vira um item da Biblioteca de mídia — recarrega a
    // lista do mundo para ele aparecer lá (e no seletor de capa) sem
    // precisar trocar de mundo ou reiniciar.
    void useWorkspace.getState().loadMedia(worldId)
    if (!result.fillable) {
      setImportWarnings(['O PDF foi guardado, mas não tem campos preenchíveis — dá para visualizar, sem preencher.'])
    }
  }

  const exportXlsx = async () => {
    if (!selected || selected.kind !== 'planilha') return
    const result = await safeCall('Não foi possível exportar o Excel', () => window.atlas.fichas.exportXlsx(selected.id))
    if (!result.cancelled) {
      if (result.warnings.length > 0) {
        setImportWarnings(['Exportado — algumas fórmulas ficaram só com o valor calculado:', ...result.warnings.slice(0, 8).map((w) => `${w.ref}: ${w.reason}`)])
      }
    }
  }

  const spreadsheetLoadData = useCallback(async (): Promise<SpreadsheetSheetData> => {
    if (!selectedId) return { cells: {} }
    const sheet = await safeCall('Não foi possível carregar a planilha', () => window.atlas.fichas.get(selectedId))
    return (sheet?.data as SpreadsheetSheetData) ?? { cells: {} }
  }, [selectedId])

  const spreadsheetSaveData = useCallback(
    async (data: SpreadsheetSheetData): Promise<void> => {
      if (!selectedId) return
      await safeCall('Não foi possível salvar a planilha', () => window.atlas.fichas.update(selectedId, { data }))
    },
    [selectedId],
  )

  if (loading) {
    return <p className="text-muted">Carregando as fichas…</p>
  }

  return (
    <div className="flex min-h-0 flex-1 gap-4">
      <aside className="flex w-72 shrink-0 flex-col gap-4 overflow-auto" aria-label="Fichas do mundo">
        <section>
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-serif text-2xl">Fichas</h2>
            <button className="rounded bg-accent px-3 py-1.5 text-sm font-medium text-accent-ink" onClick={() => setShowTemplates((v) => !v)}>
              + Nova ficha
            </button>
          </div>
          <p className="mt-1 text-sm text-muted">Fichas-base do mundo — modelo pronto ou importada de fora (PDF ou Excel). Para usar numa ficha de personagem, escolha a base no card: o Atlas cria uma cópia com o nome do card, e a base continua intacta. As cópias ficam na pasta “Fichas de cards” abaixo.</p>
          <div className="mt-3 flex flex-col gap-2">
            <button className="rounded border border-line px-3 py-2 text-sm" onClick={() => pdfInputRef.current?.click()}>
              Importar PDF
            </button>
            <button className="rounded border border-line px-3 py-2 text-sm" onClick={() => xlsxInputRef.current?.click()}>
              Importar Excel (.xlsx)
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
              aria-label="Importar ficha em PDF"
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
              aria-label="Importar ficha em Excel"
            />
          </div>
        </section>
        {showTemplates && (
          <section className="flex flex-col gap-2 rounded-xl border border-line bg-panel p-3" aria-label="Escolher um modelo de ficha">
            <h3 className="font-serif text-lg">Escolher um modelo</h3>
            <input
              className="rounded bg-raised px-3 py-2 text-sm outline-none"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Nome da ficha…"
              aria-label="Nome da nova ficha"
            />
            <div className="flex flex-col gap-2">
              {SHEET_TEMPLATES.map((template) => (
                <button
                  key={template.id}
                  className="rounded-lg border border-line bg-raised px-3 py-2 text-left hover:bg-panel disabled:opacity-40"
                  disabled={!newName.trim()}
                  onClick={() => void createFromTemplate(template.id)}
                >
                  <span className="block font-medium">{template.name}</span>
                  <span className="block text-sm text-muted">{template.description}</span>
                  <span className="block text-xs text-muted">
                    Ficha simples
                    {(template.cardTypes ?? []).length > 0 ? ` · Para card de ${(template.cardTypes ?? []).join(' ou ')}` : ''}
                  </span>
                </button>
              ))}
            </div>
            <p className="text-xs text-muted">Depois de criar, a ficha é sua: dá para mudar os campos, as seções e o nome.</p>
          </section>
        )}
        <section>
          <ul className="flex flex-col gap-1">
            {bases.map((sheet) => renderSheetItem(sheet))}
            {bases.length === 0 && <li className="text-sm text-muted">Nenhuma ficha-base ainda — escolha um modelo ou importe uma pronta.</li>}
          </ul>
        </section>
        {/* Pasta fixa "Fichas de cards" (0.4.3): toda cópia criada a partir
            de um card cai aqui dentro; as bases continuam na lista acima.
            Nasce fechada — clica para abrir e ver as fichas dos personagens. */}
        <section aria-label="Fichas de cards">
          <button
            className="flex w-full items-center gap-2 rounded-lg border border-line bg-panel px-3 py-2 text-left hover:bg-raised"
            onClick={() => setCardCopiesOpen((v) => !v)}
            aria-expanded={cardCopiesOpen}
            aria-label={`Fichas de cards, ${cardCopies.length} ${cardCopies.length === 1 ? 'ficha' : 'fichas'}${cardCopiesOpen ? ' — recolher' : ' — abrir'}`}
          >
            <span aria-hidden>{cardCopiesOpen ? '▾' : '▸'}</span>
            <span className="font-medium">Fichas de cards</span>
            <span className="text-xs text-muted">({cardCopies.length})</span>
          </button>
          {cardCopiesOpen && (
            <ul className="mt-1 flex flex-col gap-1 pl-3">
              {cardCopies.map((sheet) => renderSheetItem(sheet))}
              {cardCopies.length === 0 && <li className="text-sm text-muted">Nenhuma ficha de card ainda — escolha uma ficha-base num card para criar a cópia dele aqui.</li>}
            </ul>
          )}
        </section>
      </aside>

      <section className="flex min-w-0 flex-1 flex-col gap-3 overflow-auto" aria-label="Editor da ficha">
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
                    void safeCall('Não foi possível renomear a ficha', () => window.atlas.fichas.update(selected.id, { name: e.target.value.trim() }))
                  }
                }}
                aria-label="Nome da ficha"
              />
              <span className="shrink-0 rounded border border-line px-2 py-1 text-xs text-muted">{KIND_LABEL[selected.kind] ?? selected.kind}</span>
              {selected.cardId === null && (
                <button className="shrink-0 rounded bg-accent px-3 py-1.5 text-sm font-medium text-accent-ink" onClick={() => setCopySource(selected)}>
                  Usar como base
                </button>
              )}
              <button className="shrink-0 rounded border border-line px-3 py-1.5 text-sm" onClick={() => setShowPrint(true)}>
                Imprimir ficha
              </button>
              {selected.kind === 'planilha' && (
                <button className="shrink-0 rounded border border-line px-3 py-1.5 text-sm" onClick={() => void exportXlsx()}>
                  Exportar .xlsx
                </button>
              )}
            </div>
            {selected.cardId ? (
              <p className="text-sm text-muted">
                Ficha de {cards.find((c) => c.id === selected.cardId)?.title ?? 'card'} — esta é a cópia do card; a base continua intacta na lista de fichas.
              </p>
            ) : (
              <p className="text-sm text-muted">Ficha-base — não é editada direto no card: use “Usar como base” para criar uma cópia com o nome do card.</p>
            )}
            <label className="flex items-center gap-2 text-sm">
              <span className="text-muted">Card ligado</span>
              <select
                className="rounded bg-panel px-3 py-2 outline-none"
                value={selected.cardId ?? ''}
                onChange={(e) => {
                  const cardId = e.target.value === '' ? null : e.target.value
                  void (async () => {
                    const updated = await safeCall('Não foi possível ligar o card', () => window.atlas.fichas.update(selected.id, { cardId }))
                    setSheets((prev) => prev.map((s) => (s.id === updated.id ? updated : s)))
                  })()
                }}
                aria-label="Card ligado à ficha"
              >
                <option value="">Nenhum</option>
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
            <h3 className="font-serif text-2xl">Escolha uma ficha</h3>
            <p className="text-muted">Crie a partir de um modelo pronto ou importe uma ficha em PDF ou Excel.</p>
          </div>
        )}
      </section>

      {sheetToDelete !== null && (
        <ConfirmDialog
          title="Apagar ficha?"
          message={`A ficha "${sheetToDelete.name}" será apagada.${sheetToDelete.kind === 'pdf' ? ' O PDF importado sai junto, se nenhuma outra ficha usar ele.' : ''}`}
          confirmLabel="Apagar"
          onCancel={() => setSheetToDelete(null)}
          onConfirm={() => void deleteSheet()}
        />
      )}
      {copySource !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-label={`Criar cópia de ${copySource.name}`}>
          <div className="w-full max-w-lg rounded-lg bg-panel p-5 shadow-xl">
            <h2 className="font-serif text-xl">Usar “{copySource.name}” como base</h2>
            <p className="mt-1 text-sm text-muted">Escolha o card que vai receber a cópia — ela nasce com o nome do card e é a cópia que você edita; a base continua intacta.</p>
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
                      {typeName ? `Card de ${typeName}` : 'Card sem tipo'}
                      {!eligible ? ' — esta ficha não serve para este tipo de card' : ''}
                    </span>
                  </button>
                )
              })}
              {cards.length === 0 && <p className="text-sm text-muted">Nenhum card neste mundo ainda — crie um card primeiro.</p>}
            </div>
            <div className="mt-5 flex justify-end">
              <button className="rounded border border-line px-4 py-2" onClick={() => setCopySource(null)}>
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}
      {showPrint && selected && <PrintCharacterSheet sheet={selected} onClose={() => setShowPrint(false)} />}
      {importWarnings !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-label="Importação com avisos">
          <div className="w-full max-w-lg rounded-lg bg-panel p-5 shadow-xl">
            <h2 className="font-serif text-xl">Importação com avisos</h2>
            <ul className="mt-2 flex flex-col gap-1 text-sm text-muted">
              {importWarnings.map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
            <div className="mt-5 flex justify-end">
              <button className="rounded bg-accent px-4 py-2 font-medium text-accent-ink" onClick={() => setImportWarnings(null)}>
                Entendi
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
