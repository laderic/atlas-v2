import type { SqliteDatabase } from '../db/database'
import { parseJson, toJson } from '../parseJson'
import type { TrashItem, TrashKind } from '../types'
import { indexCard, newId, removeFromIndex, rowToCard } from './store'

/**
 * Lixeira de verdade (1.0.25, ideia da análise do Cythera): card,
 * pasta e mapa apagados vão para a lixeira do mundo em vez de sumir.
 * Ao apagar, fotografamos as linhas ligadas (versões, links, pins,
 * carimbos, subpastas, atribuições…) num retrato JSON guardado em
 * `trash_items`; restaurar reinsere com os mesmos ids estáveis —
 * nunca rowid — e o que apontava para o item volta a apontar.
 *
 * Segurança: a tabela é só do mestre (`master-only` no registro de
 * tabelas) — não entra na cópia do jogador, e os canais são recusados
 * no modo jogador, então nem o nome de um card secreto apagado vaza.
 * Save antigo sem a tabela abre igual (ensure cria vazia) e o save do
 * mundo leva a lixeira junto, como parte do mundo.
 */

type Row = Record<string, unknown>

interface TrashPayload {
  rows: Record<string, Row[]>
  /** Referências anuladas pela exclusão (ON DELETE SET NULL). */
  nulled: { table: string; col: string; ids: string[] }[]
  /** Cards/mídias que estavam nas pastas apagadas (pasta). */
  assignments?: { table: string; id: string; folderId: string }[]
}

function tableExists(db: SqliteDatabase, name: string): boolean {
  return (
    (db.prepare(`SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = ?`).get(name) as { n: number }).n > 0
  )
}

function columnsOf(db: SqliteDatabase, table: string): string[] {
  return (db.pragma(`table_info(${table})`) as { name: string }[]).map((c) => c.name)
}

function rowsWhere(db: SqliteDatabase, table: string, where: string, params: unknown[]): Row[] {
  if (!tableExists(db, table)) return []
  try {
    return db.prepare(`SELECT * FROM ${table} WHERE ${where}`).all(...params) as Row[]
  } catch {
    return []
  }
}

function rowExists(db: SqliteDatabase, table: string, id: unknown): boolean {
  if (typeof id !== 'string' || !id || !tableExists(db, table)) return false
  return !!db.prepare(`SELECT id FROM ${table} WHERE id = ?`).get(id)
}

/** Reinsere uma linha fotografada (só colunas que existem hoje). */
function insertRow(db: SqliteDatabase, table: string, row: Row): void {
  if (!tableExists(db, table)) return
  const cols = columnsOf(db, table).filter((c) => c in row)
  if (cols.length === 0) return
  db.prepare(
    `INSERT OR IGNORE INTO ${table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`,
  ).run(...cols.map((c) => row[c] as never))
}

/** Referências que a exclusão anula (SET NULL), por id estável. */
function nulledRefs(db: SqliteDatabase, refTable: string, refId: string): TrashPayload['nulled'] {
  const out: TrashPayload['nulled'] = []
  const tables = db.prepare(`SELECT name, sql FROM sqlite_master WHERE type = 'table'`).all() as {
    name: string
    sql: string | null
  }[]
  for (const t of tables) {
    if (!t.sql || !t.sql.includes(`REFERENCES ${refTable}(id)`)) continue
    if (!t.sql.includes('SET NULL')) continue
    const cols = columnsOf(db, t.name)
    if (!cols.includes('id')) continue
    for (const col of cols) {
      if (col === 'id') continue
      try {
        const ids = db.prepare(`SELECT id FROM ${t.name} WHERE ${col} = ?`).all(refId) as { id: string }[]
        if (ids.length > 0) out.push({ table: t.name, col, ids: ids.map((r) => r.id) })
      } catch {
        // Coluna sem FK para a tabela: ignora.
      }
    }
  }
  return out
}

function putInTrash(
  db: SqliteDatabase,
  kind: TrashKind,
  worldId: string,
  refId: string,
  name: string,
  payload: TrashPayload,
): TrashItem {
  const item: TrashItem = { id: newId(), worldId, kind, name, deletedAt: Date.now() }
  db.prepare(
    `INSERT INTO trash_items (id, world_id, kind, ref_id, name, payload, deleted_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(item.id, worldId, kind, refId, name, toJson(payload), item.deletedAt)
  return item
}

/* ---------------- apagar para a lixeira ---------------- */

/** Apaga um card para a lixeira (com versões, links, pins e blocos). */
export function trashCard(db: SqliteDatabase, cardId: string): TrashItem | null {
  const card = rowsWhere(db, 'cards', 'id = ?', [cardId])[0]
  if (!card) return null
  const boardNodes = rowsWhere(db, 'board_nodes', 'card_id = ?', [cardId])
  const nodeIds = boardNodes.map((n) => String(n.id))
  const edgesWhere = nodeIds.length > 0 ? `source_node_id IN (${nodeIds.map(() => '?').join(',')}) OR target_node_id IN (${nodeIds.map(() => '?').join(',')})` : '0'
  const payload: TrashPayload = {
    rows: {
      cards: [card],
      card_versions: rowsWhere(db, 'card_versions', 'card_id = ?', [cardId]),
      card_links: rowsWhere(db, 'card_links', 'source_card_id = ? OR target_card_id = ?', [cardId, cardId]),
      wiki_blocks: rowsWhere(db, 'wiki_blocks', 'card_id = ?', [cardId]),
      card_sheets: rowsWhere(db, 'card_sheets', 'card_id = ?', [cardId]),
      map_pins: rowsWhere(db, 'map_pins', 'card_id = ?', [cardId]),
      quest_cards: rowsWhere(db, 'quest_cards', 'card_id = ?', [cardId]),
      board_nodes: boardNodes,
      board_edges: rowsWhere(db, 'board_edges', edgesWhere, [...nodeIds, ...nodeIds]),
      board_node_edges: rowsWhere(db, 'board_node_edges', edgesWhere, [...nodeIds, ...nodeIds]),
      card_board_cards: rowsWhere(db, 'card_board_cards', 'card_id = ?', [cardId]),
    },
    nulled: nulledRefs(db, 'cards', cardId),
  }
  let item: TrashItem | null = null
  db.transaction(() => {
    item = putInTrash(db, 'card', String(card.world_id), cardId, String(card.title ?? ''), payload)
    db.prepare(`DELETE FROM cards WHERE id = ?`).run(cardId)
    db.prepare(`DELETE FROM card_versions WHERE card_id = ?`).run(cardId)
    removeFromIndex(db, cardId)
  })()
  return item
}

/** Apaga uma pasta (e subpastas) para a lixeira; cards ficam sem pasta. */
export function trashFolder(db: SqliteDatabase, folderId: string): TrashItem | null {
  const folder = rowsWhere(db, 'folders', 'id = ?', [folderId])[0]
  if (!folder) return null
  // A pasta e todas as subpastas dela.
  const all = rowsWhere(db, 'folders', 'world_id = ?', [folder.world_id])
  const byParent = new Map<string, Row[]>()
  for (const f of all) {
    const parent = typeof f.parent_id === 'string' ? f.parent_id : ''
    byParent.set(parent, [...(byParent.get(parent) ?? []), f])
  }
  const tree: Row[] = []
  const walk = (row: Row) => {
    tree.push(row)
    for (const child of byParent.get(String(row.id)) ?? []) walk(child)
  }
  walk(folder)
  const ids = tree.map((f) => String(f.id))
  const marks = ids.map(() => '?').join(',')
  const assignments: TrashPayload['assignments'] = [
    ...rowsWhere(db, 'cards', `folder_id IN (${marks})`, ids).map((r) => ({
      table: 'cards',
      id: String(r.id),
      folderId: String(r.folder_id),
    })),
    ...rowsWhere(db, 'media', `folder_id IN (${marks})`, ids).map((r) => ({
      table: 'media',
      id: String(r.id),
      folderId: String(r.folder_id),
    })),
  ]
  const payload: TrashPayload = { rows: { folders: tree }, nulled: [], assignments }
  let item: TrashItem | null = null
  db.transaction(() => {
    item = putInTrash(db, 'folder', String(folder.world_id), folderId, String(folder.name ?? ''), payload)
    db.prepare(`DELETE FROM folders WHERE id = ?`).run(folderId)
  })()
  return item
}

/** Apaga um mapa para a lixeira (pins, carimbos, terreno, zonas, névoa). */
export function trashMap(db: SqliteDatabase, mapId: string): TrashItem | null {
  const map = rowsWhere(db, 'maps', 'id = ?', [mapId])[0]
  if (!map) return null
  const payload: TrashPayload = {
    rows: {
      maps: [map],
      map_pins: rowsWhere(db, 'map_pins', 'map_id = ?', [mapId]),
      map_stamps: rowsWhere(db, 'map_stamps', 'map_id = ?', [mapId]),
      map_terrain: rowsWhere(db, 'map_terrain', 'map_id = ?', [mapId]),
      map_terrain_grid: rowsWhere(db, 'map_terrain_grid', 'map_id = ?', [mapId]),
      map_paths: rowsWhere(db, 'map_paths', 'map_id = ?', [mapId]),
      map_regions: rowsWhere(db, 'map_regions', 'map_id = ?', [mapId]),
      map_fog: rowsWhere(db, 'map_fog', 'map_id = ?', [mapId]),
      map_scales: rowsWhere(db, 'map_scales', 'map_id = ?', [mapId]),
    },
    nulled: nulledRefs(db, 'maps', mapId),
  }
  let item: TrashItem | null = null
  db.transaction(() => {
    item = putInTrash(db, 'map', String(map.world_id), mapId, String(map.name ?? ''), payload)
    db.prepare(`DELETE FROM maps WHERE id = ?`).run(mapId)
  })()
  return item
}

/* ---------------- listar, restaurar, apagar de vez ---------------- */

export function listTrash(db: SqliteDatabase, worldId: string): TrashItem[] {
  if (!tableExists(db, 'trash_items')) return []
  const rows = db
    .prepare(`SELECT id, world_id, kind, name, deleted_at FROM trash_items WHERE world_id = ? ORDER BY deleted_at DESC`)
    .all(worldId) as Row[]
  return rows.map((r) => ({
    id: String(r.id),
    worldId: String(r.world_id),
    kind: r.kind as TrashKind,
    name: String(r.name ?? ''),
    deletedAt: Number(r.deleted_at ?? 0),
  }))
}

function restoreRows(db: SqliteDatabase, payload: TrashPayload): void {
  const rows = payload.rows
  // Pastas primeiro (pai antes do filho), depois o resto na ordem das FKs.
  const folders = [...(rows.folders ?? [])]
  for (let pass = 0; pass < folders.length + 1 && folders.length > 0; pass++) {
    const rest: Row[] = []
    for (const folder of folders) {
      const parent = folder.parent_id
      if (typeof parent === 'string' && parent && !rowExists(db, 'folders', parent)) {
        rest.push(folder)
      } else {
        insertRow(db, 'folders', folder)
      }
    }
    if (rest.length === folders.length) {
      // Pai sumiu de vez: volta sem pai, em vez de não voltar.
      for (const folder of rest) insertRow(db, 'folders', { ...folder, parent_id: null })
      break
    }
    folders.length = 0
    folders.push(...rest)
  }

  for (const card of rows.cards ?? []) {
    insertRow(db, 'cards', {
      ...card,
      type_id: rowExists(db, 'card_types', card.type_id) ? card.type_id : null,
      folder_id: rowExists(db, 'folders', card.folder_id) ? card.folder_id : null,
      cover_media_id: rowExists(db, 'media', card.cover_media_id) ? card.cover_media_id : null,
    })
    const restored = rowsWhere(db, 'cards', 'id = ?', [card.id])[0]
    if (restored) indexCard(db, rowToCard(restored))
  }
  for (const map of rows.maps ?? []) {
    insertRow(db, 'maps', {
      ...map,
      background_media_id: rowExists(db, 'media', map.background_media_id) ? map.background_media_id : null,
    })
  }

  const simple: [string, (row: Row) => boolean][] = [
    ['card_versions', () => true],
    ['wiki_blocks', () => true],
    ['card_sheets', () => true],
    ['map_stamps', () => true],
    ['map_terrain', () => true],
    ['map_terrain_grid', () => true],
    ['map_paths', () => true],
    ['map_regions', (r) => !r.card_id || rowExists(db, 'cards', r.card_id)],
    ['map_fog', () => true],
    ['map_scales', () => true],
    ['quest_cards', (r) => rowExists(db, 'quests', r.quest_id)],
    ['board_nodes', (r) => rowExists(db, 'boards', r.board_id)],
    ['card_board_cards', (r) => rowExists(db, 'card_boards', r.board_id) && rowExists(db, 'card_board_columns', r.column_id)],
  ]
  for (const [table, keep] of simple) {
    for (const row of rows[table] ?? []) if (keep(row)) insertRow(db, table, row)
  }
  for (const link of rows.card_links ?? []) {
    if (rowExists(db, 'cards', link.source_card_id) && rowExists(db, 'cards', link.target_card_id)) {
      insertRow(db, 'card_links', link)
    }
  }
  for (const pin of rows.map_pins ?? []) {
    if (!rowExists(db, 'maps', pin.map_id) || !rowExists(db, 'cards', pin.card_id)) continue
    insertRow(db, 'map_pins', {
      ...pin,
      target_map_id: rowExists(db, 'maps', pin.target_map_id) ? pin.target_map_id : null,
    })
  }
  for (const table of ['board_edges', 'board_node_edges']) {
    for (const edge of rows[table] ?? []) {
      if (rowExists(db, 'board_nodes', edge.source_node_id) && rowExists(db, 'board_nodes', edge.target_node_id)) {
        insertRow(db, table, edge)
      }
    }
  }

  // O que apontava para o item e foi anulado volta a apontar.
  const refId = (rows.cards?.[0]?.id ?? rows.maps?.[0]?.id) as string | undefined
  if (refId) {
    for (const ref of payload.nulled ?? []) {
      if (!tableExists(db, ref.table) || !columnsOf(db, ref.table).includes(ref.col)) continue
      for (const id of ref.ids) {
        db.prepare(`UPDATE ${ref.table} SET ${ref.col} = ? WHERE id = ? AND ${ref.col} IS NULL`).run(refId, id)
      }
    }
  }
  // Cards/mídias voltam para a pasta restaurada (se ainda sem pasta).
  for (const assignment of payload.assignments ?? []) {
    if (!tableExists(db, assignment.table)) continue
    if (!rowExists(db, 'folders', assignment.folderId)) continue
    db.prepare(`UPDATE ${assignment.table} SET folder_id = ? WHERE id = ? AND folder_id IS NULL`).run(
      assignment.folderId,
      assignment.id,
    )
  }
}

/** Restaura um item da lixeira e tira ele de lá. */
export function restoreTrash(db: SqliteDatabase, trashId: string): TrashItem | null {
  if (!tableExists(db, 'trash_items')) return null
  const row = db.prepare(`SELECT * FROM trash_items WHERE id = ?`).get(trashId) as Row | undefined
  if (!row) return null
  const payload = parseJson<TrashPayload>(String(row.payload ?? '{}'), { rows: {}, nulled: [] })
  db.transaction(() => {
    restoreRows(db, payload)
    db.prepare(`DELETE FROM trash_items WHERE id = ?`).run(trashId)
  })()
  return {
    id: String(row.id),
    worldId: String(row.world_id),
    kind: row.kind as TrashKind,
    name: String(row.name ?? ''),
    deletedAt: Number(row.deleted_at ?? 0),
  }
}

/** Apaga um item da lixeira de vez (sem volta). */
export function removeTrashForever(db: SqliteDatabase, trashId: string): void {
  if (!tableExists(db, 'trash_items')) return
  db.prepare(`DELETE FROM trash_items WHERE id = ?`).run(trashId)
}

/** Esvazia a lixeira do mundo; devolve quantos itens saíram. */
export function emptyTrash(db: SqliteDatabase, worldId: string): number {
  if (!tableExists(db, 'trash_items')) return 0
  const result = db.prepare(`DELETE FROM trash_items WHERE world_id = ?`).run(worldId)
  return result.changes
}

/**
 * Tira da lixeira o retrato de um item que voltou por outro caminho
 * (o Desfazer do toast de card apagado): sem isso, restaurar depois
 * duplicaria a tentativa sobre um card que já existe.
 */
export function discardTrashFor(db: SqliteDatabase, kind: TrashKind, refId: string): void {
  if (!tableExists(db, 'trash_items')) return
  db.prepare(`DELETE FROM trash_items WHERE kind = ? AND ref_id = ?`).run(kind, refId)
}
