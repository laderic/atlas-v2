import { create } from 'zustand'
import type { Card, CardSummary, CardType, CardTypeInput, Folder, FolderInput, MediaItem, TagMeta, World } from '@atlas/core'
import { cardToSummary, countCardTags, mergeTagCounts, missingMediaIds } from '@atlas/core/browser'
import { safeCall } from '../lib/safeApi'
import { tNow } from './locale'
import { useUi } from './ui'

interface WorkspaceState {
  worlds: World[]
  loaded: boolean
  /** Erro de carregamento — nunca tela vazia silenciosa (revisão, item 5). */
  loadError: string | null
  load: () => Promise<void>
  createWorld: (name: string) => Promise<World>
  updateWorld: (id: string, patch: Partial<Pick<World, 'name' | 'description' | 'theme' | 'coverMediaId'>>) => Promise<World>
  removeWorld: (id: string) => Promise<void>

  activeWorldId: string | null
  setActiveWorld: (id: string | null) => void

  /** Dados do mundo ativo. */
  cardTypes: CardType[]
  folders: Folder[]
  /** Resumos leves (1.0.18, item 19): sem o texto inteiro. */
  cards: CardSummary[]
  tags: { tag: string; count: number }[]
  worldDataLoaded: boolean
  worldDataError: string | null
  loadWorldData: (worldId: string) => Promise<void>
  createCardType: (input: { name: string; icon?: string | null; color?: string | null; schema?: CardTypeInput['schema'] }) => Promise<CardType>
  updateCardType: (id: string, patch: Partial<CardTypeInput>) => Promise<CardType>
  removeCardType: (id: string) => Promise<void>
  createFolder: (name: string, parentId?: string | null) => Promise<Folder>
  removeFolder: (id: string) => Promise<void>
  /** Sobe ou desce uma pasta dentro do mesmo nível (0.2.3). */
  moveFolder: (id: string, direction: 'up' | 'down') => Promise<void>
  /** Descrições das tags do mundo ativo (0.2.3). */
  tagMeta: TagMeta[]
  loadTagMeta: (worldId: string) => Promise<void>
  setTagDescription: (tag: string, description: string) => Promise<void>
  /** Cria uma tag nova sozinha, sem card ainda (1.0.7, botão "+ Tag"). */
  createTag: (name: string, description: string) => Promise<TagMeta>
  createCard: (input: { title: string; typeId?: string | null; folderId?: string | null }) => Promise<Card>
  /** Exclui e oferece desfazer no toast (undo por id estável). */
  removeCard: (id: string) => Promise<void>
  restoreCard: () => Promise<void>
  /** Atualização otimista da cópia local (o autosave do editor grava no banco). */
  patchCardLocal: (id: string, patch: Partial<Card> & Partial<CardSummary>) => void

  /** Biblioteca de mídia do mundo ativo (0.2.2). */
  media: MediaItem[]
  loadMedia: (worldId: string) => Promise<void>
  removeMediaItem: (id: string) => Promise<void>
  addMediaItem: (item: MediaItem) => void
  /** Busca mídias por id e soma à lista do mundo (0.6.6). */
  ensureMediaItems: (ids: (string | null | undefined)[]) => Promise<void>
  /** Pastas da biblioteca de mídia (scope 'media', 0.2.3). */
  mediaFolders: Folder[]
  loadMediaFolders: (worldId: string) => Promise<void>
  createMediaFolder: (name: string) => Promise<Folder>
  moveMediaItem: (id: string, folderId: string | null) => Promise<void>
  /** Renomeia uma mídia da biblioteca — só o nome exibido (0.4.2). */
  renameMediaItem: (id: string, name: string) => Promise<void>

  selectedCardId: string | null
  selectCard: (id: string | null) => void

  /** Busca e filtros dos Cards — um estado só para as cinco visões (1.0.10). */
  searchQuery: string
  setSearchQuery: (q: string) => void
  searchResults: CardSummary[] | null
  runSearch: (query: string) => Promise<void>
  typeFilter: string | null
  folderFilter: string | null
  tagFilter: string | null
  setTypeFilter: (id: string | null) => void
  setFolderFilter: (id: string | null) => void
  setTagFilter: (tag: string | null) => void
  /** Filtro Canon/Rascunho (0.6.1). */
  statusFilter: 'canon' | 'rascunho' | null
  setStatusFilter: (status: 'canon' | 'rascunho' | null) => void
  /** Limpa busca e filtros dos Cards de uma vez (1.0.10, item 10). */
  clearCardFilters: () => void
}

export const useWorkspace = create<WorkspaceState>()((set, get) => ({
  worlds: [],
  loaded: false,
  loadError: null,
  load: async () => {
    try {
      // Se o preload não carregou (ex.: quebrou no empacotamento), o erro
      // seria um `TypeError` críptico "reading 'worlds'" — diga o que é.
      if (typeof window.atlas === 'undefined') {
        throw new Error('ponte-app-ausente')
      }
      const worlds = await safeCall(tNow('home.worlds.loadError'), () => window.atlas.worlds.list())
      set({ worlds, loaded: true, loadError: null })
    } catch (err) {
      set({ loaded: true, loadError: err instanceof Error ? err.message : String(err) })
    }
  },
  createWorld: async (name) => {
    const world = await safeCall(tNow('home.worlds.createError'), () => window.atlas.worlds.create({ name }))
    set({ worlds: [world, ...get().worlds] })
    return world
  },
  updateWorld: async (id, patch) => {
    const world = await safeCall(tNow('home.worlds.updateError'), () => window.atlas.worlds.update(id, patch))
    set({ worlds: get().worlds.map((w) => (w.id === id ? world : w)) })
    return world
  },
  removeWorld: async (id) => {
    await safeCall(tNow('home.worlds.removeError'), () => window.atlas.worlds.remove(id))
    const worlds = get().worlds.filter((w) => w.id !== id)
    set({
      worlds,
      activeWorldId: get().activeWorldId === id ? (worlds[0]?.id ?? null) : get().activeWorldId,
      selectedCardId: null,
    })
  },

  activeWorldId: null,
  setActiveWorld: (id) => {
    if (id === get().activeWorldId) return
    set({ activeWorldId: id, selectedCardId: null, searchQuery: '', searchResults: null, typeFilter: null, folderFilter: null, tagFilter: null, statusFilter: null })
    if (id) void get().loadWorldData(id)
  },

  cardTypes: [],
  folders: [],
  cards: [],
  tags: [],
  worldDataLoaded: false,
  worldDataError: null,
  loadWorldData: async (worldId) => {
    set({ worldDataLoaded: false, worldDataError: null })
    try {
      const [cardTypes, folders, cards] = await Promise.all([
        safeCall(tNow('cards.error.cardTypesLoad'), () => window.atlas.cardTypes.list(worldId)),
        safeCall(tNow('cards.error.foldersLoad'), () => window.atlas.folders.list(worldId)),
        safeCall(tNow('cards.error.cardsLoad'), () => window.atlas.cards.list(worldId)),
      ])
      // Tags contam dos cards que acabaram de chegar (0.6.63, item
      // 15): antes abrir o mundo lia todos os cards duas vezes — uma
      // para a lista, outra só para contar tag. No modo jogador a
      // lista já vem filtrada, então a contagem também fica limpa.
      // As tags sozinhas (1.0.7) entram logo depois, no loadTagMeta.
      set({ cardTypes, folders, cards, tags: countCardTags(cards), tagMeta: [], worldDataLoaded: true })
      void get().loadMedia(worldId)
      void get().loadMediaFolders(worldId)
      void get().loadTagMeta(worldId)
    } catch (err) {
      set({ worldDataLoaded: true, worldDataError: err instanceof Error ? err.message : String(err) })
    }
  },
  createCardType: async (input) => {
    const worldId = get().activeWorldId
    if (!worldId) throw new Error('nenhum mundo ativo')
    const type = await safeCall(tNow('cards.error.cardTypeCreate'), () => window.atlas.cardTypes.create({ worldId, ...input }))
    set({ cardTypes: [...get().cardTypes, type].sort((a, b) => a.name.localeCompare(b.name)) })
    return type
  },
  updateCardType: async (id, patch) => {
    const type = await safeCall(tNow('cards.error.cardTypeUpdate'), () => window.atlas.cardTypes.update(id, patch))
    set({ cardTypes: get().cardTypes.map((t) => (t.id === id ? type : t)) })
    return type
  },
  removeCardType: async (id) => {
    await safeCall(tNow('cards.error.cardTypeRemove'), () => window.atlas.cardTypes.remove(id))
    set({
      cardTypes: get().cardTypes.filter((t) => t.id !== id),
      cards: get().cards.map((c) => (c.typeId === id ? { ...c, typeId: null } : c)),
      typeFilter: get().typeFilter === id ? null : get().typeFilter,
    })
  },
  createFolder: async (name, parentId) => {
    const worldId = get().activeWorldId
    if (!worldId) throw new Error('nenhum mundo ativo')
    const folder = await safeCall(tNow('cards.error.folderCreate'), () => window.atlas.folders.create({ worldId, name, parentId }))
    set({ folders: [...get().folders, folder] })
    return folder
  },
  removeFolder: async (id) => {
    await safeCall(tNow('cards.error.folderRemove'), () => window.atlas.folders.remove(id))
    set({
      folders: get().folders.filter((f) => f.id !== id),
      cards: get().cards.map((c) => (c.folderId === id ? { ...c, folderId: null } : c)),
      folderFilter: get().folderFilter === id ? null : get().folderFilter,
    })
  },
  moveFolder: async (id, direction) => {
    const updated = await safeCall(tNow('cards.error.folderMove'), () => window.atlas.folders.move(id, direction))
    set({ folders: get().folders.map((f) => (f.id === updated.id ? updated : f)) })
    // A ordem vem do `position`: recarrega para refletir a troca.
    const worldId = get().activeWorldId
    if (worldId) {
      const folders = await safeCall(tNow('cards.error.foldersLoad'), () => window.atlas.folders.list(worldId))
      set({ folders })
    }
  },
  tagMeta: [],
  loadTagMeta: async (worldId) => {
    try {
      const tagMeta = await safeCall(tNow('cards.error.tagMetaLoad'), () => window.atlas.cards.tagsMeta(worldId))
      if (get().activeWorldId !== worldId) return
      // Tag sozinha (criada pelo "+ Tag" ou com descrição) existe na
      // lista mesmo sem card usando (1.0.7): entra com 0. No modo
      // jogador o main já filtra as descrições, então nada vaza.
      set({ tagMeta, tags: mergeTagCounts(get().tags, tagMeta.map((m) => m.tag)) })
    } catch {
      set({ tagMeta: [] })
    }
  },
  setTagDescription: async (tag, description) => {
    const worldId = get().activeWorldId
    if (!worldId) throw new Error('nenhum mundo ativo')
    const meta = await safeCall(tNow('cards.error.tagDescriptionSave'), () =>
      window.atlas.cards.setTagDescription(worldId, tag, description),
    )
    set({
      tagMeta: [...get().tagMeta.filter((m) => m.tag !== meta.tag), meta],
      tags: mergeTagCounts(get().tags, [meta.tag]),
    })
  },
  createTag: async (name, description) => {
    const worldId = get().activeWorldId
    if (!worldId) throw new Error('nenhum mundo ativo')
    const meta = await safeCall(tNow('tags.createError'), () =>
      window.atlas.cards.createTag(worldId, name, description),
    )
    set({
      tagMeta: [...get().tagMeta.filter((m) => m.tag !== meta.tag), meta],
      tags: mergeTagCounts(get().tags, [meta.tag]),
    })
    return meta
  },
  createCard: async (input) => {
    const worldId = get().activeWorldId
    if (!worldId) throw new Error('nenhum mundo ativo')
    const card = await safeCall(tNow('cards.error.cardCreate'), () => window.atlas.cards.create({ worldId, ...input }))
    set({ cards: [cardToSummary(card), ...get().cards] })
    return card
  },
  removeCard: async (id) => {
    const card = get().cards.find((c) => c.id === id)
    await safeCall(tNow('cards.error.cardRemove'), () => window.atlas.cards.remove(id))
    set({
      cards: get().cards.filter((c) => c.id !== id),
      selectedCardId: get().selectedCardId === id ? null : get().selectedCardId,
    })
    useUi.getState().showToast(tNow('cards.deleted', { title: card?.title ?? '' }), {
      label: tNow('cards.deleted.undo'),
      onAction: () => void get().restoreCard(),
    })
  },
  restoreCard: async () => {
    const card = await safeCall(tNow('cards.error.cardRestore'), () => window.atlas.cards.restore())
    if (card) {
      set({ cards: [cardToSummary(card), ...get().cards] })
      get().selectCard(card.id)
    }
  },
  patchCardLocal: (id, patch) => {
    // A lista guarda resumo: patch com texto inteiro (editor salvando,
    // versão restaurada) vira trecho+tags aqui e o texto não fica
    // morando na lista (1.0.18, item 19).
    const { content, ...rest } = patch
    const summaryPatch: Partial<CardSummary> = content
      ? { ...rest, ...cardToSummary({ ...(get().cards.find((c) => c.id === id) as CardSummary), ...rest, content } as Card) }
      : rest
    set({ cards: get().cards.map((c) => (c.id === id ? { ...c, ...summaryPatch } : c)) })
  },

  media: [],
  loadMedia: async (worldId) => {
    try {
      const media = await safeCall(tNow('media.error.loadLibrary'), () => window.atlas.media.list(worldId))
      set({ media })
    } catch {
      set({ media: [] })
    }
  },
  removeMediaItem: async (id) => {
    await safeCall(tNow('media.error.remove'), () => window.atlas.media.remove(id))
    set({ media: get().media.filter((m) => m.id !== id) })
  },
  addMediaItem: (item) => {
    set({ media: [item, ...get().media.filter((m) => m.id !== item.id)] })
  },
  ensureMediaItems: async (ids) => {
    // A capa de um card pode apontar para uma mídia fora da lista do
    // mundo — importada por link antes da lista recarregar, ou gravada
    // com outro mundo — e sem ela o pin, os Destaques e a lista mostram
    // só a letra ou o ícone, embora a capa exista no banco (a tela do
    // card carrega por `media.get(id)` direto e sempre mostra). Buscar
    // por id aqui faz a foto aparecer em todo lugar, sem depender só
    // da lista filtrada por mundo. Mídia que não existe mais é só
    // ignorada — a capa continua sem foto, sem erro na tela.
    const missing = missingMediaIds(get().media, ids)
    if (missing.length === 0) return
    const found: MediaItem[] = []
    for (const id of missing) {
      try {
        const item = await safeCall(tNow('media.error.loadItem'), () => window.atlas.media.get(id))
        if (item) found.push(item)
      } catch {
        // Sem a mídia, a capa continua sem foto.
      }
    }
    if (found.length > 0) set({ media: [...found, ...get().media] })
  },
  mediaFolders: [],
  loadMediaFolders: async (worldId) => {
    try {
      const mediaFolders = await safeCall(tNow('media.error.loadFolders'), () =>
        window.atlas.folders.list(worldId, 'media'),
      )
      set({ mediaFolders })
    } catch {
      set({ mediaFolders: [] })
    }
  },
  createMediaFolder: async (name) => {
    const worldId = get().activeWorldId
    if (!worldId) throw new Error('nenhum mundo ativo')
    const folder = await safeCall(tNow('media.error.createFolder'), () =>
      window.atlas.folders.create({ worldId, name, scope: 'media' }),
    )
    set({ mediaFolders: [...get().mediaFolders, folder] })
    return folder
  },
  moveMediaItem: async (id, folderId) => {
    const updated = await safeCall(tNow('media.error.move'), () => window.atlas.media.move(id, folderId))
    set({ media: get().media.map((m) => (m.id === updated.id ? updated : m)) })
  },
  renameMediaItem: async (id, name) => {
    const updated = await safeCall(tNow('media.error.rename'), () => window.atlas.media.rename(id, name))
    set({ media: get().media.map((m) => (m.id === updated.id ? updated : m)) })
  },

  selectedCardId: null,
  selectCard: (id) => set({ selectedCardId: id }),

  searchQuery: '',
  setSearchQuery: (q) => {
    set({ searchQuery: q })
    if (!q.trim()) set({ searchResults: null })
  },
  searchResults: null,
  runSearch: async (query) => {
    const worldId = get().activeWorldId
    if (!worldId) return
    if (!query.trim()) {
      set({ searchResults: null })
      return
    }
    const results = await safeCall(tNow('cards.error.search'), () => window.atlas.cards.search(worldId, query))
    // Só aplica se a busca ainda for a atual (evita resultado velho).
    if (get().searchQuery === query) set({ searchResults: results })
  },
  typeFilter: null,
  folderFilter: null,
  tagFilter: null,
  setTypeFilter: (id) => set({ typeFilter: id }),
  setFolderFilter: (id) => set({ folderFilter: id }),
  setTagFilter: (tag) => set({ tagFilter: tag }),
  statusFilter: null,
  setStatusFilter: (status) => set({ statusFilter: status }),
  clearCardFilters: () => set({ searchQuery: '', searchResults: null, typeFilter: null, folderFilter: null, tagFilter: null, statusFilter: null }),
}))
