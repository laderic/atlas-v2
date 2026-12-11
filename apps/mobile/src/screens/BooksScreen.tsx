import { useMemo, useState } from 'react'
import {
  countWords,
  createBook,
  createChapter,
  getBook,
  listBooks,
  listChapters,
  removeBook,
  removeChapter,
  updateBook,
  updateChapter,
  type Book,
  type Chapter,
} from '@atlas/core'
import { errorMessage, useApp } from '../lib/appContext'
import { getWorldById } from '../lib/queries'
import { Sheet } from '../components/ui'

/**
 * Escrita no celular (0.7.1): livros do mundo e capítulos de cada livro,
 * pelos serviços de books do núcleo (mesmo autosave e revisões do PC).
 * Exportar PDF/EPUB continua no PC.
 */
export function BooksScreen({ worldId }: { worldId: string }) {
  const { db, t, locale, navigate, rev, changed, showToast } = useApp()
  const [newOpen, setNewOpen] = useState(false)
  const [newTitle, setNewTitle] = useState('')

  const world = useMemo(() => getWorldById(db, worldId), [db, worldId, rev])
  const books = useMemo(
    () =>
      listBooks(db, worldId).map((book) => {
        const chapters = listChapters(db, book.id)
        return {
          book,
          chapterCount: chapters.length,
          words: chapters.reduce((sum, c) => sum + countWords(c.content), 0),
        }
      }),
    [db, worldId, rev],
  )

  const doCreate = () => {
    const title = newTitle.trim()
    if (!title) return
    try {
      const book = createBook(db, worldId, { title })
      setNewOpen(false)
      setNewTitle('')
      changed()
      navigate({ name: 'book', worldId, bookId: book.id })
    } catch (err) {
      showToast(errorMessage(locale, err))
    }
  }

  return (
    <div className="screen">
      <header className="app-header">
        <div>
          <h1 className="app-title">{t('mobile.writing.title')}</h1>
          {world ? <p className="app-subtitle">{world.name}</p> : null}
        </div>
        <button
          type="button"
          className="icon-btn"
          aria-label={t('common.back')}
          onClick={() => navigate({ name: 'world', worldId })}
        >
          ←
        </button>
      </header>

      {books.length === 0 ? (
        <p className="empty-note">{t('mobile.writing.empty')}</p>
      ) : (
        <div className="card-list">
          {books.map(({ book, chapterCount, words }) => (
            <button
              key={book.id}
              type="button"
              className="card-row"
              onClick={() => navigate({ name: 'book', worldId, bookId: book.id })}
            >
              <span className="thumb" aria-hidden="true">📖</span>
              <span className="card-row-main">
                <span className="card-row-title">{book.title}</span>
                <span className="card-row-sub">
                  {t(
                    chapterCount === 1
                      ? 'mobile.writing.chaptersCount.one'
                      : 'mobile.writing.chaptersCount.other',
                    { count: chapterCount },
                  )}
                  {' · '}
                  {t('mobile.writing.wordsCount', { count: words })}
                </span>
              </span>
              <span className="card-row-chevron" aria-hidden="true">›</span>
            </button>
          ))}
        </div>
      )}

      <button type="button" className="fab" aria-label={t('mobile.writing.newBook')} onClick={() => setNewOpen(true)}>
        +
      </button>

      {newOpen ? (
        <Sheet title={t('mobile.writing.newBook')} onClose={() => setNewOpen(false)}>
          <label className="field">
            <span className="field-label">{t('mobile.writing.bookTitle')}</span>
            <input
              className="text-input"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              autoFocus
              enterKeyHint="done"
              onKeyDown={(e) => {
                if (e.key === 'Enter') doCreate()
              }}
            />
          </label>
          <div className="btn-stack">
            <button type="button" className="btn" disabled={!newTitle.trim()} onClick={doCreate}>
              {t('common.create')}
            </button>
          </div>
        </Sheet>
      ) : null}
    </div>
  )
}

export function BookScreen({ worldId, bookId }: { worldId: string; bookId: string }) {
  const { db, t, locale, navigate, rev, changed, showToast } = useApp()
  const [newOpen, setNewOpen] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const [menuBook, setMenuBook] = useState<Book | null>(null)
  const [renameBook, setRenameBook] = useState<string | null>(null)
  const [confirmDeleteBook, setConfirmDeleteBook] = useState(false)
  const [menuChapter, setMenuChapter] = useState<Chapter | null>(null)
  const [renameChapter, setRenameChapter] = useState<{ id: string; title: string } | null>(null)
  const [confirmDeleteChapter, setConfirmDeleteChapter] = useState<Chapter | null>(null)

  const book = useMemo(() => getBook(db, bookId), [db, bookId, rev])
  const chapters = useMemo(() => (book ? listChapters(db, book.id) : []), [db, book, rev])

  if (!book) {
    return (
      <div className="screen">
        <p className="empty-note">{t('mobile.writing.empty')}</p>
        <button
          type="button"
          className="btn btn--soft"
          onClick={() => navigate({ name: 'books', worldId })}
        >
          {t('common.back')}
        </button>
      </div>
    )
  }

  const doCreateChapter = () => {
    const title = newTitle.trim()
    if (!title) return
    try {
      const chapter = createChapter(db, book.id, { title })
      setNewOpen(false)
      setNewTitle('')
      changed()
      navigate({ name: 'chapter', worldId, bookId: book.id, chapterId: chapter.id })
    } catch (err) {
      showToast(errorMessage(locale, err))
    }
  }

  return (
    <div className="screen">
      <header className="app-header">
        <div>
          <h1 className="app-title">{book.title}</h1>
          <p className="app-subtitle">
            {t(
              chapters.length === 1
                ? 'mobile.writing.chaptersCount.one'
                : 'mobile.writing.chaptersCount.other',
              { count: chapters.length },
            )}
            {' · '}
            {t('mobile.writing.wordsCount', {
              count: chapters.reduce((sum, c) => sum + countWords(c.content), 0),
            })}
          </p>
        </div>
        <div className="header-actions">
          <button
            type="button"
            className="icon-btn"
            aria-label={t('mobile.nav.more')}
            onClick={() => setMenuBook(book)}
          >
            ⋯
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label={t('common.back')}
            onClick={() => navigate({ name: 'books', worldId })}
          >
            ←
          </button>
        </div>
      </header>

      {chapters.length === 0 ? (
        <p className="empty-note">{t('mobile.writing.noChapters')}</p>
      ) : (
        <div className="card-list">
          {chapters.map((chapter, i) => (
            <div key={chapter.id} className="card-row card-row--with-menu">
              <button
                type="button"
                className="card-row-main card-row-open"
                onClick={() =>
                  navigate({ name: 'chapter', worldId, bookId: book.id, chapterId: chapter.id })
                }
              >
                <span className="card-row-title">
                  {i + 1}. {chapter.title}
                </span>
                <span className="card-row-sub">
                  {t('mobile.writing.wordsCount', { count: countWords(chapter.content) })}
                </span>
              </button>
              <button
                type="button"
                className="icon-btn icon-btn--ghost"
                aria-label={t('mobile.nav.more')}
                onClick={() => setMenuChapter(chapter)}
              >
                ⋯
              </button>
            </div>
          ))}
        </div>
      )}

      <button
        type="button"
        className="fab"
        aria-label={t('mobile.writing.newChapter')}
        onClick={() => setNewOpen(true)}
      >
        +
      </button>

      {newOpen ? (
        <Sheet title={t('mobile.writing.newChapter')} onClose={() => setNewOpen(false)}>
          <label className="field">
            <span className="field-label">{t('mobile.writing.chapterTitle')}</span>
            <input
              className="text-input"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              autoFocus
              enterKeyHint="done"
              onKeyDown={(e) => {
                if (e.key === 'Enter') doCreateChapter()
              }}
            />
          </label>
          <div className="btn-stack">
            <button type="button" className="btn" disabled={!newTitle.trim()} onClick={doCreateChapter}>
              {t('common.create')}
            </button>
          </div>
        </Sheet>
      ) : null}

      {menuBook ? (
        <Sheet title={menuBook.title} onClose={() => setMenuBook(null)}>
          <div className="btn-stack" style={{ marginTop: 0 }}>
            <button
              type="button"
              className="btn btn--soft"
              onClick={() => {
                setRenameBook(menuBook.title)
                setMenuBook(null)
              }}
            >
              ✎ {t('mobile.writing.rename')}
            </button>
            <button
              type="button"
              className="btn btn--danger-soft"
              onClick={() => {
                setMenuBook(null)
                setConfirmDeleteBook(true)
              }}
            >
              {t('common.delete')}
            </button>
          </div>
        </Sheet>
      ) : null}

      {renameBook !== null ? (
        <Sheet title={t('mobile.writing.rename')} onClose={() => setRenameBook(null)}>
          <label className="field">
            <span className="field-label">{t('mobile.writing.bookTitle')}</span>
            <input
              className="text-input"
              value={renameBook}
              onChange={(e) => setRenameBook(e.target.value)}
              autoFocus
              enterKeyHint="done"
            />
          </label>
          <div className="btn-stack">
            <button
              type="button"
              className="btn"
              disabled={!renameBook.trim()}
              onClick={() => {
                try {
                  updateBook(db, book.id, { title: renameBook })
                  setRenameBook(null)
                  changed()
                } catch (err) {
                  showToast(errorMessage(locale, err))
                }
              }}
            >
              {t('common.save')}
            </button>
          </div>
        </Sheet>
      ) : null}

      {confirmDeleteBook ? (
        <Sheet
          title={t('mobile.writing.deleteBookTitle', { name: book.title })}
          onClose={() => setConfirmDeleteBook(false)}
        >
          <p className="sheet-text">{t('mobile.writing.deleteBookMessage')}</p>
          <div className="btn-stack">
            <button
              type="button"
              className="btn btn--danger"
              onClick={() => {
                removeBook(db, book.id)
                setConfirmDeleteBook(false)
                changed()
                navigate({ name: 'books', worldId })
              }}
            >
              {t('common.delete')}
            </button>
            <button type="button" className="btn btn--soft" onClick={() => setConfirmDeleteBook(false)}>
              {t('common.cancel')}
            </button>
          </div>
        </Sheet>
      ) : null}

      {menuChapter ? (
        <Sheet title={menuChapter.title} onClose={() => setMenuChapter(null)}>
          <div className="btn-stack" style={{ marginTop: 0 }}>
            <button
              type="button"
              className="btn btn--soft"
              onClick={() => {
                setRenameChapter({ id: menuChapter.id, title: menuChapter.title })
                setMenuChapter(null)
              }}
            >
              ✎ {t('mobile.writing.rename')}
            </button>
            <button
              type="button"
              className="btn btn--danger-soft"
              onClick={() => {
                setConfirmDeleteChapter(menuChapter)
                setMenuChapter(null)
              }}
            >
              {t('common.delete')}
            </button>
          </div>
        </Sheet>
      ) : null}

      {renameChapter !== null ? (
        <Sheet title={t('mobile.writing.rename')} onClose={() => setRenameChapter(null)}>
          <label className="field">
            <span className="field-label">{t('mobile.writing.chapterTitle')}</span>
            <input
              className="text-input"
              value={renameChapter.title}
              onChange={(e) => setRenameChapter({ ...renameChapter, title: e.target.value })}
              autoFocus
              enterKeyHint="done"
            />
          </label>
          <div className="btn-stack">
            <button
              type="button"
              className="btn"
              disabled={!renameChapter.title.trim()}
              onClick={() => {
                try {
                  updateChapter(db, renameChapter.id, { title: renameChapter.title })
                  setRenameChapter(null)
                  changed()
                } catch (err) {
                  showToast(errorMessage(locale, err))
                }
              }}
            >
              {t('common.save')}
            </button>
          </div>
        </Sheet>
      ) : null}

      {confirmDeleteChapter ? (
        <Sheet
          title={t('mobile.writing.deleteChapterTitle', { name: confirmDeleteChapter.title })}
          onClose={() => setConfirmDeleteChapter(null)}
        >
          <p className="sheet-text">{t('mobile.writing.deleteChapterMessage')}</p>
          <div className="btn-stack">
            <button
              type="button"
              className="btn btn--danger"
              onClick={() => {
                removeChapter(db, confirmDeleteChapter.id)
                setConfirmDeleteChapter(null)
                changed()
              }}
            >
              {t('common.delete')}
            </button>
            <button
              type="button"
              className="btn btn--soft"
              onClick={() => setConfirmDeleteChapter(null)}
            >
              {t('common.cancel')}
            </button>
          </div>
        </Sheet>
      ) : null}
    </div>
  )
}
