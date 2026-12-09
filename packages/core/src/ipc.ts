/**
 * Contrato IPC tipado entre main, preload e renderer.
 * Os handlers do main devolvem `IpcResult<T>`; o preload repassa; o renderer
 * usa `safeApi` (toast + estado de erro) e nunca deixa uma falha silenciosa
 * virar tela vazia (revisão, item 5).
 */
import type { Card, CardFilters, CardPatch, CardType, CardTypeInput, Folder, FolderInput, IpcResult, MediaItem, TagMeta, World, WorldStats } from './types'
import type { ImportV1Summary } from './services/importV1'
import type { SaveImportSummary } from './services/backup'

export const CHANNELS = {
  worldsList: 'atlas:worlds:list',
  worldsCreate: 'atlas:worlds:create',
  worldsGet: 'atlas:worlds:get',
  worldsStats: 'atlas:worlds:stats',
  worldsUpdate: 'atlas:worlds:update',
  worldsRemove: 'atlas:worlds:remove',
  cardTypesList: 'atlas:card-types:list',
  cardTypesCreate: 'atlas:card-types:create',
  cardTypesUpdate: 'atlas:card-types:update',
  cardTypesRemove: 'atlas:card-types:remove',
  foldersList: 'atlas:folders:list',
  foldersCreate: 'atlas:folders:create',
  foldersUpdate: 'atlas:folders:update',
  foldersRemove: 'atlas:folders:remove',
  foldersMove: 'atlas:folders:move',
  cardsList: 'atlas:cards:list',
  cardsCreate: 'atlas:cards:create',
  cardsUpdate: 'atlas:cards:update',
  cardsRemove: 'atlas:cards:remove',
  cardsRestore: 'atlas:cards:restore',
  cardsSearch: 'atlas:cards:search',
  cardsMentions: 'atlas:cards:mentions',
  cardsBacklinks: 'atlas:cards:backlinks',
  cardsTags: 'atlas:cards:tags',
  tagsMetaList: 'atlas:tags:meta-list',
  tagsMetaSet: 'atlas:tags:meta-set',
  backupNow: 'atlas:backup:now',
  backupExport: 'atlas:backup:export',
  backupImport: 'atlas:backup:import',
  backupVerify: 'atlas:backup:verify',
  /** Abre o diálogo "Salvar como" e exporta o save completo (todos os mundos). */
  backupExportDialog: 'atlas:backup:export-dialog',
  /** Abre o diálogo "Salvar como" e exporta o save de UM mundo. */
  backupExportWorldDialog: 'atlas:backup:export-world-dialog',
  backupImportLegacyJson: 'atlas:backup:import-legacy-json',
  backupImportLegacyDb: 'atlas:backup:import-legacy-db',
  mediaGet: 'atlas:media:get',
  mediaList: 'atlas:media:list',
  mediaStore: 'atlas:media:store',
  mediaImportUrl: 'atlas:media:import-url',
  mediaRemove: 'atlas:media:remove',
  mediaMove: 'atlas:media:move',
  /** Canal síncrono (sendSync) para o flush do autosave no beforeunload. */
  cardsUpdateSync: 'atlas:cards:update-sync',
} as const

export interface AtlasApi {
  worlds: {
    list: () => Promise<IpcResult<World[]>>
    create: (input: { name: string; description?: string }) => Promise<IpcResult<World>>
    get: (id: string) => Promise<IpcResult<World | null>>
    stats: (id: string) => Promise<IpcResult<WorldStats>>
    update: (id: string, patch: Partial<Pick<World, 'name' | 'description' | 'theme' | 'coverMediaId'>>) => Promise<IpcResult<World>>
    remove: (id: string) => Promise<IpcResult<void>>
  }
  cardTypes: {
    list: (worldId: string) => Promise<IpcResult<CardType[]>>
    create: (input: { worldId: string } & CardTypeInput) => Promise<IpcResult<CardType>>
    update: (id: string, patch: Partial<CardTypeInput>) => Promise<IpcResult<CardType>>
    remove: (id: string) => Promise<IpcResult<void>>
  }
  folders: {
    list: (worldId: string, scope?: string) => Promise<IpcResult<Folder[]>>
    create: (input: { worldId: string; scope?: string } & FolderInput) => Promise<IpcResult<Folder>>
    update: (id: string, patch: Partial<FolderInput & { position?: number }>) => Promise<IpcResult<Folder>>
    remove: (id: string) => Promise<IpcResult<void>>
    /** Sobe ou desce uma pasta dentro do mesmo nível (0.2.3). */
    move: (id: string, direction: 'up' | 'down') => Promise<IpcResult<Folder>>
  }
  cards: {
    list: (worldId: string, filters?: CardFilters) => Promise<IpcResult<Card[]>>
    create: (input: { worldId: string; title: string; typeId?: string | null; folderId?: string | null }) => Promise<IpcResult<Card>>
    update: (id: string, patch: CardPatch) => Promise<IpcResult<Card>>
    remove: (id: string) => Promise<IpcResult<void>>
    /** Desfaz a última exclusão de card (snapshot por id estável). */
    restore: () => Promise<IpcResult<Card | null>>
    search: (worldId: string, query: string) => Promise<IpcResult<Card[]>>
    mentions: (cardId: string) => Promise<IpcResult<Card[]>>
    backlinks: (cardId: string) => Promise<IpcResult<Card[]>>
    tags: (worldId: string) => Promise<IpcResult<{ tag: string; count: number }[]>>
    /** Descrições das tags do mundo (tabela `tags`, 0.2.3). */
    tagsMeta: (worldId: string) => Promise<IpcResult<TagMeta[]>>
    /** Define a descrição de uma tag. */
    setTagDescription: (worldId: string, tag: string, description: string) => Promise<IpcResult<TagMeta>>
    /** Salva de forma síncrona (beforeunload). Devolve `true` se salvou. */
    updateSync: (id: string, patch: CardPatch) => boolean
  }
  media: {
    get: (id: string) => Promise<IpcResult<MediaItem | null>>
    /** Todas as mídias de um mundo (biblioteca). */
    list: (worldId: string) => Promise<IpcResult<MediaItem[]>>
    /** Caminho local do arquivo no computador (via `webUtils`, no preload). */
    getPathForFile: (file: File) => string
    /** Importa um arquivo de imagem para a mídia do mundo (dedup por hash). */
    store: (input: { worldId: string; filePath: string }) => Promise<IpcResult<MediaItem>>
    /** Baixa uma imagem, GIF ou vídeo de um link e salva na biblioteca. */
    importUrl: (input: { worldId: string; url: string }) => Promise<IpcResult<MediaItem>>
    /** Exclui uma mídia — falha se ela for capa de um mundo ou de um card. */
    remove: (id: string) => Promise<IpcResult<void>>
    /** Move uma mídia para uma pasta da biblioteca (null = sem pasta). */
    move: (id: string, folderId: string | null) => Promise<IpcResult<MediaItem>>
  }
  backup: {
    now: () => Promise<IpcResult<{ path: string; createdAt: number }>>
    exportZip: (destPath: string) => Promise<IpcResult<string>>
    importZip: (zipPath: string) => Promise<IpcResult<SaveImportSummary>>
    verify: (zipPath: string) => Promise<IpcResult<{ ok: boolean; problems: string[] }>>
    exportDialog: () => Promise<IpcResult<{ cancelled: boolean; path?: string }>>
    exportWorldDialog: (worldId: string) => Promise<IpcResult<{ cancelled: boolean; path?: string }>>
    /** Importa um backup JSON da v1 (Atlas antigo), sem apagar nada. */
    importLegacyJson: (raw: string) => Promise<IpcResult<ImportV1Summary>>
    /** Importa direto o atlas.db da v1, sem apagar nada. */
    importLegacyDb: (dbPath: string) => Promise<IpcResult<ImportV1Summary>>
  }
}
