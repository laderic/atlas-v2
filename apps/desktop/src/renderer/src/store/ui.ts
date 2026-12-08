import { create } from 'zustand'

export interface ToastAction {
  label: string
  onAction: () => void
}

interface UiState {
  toast: { message: string; action?: ToastAction } | null
  showToast: (message: string, action?: ToastAction) => void
  clearToast: () => void
  /** Paleta de comandos (Ctrl+K). */
  paletteOpen: boolean
  setPaletteOpen: (open: boolean) => void
}

let toastTimer: number | undefined

export const useUi = create<UiState>()((set) => ({
  toast: null,
  showToast: (message, action) => {
    set({ toast: { message, action } })
    window.clearTimeout(toastTimer)
    toastTimer = window.setTimeout(() => set({ toast: null }), 8000)
  },
  clearToast: () => set({ toast: null }),
  paletteOpen: false,
  setPaletteOpen: (open) => set({ paletteOpen: open }),
}))
