/**
 * Tipos compartilhados do Atlas (núcleo).
 * O mesmo código roda no desktop (Electron) e, futuramente, no mobile
 * (Capacitor). Nada aqui importa Electron, Node ou DOM.
 */

export type WorldTheme = 'dark' | 'light' | 'parchment'

export interface World {
  id: string
  name: string
  description: string | null
  /** Capa da home do mundo (id de mídia) — null usa o banner em gradiente. */
  coverMediaId: string | null
  theme: WorldTheme
  settings: Record<string, unknown>
  createdAt: number
  updatedAt: number
}

/** Painel da home do mundo: contagens por tipo e cards recentes. */
export interface WorldStats {
  worldId: string
  totalCards: number
  totalTypes: number
  totalFolders: number
  byType: { typeId: string | null; name: string; color: string | null; count: number }[]
  recent: Card[]
}

export type CardFieldKind = 'text' | 'number' | 'select' | 'card' | 'chips'

export interface CardField {
  key: string
  label: string
  kind: CardFieldKind
  options?: string[]
}

export interface CardType {
  id: string
  worldId: string
  name: string
  icon: string | null
  color: string | null
  schema: CardField[]
}

export interface CardTypeInput {
  name: string
  icon?: string | null
  color?: string | null
  schema?: CardField[]
}

/** Filtros da lista de cards (aplicados em `listCards`). */
export interface CardFilters {
  typeId?: string | null
  folderId?: string | null
  /** Tag (sem `#`), comparada após normalização. */
  tag?: string | null
}

export interface FolderInput {
  name: string
  parentId?: string | null
  color?: string | null
}

/** Documento de conteúdo no formato Tiptap JSON (o editor é o mesmo nos dois). */
export type CardContent = Record<string, unknown>

export interface Card {
  id: string
  worldId: string
  typeId: string | null
  folderId: string | null
  title: string
  content: CardContent
  properties: Record<string, unknown>
  /** Imagem/vídeo de capa do card (id de mídia) — null usa a letra inicial. */
  coverMediaId: string | null
  createdAt: number
  updatedAt: number
}

export type CardPatch = Partial<Pick<Card, 'title' | 'content' | 'properties' | 'typeId' | 'folderId' | 'coverMediaId'>>

export interface Folder {
  id: string
  worldId: string
  parentId: string | null
  scope: string
  name: string
  color: string | null
  position: number
}

export interface MediaItem {
  id: string
  worldId: string | null
  /** Caminho por conteúdo: `<2 primeiros do hash>/<hash><ext>` — dedup global. */
  filePath: string
  type: string
  name: string
  hash: string | null
  size: number | null
  /** Pasta da biblioteca de mídia (folders, scope 'media') — null = sem pasta. */
  folderId: string | null
}

/** Descrição de uma tag do mundo (tabela `tags`, v3) — o que a tag significa. */
export interface TagMeta {
  tag: string
  description: string | null
  color: string | null
}

export interface CardLink {
  sourceCardId: string
  targetCardId: string
  relation: string
}

/** Status de salvamento visível na tela — o autosave nunca mente. */
export type SaveStatus = 'idle' | 'dirty' | 'saving' | 'saved' | 'error'

export interface IpcError {
  code: string
  message: string
}

export type IpcResult<T> = { ok: true; data: T } | { ok: false; error: IpcError }

export function isIpcError(value: unknown): value is IpcError {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as IpcError).code === 'string' &&
    typeof (value as IpcError).message === 'string'
  )
}
