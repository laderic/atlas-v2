import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { extname, join } from 'node:path'
import type { SqliteDatabase } from '../db/database'
import { newId } from './store'
import { playerMediaIds, stripSecretText, type PlayerViewOptions } from './secrets'
import type { FetchImpl } from './radio'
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
export function moveMediaToFolder(db: SqliteDatabase, id: string, folderId: string | null): MediaItem {
  const item = getMedia(db, id)
  if (!item) throw new Error('media-not-found')
  if (folderId) {
    const folder = db.prepare(`SELECT id FROM folders WHERE id = ? AND scope = 'media'`).get(folderId)
    if (!folder) throw new Error('folder-not-found')
  }
  db.prepare(`UPDATE media SET folder_id = ? WHERE id = ?`).run(folderId, id)
  return { ...item, folderId }
}

/** Tamanho máximo do nome exibido de uma mídia (0.4.2). */
export const MAX_MEDIA_NAME_LENGTH = 200

/**
 * Renomeia uma mídia da biblioteca (0.4.2): muda só o nome exibido/guardado
 * no banco (`media.name`) — o arquivo físico continua com o nome interno
 * por hash, então capas, fichas e qualquer lugar que mostre a mídia passam
 * a ver o nome novo sem quebrar nada.
 */
export function renameMedia(db: SqliteDatabase, id: string, name: string): MediaItem {
  const item = getMedia(db, id)
  if (!item) throw new Error('media-not-found')
  const clean = name.trim()
  if (!clean) throw new Error('media-name-empty: o nome não pode ficar vazio')
  if (clean.length > MAX_MEDIA_NAME_LENGTH) throw new Error('media-name-too-long: o nome passa de 200 caracteres')
  db.prepare(`UPDATE media SET name = ? WHERE id = ?`).run(clean, id)
  return { ...item, name: clean }
}

export function getMedia(db: SqliteDatabase, id: string, opts?: PlayerViewOptions): MediaItem | null {
  const row = db.prepare(`SELECT * FROM media WHERE id = ?`).get(id) as Record<string, unknown> | undefined
  if (!row) return null
  const item = rowToMedia(row)
  if (!opts?.playerMode) return item
  // Modo jogador: mídia que só o segredo usa é como se não existisse.
  if (!item.worldId || !playerMediaIds(db, item.worldId).has(item.id)) return null
  return { ...item, name: stripSecretText(item.name) }
}

/**
 * Todas as mídias de um mundo (as mais recentes primeiro). Documento
 * (0.6.21) não entra: o arquivo dele mora numa linha de mídia com
 * `type = 'document'`, mas quem lista documento é a tela de
 * Documentos — na Biblioteca e nos seletores de capa ele não aparece.
 */
export function listMedia(db: SqliteDatabase, worldId: string, opts?: PlayerViewOptions): MediaItem[] {
  const rows = db
    .prepare(`SELECT * FROM media WHERE world_id = ? AND type <> 'document' ORDER BY rowid DESC`)
    .all(worldId) as Record<string, unknown>[]
  const items = rows.map(rowToMedia)
  if (!opts?.playerMode) return items
  const visible = playerMediaIds(db, worldId)
  return items.filter((i) => visible.has(i.id)).map((i) => ({ ...i, name: stripSecretText(i.name) }))
}

// Ids de mídia fora da lista do mundo (0.6.6): vive em `mediaList.ts`
// (puro, sem Node) para o renderer usar — reexportado aqui para quem
// já importa de `services/media`.
export { missingMediaIds } from './mediaList'

/** `true` quando a mídia é capa de um mundo ou de um card — ou o PDF de uma ficha. */
export function isMediaInUse(db: SqliteDatabase, id: string): boolean {
  const world = db.prepare(`SELECT id FROM worlds WHERE cover_media_id = ?`).get(id)
  if (world) return true
  const card = db.prepare(`SELECT id FROM cards WHERE cover_media_id = ?`).get(id)
  if (card) return true
  // PDF de ficha importada (0.4.1): a tabela pode não existir em bancos
  // abertos por fora do `openDatabase`.
  const tableExists = (name: string) =>
    (db.prepare(`SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = ?`).get(name) as { n: number }).n > 0
  if (tableExists('character_sheets')) {
    const sheet = db.prepare(`SELECT id FROM character_sheets WHERE file_media_id = ?`).get(id)
    if (sheet) return true
  }
  // Livro diagramado (0.6.17): capa/contracapa e imagem no capítulo.
  if (tableExists('books')) {
    const cols = (db.pragma('table_info(books)') as { name: string }[]).map((c) => c.name)
    if (cols.includes('cover_media_id') && db.prepare(`SELECT id FROM books WHERE cover_media_id = ?`).get(id)) return true
    if (cols.includes('back_media_id') && db.prepare(`SELECT id FROM books WHERE back_media_id = ?`).get(id)) return true
  }
  if (tableExists('chapter_images')) {
    if (db.prepare(`SELECT id FROM chapter_images WHERE media_id = ?`).get(id)) return true
  }
  // Documento do mundo (0.6.21): o arquivo mora nesta linha de mídia.
  if (tableExists('documents')) {
    if (db.prepare(`SELECT id FROM documents WHERE media_id = ?`).get(id)) return true
  }
  // Bloco de imagem da caixa da Wiki (0.6.29).
  if (tableExists('wiki_blocks')) {
    if (db.prepare(`SELECT id FROM wiki_blocks WHERE media_id = ?`).get(id)) return true
  }
  return false
}

/**
 * Exclui uma mídia — só se não estiver em uso (0.2.2): a biblioteca não
 * deixa apagar a capa de um mundo ou de um card por acidente.
 */
export function deleteMedia(db: SqliteDatabase, mediaDir: string, id: string): void {
  if (isMediaInUse(db, id)) throw new Error('media-in-use: a mídia é capa de um mundo ou de um card')
  removeMedia(db, mediaDir, id)
}

export function hashFile(buffer: Buffer): string {
  return createHash('sha256').update(buffer).digest('hex')
}

export function storeMedia(
  db: SqliteDatabase,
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

/** Tamanho máximo de uma mídia (o mesmo do upload por arquivo, 20 MB). */
export const MAX_MEDIA_BYTES = 20 * 1024 * 1024

const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.avif'])
const VIDEO_EXTS = new Set(['.mp4', '.webm', '.mov', '.m4v'])

const EXT_BY_CONTENT_TYPE: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/gif': '.gif',
  'image/webp': '.webp',
  'image/avif': '.avif',
  'video/mp4': '.mp4',
  'video/webm': '.webm',
  'video/quicktime': '.mov',
  'video/x-m4v': '.m4v',
}

/**
 * Importa uma mídia por link (0.2.4): baixa a imagem, GIF ou vídeo da
 * URL e salva LOCALMENTE na biblioteca, com o mesmo dedup por hash e a
 * mesma pasta de mídia dos arquivos enviados — se o link quebrar depois,
 * a imagem continua lá. O tipo certo (Imagem/GIF/Vídeo) sai da extensão,
 * então o filtro da biblioteca funciona.
 *
 * Erros com mensagem clara: link inválido, falha ao baixar, arquivo que
 * não é imagem/vídeo, tamanho acima de 20 MB.
 */
export async function importMediaFromUrl(
  db: SqliteDatabase,
  mediaDir: string,
  worldId: string,
  rawUrl: string,
  // Mesmo motivo do título do YouTube em `radio.ts`: o `fetch` global do
  // main não usa o proxy do sistema e a importação por link falhava atrás
  // de proxy (0.6.2). O main passa `net.fetch` (rede do Chromium).
  fetchImpl: FetchImpl = fetch,
): Promise<MediaItem> {
  let parsed: URL
  try {
    parsed = new URL(rawUrl.trim())
  } catch {
    throw new Error('link-invalido: cole um link http(s) de imagem, GIF ou vídeo')
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('link-invalido: o link precisa começar com http:// ou https://')
  }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 20000)
  let res: Response
  try {
    res = await fetchImpl(parsed.toString(), {
      signal: controller.signal,
      redirect: 'follow',
      headers: { 'User-Agent': 'Atlas/0.2.4' },
    })
  } catch {
    throw new Error('download-falhou: não consegui baixar o link — confira se ele está certo e tente de novo')
  } finally {
    clearTimeout(timer)
  }
  if (!res.ok) throw new Error(`download-falhou: o servidor respondeu ${res.status}`)
  const contentType = (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase()
  const fromType = EXT_BY_CONTENT_TYPE[contentType]
  const fromPath = extname(parsed.pathname).toLowerCase()
  const ext = fromType ?? (IMAGE_EXTS.has(fromPath) || VIDEO_EXTS.has(fromPath) ? fromPath : '')
  if (!ext) throw new Error('nao-e-midia: o link não é uma imagem, GIF ou vídeo')
  const declared = res.headers.get('content-length')
  if (declared && Number(declared) > MAX_MEDIA_BYTES) {
    throw new Error('media-too-large: o arquivo passa de 20 MB')
  }
  const buffer = Buffer.from(await res.arrayBuffer())
  if (buffer.length > MAX_MEDIA_BYTES) throw new Error('media-too-large: o arquivo passa de 20 MB')
  let name = `importado${ext}`
  try {
    const rawName = decodeURIComponent(parsed.pathname.split('/').filter(Boolean).pop() ?? '')
    if (rawName && extname(rawName).toLowerCase() === ext) name = rawName
  } catch {
    // Nome estranho na URL: fica o nome padrão.
  }
  return storeMedia(db, mediaDir, {
    worldId,
    buffer,
    name,
    type: VIDEO_EXTS.has(ext) ? 'video' : 'image',
  })
}

export function removeMedia(db: SqliteDatabase, mediaDir: string, id: string): void {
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
