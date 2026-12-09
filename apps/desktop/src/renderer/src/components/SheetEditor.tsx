import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { cellRefName, displayCellValue, evaluateSheet, isFormula } from '@atlas/core/browser'
import { safeCall } from '../lib/safeApi'

/**
 * Planilha da ficha do card (Fase 3, 0.4.0): grade com letras de coluna e
 * números de linha, fórmulas em português (=SOMA, =MÉDIA, =SE…) calculadas
 * na hora, barra de fórmulas mostrando a fórmula da célula selecionada.
 * Enter confirma e desce, Tab vai para a direita, Esc cancela a edição.
 */

const DEFAULT_COLS = 8
const DEFAULT_ROWS = 12

const FORMULA_HINT = 'Fórmulas em português: =SOMA(A1:A3) · =MÉDIA(B1:B5) · =SE(A1>10;"Alto";"Baixo") · =MÁXIMO(A1:A5) · =MÍNIMO(A1:A5) · =E(A1>1;A1<10) · =OU(A1=5;A1=6) · argumentos separados por ;'

export function SheetEditor({
  cardId,
  loadCells,
  saveCells,
}: {
  /** Planilha do card (modo original). */
  cardId?: string
  /** Ou uma fonte própria de células (ex.: a ficha em planilha). */
  loadCells?: () => Promise<Record<string, string>>
  saveCells?: (cells: Record<string, string>) => Promise<void>
}) {
  const [cells, setCells] = useState<Record<string, string>>({})
  const [loaded, setLoaded] = useState(false)
  const [cols, setCols] = useState(DEFAULT_COLS)
  const [rows, setRows] = useState(DEFAULT_ROWS)
  const [selected, setSelected] = useState<{ col: number; row: number }>({ col: 0, row: 0 })
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const timerRef = useRef<number | undefined>(undefined)
  const inputRef = useRef<HTMLInputElement | null>(null)

  const results = useMemo(() => evaluateSheet(cells), [cells])
  const selectedRef = cellRefName(selected.col, selected.row)
  const selectedRaw = cells[selectedRef] ?? ''

  const load = useCallback(async () => {
    setLoaded(false)
    const cells = loadCells ? await loadCells() : (await safeCall('Não foi possível carregar a planilha', () => window.atlas.sheets.get(cardId!))).cells
    setCells(cells)
    // A grade cresce para caber nas células que já existem.
    const refs = Object.keys(cells)
    let maxCol = DEFAULT_COLS - 1
    let maxRow = DEFAULT_ROWS - 1
    for (const ref of refs) {
      const m = /^([A-Z]{1,2})([0-9]+)$/.exec(ref)
      if (!m) continue
      let col = 0
      for (const ch of m[1]) col = col * 26 + (ch.charCodeAt(0) - 64)
      maxCol = Math.max(maxCol, col - 1)
      maxRow = Math.max(maxRow, Number(m[2]) - 1)
    }
    setCols(Math.min(26, maxCol + 2))
    setRows(Math.min(50, maxRow + 2))
    setLoaded(true)
  }, [cardId, loadCells])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    if (editing) inputRef.current?.focus()
  }, [editing, selected])

  const save = useCallback(
    async (next: Record<string, string>) => {
      setSaveState('saving')
      try {
        if (saveCells) await saveCells(next)
        else await safeCall('Não foi possível salvar a planilha', () => window.atlas.sheets.save(cardId!, next))
        setSaveState('saved')
      } catch {
        setSaveState('error')
      }
    },
    [cardId, saveCells],
  )

  const scheduleSave = useCallback(
    (next: Record<string, string>) => {
      window.clearTimeout(timerRef.current)
      timerRef.current = window.setTimeout(() => void save(next), 700)
    },
    [save],
  )

  const setCell = (ref: string, value: string) => {
    const next = { ...cells }
    if (value === '') delete next[ref]
    else next[ref] = value
    setCells(next)
    scheduleSave(next)
  }

  const startEditing = (col: number, row: number, initial?: string) => {
    setSelected({ col, row })
    setDraft(initial ?? cells[cellRefName(col, row)] ?? '')
    setEditing(true)
  }

  const confirmEdit = () => {
    setCell(selectedRef, draft)
    setEditing(false)
  }

  const moveSelection = (col: number, row: number) => {
    setEditing(false)
    setSelected({ col: Math.max(0, Math.min(cols - 1, col)), row: Math.max(0, Math.min(rows - 1, row)) })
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
    return <p className="text-sm text-muted">Carregando a planilha…</p>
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
          placeholder="Digite um valor ou uma fórmula (=SOMA(A1:A3))"
          aria-label={`Fórmula da célula ${selectedRef}`}
        />
        <span className="shrink-0 text-xs text-muted">
          {saveState === 'saving' ? 'Salvando…' : saveState === 'saved' ? 'Salvo' : saveState === 'error' ? 'Não salvo' : ''}
        </span>
      </div>
      <p className="text-xs text-muted">{FORMULA_HINT}</p>
      <div className="overflow-auto rounded-lg border border-line" role="grid" aria-label="Planilha do card">
        <table className="border-collapse">
          <thead>
            <tr>
              <th className="sticky left-0 w-10 bg-raised px-1 py-1 text-xs text-muted" aria-label="Linhas" />
              {Array.from({ length: cols }, (_, c) => (
                <th key={c} className="w-24 min-w-24 bg-raised px-1 py-1 text-xs text-muted">
                  {cellRefName(c, 0).replace(/[0-9]/g, '')}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: rows }, (_, r) => (
              <tr key={r}>
                <th className="sticky left-0 bg-raised px-1 py-1 text-xs text-muted">{r + 1}</th>
                {Array.from({ length: cols }, (_, c) => {
                  const ref = cellRefName(c, r)
                  const raw = cells[ref] ?? ''
                  const isSelected = selected.col === c && selected.row === r
                  const display = displayCellValue(results[ref], raw)
                  const isError = display === '#ERRO'
                  return (
                    <td key={ref} className={`border border-line p-0 ${isSelected ? 'outline outline-2 outline-accent' : ''}`}>
                      {isSelected && editing ? (
                        <input
                          ref={inputRef}
                          className="w-full bg-panel px-2 py-1.5 font-mono text-sm outline-none"
                          value={draft}
                          onChange={(e) => setDraft(e.target.value)}
                          onBlur={() => confirmEdit()}
                          aria-label={`Editar célula ${ref}`}
                        />
                      ) : (
                        <button
                          className={`block w-full truncate px-2 py-1.5 text-left text-sm ${
                            isError ? 'font-medium text-danger' : isFormula(raw) ? 'text-accent' : ''
                          }`}
                          onClick={() => {
                            setSelected({ col: c, row: r })
                            setEditing(false)
                          }}
                          onDoubleClick={() => startEditing(c, r)}
                          aria-label={`Célula ${ref}${raw ? `, ${display}` : ', vazia'}`}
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
        <button className="rounded border border-line px-3 py-1.5 text-sm" onClick={() => setCols((v) => Math.min(26, v + 1))}>
          + Coluna
        </button>
        <button className="rounded border border-line px-3 py-1.5 text-sm" onClick={() => setRows((v) => Math.min(50, v + 1))}>
          + Linha
        </button>
      </div>
    </div>
  )
}
