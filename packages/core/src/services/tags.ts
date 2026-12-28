import type { SqliteDatabase } from '../db/database'
import { ensureTagsTable } from '../db/migrations'
import { normalizeTag } from './content'
import { newId } from './store'
import type { TagMeta } from '../types'
import { stripSecretText, type PlayerViewOptions } from './secrets'
import { listWorldTags } from './links'

/**
 * Metadados das tags (0.2.3): cada tag de um mundo pode ter uma descrição
 * — "o que essa tag significa" — guardada na tabela `tags` (v3), por
 * (mundo, tag normalizada). Desde a 1.0.7 a linha da tabela também é a
 * existência da tag sozinha: o botão "+ Tag" cria a tag antes de
 * qualquer card usar, e ela aparece na lista com 0 cards até ser usada
 * (a contagem continua vindo do conteúdo dos cards, nós tagMention).
 */
export function listTagMeta(db: SqliteDatabase, worldId: string, opts?: PlayerViewOptions): TagMeta[] {
  ensureTagsTable(db)
  const rows = db
    .prepare(`SELECT name, description, color FROM tags WHERE world_id = ? ORDER BY name COLLATE NOCASE`)
    .all(worldId) as { name: string; description: string | null; color: string | null }[]
  const metas = rows.map((r) => ({ tag: normalizeTag(r.name), description: r.description, color: r.color }))
  if (!opts?.playerMode) return metas
  // Tag que só existe em card/trecho secreto não aparece para o jogador.
  const visible = new Set(listWorldTags(db, worldId, opts).map((t) => t.tag))
  return metas
    .filter((m) => visible.has(m.tag))
    .map((m) => ({ ...m, description: m.description ? stripSecretText(m.description) : m.description }))
}

export function getTagDescription(db: SqliteDatabase, worldId: string, tag: string): string | null {
  ensureTagsTable(db)
  const row = db.prepare(`SELECT description FROM tags WHERE world_id = ? AND name = ?`).get(worldId, normalizeTag(tag)) as
    | { description: string | null }
    | undefined
  return row?.description ?? null
}

/** Cria ou atualiza a descrição de uma tag (descrição vazia limpa o texto). */
export function setTagDescription(db: SqliteDatabase, worldId: string, tag: string, description: string): TagMeta {
  ensureTagsTable(db)
  const clean = normalizeTag(tag)
  if (!clean) throw new Error('tag-name-required')
  const desc = description.trim() || null
  const existing = db.prepare(`SELECT id FROM tags WHERE world_id = ? AND name = ?`).get(worldId, clean) as { id: string } | undefined
  if (existing) {
    db.prepare(`UPDATE tags SET description = ? WHERE id = ?`).run(desc, existing.id)
  } else {
    db.prepare(`INSERT INTO tags (id, world_id, name, color, description) VALUES (?, ?, ?, '#9a9cab', ?)`).run(
      newId(), worldId, clean, desc,
    )
  }
  return { tag: clean, description: desc, color: '#9a9cab' }
}

/**
 * Cria uma tag nova sozinha (1.0.7, botão "+ Tag" na visão Tags): a
 * linha na tabela `tags` faz ela existir e aparecer na lista com 0
 * cards, pronta para usar num card depois (a sugestão do editor a
 * conhece). Nome que já existe — na tabela ou usado em algum card,
 * com ou sem `#`, maiúscula ou minúscula — avisa em vez de duplicar.
 * No modo jogador quem barra é o main (canal de escrita recusado).
 */
export function createTag(db: SqliteDatabase, worldId: string, name: string, description = ''): TagMeta {
  ensureTagsTable(db)
  const clean = normalizeTag(name)
  if (!clean) throw new Error('tag-name-required')
  if (listWorldTags(db, worldId).some((t) => t.tag === clean)) {
    throw new Error(`tag-already-exists: a tag #${clean} já existe neste mundo`)
  }
  const desc = description.trim() || null
  db.prepare(`INSERT INTO tags (id, world_id, name, color, description) VALUES (?, ?, ?, '#9a9cab', ?)`).run(
    newId(), worldId, clean, desc,
  )
  return { tag: clean, description: desc, color: '#9a9cab' }
}
