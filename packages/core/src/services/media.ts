import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { extname, join } from 'node:path'
import type Database from 'better-sqlite3'
import { newId } from './store'
import type { MediaItem } from '../types'

/**
 * Mídia por conteúdo (revisão, item 7): dedup GLOBAL por hash, não por mundo.
 * O arquivo físico existe uma única vez em `media/<2 primeiros do hash>/<hash><ext>`
 * e cada mundo guarda sua própria linha apontando para o mesmo `file_path`.
 * A exclusão só apaga o arquivo quando nenhum mundo mais o usa.
 */
export function contentPath(hash: string, ext: string): string {
  return `${hash.slice(0, 2)}/${hash}${ext}`
}

export function rowToMedia(row: Record<string, unknown>): MediaItem {
  return {
    id: String(row.id),
    worldId: (row.world_id as string | null) ?? null,
    filePath: String(row.file_path),
    type: String(row.type),
    name: String(row.name),
    hash: (row.hash as string | null) ?? null,
    size: (row.size as number | null) ?? null,
    folderId: (row.folder_id as string | null) ?? null,
  }
}

/** Tipo da mídia para o filtro da biblioteca: imagem, gif ou vídeo. */
export function mediaKind(item: Pick<MediaItem, 'type' | 'filePath'>): 'image' | 'gif' | 'video' {
  const ext = item.filePath.slice(item.filePath.lastIndexOf('.')).toLowerCase()
  if (ext === '.gif') return 'gif'
  if (item.type === 'video' || ['.mp4', '.webm', '.mov', '.m4v'].includes(ext)) return 'video'
  return 'image'
}

/** Move uma mídia para uma pasta da biblioteca (null = sem pasta). */
export function moveMediaToFolder(db: Database.Database, id: string, folderId: string | null): MediaItem {
  const item = getMedia(db, id)
  if (!item) throw new Error('media-not-found')
  if (folderId) {
    const folder = db.prepare(`SELECT id FROM folders WHERE id = ? AND scope = 'media'`).get(folderId)
    if (!folder) throw new Error('folder-not-found')
  }
  db.prepare(`UPDATE media SET folder_id = ? WHERE id = ?`).run(folderId, id)
  return { ...item, folderId }
}

export function getMedia(db: Database.Database, id: string): MediaItem | null {
  const row = db.prepare(`SELECT * FROM media WHERE id = ?`).get(id) as Record<string, unknown> | undefined
  return row ? rowToMedia(row) : null
}

/** Todas as mídias de um mundo (as mais recentes primeiro). */
export function listMedia(db: Database.Database, worldId: string): MediaItem[] {
  const rows = db.prepare(`SELECT * FROM media WHERE world_id = ? ORDER BY rowid DESC`).all(worldId) as Record<string, unknown>[]
  return rows.map(rowToMedia)
}

/** `true` quando a mídia é capa de um mundo ou de um card. */
export function isMediaInUse(db: Database.Database, id: string): boolean {
  const world = db.prepare(`SELECT id FROM worlds WHERE cover_media_id = ?`).get(id)
  if (world) return true
  const card = db.prepare(`SELECT id FROM cards WHERE cover_media_id = ?`).get(id)
  return Boolean(card)
}

/**
 * Exclui uma mídia — só se não estiver em uso (0.2.2): a biblioteca não
 * deixa apagar a capa de um mundo ou de um card por acidente.
 */
export function deleteMedia(db: Database.Database, mediaDir: string, id: string): void {
  if (isMediaInUse(db, id)) throw new Error('media-in-use: a mídia é capa de um mundo ou de um card')
  removeMedia(db, mediaDir, id)
}

export function hashFile(buffer: Buffer): string {
  return createHash('sha256').update(buffer).digest('hex')
}

export function storeMedia(
  db: Database.Database,
  mediaDir: string,
  input: { worldId: string | null; buffer: Buffer; name: string; type: string },
): MediaItem {
  const hash = hashFile(input.buffer)
  const ext = extname(input.name).toLowerCase()
  const filePath = contentPath(hash, ext)
  const existing = db.prepare(`SELECT * FROM media WHERE hash = ?`).get(hash) as Record<string, unknown> | undefined
  if (!existing) {
    const abs = join(mediaDir, filePath)
    mkdirSync(join(mediaDir, hash.slice(0, 2)), { recursive: true })
    writeFileSync(abs, input.buffer)
  }
  const item: MediaItem = {
    id: newId(),
    worldId: input.worldId,
    filePath,
    type: input.type,
    name: input.name,
    hash,
    size: input.buffer.length,
    folderId: null,
  }
  db.prepare(
    `INSERT INTO media (id, world_id, file_path, type, name, hash, size) VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(item.id, item.worldId, item.filePath, item.type, item.name, item.hash, item.size)
  return item
}

export function removeMedia(db: Database.Database, mediaDir: string, id: string): void {
  const row = db.prepare(`SELECT * FROM media WHERE id = ?`).get(id) as Record<string, unknown> | undefined
  if (!row) return
  db.prepare(`DELETE FROM media WHERE id = ?`).run(id)
  const stillUsed = (
    db.prepare(`SELECT COUNT(*) AS n FROM media WHERE file_path = ?`).get(row.file_path) as { n: number }
  ).n
  if (stillUsed === 0) {
    rmSync(join(mediaDir, String(row.file_path)), { force: true })
  }
}

/** Copia uma árvore de mídia inteira (usado pelo backup automático). */
export function copyMediaDir(srcDir: string, destDir: string): void {
  if (!existsSync(srcDir)) return
  cpSync(srcDir, destDir, { recursive: true })
}
