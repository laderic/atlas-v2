import { useEffect, useState } from 'react'
import { useUi } from './store/ui'
import { useWorkspace } from './store/workspace'
import { BoardView } from './components/BoardView'
import { CardEditor } from './components/CardEditor'
import { CardList } from './components/CardList'
import { CharacterSheetsView } from './components/CharacterSheetsView'
import { CommandPalette, useCommandPaletteShortcut } from './components/CommandPalette'
import { Gallery } from './components/Gallery'
import { IconNav, type NavSection } from './components/IconNav'
import { Import } from './components/Import'
import { MediaLibrary } from './components/MediaLibrary'
import { MapsView } from './components/MapsView'
import { Pomodoro } from './components/Pomodoro'
import { QuestsView } from './components/QuestsView'
import { SettingsView } from './components/SettingsView'
import { TagsView } from './components/TagsView'
import { TimelineView } from './components/TimelineView'
import { WikiView } from './components/WikiView'
import { WorldBanner } from './components/WorldBanner'
import { WorldHome } from './components/WorldHome'
import { WritingView } from './components/WritingView'
import './styles/globals.css'

export default function App() {
  const { worlds, loaded, loadError, load, createWorld, activeWorldId, setActiveWorld, selectedCardId, selectCard, worldDataError, loadWorldData, setTagFilter } = useWorkspace()
  const toast = useUi((s) => s.toast)
  const clearToast = useUi((s) => s.clearToast)
  const setPaletteOpen = useUi((s) => s.setPaletteOpen)
  const [newWorldName, setNewWorldName] = useState('')
  const [newWorldError, setNewWorldError] = useState<string | null>(null)
  // Seção da barra de ícones (0.2.1, ampliada na 0.2.2): Mundos, Cards,
  // Mapas, Linha do tempo, Quadro, Escrever livros, Eventos, Wiki, Tags,
  // Pomodoro, Galeria e Biblioteca funcionam; o resto é "Em breve".
  const [section, setSection] = useState<NavSection>('mundos')
  // Tag selecionada na tela de Tags (0.2.4): clicar numa tag em qualquer
  // lugar leva para a tela de Tags com ela selecionada.
  const [selectedTag, setSelectedTag] = useState<string | null>(null)
  // Ficha a abrir na seção Fichas (0.4.2): "Abrir ficha" no card ou a
  // cópia recém-criada por "Escolher ficha".
  const [openSheetId, setOpenSheetId] = useState<string | null>(null)

  useCommandPaletteShortcut()

  useEffect(() => {
    void load()
  }, [load])

  // Aviso da abertura (Fase 4, 0.5.0): se a pasta de dados escolhida sumiu,
  // o app voltou para a padrão — avisa uma vez por abertura.
  useEffect(() => {
    if (!loaded) return
    void window.atlas.dataDir.get().then((result) => {
      if (result.ok && result.data.notice) useUi.getState().showToast(result.data.notice)
    }).catch(() => undefined)
  }, [loaded])

  // Primeiro mundo vira o ativo automaticamente.
  useEffect(() => {
    if (loaded && !activeWorldId && worlds.length > 0) setActiveWorld(worlds[0].id)
  }, [loaded, activeWorldId, worlds, setActiveWorld])

  const activeWorld = worlds.find((w) => w.id === activeWorldId) ?? null
  const selectedCard = useWorkspace((s) => s.cards.find((c) => c.id === s.selectedCardId)) ?? null

  // Tema do mundo ativo (dark/light/parchment) vira o tema do app.
  useEffect(() => {
    document.documentElement.dataset.theme = activeWorld?.theme ?? 'dark'
  }, [activeWorld?.theme])

  if (!loaded) {
    return (
      <div className="flex h-full items-center justify-center bg-bg text-ink">
        <p className="text-muted">Carregando…</p>
      </div>
    )
  }

  // Tela de erro global (revisão, item 5): nunca tela vazia silenciosa.
  if (loadError) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 bg-bg p-6 text-center text-ink">
        <h1 className="font-serif text-2xl">Não foi possível abrir o Atlas</h1>
        <p className="text-muted">{loadError}</p>
        <button className="rounded bg-accent px-5 py-2.5 font-medium text-accent-ink" onClick={() => void load()}>
          Tentar de novo
        </button>
      </div>
    )
  }

  return (
    <div className="flex h-full bg-bg text-ink">
      <IconNav section={section} onSelect={setSection} />
      {section === 'mundos' && (
      <aside className="flex w-64 shrink-0 flex-col gap-3 border-r border-line bg-panel p-4">
        <h1 className="font-serif text-2xl">Atlas</h1>
        <p className="text-xs text-muted">Fase 2 — mapas e canvas (0.3.0)</p>
        <form
          className="flex gap-2"
          onSubmit={async (e) => {
            e.preventDefault()
            if (!newWorldName.trim()) return
            try {
              const world = await createWorld(newWorldName)
              setActiveWorld(world.id)
              setNewWorldName('')
              setNewWorldError(null)
            } catch (err) {
              setNewWorldError(err instanceof Error ? err.message : String(err))
            }
          }}
        >
          <input
            className="min-w-0 flex-1 rounded bg-raised px-3 py-2 text-ink outline-none"
            value={newWorldName}
            onChange={(e) => setNewWorldName(e.target.value)}
            placeholder="Novo mundo…"
            aria-label="Nome do novo mundo"
          />
          <button className="rounded bg-accent px-3 py-2 text-accent-ink" type="submit" aria-label="Criar mundo">
            +
          </button>
        </form>
        {newWorldError && <p className="text-xs text-danger">{newWorldError}</p>}
        <nav className="flex flex-col gap-1" aria-label="Mundos">
          {worlds.map((world) => (
            <button
              key={world.id}
              className={`rounded px-3 py-2 text-left ${world.id === activeWorld?.id ? 'bg-raised font-medium' : 'hover:bg-raised'}`}
              onClick={() => setActiveWorld(world.id)}
            >
              {world.name}
            </button>
          ))}
          {worlds.length === 0 && <p className="text-sm text-muted">Nenhum mundo ainda.</p>}
        </nav>
        <div className="mt-auto flex flex-col gap-2">
          <button
            className="w-full rounded border border-line px-3 py-2 text-sm"
            onClick={() => setPaletteOpen(true)}
          >
            Comandos… (Ctrl+K)
          </button>
          <button
            className="w-full rounded border border-line px-3 py-2 text-sm"
            onClick={async () => {
              const result = await window.atlas.backup.now()
              if (result.ok) useUi.getState().showToast(`Backup automático feito em ${result.data.path}`)
              else useUi.getState().showToast(`Backup falhou: ${result.error.message}`)
            }}
          >
            Fazer backup agora
          </button>
        </div>
      </aside>
      )}

      <main className="flex min-w-0 flex-1 flex-col gap-4 overflow-auto p-6">
        {section === 'cards' && activeWorld && (
          <div className="flex items-center gap-2">
            <label className="text-sm text-muted" htmlFor="world-select">
              Mundo
            </label>
            <select
              id="world-select"
              className="rounded bg-panel px-3 py-2 text-sm outline-none"
              value={activeWorld.id}
              onChange={(e) => setActiveWorld(e.target.value)}
            >
              {worlds.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </div>
        )}
        {activeWorld ? (
          <>
            {/* O banner do mundo não aparece na Biblioteca (0.2.6): ele
                ocupava ~180px e empurrava a linha da grade para baixo, de
                modo que a prévia da mídia selecionada não cabia na altura
                da janela e ficava cortada. Sem ele, a grade e a prévia
                ganham esse espaço. */}
            {section !== 'biblioteca' && <WorldBanner world={activeWorld} />}
            {worldDataError && (
              <div className="rounded-lg bg-raised p-4">
                <p className="text-danger">Não foi possível carregar os dados do mundo: {worldDataError}</p>
                <button
                  className="mt-2 rounded bg-accent px-4 py-2 text-accent-ink"
                  onClick={() => void loadWorldData(activeWorld.id)}
                >
                  Tentar de novo
                </button>
              </div>
            )}
            {section === 'galeria' ? (
              <Gallery
                onOpenCard={(id) => {
                  selectCard(id)
                  setSection('cards')
                }}
              />
            ) : section === 'timeline' ? (
              <TimelineView
                worldId={activeWorld.id}
                onOpenCard={(id) => {
                  selectCard(id)
                  setSection('cards')
                }}
              />
            ) : section === 'escrita' ? (
              <WritingView
                worldId={activeWorld.id}
                onOpenCard={(id) => {
                  selectCard(id)
                  setSection('cards')
                }}
                onOpenTag={(tag) => {
                  setSelectedTag(tag)
                  setSection('tags')
                }}
              />
            ) : section === 'fichas' ? (
              <CharacterSheetsView worldId={activeWorld.id} openSheetId={openSheetId} />
            ) : section === 'eventos' ? (
              <QuestsView
                worldId={activeWorld.id}
                onOpenCard={(id) => {
                  selectCard(id)
                  setSection('cards')
                }}
              />
            ) : section === 'wiki' ? (
              <WikiView
                onOpenCard={(id) => {
                  selectCard(id)
                  setSection('cards')
                }}
              />
            ) : section === 'mapas' ? (
              <MapsView
                worldId={activeWorld.id}
                onOpenCard={(id) => {
                  selectCard(id)
                  setSection('cards')
                }}
              />
            ) : section === 'quadros' ? (
              <BoardView
                worldId={activeWorld.id}
                onOpenCard={(id) => {
                  selectCard(id)
                  setSection('cards')
                }}
              />
            ) : section === 'biblioteca' ? (
              <MediaLibrary />
            ) : section === 'pomodoro' ? (
              <Pomodoro />
            ) : section === 'tags' ? (
              <TagsView
                selectedTag={selectedTag}
                onOpenTag={(tag) => {
                  setTagFilter(tag)
                  setSection('cards')
                }}
              />
            ) : section === 'importar' ? (
              <Import />
            ) : section === 'configuracoes' ? (
              <SettingsView />
            ) : (
              <div className="flex min-h-0 flex-1 gap-4">
                <section className="flex w-[380px] shrink-0 flex-col" aria-label="Cards do mundo">
                  <CardList />
                </section>
                <section className="flex min-w-0 flex-1 flex-col rounded-xl border border-line bg-panel p-5" aria-label="Detalhes">
                  {selectedCard ? (
                    <CardEditor
                      key={selectedCard.id}
                      card={selectedCard}
                      onClose={() => selectCard(null)}
                      onOpenCard={(id) => selectCard(id)}
                      onOpenSheet={(sheetId) => {
                        setOpenSheetId(sheetId)
                        setSection('fichas')
                      }}
                      onOpenTag={(tag) => {
                        // Clicar numa tag (na leitura ou nos chips) vai
                        // para a tela de Tags com ela selecionada (0.2.4).
                        setSelectedTag(tag)
                        setSection('tags')
                      }}
                    />
                  ) : (
                    <WorldHome world={activeWorld} onOpenCard={(id) => selectCard(id)} />
                  )}
                </section>
              </div>
            )}
          </>
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
            <h2 className="font-serif text-3xl">Crie seu primeiro mundo</h2>
            <p className="text-muted">Mundos e cards são o coração do Atlas — o resto chega nas próximas fases.</p>
          </div>
        )}
      </main>

      <CommandPalette />

      {toast && (
        <div className="fixed bottom-4 right-4 z-50 flex max-w-sm items-center gap-3 rounded-lg bg-raised px-4 py-3 shadow-lg" role="status">
          <span className="flex-1">{toast.message}</span>
          {toast.action && (
            <button
              className="shrink-0 rounded bg-accent px-3 py-1.5 text-sm font-medium text-accent-ink"
              onClick={() => {
                clearToast()
                toast.action!.onAction()
              }}
            >
              {toast.action.label}
            </button>
          )}
          <button className="shrink-0 text-muted" onClick={clearToast} aria-label="Fechar aviso">
            ×
          </button>
        </div>
      )}
    </div>
  )
}
