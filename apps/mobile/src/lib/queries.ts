/** Consultas pequenas da interface mobile sobre o banco do núcleo. */
import type { Card, SqliteDatabase, World } from '@atlas/core'
import { cardBaseImagePath, listBacklinks, listMentions, listWorlds, rowToWorld } from '@atlas/core'

export interface WorldSummary {
  world: World
  cardCount: number
  /** Última edição no mundo (card mais recente ou o próprio mundo). */
  editedAt: number
}

export function worldSummaries(db: SqliteDatabase): WorldSummary[] {
  return listWorlds(db).map((world) => {
    const row = db
      .prepare(
        `SELECT COUNT(*) AS n, MAX(updated_at) AS last FROM cards WHERE world_id = ?`,
      )
      .get(world.id) as { n: number; last: number | null }
    return {
      world,
      cardCount: row.n,
      editedAt: Math.max(world.updatedAt, row.last ?? 0),
    }
  })
}

export function getWorldById(db: SqliteDatabase, worldId: string): World | null {
  const row = db.prepare(`SELECT * FROM worlds WHERE id = ?`).get(worldId) as
    | Record<string, unknown>
    | undefined
  return row ? rowToWorld(row) : null
}

/** Caminho do arquivo de uma mídia (capa), ou null se ela não existir. */
/** Imagem base do tipo do card (0.6.25), ou null sem tipo padrão. */
export function cardBaseImage(db: SqliteDatabase, card: Card): string | null {
  if (!card.typeId) return null
  const row = db.prepare(`SELECT icon, name FROM card_types WHERE id = ?`).get(card.typeId) as
    | { icon: string | null; name: string | null }
    | undefined
  return row ? cardBaseImagePath(row) : null
}

export function mediaFilePath(db: SqliteDatabase, mediaId: string | null): string | null {
  if (!mediaId) return null
  const row = db.prepare(`SELECT file_path FROM media WHERE id = ?`).get(mediaId) as
    | { file_path: string }
    | undefined
  return row?.file_path ?? null
}

/** Ligações de um card: quem ele menciona + quem menciona ele, sem repetir. */
export function cardLinks(db: SqliteDatabase, cardId: string): Card[] {
  const seen = new Set<string>()
  const out: Card[] = []
  for (const card of [...listMentions(db, cardId), ...listBacklinks(db, cardId)]) {
    if (seen.has(card.id)) continue
    seen.add(card.id)
    out.push(card)
  }
  return out.sort((a, b) => a.title.localeCompare(b.title))
}
