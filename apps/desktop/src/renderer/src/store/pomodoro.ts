import { create } from 'zustand'
import { alertPomodoroPhaseChange } from '../lib/pomodoroAlert'
import { advancePomodoro, initialPomodoroState, normalizePomodoroSettings, pomodoroPeriodSeconds, type PomodoroMode, type PomodoroSettings, type PomodoroState } from '@atlas/core/browser'

/**
 * O Pomodoro (0.2.2, com estado fora da tela na 0.6.2): o tempo vive
 * aqui, no store, e não no componente da seção — trocar de seção
 * desmonta a tela, mas o timer continua. O estado persiste no
 * localStorage (`atlas-pomodoro-state`) a cada mudança, então fechar e
 * reabrir o app no meio de um ciclo continua de onde parou: o estado
 * guarda o FIM do período (`endsAt`) e, ao carregar, o `advancePomodoro`
 * anda para frente pelos períodos que já terminaram.
 *
 * Pausar congela: `endsAt` vira null e os segundos restantes ficam
 * guardados; continuar marca um novo fim a partir de agora.
 */

const STORAGE_KEY = 'atlas-pomodoro-state'

function loadPersisted(): PomodoroState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) {
      // Primeira abertura na 0.6.2: aproveita as configurações antigas
      // (0.2.3), que viviam na chave `atlas-pomodoro-settings`.
      const legacy = localStorage.getItem('atlas-pomodoro-settings')
      if (legacy) {
        try {
          return initialPomodoroState(normalizePomodoroSettings(JSON.parse(legacy)))
        } catch {
          return initialPomodoroState()
        }
      }
      return initialPomodoroState()
    }
    const parsed = JSON.parse(raw) as Partial<PomodoroState>
    const settings = normalizePomodoroSettings(parsed.settings)
    const mode: PomodoroMode = parsed.mode === 'short' || parsed.mode === 'long' ? parsed.mode : 'focus'
    const secondsLeft =
      typeof parsed.secondsLeft === 'number' && Number.isFinite(parsed.secondsLeft)
        ? Math.max(0, Math.floor(parsed.secondsLeft))
        : pomodoroPeriodSeconds(mode, settings)
    const cycles = typeof parsed.cycles === 'number' && Number.isFinite(parsed.cycles) ? Math.max(0, Math.floor(parsed.cycles)) : 0
    const endsAt = typeof parsed.endsAt === 'number' && Number.isFinite(parsed.endsAt) ? parsed.endsAt : null
    const running = parsed.running === true && endsAt !== null
    const state: PomodoroState = {
      settings,
      mode,
      endsAt: running ? endsAt : null,
      secondsLeft,
      running,
      cycles,
      finishedMode: parsed.finishedMode === 'focus' || parsed.finishedMode === 'short' || parsed.finishedMode === 'long' ? parsed.finishedMode : null,
    }
    // Reabriu no meio de um ciclo: anda pelos períodos que passaram.
    return advancePomodoro(state, Date.now())
  } catch {
    return initialPomodoroState()
  }
}

function persist(state: PomodoroState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  } catch {
    // Sem armazenamento disponível: vale só nesta sessão.
  }
}

interface PomodoroStore extends PomodoroState {
  /** Mostra o painel de configurações (só a tela cheia usa). */
  showSettings: boolean
  setShowSettings: (show: boolean) => void
  /** Liga o relógio de 1 s (chamado uma vez, na abertura do app). */
  startTicker: () => void
  toggle: () => void
  reset: () => void
  pickMode: (mode: PomodoroMode) => void
  /** Troca as configurações sem mexer no timer (o formulário salva na hora). */
  setSettings: (settings: PomodoroSettings) => void
  /** Aplica as configurações e volta ao foco parado (como antes). */
  applySettings: () => void
  dismissFinished: () => void
}

let ticker: number | undefined

export const usePomodoro = create<PomodoroStore>()((set, get) => {
  const initial = loadPersisted()
  return {
    ...initial,
    showSettings: false,
    setShowSettings: (show) => set({ showSettings: show }),
    startTicker: () => {
      if (ticker !== undefined) return
      ticker = window.setInterval(() => {
        const s = get()
        if (!s.running) return
        const next = advancePomodoro(s, Date.now())
        set(next)
        // Trocou de fase agora (0.6.13): sino + aviso na tela (+
        // notificação do sistema se a janela não estiver na frente).
        // Só na troca ao vivo — reabrir o app com períodos passados não
        // dispara aviso atrasado (o advance da abertura não passa aqui).
        if (next.mode !== s.mode && next.finishedMode) {
          alertPomodoroPhaseChange(next.finishedMode, next.settings.sound)
        }
      }, 1000)
    },
    toggle: () => {
      const s = get()
      if (s.running) {
        const secondsLeft = s.endsAt !== null ? Math.max(0, Math.ceil((s.endsAt - Date.now()) / 1000)) : s.secondsLeft
        set({ running: false, endsAt: null, secondsLeft, finishedMode: null })
      } else {
        set({ running: true, endsAt: Date.now() + s.secondsLeft * 1000, finishedMode: null })
      }
    },
    reset: () => {
      const s = get()
      set({ running: false, endsAt: null, secondsLeft: pomodoroPeriodSeconds(s.mode, s.settings), finishedMode: null })
    },
    pickMode: (mode) => {
      const s = get()
      set({ mode, running: false, endsAt: null, secondsLeft: pomodoroPeriodSeconds(mode, s.settings), finishedMode: null })
    },
    setSettings: (settings) => set({ settings: normalizePomodoroSettings(settings) }),
    applySettings: () => {
      const s = get()
      set({
        mode: 'focus',
        running: false,
        endsAt: null,
        secondsLeft: pomodoroPeriodSeconds('focus', s.settings),
        finishedMode: null,
        showSettings: false,
      })
    },
    dismissFinished: () => set({ finishedMode: null }),
  }
})

// Persiste a cada mudança (o `showSettings` não entra no estado salvo).
usePomodoro.subscribe((s) => {
  const { settings, mode, endsAt, secondsLeft, running, cycles, finishedMode } = s
  persist({ settings, mode, endsAt, secondsLeft, running, cycles, finishedMode })
})
