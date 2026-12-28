import { create } from 'zustand'
import {
  LAST_OPENED_KEY,
  parseLastOpened,
  recordLastOpened,
  serializeLastOpened,
  type LastOpened,
  type LastOpenedKind,
} from '@atlas/core/browser'

/**
 * Registro do "continuar de onde parou" (1.0.27): último card,
 * capítulo ou mapa aberto em cada mundo, guardado nas configurações
 * do app. Quem abre registra (App para card, Escrita para capítulo,
 * Mapas para mapa); a home do mundo mostra e volta para ele.
 */

interface LastOpenedState {
  byWorld: Record<string, LastOpened>
  loaded: boolean
  load: () => Promise<void>
  record: (kind: LastOpenedKind, worldId: string, id: string, title: string) => void
}

let loading: Promise<void> | null = null

export const useLastOpened = create<LastOpenedState>()((set, get) => ({
  byWorld: {},
  loaded: false,
  load: async () => {
    if (get().loaded) return
    if (loading) return loading
    loading = (async () => {
      try {
        const result = await window.atlas.appSettings.get(LAST_OPENED_KEY)
        set({ byWorld: parseLastOpened(result.ok ? result.data : null), loaded: true })
      } catch {
        set({ loaded: true })
      }
    })()
    return loading
  },
  record: (kind, worldId, id, title) => {
    if (!worldId || !id) return
    const current = get().byWorld[worldId]
    // Mesmo item já registrado: só renova o nome/hora sem gravar à toa
    // a cada render — grava quando muda de item ou o nome muda.
    if (current && current.kind === kind && current.id === id && current.title === title) return
    const next = recordLastOpened(get().byWorld, { kind, worldId, id, title, at: Date.now() })
    set({ byWorld: next })
    void window.atlas.appSettings.set(LAST_OPENED_KEY, serializeLastOpened(next)).catch(() => undefined)
  },
}))
