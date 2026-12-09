import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Book, Chapter, ChapterRevision } from '@atlas/core'
import { countWords } from '@atlas/core/browser'
import { safeCall } from '../lib/safeApi'
import { useChapterAutosave } from '../lib/autosave'
import { ConfirmDialog } from './ConfirmDialog'

/**
 * Escrever livros (Fase 3, 0.4.0): livros por mundo, com capítulos de
 * texto simples, autosave seguro, contador de palavras e revisões
 * (snapshots com data, que podem ser restaurados).
 */

const SAVE_LABEL: Record<string, string> = {
  idle: '',
  dirty: 'Editando…',
  saving: 'Salvando…',
  saved: 'Salvo',
  error: 'Não salvo — tente de novo',
}

function ChapterEditor({ chapter, onTitleChange }: { chapter: Chapter; onTitleChange: (title: string) => void }) {
  const [text, setText] = useState(chapter.content)
  const [title, setTitle] = useState(chapter.title)
  const [revisions, setRevisions] = useState<ChapterRevision[]>([])
  const [showRevisions, setShowRevisions] = useState(false)
  const { stage, flush, status } = useChapterAutosave(chapter.id)

  // Trocar de capítulo recarrega o texto e as revisões.
  useEffect(() => {
    setText(chapter.content)
    setTitle(chapter.title)
    void (async () => {
      const list = await safeCall('Não foi possível carregar as revisões', () => window.atlas.books.revisions(chapter.id))
      setRevisions(list)
    })()
  }, [chapter.id, chapter.content, chapter.title])

  const words = useMemo(() => countWords(text), [text])

  const onTextChange = (next: string) => {
    setText(next)
    stage(next)
  }

  const reloadRevisions = async () => {
    const list = await safeCall('Não foi possível carregar as revisões', () => window.atlas.books.revisions(chapter.id))
    setRevisions(list)
  }

  const restore = async (revision: ChapterRevision) => {
    await flush()
    const updated = await safeCall('Não foi possível restaurar a revisão', () => window.atlas.books.restoreRevision(revision.id))
    setText(updated.content)
    await reloadRevisions()
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <input
          className="min-w-0 flex-1 rounded-lg bg-panel px-4 py-2 font-serif text-xl outline-none"
          value={title}
          onChange={(e) => {
            setTitle(e.target.value)
            if (e.target.value.trim()) void onTitleChange(e.target.value)
          }}
          aria-label="Título do capítulo"
        />
        <span className="shrink-0 text-sm text-muted" aria-live="polite">
          {SAVE_LABEL[status] ?? ''}
        </span>
      </div>
      <p className="text-sm text-muted">
        {words} {words === 1 ? 'palavra' : 'palavras'}
        {revisions.length > 0 && ` · ${revisions.length} ${revisions.length === 1 ? 'revisão' : 'revisões'}`}
      </p>
      <textarea
        className="min-h-64 flex-1 resize-y rounded-lg bg-panel px-4 py-3 font-serif text-base leading-relaxed outline-none"
        value={text}
        onChange={(e) => onTextChange(e.target.value)}
        onBlur={() => void flush()}
        placeholder="Escreva o capítulo aqui…"
        aria-label="Texto do capítulo"
      />
      <div>
        <button className="rounded border border-line px-3 py-1.5 text-sm" onClick={() => void (async () => { await reloadRevisions(); setShowRevisions((v) => !v) })()}>
          {showRevisions ? 'Esconder revisões' : `Ver revisões (${revisions.length})`}
        </button>
      </div>
      {showRevisions && (
        <div className="flex flex-col gap-2 rounded-xl border border-line bg-panel p-3">
          {revisions.length === 0 ? (
            <p className="text-sm text-muted">Nenhuma revisão ainda — elas aparecem quando você escreve e salva uma mudança maior.</p>
          ) : (
            revisions.map((rev) => (
              <div key={rev.id} className="flex items-center justify-between gap-2 rounded bg-raised px-3 py-2">
                <div className="min-w-0">
                  <p className="text-sm">
                    {new Date(rev.createdAt).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                  </p>
                  <p className="truncate text-xs text-muted">
                    {rev.wordCount} palavras · {rev.content.slice(0, 80)}
                    {rev.content.length > 80 ? '…' : ''}
                  </p>
                </div>
                <button
                  className="shrink-0 rounded border border-line px-3 py-1 text-sm"
                  onClick={() => void restore(rev)}
                >
                  Restaurar
                </button>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  )
}

export function WritingView({ worldId }: { worldId: string }) {
  const [books, setBooks] = useState<Book[]>([])
  const [chapters, setChapters] = useState<Chapter[]>([])
  const [selectedBookId, setSelectedBookId] = useState<string | null>(null)
  const [selectedChapterId, setSelectedChapterId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [bookToDelete, setBookToDelete] = useState<Book | null>(null)
  const [chapterToDelete, setChapterToDelete] = useState<Chapter | null>(null)
  const [newBookTitle, setNewBookTitle] = useState('')
  const [newChapterTitle, setNewChapterTitle] = useState('')

  const loadBooks = useCallback(async () => {
    setLoading(true)
    try {
      const list = await safeCall('Não foi possível carregar os livros', () => window.atlas.books.list(worldId))
      setBooks(list)
      if (list.length > 0) setSelectedBookId((prev) => prev ?? list[0].id)
    } finally {
      setLoading(false)
    }
  }, [worldId])

  useEffect(() => {
    void loadBooks()
  }, [loadBooks])

  const loadChapters = useCallback(async (bookId: string) => {
    const list = await safeCall('Não foi possível carregar os capítulos', () => window.atlas.books.chapters(bookId))
    setChapters(list)
    setSelectedChapterId((prev) => (list.some((c) => c.id === prev) ? prev : (list[0]?.id ?? null)))
  }, [])

  useEffect(() => {
    if (selectedBookId) void loadChapters(selectedBookId)
    else setChapters([])
  }, [selectedBookId, loadChapters])

  const selectedBook = books.find((b) => b.id === selectedBookId) ?? null
  const selectedChapter = chapters.find((c) => c.id === selectedChapterId) ?? null

  const createBook = async () => {
    if (!newBookTitle.trim()) return
    const created = await safeCall('Não foi possível criar o livro', () => window.atlas.books.create(worldId, { title: newBookTitle.trim() }))
    setBooks((prev) => [...prev, created])
    setSelectedBookId(created.id)
    setNewBookTitle('')
  }

  const deleteBook = async () => {
    if (!bookToDelete) return
    await safeCall('Não foi possível apagar o livro', () => window.atlas.books.remove(bookToDelete.id))
    setBooks((prev) => prev.filter((b) => b.id !== bookToDelete.id))
    if (selectedBookId === bookToDelete.id) setSelectedBookId(null)
    setBookToDelete(null)
  }

  const createChapter = async () => {
    if (!selectedBook || !newChapterTitle.trim()) return
    const created = await safeCall('Não foi possível criar o capítulo', () => window.atlas.books.addChapter(selectedBook.id, { title: newChapterTitle.trim() }))
    setChapters((prev) => [...prev, created])
    setSelectedChapterId(created.id)
    setNewChapterTitle('')
  }

  const deleteChapter = async () => {
    if (!chapterToDelete) return
    await safeCall('Não foi possível apagar o capítulo', () => window.atlas.books.removeChapter(chapterToDelete.id))
    setChapters((prev) => prev.filter((c) => c.id !== chapterToDelete.id))
    if (selectedChapterId === chapterToDelete.id) setSelectedChapterId(null)
    setChapterToDelete(null)
  }

  const changeChapterTitle = async (title: string) => {
    if (!selectedChapter) return
    const updated = await safeCall('Não foi possível renomear o capítulo', () => window.atlas.books.updateChapter(selectedChapter.id, { title }))
    setChapters((prev) => prev.map((c) => (c.id === updated.id ? updated : c)))
  }

  if (loading) {
    return <p className="text-muted">Carregando os livros…</p>
  }

  return (
    <div className="flex min-h-0 flex-1 gap-4">
      <aside className="flex w-72 shrink-0 flex-col gap-4 overflow-auto" aria-label="Livros e capítulos">
        <section>
          <h2 className="font-serif text-2xl">Livros</h2>
          <div className="mt-2 flex gap-2">
            <input
              className="min-w-0 flex-1 rounded bg-panel px-3 py-2 text-sm outline-none"
              value={newBookTitle}
              onChange={(e) => setNewBookTitle(e.target.value)}
              placeholder="Novo livro…"
              aria-label="Título do novo livro"
              onKeyDown={(e) => {
                if (e.key === 'Enter') void createBook()
              }}
            />
            <button className="rounded bg-accent px-3 py-2 text-sm font-medium text-accent-ink" onClick={() => void createBook()} disabled={!newBookTitle.trim()}>
              +
            </button>
          </div>
          <ul className="mt-2 flex flex-col gap-1">
            {books.map((book) => (
              <li key={book.id} className="flex items-center gap-1">
                <button
                  className={`min-w-0 flex-1 rounded-lg border px-3 py-2 text-left ${book.id === selectedBookId ? 'border-accent bg-raised font-medium' : 'border-line bg-panel hover:bg-raised'}`}
                  onClick={() => setSelectedBookId(book.id)}
                >
                  <span className="block truncate">{book.title}</span>
                </button>
                <button
                  className="shrink-0 rounded border border-line px-2 py-1 text-xs text-danger"
                  onClick={() => setBookToDelete(book)}
                  aria-label={`Apagar livro ${book.title}`}
                >
                  ×
                </button>
              </li>
            ))}
            {books.length === 0 && <li className="text-sm text-muted">Nenhum livro ainda.</li>}
          </ul>
        </section>
        {selectedBook && (
          <section>
            <h3 className="font-serif text-lg">Capítulos</h3>
            <div className="mt-2 flex gap-2">
              <input
                className="min-w-0 flex-1 rounded bg-panel px-3 py-2 text-sm outline-none"
                value={newChapterTitle}
                onChange={(e) => setNewChapterTitle(e.target.value)}
                placeholder="Novo capítulo…"
                aria-label="Título do novo capítulo"
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void createChapter()
                }}
              />
              <button className="rounded bg-accent px-3 py-2 text-sm font-medium text-accent-ink" onClick={() => void createChapter()} disabled={!newChapterTitle.trim()}>
                +
              </button>
            </div>
            <ul className="mt-2 flex flex-col gap-1">
              {chapters.map((chapter) => (
                <li key={chapter.id} className="flex items-center gap-1">
                  <button
                    className={`min-w-0 flex-1 rounded-lg border px-3 py-2 text-left ${chapter.id === selectedChapterId ? 'border-accent bg-raised font-medium' : 'border-line bg-panel hover:bg-raised'}`}
                    onClick={() => setSelectedChapterId(chapter.id)}
                  >
                    <span className="block truncate">{chapter.title}</span>
                  </button>
                  <button
                    className="shrink-0 rounded border border-line px-2 py-1 text-xs text-danger"
                    onClick={() => setChapterToDelete(chapter)}
                    aria-label={`Apagar capítulo ${chapter.title}`}
                  >
                    ×
                  </button>
                </li>
              ))}
              {chapters.length === 0 && <li className="text-sm text-muted">Nenhum capítulo ainda.</li>}
            </ul>
          </section>
        )}
      </aside>

      <section className="flex min-w-0 flex-1 flex-col" aria-label="Editor do capítulo">
        {selectedChapter ? (
          <ChapterEditor
            key={selectedChapter.id}
            chapter={selectedChapter}
            onTitleChange={(title) => void changeChapterTitle(title)}
          />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
            <h3 className="font-serif text-2xl">{selectedBook ? 'Escolha um capítulo' : 'Crie seu primeiro livro'}</h3>
            <p className="text-muted">
              {selectedBook ? 'Clique num capítulo à esquerda para escrever.' : 'Livros e capítulos guardam a escrita do mundo, com revisões.'}
            </p>
          </div>
        )}
      </section>

      {bookToDelete !== null && (
        <ConfirmDialog
          title="Apagar livro?"
          message={`O livro "${bookToDelete.title}" e todos os capítulos dele serão apagados.`}
          confirmLabel="Apagar"
          onCancel={() => setBookToDelete(null)}
          onConfirm={() => void deleteBook()}
        />
      )}
      {chapterToDelete !== null && (
        <ConfirmDialog
          title="Apagar capítulo?"
          message={`O capítulo "${chapterToDelete.title}" e as revisões dele serão apagados.`}
          confirmLabel="Apagar"
          onCancel={() => setChapterToDelete(null)}
          onConfirm={() => void deleteChapter()}
        />
      )}
    </div>
  )
}
