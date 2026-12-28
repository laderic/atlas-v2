import { create } from 'zustand'
import {
  clampFontSize,
  FONT_DEFAULTS,
  FONT_SCREENS,
  FONT_STEP,
  fontSettingKey,
  type FontScreen,
} from '@atlas/core/browser'

/**
 * Tamanho de letra por tela (1.0.26): card, capítulo e Wiki guardam
 * cada um o seu, nas configurações do app — fechar e abrir mantém.
 * Sem ajuste, vale o tamanho de sempre da tela.
 */

interface FontSizeState {
  sizes: Record<FontScreen, number>
  loaded: boolean
  load: () => Promise<void>
  setSize: (screen: FontScreen, size: number) => void
  bump: (screen: FontScreen, delta: number) => void
  reset: (screen: FontScreen) => void
}

let loading: Promise<void> | null = null

export const useFontSize = create<FontSizeState>()((set, get) => ({
  sizes: { ...FONT_DEFAULTS },
  loaded: false,
  load: async () => {
    if (get().loaded) return
    if (loading) return loading
    loading = (async () => {
    try {
      const entries = await Promise.all(
        FONT_SCREENS.map(async (screen) => {
          const result = await window.atlas.appSettings.get(fontSettingKey(screen))
          return [screen, clampFontSize(screen, result.ok ? result.data : null)] as const
        }),
      )
      set({ sizes: Object.fromEntries(entries) as Record<FontScreen, number>, loaded: true })
    } catch {
      set({ loaded: true })
    }
    })()
    return loading
  },
  setSize: (screen, size) => {
    const next = clampFontSize(screen, size)
    set({ sizes: { ...get().sizes, [screen]: next } })
    void window.atlas.appSettings.set(fontSettingKey(screen), String(next)).catch(() => undefined)
  },
  bump: (screen, delta) => get().setSize(screen, get().sizes[screen] + delta * FONT_STEP),
  reset: (screen) => get().setSize(screen, FONT_DEFAULTS[screen]),
}))

/** Tamanho atual da tela (carrega as escolhas na primeira vez). */
export function useScreenFontSize(screen: FontScreen): number {
  const size = useFontSize((s) => s.sizes[screen])
  const load = useFontSize((s) => s.load)
  void load()
  return size
}
