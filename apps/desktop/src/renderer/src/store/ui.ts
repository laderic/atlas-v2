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
  /**
   * Tutorial guiado (0.6.1): a sobreposição do tutorial. Quem abre é o
   * App (primeira abertura da versão) ou o botão "Ver tutorial" (Sobre /
   * Configurações); quem fecha marca "visto" nas configurações do app.
   */
  tutorialOpen: boolean
  startTutorial: () => void
  closeTutorial: () => void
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
  tutorialOpen: false,
  startTutorial: () => set({ tutorialOpen: true }),
  closeTutorial: () => set({ tutorialOpen: false }),
}))
