import { create } from 'zustand'
import type { Card, CardType, CardTypeInput, Folder, FolderInput, MediaItem, TagMeta, World } from '@atlas/core'
import { missingMediaIds } from '@atlas/core/browser'
import { safeCall } from '../lib/safeApi'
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
  cards: Card[]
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
  createCard: (input: { title: string; typeId?: string | null; folderId?: string | null }) => Promise<Card>
  /** Exclui e oferece desfazer no toast (undo por id estável). */
  removeCard: (id: string) => Promise<void>
  restoreCard: () => Promise<void>
  /** Atualização otimista da cópia local (o autosave do editor grava no banco). */
  patchCardLocal: (id: string, patch: Partial<Card>) => void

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

  /** Busca e filtros da lista de cards. */
  searchQuery: string
  setSearchQuery: (q: string) => void
  searchResults: Card[] | null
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
        throw new Error('A ponte com o aplicativo não carregou (window.atlas está ausente). Reinstale o Atlas com o instalador mais recente.')
      }
      const worlds = await safeCall('Não foi possível carregar os mundos', () => window.atlas.worlds.list())
      set({ worlds, loaded: true, loadError: null })
    } catch (err) {
      set({ loaded: true, loadError: err instanceof Error ? err.message : String(err) })
    }
  },
  createWorld: async (name) => {
    const world = await safeCall('Não foi possível criar o mundo', () => window.atlas.worlds.create({ name }))
    set({ worlds: [world, ...get().worlds] })
    return world
  },
  updateWorld: async (id, patch) => {
    const world = await safeCall('Não foi possível atualizar o mundo', () => window.atlas.worlds.update(id, patch))
    set({ worlds: get().worlds.map((w) => (w.id === id ? world : w)) })
    return world
  },
  removeWorld: async (id) => {
    await safeCall('Não foi possível excluir o mundo', () => window.atlas.worlds.remove(id))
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
      const [cardTypes, folders, cards, tags] = await Promise.all([
        safeCall('Não foi possível carregar os tipos de card', () => window.atlas.cardTypes.list(worldId)),
        safeCall('Não foi possível carregar as pastas', () => window.atlas.folders.list(worldId)),
        safeCall('Não foi possível carregar os cards', () => window.atlas.cards.list(worldId)),
        safeCall('Não foi possível carregar as tags', () => window.atlas.cards.tags(worldId)),
      ])
      set({ cardTypes, folders, cards, tags, worldDataLoaded: true })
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
    const type = await safeCall('Não foi possível criar o tipo de card', () => window.atlas.cardTypes.create({ worldId, ...input }))
    set({ cardTypes: [...get().cardTypes, type].sort((a, b) => a.name.localeCompare(b.name)) })
    return type
  },
  updateCardType: async (id, patch) => {
    const type = await safeCall('Não foi possível atualizar o tipo de card', () => window.atlas.cardTypes.update(id, patch))
    set({ cardTypes: get().cardTypes.map((t) => (t.id === id ? type : t)) })
    return type
  },
  removeCardType: async (id) => {
    await safeCall('Não foi possível excluir o tipo de card', () => window.atlas.cardTypes.remove(id))
    set({
      cardTypes: get().cardTypes.filter((t) => t.id !== id),
      cards: get().cards.map((c) => (c.typeId === id ? { ...c, typeId: null } : c)),
      typeFilter: get().typeFilter === id ? null : get().typeFilter,
    })
  },
  createFolder: async (name, parentId) => {
    const worldId = get().activeWorldId
    if (!worldId) throw new Error('nenhum mundo ativo')
    const folder = await safeCall('Não foi possível criar a pasta', () => window.atlas.folders.create({ worldId, name, parentId }))
    set({ folders: [...get().folders, folder] })
    return folder
  },
  removeFolder: async (id) => {
    await safeCall('Não foi possível excluir a pasta', () => window.atlas.folders.remove(id))
    set({
      folders: get().folders.filter((f) => f.id !== id),
      cards: get().cards.map((c) => (c.folderId === id ? { ...c, folderId: null } : c)),
      folderFilter: get().folderFilter === id ? null : get().folderFilter,
    })
  },
  moveFolder: async (id, direction) => {
    const updated = await safeCall('Não foi possível mover a pasta', () => window.atlas.folders.move(id, direction))
    set({ folders: get().folders.map((f) => (f.id === updated.id ? updated : f)) })
    // A ordem vem do `position`: recarrega para refletir a troca.
    const worldId = get().activeWorldId
    if (worldId) {
      const folders = await safeCall('Não foi possível carregar as pastas', () => window.atlas.folders.list(worldId))
      set({ folders })
    }
  },
  tagMeta: [],
  loadTagMeta: async (worldId) => {
    try {
      const tagMeta = await safeCall('Não foi possível carregar as descrições das tags', () => window.atlas.cards.tagsMeta(worldId))
      set({ tagMeta })
    } catch {
      set({ tagMeta: [] })
    }
  },
  setTagDescription: async (tag, description) => {
    const worldId = get().activeWorldId
    if (!worldId) throw new Error('nenhum mundo ativo')
    const meta = await safeCall('Não foi possível salvar a descrição da tag', () =>
      window.atlas.cards.setTagDescription(worldId, tag, description),
    )
    set({ tagMeta: [...get().tagMeta.filter((m) => m.tag !== meta.tag), meta] })
  },
  createCard: async (input) => {
    const worldId = get().activeWorldId
    if (!worldId) throw new Error('nenhum mundo ativo')
    const card = await safeCall('Não foi possível criar o card', () => window.atlas.cards.create({ worldId, ...input }))
    set({ cards: [card, ...get().cards] })
    return card
  },
  removeCard: async (id) => {
    const card = get().cards.find((c) => c.id === id)
    await safeCall('Não foi possível excluir o card', () => window.atlas.cards.remove(id))
    set({
      cards: get().cards.filter((c) => c.id !== id),
      selectedCardId: get().selectedCardId === id ? null : get().selectedCardId,
    })
    useUi.getState().showToast(`Card "${card?.title ?? ''}" excluído`, {
      label: 'Desfazer',
      onAction: () => void get().restoreCard(),
    })
  },
  restoreCard: async () => {
    const card = await safeCall('Não foi possível desfazer a exclusão', () => window.atlas.cards.restore())
    if (card) {
      set({ cards: [card, ...get().cards] })
      get().selectCard(card.id)
    }
  },
  patchCardLocal: (id, patch) => {
    set({ cards: get().cards.map((c) => (c.id === id ? { ...c, ...patch } : c)) })
  },

  media: [],
  loadMedia: async (worldId) => {
    try {
      const media = await safeCall('Não foi possível carregar a biblioteca de mídia', () => window.atlas.media.list(worldId))
      set({ media })
    } catch {
      set({ media: [] })
    }
  },
  removeMediaItem: async (id) => {
    await safeCall('Não foi possível excluir a mídia', () => window.atlas.media.remove(id))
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
        const item = await safeCall('Não foi possível carregar a mídia', () => window.atlas.media.get(id))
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
      const mediaFolders = await safeCall('Não foi possível carregar as pastas da biblioteca', () =>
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
    const folder = await safeCall('Não foi possível criar a pasta', () =>
      window.atlas.folders.create({ worldId, name, scope: 'media' }),
    )
    set({ mediaFolders: [...get().mediaFolders, folder] })
    return folder
  },
  moveMediaItem: async (id, folderId) => {
    const updated = await safeCall('Não foi possível mover a mídia', () => window.atlas.media.move(id, folderId))
    set({ media: get().media.map((m) => (m.id === updated.id ? updated : m)) })
  },
  renameMediaItem: async (id, name) => {
    const updated = await safeCall('Não foi possível renomear a mídia', () => window.atlas.media.rename(id, name))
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
    const results = await safeCall('Não foi possível buscar', () => window.atlas.cards.search(worldId, query))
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
}))
