import { useCallback, useEffect, useRef, useState } from 'react'
import type { Book, Chapter } from '@atlas/core'
import {
  resolveShelfContinue,
  shelfBooks,
  spineColor,
  spineTextColor,
  spineWidth,
  type LastOpened,
  type ShelfBook,
} from '@atlas/core/browser'
import { thumbUrl } from '../lib/media'
import { safeCall } from '../lib/safeApi'
import { useLocale, useT } from '../store/locale'
import { useWorkspace } from '../store/workspace'

/**
 * Prateleira "Seus livros" na home do mundo (1.0.29, pedido do laderic
 * com print de referência — estilo do print, cara do Atlas): as
 * lombadas dos livros do mundo lado a lado (título na vertical, cor
 * da capa do livro ou da paleta, arte da capa quando houver, grossura
 * pela contagem de palavras), um "+" tracejado para criar livro novo
 * direto dali e, embaixo, a faixa "Continuar [livro] · [capítulo]"
 * com as palavras do livro, voltando ao capítulo onde parou (registro
 * da 1.0.27, validado contra as listas recebidas — no modo jogador
 * elas já vêm filtradas na origem, então capítulo secreto não aparece
 * nem pelo nome). Clicar numa lombada abre o livro na Escrita. Sem
 * livro nenhum, só o "+" e um convite curto. No modo jogador não há
 * "+" nem criar livro.
 */
export function BooksShelf({
  worldId,
  readOnly,
  lastOpened,
  onOpenBook,
  onContinueChapter,
}: {
  worldId: string
  readOnly: boolean
  lastOpened: LastOpened | undefined
  onOpenBook: (bookId: string) => void
  onContinueChapter: (chapterId: string) => void
}) {
  const t = useT()
  const locale = useLocale((s) => s.locale)
  const media = useWorkspace((s) => s.media)
  const ensureMediaItems = useWorkspace((s) => s.ensureMediaItems)
  const [shelf, setShelf] = useState<ShelfBook[] | null>(null)
  const [creating, setCreating] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const [saving, setSaving] = useState(false)
  const inputRef = useRef<HTMLInputElement | null>(null)

  const load = useCallback(async () => {
    try {
      const books = await safeCall(t('home.shelf.loadError'), () => window.atlas.books.list(worldId))
      const chaptersByBook: Record<string, Chapter[]> = {}
      await Promise.all(
        books.map(async (book: Book) => {
          chaptersByBook[book.id] = await safeCall(t('home.shelf.loadError'), () =>
            window.atlas.books.chapters(book.id),
          )
        }),
      )
      setShelf(shelfBooks(books, chaptersByBook))
    } catch {
      // safeCall já mostrou o aviso; a prateleira some em vez de quebrar a home.
      setShelf([])
    }
  }, [worldId])

  useEffect(() => {
    void load()
  }, [load])

  // Arte da capa na lombada: busca a mídia que não veio na lista do mundo.
  useEffect(() => {
    if (!shelf) return
    void ensureMediaItems(shelf.map((entry) => entry.book.coverMediaId))
  }, [shelf, media, ensureMediaItems])

  useEffect(() => {
    if (creating) inputRef.current?.focus()
  }, [creating])

  const createBook = async () => {
    const title = newTitle.trim()
    if (!title || saving) return
    setSaving(true)
    try {
      const created = await safeCall(t('home.shelf.createError'), () =>
        window.atlas.books.create(worldId, { title }),
      )
      setCreating(false)
      setNewTitle('')
      onOpenBook(created.id)
    } catch {
      // safeCall já mostrou o aviso; o formulário fica aberto para tentar de novo.
    } finally {
      setSaving(false)
    }
  }

  const mediaById = new Map(media.map((m) => [m.id, m]))
  const continueTarget = shelf ? resolveShelfContinue(shelf, lastOpened) : null
  const fmt = (n: number) => n.toLocaleString(locale === 'en' ? 'en-US' : 'pt-BR')
  const wordsLabel = (count: number) =>
    t(count === 1 ? 'home.shelf.words.one' : 'home.shelf.words.other', { count: fmt(count) })

  return (
    <section className="card-surface p-4" aria-label={t('home.shelf.aria')} data-books-shelf>
      <h3 className="font-serif text-xl">{t('home.shelf.title')}</h3>

      {shelf === null ? (
        <div className="mt-3 h-44" aria-hidden />
      ) : (
        <>
          <div className="mt-3 flex items-end gap-2 overflow-x-auto border-b-4 border-line pb-0">
            {shelf.map((entry) => {
              const cover = entry.book.coverMediaId ? mediaById.get(entry.book.coverMediaId) : undefined
              const isContinue = continueTarget?.book.id === entry.book.id
              return (
                <button
                  key={entry.book.id}
                  type="button"
                  data-book-spine={entry.book.id}
                  aria-label={t('home.shelf.open', { title: entry.book.title })}
                  title={`${entry.book.title} · ${t(
                    entry.chapters.length === 1 ? 'home.shelf.chapters.one' : 'home.shelf.chapters.other',
                    { count: fmt(entry.chapters.length) },
                  )} · ${wordsLabel(entry.wordCount)}`}
                  onClick={() => onOpenBook(entry.book.id)}
                  className={`relative flex h-44 shrink-0 items-center justify-center overflow-hidden rounded-t-md shadow-md transition-transform hover:-translate-y-1 focus-visible:-translate-y-1 ${
                    isContinue ? 'ring-2 ring-accent' : ''
                  }`}
                  style={{
                    width: spineWidth(entry.wordCount),
                    background: cover
                      ? undefined
                      : `linear-gradient(90deg, rgba(0,0,0,0.35), rgba(255,255,255,0.14) 18%, rgba(0,0,0,0) 45%, rgba(0,0,0,0.28)), ${spineColor(entry.book)}`,
                    color: spineTextColor(entry.book),
                  }}
                >
                  {cover && (
                    <img
                      src={thumbUrl(cover.filePath, 192)}
                      alt=""
                      className="absolute inset-0 h-full w-full object-cover"
                      aria-hidden
                    />
                  )}
                  {cover && <span className="absolute inset-0 bg-black/45" aria-hidden />}
                  <span
                    className="relative max-h-36 overflow-hidden font-serif text-sm font-medium leading-tight"
                    style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)' }}
                  >
                    {entry.book.title}
                  </span>
                </button>
              )
            })}

            {!readOnly && (
              <button
                type="button"
                data-shelf-new
                aria-label={t('home.shelf.new')}
                title={t('home.shelf.new')}
                onClick={() => setCreating((prev) => !prev)}
                aria-expanded={creating}
                className="flex h-44 w-12 shrink-0 items-center justify-center rounded-t-md border-2 border-dashed border-line text-2xl text-muted transition-colors hover:border-accent hover:text-accent"
              >
                +
              </button>
            )}

            {shelf.length === 0 && (
              <p className="max-w-xs self-center pb-3 text-sm text-muted">{t('home.shelf.empty')}</p>
            )}
          </div>

          {!readOnly && creating && (
            <form
              className="mt-3 flex flex-wrap items-center gap-2"
              onSubmit={(ev) => {
                ev.preventDefault()
                void createBook()
              }}
            >
              <input
                ref={inputRef}
                className="input min-w-0 flex-1"
                value={newTitle}
                onChange={(ev) => setNewTitle(ev.target.value)}
                onKeyDown={(ev) => {
                  if (ev.key === 'Enter') {
                    ev.preventDefault()
                    void createBook()
                  }
                }}
                placeholder={t('home.shelf.newPlaceholder')}
                aria-label={t('home.shelf.newAria')}
                data-shelf-new-title
              />
              <button type="submit" className="btn btn-primary btn-sm" disabled={!newTitle.trim() || saving}>
                {t('home.shelf.create')}
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  setCreating(false)
                  setNewTitle('')
                }}
              >
                {t('common.cancel')}
              </button>
            </form>
          )}

          {continueTarget && (
            <button
              type="button"
              data-shelf-continue
              onClick={() => onContinueChapter(continueTarget.chapter.id)}
              className="mt-3 flex w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-line bg-raised px-4 py-3 text-left transition-colors hover:border-accent"
            >
              <span aria-hidden>✎</span>
              <span className="min-w-0 flex-1 truncate">
                <span className="font-medium">
                  {t('home.shelf.continue', {
                    book: continueTarget.book.title,
                    chapter: continueTarget.chapter.title,
                  })}
                </span>
              </span>
              <span className="text-sm text-muted">{wordsLabel(continueTarget.wordCount)}</span>
            </button>
          )}
        </>
      )}
    </section>
  )
}
