import {
  planPomodoroRadioPause,
  shouldResumeRadioAfterPomodoroAlert,
  type PomodoroMode,
} from '@atlas/core/browser'
import { tNow } from '../store/locale'
import { useRadioPlayer } from '../store/radio'
import { useUi } from '../store/ui'

/**
 * Aviso de troca de fase do Pomodoro (0.6.13, pedido do laderic): quando
 * o foco acaba e vai para a pausa — e na volta da pausa para o foco —
 * toca um sino curto gerado com WebAudio (sem arquivo externo), mostra o
 * aviso na tela (toast) e, se a janela estiver minimizada ou sem foco,
 * pede a notificação do sistema ao processo principal. O som pode ser
 * desligado nas configurações do Pomodoro; o aviso visual fica sempre.
 *
 * Na 0.6.14, a pedido do laderic (o sino ficou por baixo da música que
 * ele estava ouvindo): com o som ligado e o Rádio tocando, a música
 * pausa antes do sino e retoma sozinha depois dele. Com o som
 * desligado a música não pausa (não há sino para ouvir), e música que
 * já estava pausada não retoma sozinha. A decisão pura mora no core
 * (`planPomodoroRadioPause`/`shouldResumeRadioAfterPomodoroAlert`).
 */

let audioContext: AudioContext | null = null

/**
 * Sino agradável de duas notas: desce para a pausa, sobe para o foco.
 * Na 0.6.14 ficou um pouco mais presente (volume maior, harmônico
 * suave e cauda mais longa) para não ficar por baixo de novo — sem
 * virar alarme: continua sendo duas notas de sino, só mais audíveis.
 */
function playChime(toBreak: boolean): boolean {
  try {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctor) return false
    audioContext ??= new Ctor()
    const ctx = audioContext
    if (ctx.state === 'suspended') void ctx.resume()
    const notes = toBreak ? [880, 659.25] : [659.25, 880] // Lá5→Mi5 / Mi5→Lá5
    notes.forEach((frequency, index) => {
      const start = ctx.currentTime + index * 0.28
      // Fundamental + harmônico uma oitava acima, bem mais baixo: dá
      // corpo ao sino e ajuda a atravessar o som ambiente.
      for (const [mult, peak] of [
        [1, 0.38],
        [2, 0.12],
      ] as const) {
        const oscillator = ctx.createOscillator()
        const gain = ctx.createGain()
        oscillator.type = 'sine'
        oscillator.frequency.value = frequency * mult
        gain.gain.setValueAtTime(0, start)
        gain.gain.linearRampToValueAtTime(peak, start + 0.02)
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 1.15)
        oscillator.connect(gain).connect(ctx.destination)
        oscillator.start(start)
        oscillator.stop(start + 1.25)
      }
    })
    return true
  } catch {
    return false
  }
}

/**
 * Identidade da faixa atual do Rádio, para retomar só a mesma faixa que
 * foi pausada. No YouTube vale a playlist/vídeo aberto (o vídeo dentro
 * da playlist pode trocar sozinho, mas durante a pausa ele não troca).
 */
function radioTrackKey(): string | null {
  const radio = useRadioPlayer.getState()
  if (!radio.active || !radio.source) return null
  if (radio.source === 'local') return radio.track ? `local:${radio.track.id}` : null
  return radio.youtubeUrl ? `youtube:${radio.youtubeUrl}` : null
}

/** Faixa pausada pelo aviso, esperando a hora de retomar. */
let pausedTrackKey: string | null = null
let resumeTimer: number | undefined

function scheduleRadioResume(afterMs: number): void {
  window.clearTimeout(resumeTimer)
  resumeTimer = window.setTimeout(() => {
    resumeTimer = undefined
    const key = pausedTrackKey
    pausedTrackKey = null
    const radio = useRadioPlayer.getState()
    const resume = shouldResumeRadioAfterPomodoroAlert({
      pausedTrackKey: key,
      currentTrackKey: radioTrackKey(),
    })
    if (resume) {
      // Play explícito, não toggle: a flag "tocando" do YouTube pode
      // não ter voltado para pausado, e toggle pausaria de novo.
      radio.play()
      markProbe({ radioResumed: true })
      // Se o player do YouTube não voltar de primeira (o relógio da
      // faixa não anda), pede o play de novo uma vez — a sonda pegou
      // uma retomada que não pegou na VM. Só se a flag disser que está
      // tocando: se o usuário pausou na mão nesse meio-tempo, não mexe.
      if (radio.source === 'youtube') {
        const atResume = radio.position.currentTime
        window.setTimeout(() => {
          const now = useRadioPlayer.getState()
          if (
            radioTrackKey() === key &&
            now.playing &&
            now.position.currentTime <= atResume + 0.1
          ) {
            now.play()
          }
        }, 2000)
      }
    }
  }, afterMs)
}

/**
 * Pausa o Rádio para o sino ser ouvido (0.6.14). Devolve `true` se a
 * música foi pausada por este aviso. Um segundo aviso enquanto a
 * música ainda está pausada pelo primeiro só estende a espera.
 */
function pauseRadioForChime(sound: boolean): boolean {
  const radio = useRadioPlayer.getState()
  const plan = planPomodoroRadioPause(sound, radio.active && radio.playing)
  if (!plan.pauseRadio) {
    // Já pausada pelo aviso anterior e ainda é a mesma faixa: o sino
    // novo também precisa da música quieta, então estende a retomada.
    if (sound && pausedTrackKey && pausedTrackKey === radioTrackKey() && !radio.playing) {
      scheduleRadioResume(planPomodoroRadioPause(true, true).resumeAfterMs)
      return true
    }
    return false
  }
  pausedTrackKey = radioTrackKey()
  radio.pause()
  scheduleRadioResume(plan.resumeAfterMs)
  return true
}

interface PomodoroAlertProbe {
  count: number
  lastKind: 'break' | 'focus' | null
  chimeStarted: boolean
  /** O aviso pausou o Rádio para o sino (0.6.14)? */
  radioPaused: boolean
  /** A música retomou sozinha depois do sino (0.6.14)? */
  radioResumed: boolean
}

function markProbe(patch: Partial<PomodoroAlertProbe>): void {
  const probeWindow = window as unknown as { __atlasPomodoroAlerts?: PomodoroAlertProbe }
  const probe = probeWindow.__atlasPomodoroAlerts ?? {
    count: 0,
    lastKind: null,
    chimeStarted: false,
    radioPaused: false,
    radioResumed: false,
  }
  Object.assign(probe, patch)
  probeWindow.__atlasPomodoroAlerts = probe
}

/**
 * Dispara o aviso da troca de fase. `finishedMode` é o período que
 * acabou: 'focus' → hora da pausa; 'short'/'long' → de volta ao foco.
 */
export function alertPomodoroPhaseChange(finishedMode: PomodoroMode, sound: boolean): void {
  const toBreak = finishedMode === 'focus'
  const message = tNow(toBreak ? 'pomodoro.alert.break' : 'pomodoro.alert.focus')
  // A música pausa ANTES do sino, para ele não ficar por baixo (0.6.14).
  const radioPaused = pauseRadioForChime(sound)
  const chimeStarted = sound ? playChime(toBreak) : false
  if (radioPaused && !chimeStarted) {
    // Sem sino de verdade (sem WebAudio), não deixa a música parada à toa.
    scheduleRadioResume(400)
  }
  useUi.getState().showToast(`🍅 ${message}`)
  // Notificação do sistema: o processo principal só mostra se a janela
  // estiver minimizada ou sem foco (com o app na frente, o toast basta).
  void window.atlas.app.notify('Atlas — Pomodoro', message).catch(() => undefined)
  // Contador para a sonda do app empacotado provar o disparo (o som em
  // si não dá para ouvir na VM de teste).
  const probeWindow = window as unknown as { __atlasPomodoroAlerts?: PomodoroAlertProbe }
  markProbe({
    count: (probeWindow.__atlasPomodoroAlerts?.count ?? 0) + 1,
    lastKind: toBreak ? 'break' : 'focus',
    chimeStarted,
    radioPaused,
    radioResumed: false,
  })
}
