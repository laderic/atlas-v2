import type Database from 'better-sqlite3'
import type { Board, BoardEdge, BoardNode } from '../types'
import type { Locale } from '../locales'
import { translate } from '../locales'
import { newId } from './store'

/**
 * Quadros (canvas livre, Fase 2, 0.3.0): puxar cards já feitos para o
 * canvas, arrastar livremente e ligar cards com relações REAIS do banco
 * (cada aresta do quadro é também uma linha em `card_links`, relation
 * 'board' — apagar a aresta apaga o link, e vice-versa não: links de
 * menção não aparecem no quadro).
 */

function now(): number {
  return Date.now()
}

export const BOARD_LINK_RELATION = 'board'

export function rowToBoard(row: Record<string, unknown>): Board {
  return {
    id: String(row.id),
    worldId: String(row.world_id),
    name: String(row.name),
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  }
}

export function rowToBoardNode(row: Record<string, unknown>): BoardNode {
  return { id: String(row.id), boardId: String(row.board_id), cardId: String(row.card_id), x: Number(row.x), y: Number(row.y) }
}

export function rowToBoardEdge(row: Record<string, unknown>): BoardEdge {
  return {
    id: String(row.id),
    boardId: String(row.board_id),
    sourceCardId: String(row.source_card_id),
    targetCardId: String(row.target_card_id),
    label: (row.label as string | null) ?? null,
  }
}

export function listBoards(db: Database.Database, worldId: string): Board[] {
  const rows = db.prepare(`SELECT * FROM boards WHERE world_id = ? ORDER BY created_at, rowid`).all(worldId) as Record<string, unknown>[]
  return rows.map(rowToBoard)
}

export function getBoard(db: Database.Database, id: string): Board | null {
  const row = db.prepare(`SELECT * FROM boards WHERE id = ?`).get(id) as Record<string, unknown> | undefined
  return row ? rowToBoard(row) : null
}

export function createBoard(db: Database.Database, input: { worldId: string; name: string }): Board {
  const name = input.name.trim()
  if (!name) throw new Error('board-name-required')
  const world = db.prepare(`SELECT id FROM worlds WHERE id = ?`).get(input.worldId)
  if (!world) throw new Error('world-not-found')
  const board: Board = { id: newId(), worldId: input.worldId, name, createdAt: now(), updatedAt: now() }
  db.prepare(`INSERT INTO boards (id, world_id, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)`).run(
    board.id, board.worldId, board.name, board.createdAt, board.updatedAt,
  )
  return board
}

/**
 * Garante que o mundo tenha ao menos um quadro (o nome padrão segue o
 * idioma, 0.6.7) — o item Quadro da barra abre direto, sem o usuário ter
 * que criar nada. Idempotente.
 */
export function ensureBoard(db: Database.Database, worldId: string, locale: Locale = 'pt-BR'): Board {
  const existing = listBoards(db, worldId)
  if (existing.length > 0) return existing[0]
  return createBoard(db, { worldId, name: translate(locale, 'board.defaultName') })
}

export function updateBoard(db: Database.Database, id: string, patch: Partial<Pick<Board, 'name'>>): Board {
  const existing = getBoard(db, id)
  if (!existing) throw new Error('board-not-found')
  const name = (patch.name ?? existing.name).trim()
  if (!name) throw new Error('board-name-required')
  db.prepare(`UPDATE boards SET name = ?, updated_at = ? WHERE id = ?`).run(name, now(), id)
  return { ...existing, name, updatedAt: now() }
}

export function removeBoard(db: Database.Database, id: string): void {
  // Nós e arestas somem junto (FK CASCADE); os links 'board' dos cards
  // ligados por ESTE quadro são removidos — os de menção ficam.
  db.transaction(() => {
    const edges = db.prepare(`SELECT source_card_id, target_card_id FROM board_edges WHERE board_id = ?`).all(id) as { source_card_id: string; target_card_id: string }[]
    for (const e of edges) {
      db.prepare(`DELETE FROM card_links WHERE source_card_id = ? AND target_card_id = ? AND relation = ?`).run(e.source_card_id, e.target_card_id, BOARD_LINK_RELATION)
    }
    db.prepare(`DELETE FROM boards WHERE id = ?`).run(id)
  })()
}

/* ---------------- nós (cards no canvas) ---------------- */

export function listBoardNodes(db: Database.Database, boardId: string): BoardNode[] {
  const rows = db.prepare(`SELECT * FROM board_nodes WHERE board_id = ? ORDER BY rowid`).all(boardId) as Record<string, unknown>[]
  return rows.map(rowToBoardNode)
}

export function addBoardNode(db: Database.Database, input: { boardId: string; cardId: string; x: number; y: number }): BoardNode {
  const board = getBoard(db, input.boardId)
  if (!board) throw new Error('board-not-found')
  const card = db.prepare(`SELECT id, world_id FROM cards WHERE id = ?`).get(input.cardId) as { id: string; world_id: string } | undefined
  if (!card) throw new Error('card-not-found')
  if (card.world_id !== board.worldId) throw new Error('node-card-outro-mundo: só cards do mesmo mundo vão para o quadro')
  if (!Number.isFinite(input.x) || !Number.isFinite(input.y)) throw new Error('node-posicao-invalida')
  const existing = db.prepare(`SELECT * FROM board_nodes WHERE board_id = ? AND card_id = ?`).get(input.boardId, input.cardId) as Record<string, unknown> | undefined
  if (existing) {
    // O card já está no quadro: puxar de novo move o nó, não duplica.
    db.prepare(`UPDATE board_nodes SET x = ?, y = ? WHERE id = ?`).run(input.x, input.y, String(existing.id))
    return { ...rowToBoardNode(existing), x: input.x, y: input.y }
  }
  const node: BoardNode = { id: newId(), boardId: input.boardId, cardId: input.cardId, x: input.x, y: input.y }
  db.prepare(`INSERT INTO board_nodes (id, board_id, card_id, x, y) VALUES (?, ?, ?, ?, ?)`).run(node.id, node.boardId, node.cardId, node.x, node.y)
  return node
}

export function moveBoardNode(db: Database.Database, id: string, x: number, y: number): BoardNode {
  if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error('node-posicao-invalida')
  const row = db.prepare(`SELECT * FROM board_nodes WHERE id = ?`).get(id) as Record<string, unknown> | undefined
  if (!row) throw new Error('node-not-found')
  db.prepare(`UPDATE board_nodes SET x = ?, y = ? WHERE id = ?`).run(x, y, id)
  return { ...rowToBoardNode(row), x, y }
}

export function removeBoardNode(db: Database.Database, id: string): void {
  db.transaction(() => {
    const row = db.prepare(`SELECT * FROM board_nodes WHERE id = ?`).get(id) as Record<string, unknown> | undefined
    if (!row) return
    const cardId = String(row.card_id)
    const boardId = String(row.board_id)
    // Tirar o card do quadro apaga as arestas dele (e os links 'board').
    const edges = db.prepare(`SELECT id, source_card_id, target_card_id FROM board_edges WHERE board_id = ? AND (source_card_id = ? OR target_card_id = ?)`).all(boardId, cardId, cardId) as { id: string; source_card_id: string; target_card_id: string }[]
    for (const e of edges) {
      db.prepare(`DELETE FROM board_edges WHERE id = ?`).run(e.id)
      db.prepare(`DELETE FROM card_links WHERE source_card_id = ? AND target_card_id = ? AND relation = ?`).run(e.source_card_id, e.target_card_id, BOARD_LINK_RELATION)
    }
    db.prepare(`DELETE FROM board_nodes WHERE id = ?`).run(id)
  })()
}

/* ---------------- arestas (ligações = relações reais) ---------------- */

export function listBoardEdges(db: Database.Database, boardId: string): BoardEdge[] {
  const rows = db.prepare(`SELECT * FROM board_edges WHERE board_id = ? ORDER BY rowid`).all(boardId) as Record<string, unknown>[]
  return rows.map(rowToBoardEdge)
}

export function addBoardEdge(
  db: Database.Database,
  input: { boardId: string; sourceCardId: string; targetCardId: string; label?: string | null },
): BoardEdge {
  const board = getBoard(db, input.boardId)
  if (!board) throw new Error('board-not-found')
  if (input.sourceCardId === input.targetCardId) throw new Error('edge-mesmo-card: um card não se liga a si mesmo')
  const both = db.prepare(`SELECT COUNT(*) AS n FROM board_nodes WHERE board_id = ? AND card_id IN (?, ?)`).get(input.boardId, input.sourceCardId, input.targetCardId) as { n: number }
  if (both.n < 2) throw new Error('edge-card-fora-do-quadro: os dois cards precisam estar no quadro para serem ligados')
  const label = input.label?.trim() ? input.label.trim() : null
  const edge: BoardEdge = { id: newId(), boardId: input.boardId, sourceCardId: input.sourceCardId, targetCardId: input.targetCardId, label }
  db.transaction(() => {
    // A aresta e o link real entram juntos — ou os dois, ou nenhum.
    db.prepare(`INSERT INTO board_edges (id, board_id, source_card_id, target_card_id, label) VALUES (?, ?, ?, ?, ?)`).run(
      edge.id, edge.boardId, edge.sourceCardId, edge.targetCardId, edge.label,
    )
    db.prepare(`INSERT OR IGNORE INTO card_links (source_card_id, target_card_id, relation) VALUES (?, ?, ?)`).run(
      edge.sourceCardId, edge.targetCardId, BOARD_LINK_RELATION,
    )
  })()
  return edge
}

export function removeBoardEdge(db: Database.Database, id: string): void {
  db.transaction(() => {
    const row = db.prepare(`SELECT * FROM board_edges WHERE id = ?`).get(id) as Record<string, unknown> | undefined
    if (!row) return
    db.prepare(`DELETE FROM board_edges WHERE id = ?`).run(id)
    db.prepare(`DELETE FROM card_links WHERE source_card_id = ? AND target_card_id = ? AND relation = ?`).run(
      String(row.source_card_id), String(row.target_card_id), BOARD_LINK_RELATION,
    )
  })()
}
