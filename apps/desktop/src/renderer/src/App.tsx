import { useCallback, useEffect, useRef, useState } from 'react'
import { translateError } from '@atlas/core/locales'
import { gameTableTabForSection } from '@atlas/core/browser'
import type { Card, GameTableTab } from '@atlas/core'
import { useUi } from './store/ui'
import { tNow, useLocale, useT } from './store/locale'
import { usePomodoro } from './store/pomodoro'
import { useDice } from './store/dice'
import { useAutoLink } from './store/autoLink'
import { useWorkspace } from './store/workspace'
import { usePlayer } from './store/player'
import { useLastOpened } from './store/lastOpened'
import type { LastOpened } from '@atlas/core/browser'
import { BoardView } from './components/BoardView'
import { CardEditor } from './components/CardEditor'
import { CardList } from './components/CardList'
import { CardsSection } from './components/CardViews'
import { CommandPalette, useCommandPaletteShortcut } from './components/CommandPalette'
import { DiceBall } from './components/DiceSystem'
import { IconNav, type NavSection, type OpenSection } from './components/IconNav'
import { LoadingState } from './components/LoadingState'
import { MapsView } from './components/MapsView'
import { MiniPomodoro } from './components/MiniPomodoro'
import { MesaView } from './components/MesaView'
import { RadioBar } from './components/RadioBar'
import { FilesSection, FocusSection, PortraitSection, SettingsSection, type FilesTab, type FocusTab, type PortraitTab, type SettingsTab } from './components/GroupedViews'
import { LanguageView } from './components/LanguageView'
import { TimelineView } from './components/TimelineView'
import { Tutorial } from './components/Tutorial'
import { WikiView } from './components/WikiView'
import { WorldBanner } from './components/WorldBanner'
import { WorldHome } from './components/WorldHome'
import { WritingView } from './components/WritingView'
import './styles/globals.css'

export default function App() {
  const t = useT()
  const locale = useLocale((s) => s.locale)
  const { worlds, loaded, loadError, load, createWorld, activeWorldId, setActiveWorld, selectedCardId, selectCard, worldDataError, loadWorldData } = useWorkspace()
  const toast = useUi((s) => s.toast)
  const clearToast = useUi((s) => s.clearToast)
  const setPaletteOpen = useUi((s) => s.setPaletteOpen)
  const startTutorial = useUi((s) => s.startTutorial)
  const tutorialChecked = useRef(false)
  const [newWorldName, setNewWorldName] = useState('')
  const [newWorldError, setNewWorldError] = useState<string | null>(null)
  // Seção da barra de ícones (0.2.1, ampliada na 0.2.2): Mundos, Cards,
  // Mapas, Linha do tempo, Quadro, Escrever livros, Eventos, Wiki, Tags,
  // Pomodoro, Galeria e Biblioteca funcionam; o resto é "Em breve".
  const [section, setSection] = useState<NavSection>('mundos')
  // Subaba interna da Mesa (0.6.46): Combate, Tela do mestre, Dados e
  // geradores, Missões e sessões e Fichas moram nela — atalho interno
  // ('mesa:dados', 'mesa:fichas', 'mesa:missoes' ou as seções antigas
  // 'dados'/'fichas'/'eventos') abre a Mesa já na subaba certa.
  const [mesaTab, setMesaTab] = useState<GameTableTab>('combate')
  const [openTagsSignal, setOpenTagsSignal] = useState(0)
  // Sub-aba de Configurações (1.0.2): Geral | Dados e backup | Sobre
  // e novidades. Atalhos antigos ('importar', 'sobre') abrem a
  // sub-aba certa, como os da Mesa.
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('geral')
  const [focusTab, setFocusTab] = useState<FocusTab>('pomodoro')
  const [portraitTab, setPortraitTab] = useState<PortraitTab>('geral')
  const [filesTab, setFilesTab] = useState<FilesTab>('midia')
  // useCallback: identidade estável — quem depende dela (o tutorial)
  // não pode reiniciar a cada renderização do App (loop da 1.0.6).
  const openSection = useCallback((target: OpenSection | string) => {
    const tab = gameTableTabForSection(target)
    if (tab) {
      setMesaTab(tab)
      setSection('mesa')
      return
    }
    if (target === 'importar' || target === 'configuracoes:dados') {
      setSettingsTab('dados')
      setSection('configuracoes')
      return
    }
    if (target === 'sobre' || target === 'configuracoes:sobre') {
      setSettingsTab('sobre')
      setSection('configuracoes')
      return
    }
    if (target === 'pomodoro' || target === 'foco:pomodoro' || target === 'metas' || target === 'foco:metas' || target === 'radio' || target === 'foco:radio') {
      setFocusTab(target.replace('foco:', '') as FocusTab)
      setSection('foco')
      return
    }
    if (target === 'estatisticas' || target === 'retrato:geral' || target === 'revisao' || target === 'retrato:contradicoes' || target === 'retrato:familia') {
      setPortraitTab(target === 'estatisticas' || target === 'retrato:geral' ? 'geral' : target === 'retrato:familia' ? 'familia' : 'contradicoes')
      setSection('retrato')
      return
    }
    if (target === 'biblioteca' || target === 'arquivos:midia' || target === 'documentos' || target === 'arquivos:documentos') {
      setFilesTab(target === 'documentos' || target === 'arquivos:documentos' ? 'documentos' : 'midia')
      setSection('arquivos')
      return
    }
    if (target === 'tags' || target === 'cards:tags') {
      setOpenTagsSignal((n) => n + 1)
      setSection('cards')
      return
    }
    if (target === 'configuracoes:geral') {
      setSettingsTab('geral')
      setSection('configuracoes')
      return
    }
    setSection(target as NavSection)
  }, [])
  // Tag selecionada na tela de Tags (0.2.4): clicar numa tag em qualquer
  // lugar leva para a tela de Tags com ela selecionada.
  const [selectedTag, setSelectedTag] = useState<string | null>(null)
  const openTags = () => {
    setOpenTagsSignal((n) => n + 1)
    setSection('cards')
  }
  // Ficha a abrir na subaba Fichas da Mesa (0.4.2, Mesa na 0.6.46): "Abrir ficha" no card ou a
  // cópia recém-criada por "Escolher ficha".
  const [openSheetId, setOpenSheetId] = useState<string | null>(null)
  // Mapa a abrir na seção Mapas, vindo do "Abrir mapa" da home (0.6.0).
  const [focusMapId, setFocusMapId] = useState<string | null>(null)
  // Capítulo a abrir na Escrita, vindo do "Continuar de onde parou" (1.0.27).
  const [focusChapterId, setFocusChapterId] = useState<string | null>(null)
  // Livro a abrir na Escrita, vindo da prateleira da home (1.0.29). O
  // nonce faz clicar na mesma lombada de novo abrir o livro outra vez.
  const [focusBook, setFocusBook] = useState<{ id: string; nonce: number } | null>(null)
  const saveStatus = useUi((s) => s.saveStatus)
  // Modo foco da escrita (0.6.18): esconde o entorno todo — barra de
  // ícones, Rádio, banner, tutorial — menos o mini Pomodoro, que fica
  // discreto no cantinho dele (pedido do laderic). Nada é desmontado:
  // só some da vista, então Pomodoro/Rádio seguem tocando/contando e o
  // editor mantém cursor, rolagem e texto.
  const writingFocus = useUi((s) => s.writingFocus)
  // Modo jogador (0.6.28): faixa visível + botão na barra do topo.
  const playerWorldId = usePlayer((s) => s.worldId)
  const playerEpoch = usePlayer((s) => s.epoch)
  const setPlayerWorld = usePlayer((s) => s.setPlayerWorld)
  const playerMode = playerWorldId !== null
  const focusMode = writingFocus && section === 'escrita'

  // Idioma da interface (0.6.7): carrega a escolha guardada antes de
  // mostrar o app — sem ela, tudo nasce em português.
  const loadLocale = useLocale((s) => s.load)
  useEffect(() => {
    void loadLocale()
  }, [loadLocale])

  // Sistema de dados (0.6.24): ligado/desligado e posição da bolinha
  // vêm das configurações do app, como o idioma.
  const loadDice = useDice((s) => s.load)
  useEffect(() => {
    void loadDice()
  }, [loadDice])

  // Ligação automática de nomes/apelidos (0.6.48): ligada por padrão,
  // a escolha das Configurações vem das configurações do app.
  const loadAutoLink = useAutoLink((s) => s.load)
  useEffect(() => {
    void loadAutoLink()
  }, [loadAutoLink])

  // "Continuar de onde parou" (1.0.27): carrega o registro e anota
  // cada card aberto; capítulo e mapa anotam nas próprias telas.
  const loadLastOpened = useLastOpened((s) => s.load)
  useEffect(() => {
    void loadLastOpened()
  }, [loadLastOpened])

  // Prateleira "Seus livros" (1.0.29): lombada ou livro recém-criado
  // pelo "+" abre direto na Escrita, no primeiro capítulo dele.
  const openBook = (bookId: string) => {
    setFocusChapterId(null)
    setFocusBook((prev) => ({ id: bookId, nonce: (prev?.nonce ?? 0) + 1 }))
    setSection('escrita')
  }

  const openMap = (mapId: string) => {
    if (mapId) setFocusMapId(mapId)
    setSection('mapas')
  }

  useCommandPaletteShortcut()

  // Relógio do Pomodoro (0.6.2): o timer vive no store e o relógio de 1 s
  // começa com o app — trocar de seção não para o tempo.
  const startPomodoroTicker = usePomodoro((s) => s.startTicker)
  useEffect(() => {
    startPomodoroTicker()
  }, [startPomodoroTicker])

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

  // Lembrete de backup antigo (0.6.16): uma vez por abertura, se o
  // último backup automático tinha mais de 7 dias (ou nunca houve) e
  // já existem mundos. A ação abre o exportar save de sempre.
  const backupReminderChecked = useRef(false)
  useEffect(() => {
    if (!loaded || backupReminderChecked.current) return
    backupReminderChecked.current = true
    void window.atlas.backup
      .reminder()
      .then((result) => {
        if (!result.ok || !result.data.stale) return
        const message =
          result.data.daysSince === null
            ? tNow('settings.backupReminder.never')
            : tNow('settings.backupReminder.message', { days: result.data.daysSince })
        useUi.getState().showToast(message, {
          label: tNow('settings.backupReminder.action'),
          onAction: () => {
            void window.atlas.backup.exportDialog().then((exported) => {
              if (exported.ok && !exported.data.cancelled) {
                useUi.getState().showToast(tNow('import.exportedToast', { path: exported.data.path ?? '' }))
              }
            }).catch(() => undefined)
          },
        })
      })
      .catch(() => undefined)
  }, [loaded])

  // Atualização disponível (0.6.13): a verificação discreta da abertura
  // roda no processo principal; se houver versão nova, um aviso curto
  // leva para Configurações → Atualização. Nada baixa sem clique, e o
  // aviso aparece uma vez por versão nesta abertura — quem já está nas
  // Configurações vê o estado na própria seção, sem toast por cima.
  const sectionRef = useRef(section)
  sectionRef.current = section
  const updateToastedFor = useRef<string | null>(null)
  useEffect(() => {
    const announce = (status: string, version: string | null) => {
      if ((status !== 'available' && status !== 'downloaded') || !version) return
      if (updateToastedFor.current === version) return
      if (sectionRef.current === 'configuracoes') return
      updateToastedFor.current = version
      useUi.getState().showToast(tNow('settings.update.toastAvailable', { version }), {
        label: tNow('settings.update.toastAction'),
        onAction: () => setSection('configuracoes'),
      })
    }
    void window.atlas.updates
      .state()
      .then((result) => {
        if (result.ok) announce(result.data.status, result.data.availableVersion)
      })
      .catch(() => undefined)
    return window.atlas.updates.onChanged((state) => announce(state.status, state.availableVersion))
  }, [])

  // Primeiro mundo vira o ativo automaticamente.
  useEffect(() => {
    if (loaded && !activeWorldId && worlds.length > 0) setActiveWorld(worlds[0].id)
  }, [loaded, activeWorldId, worlds, setActiveWorld])

  const activeWorld = worlds.find((w) => w.id === activeWorldId) ?? null

  // Trocar de mundo sai do modo jogador: ele vale para UM mundo, e o
  // outro não pode aparecer sem filtro com a faixa ligada.
  useEffect(() => {
    if (playerWorldId && activeWorldId && playerWorldId !== activeWorldId) {
      void setPlayerWorld(null)
    }
  }, [playerWorldId, activeWorldId, setPlayerWorld])
  const selectedCard = useWorkspace((s) => s.cards.find((c) => c.id === s.selectedCardId)) ?? null
  const recordLastOpened = useLastOpened((s) => s.record)
  useEffect(() => {
    if (selectedCard && activeWorldId) recordLastOpened('card', activeWorldId, selectedCard.id, selectedCard.title)
  }, [selectedCard, activeWorldId, recordLastOpened])
  const openContinue = (entry: LastOpened) => {
    if (entry.kind === 'card') {
      selectCard(entry.id)
      setSection('cards')
    } else if (entry.kind === 'chapter') {
      setFocusBook(null)
      setFocusChapterId(entry.id)
      setSection('escrita')
    } else {
      openMap(entry.id)
    }
  }
  // A lista guarda resumo leve (1.0.18, item 19); o texto completo
  // só vem quando o card abre, pelo `cards.get` (filtrado na origem
  // no modo jogador). Enquanto busca, o painel mostra carregando —
  // nunca o editor com texto vazio ou de outro card.
  const [fullCard, setFullCard] = useState<Card | null>(null)
  useEffect(() => {
    if (!selectedCardId) {
      setFullCard(null)
      return
    }
    let alive = true
    window.atlas.cards
      .get(selectedCardId)
      .then((result) => {
        if (alive) setFullCard(result.ok ? result.data : null)
      })
      .catch(() => {
        if (alive) setFullCard(null)
      })
    return () => {
      alive = false
    }
  }, [selectedCardId])

  // Tema do mundo ativo (dark/light/parchment) vira o tema do app.
  useEffect(() => {
    document.documentElement.dataset.theme = activeWorld?.theme ?? 'dark'
  }, [activeWorld?.theme])

  // Tutorial guiado (0.6.1): na primeira abertura desta versão ele aparece
  // sozinho (com a opção de pular); depois de visto ou pulado, não aparece
  // sozinho de novo — a escolha fica guardada nas configurações do app.
  useEffect(() => {
    if (!loaded || !activeWorld || tutorialChecked.current) return
    tutorialChecked.current = true
    window.atlas.appSettings
      .get('tutorial.seen')
      .then((result) => {
        if (result.ok && result.data === null) startTutorial()
      })
      .catch(() => undefined)
  }, [loaded, activeWorld, startTutorial])

  // Lista de cards + editor ao lado: é a visão Lista da seção de
  // Cards (0.6.49) e também o que aparece em Mundos com um card aberto.
  // Sem card selecionado, o painel ao lado é só um convite para escolher
  // um card (0.6.51): a home do mundo (banner, mapa, Fixados, grafo)
  // fica só na seção Mundos — Cards é só cards, como na imagem que o
  // laderic aprovou. Dentro da seção Cards, o botão "+ Card" mora no
  // topo da seção (igual nas quatro visões, 1.0.1) e a Lista não o
  // repete; em Mundos, a Lista mostra o botão dela.
  const cardsSplit = (inCardsSection: boolean) =>
    activeWorld ? (
      <div className="flex min-h-0 flex-1 gap-4">
        <section className="flex w-[380px] shrink-0 flex-col" aria-label={t('home.cardsAria')}>
          <CardList hideCreateButton={inCardsSection} />
        </section>
      <section className="flex min-w-0 flex-1 flex-col rounded-xl border border-line bg-panel p-5" aria-label={t('home.detailsAria')}>
        {selectedCard && fullCard?.id === selectedCard.id ? (
          <CardEditor
            key={selectedCard.id}
            card={fullCard}
            onClose={() => selectCard(null)}
            onOpenCard={(id) => selectCard(id)}
            onOpenSheet={(sheetId) => {
              setOpenSheetId(sheetId)
              openSection('mesa:fichas')
            }}
            onOpenTag={(tag) => {
              // Clicar numa tag (na leitura ou nos chips) vai
              // para a tela de Tags com ela selecionada (0.2.4).
              setSelectedTag(tag)
              openTags()
            }}
          />
        ) : selectedCard ? (
          <LoadingState label={t('home.loading')} lines={4} />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
            <p className="font-serif text-2xl">{t('home.noCard.title')}</p>
            <p className="max-w-sm text-sm text-muted">{t('home.noCard.hint')}</p>
          </div>
        )}
      </section>
    </div>
  ) : null

  if (!loaded) {
    return (
      <div className="flex h-full items-center justify-center bg-bg p-6 text-ink">
        <div className="w-full max-w-sm">
          <div className="mb-4 flex items-center gap-3">
            <img src="atlas-icon.png" alt="" className="h-12 w-12 rounded-lg" />
            <span className="font-serif text-2xl">Atlas</span>
          </div>
          <LoadingState label={t('home.loading')} lines={3} />
        </div>
      </div>
    )
  }

  // Tela de erro global (revisão, item 5): nunca tela vazia silenciosa.
  if (loadError) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 bg-bg p-6 text-center text-ink">
        <h1 className="font-serif text-2xl">{t('home.loadError.title')}</h1>
        <p className="text-muted">{translateError(locale, loadError)}</p>
        <button className="rounded bg-accent px-5 py-2.5 font-medium text-accent-ink" onClick={() => void load()}>
          {t('common.retry')}
        </button>
      </div>
    )
  }

  return (
    <div className="flex h-full bg-bg text-ink">
      <div className={focusMode ? 'hidden' : 'contents'}>
        <IconNav
          section={section}
          onSelect={(next) => {
            // Mundos é a home do mundo (0.6.51): clicar nela fecha o
            // card aberto para a home aparecer, em vez da lista+editor.
            if (next === 'mundos') selectCard(null)
            setSection(next)
          }}
        />
      </div>
      {section === 'mundos' && (
      <aside className="flex w-64 shrink-0 flex-col gap-3 border-r border-line bg-panel p-4">
        <div className="flex items-center gap-3">
          <img src="atlas-icon.png" alt={t('home.logoAlt')} className="h-11 w-11 shrink-0 rounded-lg shadow-sm" />
          <div>
            <h1 className="font-serif text-2xl leading-none">Atlas</h1>
            <p className="mt-1 text-xs text-muted">{t('home.sidebar.subtitle')}</p>
          </div>
        </div>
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
            placeholder={t('home.newWorld.placeholder')}
            aria-label={t('home.newWorld.aria')}
          />
          <button className="rounded bg-accent px-3 py-2 text-accent-ink" type="submit" aria-label={t('home.newWorld.createAria')}>
            +
          </button>
        </form>
        {newWorldError && <p className="text-xs text-danger">{newWorldError}</p>}
        <nav className="flex flex-col gap-1" aria-label={t('nav.mundos')}>
          {worlds.map((world) => (
            <button
              key={world.id}
              className={`rounded px-3 py-2 text-left ${world.id === activeWorld?.id ? 'bg-raised font-medium' : 'hover:bg-raised'}`}
              onClick={() => setActiveWorld(world.id)}
            >
              {world.name}
            </button>
          ))}
          {worlds.length === 0 && <p className="text-sm text-muted">{t('home.noWorlds')}</p>}
        </nav>
        <div className="mt-auto flex flex-col gap-2">
          <button
            className="w-full rounded border border-line px-3 py-2 text-sm"
            onClick={() => setPaletteOpen(true)}
          >
            {t('home.commands')}
          </button>
          <button
            className="w-full rounded border border-line px-3 py-2 text-sm"
            onClick={async () => {
              const result = await window.atlas.backup.now()
              if (result.ok) useUi.getState().showToast(t('home.backupDone', { path: result.data.path }))
              else useUi.getState().showToast(t('home.backupFailed', { error: result.error.message }))
            }}
          >
            {t('home.backupNow')}
          </button>
        </div>
      </aside>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
      {/* Barra do topo (0.6.2, com o Rádio desde a 0.6.5): o mini Pomodoro
          de um lado e o mini player do Rádio do outro, no espaço que
          ficava vazio no meio — embaixo não ocupa mais nada. Os dois
          ficam visíveis em todas as telas e não se sobrepõem. */}
      <div
        className={
          focusMode
            ? 'flex shrink-0 items-center gap-3 px-4 py-2 opacity-70 transition-opacity hover:opacity-100'
            : 'flex shrink-0 items-center gap-3 border-b border-line bg-panel px-4 py-1.5'
        }
      >
        <MiniPomodoro onOpenSection={openSection} />
        {activeWorld && !focusMode && !playerMode && (
          <label className="flex min-w-0 items-center gap-2">
            <span className="hidden text-sm text-muted sm:inline">{t('home.worldLabel')}</span>
            <select
              id="world-select"
              aria-label={t('home.worldLabel')}
              className="max-w-[220px] truncate rounded bg-raised px-3 py-1.5 text-sm outline-none"
              value={activeWorld.id}
              onChange={(e) => setActiveWorld(e.target.value)}
            >
              {worlds.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <span className="min-w-0 flex-1" />
        {activeWorld && !focusMode && (
          <button
            className="shrink-0 rounded-full border border-line px-3 py-1 text-sm hover:bg-raised"
            data-global-search-button
            onClick={() => setPaletteOpen(true)}
          >
            {t('palette.searchButton')}
          </button>
        )}
        {activeWorld && !focusMode && !playerMode && (
          <button
            className="shrink-0 rounded-full border border-line px-3 py-1 text-sm hover:bg-raised"
            title={t('player.enter.title')}
            onClick={() => {
              // Aviso do mestre (ex.: monstro mandado para a iniciativa)
              // não pode ficar na tela ao ligar o modo jogador.
              clearToast()
              void setPlayerWorld(activeWorld.id)
            }}
          >
            {t('player.enter')}
          </button>
        )}
        <div className={focusMode ? 'hidden' : 'contents'}>
          <RadioBar onOpenSection={openSection} />
        </div>
      </div>
      {playerMode && !focusMode && (
        <div className="flex shrink-0 items-center gap-3 bg-accent px-4 py-2 text-sm font-medium text-accent-ink" role="status">
          <span className="min-w-0 flex-1">{t('player.banner')}</span>
          <button
            className="shrink-0 rounded-full bg-panel px-3 py-1 text-sm font-medium text-ink"
            onClick={() => void setPlayerWorld(null)}
          >
            {t('player.exit')}
          </button>
        </div>
      )}
      <main key={playerEpoch} className={focusMode ? 'flex min-w-0 flex-1 flex-col overflow-hidden' : 'flex min-w-0 flex-1 flex-col gap-4 overflow-auto p-6'}>
        {activeWorld ? (
          <>
            {/* Banner só na home do mundo (0.6.60): ele ocupava ~180px
                em 13 telas. Nas outras, o nome do mundo fica no seletor
                fixo da barra do topo. */}
            {section === 'mundos' && !selectedCard && (
              <div className={focusMode ? 'hidden' : 'contents'}>
                <WorldBanner world={activeWorld} />
              </div>
            )}
            {worldDataError && (
              <div className="rounded-lg bg-raised p-4">
                <p className="text-danger">{t('home.worldDataError', { error: worldDataError })}</p>
                <button
                  className="mt-2 rounded bg-accent px-4 py-2 text-accent-ink"
                  onClick={() => void loadWorldData(activeWorld.id)}
                >
                  {t('common.retry')}
                </button>
              </div>
            )}
            {section === 'timeline' ? (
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
                focusChapterId={focusChapterId}
                focusBook={focusBook}
                onOpenCard={(id) => {
                  selectCard(id)
                  setSection('cards')
                }}
                onOpenTag={(tag) => {
                  setSelectedTag(tag)
                  openTags()
                }}
              />
            ) : section === 'mesa' ? (
              <MesaView
                worldId={activeWorld.id}
                tab={mesaTab}
                onTabChange={setMesaTab}
                openSheetId={openSheetId}
                playerMode={playerMode}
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
            ) : section === 'retrato' ? (
              <PortraitSection
                worldId={activeWorld.id}
                tab={portraitTab}
                onTabChange={setPortraitTab}
                onOpenCard={(id) => {
                  selectCard(id)
                  setSection('cards')
                }}
                onOpenTag={(tag) => {
                  setSelectedTag(tag)
                  openTags()
                }}
              />
            ) : section === 'idiomas' ? (
              <LanguageView worldId={activeWorld.id} />
            ) : section === 'mapas' ? (
              <MapsView
                worldId={activeWorld.id}
                focusMapId={focusMapId}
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
            ) : section === 'arquivos' ? (
              <FilesSection
                worldId={activeWorld.id}
                tab={filesTab}
                onTabChange={setFilesTab}
                onOpenCard={(id) => {
                  selectCard(id)
                  setSection('cards')
                }}
                onOpenTag={(tag) => {
                  setSelectedTag(tag)
                  openTags()
                }}
              />
            ) : section === 'foco' ? (
              <FocusSection tab={focusTab} onTabChange={setFocusTab} onOpenSection={openSection} />
            ) : section === 'configuracoes' ? (
              <SettingsSection tab={settingsTab} onTabChange={setSettingsTab} />
            ) : section === 'mundos' && !selectedCard ? (
              /* Home do mundo como tela principal (0.6.0): na seção Mundos,
                 sem card selecionado, a home ocupa a largura toda — banner,
                 mapa em destaque, destaques, fixados e recentes. Na seção
                 Cards (ou com um card aberto), continua a lista ao lado. */
              <WorldHome
                world={activeWorld}
                onOpenCard={(id) => selectCard(id)}
                onOpenTag={(tag) => {
                  setSelectedTag(tag)
                  openTags()
                }}
                onOpenMap={openMap}
                onContinue={openContinue}
                onOpenBook={openBook}
              />
            ) : (
              section === 'cards' ? (
                <CardsSection selectedTag={selectedTag} openTagsSignal={openTagsSignal}>{cardsSplit(true)}</CardsSection>
              ) : (
                cardsSplit(false)
              )
            )}
          </>
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
            <h2 className="font-serif text-3xl">{t('home.empty.title')}</h2>
            <p className="text-muted">{t('home.empty.hint')}</p>
          </div>
        )}
      </main>
      </div>

      <div className={focusMode ? 'hidden' : 'contents'}>
        <Tutorial onOpenSection={openSection} />
      </div>

      <CommandPalette
        onOpenSection={openSection}
        onOpenCard={(id) => { selectCard(id); setSection('cards') }}
        onOpenTag={(tag) => { setSelectedTag(tag); openTags() }}
        onOpenMap={openMap}
      />

      {/* Bolinha flutuante dos dados (0.6.24): só com o sistema ligado
          e um mundo ativo (o histórico é do mundo). No modo foco da
          escrita ela some junto com o entorno. */}
      {activeWorld && !focusMode && <DiceBall worldId={activeWorld.id} />}

      {/* Status de salvamento sempre visível (0.6.0): o autosave do card
          e do capítulo espelha o estado aqui. */}
      {saveStatus.state !== 'idle' && (!focusMode || saveStatus.state === 'error') && (
        <div
          className={`fixed bottom-4 left-4 z-50 rounded-lg px-3 py-2 text-sm shadow-md ${
            saveStatus.state === 'error' ? 'bg-danger text-on-danger' : 'bg-raised text-ink'
          }`}
          role="status"
        >
          {saveStatus.state === 'saving'
            ? t('common.save.saving')
            : saveStatus.state === 'saved'
              ? t('common.save.savedAt', { time: new Date(saveStatus.at ?? Date.now()).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' }) })
              : t('common.save.error')}
        </div>
      )}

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
          <button className="shrink-0 text-muted" onClick={clearToast} aria-label={t('home.toast.close')}>
            ×
          </button>
        </div>
      )}
    </div>
  )
}
