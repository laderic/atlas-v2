import { create } from 'zustand'

export interface ToastAction {
  label: string
  onAction: () => void
}

export type SaveState = 'idle' | 'saving' | 'saved' | 'error'

interface UiState {
  toast: { message: string; action?: ToastAction } | null
  showToast: (message: string, action?: ToastAction) => void
  clearToast: () => void
  /** Paleta de comandos (Ctrl+K). */
  paletteOpen: boolean
  setPaletteOpen: (open: boolean) => void
  /**
   * Status de salvamento global (0.6.0): o autosave do card e do capítulo
   * espelha o estado aqui, e o App mostra a pílula "Salvo às HH:MM" /
   * "Salvando…" / "Não salvo" sempre visível — o usuário nunca precisa
   * adivinhar se a última edição foi gravada.
   */
  saveStatus: { state: SaveState; at: number | null }
  setSaveStatus: (state: SaveState) => void
}

let toastTimer: number | undefined

export const useUi = create<UiState>()((set, get) => ({
  toast: null,
  showToast: (message, action) => {
    set({ toast: { message, action } })
    window.clearTimeout(toastTimer)
    toastTimer = window.setTimeout(() => set({ toast: null }), 8000)
  },
  clearToast: () => set({ toast: null }),
  paletteOpen: false,
  setPaletteOpen: (open) => set({ paletteOpen: open }),
  saveStatus: { state: 'idle', at: null },
  setSaveStatus: (state) => set({ saveStatus: { state, at: state === 'saved' ? Date.now() : get().saveStatus.at } }),
}))
