import type { SqliteDatabase } from '../db/database'
import { toJson } from '../parseJson'
import { indexCard, rowToCard } from './store'
import type { Card } from '../types'

export interface NulledRef {
  table: string
  col: string
  /** IDs estáveis — NUNCA rowid (revisão, item 3: o SQLite reutiliza rowids). */
  ids: string[]
}

export interface CardDeleteSnapshot {
  card: Card
  links: { sourceCardId: string; targetCardId: string; relation: string }[]
  nulled: NulledRef[]
}

/**
 * Fotografa um card antes de excluí-lo, guardando referências por `id`
 * estável. O antigo guardava `rowid` — se um card novo ocupasse aquele
 * rowid antes do Ctrl+Z, o restore apontava para o card errado.
 */
export function snapshotCardDelete(db: SqliteDatabase, cardId: string): CardDeleteSnapshot | null {
  const row = db.prepare(`SELECT * FROM cards WHERE id = ?`).get(cardId) as Record<string, unknown> | undefined
  if (!row) return null
  const links = db
    .prepare(`SELECT * FROM card_links WHERE source_card_id = ? OR target_card_id = ?`)
    .all(cardId, cardId) as { source_card_id: string; target_card_id: string; relation: string }[]

  // Referências anuladas pela exclusão (ON DELETE SET NULL): varre as tabelas
  // com FK para cards e guarda os `id` das linhas que apontavam para o card.
  const nulled: NulledRef[] = []
  const tables = db.prepare(`SELECT name, sql FROM sqlite_master WHERE type = 'table'`).all() as {
    name: string
    sql: string | null
  }[]
  for (const t of tables) {
    if (!t.sql || !t.sql.includes('REFERENCES cards(id)')) continue
    const cols = db.prepare(`PRAGMA table_info(${t.name})`).all() as { name: string; type: string }[]
    if (!cols.some((c) => c.name === 'id')) continue
    for (const c of cols) {
      if (c.name === 'id') continue
      try {
        const ids = db.prepare(`SELECT id FROM ${t.name} WHERE ${c.name} = ?`).all(cardId) as { id: string }[]
        if (ids.length > 0) nulled.push({ table: t.name, col: c.name, ids: ids.map((r) => r.id) })
      } catch {
        // Coluna sem FK para cards (ex.: world_id): ignora.
      }
    }
  }
  return {
    card: rowToCard(row),
    links: links.map((l) => ({ sourceCardId: l.source_card_id, targetCardId: l.target_card_id, relation: l.relation })),
    nulled,
  }
}

/** Restaura o snapshot: reinsere o card, os links e as referências por `id`. */
export function restoreCardDelete(db: SqliteDatabase, snapshot: CardDeleteSnapshot): void {
  const card = snapshot.card
  db.transaction(() => {
    db.prepare(
      `INSERT INTO cards (id, world_id, type_id, folder_id, title, content, properties, cover_media_id, pinned, status, secret, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(card.id, card.worldId, card.typeId, card.folderId, card.title, toJson(card.content), toJson(card.properties), card.coverMediaId, card.pinned ? 1 : 0, card.status, card.secret ? 1 : 0, card.createdAt, card.updatedAt)
    // O card restaurado volta a ser encontrável: reindexar aqui, dentro da
    // mesma transação (a exclusão removeu do índice; sem isso, o Ctrl+Z
    // deixava o card invisível na busca).
    indexCard(db, card)
    for (const link of snapshot.links) {
      db.prepare(
        `INSERT OR IGNORE INTO card_links (source_card_id, target_card_id, relation) VALUES (?, ?, ?)`,
      ).run(link.sourceCardId, link.targetCardId, link.relation)
    }
    for (const ref of snapshot.nulled) {
      for (const id of ref.ids) {
        db.prepare(`UPDATE ${ref.table} SET ${ref.col} = ? WHERE id = ?`).run(card.id, id)
      }
    }
  })()
}
