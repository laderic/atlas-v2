import type Database from 'better-sqlite3'
import type { Book, Chapter, ChapterRevision } from '../types'
import { countWords } from './calendar'
import { newId } from './store'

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
export const REVISION_KEEP = 50

function rowToBook(row: Record<string, unknown>): Book {
  return {
    id: String(row.id),
    worldId: String(row.world_id),
    title: String(row.title),
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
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

function assertWorld(db: Database.Database, worldId: string): void {
  const world = db.prepare(`SELECT id FROM worlds WHERE id = ?`).get(worldId) as { id: string } | undefined
  if (!world) throw new Error('world-not-found')
}

/* ---------------- livros ---------------- */

export function listBooks(db: Database.Database, worldId: string): Book[] {
  const rows = db.prepare(`SELECT * FROM books WHERE world_id = ? ORDER BY created_at`).all(worldId) as Record<string, unknown>[]
  return rows.map(rowToBook)
}

export function getBook(db: Database.Database, id: string): Book | null {
  const row = db.prepare(`SELECT * FROM books WHERE id = ?`).get(id) as Record<string, unknown> | undefined
  return row ? rowToBook(row) : null
}

export function createBook(db: Database.Database, worldId: string, input: { title: string }): Book {
  assertWorld(db, worldId)
  if (typeof input.title !== 'string' || input.title.trim() === '') {
    throw new Error('livro-sem-titulo: o livro precisa de um título')
  }
  const now = Date.now()
  const book: Book = { id: newId(), worldId, title: input.title.trim(), createdAt: now, updatedAt: now }
  db.prepare(`INSERT INTO books (id, world_id, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?)`).run(
    book.id, book.worldId, book.title, book.createdAt, book.updatedAt,
  )
  return book
}

export function updateBook(db: Database.Database, id: string, patch: Partial<{ title: string }>): Book {
  const existing = getBook(db, id)
  if (!existing) throw new Error('livro-not-found')
  const next: Book = { ...existing, title: patch.title !== undefined ? patch.title.trim() : existing.title, updatedAt: Date.now() }
  if (next.title === '') throw new Error('livro-sem-titulo: o livro precisa de um título')
  db.prepare(`UPDATE books SET title = ?, updated_at = ? WHERE id = ?`).run(next.title, next.updatedAt, next.id)
  return next
}

export function removeBook(db: Database.Database, id: string): void {
  db.prepare(`DELETE FROM books WHERE id = ?`).run(id)
}

/* ---------------- capítulos ---------------- */

export function listChapters(db: Database.Database, bookId: string): Chapter[] {
  const rows = db.prepare(`SELECT * FROM chapters WHERE book_id = ? ORDER BY position, created_at`).all(bookId) as Record<string, unknown>[]
  return rows.map(rowToChapter)
}

export function getChapter(db: Database.Database, id: string): Chapter | null {
  const row = db.prepare(`SELECT * FROM chapters WHERE id = ?`).get(id) as Record<string, unknown> | undefined
  return row ? rowToChapter(row) : null
}

export function createChapter(db: Database.Database, bookId: string, input: { title: string }): Chapter {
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
export function latestRevision(db: Database.Database, chapterId: string): ChapterRevision | null {
  const row = db.prepare(`SELECT * FROM chapter_revisions WHERE chapter_id = ? ORDER BY created_at DESC LIMIT 1`).get(chapterId) as Record<string, unknown> | undefined
  return row ? rowToRevision(row) : null
}

/**
 * Guarda uma revisão nova do texto, sem perguntar se a mudança é
 * relevante — usado pela restauração, que nunca pode perder o texto atual.
 */
export function createRevision(db: Database.Database, chapterId: string, content: string, now = Date.now()): ChapterRevision {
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
export function maybeCreateRevision(db: Database.Database, chapterId: string, content: string, now = Date.now()): ChapterRevision | null {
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
  db: Database.Database,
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

export function removeChapter(db: Database.Database, id: string): void {
  db.prepare(`DELETE FROM chapters WHERE id = ?`).run(id)
}

/* ---------------- revisões ---------------- */

/** Revisões de um capítulo, da mais recente para a mais antiga. */
export function listRevisions(db: Database.Database, chapterId: string): ChapterRevision[] {
  const rows = db.prepare(`SELECT * FROM chapter_revisions WHERE chapter_id = ? ORDER BY created_at DESC`).all(chapterId) as Record<string, unknown>[]
  return rows.map(rowToRevision)
}

export function getRevision(db: Database.Database, id: string): ChapterRevision | null {
  const row = db.prepare(`SELECT * FROM chapter_revisions WHERE id = ?`).get(id) as Record<string, unknown> | undefined
  return row ? rowToRevision(row) : null
}

/** Apaga UMA revisão (0.4.1): o texto do capítulo não muda, só o snapshot some. */
export function removeRevision(db: Database.Database, id: string): void {
  const existing = getRevision(db, id)
  if (!existing) throw new Error('revisao-not-found')
  db.prepare(`DELETE FROM chapter_revisions WHERE id = ?`).run(id)
}

/**
 * Restaura o texto de uma revisão num capítulo. O texto atual é guardado
 * como revisão antes (se for diferente da última), para a restauração
 * nunca apagar o que estava escrito.
 */
export function restoreRevision(db: Database.Database, revisionId: string): Chapter {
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
