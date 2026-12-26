import type { SqliteDatabase } from '../db/database'
import type { Book, BookCatalog, BookDesign, Chapter, ChapterImage, ChapterRevision } from '../types'
import { normalizeBookDesign } from './bookDesign'
import { defaultBookCatalog, normalizeBookCatalog, parseIsbn } from './bookEditorial'
import { countWords } from './calendar'
import { newId } from './store'
import { secretCardTitles, stripSecretMentions, stripSecretText, type PlayerViewOptions } from './secrets'

/**
 * Escrita (Fase 3, 0.4.0): livros por mundo, com capítulos de texto simples
 * (autosave seguro, contador de palavras) e revisões — snapshots do texto
 * com data, que podem ser restaurados.
 *
 * Regra da revisão (para o autosave não criar uma revisão por tecla): ao
 * salvar um capítulo com texto diferente do da última revisão, guarda uma
 * revisão nova quando a mudança é relevante — 20 palavras ou mais de
 * diferença, ou a última revisão tem mais de 10 minutos. Sem revisão
 * anterior, a primeira gravação com texto já cria uma.
 */

/** Diferença mínima de palavras para a mudança contar como relevante. */
export const REVISION_WORD_DIFF = 20
/** Tempo mínimo entre revisões automáticas (10 minutos). */
export const REVISION_MIN_INTERVAL_MS = 10 * 60 * 1000
/** Quantas revisões guardar por capítulo (as mais antigas são apagadas). */
export const REVISION_KEEP = 5

function rowToBook(row: Record<string, unknown>): Book {
  let designRaw: unknown = null
  if (typeof row.design === 'string' && row.design) {
    try {
      designRaw = JSON.parse(row.design)
    } catch {
      designRaw = null
    }
  }
  let catalogRaw: unknown = null
  if (typeof row.catalog === 'string' && row.catalog) {
    try {
      catalogRaw = JSON.parse(row.catalog)
    } catch {
      catalogRaw = null
    }
  }
  // ISBN guardado é sempre ISBN-13 válido (validado ao salvar); se um
  // banco editado à mão trouxer lixo, ele some em vez de virar código
  // de barras errado.
  const isbnRaw = typeof row.isbn === 'string' ? row.isbn : ''
  const isbn = isbnRaw && parseIsbn(isbnRaw).ok ? isbnRaw : ''
  return {
    id: String(row.id),
    worldId: String(row.world_id),
    title: String(row.title),
    author: String(row.author ?? ''),
    synopsis: String(row.synopsis ?? ''),
    coverMediaId: row.cover_media_id ? String(row.cover_media_id) : null,
    backMediaId: row.back_media_id ? String(row.back_media_id) : null,
    design: normalizeBookDesign(designRaw),
    isbn,
    catalog: normalizeBookCatalog(catalogRaw),
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  }
}

/**
 * Livro sem os trechos secretos `||…||` (modo jogador): título, autor,
 * sinopse e os textos da ficha catalográfica. O ISBN não é segredo.
 */
export function stripBookSecrets(book: Book): Book {
  return {
    ...book,
    title: stripSecretText(book.title),
    author: stripSecretText(book.author),
    synopsis: stripSecretText(book.synopsis),
    catalog: {
      ...book.catalog,
      author: stripSecretText(book.catalog.author),
      title: stripSecretText(book.catalog.title),
      subtitle: stripSecretText(book.catalog.subtitle),
      subjects: stripSecretText(book.catalog.subjects),
      publisher: stripSecretText(book.catalog.publisher),
      city: stripSecretText(book.catalog.city),
    },
  }
}

function rowToChapter(row: Record<string, unknown>): Chapter {
  return {
    id: String(row.id),
    bookId: String(row.book_id),
    title: String(row.title),
    content: String(row.content ?? ''),
    position: Number(row.position),
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  }
}

function rowToRevision(row: Record<string, unknown>): ChapterRevision {
  return {
    id: String(row.id),
    chapterId: String(row.chapter_id),
    content: String(row.content ?? ''),
    wordCount: Number(row.word_count),
    createdAt: Number(row.created_at),
  }
}

function assertWorld(db: SqliteDatabase, worldId: string): void {
  const world = db.prepare(`SELECT id FROM worlds WHERE id = ?`).get(worldId) as { id: string } | undefined
  if (!world) throw new Error('world-not-found')
}

/* ---------------- livros ---------------- */

export function listBooks(db: SqliteDatabase, worldId: string, opts?: PlayerViewOptions): Book[] {
  const rows = db.prepare(`SELECT * FROM books WHERE world_id = ? ORDER BY created_at`).all(worldId) as Record<string, unknown>[]
  const books = rows.map(rowToBook)
  if (!opts?.playerMode) return books
  return books.map(stripBookSecrets)
}

export function getBook(db: SqliteDatabase, id: string): Book | null {
  const row = db.prepare(`SELECT * FROM books WHERE id = ?`).get(id) as Record<string, unknown> | undefined
  return row ? rowToBook(row) : null
}

export function createBook(db: SqliteDatabase, worldId: string, input: { title: string }): Book {
  assertWorld(db, worldId)
  if (typeof input.title !== 'string' || input.title.trim() === '') {
    throw new Error('livro-sem-titulo: o livro precisa de um título')
  }
  const now = Date.now()
  const book: Book = {
    id: newId(),
    worldId,
    title: input.title.trim(),
    author: '',
    synopsis: '',
    coverMediaId: null,
    backMediaId: null,
    design: normalizeBookDesign(null),
    isbn: '',
    catalog: defaultBookCatalog(),
    createdAt: now,
    updatedAt: now,
  }
  db.prepare(`INSERT INTO books (id, world_id, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?)`).run(
    book.id, book.worldId, book.title, book.createdAt, book.updatedAt,
  )
  return book
}

export interface BookPatch {
  title?: string
  author?: string
  synopsis?: string
  coverMediaId?: string | null
  backMediaId?: string | null
  design?: BookDesign
  /** ISBN digitado (13 ou 10, com/sem hífens); '' limpa. Inválido é recusado. */
  isbn?: string
  catalog?: BookCatalog
}

export function updateBook(db: SqliteDatabase, id: string, patch: BookPatch): Book {
  const existing = getBook(db, id)
  if (!existing) throw new Error('livro-not-found')
  // ISBN: vazio limpa; preenchido precisa passar no dígito
  // verificador (ISBN-10 vira 978) — inválido não salva lixo.
  let isbn = existing.isbn
  if (patch.isbn !== undefined) {
    if (patch.isbn.trim() === '') {
      isbn = ''
    } else {
      const parsed = parseIsbn(patch.isbn)
      if (!parsed.ok) throw new Error(`isbn-invalido: ${parsed.reason}`)
      isbn = parsed.isbn13
    }
  }
  const next: Book = {
    ...existing,
    title: patch.title !== undefined ? patch.title.trim() : existing.title,
    author: patch.author !== undefined ? patch.author : existing.author,
    synopsis: patch.synopsis !== undefined ? patch.synopsis : existing.synopsis,
    coverMediaId: patch.coverMediaId !== undefined ? patch.coverMediaId : existing.coverMediaId,
    backMediaId: patch.backMediaId !== undefined ? patch.backMediaId : existing.backMediaId,
    design: patch.design !== undefined ? normalizeBookDesign(patch.design) : existing.design,
    isbn,
    catalog: patch.catalog !== undefined ? normalizeBookCatalog(patch.catalog) : existing.catalog,
    updatedAt: Date.now(),
  }
  if (next.title === '') throw new Error('livro-sem-titulo: o livro precisa de um título')
  db.prepare(
    `UPDATE books SET title = ?, author = ?, synopsis = ?, cover_media_id = ?, back_media_id = ?, design = ?, isbn = ?, catalog = ?, updated_at = ? WHERE id = ?`,
  ).run(
    next.title,
    next.author,
    next.synopsis,
    next.coverMediaId,
    next.backMediaId,
    JSON.stringify(next.design),
    next.isbn,
    JSON.stringify(next.catalog),
    next.updatedAt,
    next.id,
  )
  return next
}

export function removeBook(db: SqliteDatabase, id: string): void {
  db.prepare(`DELETE FROM books WHERE id = ?`).run(id)
}

/* ---------------- capítulos ---------------- */

export function listChapters(db: SqliteDatabase, bookId: string, opts?: PlayerViewOptions): Chapter[] {
  const rows = db.prepare(`SELECT * FROM chapters WHERE book_id = ? ORDER BY position, created_at`).all(bookId) as Record<string, unknown>[]
  const chapters = rows.map(rowToChapter)
  if (!opts?.playerMode) return chapters
  // Trecho ||…|| no capítulo também é segredo no modo jogador, e a
  // menção `@CardSecreto` sai inteira (0.6.31) — o nome não aparece.
  const book = getBook(db, bookId)
  const secretTitles = book ? secretCardTitles(db, book.worldId) : []
  return chapters.map((c) => ({
    ...c,
    title: stripSecretText(c.title),
    content: stripSecretMentions(stripSecretText(c.content), secretTitles),
  }))
}

export function getChapter(db: SqliteDatabase, id: string): Chapter | null {
  const row = db.prepare(`SELECT * FROM chapters WHERE id = ?`).get(id) as Record<string, unknown> | undefined
  return row ? rowToChapter(row) : null
}

export function createChapter(db: SqliteDatabase, bookId: string, input: { title: string }): Chapter {
  const book = getBook(db, bookId)
  if (!book) throw new Error('livro-not-found')
  if (typeof input.title !== 'string' || input.title.trim() === '') {
    throw new Error('capitulo-sem-titulo: o capítulo precisa de um título')
  }
  const maxPos = db.prepare(`SELECT COALESCE(MAX(position), -1) AS m FROM chapters WHERE book_id = ?`).get(bookId) as { m: number }
  const now = Date.now()
  const chapter: Chapter = {
    id: newId(),
    bookId,
    title: input.title.trim(),
    content: '',
    position: maxPos.m + 1,
    createdAt: now,
    updatedAt: now,
  }
  db.prepare(
    `INSERT INTO chapters (id, book_id, title, content, position, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(chapter.id, chapter.bookId, chapter.title, chapter.content, chapter.position, chapter.createdAt, chapter.updatedAt)
  return chapter
}

/** Última revisão de um capítulo (a mais recente). */
export function latestRevision(db: SqliteDatabase, chapterId: string): ChapterRevision | null {
  const row = db.prepare(`SELECT * FROM chapter_revisions WHERE chapter_id = ? ORDER BY created_at DESC LIMIT 1`).get(chapterId) as Record<string, unknown> | undefined
  return row ? rowToRevision(row) : null
}

/**
 * Guarda uma revisão nova do texto, sem perguntar se a mudança é
 * relevante — usado pela restauração, que nunca pode perder o texto atual.
 */
export function createRevision(db: SqliteDatabase, chapterId: string, content: string, now = Date.now()): ChapterRevision {
  const revision: ChapterRevision = { id: newId(), chapterId, content, wordCount: countWords(content), createdAt: now }
  db.prepare(`INSERT INTO chapter_revisions (id, chapter_id, content, word_count, created_at) VALUES (?, ?, ?, ?, ?)`).run(
    revision.id, revision.chapterId, revision.content, revision.wordCount, revision.createdAt,
  )
  // Guarda no máximo REVISION_KEEP por capítulo — apaga as mais antigas.
  const extra = db.prepare(`SELECT id FROM chapter_revisions WHERE chapter_id = ? ORDER BY created_at DESC LIMIT -1 OFFSET ?`).all(chapterId, REVISION_KEEP) as { id: string }[]
  for (const row of extra) {
    db.prepare(`DELETE FROM chapter_revisions WHERE id = ?`).run(row.id)
  }
  return revision
}

/**
 * Decide se salvar este texto merece uma revisão nova — e, se sim, guarda.
 * Chamado dentro de `updateChapter`; também usado pelos testes.
 */
export function maybeCreateRevision(db: SqliteDatabase, chapterId: string, content: string, now = Date.now()): ChapterRevision | null {
  const latest = latestRevision(db, chapterId)
  if (latest && latest.content === content) return null
  if (latest) {
    const wordDiff = Math.abs(countWords(content) - latest.wordCount)
    const young = now - latest.createdAt < REVISION_MIN_INTERVAL_MS
    if (wordDiff < REVISION_WORD_DIFF && young) return null
  }
  return createRevision(db, chapterId, content, now)
}

export function updateChapter(
  db: SqliteDatabase,
  id: string,
  patch: Partial<{ title: string; content: string }>,
): Chapter {
  const existing = getChapter(db, id)
  if (!existing) throw new Error('capitulo-not-found')
  const next: Chapter = {
    ...existing,
    title: patch.title !== undefined ? patch.title.trim() : existing.title,
    content: patch.content !== undefined ? patch.content : existing.content,
    updatedAt: Date.now(),
  }
  if (next.title === '') throw new Error('capitulo-sem-titulo: o capítulo precisa de um título')
  db.transaction(() => {
    db.prepare(`UPDATE chapters SET title = ?, content = ?, updated_at = ? WHERE id = ?`).run(
      next.title, next.content, next.updatedAt, next.id,
    )
    if (patch.content !== undefined && patch.content !== existing.content) {
      maybeCreateRevision(db, id, patch.content, next.updatedAt)
    }
  })()
  return next
}

export function removeChapter(db: SqliteDatabase, id: string): void {
  db.prepare(`DELETE FROM chapters WHERE id = ?`).run(id)
}

/* ---------------- revisões ---------------- */

/** Revisões de um capítulo, da mais recente para a mais antiga. */
export function listRevisions(db: SqliteDatabase, chapterId: string, opts?: PlayerViewOptions): ChapterRevision[] {
  // Revisão é texto antigo: no modo jogador ela não aparece (pode
  // conter o que hoje é segredo).
  if (opts?.playerMode) return []
  const rows = db.prepare(`SELECT * FROM chapter_revisions WHERE chapter_id = ? ORDER BY created_at DESC`).all(chapterId) as Record<string, unknown>[]
  return rows.map(rowToRevision)
}

export function getRevision(db: SqliteDatabase, id: string): ChapterRevision | null {
  const row = db.prepare(`SELECT * FROM chapter_revisions WHERE id = ?`).get(id) as Record<string, unknown> | undefined
  return row ? rowToRevision(row) : null
}

/** Apaga UMA revisão (0.4.1): o texto do capítulo não muda, só o snapshot some. */
export function removeRevision(db: SqliteDatabase, id: string): void {
  const existing = getRevision(db, id)
  if (!existing) throw new Error('revisao-not-found')
  db.prepare(`DELETE FROM chapter_revisions WHERE id = ?`).run(id)
}

/**
 * Restaura o texto de uma revisão num capítulo. O texto atual é guardado
 * como revisão antes (se for diferente da última), para a restauração
 * nunca apagar o que estava escrito.
 */
export function restoreRevision(db: SqliteDatabase, revisionId: string): Chapter {
  const revision = getRevision(db, revisionId)
  if (!revision) throw new Error('revisao-not-found')
  const chapter = getChapter(db, revision.chapterId)
  if (!chapter) throw new Error('capitulo-not-found')
  if (chapter.content === revision.content) return chapter
  const updated: Chapter = { ...chapter, content: revision.content, updatedAt: Date.now() }
  db.transaction(() => {
    const latest = latestRevision(db, chapter.id)
    if (!latest || latest.content !== chapter.content) {
      createRevision(db, chapter.id, chapter.content, updated.updatedAt)
    }
    db.prepare(`UPDATE chapters SET title = ?, content = ?, updated_at = ? WHERE id = ?`).run(
      updated.title, updated.content, updated.updatedAt, updated.id,
    )
  })()
  return updated
}

/* ---------------- imagens no capítulo (0.6.17) ---------------- */

function rowToChapterImage(row: Record<string, unknown>): ChapterImage {
  return {
    id: String(row.id),
    chapterId: String(row.chapter_id),
    mediaId: String(row.media_id),
    pageIndex: Number(row.page_index),
    xMm: Number(row.x_mm),
    yMm: Number(row.y_mm),
    widthMm: Number(row.width_mm),
    heightMm: Number(row.height_mm),
    caption: String(row.caption ?? ''),
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  }
}

function clampImage(image: ChapterImage): ChapterImage {
  const clamp = (v: number, min: number, max: number) =>
    Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : min
  return {
    ...image,
    pageIndex: Math.max(0, Math.floor(image.pageIndex) || 0),
    xMm: clamp(image.xMm, 0, 400),
    yMm: clamp(image.yMm, 0, 500),
    widthMm: clamp(image.widthMm, 12, 400),
    heightMm: clamp(image.heightMm, 9, 500),
  }
}

/** Todas as imagens dos capítulos de um livro, agrupadas por capítulo. */
export function listBookChapterImages(
  db: SqliteDatabase,
  bookId: string,
): Record<string, ChapterImage[]> {
  const rows = db
    .prepare(
      `SELECT ci.* FROM chapter_images ci
       JOIN chapters c ON c.id = ci.chapter_id
       WHERE c.book_id = ? ORDER BY ci.created_at`,
    )
    .all(bookId) as Record<string, unknown>[]
  const out: Record<string, ChapterImage[]> = {}
  for (const row of rows) {
    const image = rowToChapterImage(row)
    ;(out[image.chapterId] ??= []).push(image)
  }
  return out
}

export function addChapterImage(
  db: SqliteDatabase,
  chapterId: string,
  input: { mediaId: string; pageIndex?: number; xMm?: number; yMm?: number; widthMm?: number; heightMm?: number; caption?: string },
): ChapterImage {
  const chapter = getChapter(db, chapterId)
  if (!chapter) throw new Error('capitulo-not-found')
  const media = db.prepare(`SELECT id FROM media WHERE id = ?`).get(input.mediaId)
  if (!media) throw new Error('media-not-found')
  const now = Date.now()
  const image = clampImage({
    id: newId(),
    chapterId,
    mediaId: input.mediaId,
    pageIndex: input.pageIndex ?? 0,
    xMm: input.xMm ?? 20,
    yMm: input.yMm ?? 30,
    widthMm: input.widthMm ?? 60,
    heightMm: input.heightMm ?? 45,
    caption: input.caption ?? '',
    createdAt: now,
    updatedAt: now,
  })
  db.prepare(
    `INSERT INTO chapter_images (id, chapter_id, media_id, page_index, x_mm, y_mm, width_mm, height_mm, caption, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    image.id, image.chapterId, image.mediaId, image.pageIndex, image.xMm, image.yMm,
    image.widthMm, image.heightMm, image.caption, image.createdAt, image.updatedAt,
  )
  return image
}

export function updateChapterImage(
  db: SqliteDatabase,
  id: string,
  patch: Partial<Pick<ChapterImage, 'pageIndex' | 'xMm' | 'yMm' | 'widthMm' | 'heightMm' | 'caption'>>,
): ChapterImage {
  const row = db.prepare(`SELECT * FROM chapter_images WHERE id = ?`).get(id) as Record<string, unknown> | undefined
  if (!row) throw new Error('imagem-capitulo-not-found')
  const next = clampImage({ ...rowToChapterImage(row), ...patch, updatedAt: Date.now() })
  db.prepare(
    `UPDATE chapter_images SET page_index = ?, x_mm = ?, y_mm = ?, width_mm = ?, height_mm = ?, caption = ?, updated_at = ? WHERE id = ?`,
  ).run(next.pageIndex, next.xMm, next.yMm, next.widthMm, next.heightMm, next.caption, next.updatedAt, next.id)
  return next
}

export function removeChapterImage(db: SqliteDatabase, id: string): void {
  db.prepare(`DELETE FROM chapter_images WHERE id = ?`).run(id)
}
