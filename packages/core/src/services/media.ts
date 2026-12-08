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
  }
}

export function getMedia(db: Database.Database, id: string): MediaItem | null {
  const row = db.prepare(`SELECT * FROM media WHERE id = ?`).get(id) as Record<string, unknown> | undefined
  return row ? rowToMedia(row) : null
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
