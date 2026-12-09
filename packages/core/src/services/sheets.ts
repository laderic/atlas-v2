import type Database from 'better-sqlite3'
import type { CardSheet } from '../types'
import { isValidCellRef } from './formula'

/**
 * Planilha da ficha do card (Fase 3, 0.4.0): uma grade por card, com as
 * células guardadas em JSON na tabela `card_sheets` (chave = o card).
 * A chave da célula é a referência ("A1", "B2") e o valor é o texto
 * digitado — valor ou fórmula (começa com `=`). O cálculo vive em
 * `formula.ts` e roda no renderer a cada edição.
 */

/** No máximo 500 células com conteúdo por planilha. */
export const SHEET_MAX_CELLS = 500
/** No máximo 1000 caracteres por célula. */
export const SHEET_MAX_CELL_LENGTH = 1000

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

export function getSheet(db: Database.Database, cardId: string): CardSheet {
  const row = db.prepare(`SELECT cells FROM card_sheets WHERE card_id = ?`).get(cardId) as { cells: string } | undefined
  return { cardId, cells: row ? parseSheetCells(row.cells) : {} }
}

/** Grava a planilha inteira do card (substitui as células). */
export function saveSheet(db: Database.Database, cardId: string, cells: Record<string, string>): CardSheet {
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
export function hasSheet(db: Database.Database, cardId: string): boolean {
  const sheet = getSheet(db, cardId)
  return Object.keys(sheet.cells).length > 0
}
