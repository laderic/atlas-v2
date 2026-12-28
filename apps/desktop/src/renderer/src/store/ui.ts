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
  /** Trilha curta escolhida (1.0.12, item 13); 'full' = passeio inteiro. */
  tutorialTrail: string
  startTutorial: (trail?: string) => void
  closeTutorial: () => void
  /**
   * Modo foco da escrita (0.6.18): esconde tudo — barra de ícones, barra
   * do topo (Pomodoro/Rádio), banner, listas e painéis — e deixa só o
   * texto do capítulo. Quem liga/desliga é a tela de escrita (botão,
   * Ctrl+Shift+F e Esc); o App só lê para esconder o entorno, sem
   * desmontar nada, para o cursor e o texto ficarem onde estavam.
   */
  writingFocus: boolean
  setWritingFocus: (focus: boolean) => void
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
  tutorialTrail: 'full',
  startTutorial: (trail = 'full') => set({ tutorialOpen: true, tutorialTrail: trail }),
  closeTutorial: () => set({ tutorialOpen: false }),
  writingFocus: false,
  setWritingFocus: (focus) => set({ writingFocus: focus }),
}))
