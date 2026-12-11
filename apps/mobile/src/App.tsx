import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { App as CapacitorApp } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import {
  createWorld,
  getAppSetting,
  isLocale,
  setAppSetting,
  translate,
  type Locale,
} from '@atlas/core'
import { openAtlasDb, type AtlasDb } from './db/atlasDb'
import { AppContext, errorMessage, type AppState, type Route } from './lib/appContext'
import { importWorldZip, NotWorldSaveError } from './lib/transfer'
import { Sheet, SheetAction } from './components/ui'
import { ErrorBoundary } from './components/ErrorBoundary'
import { WorldsScreen } from './screens/WorldsScreen'
import { WorldScreen } from './screens/WorldScreen'
import { CardScreen } from './screens/CardScreen'
import { SearchScreen } from './screens/SearchScreen'
import { MoreScreen } from './screens/MoreScreen'
import { TimelineScreen } from './screens/TimelineScreen'
import { BooksScreen, BookScreen } from './screens/BooksScreen'
import { ChapterScreen } from './screens/ChapterScreen'
import { BoardScreen, BoardsScreen } from './screens/BoardsScreen'
import { MapScreen, MapsScreen } from './screens/MapsScreen'
import { MediaScreen } from './screens/MediaScreen'
import { CalendarScreen } from './screens/CalendarScreen'

type BootState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; atlas: AtlasDb; locale: Locale }

export function App() {
  const [boot, setBoot] = useState<BootState>({ status: 'loading' })
  const [route, setRoute] = useState<Route>({ name: 'worlds' })
  const [rev, setRev] = useState(0)
  const [toast, setToast] = useState<string | null>(null)
  const [createWorldOpen, setCreateWorldOpen] = useState(false)
  const [newWorldName, setNewWorldName] = useState('')
  const [newWorldDescription, setNewWorldDescription] = useState('')
  const fileInputRef = useRef<HTMLInputElement>(null)
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const routeRef = useRef(route)
  routeRef.current = route
  const atlasRef = useRef<AtlasDb | null>(null)
  atlasRef.current = boot.status === 'ready' ? boot.atlas : null

  useEffect(() => {
    let alive = true
    openAtlasDb()
      .then((atlas) => {
        if (!alive) return
        const saved = getAppSetting(atlas.db, 'locale')
        setBoot({ status: 'ready', atlas, locale: isLocale(saved) ? saved : 'pt-BR' })
      })
      .catch((err) => {
        console.error('Atlas: falha ao abrir o banco', err)
        if (alive) setBoot({ status: 'error' })
      })
    return () => {
      alive = false
    }
  }, [])

  const showToast = useCallback((message: string) => {
    setToast(message)
    if (toastTimer.current) clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(null), 3600)
  }, [])

  // Erro fora de renderização (promessa rejeitada, clique) não pode
  // derrubar o app em silêncio: registra e avisa, sem fechar nada.
  useEffect(() => {
    const onError = (event: ErrorEvent) => {
      console.error('Atlas: erro não tratado', event.error ?? event.message)
    }
    const onRejection = (event: PromiseRejectionEvent) => {
      console.error('Atlas: promessa rejeitada', event.reason)
      event.preventDefault()
      if (atlasRef.current) {
        const saved = getAppSetting(atlasRef.current.db, 'locale')
        showToast(translate(isLocale(saved) ? saved : 'pt-BR', 'mobile.error.generic'))
      }
    }
    window.addEventListener('error', onError)
    window.addEventListener('unhandledrejection', onRejection)
    return () => {
      window.removeEventListener('error', onError)
      window.removeEventListener('unhandledrejection', onRejection)
    }
  }, [showToast])

  // Botão voltar do Android: sobe um nível em vez de fechar o app.
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return
    const listener = CapacitorApp.addListener('backButton', () => {
      const current = routeRef.current
      if (current.name === 'card') setRoute({ name: 'world', worldId: current.worldId })
      else if (current.name === 'chapter')
        setRoute({ name: 'book', worldId: current.worldId, bookId: current.bookId })
      else if (current.name === 'book') setRoute({ name: 'books', worldId: current.worldId })
      else if (current.name === 'board')
        setRoute({ name: 'boards', worldId: current.worldId })
      else if (current.name === 'map')
        setRoute({ name: 'maps', worldId: current.worldId })
      else if (
        current.name === 'timeline' ||
        current.name === 'books' ||
        current.name === 'boards' ||
        current.name === 'maps' ||
        current.name === 'media' ||
        current.name === 'calendar'
      )
        setRoute({ name: 'world', worldId: current.worldId })
      else if (current.name === 'world') setRoute({ name: 'worlds' })
      else if (current.name === 'search' || current.name === 'more') {
        setRoute(current.worldId ? { name: 'world', worldId: current.worldId } : { name: 'worlds' })
      } else {
        // Grava o que estiver pendente antes de sair: o botão voltar
        // na tela inicial não pode levar a última mudança junto.
        void (atlasRef.current?.flush() ?? Promise.resolve()).finally(() =>
          CapacitorApp.exitApp(),
        )
      }
    })
    return () => {
      void listener.then((handle) => handle.remove())
    }
  }, [])

  const state = useMemo<AppState | null>(() => {
    if (boot.status !== 'ready') return null
    const { atlas, locale } = boot
    const t = (key: string, vars?: Record<string, string | number>) => translate(locale, key, vars)
    return {
      db: atlas.db,
      locale,
      t,
      route,
      navigate: setRoute,
      rev,
      changed: () => {
        atlas.scheduleSave()
        setRev((n) => n + 1)
      },
      persist: () => atlas.scheduleSave(),
      showToast,
      triggerImport: () => fileInputRef.current?.click(),
      openCreateWorld: () => setCreateWorldOpen(true),
      setLocale: (next: Locale) => {
        setAppSetting(atlas.db, 'locale', next)
        atlas.scheduleSave()
        setBoot({ status: 'ready', atlas, locale: next })
      },
    }
  }, [boot, route, rev, showToast])

  if (boot.status === 'loading') {
    return (
      <div className="app">
        <div className="center-state">
          <span className="big-initial">A</span>
          <p>{translate('pt-BR', 'mobile.loading')}</p>
        </div>
      </div>
    )
  }

  if (boot.status === 'error' || !state) {
    return (
      <div className="app">
        <div className="center-state">
          <span className="big-initial">A</span>
          <p>
            <strong>{translate('pt-BR', 'mobile.loadError')}</strong>
          </p>
          <p className="sheet-text">{translate('pt-BR', 'mobile.loadErrorHint')}</p>
        </div>
      </div>
    )
  }

  const { t, locale } = state
  const currentWorldId =
    route.name === 'world' ||
    route.name === 'card' ||
    route.name === 'timeline' ||
    route.name === 'boards' ||
    route.name === 'board' ||
    route.name === 'maps' ||
    route.name === 'map' ||
    route.name === 'books' ||
    route.name === 'book' ||
    route.name === 'chapter' ||
    route.name === 'media' ||
    route.name === 'calendar'
      ? route.worldId
      : route.name === 'search' || route.name === 'more'
        ? route.worldId
        : undefined
  const inWorld = Boolean(currentWorldId)

  const doCreateWorld = () => {
    const name = newWorldName.trim()
    if (!name) return
    try {
      const world = createWorld(state.db, {
        name,
        description: newWorldDescription.trim() || undefined,
        theme: 'parchment',
        locale,
      })
      setCreateWorldOpen(false)
      setNewWorldName('')
      setNewWorldDescription('')
      state.changed()
      setRoute({ name: 'world', worldId: world.id })
    } catch (err) {
      showToast(errorMessage(locale, err))
    }
  }

  const onImportFile = async (file: File) => {
    try {
      const bytes = new Uint8Array(await file.arrayBuffer())
      const result = await importWorldZip(state.db, bytes)
      state.changed()
      if (result.worldsSkipped > 0) {
        showToast(t('mobile.import.skipped'))
      } else {
        showToast(
          t('mobile.import.done', { name: result.worldName, count: result.cardsImported }),
        )
        if (result.worldId) setRoute({ name: 'world', worldId: result.worldId })
      }
    } catch (err) {
      if (err instanceof NotWorldSaveError) {
        showToast(t('mobile.import.notWorld'))
      } else {
        showToast(t('mobile.import.failed', { error: errorMessage(locale, err) }))
      }
    }
  }

  const navItems = inWorld
    ? [
        { key: 'worlds', icon: '◎', label: t('mobile.nav.worlds'), active: false, go: () => setRoute({ name: 'worlds' }) },
        {
          key: 'cards',
          icon: '▤',
          label: t('mobile.nav.cards'),
          active: route.name === 'world' || route.name === 'card',
          go: () => currentWorldId && setRoute({ name: 'world', worldId: currentWorldId }),
        },
        {
          key: 'search',
          icon: '⌕',
          label: t('mobile.nav.search'),
          active: route.name === 'search',
          go: () => setRoute({ name: 'search', worldId: currentWorldId }),
        },
        {
          key: 'more',
          icon: '☰',
          label: t('mobile.nav.more'),
          active:
            route.name === 'more' ||
            route.name === 'timeline' ||
            route.name === 'boards' ||
            route.name === 'board' ||
            route.name === 'maps' ||
            route.name === 'map' ||
            route.name === 'books' ||
            route.name === 'book' ||
            route.name === 'chapter' ||
            route.name === 'media' ||
            route.name === 'calendar',
          go: () => setRoute({ name: 'more', worldId: currentWorldId }),
        },
      ]
    : [
        {
          key: 'worlds',
          icon: '◎',
          label: t('mobile.nav.worlds'),
          active: route.name === 'worlds',
          go: () => setRoute({ name: 'worlds' }),
        },
        {
          key: 'search',
          icon: '⌕',
          label: t('mobile.nav.search'),
          active: route.name === 'search',
          go: () => setRoute({ name: 'search' }),
        },
        {
          key: 'new',
          icon: '+',
          label: t('mobile.nav.new'),
          active: false,
          go: () => setCreateWorldOpen(true),
        },
        {
          key: 'more',
          icon: '☰',
          label: t('mobile.nav.more'),
          active: route.name === 'more',
          go: () => setRoute({ name: 'more' }),
        },
      ]

  return (
    <AppContext.Provider value={state}>
      <div className="app">
        <ErrorBoundary
          key={JSON.stringify(route)}
          title={t('mobile.error.title')}
          hint={t('mobile.error.hint')}
          backLabel={t('mobile.error.back')}
          onBack={() => setRoute({ name: 'worlds' })}
        >
        {route.name === 'worlds' ? <WorldsScreen /> : null}
        {route.name === 'world' ? (
          <WorldScreen
            key={`${route.worldId}-${route.tag ?? ''}`}
            worldId={route.worldId}
            initialTag={route.tag}
          />
        ) : null}
        {route.name === 'card' ? (
          <CardScreen
            key={`${route.cardId}-${route.edit ? 'edit' : 'view'}`}
            worldId={route.worldId}
            cardId={route.cardId}
            initialEdit={route.edit}
          />
        ) : null}
        {route.name === 'search' ? <SearchScreen worldId={route.worldId} /> : null}
        {route.name === 'more' ? <MoreScreen worldId={route.worldId} /> : null}
        {route.name === 'timeline' ? (
          <TimelineScreen key={route.worldId} worldId={route.worldId} />
        ) : null}
        {route.name === 'boards' ? <BoardsScreen key={route.worldId} worldId={route.worldId} /> : null}
        {route.name === 'board' ? (
          <BoardScreen key={route.boardId} worldId={route.worldId} boardId={route.boardId} />
        ) : null}
        {route.name === 'maps' ? <MapsScreen key={route.worldId} worldId={route.worldId} /> : null}
        {route.name === 'map' ? (
          <MapScreen key={route.mapId} worldId={route.worldId} mapId={route.mapId} />
        ) : null}
        {route.name === 'books' ? <BooksScreen key={route.worldId} worldId={route.worldId} /> : null}
        {route.name === 'book' ? (
          <BookScreen key={route.bookId} worldId={route.worldId} bookId={route.bookId} />
        ) : null}
        {route.name === 'media' ? <MediaScreen key={route.worldId} worldId={route.worldId} /> : null}
        {route.name === 'calendar' ? (
          <CalendarScreen key={route.worldId} worldId={route.worldId} />
        ) : null}
        {route.name === 'chapter' ? (
          <ChapterScreen
            key={route.chapterId}
            worldId={route.worldId}
            bookId={route.bookId}
            chapterId={route.chapterId}
          />
        ) : null}
        </ErrorBoundary>

        <nav className="bottom-nav" aria-label="Atlas">
          {navItems.map((item) => (
            <button
              key={item.key}
              type="button"
              className={item.active ? 'nav-active' : ''}
              onClick={item.go}
            >
              <span className="nav-icon" aria-hidden="true">
                {item.icon}
              </span>
              {item.label}
            </button>
          ))}
        </nav>

        {toast ? (
          <div className="toast" role="status">
            {toast}
          </div>
        ) : null}

        <input
          ref={fileInputRef}
          type="file"
          accept=".zip,application/zip"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (file) void onImportFile(file)
          }}
        />

        {createWorldOpen ? (
          <Sheet title={t('mobile.createWorld.title')} onClose={() => setCreateWorldOpen(false)}>
            <label className="field">
              <span className="field-label">{t('mobile.createWorld.name')}</span>
              <input
                className="text-input"
                value={newWorldName}
                onChange={(e) => setNewWorldName(e.target.value)}
                placeholder={t('mobile.createWorld.namePlaceholder')}
                autoFocus
                enterKeyHint="next"
              />
            </label>
            <label className="field">
              <span className="field-label">{t('mobile.createWorld.description')}</span>
              <input
                className="text-input"
                value={newWorldDescription}
                onChange={(e) => setNewWorldDescription(e.target.value)}
                enterKeyHint="done"
                onKeyDown={(e) => {
                  if (e.key === 'Enter') doCreateWorld()
                }}
              />
            </label>
            <div className="btn-stack">
              <button type="button" className="btn" disabled={!newWorldName.trim()} onClick={doCreateWorld}>
                {t('mobile.createWorld.create')}
              </button>
            </div>
            <div style={{ marginTop: 14 }}>
              <SheetAction
                icon="⤓"
                label={t('mobile.createWorld.import')}
                hint={t('mobile.createWorld.importHint')}
                onClick={() => {
                  setCreateWorldOpen(false)
                  fileInputRef.current?.click()
                }}
              />
            </div>
          </Sheet>
        ) : null}
      </div>
    </AppContext.Provider>
  )
}
