/**
 * Pomodoro (0.2.2, configurável na 0.2.3, com estado fora da tela na
 * 0.6.2): a lógica pura do timer, sem React — o store do renderer
 * (`store/pomodoro.ts`) guarda o estado e chama `advancePomodoro` a cada
 * segundo (e ao reabrir o app) para o tempo não depender da tela estar
 * montada nem do app estar aberto.
 *
 * O estado guarda o FIM do período (`endsAt`, em ms) em vez de só os
 * segundos restantes: assim, trocar de seção, fechar e reabrir o app no
 * meio de um ciclo continua de onde parou — o `advancePomodoro` anda
 * para frente pelos períodos que já terminaram (foco → pausa → foco…),
 * contando os ciclos de foco, sem nunca perder tempo.
 */

export type PomodoroMode = 'focus' | 'short' | 'long'

export interface PomodoroSettings {
  /** Minutos de foco. */
  focus: number
  /** Minutos da pausa curta. */
  short: number
  /** Minutos da pausa longa. */
  long: number
  /** A cada quantos ciclos de foco vem uma pausa longa. */
  cyclesBeforeLong: number
  /** Som de aviso ao trocar de fase (0.6.13); o aviso visual fica sempre. */
  sound: boolean
}

export const DEFAULT_POMODORO_SETTINGS: PomodoroSettings = { focus: 25, short: 5, long: 15, cyclesBeforeLong: 4, sound: true }

/** O estado do Pomodoro guardado (localStorage, via store do renderer). */
export interface PomodoroState {
  settings: PomodoroSettings
  mode: PomodoroMode
  /** Fim do período atual (ms desde epoch); null quando parado sem fim marcado. */
  endsAt: number | null
  /** Segundos restantes no último tick (o que a tela mostra). */
  secondsLeft: number
  running: boolean
  /** Ciclos de foco concluídos. */
  cycles: number
  /** O período que acabou (o `mode` já é o próximo); null quando nada acabou. */
  finishedMode: PomodoroMode | null
}

export const MODE_LABELS: Record<PomodoroMode, string> = { focus: 'Foco', short: 'Pausa curta', long: 'Pausa longa' }

/** Segundos de um período no modo dado, com as configurações atuais. */
export function pomodoroPeriodSeconds(mode: PomodoroMode, settings: PomodoroSettings): number {
  const minutes = mode === 'focus' ? settings.focus : mode === 'short' ? settings.short : settings.long
  return Math.max(1, Math.round(minutes)) * 60
}

/** Estado inicial: foco parado, com o tempo cheio. */
export function initialPomodoroState(settings: PomodoroSettings = DEFAULT_POMODORO_SETTINGS): PomodoroState {
  return { settings, mode: 'focus', endsAt: null, secondsLeft: pomodoroPeriodSeconds('focus', settings), running: false, cycles: 0, finishedMode: null }
}

function nextModeAfter(state: PomodoroState): { mode: PomodoroMode; cycles: number; finishedMode: PomodoroMode } {
  if (state.mode === 'focus') {
    const cycles = state.cycles + 1
    const mode: PomodoroMode = cycles % state.settings.cyclesBeforeLong === 0 ? 'long' : 'short'
    return { mode, cycles, finishedMode: 'focus' }
  }
  return { mode: 'focus', cycles: state.cycles, finishedMode: state.mode }
}

/**
 * Anda o timer até o instante `now`: enquanto o período atual já
 * terminou, vira para o próximo (contando o ciclo quando sai do foco).
 * Quando o timer está parado, só recalcula os segundos restantes.
 * Nunca anda mais que 200 períodos (o app fechado por dias não trava).
 */
export function advancePomodoro(state: PomodoroState, now = Date.now()): PomodoroState {
  if (!state.running || state.endsAt === null) {
    if (state.endsAt !== null) return { ...state, secondsLeft: Math.max(0, Math.ceil((state.endsAt - now) / 1000)) }
    return state
  }
  let next: PomodoroState = { ...state }
  let guard = 0
  while (next.endsAt !== null && now >= next.endsAt && guard < 200) {
    guard += 1
    const { mode, cycles, finishedMode } = nextModeAfter(next)
    const period = pomodoroPeriodSeconds(mode, next.settings)
    next = { ...next, mode, cycles, finishedMode, endsAt: next.endsAt + period * 1000, secondsLeft: period }
  }
  next = { ...next, secondsLeft: next.endsAt !== null ? Math.max(0, Math.ceil((next.endsAt - now) / 1000)) : next.secondsLeft }
  return next
}

/**
 * Pausa da música durante o sino (0.6.14, pedido do laderic testando a
 * 0.6.13): ele estava ouvindo o Rádio e o sino ficou por baixo da
 * música. Com o som de aviso ligado e o Rádio tocando, a música pausa
 * antes do sino e retoma sozinha depois dele; com o som desligado não
 * há sino para ouvir, então a música não pausa; e música já pausada
 * não retoma sozinha. A lógica pura mora aqui para dar para testar sem
 * app; quem executa é o `lib/pomodoroAlert.ts` do renderer.
 */

/** Quanto tempo a música fica pausada para o sino ser ouvido (ms). */
export const POMODORO_ALERT_RADIO_PAUSE_MS = 2600

export interface PomodoroRadioPausePlan {
  /** Pausar o Rádio antes do sino? */
  pauseRadio: boolean
  /** Depois de quantos ms retomar (0 = não retomar). */
  resumeAfterMs: number
}

/** Decide se o aviso pausa o Rádio: só com som ligado e música tocando. */
export function planPomodoroRadioPause(sound: boolean, radioPlaying: boolean): PomodoroRadioPausePlan {
  if (!sound || !radioPlaying) return { pauseRadio: false, resumeAfterMs: 0 }
  return { pauseRadio: true, resumeAfterMs: POMODORO_ALERT_RADIO_PAUSE_MS }
}

/**
 * Na hora de retomar, só retoma se for a mesma faixa que foi pausada:
 * se o usuário trocou de música ou parou o Rádio durante o sino, o app
 * não mexe em nada. Não olha a flag "tocando" de propósito (0.6.14):
 * no YouTube ela pode atrasar ou nem voltar, e a retomada manda um
 * play explícito — se o usuário já deu play na mão, é inofensivo.
 */
export function shouldResumeRadioAfterPomodoroAlert(input: {
  /** Identidade da faixa pausada pelo aviso (null = nada foi pausado). */
  pausedTrackKey: string | null
  /** Identidade da faixa atual do Rádio (null = Rádio parado). */
  currentTrackKey: string | null
}): boolean {
  if (!input.pausedTrackKey) return false
  return input.currentTrackKey === input.pausedTrackKey
}

/** Formata segundos restantes como "mm:ss". */
export function formatPomodoroTime(secondsLeft: number): string {
  const s = Math.max(0, Math.floor(secondsLeft))
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

/** Valida e normaliza configurações vindas do armazenamento (números fora do limite voltam ao padrão). */
export function normalizePomodoroSettings(raw: unknown): PomodoroSettings {
  const parsed = (raw && typeof raw === 'object' ? raw : {}) as Partial<PomodoroSettings>
  const num = (v: unknown, fallback: number, min: number, max: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : fallback
  return {
    focus: num(parsed.focus, 25, 1, 180),
    short: num(parsed.short, 5, 1, 60),
    long: num(parsed.long, 15, 1, 120),
    cyclesBeforeLong: num(parsed.cyclesBeforeLong, 4, 1, 12),
    // Ligado por padrão (0.6.13): só desliga quem desmarcou de propósito.
    sound: parsed.sound !== false,
  }
}
