import { createContext, useContext } from 'react'
import { translateError, type Locale, type SqliteDatabase } from '@atlas/core'

export type Route =
  | { name: 'worlds' }
  | { name: 'world'; worldId: string; tag?: string }
  | { name: 'card'; worldId: string; cardId: string; edit?: boolean }
  | { name: 'search'; worldId?: string }
  | { name: 'more'; worldId?: string }
  | { name: 'timeline'; worldId: string }
  | { name: 'boards'; worldId: string }
  | { name: 'board'; worldId: string; boardId: string }
  | { name: 'maps'; worldId: string }
  | { name: 'map'; worldId: string; mapId: string }
  | { name: 'books'; worldId: string }
  | { name: 'book'; worldId: string; bookId: string }
  | { name: 'chapter'; worldId: string; bookId: string; chapterId: string }
  | { name: 'media'; worldId: string }
  | { name: 'calendar'; worldId: string }

export type Translate = (key: string, vars?: Record<string, string | number>) => string

export interface AppState {
  db: SqliteDatabase
  locale: Locale
  t: Translate
  route: Route
  navigate: (route: Route) => void
  /** Incrementa a cada mudança de dados; as telas relêem o banco. */
  rev: number
  /** Depois de gravar algo: agenda a persistência e atualiza as telas. */
  changed: () => void
  /**
   * Agenda a persistência SEM atualizar as telas. Para o autosave da
   * escrita: ele grava a cada pausa de digitação e não pode
   * re-renderizar o app inteiro (nem serializar o banco) a cada vez.
   */
  persist: () => void
  showToast: (message: string) => void
  /** Abre o seletor de arquivo para importar um mundo (.zip). */
  triggerImport: () => void
  /** Abre a folha de novo mundo (criar ou importar). */
  openCreateWorld: () => void
  setLocale: (locale: Locale) => void
}

export const AppContext = createContext<AppState | null>(null)

export function useApp(): AppState {
  const ctx = useContext(AppContext)
  if (!ctx) throw new Error('useApp fora do AppContext')
  return ctx
}

export function formatDate(locale: Locale, timestamp: number): string {
  return new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'pt-BR', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(timestamp))
}

/** Mensagem de erro pronta para mostrar, no idioma da interface. */
export function errorMessage(locale: Locale, err: unknown): string {
  const message = err instanceof Error ? err.message : String(err)
  return translateError(locale, message)
}
