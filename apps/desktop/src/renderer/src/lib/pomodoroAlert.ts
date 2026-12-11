import type { PomodoroMode } from '@atlas/core/browser'
import { tNow } from '../store/locale'
import { useUi } from '../store/ui'

/**
 * Aviso de troca de fase do Pomodoro (0.6.13, pedido do laderic): quando
 * o foco acaba e vai para a pausa — e na volta da pausa para o foco —
 * toca um sino curto gerado com WebAudio (sem arquivo externo), mostra o
 * aviso na tela (toast) e, se a janela estiver minimizada ou sem foco,
 * pede a notificação do sistema ao processo principal. O som pode ser
 * desligado nas configurações do Pomodoro; o aviso visual fica sempre.
 */

let audioContext: AudioContext | null = null

/** Sino agradável de duas notas: desce para a pausa, sobe para o foco. */
function playChime(toBreak: boolean): boolean {
  try {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctor) return false
    audioContext ??= new Ctor()
    const ctx = audioContext
    if (ctx.state === 'suspended') void ctx.resume()
    const notes = toBreak ? [880, 659.25] : [659.25, 880] // Lá5→Mi5 / Mi5→Lá5
    notes.forEach((frequency, index) => {
      const start = ctx.currentTime + index * 0.22
      const oscillator = ctx.createOscillator()
      const gain = ctx.createGain()
      oscillator.type = 'sine'
      oscillator.frequency.value = frequency
      gain.gain.setValueAtTime(0, start)
      gain.gain.linearRampToValueAtTime(0.22, start + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.9)
      oscillator.connect(gain).connect(ctx.destination)
      oscillator.start(start)
      oscillator.stop(start + 1)
    })
    return true
  } catch {
    return false
  }
}

interface PomodoroAlertProbe {
  count: number
  lastKind: 'break' | 'focus' | null
  chimeStarted: boolean
}

/**
 * Dispara o aviso da troca de fase. `finishedMode` é o período que
 * acabou: 'focus' → hora da pausa; 'short'/'long' → de volta ao foco.
 */
export function alertPomodoroPhaseChange(finishedMode: PomodoroMode, sound: boolean): void {
  const toBreak = finishedMode === 'focus'
  const message = tNow(toBreak ? 'pomodoro.alert.break' : 'pomodoro.alert.focus')
  const chimeStarted = sound ? playChime(toBreak) : false
  useUi.getState().showToast(`🍅 ${message}`)
  // Notificação do sistema: o processo principal só mostra se a janela
  // estiver minimizada ou sem foco (com o app na frente, o toast basta).
  void window.atlas.app.notify('Atlas — Pomodoro', message).catch(() => undefined)
  // Contador para a sonda do app empacotado provar o disparo (o som em
  // si não dá para ouvir na VM de teste).
  const probeWindow = window as unknown as { __atlasPomodoroAlerts?: PomodoroAlertProbe }
  const probe = probeWindow.__atlasPomodoroAlerts ?? { count: 0, lastKind: null, chimeStarted: false }
  probe.count += 1
  probe.lastKind = toBreak ? 'break' : 'focus'
  probe.chimeStarted = chimeStarted
  probeWindow.__atlasPomodoroAlerts = probe
}
