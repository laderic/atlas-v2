import type { SqliteDatabase } from '../db/database'
import { ensure0652 } from '../db/migrations'
import type {
  CustomBoard,
  CustomBoardColumn,
  CustomBoardPlacement,
  CustomBoardsData,
} from '../types'
import { secretCardIds, stripSecretText, type PlayerViewOptions } from './secrets'
import { newId } from './store'

/**
 * Quadros livres dos cards (0.6.52, pedido do laderic: "na parte de
 * quadros deixe que possa criar quadros novos na parte de cards, aí a
 * pessoa pode organizar em quadros que ela quer").
 *
 * Além dos quadros automáticos da visão Quadro (Canon/Rascunho e
 * propriedade de escolha, 0.6.49), a pessoa cria os quadros dela por
 * mundo — nome próprio, colunas próprias (criar, renomear, apagar,
 * reordenar) — e arrasta os cards entre as colunas. A posição é por
 * quadro: o mesmo card pode estar em quadros diferentes, em colunas
 * diferentes. Card sem posição num quadro aparece na entrada
 * "Sem coluna" da tela. Apagar quadro ou coluna apaga só as posições
 * (FK em cascata) — card nenhum é apagado junto.
 *
 * Modo jogador: a leitura sai filtrada na origem (posição de card
 * secreto fora, trecho `||…||` fora do nome do quadro/coluna) e a
 * escrita é recusada no main, como as outras. Na cópia do jogador os
 * quadros viajam com as posições só dos cards públicos
 * (`filterTablesForPlayer`).
 */

const MAX_NAME = 80

function cleanName(value: unknown): string {
  return typeof value === 'string' ? value.trim().slice(0, MAX_NAME) : ''
}

function assertWorld(db: SqliteDatabase, worldId: string): void {
  const world = db.prepare(`SELECT id FROM worlds WHERE id = ?`).get(worldId) as { id: string } | undefined
  if (!world) throw new Error('world-not-found')
}

function boardRow(db: SqliteDatabase, boardId: string): Record<string, unknown> {
  const row = db.prepare(`SELECT * FROM card_boards WHERE id = ?`).get(boardId) as
    | Record<string, unknown>
    | undefined
  if (!row) throw new Error('card-board-not-found')
  return row
}

function columnRow(db: SqliteDatabase, columnId: string): Record<string, unknown> {
  const row = db.prepare(`SELECT * FROM card_board_columns WHERE id = ?`).get(columnId) as
    | Record<string, unknown>
    | undefined
  if (!row) throw new Error('card-board-column-not-found')
  return row
}

function rowToBoard(row: Record<string, unknown>): CustomBoard {
  return {
    id: String(row.id),
    worldId: String(row.world_id),
    name: String(row.name ?? ''),
    seq: Number(row.seq ?? 0),
    createdAt: Number(row.created_at ?? 0),
    updatedAt: Number(row.updated_at ?? 0),
  }
}

function rowToColumn(row: Record<string, unknown>): CustomBoardColumn {
  return {
    id: String(row.id),
    boardId: String(row.board_id),
    name: String(row.name ?? ''),
    seq: Number(row.seq ?? 0),
    createdAt: Number(row.created_at ?? 0),
    updatedAt: Number(row.updated_at ?? 0),
  }
}

function rowToPlacement(row: Record<string, unknown>): CustomBoardPlacement {
  return {
    boardId: String(row.board_id),
    cardId: String(row.card_id),
    columnId: String(row.column_id),
    seq: Number(row.seq ?? 0),
    updatedAt: Number(row.updated_at ?? 0),
  }
}

/**
 * Todos os quadros livres do mundo, com colunas e posições, já em
 * ordem. No modo jogador, posição de card secreto não sai daqui e
 * trecho secreto some do nome do quadro e da coluna.
 */
export function listCustomBoards(
  db: SqliteDatabase,
  worldId: string,
  opts: PlayerViewOptions = {},
): CustomBoardsData {
  ensure0652(db)
  const boards = (
    db
      .prepare(`SELECT * FROM card_boards WHERE world_id = ? ORDER BY seq, created_at`)
      .all(worldId) as Record<string, unknown>[]
  ).map(rowToBoard)
  const boardIds = boards.map((b) => b.id)
  if (boardIds.length === 0) return { worldId, boards: [], columns: [], placements: [] }
  const marks = boardIds.map(() => '?').join(', ')
  const columns = (
    db
      .prepare(`SELECT * FROM card_board_columns WHERE board_id IN (${marks}) ORDER BY seq, created_at`)
      .all(...boardIds) as Record<string, unknown>[]
  ).map(rowToColumn)
  let placements = (
    db
      .prepare(`SELECT * FROM card_board_cards WHERE board_id IN (${marks}) ORDER BY seq, updated_at`)
      .all(...boardIds) as Record<string, unknown>[]
  ).map(rowToPlacement)
  if (opts.playerMode) {
    const secretIds = secretCardIds(db, worldId)
    placements = placements.filter((p) => !secretIds.has(p.cardId))
    return {
      worldId,
      boards: boards.map((b) => ({ ...b, name: stripSecretText(b.name) })),
      columns: columns.map((c) => ({ ...c, name: stripSecretText(c.name) })),
      placements,
    }
  }
  return { worldId, boards, columns, placements }
}

/** Cria um quadro livre no mundo (nome obrigatório). Devolve tudo. */
export function createCustomBoard(
  db: SqliteDatabase,
  worldId: string,
  name: string,
): CustomBoardsData {
  ensure0652(db)
  assertWorld(db, worldId)
  const clean = cleanName(name)
  if (!clean) throw new Error('card-board-name-required')
  const now = Date.now()
  const seq = (
    db
      .prepare(`SELECT COALESCE(MAX(seq), -1) + 1 AS next FROM card_boards WHERE world_id = ?`)
      .get(worldId) as { next: number }
  ).next
  db.prepare(
    `INSERT INTO card_boards (id, world_id, name, seq, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(newId(), worldId, clean, seq, now, now)
  return listCustomBoards(db, worldId)
}

/** Renomeia um quadro livre. Devolve tudo. */
export function renameCustomBoard(
  db: SqliteDatabase,
  boardId: string,
  name: string,
): CustomBoardsData {
  ensure0652(db)
  const board = boardRow(db, boardId)
  const clean = cleanName(name)
  if (!clean) throw new Error('card-board-name-required')
  db.prepare(`UPDATE card_boards SET name = ?, updated_at = ? WHERE id = ?`).run(clean, Date.now(), boardId)
  return listCustomBoards(db, String(board.world_id))
}

/**
 * Apaga um quadro livre e as colunas/posições dele (cascata). Card
 * nenhum é apagado — eles só deixam de estar neste quadro.
 */
export function removeCustomBoard(db: SqliteDatabase, boardId: string): CustomBoardsData {
  ensure0652(db)
  const board = boardRow(db, boardId)
  db.prepare(`DELETE FROM card_boards WHERE id = ?`).run(boardId)
  return listCustomBoards(db, String(board.world_id))
}

/** Cria uma coluna no fim do quadro (nome obrigatório). Devolve tudo. */
export function createCustomBoardColumn(
  db: SqliteDatabase,
  boardId: string,
  name: string,
): CustomBoardsData {
  ensure0652(db)
  const board = boardRow(db, boardId)
  const clean = cleanName(name)
  if (!clean) throw new Error('card-board-column-name-required')
  const now = Date.now()
  const seq = (
    db
      .prepare(`SELECT COALESCE(MAX(seq), -1) + 1 AS next FROM card_board_columns WHERE board_id = ?`)
      .get(boardId) as { next: number }
  ).next
  db.prepare(
    `INSERT INTO card_board_columns (id, board_id, name, seq, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(newId(), boardId, clean, seq, now, now)
  return listCustomBoards(db, String(board.world_id))
}

/** Renomeia uma coluna. Devolve tudo. */
export function renameCustomBoardColumn(
  db: SqliteDatabase,
  columnId: string,
  name: string,
): CustomBoardsData {
  ensure0652(db)
  const column = columnRow(db, columnId)
  const board = boardRow(db, String(column.board_id))
  const clean = cleanName(name)
  if (!clean) throw new Error('card-board-column-name-required')
  db.prepare(`UPDATE card_board_columns SET name = ?, updated_at = ? WHERE id = ?`).run(
    clean,
    Date.now(),
    columnId,
  )
  return listCustomBoards(db, String(board.world_id))
}

/**
 * Apaga uma coluna e as posições nela (cascata): os cards dela
 * voltam para a entrada "Sem coluna" — nenhum card é apagado.
 */
export function removeCustomBoardColumn(
  db: SqliteDatabase,
  columnId: string,
): CustomBoardsData {
  ensure0652(db)
  const column = columnRow(db, columnId)
  const board = boardRow(db, String(column.board_id))
  db.prepare(`DELETE FROM card_board_columns WHERE id = ?`).run(columnId)
  return listCustomBoards(db, String(board.world_id))
}

/** Move uma coluna uma casa para a esquerda/direita. Devolve tudo. */
export function moveCustomBoardColumn(
  db: SqliteDatabase,
  columnId: string,
  direction: 'left' | 'right',
): CustomBoardsData {
  ensure0652(db)
  const column = columnRow(db, columnId)
  const board = boardRow(db, String(column.board_id))
  const siblings = db
    .prepare(`SELECT id FROM card_board_columns WHERE board_id = ? ORDER BY seq, created_at`)
    .all(String(column.board_id)) as { id: string }[]
  const index = siblings.findIndex((s) => s.id === columnId)
  const target = direction === 'left' ? index - 1 : index + 1
  if (index >= 0 && target >= 0 && target < siblings.length) {
    const reordered = [...siblings]
    const [moved] = reordered.splice(index, 1)
    reordered.splice(target, 0, moved)
    const now = Date.now()
    db.transaction(() => {
      reordered.forEach((sibling, seq) => {
        db.prepare(`UPDATE card_board_columns SET seq = ?, updated_at = ? WHERE id = ?`).run(seq, now, sibling.id)
      })
    })()
  }
  return listCustomBoards(db, String(board.world_id))
}

/**
 * Arrasta um card para uma coluna do quadro (salva na hora), ou para
 * a entrada "Sem coluna" com `columnId = null` (tira a posição). O
 * card precisa ser do mesmo mundo do quadro e a coluna, do quadro.
 */
export function moveCardInCustomBoard(
  db: SqliteDatabase,
  boardId: string,
  cardId: string,
  columnId: string | null,
): CustomBoardsData {
  ensure0652(db)
  const board = boardRow(db, boardId)
  const worldId = String(board.world_id)
  const card = db.prepare(`SELECT id FROM cards WHERE id = ? AND world_id = ?`).get(cardId, worldId) as
    | { id: string }
    | undefined
  if (!card) throw new Error('card-not-found')
  if (columnId === null) {
    db.prepare(`DELETE FROM card_board_cards WHERE board_id = ? AND card_id = ?`).run(boardId, cardId)
    return listCustomBoards(db, worldId)
  }
  const column = columnRow(db, columnId)
  if (String(column.board_id) !== boardId) throw new Error('card-board-column-not-found')
  const seq = (
    db
      .prepare(
        `SELECT COALESCE(MAX(seq), -1) + 1 AS next FROM card_board_cards WHERE board_id = ? AND column_id = ?`,
      )
      .get(boardId, columnId) as { next: number }
  ).next
  db.prepare(
    `INSERT INTO card_board_cards (board_id, card_id, column_id, seq, updated_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(board_id, card_id) DO UPDATE SET column_id = excluded.column_id,
       seq = excluded.seq, updated_at = excluded.updated_at`,
  ).run(boardId, cardId, columnId, seq, Date.now())
  return listCustomBoards(db, worldId)
}
