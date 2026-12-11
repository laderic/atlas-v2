import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Book, Card, Chapter, ChapterRevision, TimelineEvent, WorldCalendar } from '@atlas/core'
import { countWords, findTrigger, formatFantasyDate, normalizeTag, replaceRange, type TextTrigger } from '@atlas/core/browser'
import { safeCall } from '../lib/safeApi'
import { useChapterAutosave } from '../lib/autosave'
import { useUi } from '../store/ui'
import { useWorkspace } from '../store/workspace'
import { ConfirmDialog } from './ConfirmDialog'

/**
 * Escrever livros (Fase 3, 0.4.0; 0.4.1: painel do mundo, @/# no
 * capítulo e revisões apagáveis): livros por mundo, com capítulos de
 * texto simples, autosave seguro, contador de palavras e revisões
 * (snapshots com data, que podem ser restaurados — e apagados).
 */

const SAVE_LABEL: Record<string, string> = {
  idle: '',
  dirty: 'Editando…',
  saving: 'Salvando…',
  saved: 'Salvo',
  error: 'Não salvo — tente de novo',
}

/** Menções `@Título` e tags `#tag` do texto, clicáveis, na leitura do capítulo. */
function ChapterReading({ text, onOpenCard, onOpenTag }: { text: string; onOpenCard: (id: string) => void; onOpenTag: (tag: string) => void }) {
  const cards = useWorkspace((s) => s.cards)
  const parts = useMemo(() => {
    const titles = cards.map((c) => c.title).filter((t) => t !== '').sort((a, b) => b.length - a.length)
    const escaped = titles.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    const pattern = escaped.length > 0 ? new RegExp(`@(${escaped.join('|')})|#([\\p{L}\\p{N}_-]+)`, 'gu') : /#([\p{L}\p{N}_-]+)/gu
    const out: { key: number; node: React.ReactNode }[] = []
    let last = 0
    let key = 0
    for (const m of text.matchAll(pattern)) {
      const idx = m.index ?? 0
      if (idx > last) out.push({ key: key++, node: text.slice(last, idx) })
      if (m[1] !== undefined) {
        const card = cards.find((c) => c.title === m[1])
        out.push({
          key: key++,
          node: card ? (
            <button className="font-medium text-blue-400 underline hover:text-blue-300" title={`Abrir o card ${card.title}`} onClick={() => onOpenCard(card.id)}>
              @{m[1]}
            </button>
          ) : (
            `@${m[1]}`
          ),
        })
      } else {
        const tag = normalizeTag(m[2] ?? '')
        out.push({
          key: key++,
          node: (
            <button className="font-medium text-orange-400 underline hover:text-orange-300" title={`Ver os cards com a tag #${tag}`} onClick={() => onOpenTag(tag)}>
              #{tag}
            </button>
          ),
        })
      }
      last = idx + m[0].length
    }
    if (last < text.length) out.push({ key: key++, node: text.slice(last) })
    return out
  }, [text, cards, onOpenCard, onOpenTag])

  if (text === '') return <span className="text-muted">Nada escrito ainda.</span>
  return (
    <>
      {parts.map((p) => (
        <span key={p.key}>{p.node}</span>
      ))}
    </>
  )
}

function ChapterEditor({
  chapter,
  worldId,
  onTitleChange,
  insertRef,
  onOpenCard,
  onOpenTag,
}: {
  chapter: Chapter
  worldId: string
  onTitleChange: (title: string) => void
  /** A WritingView registra aqui a função de inserir texto no cursor — o painel do mundo usa ela. */
  insertRef: React.MutableRefObject<((text: string) => void) | null>
  onOpenCard: (id: string) => void
  onOpenTag: (tag: string) => void
}) {
  const cards = useWorkspace((s) => s.cards)
  const worldTags = useWorkspace((s) => s.tags)
  const [text, setText] = useState(chapter.content)
  const [title, setTitle] = useState(chapter.title)
  const [revisions, setRevisions] = useState<ChapterRevision[]>([])
  const [showRevisions, setShowRevisions] = useState(false)
  const [revisionToDelete, setRevisionToDelete] = useState<ChapterRevision | null>(null)
  const { stage, flush, status } = useChapterAutosave(chapter.id)
  const textRef = useRef<HTMLTextAreaElement | null>(null)
  // Sugestão ao digitar @ ou # dentro do texto (0.4.1, mesmo padrão do CardEditor).
  const [trigger, setTrigger] = useState<TextTrigger | null>(null)
  const [triggerIndex, setTriggerIndex] = useState(0)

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

  const restoreCursor = useCallback((pos: number) => {
    requestAnimationFrame(() => {
      const el = textRef.current
      if (el) {
        el.focus()
        el.setSelectionRange(pos, pos)
      }
    })
  }, [])

  /** Insere um texto na posição do cursor (o painel do mundo usa isto). */
  const insertAtCursor = useCallback(
    (insert: string) => {
      const el = textRef.current
      const start = el?.selectionStart ?? text.length
      const end = el?.selectionEnd ?? text.length
      const before = text.slice(0, start)
      const after = text.slice(end)
      const next = `${before}${insert}${after}`
      onTextChange(next)
      restoreCursor(start + insert.length)
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [text, restoreCursor],
  )

  useEffect(() => {
    insertRef.current = insertAtCursor
    return () => {
      insertRef.current = null
    }
  }, [insertAtCursor, insertRef])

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

  const deleteRevision = async () => {
    if (!revisionToDelete) return
    await flush()
    await safeCall('Não foi possível apagar a revisão', () => window.atlas.books.removeRevision(revisionToDelete.id))
    setRevisions((prev) => prev.filter((r) => r.id !== revisionToDelete.id))
    setRevisionToDelete(null)
  }

  /* ---- sugestão ao digitar @ (card) ou # (tag) dentro do texto ---- */

  const triggerCards = trigger?.kind === 'mention' ? cards.filter((c) => c.title.toLowerCase().includes(trigger.query.toLowerCase())).slice(0, 8) : []
  const knownTags = [...new Set(worldTags.map((t) => t.tag))]
  const triggerTags = trigger?.kind === 'tag' ? knownTags.filter((t) => t.toLowerCase().includes(trigger.query.toLowerCase())).slice(0, 8) : []
  const triggerTagCreate = trigger?.kind === 'tag' && normalizeTag(trigger.query) !== '' && !knownTags.includes(normalizeTag(trigger.query))
  const triggerCount = trigger?.kind === 'mention' ? triggerCards.length : triggerTags.length + (triggerTagCreate ? 1 : 0)

  const insertTriggerMention = (target: Card) => {
    if (!trigger) return
    const after = text[trigger.end]
    const replacement = after === ' ' || after === '\n' ? `@${target.title}` : `@${target.title} `
    const next = replaceRange(text, trigger.start, trigger.end, replacement)
    onTextChange(next)
    setTrigger(null)
    restoreCursor(trigger.start + target.title.length + 2)
  }

  const insertTriggerTag = (tag: string) => {
    if (!trigger) return
    const clean = normalizeTag(tag)
    if (!clean) return
    const after = text[trigger.end]
    const addedSpace = after !== ' ' && after !== '\n'
    const replacement = addedSpace ? `#${clean} ` : `#${clean}`
    const next = replaceRange(text, trigger.start, trigger.end, replacement)
    onTextChange(next)
    setTrigger(null)
    restoreCursor(trigger.start + clean.length + 1 + (addedSpace ? 1 : 0))
  }

  const onTextKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (!trigger) return
    if (e.key === 'Escape') {
      e.preventDefault()
      setTrigger(null)
      return
    }
    if (triggerCount === 0) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setTriggerIndex((i) => (i + 1) % triggerCount)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setTriggerIndex((i) => (i - 1 + triggerCount) % triggerCount)
    } else if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault()
      if (trigger.kind === 'mention') {
        const target = triggerCards[triggerIndex]
        if (target) insertTriggerMention(target)
      } else {
        if (triggerIndex < triggerTags.length) insertTriggerTag(triggerTags[triggerIndex])
        else if (triggerTagCreate) insertTriggerTag(trigger.query)
      }
    }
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
      <label className="relative flex min-h-0 flex-1 flex-col">
        <textarea
          ref={textRef}
          spellCheck
          lang="pt-BR"
          className="min-h-64 flex-1 resize-y rounded-lg bg-panel px-4 py-3 font-serif text-base leading-relaxed outline-none"
          value={text}
          onChange={(e) => {
            onTextChange(e.target.value)
            const cursor = e.target.selectionStart ?? e.target.value.length
            const found = findTrigger(e.target.value, cursor)
            setTrigger(found)
            setTriggerIndex(0)
          }}
          onKeyDown={onTextKeyDown}
          onBlur={() => {
            void flush()
            // Deixa o clique na sugestão acontecer antes de fechar.
            window.setTimeout(() => setTrigger(null), 150)
          }}
          placeholder="Escreva o capítulo aqui… (digite @ para mencionar um card, # para uma tag)"
          aria-label="Texto do capítulo"
        />
        {trigger && triggerCount > 0 && (
          <div className="absolute left-0 top-full z-20 mt-1 max-h-48 w-full overflow-auto rounded-lg border border-line bg-raised shadow-lg">
            {trigger.kind === 'mention' ? (
              <ul>
                {triggerCards.map((c, i) => (
                  <li key={c.id}>
                    <button
                      className={`w-full px-3 py-2 text-left text-sm ${i === triggerIndex ? 'bg-accent text-accent-ink' : 'hover:bg-panel'}`}
                      onMouseDown={(e) => {
                        e.preventDefault()
                        insertTriggerMention(c)
                      }}
                    >
                      @{c.title}
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <ul>
                {triggerTags.map((t, i) => (
                  <li key={t}>
                    <button
                      className={`w-full px-3 py-2 text-left text-sm ${i === triggerIndex ? 'bg-accent text-accent-ink' : 'hover:bg-panel'}`}
                      onMouseDown={(e) => {
                        e.preventDefault()
                        insertTriggerTag(t)
                      }}
                    >
                      #{t}
                    </button>
                  </li>
                ))}
                {triggerTagCreate && (
                  <li>
                    <button
                      className={`w-full px-3 py-2 text-left text-sm ${triggerTags.length === triggerIndex ? 'bg-accent text-accent-ink' : 'hover:bg-panel'}`}
                      onMouseDown={(e) => {
                        e.preventDefault()
                        insertTriggerTag(trigger.query)
                      }}
                    >
                      Criar tag #{normalizeTag(trigger.query)}
                    </button>
                  </li>
                )}
              </ul>
            )}
          </div>
        )}
      </label>
      {/* Leitura: o texto com @ em azul e # em laranja, clicáveis. */}
      <div>
        <span className="text-sm text-muted">Leitura</span>
        <div className="mt-1 whitespace-pre-wrap rounded-lg bg-panel px-4 py-3 font-serif text-base leading-relaxed">
          <ChapterReading text={text} onOpenCard={onOpenCard} onOpenTag={onOpenTag} />
        </div>
        <p className="mt-1 text-xs text-muted">Clique numa menção azul para abrir o card, ou numa tag laranja para ir para a tela de Tags.</p>
      </div>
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
                <span className="flex shrink-0 gap-2">
                  <button className="rounded border border-line px-3 py-1 text-sm" onClick={() => void restore(rev)}>
                    Restaurar
                  </button>
                  <button
                    className="rounded border border-line px-3 py-1 text-sm text-danger"
                    onClick={() => setRevisionToDelete(rev)}
                    aria-label={`Apagar revisão de ${new Date(rev.createdAt).toLocaleString('pt-BR')}`}
                  >
                    Excluir
                  </button>
                </span>
              </div>
            ))
          )}
        </div>
      )}
      {revisionToDelete !== null && (
        <ConfirmDialog
          title="Apagar revisão?"
          message={`A revisão de ${new Date(revisionToDelete.createdAt).toLocaleString('pt-BR')} será apagada. O texto atual do capítulo não muda.`}
          confirmLabel="Apagar"
          onCancel={() => setRevisionToDelete(null)}
          onConfirm={() => void deleteRevision()}
        />
      )}
    </div>
  )
}

/**
 * Painel do mundo (0.4.1), à direita do editor: abas Cards / Eventos, com
 * busca. Clicar num card insere a @menção dele no texto do capítulo, na
 * posição do cursor; clicar num evento insere a referência a ele.
 */
function WorldPanel({ worldId, onInsert }: { worldId: string; onInsert: (text: string) => void }) {
  const cards = useWorkspace((s) => s.cards)
  const [tab, setTab] = useState<'cards' | 'eventos'>('cards')
  const [query, setQuery] = useState('')
  const [events, setEvents] = useState<TimelineEvent[]>([])
  const [calendar, setCalendar] = useState<WorldCalendar | null>(null)

  useEffect(() => {
    void (async () => {
      const [cal, evts] = await Promise.all([
        safeCall('Não foi possível carregar o calendário', () => window.atlas.calendar.get(worldId)),
        safeCall('Não foi possível carregar os eventos', () => window.atlas.timeline.list(worldId)),
      ])
      setCalendar(cal)
      setEvents(evts)
    })()
  }, [worldId])

  const q = query.trim().toLowerCase()
  const filteredCards = cards.filter((c) => q === '' || c.title.toLowerCase().includes(q))
  const filteredEvents = events.filter((e) => q === '' || e.title.toLowerCase().includes(q) || e.description.toLowerCase().includes(q))

  return (
    <aside className="flex w-64 shrink-0 flex-col gap-3 overflow-auto rounded-xl border border-line bg-panel p-4" aria-label="Coisas do mundo">
      <h3 className="font-serif text-lg">Do mundo</h3>
      <div className="flex gap-1 rounded-lg bg-raised p-1" role="tablist" aria-label="Acesso ao mundo">
        <button
          role="tab"
          aria-selected={tab === 'cards'}
          className={`flex-1 rounded-md px-2 py-1.5 text-sm ${tab === 'cards' ? 'bg-accent font-medium text-accent-ink' : 'text-muted hover:text-ink'}`}
          onClick={() => setTab('cards')}
        >
          Cards
        </button>
        <button
          role="tab"
          aria-selected={tab === 'eventos'}
          className={`flex-1 rounded-md px-2 py-1.5 text-sm ${tab === 'eventos' ? 'bg-accent font-medium text-accent-ink' : 'text-muted hover:text-ink'}`}
          onClick={() => setTab('eventos')}
        >
          Eventos
        </button>
      </div>
      <input
        className="rounded bg-raised px-3 py-2 text-sm outline-none"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={tab === 'cards' ? 'Buscar card…' : 'Buscar evento…'}
        aria-label={tab === 'cards' ? 'Buscar card' : 'Buscar evento'}
      />
      <p className="text-xs text-muted">Clique para inserir no texto do capítulo.</p>
      {tab === 'cards' ? (
        <ul className="flex flex-col gap-1">
          {filteredCards.map((card) => (
            <li key={card.id}>
              <button
                className="w-full rounded-lg border border-line bg-raised px-3 py-2 text-left text-sm hover:bg-panel"
                title={`Inserir @${card.title} no texto`}
                onClick={() => onInsert(`@${card.title} `)}
              >
                <span className="block truncate">@{card.title}</span>
              </button>
            </li>
          ))}
          {filteredCards.length === 0 && <li className="text-sm text-muted">Nenhum card encontrado.</li>}
        </ul>
      ) : (
        <ul className="flex flex-col gap-1">
          {filteredEvents.map((event) => (
            <li key={event.id}>
              <button
                className="w-full rounded-lg border border-line bg-raised px-3 py-2 text-left text-sm hover:bg-panel"
                title="Inserir a referência a este evento no texto"
                onClick={() => onInsert(`[Evento: ${event.title}${calendar ? ` — ${formatFantasyDate(calendar, event)}` : ''}] `)}
              >
                <span className="block truncate font-medium">{event.title}</span>
                {calendar && <span className="block truncate text-xs text-muted">{formatFantasyDate(calendar, event)}</span>}
              </button>
            </li>
          ))}
          {filteredEvents.length === 0 && <li className="text-sm text-muted">Nenhum evento ainda — crie na Linha do tempo.</li>}
        </ul>
      )}
    </aside>
  )
}

export function WritingView({ worldId, onOpenCard, onOpenTag }: { worldId: string; onOpenCard: (id: string) => void; onOpenTag: (tag: string) => void }) {
  const [books, setBooks] = useState<Book[]>([])
  const [chapters, setChapters] = useState<Chapter[]>([])
  const [selectedBookId, setSelectedBookId] = useState<string | null>(null)
  const [selectedChapterId, setSelectedChapterId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [bookToDelete, setBookToDelete] = useState<Book | null>(null)
  const [chapterToDelete, setChapterToDelete] = useState<Chapter | null>(null)
  const [exporting, setExporting] = useState(false)
  const [newBookTitle, setNewBookTitle] = useState('')
  const [newChapterTitle, setNewChapterTitle] = useState('')
  // Onde o painel do mundo insere o texto (o cursor do capítulo).
  const insertRef = useRef<((text: string) => void) | null>(null)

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

  // Exportar o livro em PDF ou EPUB (Fase 4, 0.5.0): o main gera o
  // arquivo e abre o diálogo "Salvar como".
  const exportBook = async (format: 'pdf' | 'epub') => {
    if (!selectedBook || exporting) return
    setExporting(true)
    try {
      const result = await safeCall(
        format === 'pdf' ? 'Não foi possível exportar o livro em PDF' : 'Não foi possível exportar o livro em EPUB',
        () => (format === 'pdf' ? window.atlas.exports.bookPdf(selectedBook.id) : window.atlas.exports.bookEpub(selectedBook.id)),
      )
      if (!result.cancelled && result.path) {
        useUi.getState().showToast(`Livro exportado em ${format.toUpperCase()}: ${result.path}`)
      }
    } finally {
      setExporting(false)
    }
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
      <aside className="flex w-60 shrink-0 flex-col gap-4 overflow-auto" aria-label="Livros e capítulos">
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
          {selectedBook && (
            <div className="mt-3 flex flex-col gap-2 rounded-lg border border-line bg-raised p-3">
              <span className="text-xs font-medium text-muted">Exportar “{selectedBook.title}”</span>
              <div className="flex gap-2">
                <button className="flex-1 rounded bg-accent px-3 py-2 text-sm font-medium text-accent-ink disabled:opacity-50" onClick={() => void exportBook('pdf')} disabled={exporting}>
                  Exportar PDF
                </button>
                <button className="flex-1 rounded border border-line bg-panel px-3 py-2 text-sm disabled:opacity-50" onClick={() => void exportBook('epub')} disabled={exporting}>
                  Exportar EPUB
                </button>
              </div>
              <span className="text-xs text-muted">O PDF sai com a capa do mundo, se houver; o EPUB abre em leitores comuns.</span>
            </div>
          )}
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
            worldId={worldId}
            onTitleChange={(title) => void changeChapterTitle(title)}
            insertRef={insertRef}
            onOpenCard={onOpenCard}
            onOpenTag={onOpenTag}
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

      <WorldPanel
        worldId={worldId}
        onInsert={(insert) => {
          insertRef.current?.(insert)
        }}
      />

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
