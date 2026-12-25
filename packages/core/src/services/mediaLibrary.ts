import type { SqliteDatabase } from '../db/database'
import type { MediaItem } from '../types'
import { newId } from './store'
import { playerMediaIds, stripSecretText, type PlayerViewOptions } from './secrets'

/**
 * Biblioteca de mídia sem Node (0.7.5, mobile funciona sozinho): as
 * mesmas linhas da tabela `media` e o mesmo caminho por conteúdo do
 * desktop (`media/<2 primeiros do hash>/<hash><ext>`), mas sem tocar
 * no disco — quem grava/apaga o arquivo é a plataforma (no celular, a
 * pasta privada do app; no PC, `services/media.ts` continua cuidando
 * do disco). Assim a imagem que nasce no celular entra no .zip do
 * mundo e o PC lê sem tradução, e vice-versa.
 */

export const MEDIA_IMAGE_EXTS = ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.avif'] as const

/** Caminho por conteúdo, idêntico ao `contentPath` do desktop. */
export function mediaContentPath(hash: string, ext: string): string {
  return `${hash.slice(0, 2)}/${hash}${ext}`
}

function rowToItem(row: Record<string, unknown>): MediaItem {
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

/** Todas as mídias de um mundo (as mais recentes primeiro). */
export function listWorldMedia(db: SqliteDatabase, worldId: string, opts?: PlayerViewOptions): MediaItem[] {
  const rows = db
    .prepare(`SELECT * FROM media WHERE world_id = ? ORDER BY rowid DESC`)
    .all(worldId) as Record<string, unknown>[]
  const items = rows.map(rowToItem)
  if (!opts?.playerMode) return items
  const visible = playerMediaIds(db, worldId)
  return items.filter((i) => visible.has(i.id)).map((i) => ({ ...i, name: stripSecretText(i.name) }))
}

export function getMediaItem(db: SqliteDatabase, id: string, opts?: PlayerViewOptions): MediaItem | null {
  const row = db.prepare(`SELECT * FROM media WHERE id = ?`).get(id) as
    | Record<string, unknown>
    | undefined
  if (!row) return null
  const item = rowToItem(row)
  if (!opts?.playerMode) return item
  if (!item.worldId || !playerMediaIds(db, item.worldId).has(item.id)) return null
  return { ...item, name: stripSecretText(item.name) }
}

/**
 * Registra uma imagem já gravada pela plataforma. Dedup por conteúdo
 * dentro do mundo: a mesma foto adicionada duas vezes devolve a linha
 * que já existe em vez de duplicar na biblioteca. O arquivo físico é
 * um só por hash (a plataforma só grava se ainda não existir).
 */
export function insertWorldMedia(
  db: SqliteDatabase,
  input: { worldId: string; hash: string; ext: string; name: string; size: number },
): MediaItem {
  const world = db.prepare(`SELECT id FROM worlds WHERE id = ?`).get(input.worldId)
  if (!world) throw new Error('world-not-found')
  const hash = input.hash.trim().toLowerCase()
  if (!/^[0-9a-f]{64}$/.test(hash)) throw new Error('media-hash-invalido')
  const ext = input.ext.trim().toLowerCase()
  if (!(MEDIA_IMAGE_EXTS as readonly string[]).includes(ext)) {
    throw new Error('media-nao-e-imagem: escolha uma imagem (PNG, JPG, GIF, WebP ou AVIF)')
  }
  const existing = db
    .prepare(`SELECT * FROM media WHERE world_id = ? AND hash = ?`)
    .get(input.worldId, hash) as Record<string, unknown> | undefined
  if (existing) return rowToItem(existing)
  const item: MediaItem = {
    id: newId(),
    worldId: input.worldId,
    filePath: mediaContentPath(hash, ext),
    type: 'image',
    name: input.name.trim() || `imagem${ext}`,
    hash,
    size: input.size,
    folderId: null,
  }
  db.prepare(
    `INSERT INTO media (id, world_id, file_path, type, name, hash, size) VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(item.id, item.worldId, item.filePath, item.type, item.name, item.hash, item.size)
  return item
}

/** Renomeia o nome exibido (o arquivo por hash não muda). */
export function renameWorldMedia(db: SqliteDatabase, id: string, name: string): MediaItem {
  const item = getMediaItem(db, id)
  if (!item) throw new Error('media-not-found')
  const clean = name.trim()
  if (!clean) throw new Error('media-name-empty: o nome não pode ficar vazio')
  if (clean.length > 200) throw new Error('media-name-too-long: o nome passa de 200 caracteres')
  db.prepare(`UPDATE media SET name = ? WHERE id = ?`).run(clean, id)
  return { ...item, name: clean }
}

export type MediaUsage = 'world-cover' | 'card-cover' | 'map-background' | 'board-image' | 'sheet-file' | 'book-cover' | 'book-back' | 'chapter-image' | 'document' | 'wiki-block' | 'timeline-event' | 'language-symbol'

/**
 * Onde a imagem está em uso. A biblioteca do celular usa isto para
 * não deixar apagar por acidente a capa de um card/mundo, o fundo de
 * um mapa ou a foto de um quadro (o desktop só protegia capas).
 */
export function mediaUsage(db: SqliteDatabase, id: string): MediaUsage[] {
  const usage: MediaUsage[] = []
  const has = (sql: string): boolean => Boolean(db.prepare(sql).get(id))
  const tableExists = (name: string): boolean =>
    (db.prepare(`SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = ?`).get(name) as { n: number }).n > 0
  if (has(`SELECT id FROM worlds WHERE cover_media_id = ?`)) usage.push('world-cover')
  if (has(`SELECT id FROM cards WHERE cover_media_id = ?`)) usage.push('card-cover')
  if (tableExists('maps') && has(`SELECT id FROM maps WHERE background_media_id = ?`)) {
    usage.push('map-background')
  }
  if (tableExists('board_nodes') && has(`SELECT id FROM board_nodes WHERE media_id = ?`)) {
    usage.push('board-image')
  }
  if (tableExists('character_sheets') && has(`SELECT id FROM character_sheets WHERE file_media_id = ?`)) {
    usage.push('sheet-file')
  }
  // Livro diagramado (0.6.17): arte da capa/contracapa e imagem no capítulo.
  const bookCols = tableExists('books')
    ? (db.pragma('table_info(books)') as { name: string }[]).map((c) => c.name)
    : []
  if (bookCols.includes('cover_media_id') && has(`SELECT id FROM books WHERE cover_media_id = ?`)) {
    usage.push('book-cover')
  }
  if (bookCols.includes('back_media_id') && has(`SELECT id FROM books WHERE back_media_id = ?`)) {
    usage.push('book-back')
  }
  if (tableExists('chapter_images') && has(`SELECT id FROM chapter_images WHERE media_id = ?`)) {
    usage.push('chapter-image')
  }
  // Documento do mundo (0.6.21): apagar a mídia apagaria o documento.
  if (tableExists('documents') && has(`SELECT id FROM documents WHERE media_id = ?`)) {
    usage.push('document')
  }
  // Bloco de imagem da caixa da Wiki (0.6.29).
  if (tableExists('wiki_blocks') && has(`SELECT id FROM wiki_blocks WHERE media_id = ?`)) {
    usage.push('wiki-block')
  }
  // Capa de evento da linha do tempo (0.6.34).
  const eventCols = tableExists('timeline_events')
    ? (db.pragma('table_info(timeline_events)') as { name: string }[]).map((c) => c.name)
    : []
  if (eventCols.includes('cover_media_id') && has(`SELECT id FROM timeline_events WHERE cover_media_id = ?`)) {
    usage.push('timeline-event')
  }
  // Símbolo de letra ou de palavra da língua inventada (0.6.39/0.6.42).
  const letterSymbol =
    tableExists('language_letters') && has(`SELECT id FROM language_letters WHERE media_id = ?`)
  const wordCols = tableExists('language_words')
    ? (db.pragma('table_info(language_words)') as { name: string }[]).map((c) => c.name)
    : []
  const wordSymbol =
    wordCols.includes('symbol_media_id') &&
    has(`SELECT id FROM language_words WHERE symbol_media_id = ?`)
  if (letterSymbol || wordSymbol) usage.push('language-symbol')
  return usage
}

/**
 * Apaga a linha da biblioteca (só se não estiver em uso) e devolve o
 * caminho do arquivo para a plataforma apagar do disco — `null`
 * quando outro mundo ainda usa o mesmo arquivo por hash.
 */
export function deleteWorldMedia(
  db: SqliteDatabase,
  id: string,
): { filePathToDelete: string | null } {
  const item = getMediaItem(db, id)
  if (!item) throw new Error('media-not-found')
  if (mediaUsage(db, id).length > 0) {
    throw new Error('media-in-use: a imagem está em uso (capa, mapa ou quadro)')
  }
  db.prepare(`DELETE FROM media WHERE id = ?`).run(id)
  const stillUsed = (
    db.prepare(`SELECT COUNT(*) AS n FROM media WHERE file_path = ?`).get(item.filePath) as {
      n: number
    }
  ).n
  return { filePathToDelete: stillUsed === 0 ? item.filePath : null }
}
