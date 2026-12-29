import { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { Book, Card, Chapter, ChapterRevision, TimelineEvent, WorldCalendar } from '@atlas/core'
import { countWords, findTrigger, formatFantasyDate, matchesCardQuery, matchingAlias, normalizeTag, parseInlineMentions, replaceRange, type TextTrigger } from '@atlas/core/browser'
import { safeCall } from '../lib/safeApi'
import { useChapterAutosave } from '../lib/autosave'
import { useLocale, useT } from '../store/locale'
import { useUi } from '../store/ui'
import { useWorkspace } from '../store/workspace'
import { useAutoLinkIndex } from '../store/autoLink'
import { ConfirmDialog } from './ConfirmDialog'
import { Tabs } from './Fields'
import { RichTextEditor, type RichEditorHandle } from './RichTextEditor'
import { FormatToolbar } from './FormatToolbar'
import { RepeatedWordsPanel } from './RepeatedWordsPanel'
import { CardPickerRow } from './CardPicker'
import { FindReplaceBar } from './FindReplaceBar'
import { ScriptRenderButton } from './ScriptRenderModal'
import { FontSizeControl } from './FontSizeControl'
import { useScreenFontSize } from '../store/fontSize'
import { useLastOpened } from '../store/lastOpened'
import { usePlayerMode } from '../store/player'

// Diagramação e capa (0.6.17): carregada sob demanda — traz o pdf-lib
// (medidor de fontes) e não pesa a abertura do editor.
const BookDesignView = lazy(() => import('./BookDesignView').then((m) => ({ default: m.BookDesignView })))

/**
 * Escrever livros (Fase 3, 0.4.0; 0.4.1: painel do mundo, @/# no
 * capítulo e revisões apagáveis): livros por mundo, com capítulos de
 * texto simples, autosave seguro, contador de palavras e revisões
 * (snapshots com data, que podem ser restaurados — e apagados).
 */

function ChapterEditor({
  chapter,
  worldId,
  onTitleChange,
  insertRef,
  onOpenCard,
  onOpenTag,
  focus,
  onToggleFocus,
}: {
  chapter: Chapter
  worldId: string
  onTitleChange: (title: string) => void
  /** A WritingView registra aqui a função de inserir texto no cursor — o painel do mundo usa ela. */
  insertRef: React.MutableRefObject<((text: string) => void) | null>
  onOpenCard: (id: string) => void
  onOpenTag: (tag: string) => void
  /** Modo foco (0.6.18): só o texto, numa página limpa. Esc volta. */
  focus: boolean
  onToggleFocus: () => void
}) {
  const t = useT()
  const locale = useLocale((s) => s.locale)
  const cards = useWorkspace((s) => s.cards)
  const worldTags = useWorkspace((s) => s.tags)
  const autoLink = useAutoLinkIndex(cards)
  const [text, setText] = useState(chapter.content)
  const [title, setTitle] = useState(chapter.title)
  const [revisions, setRevisions] = useState<ChapterRevision[]>([])
  const [showRevisions, setShowRevisions] = useState(false)
  const [revisionToDelete, setRevisionToDelete] = useState<ChapterRevision | null>(null)
  const { stage, flush, status } = useChapterAutosave(chapter.id)
  const textRef = useRef<RichEditorHandle | null>(null)
  const [textSelection, setTextSelection] = useState({ start: 0, end: 0 })
  // Sugestão ao digitar @ ou # dentro do texto (0.4.1, mesmo padrão do CardEditor).
  const [trigger, setTrigger] = useState<TextTrigger | null>(null)
  // Procurar e substituir neste capítulo (1.0.24): botão ou Ctrl+F.
  const [findOpen, setFindOpen] = useState(false)
  const chapterFontSize = useScreenFontSize('chapter')
  const readOnly = usePlayerMode()
  const [triggerIndex, setTriggerIndex] = useState(0)
  // Modo foco (0.6.18): dica discreta ao entrar, que some sozinha; e a
  // posição do cursor/rolagem guardada para entrar e sair sem perder o
  // lugar — o textarea é o mesmo, só muda o entorno e o tamanho dele.
  const [showFocusHint, setShowFocusHint] = useState(false)
  const cursorRef = useRef<{ start: number; end: number; scrollTop: number; hadFocus: boolean } | null>(null)
  const prevFocusRef = useRef(focus)

  useEffect(() => {
    if (!focus) return
    setShowFocusHint(true)
    const timer = window.setTimeout(() => setShowFocusHint(false), 2600)
    return () => window.clearTimeout(timer)
  }, [focus])

  useLayoutEffect(() => {
    if (prevFocusRef.current === focus) return
    prevFocusRef.current = focus
    const el = textRef.current
    const saved = cursorRef.current
    if (!el || !saved) return
    el.setScrollTop(saved.scrollTop)
    if (saved.hadFocus) {
      el.setSelection(saved.start, saved.end)
      el.setScrollTop(saved.scrollTop)
    }
  }, [focus])

  const SAVE_LABEL: Record<string, string> = {
    idle: '',
    dirty: t('writing.save.editing'),
    saving: t('common.save.saving'),
    saved: t('writing.save.saved'),
    error: t('writing.save.error'),
  }

  // Trocar de capítulo recarrega o texto e as revisões.
  useEffect(() => {
    setText(chapter.content)
    setTitle(chapter.title)
    void (async () => {
      const list = await safeCall(t('writing.revisions.loadError'), () => window.atlas.books.revisions(chapter.id))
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
      textRef.current?.setSelection(pos, pos)
    })
  }, [])

  /** Insere um texto na posição do cursor (o painel do mundo usa isto). */
  const insertAtCursor = useCallback(
    (insert: string) => {
      const el = textRef.current
      const { start, end } = el ? el.getSelection() : { start: text.length, end: text.length }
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
    const list = await safeCall(t('writing.revisions.loadError'), () => window.atlas.books.revisions(chapter.id))
    setRevisions(list)
  }

  const restore = async (revision: ChapterRevision) => {
    await flush()
    const updated = await safeCall(t('writing.revisions.restoreError'), () => window.atlas.books.restoreRevision(revision.id))
    setText(updated.content)
    await reloadRevisions()
  }

  const deleteRevision = async () => {
    if (!revisionToDelete) return
    await flush()
    await safeCall(t('writing.revisions.deleteError'), () => window.atlas.books.removeRevision(revisionToDelete.id))
    setRevisions((prev) => prev.filter((r) => r.id !== revisionToDelete.id))
    setRevisionToDelete(null)
  }

  /* ---- sugestão ao digitar @ (card) ou # (tag) dentro do texto ---- */

  const triggerCards = trigger?.kind === 'mention' ? cards.filter((c) => matchesCardQuery(c, trigger.query)).slice(0, 8) : []
  const knownTags = [...new Set(worldTags.map((t) => t.tag))]
  const triggerTags = trigger?.kind === 'tag' ? knownTags.filter((t) => t.toLowerCase().includes(trigger.query.toLowerCase())).slice(0, 8) : []
  const triggerTagCreate = trigger?.kind === 'tag' && normalizeTag(trigger.query) !== '' && !knownTags.includes(normalizeTag(trigger.query))
  const triggerCardCreate = trigger?.kind === 'mention' && trigger.query.trim() !== '' && !cards.some((c) => c.title.toLowerCase() === trigger.query.trim().toLowerCase() || (c.aliases ?? []).some((a) => a.toLowerCase() === trigger.query.trim().toLowerCase()))
  const triggerCount = trigger?.kind === 'mention' ? triggerCards.length + (triggerCardCreate ? 1 : 0) : triggerTags.length + (triggerTagCreate ? 1 : 0)

  const insertTriggerMention = (target: { title: string }) => {
    if (!trigger) return
    const after = text[trigger.end]
    const replacement = after === ' ' || after === '\n' ? `@${target.title}` : `@${target.title} `
    const next = replaceRange(text, trigger.start, trigger.end, replacement)
    onTextChange(next)
    setTrigger(null)
    restoreCursor(trigger.start + target.title.length + 2)
  }

  const createAndLinkTriggerCard = async () => {
    if (!trigger || trigger.kind !== 'mention') return
    const title = trigger.query.trim()
    if (!title) return
    const created = await useWorkspace.getState().createCard({ title })
    insertTriggerMention(created)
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

  const onTextKeyDown = (e: React.KeyboardEvent): boolean => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
      e.preventDefault()
      setFindOpen(true)
      return true
    }
    if (!trigger) return false
    if (e.key === 'Escape') {
      e.preventDefault()
      setTrigger(null)
      return true
    }
    if (triggerCount === 0) return false
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setTriggerIndex((i) => (i + 1) % triggerCount)
      return true
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setTriggerIndex((i) => (i - 1 + triggerCount) % triggerCount)
      return true
    } else if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault()
      if (trigger.kind === 'mention') {
        const target = triggerCards[triggerIndex]
        if (target) insertTriggerMention(target)
        else if (triggerCardCreate) void createAndLinkTriggerCard()
      } else {
        if (triggerIndex < triggerTags.length) insertTriggerTag(triggerTags[triggerIndex])
        else if (triggerTagCreate) insertTriggerTag(trigger.query)
      }
      return true
    }
    return false
  }

  return (
    <div className={focus ? 'relative mx-auto flex min-h-0 w-full max-w-[720px] flex-1 flex-col px-6 pb-4 pt-10' : 'flex min-h-0 flex-1 flex-col gap-3'}>
      {focus && showFocusHint && (
        <p className="pointer-events-none fixed left-1/2 top-5 z-40 -translate-x-1/2 rounded-full bg-raised px-4 py-1.5 text-sm text-muted shadow-md" role="status">
          {t('writing.focus.hint')}
        </p>
      )}
      {focus && (
        <button
          className="absolute right-2 top-2 z-10 rounded px-2 py-1 text-sm text-muted opacity-70 transition-opacity hover:opacity-100 focus:opacity-100"
          title={t('writing.focus.hint')}
          aria-label={t('writing.focus.exit')}
          onMouseDown={(e) => e.preventDefault()}
          onClick={onToggleFocus}
        >
          ✕
        </button>
      )}
      <div className="flex items-center justify-between gap-2">
        <input
          className={
            focus
              ? 'min-w-0 flex-1 bg-transparent px-2 py-2 text-center font-serif text-2xl outline-none focus-visible:outline-none'
              : 'min-w-0 flex-1 rounded-lg bg-panel px-4 py-2 font-serif text-xl outline-none'
          }
          value={title}
          onChange={(e) => {
            setTitle(e.target.value)
            if (e.target.value.trim()) void onTitleChange(e.target.value)
          }}
          aria-label={t('writing.editor.titleAria')}
        />
        {!focus && (
          <>
            <span className="shrink-0 text-sm text-muted" aria-live="polite">
              {SAVE_LABEL[status] ?? ''}
            </span>
            {/* Sem + Ligar card aqui (1.0.15, pedido do laderic): o
                painel da direita já tem os cards para ligar. */}
            <button
              className="shrink-0 rounded border border-line px-3 py-1.5 text-sm hover:bg-raised"
              title={t('writing.focus.enterTitle')}
              aria-label={t('writing.focus.enterTitle')}
              onMouseDown={(e) => e.preventDefault()}
              onClick={onToggleFocus}
            >
              ⛶ {t('writing.focus.enter')}
            </button>
            <button
              className="shrink-0 rounded border border-line px-3 py-1.5 text-sm hover:bg-raised"
              title={t('find.open.title')}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setFindOpen((open) => !open)}
            >
              {t('find.open')}
            </button>
            <ScriptRenderButton worldId={worldId} text={text} />
            {!readOnly && <FormatToolbar editorRef={textRef} text={text} selection={textSelection} />}
            <FontSizeControl screen="chapter" />
          </>
        )}
      </div>
      {!focus && (
        <div className="flex items-start gap-3">
          <p className="flex-1 text-sm text-muted">
            {words} {words === 1 ? t('common.words.one') : t('common.words.other')}
            {revisions.length > 0 && ` · ${revisions.length} ${revisions.length === 1 ? t('writing.revisions.count.one') : t('writing.revisions.count.other')}`}
          </p>
          <RepeatedWordsPanel text={text} />
        </div>
      )}
      {findOpen && <FindReplaceBar textareaRef={textRef} text={text} onClose={() => setFindOpen(false)} />}
      {/* Não é <label> (1.0.38): o clique no editor não pode ser
          entregue a outro controle ao soltar o mouse; o editor já
          tem aria-label próprio. */}
      <div className="relative flex min-h-0 flex-1 flex-col">
        {/* Texto único (0.6.31): menção azul e tag laranja no próprio
            texto, cartãozinho no hover — sem leitura repetida embaixo. */}
        <RichTextEditor
          ref={textRef}
          spellCheck
          lang={locale}
          segments={parseInlineMentions(text, cards, { autoLink })}
          onOpenCard={onOpenCard}
          onOpenTag={onOpenTag}
          boxClassName={focus ? 'flex min-h-0 flex-1' : 'flex min-h-64 flex-1 rounded-lg bg-panel'}
          className={
            focus
              ? 'min-h-0 flex-1 px-2 py-4 font-serif leading-loose focus-visible:outline-none'
              : 'min-h-64 flex-1 px-4 py-3 font-serif leading-relaxed'
          }
          style={{ fontSize: chapterFontSize }}
          value={text}
          onTextChange={(next, cursor) => {
            onTextChange(next)
            cursorRef.current = { start: cursor, end: cursor, scrollTop: textRef.current?.getScrollTop() ?? 0, hadFocus: true }
            // Sugestão fechada + menção completa no texto: continuar
            // escrevendo é frase comum e não reabre o @ (1.0.39).
            // Com a sugestão aberta, digitando nome novo com espaços,
            // criar card pelo @ continua possível.
            const knownMentions = trigger
              ? undefined
              : cards.flatMap((c) => [c.title, ...(c.aliases ?? [])])
            const found = findTrigger(next, cursor, knownMentions)
            setTrigger(found)
            setTriggerIndex(0)
          }}
          onKeyDown={onTextKeyDown}
          onSelect={(start, end) => {
            setTextSelection({ start, end })
            cursorRef.current = { start, end, scrollTop: textRef.current?.getScrollTop() ?? 0, hadFocus: true }
          }}
          onScroll={() => {
            if (cursorRef.current) cursorRef.current.scrollTop = textRef.current?.getScrollTop() ?? 0
          }}
          onFocus={() => {
            const { start, end } = textRef.current?.getSelection() ?? { start: 0, end: 0 }
            cursorRef.current = { start, end, scrollTop: textRef.current?.getScrollTop() ?? 0, hadFocus: true }
          }}
          onBlur={() => {
            if (cursorRef.current) cursorRef.current.hadFocus = false
            void flush()
            // Deixa o clique na sugestão acontecer antes de fechar.
            window.setTimeout(() => setTrigger(null), 150)
          }}
          readOnly={readOnly}
          placeholder={t('writing.editor.placeholder')}
          aria-label={t('writing.editor.textAria')}
        />
        {trigger && triggerCount > 0 && (
          <div data-trigger-suggestions className={`absolute left-0 z-20 max-h-48 w-full overflow-auto rounded-lg border border-line bg-raised shadow-lg ${focus ? 'bottom-2' : 'top-full mt-1'}`}>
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
                      {matchingAlias(c, trigger.query) && (
                        <span className="opacity-70"> · {t('cardeditor.aliases')}: {matchingAlias(c, trigger.query)}</span>
                      )}
                    </button>
                  </li>
                ))}
                {triggerCardCreate && (
                  <li>
                    <button
                      className={`w-full px-3 py-2 text-left text-sm font-medium ${triggerCards.length === triggerIndex ? 'bg-accent text-accent-ink' : 'hover:bg-panel'}`}
                      data-create-link-card
                      onMouseDown={(e) => {
                        e.preventDefault()
                        void createAndLinkTriggerCard()
                      }}
                    >
                      {t('common.createAndLinkCard', { title: trigger.query.trim() })}
                    </button>
                  </li>
                )}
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
                      {t('writing.trigger.createTag', { tag: normalizeTag(trigger.query) })}
                    </button>
                  </li>
                )}
              </ul>
            )}
          </div>
        )}
      </div>
      {focus && (
        <p className="flex items-center justify-between px-2 pt-2 text-xs text-muted opacity-50 transition-opacity hover:opacity-100">
          <span>
            {words} {words === 1 ? t('common.words.one') : t('common.words.other')}
          </span>
          <span aria-live="polite">{SAVE_LABEL[status] ?? ''}</span>
        </p>
      )}
      {!focus && <p className="text-xs text-muted">{t('writing.reading.hint')}</p>}
      <div className={focus ? 'hidden' : undefined}>
        <button className="rounded border border-line px-3 py-1.5 text-sm" onClick={() => void (async () => { await reloadRevisions(); setShowRevisions((v) => !v) })()}>
          {showRevisions ? t('writing.revisions.hide') : t('writing.revisions.show', { count: revisions.length })}
        </button>
      </div>
      {showRevisions && !focus && (
        <div className="flex flex-col gap-2 rounded-xl border border-line bg-panel p-3">
          {revisions.length === 0 ? (
            <p className="text-sm text-muted">{t('writing.revisions.empty')}</p>
          ) : (
            revisions.map((rev) => (
              <div key={rev.id} className="flex items-center justify-between gap-2 rounded bg-raised px-3 py-2">
                <div className="min-w-0">
                  <p className="text-sm">
                    {new Date(rev.createdAt).toLocaleString(locale, { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                  </p>
                  <p className="truncate text-xs text-muted">
                    {rev.wordCount} {rev.wordCount === 1 ? t('common.words.one') : t('common.words.other')} · {rev.content.slice(0, 80)}
                    {rev.content.length > 80 ? '…' : ''}
                  </p>
                </div>
                <span className="flex shrink-0 gap-2">
                  <button className="rounded border border-line px-3 py-1 text-sm" onClick={() => void restore(rev)}>
                    {t('writing.revisions.restore')}
                  </button>
                  <button
                    className="rounded border border-line px-3 py-1 text-sm text-danger"
                    onClick={() => setRevisionToDelete(rev)}
                    aria-label={t('writing.revisions.deleteAria', { date: new Date(rev.createdAt).toLocaleString(locale) })}
                  >
                    {t('common.delete')}
                  </button>
                </span>
              </div>
            ))
          )}
        </div>
      )}
      {revisionToDelete !== null && (
        <ConfirmDialog
          title={t('writing.revisions.deleteTitle')}
          message={t('writing.revisions.deleteMessage', { date: new Date(revisionToDelete.createdAt).toLocaleString(locale) })}
          confirmLabel={t('writing.delete')}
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
  const t = useT()
  const locale = useLocale((s) => s.locale)
  const cards = useWorkspace((s) => s.cards)
  const [tab, setTab] = useState<'cards' | 'eventos'>('cards')
  const [query, setQuery] = useState('')
  const [events, setEvents] = useState<TimelineEvent[]>([])
  const [calendar, setCalendar] = useState<WorldCalendar | null>(null)

  useEffect(() => {
    void (async () => {
      const [cal, evts] = await Promise.all([
        safeCall(t('writing.panel.calendarError'), () => window.atlas.calendar.get(worldId)),
        safeCall(t('writing.panel.eventsError'), () => window.atlas.timeline.list(worldId)),
      ])
      setCalendar(cal)
      setEvents(evts)
    })()
  }, [worldId])

  const q = query.trim().toLowerCase()
  const filteredCards = cards.filter((c) => matchesCardQuery(c, q))
  const filteredEvents = events.filter((e) => q === '' || e.title.toLowerCase().includes(q) || e.description.toLowerCase().includes(q))

  return (
    <aside className="flex w-64 shrink-0 flex-col gap-3 overflow-auto rounded-xl border border-line bg-panel p-4" aria-label={t('writing.panel.aria')}>
      <h3 className="font-serif text-lg">{t('writing.panel.title')}</h3>
      <Tabs
        variant="segmented"
        ariaLabel={t('writing.panel.tabsAria')}
        value={tab}
        onChange={setTab}
        items={[
          { id: 'cards', label: t('nav.cards') },
          { id: 'eventos', label: t('nav.eventos') },
        ]}
      />
      <input
        className="rounded bg-raised px-3 py-2 text-sm outline-none"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={tab === 'cards' ? t('writing.panel.searchCard') : t('writing.panel.searchEvent')}
        aria-label={tab === 'cards' ? t('writing.panel.searchCardAria') : t('writing.panel.searchEventAria')}
      />
      <p className="text-xs text-muted">{t('writing.panel.hint')}</p>
      {tab === 'cards' ? (
        <ul className="flex flex-col gap-1">
          {filteredCards.map((card) => (
            <li key={card.id}>
              <CardPickerRow
                card={card}
                title={t('writing.panel.insertCard', { title: card.title })}
                onPick={() => onInsert(`@${card.title} `)}
              />
            </li>
          ))}
          {filteredCards.length === 0 && <li className="text-sm text-muted">{t('writing.panel.noCards')}</li>}
        </ul>
      ) : (
        <ul className="flex flex-col gap-1">
          {filteredEvents.map((event) => (
            <li key={event.id}>
              <button
                className="w-full rounded-lg border border-line bg-raised px-3 py-2 text-left text-sm hover:bg-panel"
                title={t('writing.panel.insertEvent')}
                onClick={() => onInsert(`[Evento: ${event.title}${calendar ? ` — ${formatFantasyDate(calendar, event, locale)}` : ''}] `)}
              >
                <span className="block truncate font-medium">{event.title}</span>
                {calendar && <span className="block truncate text-xs text-muted">{formatFantasyDate(calendar, event, locale)}</span>}
              </button>
            </li>
          ))}
          {filteredEvents.length === 0 && <li className="text-sm text-muted">{t('writing.panel.noEvents')}</li>}
        </ul>
      )}
    </aside>
  )
}

export function WritingView({ worldId, onOpenCard, onOpenTag, focusChapterId, focusBook }: { worldId: string; onOpenCard: (id: string) => void; onOpenTag: (tag: string) => void; focusChapterId?: string | null; focusBook?: { id: string; nonce: number } | null }) {
  const t = useT()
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
  // Tela de diagramação e capa do livro selecionado (0.6.17).
  const [designOpen, setDesignOpen] = useState(false)
  // Modo foco (0.6.18): estado no store de UI porque o App também
  // esconde o entorno dele (barra de ícones, Rádio, banner) — menos o
  // mini Pomodoro, que o laderic pediu visível no cantinho.
  const focus = useUi((s) => s.writingFocus)
  const setFocus = useUi((s) => s.setWritingFocus)
  // Onde o painel do mundo insere o texto (o cursor do capítulo).
  const insertRef = useRef<((text: string) => void) | null>(null)

  const loadBooks = useCallback(async () => {
    setLoading(true)
    try {
      const list = await safeCall(t('writing.books.loadError'), () => window.atlas.books.list(worldId))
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
    const list = await safeCall(t('writing.chapters.loadError'), () => window.atlas.books.chapters(bookId))
    setChapters(list)
    setSelectedChapterId((prev) => (list.some((c) => c.id === prev) ? prev : (list[0]?.id ?? null)))
  }, [])

  useEffect(() => {
    if (selectedBookId) void loadChapters(selectedBookId)
    else setChapters([])
  }, [selectedBookId, loadChapters])

  const selectedBook = books.find((b) => b.id === selectedBookId) ?? null
  const selectedChapter = chapters.find((c) => c.id === selectedChapterId) ?? null

  // "Continuar de onde parou" (1.0.27): capítulo pedido pela home —
  // acha o livro dele e abre direto nele.
  useEffect(() => {
    if (!focusChapterId || books.length === 0) return
    if (selectedChapterId === focusChapterId) return
    let alive = true
    void (async () => {
      for (const book of books) {
        const list = await safeCall(t('writing.chapters.loadError'), () => window.atlas.books.chapters(book.id))
        if (!alive) return
        if (list.some((c) => c.id === focusChapterId)) {
          setSelectedBookId(book.id)
          setChapters(list)
          setSelectedChapterId(focusChapterId)
          return
        }
      }
    })()
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusChapterId, books])

  // Prateleira da home (1.0.29): livro pedido pela lombada ou pelo
  // "+" — seleciona ele (os capítulos carregam e o primeiro abre).
  // Aplica uma vez por clique (nonce); se os livros ainda não
  // carregaram, espera a lista chegar sem marcar como aplicado.
  const appliedFocusBookNonce = useRef(0)
  useEffect(() => {
    if (!focusBook || appliedFocusBookNonce.current === focusBook.nonce) return
    if (!books.some((b) => b.id === focusBook.id)) return
    appliedFocusBookNonce.current = focusBook.nonce
    setSelectedBookId(focusBook.id)
    setSelectedChapterId(null)
    void loadChapters(focusBook.id)
  }, [focusBook, books, loadChapters])

  // Anota o capítulo aberto para a home mostrar onde parou.
  const recordLastOpened = useLastOpened((s) => s.record)
  useEffect(() => {
    if (selectedChapter) recordLastOpened('chapter', worldId, selectedChapter.id, selectedChapter.title)
  }, [selectedChapter, worldId, recordLastOpened])

  // Sair da tela de escrita (ou ficar sem capítulo) desliga o foco: o
  // entorno do app nunca fica escondido fora daqui.
  useEffect(() => () => setFocus(false), [setFocus])
  useEffect(() => {
    if (focus && (!selectedChapter || designOpen)) setFocus(false)
  }, [focus, selectedChapter, designOpen, setFocus])

  // Atalhos do modo foco: Ctrl+Shift+F entra/sai, Esc volta ao normal.
  // F11 ficou de fora de propósito: é o atalho de tela cheia do
  // Electron e o Esc brigaria com ela. O Esc da sugestão @/# fecha só a
  // sugestão (o editor marca o evento como tratado antes de chegar aqui).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (designOpen) return
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'f') {
        if (!selectedChapter) return
        e.preventDefault()
        setFocus(!useUi.getState().writingFocus)
      } else if (e.key === 'Escape' && useUi.getState().writingFocus && !e.defaultPrevented) {
        e.preventDefault()
        setFocus(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [designOpen, selectedChapter, setFocus])

  const createBook = async () => {
    if (!newBookTitle.trim()) return
    const created = await safeCall(t('writing.books.createError'), () => window.atlas.books.create(worldId, { title: newBookTitle.trim() }))
    setBooks((prev) => [...prev, created])
    setSelectedBookId(created.id)
    setNewBookTitle('')
  }

  const deleteBook = async () => {
    if (!bookToDelete) return
    await safeCall(t('writing.books.deleteError'), () => window.atlas.books.remove(bookToDelete.id))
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
        format === 'pdf' ? t('writing.books.exportPdfError') : t('writing.books.exportEpubError'),
        () => (format === 'pdf' ? window.atlas.exports.bookPdf(selectedBook.id) : window.atlas.exports.bookEpub(selectedBook.id)),
      )
      if (!result.cancelled && result.path) {
        useUi.getState().showToast(t('writing.books.exported', { format: format.toUpperCase(), path: result.path }))
      }
    } finally {
      setExporting(false)
    }
  }

  const createChapter = async () => {
    if (!selectedBook || !newChapterTitle.trim()) return
    const created = await safeCall(t('writing.chapters.createError'), () => window.atlas.books.addChapter(selectedBook.id, { title: newChapterTitle.trim() }))
    setChapters((prev) => [...prev, created])
    setSelectedChapterId(created.id)
    setNewChapterTitle('')
  }

  const deleteChapter = async () => {
    if (!chapterToDelete) return
    await safeCall(t('writing.chapters.deleteError'), () => window.atlas.books.removeChapter(chapterToDelete.id))
    setChapters((prev) => prev.filter((c) => c.id !== chapterToDelete.id))
    if (selectedChapterId === chapterToDelete.id) setSelectedChapterId(null)
    setChapterToDelete(null)
  }

  const changeChapterTitle = async (title: string) => {
    if (!selectedChapter) return
    const updated = await safeCall(t('writing.chapters.renameError'), () => window.atlas.books.updateChapter(selectedChapter.id, { title }))
    setChapters((prev) => prev.map((c) => (c.id === updated.id ? updated : c)))
  }

  // Abrir/voltar da diagramação recarrega os capítulos do banco: o texto
  // salvo pelo autosave do editor não volta para esta lista, e sem reler
  // a prévia (e o editor ao voltar) mostraria o texto velho.
  const openDesign = async () => {
    if (!selectedBook) return
    try {
      await loadChapters(selectedBook.id)
    } catch {
      // safeCall já mostrou o toast; abre mesmo assim com o que tem.
    }
    setDesignOpen(true)
  }

  const closeDesign = async () => {
    if (selectedBook) {
      try {
        await loadChapters(selectedBook.id)
      } catch {
        // safeCall já mostrou o toast.
      }
    }
    setDesignOpen(false)
  }

  if (loading) {
    return <p className="text-muted">{t('writing.books.loading')}</p>
  }

  if (designOpen && selectedBook) {
    return (
      <Suspense fallback={<p className="text-muted">{t('common.loading')}</p>}>
        <BookDesignView
          key={selectedBook.id}
          worldId={worldId}
          book={selectedBook}
          chapters={chapters}
          onBack={() => void closeDesign()}
          onBookChange={(updated) => setBooks((prev) => prev.map((b) => (b.id === updated.id ? updated : b)))}
        />
      </Suspense>
    )
  }

  return (
    <div className={focus ? 'flex min-h-0 flex-1' : 'flex min-h-0 flex-1 gap-4'}>
      <aside className={focus ? 'hidden' : 'flex w-60 shrink-0 flex-col gap-4 overflow-auto'} aria-label={t('writing.books.asideAria')}>
        <section>
          <h2 className="font-serif text-2xl">{t('writing.books.title')}</h2>
          <div className="mt-2 flex gap-2">
            <input
              className="min-w-0 flex-1 rounded bg-panel px-3 py-2 text-sm outline-none"
              value={newBookTitle}
              onChange={(e) => setNewBookTitle(e.target.value)}
              placeholder={t('writing.books.newPlaceholder')}
              aria-label={t('writing.books.newAria')}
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
                  aria-label={t('writing.books.deleteAria', { title: book.title })}
                >
                  ×
                </button>
              </li>
            ))}
            {books.length === 0 && <li className="text-sm text-muted">{t('writing.books.empty')}</li>}
          </ul>
          {selectedBook && (
            <div className="mt-3 flex flex-col gap-2 rounded-lg border border-line bg-raised p-3">
              <span className="text-xs font-medium text-muted">{t('writing.books.exportTitle', { title: selectedBook.title })}</span>
              <button className="w-full rounded bg-accent px-3 py-2 text-sm font-medium text-accent-ink" onClick={() => void openDesign()}>
                {t('writing.design.open')}
              </button>
              <div className="flex gap-2">
                <button className="flex-1 rounded bg-accent px-3 py-2 text-sm font-medium text-accent-ink disabled:opacity-50" onClick={() => void exportBook('pdf')} disabled={exporting}>
                  {t('writing.books.exportPdf')}
                </button>
                <button className="flex-1 rounded border border-line bg-panel px-3 py-2 text-sm disabled:opacity-50" onClick={() => void exportBook('epub')} disabled={exporting}>
                  {t('writing.books.exportEpub')}
                </button>
              </div>
              <span className="text-xs text-muted">{t('writing.books.exportNote')}</span>
            </div>
          )}
        </section>
        {selectedBook && (
          <section>
            <h3 className="font-serif text-lg">{t('writing.chapters.title')}</h3>
            <div className="mt-2 flex gap-2">
              <input
                className="min-w-0 flex-1 rounded bg-panel px-3 py-2 text-sm outline-none"
                value={newChapterTitle}
                onChange={(e) => setNewChapterTitle(e.target.value)}
                placeholder={t('writing.chapters.newPlaceholder')}
                aria-label={t('writing.chapters.newAria')}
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
                    aria-label={t('writing.chapters.deleteAria', { title: chapter.title })}
                  >
                    ×
                  </button>
                </li>
              ))}
              {chapters.length === 0 && <li className="text-sm text-muted">{t('writing.chapters.empty')}</li>}
            </ul>
          </section>
        )}
      </aside>

      <section className="flex min-w-0 flex-1 flex-col" aria-label={t('writing.editor.sectionAria')}>
        {selectedChapter ? (
          <ChapterEditor
            key={selectedChapter.id}
            chapter={selectedChapter}
            worldId={worldId}
            onTitleChange={(title) => void changeChapterTitle(title)}
            insertRef={insertRef}
            onOpenCard={onOpenCard}
            onOpenTag={onOpenTag}
            focus={focus}
            onToggleFocus={() => setFocus(!focus)}
          />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
            <h3 className="font-serif text-2xl">{selectedBook ? t('writing.empty.chooseChapter') : t('writing.empty.createFirstBook')}</h3>
            <p className="text-muted">
              {selectedBook ? t('writing.empty.chooseChapterHint') : t('writing.empty.createFirstBookHint')}
            </p>
          </div>
        )}
      </section>

      <div className={focus ? 'hidden' : 'contents'}>
        <WorldPanel
          worldId={worldId}
          onInsert={(insert) => {
            insertRef.current?.(insert)
          }}
        />
      </div>

      {bookToDelete !== null && (
        <ConfirmDialog
          title={t('writing.books.deleteTitle')}
          message={t('writing.books.deleteMessage', { title: bookToDelete.title })}
          confirmLabel={t('writing.delete')}
          onCancel={() => setBookToDelete(null)}
          onConfirm={() => void deleteBook()}
        />
      )}
      {chapterToDelete !== null && (
        <ConfirmDialog
          title={t('writing.chapters.deleteTitle')}
          message={t('writing.chapters.deleteMessage', { title: chapterToDelete.title })}
          confirmLabel={t('writing.delete')}
          onCancel={() => setChapterToDelete(null)}
          onConfirm={() => void deleteChapter()}
        />
      )}
    </div>
  )
}
