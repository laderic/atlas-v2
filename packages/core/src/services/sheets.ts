import type { SqliteDatabase } from '../db/database'
import type { CardSheet, SpreadsheetCellStyle, SpreadsheetSheetData } from '../types'
import { cellRefName, isValidCellRef, parseCellRef } from './formula'
import { secretCardIds, stripSecretValue, type PlayerViewOptions } from './secrets'

/**
 * Planilha da ficha do card (Fase 3, 0.4.0): uma grade por card, com as
 * células guardadas em JSON na tabela `card_sheets` (chave = o card).
 * A chave da célula é a referência ("A1", "B2") e o valor é o texto
 * digitado — valor ou fórmula (começa com `=`). O cálculo vive em
 * `formula.ts` e roda no renderer a cada edição.
 */

/**
 * No máximo 5000 células com conteúdo por planilha (0.4.2: era 500, mas
 * uma ficha real de .xlsx passa fácil de 1000 — a do usuário tem 1332).
 * Continua sendo o freio contra arquivo patológico, não um limite de uso.
 */
export const SHEET_MAX_CELLS = 5000
/** No máximo 1000 caracteres por célula. */
export const SHEET_MAX_CELL_LENGTH = 1000

/** No máximo 5000 células com estilo por planilha importada. */
export const SHEET_MAX_STYLES = 5000
/** No máximo 500 mesclagens por planilha importada. */
export const SHEET_MAX_MERGES = 500
/** No máximo 200 colunas e 500 linhas com layout guardado. */
export const SHEET_MAX_LAYOUT_COLS = 200
export const SHEET_MAX_LAYOUT_ROWS = 500

/** Cor '#RRGGBB' ou '#AARRGGBB' (Excel) -> '#RRGGBB' ou null. */
export function normalizeHexColor(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const hex = raw.trim().replace(/^#/, '')
  if (/^[0-9a-fA-F]{6}$/.test(hex)) return `#${hex.toUpperCase()}`
  if (/^[0-9a-fA-F]{8}$/.test(hex)) return `#${hex.slice(2).toUpperCase()}`
  return null
}

/** Normaliza o estilo de UMA célula (só o que difere do padrão). */
export function normalizeCellStyle(raw: unknown): SpreadsheetCellStyle | null {
  if (typeof raw !== 'object' || raw === null) return null
  const s = raw as Record<string, unknown>
  const out: SpreadsheetCellStyle = {}
  if (s.bold === true) out.bold = true
  if (s.italic === true) out.italic = true
  const fontColor = normalizeHexColor(s.fontColor)
  if (fontColor) out.fontColor = fontColor
  if (typeof s.fontSize === 'number' && Number.isFinite(s.fontSize) && s.fontSize >= 6 && s.fontSize <= 72) out.fontSize = Math.round(s.fontSize)
  const fill = normalizeHexColor(s.fill)
  if (fill) out.fill = fill
  if (s.align === 'left' || s.align === 'center' || s.align === 'right') out.align = s.align
  if (s.valign === 'top' || s.valign === 'middle' || s.valign === 'bottom') out.valign = s.valign
  if (typeof s.border === 'object' && s.border !== null) {
    const b = s.border as Record<string, unknown>
    const border: NonNullable<SpreadsheetCellStyle['border']> = {}
    if (b.top === true) border.top = true
    if (b.right === true) border.right = true
    if (b.bottom === true) border.bottom = true
    if (b.left === true) border.left = true
    if (Object.keys(border).length > 0) out.border = border
  }
  return Object.keys(out).length > 0 ? out : null
}

/** "B1:D3" é um intervalo válido (duas refs, início antes do fim)? */
export function isValidMergeRange(raw: string): boolean {
  const m = /^([A-Z]{1,2}[0-9]{1,4}):([A-Z]{1,2}[0-9]{1,4})$/.exec(raw.trim().toUpperCase())
  if (!m) return false
  const a = parseCellRef(m[1])
  const b = parseCellRef(m[2])
  if (!a || !b) return false
  return a.col <= b.col && a.row <= b.row && (a.col !== b.col || a.row !== b.row)
}

/**
 * Normaliza os dados COMPLETOS da planilha (células + layout do .xlsx):
 * mesclagens, larguras de coluna, alturas de linha e estilos por célula.
 * Tudo que vier fora do limite ou inválido é descartado, sem quebrar o
 * resto — uma planilha importada estranha não pode derrubar a ficha.
 */
export function normalizeSpreadsheetData(raw: unknown): SpreadsheetSheetData {
  const obj = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {}
  const data: SpreadsheetSheetData = { cells: normalizeSheetCells(obj.cells) }
  if (Array.isArray(obj.merges)) {
    const merges: string[] = []
    for (const m of obj.merges as unknown[]) {
      if (merges.length >= SHEET_MAX_MERGES) break
      if (typeof m !== 'string') continue
      const clean = m.trim().toUpperCase()
      if (isValidMergeRange(clean) && !merges.includes(clean)) merges.push(clean)
    }
    if (merges.length > 0) data.merges = merges
  }
  if (typeof obj.colWidths === 'object' && obj.colWidths !== null) {
    const widths: Record<string, number> = {}
    for (const [k, v] of Object.entries(obj.colWidths as Record<string, unknown>)) {
      if (Object.keys(widths).length >= SHEET_MAX_LAYOUT_COLS) break
      const idx = Number(k)
      if (!Number.isInteger(idx) || idx < 0 || idx >= SHEET_MAX_LAYOUT_COLS) continue
      if (typeof v !== 'number' || !Number.isFinite(v)) continue
      widths[String(idx)] = Math.max(8, Math.min(400, Math.round(v)))
    }
    if (Object.keys(widths).length > 0) data.colWidths = widths
  }
  if (typeof obj.rowHeights === 'object' && obj.rowHeights !== null) {
    const heights: Record<string, number> = {}
    for (const [k, v] of Object.entries(obj.rowHeights as Record<string, unknown>)) {
      if (Object.keys(heights).length >= SHEET_MAX_LAYOUT_ROWS) break
      const idx = Number(k)
      if (!Number.isInteger(idx) || idx < 0 || idx >= SHEET_MAX_LAYOUT_ROWS) continue
      if (typeof v !== 'number' || !Number.isFinite(v)) continue
      heights[String(idx)] = Math.max(12, Math.min(200, Math.round(v)))
    }
    if (Object.keys(heights).length > 0) data.rowHeights = heights
  }
  if (typeof obj.styles === 'object' && obj.styles !== null) {
    const styles: Record<string, SpreadsheetCellStyle> = {}
    for (const [ref, style] of Object.entries(obj.styles as Record<string, unknown>)) {
      if (Object.keys(styles).length >= SHEET_MAX_STYLES) break
      if (!isValidCellRef(ref.toUpperCase())) continue
      const clean = normalizeCellStyle(style)
      if (clean) styles[ref.toUpperCase()] = clean
    }
    if (Object.keys(styles).length > 0) data.styles = styles
  }
  return data
}

/**
 * Limites da grade (cols e rows, 1-based) a partir dos dados: células,
 * mesclagens e layout. A grade da tela cresce até caber no que existe.
 */
export function spreadsheetBounds(data: SpreadsheetSheetData): { cols: number; rows: number } {
  let maxCol = 0
  let maxRow = 0
  const consider = (ref: string) => {
    const parsed = parseCellRef(ref)
    if (!parsed) return
    maxCol = Math.max(maxCol, parsed.col + 1)
    maxRow = Math.max(maxRow, parsed.row + 1)
  }
  for (const ref of Object.keys(data.cells)) consider(ref)
  for (const merge of data.merges ?? []) {
    const parts = merge.split(':')
    if (parts.length === 2) {
      consider(parts[0])
      consider(parts[1])
    }
  }
  for (const k of Object.keys(data.colWidths ?? {})) maxCol = Math.max(maxCol, Number(k) + 1)
  for (const k of Object.keys(data.rowHeights ?? {})) maxRow = Math.max(maxRow, Number(k) + 1)
  return { cols: maxCol, rows: maxRow }
}

/**
 * Mapa de mesclagem para a grade: para cada ref, ou o tamanho da mescla
 * quando a ref é o canto superior esquerdo (`{ colSpan, rowSpan }`), ou
 * `covered: true` quando a célula está coberta por outra mescla.
 */
export function spreadsheetMergeMap(data: SpreadsheetSheetData): Map<string, { colSpan: number; rowSpan: number } | { covered: true }> {
  const map = new Map<string, { colSpan: number; rowSpan: number } | { covered: true }>()
  for (const merge of data.merges ?? []) {
    const parts = merge.split(':')
    if (parts.length !== 2) continue
    const a = parseCellRef(parts[0])
    const b = parseCellRef(parts[1])
    if (!a || !b) continue
    for (let c = a.col; c <= b.col; c++) {
      for (let r = a.row; r <= b.row; r++) {
        const name = cellRefName(c, r)
        if (c === a.col && r === a.row) map.set(name, { colSpan: b.col - a.col + 1, rowSpan: b.row - a.row + 1 })
        else map.set(name, { covered: true })
      }
    }
  }
  return map
}

/** Normaliza o mapa de células: chaves em maiúsculas, sem vazias. */
export function normalizeSheetCells(raw: unknown): Record<string, string> {
  if (typeof raw !== 'object' || raw === null) return {}
  const out: Record<string, string> = {}
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const ref = String(key).toUpperCase()
    if (!isValidCellRef(ref)) continue
    if (typeof value !== 'string') continue
    const text = value.slice(0, SHEET_MAX_CELL_LENGTH)
    if (text === '') continue
    out[ref] = text
    if (Object.keys(out).length >= SHEET_MAX_CELLS) break
  }
  return out
}

export function parseSheetCells(raw: string | null | undefined): Record<string, string> {
  if (typeof raw !== 'string' || raw === '') return {}
  try {
    return normalizeSheetCells(JSON.parse(raw) as unknown)
  } catch {
    return {}
  }
}

export function getSheet(db: SqliteDatabase, cardId: string, opts?: PlayerViewOptions): CardSheet {
  if (opts?.playerMode && secretCardIds(db).has(cardId)) return { cardId, cells: {} }
  const row = db.prepare(`SELECT cells FROM card_sheets WHERE card_id = ?`).get(cardId) as { cells: string } | undefined
  const cells = row ? parseSheetCells(row.cells) : {}
  return { cardId, cells: opts?.playerMode ? stripSecretValue(cells) : cells }
}

/** Grava a planilha inteira do card (substitui as células). */
export function saveSheet(db: SqliteDatabase, cardId: string, cells: Record<string, string>): CardSheet {
  const card = db.prepare(`SELECT id FROM cards WHERE id = ?`).get(cardId) as { id: string } | undefined
  if (!card) throw new Error('card-not-found')
  const clean = normalizeSheetCells(cells)
  db.prepare(
    `INSERT INTO card_sheets (card_id, cells, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(card_id) DO UPDATE SET cells = excluded.cells, updated_at = excluded.updated_at`,
  ).run(cardId, JSON.stringify(clean), Date.now())
  return { cardId, cells: clean }
}

/** A planilha do card tem alguma célula com conteúdo? */
export function hasSheet(db: SqliteDatabase, cardId: string): boolean {
  const sheet = getSheet(db, cardId)
  return Object.keys(sheet.cells).length > 0
}
