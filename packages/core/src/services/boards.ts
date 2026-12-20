import type { SqliteDatabase } from '../db/database'
import { BOARD_NODE_DEFAULT_SIZES, BOARD_NODE_SIZE_LIMITS } from '../types'
import type { Board, BoardEdge, BoardNode, BoardNodeEdge } from '../types'
import type { Locale } from '../locales'
import { translate } from '../locales'
import { newId } from './store'
import { secretCardIds, stripSecretText, type PlayerViewOptions } from './secrets'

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
 *
 * 0.6.11: texto, imagem e card em branco redimensionam arrastando a
 * borda/canto (tamanho salvo em `width`/`height`, banco v17) e o rótulo
 * de uma ligação já criada pode ser editado, nos dois tipos de ligação.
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
  const kind = (NODE_KINDS.has(String(row.kind ?? 'card')) ? String(row.kind ?? 'card') : 'card') as BoardNode['kind']
  const fallback = BOARD_NODE_DEFAULT_SIZES[kind]
  const width = Number(row.width)
  const height = Number(row.height)
  return {
    id: String(row.id),
    boardId: String(row.board_id),
    cardId: (row.card_id as string | null) ?? null,
    kind,
    text: (row.text as string | null) ?? null,
    mediaId: (row.media_id as string | null) ?? null,
    x: Number(row.x),
    y: Number(row.y),
    // Backup antigo pode não ter as colunas: vale o tamanho padrão do
    // tipo (o ensure0611 também preenche no banco, na abertura).
    width:
      kind === 'card'
        ? fallback.width
        : Number.isFinite(width) && width >= BOARD_NODE_SIZE_LIMITS.minWidth && width <= BOARD_NODE_SIZE_LIMITS.maxWidth
          ? width
          : fallback.width,
    height:
      kind === 'card'
        ? fallback.height
        : Number.isFinite(height) && height >= BOARD_NODE_SIZE_LIMITS.minHeight && height <= BOARD_NODE_SIZE_LIMITS.maxHeight
          ? height
          : fallback.height,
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

export function listBoards(db: SqliteDatabase, worldId: string, opts?: PlayerViewOptions): Board[] {
  const rows = db.prepare(`SELECT * FROM boards WHERE world_id = ? ORDER BY created_at, rowid`).all(worldId) as Record<string, unknown>[]
  const boards = rows.map(rowToBoard)
  return opts?.playerMode ? boards.map((b) => ({ ...b, name: stripSecretText(b.name) })) : boards
}

export function getBoard(db: SqliteDatabase, id: string): Board | null {
  const row = db.prepare(`SELECT * FROM boards WHERE id = ?`).get(id) as Record<string, unknown> | undefined
  return row ? rowToBoard(row) : null
}

export function createBoard(db: SqliteDatabase, input: { worldId: string; name: string }): Board {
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
export function ensureBoard(db: SqliteDatabase, worldId: string, locale: Locale = 'pt-BR'): Board {
  const existing = listBoards(db, worldId)
  if (existing.length > 0) return existing[0]
  return createBoard(db, { worldId, name: translate(locale, 'board.defaultName') })
}

export function updateBoard(db: SqliteDatabase, id: string, patch: Partial<Pick<Board, 'name'>>): Board {
  const existing = getBoard(db, id)
  if (!existing) throw new Error('board-not-found')
  const name = (patch.name ?? existing.name).trim()
  if (!name) throw new Error('board-name-required')
  db.prepare(`UPDATE boards SET name = ?, updated_at = ? WHERE id = ?`).run(name, now(), id)
  return { ...existing, name, updatedAt: now() }
}

export function removeBoard(db: SqliteDatabase, id: string): void {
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

export function listBoardNodes(db: SqliteDatabase, boardId: string, opts?: PlayerViewOptions): BoardNode[] {
  const rows = db.prepare(`SELECT * FROM board_nodes WHERE board_id = ? ORDER BY rowid`).all(boardId) as Record<string, unknown>[]
  const nodes = rows.map(rowToBoardNode)
  if (!opts?.playerMode) return nodes
  // Modo jogador (0.6.28): nó de card secreto some do quadro; texto
  // livre perde os trechos ||…||.
  const secretIds = secretCardIds(db)
  return nodes
    .filter((n) => !(n.kind === 'card' && n.cardId && secretIds.has(n.cardId)))
    .map((n) => (n.text ? { ...n, text: stripSecretText(n.text) } : n))
}

export function getBoardNode(db: SqliteDatabase, id: string): BoardNode | null {
  const row = db.prepare(`SELECT * FROM board_nodes WHERE id = ?`).get(id) as Record<string, unknown> | undefined
  return row ? rowToBoardNode(row) : null
}

function checkPosition(x: number, y: number): void {
  if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error('node-posicao-invalida')
}

export function addBoardNode(db: SqliteDatabase, input: { boardId: string; cardId: string; x: number; y: number }): BoardNode {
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
  const node: BoardNode = { id: newId(), boardId: input.boardId, cardId: input.cardId, kind: 'card', text: null, mediaId: null, x: input.x, y: input.y, ...BOARD_NODE_DEFAULT_SIZES.card }
  db.prepare(`INSERT INTO board_nodes (id, board_id, card_id, kind, x, y, width, height) VALUES (?, ?, ?, 'card', ?, ?, ?, ?)`).run(node.id, node.boardId, node.cardId, node.x, node.y, node.width, node.height)
  return node
}

/**
 * Card em branco (0.6.8): um nó vazio no quadro. Dois cliques nele
 * abrem a edição de texto (vira nó de texto); arrastar uma foto da
 * biblioteca para cima dele (ou "Colocar foto") vira nó de imagem.
 */
export function addBlankNode(db: SqliteDatabase, input: { boardId: string; x: number; y: number }): BoardNode {
  const board = getBoard(db, input.boardId)
  if (!board) throw new Error('board-not-found')
  checkPosition(input.x, input.y)
  const node: BoardNode = { id: newId(), boardId: input.boardId, cardId: null, kind: 'blank', text: null, mediaId: null, x: input.x, y: input.y, ...BOARD_NODE_DEFAULT_SIZES.blank }
  db.prepare(`INSERT INTO board_nodes (id, board_id, kind, x, y, width, height) VALUES (?, ?, 'blank', ?, ?, ?, ?)`).run(node.id, node.boardId, node.x, node.y, node.width, node.height)
  return node
}

function checkImageForBoard(db: SqliteDatabase, board: Board, mediaId: string): void {
  const media = db.prepare(`SELECT id, world_id FROM media WHERE id = ?`).get(mediaId) as { id: string; world_id: string | null } | undefined
  if (!media) throw new Error('media-not-found')
  if (media.world_id !== null && media.world_id !== board.worldId) {
    throw new Error('node-media-outro-mundo: só imagens do mesmo mundo vão para o quadro')
  }
}

/** Nó de imagem direto (soltar uma foto no canvas vazio). */
export function addImageNode(db: SqliteDatabase, input: { boardId: string; x: number; y: number; mediaId: string }): BoardNode {
  const board = getBoard(db, input.boardId)
  if (!board) throw new Error('board-not-found')
  checkPosition(input.x, input.y)
  checkImageForBoard(db, board, input.mediaId)
  const node: BoardNode = { id: newId(), boardId: input.boardId, cardId: null, kind: 'image', text: null, mediaId: input.mediaId, x: input.x, y: input.y, ...BOARD_NODE_DEFAULT_SIZES.image }
  db.prepare(`INSERT INTO board_nodes (id, board_id, kind, media_id, x, y, width, height) VALUES (?, ?, 'image', ?, ?, ?, ?, ?)`).run(
    node.id, node.boardId, node.mediaId, node.x, node.y, node.width, node.height,
  )
  return node
}

/**
 * Escreve no card em branco (vira nó de texto) ou edita o texto de um
 * nó de texto. Salvar o texto vazio volta o nó a card em branco, para
 * não deixar uma caixinha de texto vazia no quadro.
 */
export function setTextNode(db: SqliteDatabase, id: string, text: string): BoardNode {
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
export function setImageNode(db: SqliteDatabase, id: string, mediaId: string): BoardNode {
  const node = getBoardNode(db, id)
  if (!node) throw new Error('node-not-found')
  if (node.kind !== 'blank' && node.kind !== 'image') throw new Error('node-nao-e-imagem: esse nó não aceita imagem')
  const board = getBoard(db, node.boardId)
  if (!board) throw new Error('board-not-found')
  checkImageForBoard(db, board, mediaId)
  // Card em branco no tamanho padrão vira foto no tamanho padrão de
  // imagem; se o usuário já redimensionou o em branco, o tamanho dele
  // fica (foi escolha dele). Trocar a foto de um nó de imagem também
  // mantém o tamanho.
  const size =
    node.kind === 'blank' &&
    node.width === BOARD_NODE_DEFAULT_SIZES.blank.width &&
    node.height === BOARD_NODE_DEFAULT_SIZES.blank.height
      ? BOARD_NODE_DEFAULT_SIZES.image
      : { width: node.width, height: node.height }
  db.prepare(`UPDATE board_nodes SET kind = 'image', media_id = ?, width = ?, height = ? WHERE id = ?`).run(
    mediaId, size.width, size.height, id,
  )
  return { ...node, kind: 'image', mediaId, ...size }
}

/**
 * Reinsere um nó com o mesmo id e os mesmos dados (Ctrl+Z de uma
 * exclusão de nó). Vale para qualquer tipo — o nó foi apagado antes,
 * então não há conflito com o UNIQUE de (board, card).
 */
export function restoreBoardNode(db: SqliteDatabase, node: BoardNode): BoardNode {
  const board = getBoard(db, node.boardId)
  if (!board) throw new Error('board-not-found')
  // O tamanho volta junto (0.6.11); objeto antigo sem width/height (ou
  // fora dos limites) cai no padrão do tipo, igual ao rowToBoardNode.
  const restored = rowToBoardNode({
    id: node.id,
    board_id: node.boardId,
    card_id: node.cardId,
    kind: node.kind,
    text: node.text,
    media_id: node.mediaId,
    x: node.x,
    y: node.y,
    width: node.width,
    height: node.height,
  })
  db.prepare(
    `INSERT INTO board_nodes (id, board_id, card_id, kind, text, media_id, x, y, width, height) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    restored.id, restored.boardId, restored.cardId, restored.kind, restored.text, restored.mediaId,
    restored.x, restored.y, restored.width, restored.height,
  )
  return restored
}

export function moveBoardNode(db: SqliteDatabase, id: string, x: number, y: number): BoardNode {
  checkPosition(x, y)
  const row = db.prepare(`SELECT * FROM board_nodes WHERE id = ?`).get(id) as Record<string, unknown> | undefined
  if (!row) throw new Error('node-not-found')
  db.prepare(`UPDATE board_nodes SET x = ?, y = ? WHERE id = ?`).run(x, y, id)
  return { ...rowToBoardNode(row), x, y }
}

/**
 * Redimensiona um nó de texto, imagem ou card em branco (0.6.11) —
 * arrastar a borda/canto no quadro. O card normal mantém o tamanho
 * padrão de mini-card e é recusado aqui. Tamanho fora dos limites
 * também é recusado (a interface já limita durante o arrasto; isto é a
 * trava do banco).
 */
export function resizeBoardNode(db: SqliteDatabase, id: string, width: number, height: number): BoardNode {
  const node = getBoardNode(db, id)
  if (!node) throw new Error('node-not-found')
  if (node.kind === 'card') throw new Error('node-nao-redimensiona: card do quadro mantém o tamanho padrão')
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width < BOARD_NODE_SIZE_LIMITS.minWidth ||
    width > BOARD_NODE_SIZE_LIMITS.maxWidth ||
    height < BOARD_NODE_SIZE_LIMITS.minHeight ||
    height > BOARD_NODE_SIZE_LIMITS.maxHeight
  ) {
    throw new Error('node-tamanho-invalido: tamanho fora dos limites do quadro')
  }
  const cleanWidth = Math.round(width)
  const cleanHeight = Math.round(height)
  db.prepare(`UPDATE board_nodes SET width = ?, height = ? WHERE id = ?`).run(cleanWidth, cleanHeight, id)
  return { ...node, width: cleanWidth, height: cleanHeight }
}

export function removeBoardNode(db: SqliteDatabase, id: string): void {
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

export function listBoardEdges(db: SqliteDatabase, boardId: string, opts?: PlayerViewOptions): BoardEdge[] {
  const rows = db.prepare(`SELECT * FROM board_edges WHERE board_id = ? ORDER BY rowid`).all(boardId) as Record<string, unknown>[]
  const edges = rows.map(rowToBoardEdge)
  if (!opts?.playerMode) return edges
  const secretIds = secretCardIds(db)
  return edges
    .filter((e) => !secretIds.has(e.sourceCardId) && !secretIds.has(e.targetCardId))
    .map((e) => (e.label ? { ...e, label: stripSecretText(e.label) } : e))
}

export function addBoardEdge(
  db: SqliteDatabase,
  input: { boardId: string; sourceCardId: string; targetCardId: string; label?: string | null },
): BoardEdge {
  const board = getBoard(db, input.boardId)
  if (!board) throw new Error('board-not-found')
  if (input.sourceCardId === input.targetCardId) throw new Error('edge-mesmo-card: um card não se liga a si mesmo')
  const both = db.prepare(`SELECT COUNT(*) AS n FROM board_nodes WHERE board_id = ? AND card_id IN (?, ?)`).get(input.boardId, input.sourceCardId, input.targetCardId) as { n: number }
  if (both.n < 2) throw new Error('edge-card-fora-do-quadro: os dois cards precisam estar no quadro para serem ligados')
  const duplicate = db.prepare(`SELECT id FROM board_edges WHERE board_id = ? AND source_card_id = ? AND target_card_id = ?`).get(input.boardId, input.sourceCardId, input.targetCardId)
  if (duplicate) throw new Error('edge-duplicada: esses dois já estão ligados nesse sentido')
  const label = cleanEdgeLabel(input.label ?? null)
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

const MAX_EDGE_LABEL_LENGTH = 200

function cleanEdgeLabel(label: string | null): string | null {
  const clean = label?.trim() ? label.trim() : null
  if (clean && clean.length > MAX_EDGE_LABEL_LENGTH) {
    throw new Error('edge-rotulo-longo: o rótulo da ligação é longo demais')
  }
  return clean
}

/**
 * Edita o rótulo de uma ligação card-card já criada (0.6.11). Rótulo
 * vazio apaga o rótulo. A relação em `card_links` não muda — o rótulo
 * vive só na aresta do quadro, como na criação.
 */
export function setBoardEdgeLabel(db: SqliteDatabase, id: string, label: string | null): BoardEdge {
  const row = db.prepare(`SELECT * FROM board_edges WHERE id = ?`).get(id) as Record<string, unknown> | undefined
  if (!row) throw new Error('edge-not-found')
  const clean = cleanEdgeLabel(label)
  db.prepare(`UPDATE board_edges SET label = ? WHERE id = ?`).run(clean, id)
  return { ...rowToBoardEdge(row), label: clean }
}

export function removeBoardEdge(db: SqliteDatabase, id: string): void {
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

export function listBoardNodeEdges(db: SqliteDatabase, boardId: string, opts?: PlayerViewOptions): BoardNodeEdge[] {
  const rows = db.prepare(`SELECT * FROM board_node_edges WHERE board_id = ? ORDER BY rowid`).all(boardId) as Record<string, unknown>[]
  const edges = rows.map(rowToBoardNodeEdge)
  if (!opts?.playerMode) return edges
  // Ligação que toca nó de card secreto some junto com o nó.
  const visibleNodeIds = new Set(listBoardNodes(db, boardId, opts).map((n) => n.id))
  return edges
    .filter((e) => visibleNodeIds.has(e.fromNodeId) && visibleNodeIds.has(e.toNodeId))
    .map((e) => (e.label ? { ...e, label: stripSecretText(e.label) } : e))
}

/**
 * Liga dois nós do quadro quando pelo menos um deles não é card (card em
 * branco, texto ou imagem — em qualquer combinação, inclusive com um
 * card). É uma ligação só do quadro: não cria linha em `card_links`.
 * Card com card continua pelo `addBoardEdge` (relação de verdade).
 */
export function addBoardNodeEdge(
  db: SqliteDatabase,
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
  const label = cleanEdgeLabel(input.label ?? null)
  const edge: BoardNodeEdge = { id: newId(), boardId: input.boardId, fromNodeId: input.fromNodeId, toNodeId: input.toNodeId, label }
  db.prepare(`INSERT INTO board_node_edges (id, board_id, from_node_id, to_node_id, label) VALUES (?, ?, ?, ?, ?)`).run(
    edge.id, edge.boardId, edge.fromNodeId, edge.toNodeId, edge.label,
  )
  return edge
}

/**
 * Edita o rótulo de uma ligação do quadro já criada (0.6.11) — as que
 * envolvem card em branco, texto ou imagem. Rótulo vazio apaga.
 */
export function setBoardNodeEdgeLabel(db: SqliteDatabase, id: string, label: string | null): BoardNodeEdge {
  const row = db.prepare(`SELECT * FROM board_node_edges WHERE id = ?`).get(id) as Record<string, unknown> | undefined
  if (!row) throw new Error('edge-not-found')
  const clean = cleanEdgeLabel(label)
  db.prepare(`UPDATE board_node_edges SET label = ? WHERE id = ?`).run(clean, id)
  return { ...rowToBoardNodeEdge(row), label: clean }
}

export function removeBoardNodeEdge(db: SqliteDatabase, id: string): void {
  db.prepare(`DELETE FROM board_node_edges WHERE id = ?`).run(id)
}
