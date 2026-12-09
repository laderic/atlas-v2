import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CharacterSheet, MediaItem, PdfFormField, SimpleSheetData } from '@atlas/core'
import { displayCellValue, evaluateSheet, SHEET_TEMPLATES } from '@atlas/core/browser'
import { mediaUrl } from '../lib/media'
import { safeCall } from '../lib/safeApi'
import { useWorkspace } from '../store/workspace'
import { ConfirmDialog } from './ConfirmDialog'
import { SheetEditor } from './SheetEditor'

/**
 * Fichas de personagem (0.4.1): seção própria na barra lateral. O usuário
 * escolhe um modelo pré-feito (Personagem RPG, NPC, Criatura ou planilha
 * em branco) e cria a ficha — ou importa uma ficha pronta de fora (PDF
 * ou Excel). A ficha simples é montada como uma parte de card: seções
 * com campos de rótulo + valor, com adicionar/remover campos e seções.
 * A planilha continua existindo como uma das opções de ficha.
 */

const KIND_LABEL: Record<string, string> = {
  simples: 'Ficha simples',
  planilha: 'Planilha',
  pdf: 'PDF importado',
}

function sheetBounds(cells: Record<string, string>): { cols: number; rows: number } | null {
  let maxCol = -1
  let maxRow = -1
  for (const ref of Object.keys(cells)) {
    const m = /^([A-Z]{1,2})([0-9]+)$/.exec(ref)
    if (!m) continue
    let col = 0
    for (const ch of m[1]) col = col * 26 + (ch.charCodeAt(0) - 64)
    maxCol = Math.max(maxCol, col)
    maxRow = Math.max(maxRow, Number(m[2]))
  }
  if (maxCol < 0 || maxRow < 0) return null
  return { cols: maxCol, rows: maxRow }
}

function colLetter(col: number): string {
  let n = col
  let out = ''
  while (n > 0) {
    const rem = (n - 1) % 26
    out = String.fromCharCode(65 + rem) + out
    n = Math.floor((n - 1) / 26)
  }
  return out
}

/* ---------------- editor da ficha simples ---------------- */

function SimpleSheetEditor({ sheet }: { sheet: CharacterSheet }) {
  const initial = (sheet.data as SimpleSheetData).sections ?? []
  const [sections, setSections] = useState(initial)
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const timerRef = useRef<number | undefined>(undefined)
  const sheetIdRef = useRef(sheet.id)

  // Trocar de ficha recarrega as seções.
  useEffect(() => {
    if (sheetIdRef.current !== sheet.id) {
      sheetIdRef.current = sheet.id
      setSections((sheet.data as SimpleSheetData).sections ?? [])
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
          {section.fields.map((field, fi) => (
            <div key={field.id} className="flex items-center gap-2">
              <input
                className="w-44 shrink-0 rounded bg-raised px-3 py-2 text-sm outline-none"
                value={field.label}
                onChange={(e) => {
                  const next = sections.map((s, i) =>
                    i === si ? { ...s, fields: s.fields.map((f, j) => (j === fi ? { ...f, label: e.target.value } : f)) } : s,
                  )
                  setNext(next)
                }}
                placeholder="Rótulo"
                aria-label="Rótulo do campo"
              />
              <input
                className="min-w-0 flex-1 rounded bg-raised px-3 py-2 text-sm outline-none"
                value={field.value}
                onChange={(e) => {
                  const next = sections.map((s, i) =>
                    i === si ? { ...s, fields: s.fields.map((f, j) => (j === fi ? { ...f, value: e.target.value } : f)) } : s,
                  )
                  setNext(next)
                }}
                placeholder="Valor"
                aria-label={`Valor de ${field.label || 'campo'}`}
              />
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
          ))}
          <button
            className="self-start rounded border border-line px-3 py-1.5 text-sm"
            onClick={() => {
              const next = sections.map((s, i) => (i === si ? { ...s, fields: [...s.fields, { id: newId(), label: '', value: '' }] } : s))
              setNext(next)
            }}
          >
            + Campo
          </button>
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

function PdfSheetPanel({ sheet }: { sheet: CharacterSheet }) {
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
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      {mediaItem ? (
        <iframe
          key={`${mediaItem.id}-${savedAt ?? sheet.updatedAt}`}
          title={`PDF da ficha ${sheet.name}`}
          src={mediaUrl(mediaItem.filePath)}
          className="min-h-[480px] w-full flex-1 rounded-lg border border-line bg-white"
        />
      ) : (
        <p className="text-sm text-muted">Carregando o PDF…</p>
      )}
      {fieldsError && <p className="text-sm text-danger">{fieldsError}</p>}
      {fillable ? (
        <section className="flex flex-col gap-2 rounded-xl border border-line bg-panel p-4" aria-label="Campos do PDF">
          <h4 className="font-serif text-lg">Preencher a ficha</h4>
          <p className="text-sm text-muted">Este PDF tem campos preenchíveis — preencha aqui e salve; os valores ficam guardados na ficha e dentro do arquivo.</p>
          {fields.map((field) => (
            <label key={field.name} className="flex items-center gap-2 text-sm">
              <span className="w-44 shrink-0 truncate text-muted" title={field.name}>
                {field.label}
              </span>
              {field.type === 'checkbox' ? (
                <input
                  type="checkbox"
                  checked={values[field.name] === true}
                  onChange={(e) => setValues((prev) => ({ ...prev, [field.name]: e.target.checked }))}
                  aria-label={field.label}
                />
              ) : field.type === 'dropdown' || field.type === 'radio' ? (
                <select
                  className="min-w-0 flex-1 rounded bg-raised px-3 py-2 outline-none"
                  value={typeof values[field.name] === 'string' ? (values[field.name] as string) : ''}
                  onChange={(e) => setValues((prev) => ({ ...prev, [field.name]: e.target.value }))}
                  aria-label={field.label}
                >
                  <option value="">—</option>
                  {(field.options ?? []).map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  className="min-w-0 flex-1 rounded bg-raised px-3 py-2 outline-none"
                  value={typeof values[field.name] === 'string' ? (values[field.name] as string) : ''}
                  onChange={(e) => setValues((prev) => ({ ...prev, [field.name]: e.target.value }))}
                  aria-label={field.label}
                />
              )}
            </label>
          ))}
          <div className="flex items-center gap-3">
            <button className="rounded bg-accent px-4 py-2 text-sm font-medium text-accent-ink disabled:opacity-40" disabled={saving} onClick={() => void saveFill()}>
              {saving ? 'Salvando…' : 'Salvar preenchimento'}
            </button>
            {savedAt !== null && <span className="text-sm text-muted">Salvo</span>}
          </div>
        </section>
      ) : (
        <p className="text-sm text-muted">Este PDF não tem campos para preencher — dá para visualizar e guardar, mas os campos não são editáveis.</p>
      )}
    </div>
  )
}

/* ---------------- impressão da ficha ---------------- */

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
  const cells = fresh.kind === 'planilha' ? ((fresh.data as { cells?: Record<string, string> }).cells ?? {}) : {}
  const results = useMemo(() => evaluateSheet(cells), [cells])
  const bounds = useMemo(() => sheetBounds(cells), [cells])

  return (
    <div id="print-overlay" className="fixed inset-0 z-50 flex flex-col items-center overflow-auto bg-black/70 p-6" role="dialog" aria-modal="true" aria-label={`Prévia da ficha ${fresh.name}`}>
      <div className="mb-4 flex w-full max-w-3xl items-center justify-between">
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
                    <dd className="font-medium">{field.value === '' ? '—' : field.value}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        {fresh.kind === 'planilha' && bounds && (
          <section className="mt-6">
            <h2 className="font-serif text-lg font-bold">Planilha</h2>
            <table className="mt-2 w-full border-collapse text-sm">
              <thead>
                <tr>
                  <th className="border border-neutral-300 bg-neutral-100 px-2 py-1" />
                  {Array.from({ length: bounds.cols }, (_, c) => (
                    <th key={c} className="border border-neutral-300 bg-neutral-100 px-2 py-1 font-medium">
                      {colLetter(c + 1)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: bounds.rows }, (_, r) => (
                  <tr key={r}>
                    <th className="border border-neutral-300 bg-neutral-100 px-2 py-1 font-medium">{r + 1}</th>
                    {Array.from({ length: bounds.cols }, (_, c) => {
                      const ref = `${colLetter(c + 1)}${r + 1}`
                      const raw = cells[ref] ?? ''
                      return (
                        <td key={ref} className="border border-neutral-300 px-2 py-1">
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
    </div>
  )
}

/* ---------------- tela principal ---------------- */

export function CharacterSheetsView({ worldId }: { worldId: string }) {
  const cards = useWorkspace((s) => s.cards)
  const [sheets, setSheets] = useState<CharacterSheet[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [showTemplates, setShowTemplates] = useState(false)
  const [newName, setNewName] = useState('')
  const [sheetToDelete, setSheetToDelete] = useState<CharacterSheet | null>(null)
  const [showPrint, setShowPrint] = useState(false)
  const [importWarnings, setImportWarnings] = useState<string[] | null>(null)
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

  const selected = sheets.find((s) => s.id === selectedId) ?? null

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

  const importXlsxFile = async (file: File) => {
    const path = window.atlas.media.getPathForFile(file)
    const result = await safeCall('Não foi possível importar o Excel', () => window.atlas.fichas.importXlsx(worldId, { filePath: path, name: file.name.replace(/\.xlsx$/i, '') }))
    setSheets((prev) => [...prev, result.sheet])
    setSelectedId(result.sheet.id)
    if (result.warnings.length > 0) {
      setImportWarnings([
        `Planilha "${result.sheetName}" importada — ${result.warnings.length} ${result.warnings.length === 1 ? 'célula ficou' : 'células ficaram'} só com o valor calculado:`,
        ...result.warnings.slice(0, 8).map((w) => `${w.ref}: ${w.reason}`),
      ])
    }
  }

  const importPdfFile = async (file: File) => {
    const path = window.atlas.media.getPathForFile(file)
    const result = await safeCall('Não foi possível importar o PDF', () => window.atlas.fichas.importPdf(worldId, { filePath: path, name: file.name.replace(/\.pdf$/i, '') }))
    setSheets((prev) => [...prev, result.sheet])
    setSelectedId(result.sheet.id)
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

  const spreadsheetLoadCells = useCallback(async (): Promise<Record<string, string>> => {
    if (!selectedId) return {}
    const sheet = await safeCall('Não foi possível carregar a planilha', () => window.atlas.fichas.get(selectedId))
    return ((sheet?.data as { cells?: Record<string, string> }).cells ?? {}) as Record<string, string>
  }, [selectedId])

  const spreadsheetSaveCells = useCallback(
    async (cells: Record<string, string>): Promise<void> => {
      if (!selectedId) return
      await safeCall('Não foi possível salvar a planilha', () => window.atlas.fichas.update(selectedId, { data: { cells } }))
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
          <p className="mt-1 text-sm text-muted">Fichas do mundo — de um modelo pronto ou importada de fora (PDF ou Excel).</p>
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
                  <span className="block text-xs text-muted">{template.kind === 'planilha' ? 'Planilha' : 'Ficha simples'}</span>
                </button>
              ))}
            </div>
            <p className="text-xs text-muted">Depois de criar, a ficha é sua: dá para mudar os campos, as seções e o nome.</p>
          </section>
        )}
        <section>
          <ul className="flex flex-col gap-1">
            {sheets.map((sheet) => (
              <li key={sheet.id} className="flex items-center gap-1">
                <button
                  className={`min-w-0 flex-1 rounded-lg border px-3 py-2 text-left ${sheet.id === selectedId ? 'border-accent bg-raised font-medium' : 'border-line bg-panel hover:bg-raised'}`}
                  onClick={() => setSelectedId(sheet.id)}
                >
                  <span className="block truncate">{sheet.name}</span>
                  <span className="block truncate text-xs text-muted">{KIND_LABEL[sheet.kind] ?? sheet.kind}</span>
                </button>
                <button
                  className="shrink-0 rounded border border-line px-2 py-1 text-xs text-danger"
                  onClick={() => setSheetToDelete(sheet)}
                  aria-label={`Apagar ficha ${sheet.name}`}
                >
                  ×
                </button>
              </li>
            ))}
            {sheets.length === 0 && <li className="text-sm text-muted">Nenhuma ficha ainda — escolha um modelo ou importe uma pronta.</li>}
          </ul>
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
              <button className="shrink-0 rounded border border-line px-3 py-1.5 text-sm" onClick={() => setShowPrint(true)}>
                Imprimir ficha
              </button>
              {selected.kind === 'planilha' && (
                <button className="shrink-0 rounded border border-line px-3 py-1.5 text-sm" onClick={() => void exportXlsx()}>
                  Exportar .xlsx
                </button>
              )}
            </div>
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
            {selected.kind === 'planilha' && <SheetEditor key={selected.id} loadCells={spreadsheetLoadCells} saveCells={spreadsheetSaveCells} />}
            {selected.kind === 'pdf' && <PdfSheetPanel key={selected.id} sheet={selected} />}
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
