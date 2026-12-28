import { useEffect, useMemo, useRef, useState } from 'react'
import type { Book, CardSummary, TimelineEvent, WorldDocument, WorldMap } from '@atlas/core'
import { safeCall } from '../lib/safeApi'
import { useLocale, useT } from '../store/locale'
import { useUi } from '../store/ui'
import { useWorkspace } from '../store/workspace'
import { usePlayerMode } from '../store/player'

type SearchScope = 'all' | 'cards' | 'screens' | 'tags' | 'books' | 'events' | 'maps' | 'files' | 'worlds' | 'actions'
const SCOPES: SearchScope[] = ['all', 'cards', 'screens', 'tags', 'books', 'events', 'maps', 'files', 'worlds', 'actions']

interface PaletteItem {
  key: string
  scope: Exclude<SearchScope, 'all'>
  section: string
  label: string
  hint?: string
  run: () => void
}

const fold = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const matches = (query: string, ...texts: string[]) => {
  const q = fold(query.trim().replace(/^#/, ''))
  return !q || texts.some((text) => fold(text).includes(q))
}

/**
 * Busca única do Atlas (Ctrl+K; item 12 da Fase 3, 1.0.11): um lugar só
 * para achar card, tela, tag, livro, evento, mapa, arquivo, mundo e
 * ação — com escopo escolhido nas caixinhas e resultado agrupado, cada
 * um com a ação dele (abrir / ir para a tela). As buscas dentro de cada
 * tela continuam, mas dizem o escopo no próprio campo ("só nos cards…").
 * No modo jogador, tudo vem das leituras já filtradas na origem.
 */
export function CommandPalette({
  onOpenSection,
  onOpenCard,
  onOpenTag,
  onOpenMap,
}: {
  onOpenSection: (target: string) => void
  onOpenCard: (cardId: string) => void
  onOpenTag: (tag: string) => void
  onOpenMap: (mapId: string) => void
}) {
  const t = useT()
  const locale = useLocale((s) => s.locale)
  const open = useUi((s) => s.paletteOpen)
  const setOpen = useUi((s) => s.setPaletteOpen)
  const { worlds, activeWorldId, setActiveWorld, selectCard, createCard, tags, cardTypes } = useWorkspace()
  const readOnly = usePlayerMode()
  const [query, setQuery] = useState('')
  const [scope, setScope] = useState<SearchScope>('all')
  const [results, setResults] = useState<CardSummary[]>([])
  const [books, setBooks] = useState<Book[]>([])
  const [events, setEvents] = useState<TimelineEvent[]>([])
  const [maps, setMaps] = useState<WorldMap[]>([])
  const [documents, setDocuments] = useState<WorldDocument[]>([])
  const [active, setActive] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const timerRef = useRef<number | undefined>(undefined)

  useEffect(() => {
    if (open) {
      setQuery('')
      setScope('all')
      setResults([])
      setActive(0)
      window.setTimeout(() => inputRef.current?.focus(), 0)
      if (activeWorldId) {
        const worldId = activeWorldId
        void safeCall(t('palette.searchError'), () => window.atlas.books.list(worldId)).then(setBooks).catch(() => undefined)
        void safeCall(t('palette.searchError'), () => window.atlas.timeline.list(worldId)).then(setEvents).catch(() => undefined)
        void safeCall(t('palette.searchError'), () => window.atlas.maps.list(worldId)).then(setMaps).catch(() => undefined)
        void safeCall(t('palette.searchError'), () => window.atlas.documents.list(worldId)).then(setDocuments).catch(() => undefined)
      } else {
        setBooks([]); setEvents([]); setMaps([]); setDocuments([])
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, activeWorldId])

  useEffect(() => {
    window.clearTimeout(timerRef.current)
    if (!query.trim() || !activeWorldId) {
      setResults([])
      return
    }
    timerRef.current = window.setTimeout(() => {
      safeCall(t('palette.searchError'), () => window.atlas.cards.search(activeWorldId, query))
        .then(setResults)
        .catch(() => undefined)
    }, 200)
    return () => window.clearTimeout(timerRef.current)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, activeWorldId])

  const items: PaletteItem[] = useMemo(() => {
    const list: PaletteItem[] = []
    const typeName = (card: CardSummary) => cardTypes.find((ct) => ct.id === card.typeId)?.name ?? ''
    for (const card of results.slice(0, 8)) {
      list.push({ key: `card-${card.id}`, scope: 'cards', section: t('palette.sectionCards'), label: card.title, hint: typeName(card) || t('palette.open'), run: () => onOpenCard(card.id) })
    }
    const screens: { target: string; label: string }[] = [
      { target: 'mundos', label: t('nav.mundos') },
      { target: 'cards', label: t('nav.cards') },
      { target: 'cards:tags', label: t('nav.tags') },
      { target: 'mapas', label: t('nav.mapas') },
      { target: 'timeline', label: t('nav.timeline') },
      { target: 'quadros', label: t('nav.quadros') },
      { target: 'escrita', label: t('nav.escrita') },
      { target: 'wiki', label: t('nav.wiki') },
      { target: 'mesa', label: t('nav.mesa') },
      { target: 'mesa:fichas', label: t('nav.fichas') },
      { target: 'retrato:geral', label: t('nav.retrato') },
      { target: 'idiomas', label: t('nav.short.idiomas') },
      { target: 'arquivos:midia', label: t('nav.arquivos') },
      { target: 'arquivos:documentos', label: t('nav.documentos') },
      { target: 'foco:pomodoro', label: t('nav.foco') },
      { target: 'configuracoes:geral', label: t('nav.configuracoes') },
      { target: 'configuracoes:dados', label: t('nav.settings.dados') },
      { target: 'configuracoes:sobre', label: t('nav.settings.sobre') },
    ]
    for (const screen of screens) {
      if (matches(query, screen.label)) {
        list.push({ key: `screen-${screen.target}`, scope: 'screens', section: t('palette.sectionScreens'), label: screen.label, hint: t('palette.goToScreen'), run: () => onOpenSection(screen.target) })
      }
    }
    for (const { tag, count } of tags.filter(({ tag }) => matches(query, tag)).slice(0, 6)) {
      list.push({ key: `tag-${tag}`, scope: 'tags', section: t('palette.sectionTags'), label: `#${tag}`, hint: t('palette.tagHint', { count }), run: () => onOpenTag(tag) })
    }
    for (const book of books.filter((b) => matches(query, b.title, b.author)).slice(0, 6)) {
      list.push({ key: `book-${book.id}`, scope: 'books', section: t('palette.sectionBooks'), label: book.title, hint: t('palette.bookHint'), run: () => onOpenSection('escrita') })
    }
    for (const event of events.filter((e) => matches(query, e.title, e.description)).slice(0, 6)) {
      list.push({ key: `event-${event.id}`, scope: 'events', section: t('palette.sectionEvents'), label: event.title, hint: t('palette.eventHint'), run: () => onOpenSection('timeline') })
    }
    for (const map of maps.filter((m) => matches(query, m.name)).slice(0, 6)) {
      list.push({ key: `map-${map.id}`, scope: 'maps', section: t('palette.sectionMaps'), label: map.name, hint: t('palette.mapHint'), run: () => onOpenMap(map.id) })
    }
    for (const doc of documents.filter((d) => matches(query, d.name)).slice(0, 6)) {
      list.push({ key: `doc-${doc.id}`, scope: 'files', section: t('palette.sectionFiles'), label: doc.name, hint: t('palette.fileHint'), run: () => onOpenSection('arquivos:documentos') })
    }
    for (const world of worlds.filter((w) => matches(query, w.name))) {
      list.push({ key: `world-${world.id}`, scope: 'worlds', section: t('palette.sectionWorlds'), label: t('palette.goToWorld', { name: world.name }), hint: world.id === activeWorldId ? t('palette.currentWorld') : undefined, run: () => setActiveWorld(world.id) })
    }
    const actions: PaletteItem[] = readOnly
      ? [{ key: 'home', scope: 'actions', section: t('palette.sectionActions'), label: t('palette.goHome'), run: () => { selectCard(null); onOpenSection('mundos') } }]
      : [
          { key: 'new-card', scope: 'actions', section: t('palette.sectionActions'), label: t('palette.newCard'), hint: t('palette.newCardHint'), run: () => { void createCard({ title: t('palette.newCard') }).then((c) => onOpenCard(c.id)) } },
          { key: 'backup', scope: 'actions', section: t('palette.sectionActions'), label: t('palette.backupNow'), run: () => { void safeCall(t('palette.backupError'), () => window.atlas.backup.now()).then((r) => useUi.getState().showToast(t('palette.backupDone', { path: r.path }))) } },
          { key: 'home', scope: 'actions', section: t('palette.sectionActions'), label: t('palette.goHome'), run: () => { selectCard(null); onOpenSection('mundos') } },
        ]
    for (const action of actions) {
      if (matches(query, action.label)) list.push(action)
    }
    return scope === 'all' ? list : list.filter((item) => item.scope === scope)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, scope, results, books, events, maps, documents, tags, cardTypes, worlds, activeWorldId, createCard, selectCard, setActiveWorld, locale, readOnly, onOpenSection, onOpenCard, onOpenTag, onOpenMap])

  useEffect(() => {
    setActive(0)
  }, [items.length, scope, query])

  if (!open) return null

  const runItem = (item: PaletteItem) => {
    setOpen(false)
    item.run()
  }

  let lastSection = ''
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 p-4 pt-24" role="dialog" aria-modal="true" aria-label={t('palette.aria')} onClick={() => setOpen(false)}>
      <div className="w-full max-w-xl overflow-hidden rounded-xl border border-line bg-panel shadow-2xl" data-global-search onClick={(e) => e.stopPropagation()}>
        <input
          ref={inputRef}
          className="w-full border-b border-line bg-panel px-4 py-3 text-base outline-none"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('palette.searchPlaceholder')}
          aria-label={t('palette.searchAria')}
          data-global-search-input
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault()
              setActive((a) => Math.min(a + 1, items.length - 1))
            } else if (e.key === 'ArrowUp') {
              e.preventDefault()
              setActive((a) => Math.max(a - 1, 0))
            } else if (e.key === 'Enter' && items[active]) {
              runItem(items[active])
            } else if (e.key === 'Escape') {
              setOpen(false)
            }
          }}
        />
        <div className="flex flex-wrap gap-1.5 border-b border-line px-3 py-2" aria-label={t('palette.searchAria')}>
          {SCOPES.map((itemScope) => (
            <button
              key={itemScope}
              aria-pressed={scope === itemScope}
              data-search-scope={itemScope}
              className={`rounded-full px-2.5 py-1 text-xs ${scope === itemScope ? 'bg-accent font-medium text-accent-ink' : 'bg-raised text-muted hover:text-ink'}`}
              onClick={() => { setScope(itemScope); inputRef.current?.focus() }}
            >
              {t(`palette.scope.${itemScope}`)}
            </button>
          ))}
        </div>
        <ul className="max-h-96 overflow-auto p-2">
          {items.length === 0 && <li className="px-3 py-3 text-sm text-muted">{t('palette.noResults')}</li>}
          {items.map((item, i) => {
            const header = item.section !== lastSection ? item.section : null
            lastSection = item.section
            return (
              <li key={item.key}>
                {header && <p className="px-3 pb-1 pt-2 text-xs font-medium uppercase tracking-wide text-muted">{header}</p>}
                <button
                  className={`flex w-full items-center justify-between gap-3 rounded px-3 py-2 text-left text-sm ${i === active ? 'bg-raised' : ''}`}
                  data-search-result={item.scope}
                  onClick={() => runItem(item)}
                  onMouseEnter={() => setActive(i)}
                >
                  <span className="min-w-0 truncate">{item.label}</span>
                  {item.hint && <span className="shrink-0 text-xs text-muted">{item.hint}</span>}
                </button>
              </li>
            )
          })}
        </ul>
        <p className="border-t border-line px-4 py-2 text-xs text-muted">{t('palette.footer')}</p>
      </div>
    </div>
  )
}

export function useCommandPaletteShortcut() {
  const setOpen = useUi((s) => s.setPaletteOpen)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // No modo foco da escrita (0.6.18) a busca não abre por cima.
      if (useUi.getState().writingFocus) return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setOpen(!useUi.getState().paletteOpen)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [setOpen])
}
