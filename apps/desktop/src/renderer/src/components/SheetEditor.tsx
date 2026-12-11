import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { cellRefName, displayCellValue, evaluateSheet, isFormula, parseCellRef, spreadsheetBounds, spreadsheetMergeMap, type SpreadsheetCellStyle, type SpreadsheetSheetData } from '@atlas/core/browser'
import { translateError } from '@atlas/core/locales'
import { useLocale, useT } from '../store/locale'

/**
 * Planilha (0.4.3): grade com letras de coluna e números de linha, fórmulas
 * em português (=SOMA, =MÉDIA, =SE…) calculadas na hora, barra de fórmulas
 * mostrando a fórmula da célula selecionada. Enter confirma e desce, Tab
 * vai para a direita, Esc cancela a edição.
 *
 * Desde a 0.4.3 a grade só serve à ficha em planilha importada de um .xlsx
 * na seção Fichas (via `loadData`/`saveData`, com o layout do arquivo:
 * células mescladas, larguras, alturas e formatação) — a aba "Planilha"
 * saiu do editor de card, então o modo por `cardId` não existe mais.
 * Planilhas antigas salvas em cards continuam no banco, intactas.
 */

const DEFAULT_COLS = 8
const DEFAULT_ROWS = 12
const MAX_COLS = 100
const MAX_ROWS = 200

/** Estilo do .xlsx -> estilo da célula na tela. */
function cellStyle(style: SpreadsheetCellStyle | undefined): React.CSSProperties {
  if (!style) return {}
  const out: React.CSSProperties = {}
  if (style.bold) out.fontWeight = 700
  if (style.italic) out.fontStyle = 'italic'
  if (style.fontSize) out.fontSize = style.fontSize
  if (style.fontColor) out.color = style.fontColor
  if (style.fill) out.backgroundColor = style.fill
  if (style.align) out.textAlign = style.align
  if (style.valign) out.verticalAlign = style.valign
  if (style.border?.top) out.borderTop = '1px solid var(--line)'
  if (style.border?.right) out.borderRight = '1px solid var(--line)'
  if (style.border?.bottom) out.borderBottom = '1px solid var(--line)'
  if (style.border?.left) out.borderLeft = '1px solid var(--line)'
  return out
}

export function SheetEditor({
  loadCells,
  saveCells,
  loadData,
  saveData,
}: {
  /** Ou uma fonte própria de células (ex.: a ficha em planilha). */
  loadCells?: () => Promise<Record<string, string>>
  saveCells?: (cells: Record<string, string>) => Promise<void>
  /** Ou os dados completos da planilha, com o layout do .xlsx (0.4.2). */
  loadData?: () => Promise<SpreadsheetSheetData>
  saveData?: (data: SpreadsheetSheetData) => Promise<void>
}) {
  const t = useT()
  const locale = useLocale((s) => s.locale)
  const [data, setData] = useState<SpreadsheetSheetData>({ cells: {} })
  const [loaded, setLoaded] = useState(false)
  const [cols, setCols] = useState(DEFAULT_COLS)
  const [rows, setRows] = useState(DEFAULT_ROWS)
  const [selected, setSelected] = useState<{ col: number; row: number }>({ col: 0, row: 0 })
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const timerRef = useRef<number | undefined>(undefined)
  const inputRef = useRef<HTMLInputElement | null>(null)

  const cells = data.cells
  const results = useMemo(() => evaluateSheet(cells), [cells])
  const mergeMap = useMemo(() => spreadsheetMergeMap(data), [data])
  /** Ref da célula coberta -> canto superior esquerdo da mescla dela. */
  const coveredMaster = useMemo(() => {
    const map = new Map<string, { col: number; row: number }>()
    for (const merge of data.merges ?? []) {
      const parts = merge.split(':')
      if (parts.length !== 2) continue
      const a = parseCellRef(parts[0])
      const b = parseCellRef(parts[1])
      if (!a || !b) continue
      for (let c = a.col; c <= b.col; c++) {
        for (let r = a.row; r <= b.row; r++) {
          if (c === a.col && r === a.row) continue
          map.set(cellRefName(c, r), { col: a.col, row: a.row })
        }
      }
    }
    return map
  }, [data.merges])

  /** Canto superior esquerdo da mescla que cobre a célula (ou ela mesma). */
  const masterOf = useCallback(
    (col: number, row: number): { col: number; row: number } => coveredMaster.get(cellRefName(col, row)) ?? { col, row },
    [coveredMaster],
  )

  const master = masterOf(selected.col, selected.row)
  const selectedRef = cellRefName(master.col, master.row)
  const selectedRaw = cells[selectedRef] ?? ''

  const load = useCallback(async () => {
    setLoaded(false)
    const loadedData: SpreadsheetSheetData = loadData
      ? await loadData()
      : loadCells
        ? { cells: await loadCells() }
        : { cells: {} }
    setData(loadedData)
    // A grade cresce para caber no que existe (células, mesclas e layout).
    const bounds = spreadsheetBounds(loadedData)
    setCols(Math.max(DEFAULT_COLS, Math.min(MAX_COLS, bounds.cols + 2)))
    setRows(Math.max(DEFAULT_ROWS, Math.min(MAX_ROWS, bounds.rows + 2)))
    setLoaded(true)
  }, [loadCells, loadData])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    if (editing) inputRef.current?.focus()
  }, [editing, selected])

  const save = useCallback(
    async (next: SpreadsheetSheetData) => {
      setSaveState('saving')
      try {
        if (saveData) await saveData(next)
        else if (saveCells) await saveCells(next.cells)
        setSaveState('saved')
      } catch {
        setSaveState('error')
      }
    },
    [saveCells, saveData],
  )

  const scheduleSave = useCallback(
    (next: SpreadsheetSheetData) => {
      window.clearTimeout(timerRef.current)
      timerRef.current = window.setTimeout(() => void save(next), 700)
    },
    [save],
  )

  const setCell = (ref: string, value: string) => {
    const nextCells = { ...cells }
    if (value === '') delete nextCells[ref]
    else nextCells[ref] = value
    const next = { ...data, cells: nextCells }
    setData(next)
    scheduleSave(next)
  }

  const startEditing = (col: number, row: number, initial?: string) => {
    const m = masterOf(col, row)
    setSelected(m)
    setDraft(initial ?? cells[cellRefName(m.col, m.row)] ?? '')
    setEditing(true)
  }

  const confirmEdit = () => {
    setCell(selectedRef, draft)
    setEditing(false)
  }

  const moveSelection = (col: number, row: number) => {
    setEditing(false)
    const clamped = { col: Math.max(0, Math.min(cols - 1, col)), row: Math.max(0, Math.min(rows - 1, row)) }
    setSelected(masterOf(clamped.col, clamped.row))
  }

  const onCellKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      confirmEdit()
      moveSelection(selected.col, selected.row + 1)
    } else if (e.key === 'Tab') {
      e.preventDefault()
      confirmEdit()
      moveSelection(selected.col + 1, selected.row)
    } else if (e.key === 'Escape') {
      setEditing(false)
      setDraft(selectedRaw)
    } else if (e.key === 'ArrowDown' && !editing) {
      e.preventDefault()
      moveSelection(selected.col, selected.row + 1)
    } else if (e.key === 'ArrowUp' && !editing) {
      e.preventDefault()
      moveSelection(selected.col, selected.row - 1)
    } else if (e.key === 'ArrowRight' && !editing) {
      e.preventDefault()
      moveSelection(selected.col + 1, selected.row)
    } else if (e.key === 'ArrowLeft' && !editing) {
      e.preventDefault()
      moveSelection(selected.col - 1, selected.row)
    }
  }

  if (!loaded) {
    return <p className="text-sm text-muted">{t('sheeteditor.loading')}</p>
  }

  return (
    <div className="flex flex-col gap-2" onKeyDown={onCellKeyDown}>
      {/* Barra de fórmulas: mostra a fórmula da célula selecionada. */}
      <div className="flex items-center gap-2">
        <span className="w-12 shrink-0 rounded bg-raised px-2 py-1.5 text-center text-sm font-medium">{selectedRef}</span>
        <input
          className="min-w-0 flex-1 rounded bg-raised px-3 py-1.5 font-mono text-sm outline-none"
          value={editing ? draft : selectedRaw}
          onChange={(e) => {
            if (!editing) startEditing(selected.col, selected.row, e.target.value)
            else setDraft(e.target.value)
          }}
          onFocus={() => {
            if (!editing) startEditing(selected.col, selected.row)
          }}
          onBlur={() => {
            if (editing) confirmEdit()
          }}
          onKeyDown={(e) => {
            // Não deixa o Enter/Esc chegar no container (senão andaria 2 linhas).
            if (e.key === 'Enter') {
              e.preventDefault()
              e.stopPropagation()
              confirmEdit()
              moveSelection(selected.col, selected.row + 1)
            } else if (e.key === 'Escape') {
              e.stopPropagation()
              setEditing(false)
              setDraft(selectedRaw)
            }
          }}
          placeholder={t('sheeteditor.formulaPlaceholder')}
          aria-label={t('sheeteditor.formulaAria', { ref: selectedRef })}
        />
        <span className="shrink-0 text-xs text-muted">
          {saveState === 'saving' ? t('common.save.saving') : saveState === 'saved' ? t('sheeteditor.saved') : saveState === 'error' ? t('common.save.notSaved') : ''}
        </span>
      </div>
      <p className="text-xs text-muted">{t('sheeteditor.formulaHint')}</p>
      <div className="overflow-auto rounded-lg border border-line" role="grid" aria-label={t('sheeteditor.gridAria')}>
        <table className="table-fixed border-collapse">
          <colgroup>
            <col className="w-10" />
            {Array.from({ length: cols }, (_, c) => (
              <col key={c} style={data.colWidths?.[String(c)] ? { width: data.colWidths[String(c)] } : { width: 96 }} />
            ))}
          </colgroup>
          <thead>
            <tr>
              <th className="sticky left-0 w-10 bg-raised px-1 py-1 text-xs text-muted" aria-label={t('sheeteditor.rowsAria')} />
              {Array.from({ length: cols }, (_, c) => (
                <th key={c} className="bg-raised px-1 py-1 text-xs text-muted">
                  {cellRefName(c, 0).replace(/[0-9]/g, '')}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: rows }, (_, r) => (
              <tr key={r} style={data.rowHeights?.[String(r)] ? { height: data.rowHeights[String(r)] } : undefined}>
                <th className="sticky left-0 bg-raised px-1 py-1 text-xs text-muted">{r + 1}</th>
                {Array.from({ length: cols }, (_, c) => {
                  const ref = cellRefName(c, r)
                  const merged = mergeMap.get(ref)
                  if (merged && 'covered' in merged) return null
                  const raw = cells[ref] ?? ''
                  const isSelected = master.col === c && master.row === r
                  // Erro de fórmula no idioma (0.6.7): o motor devolve
                  // `codigo: ...` e aqui vira a mensagem traduzida.
                  const display = translateError(locale, displayCellValue(results[ref], raw))
                  const isError = results[ref] !== undefined && !results[ref].ok
                  const style = cellStyle(data.styles?.[ref])
                  return (
                    <td
                      key={ref}
                      className={`border border-line p-0 ${isSelected ? 'outline outline-2 outline-accent' : ''}`}
                      style={style}
                      colSpan={merged && !('covered' in merged) ? merged.colSpan : undefined}
                      rowSpan={merged && !('covered' in merged) ? merged.rowSpan : undefined}
                    >
                      {isSelected && editing ? (
                        <input
                          ref={inputRef}
                          className="w-full bg-panel px-2 py-1.5 font-mono text-sm outline-none"
                          value={draft}
                          onChange={(e) => setDraft(e.target.value)}
                          onBlur={() => confirmEdit()}
                          aria-label={t('sheeteditor.editCellAria', { ref })}
                        />
                      ) : (
                        <button
                          className={`block w-full truncate px-2 py-1.5 text-left text-sm ${
                            isError ? 'font-medium text-danger' : isFormula(raw) ? 'text-accent' : ''
                          }`}
                          style={{ textAlign: style.textAlign, color: style.color, fontWeight: style.fontWeight, fontStyle: style.fontStyle }}
                          onClick={() => {
                            setSelected({ col: c, row: r })
                            setEditing(false)
                          }}
                          onDoubleClick={() => startEditing(c, r)}
                          aria-label={raw ? `${t('sheeteditor.cellAria', { ref })}, ${display}` : t('sheeteditor.cellAriaEmpty', { ref })}
                        >
                          {display || '\u00a0'}
                        </button>
                      )}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex gap-2">
        <button className="rounded border border-line px-3 py-1.5 text-sm" onClick={() => setCols((v) => Math.min(MAX_COLS, v + 1))}>
          {t('sheeteditor.addColumn')}
        </button>
        <button className="rounded border border-line px-3 py-1.5 text-sm" onClick={() => setRows((v) => Math.min(MAX_ROWS, v + 1))}>
          {t('sheeteditor.addRow')}
        </button>
      </div>
    </div>
  )
}
