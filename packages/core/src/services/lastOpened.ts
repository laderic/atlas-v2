/**
 * "Continuar de onde parou" (1.0.27, ideia da análise do Cythera): a
 * home do mundo mostra o último card, capítulo ou mapa aberto, com
 * nome e quando, e um clique volta para ele. A conta pura mora aqui;
 * o registro fica nas configurações do app (`lastOpened`), um por
 * mundo — trocar de mundo não mistura o "onde parou" de outro.
 */

export type LastOpenedKind = 'card' | 'chapter' | 'map'

export interface LastOpened {
  kind: LastOpenedKind
  worldId: string
  id: string
  /** Nome na hora de abrir (a home mostra sem precisar buscar). */
  title: string
  at: number
}

export const LAST_OPENED_KEY = 'lastOpened'

type LastOpenedMap = Record<string, LastOpened>

function isKind(value: unknown): value is LastOpenedKind {
  return value === 'card' || value === 'chapter' || value === 'map'
}

/** Lê o registro guardado; lixo ou formato antigo vira vazio. */
export function parseLastOpened(raw: string | null | undefined): LastOpenedMap {
  if (!raw) return {}
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>
    const out: LastOpenedMap = {}
    for (const [worldId, value] of Object.entries(parsed)) {
      if (!value || typeof value !== 'object') continue
      const entry = value as Record<string, unknown>
      if (!isKind(entry.kind) || typeof entry.id !== 'string' || !entry.id) continue
      out[worldId] = {
        kind: entry.kind,
        worldId,
        id: entry.id,
        title: typeof entry.title === 'string' ? entry.title : '',
        at: typeof entry.at === 'number' ? entry.at : 0,
      }
    }
    return out
  } catch {
    return {}
  }
}

/** Registra a abertura mais recente do mundo (substitui a anterior). */
export function recordLastOpened(map: LastOpenedMap, entry: LastOpened): LastOpenedMap {
  return { ...map, [entry.worldId]: entry }
}

export function serializeLastOpened(map: LastOpenedMap): string {
  return JSON.stringify(map)
}

/** Balde do "quando" para a home escrever em português/inglês. */
export type LastOpenedWhen = 'now' | 'today' | 'yesterday' | 'date'

export function lastOpenedWhen(at: number, now: number): LastOpenedWhen {
  if (now - at < 5 * 60 * 1000) return 'now'
  const day = (t: number) => {
    const d = new Date(t)
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  }
  const diff = day(now) - day(at)
  if (diff <= 0) return 'today'
  if (diff <= 24 * 60 * 60 * 1000) return 'yesterday'
  return 'date'
}
