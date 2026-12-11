import type Database from 'better-sqlite3'
import type { Board, BoardEdge, BoardNode, BoardNodeEdge } from '../types'
import type { Locale } from '../locales'
import { translate } from '../locales'
import { newId } from './store'

/**
 * Quadros (canvas livre, Fase 2, 0.3.0): puxar cards já feitos para o
 * canvas, arrastar livremente e ligar cards com relações REAIS do banco
 * (cada aresta do quadro é também uma linha em `card_links`, relation
 * 'board' — apagar a aresta apaga o link, e vice-versa não: links de
 * menção não aparecem no quadro).
 *
 * 0.6.8: além dos cards, o quadro aceita o card em branco — um nó vazio
 * que vira texto (dois cliques) ou foto (recebe uma imagem da biblioteca).
 *
 * 0.6.10: o card em branco (e o texto e a imagem que nascem dele) também
 * tem ligações. Card com card continua sendo a aresta de verdade acima;
 * qualquer ligação envolvendo um nó que não é card vive só no quadro, na
 * tabela `board_node_edges` (por nó, sem tocar em `card_links`).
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

const NODE_KINDS = new Set(['card', 'blank', 'text', 'image'])

export function rowToBoardNode(row: Record<string, unknown>): BoardNode {
  const kind = String(row.kind ?? 'card')
  return {
    id: String(row.id),
    boardId: String(row.board_id),
    cardId: (row.card_id as string | null) ?? null,
    kind: (NODE_KINDS.has(kind) ? kind : 'card') as BoardNode['kind'],
    text: (row.text as string | null) ?? null,
    mediaId: (row.media_id as string | null) ?? null,
    x: Number(row.x),
    y: Number(row.y),
  }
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

export function rowToBoardNodeEdge(row: Record<string, unknown>): BoardNodeEdge {
  return {
    id: String(row.id),
    boardId: String(row.board_id),
    fromNodeId: String(row.from_node_id),
    toNodeId: String(row.to_node_id),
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
    db.prepare(`DELETE FROM board_node_edges WHERE board_id = ?`).run(id)
    db.prepare(`DELETE FROM boards WHERE id = ?`).run(id)
  })()
}

/* ---------------- nós (cards, texto e imagem no canvas) ---------------- */

export function listBoardNodes(db: Database.Database, boardId: string): BoardNode[] {
  const rows = db.prepare(`SELECT * FROM board_nodes WHERE board_id = ? ORDER BY rowid`).all(boardId) as Record<string, unknown>[]
  return rows.map(rowToBoardNode)
}

export function getBoardNode(db: Database.Database, id: string): BoardNode | null {
  const row = db.prepare(`SELECT * FROM board_nodes WHERE id = ?`).get(id) as Record<string, unknown> | undefined
  return row ? rowToBoardNode(row) : null
}

function checkPosition(x: number, y: number): void {
  if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error('node-posicao-invalida')
}

export function addBoardNode(db: Database.Database, input: { boardId: string; cardId: string; x: number; y: number }): BoardNode {
  const board = getBoard(db, input.boardId)
  if (!board) throw new Error('board-not-found')
  const card = db.prepare(`SELECT id, world_id FROM cards WHERE id = ?`).get(input.cardId) as { id: string; world_id: string } | undefined
  if (!card) throw new Error('card-not-found')
  if (card.world_id !== board.worldId) throw new Error('node-card-outro-mundo: só cards do mesmo mundo vão para o quadro')
  checkPosition(input.x, input.y)
  const existing = db.prepare(`SELECT * FROM board_nodes WHERE board_id = ? AND card_id = ?`).get(input.boardId, input.cardId) as Record<string, unknown> | undefined
  if (existing) {
    // O card já está no quadro: puxar de novo move o nó, não duplica.
    db.prepare(`UPDATE board_nodes SET x = ?, y = ? WHERE id = ?`).run(input.x, input.y, String(existing.id))
    return { ...rowToBoardNode(existing), x: input.x, y: input.y }
  }
  const node: BoardNode = { id: newId(), boardId: input.boardId, cardId: input.cardId, kind: 'card', text: null, mediaId: null, x: input.x, y: input.y }
  db.prepare(`INSERT INTO board_nodes (id, board_id, card_id, kind, x, y) VALUES (?, ?, ?, 'card', ?, ?)`).run(node.id, node.boardId, node.cardId, node.x, node.y)
  return node
}

/**
 * Card em branco (0.6.8): um nó vazio no quadro. Dois cliques nele
 * abrem a edição de texto (vira nó de texto); arrastar uma foto da
 * biblioteca para cima dele (ou "Colocar foto") vira nó de imagem.
 */
export function addBlankNode(db: Database.Database, input: { boardId: string; x: number; y: number }): BoardNode {
  const board = getBoard(db, input.boardId)
  if (!board) throw new Error('board-not-found')
  checkPosition(input.x, input.y)
  const node: BoardNode = { id: newId(), boardId: input.boardId, cardId: null, kind: 'blank', text: null, mediaId: null, x: input.x, y: input.y }
  db.prepare(`INSERT INTO board_nodes (id, board_id, kind, x, y) VALUES (?, ?, 'blank', ?, ?)`).run(node.id, node.boardId, node.x, node.y)
  return node
}

function checkImageForBoard(db: Database.Database, board: Board, mediaId: string): void {
  const media = db.prepare(`SELECT id, world_id FROM media WHERE id = ?`).get(mediaId) as { id: string; world_id: string | null } | undefined
  if (!media) throw new Error('media-not-found')
  if (media.world_id !== null && media.world_id !== board.worldId) {
    throw new Error('node-media-outro-mundo: só imagens do mesmo mundo vão para o quadro')
  }
}

/** Nó de imagem direto (soltar uma foto no canvas vazio). */
export function addImageNode(db: Database.Database, input: { boardId: string; x: number; y: number; mediaId: string }): BoardNode {
  const board = getBoard(db, input.boardId)
  if (!board) throw new Error('board-not-found')
  checkPosition(input.x, input.y)
  checkImageForBoard(db, board, input.mediaId)
  const node: BoardNode = { id: newId(), boardId: input.boardId, cardId: null, kind: 'image', text: null, mediaId: input.mediaId, x: input.x, y: input.y }
  db.prepare(`INSERT INTO board_nodes (id, board_id, kind, media_id, x, y) VALUES (?, ?, 'image', ?, ?, ?)`).run(
    node.id, node.boardId, node.mediaId, node.x, node.y,
  )
  return node
}

/**
 * Escreve no card em branco (vira nó de texto) ou edita o texto de um
 * nó de texto. Salvar o texto vazio volta o nó a card em branco, para
 * não deixar uma caixinha de texto vazia no quadro.
 */
export function setTextNode(db: Database.Database, id: string, text: string): BoardNode {
  const node = getBoardNode(db, id)
  if (!node) throw new Error('node-not-found')
  if (node.kind !== 'blank' && node.kind !== 'text') throw new Error('node-nao-e-texto: esse nó não aceita texto')
  const clean = text.trim()
  if (!clean) {
    db.prepare(`UPDATE board_nodes SET kind = 'blank', text = NULL WHERE id = ?`).run(id)
    return { ...node, kind: 'blank', text: null }
  }
  db.prepare(`UPDATE board_nodes SET kind = 'text', text = ? WHERE id = ?`).run(clean, id)
  return { ...node, kind: 'text', text: clean }
}

/**
 * Coloca (ou troca) a foto de um card em branco ou de um nó de imagem.
 * Um nó de card ou de texto não vira imagem — só o em branco vira.
 */
export function setImageNode(db: Database.Database, id: string, mediaId: string): BoardNode {
  const node = getBoardNode(db, id)
  if (!node) throw new Error('node-not-found')
  if (node.kind !== 'blank' && node.kind !== 'image') throw new Error('node-nao-e-imagem: esse nó não aceita imagem')
  const board = getBoard(db, node.boardId)
  if (!board) throw new Error('board-not-found')
  checkImageForBoard(db, board, mediaId)
  db.prepare(`UPDATE board_nodes SET kind = 'image', media_id = ? WHERE id = ?`).run(mediaId, id)
  return { ...node, kind: 'image', mediaId }
}

/**
 * Reinsere um nó com o mesmo id e os mesmos dados (Ctrl+Z de uma
 * exclusão de nó). Vale para qualquer tipo — o nó foi apagado antes,
 * então não há conflito com o UNIQUE de (board, card).
 */
export function restoreBoardNode(db: Database.Database, node: BoardNode): BoardNode {
  const board = getBoard(db, node.boardId)
  if (!board) throw new Error('board-not-found')
  db.prepare(`INSERT INTO board_nodes (id, board_id, card_id, kind, text, media_id, x, y) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(
    node.id, node.boardId, node.cardId, node.kind, node.text, node.mediaId, node.x, node.y,
  )
  return node
}

export function moveBoardNode(db: Database.Database, id: string, x: number, y: number): BoardNode {
  checkPosition(x, y)
  const row = db.prepare(`SELECT * FROM board_nodes WHERE id = ?`).get(id) as Record<string, unknown> | undefined
  if (!row) throw new Error('node-not-found')
  db.prepare(`UPDATE board_nodes SET x = ?, y = ? WHERE id = ?`).run(x, y, id)
  return { ...rowToBoardNode(row), x, y }
}

export function removeBoardNode(db: Database.Database, id: string): void {
  db.transaction(() => {
    const row = db.prepare(`SELECT * FROM board_nodes WHERE id = ?`).get(id) as Record<string, unknown> | undefined
    if (!row) return
    const node = rowToBoardNode(row)
    // Apagar o nó apaga as ligações do quadro dele junto (0.6.10) —
    // explícito, sem depender só do ON DELETE CASCADE da FK.
    db.prepare(`DELETE FROM board_node_edges WHERE from_node_id = ? OR to_node_id = ?`).run(id, id)
    if (node.kind === 'card' && node.cardId) {
      const cardId = node.cardId
      const boardId = node.boardId
      // Tirar o card do quadro apaga as arestas dele (e os links 'board').
      const edges = db.prepare(`SELECT id, source_card_id, target_card_id FROM board_edges WHERE board_id = ? AND (source_card_id = ? OR target_card_id = ?)`).all(boardId, cardId, cardId) as { id: string; source_card_id: string; target_card_id: string }[]
      for (const e of edges) {
        db.prepare(`DELETE FROM board_edges WHERE id = ?`).run(e.id)
        db.prepare(`DELETE FROM card_links WHERE source_card_id = ? AND target_card_id = ? AND relation = ?`).run(e.source_card_id, e.target_card_id, BOARD_LINK_RELATION)
      }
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
  const duplicate = db.prepare(`SELECT id FROM board_edges WHERE board_id = ? AND source_card_id = ? AND target_card_id = ?`).get(input.boardId, input.sourceCardId, input.targetCardId)
  if (duplicate) throw new Error('edge-duplicada: esses dois já estão ligados nesse sentido')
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

/* ------------- ligações do quadro (nós que não são card, 0.6.10) ------------- */

export function listBoardNodeEdges(db: Database.Database, boardId: string): BoardNodeEdge[] {
  const rows = db.prepare(`SELECT * FROM board_node_edges WHERE board_id = ? ORDER BY rowid`).all(boardId) as Record<string, unknown>[]
  return rows.map(rowToBoardNodeEdge)
}

/**
 * Liga dois nós do quadro quando pelo menos um deles não é card (card em
 * branco, texto ou imagem — em qualquer combinação, inclusive com um
 * card). É uma ligação só do quadro: não cria linha em `card_links`.
 * Card com card continua pelo `addBoardEdge` (relação de verdade).
 */
export function addBoardNodeEdge(
  db: Database.Database,
  input: { boardId: string; fromNodeId: string; toNodeId: string; label?: string | null },
): BoardNodeEdge {
  const board = getBoard(db, input.boardId)
  if (!board) throw new Error('board-not-found')
  if (input.fromNodeId === input.toNodeId) throw new Error('edge-mesmo-no: um item do quadro não se liga a si mesmo')
  const from = getBoardNode(db, input.fromNodeId)
  const to = getBoardNode(db, input.toNodeId)
  if (!from || !to || from.boardId !== input.boardId || to.boardId !== input.boardId) {
    throw new Error('edge-no-fora-do-quadro: os dois itens precisam estar no quadro para serem ligados')
  }
  if (from.kind === 'card' && to.kind === 'card') {
    throw new Error('edge-card-card: ligação entre dois cards é relação de verdade (addBoardEdge)')
  }
  const duplicate = db
    .prepare(`SELECT id FROM board_node_edges WHERE board_id = ? AND from_node_id = ? AND to_node_id = ?`)
    .get(input.boardId, input.fromNodeId, input.toNodeId)
  if (duplicate) throw new Error('edge-duplicada: esses dois já estão ligados nesse sentido')
  const label = input.label?.trim() ? input.label.trim() : null
  const edge: BoardNodeEdge = { id: newId(), boardId: input.boardId, fromNodeId: input.fromNodeId, toNodeId: input.toNodeId, label }
  db.prepare(`INSERT INTO board_node_edges (id, board_id, from_node_id, to_node_id, label) VALUES (?, ?, ?, ?, ?)`).run(
    edge.id, edge.boardId, edge.fromNodeId, edge.toNodeId, edge.label,
  )
  return edge
}

export function removeBoardNodeEdge(db: Database.Database, id: string): void {
  db.prepare(`DELETE FROM board_node_edges WHERE id = ?`).run(id)
}
