import { formatPomodoroTime, MODE_LABELS } from '@atlas/core/browser'
import { usePomodoro } from '../store/pomodoro'
import type { NavSection } from './IconNav'

/**
 * Mini Pomodoro (0.6.2): fica fixo no topo do app, acima de todas as
 * telas — é o lugar que nunca muda — mostrando o tempo restante e com
 * pausar/continuar ali mesmo, sem precisar voltar à aba do Pomodoro. O
 * estado vive no store (`store/pomodoro.ts`), então o tempo continua
 * andando ao trocar de seção.
 */
export function MiniPomodoro({ onOpenSection }: { onOpenSection: (section: NavSection) => void }) {
  const mode = usePomodoro((s) => s.mode)
  const secondsLeft = usePomodoro((s) => s.secondsLeft)
  const running = usePomodoro((s) => s.running)
  const finishedMode = usePomodoro((s) => s.finishedMode)
  const toggle = usePomodoro((s) => s.toggle)

  const totalSeconds = usePomodoro((s) => {
    const settings = s.settings
    return (s.mode === 'focus' ? settings.focus : s.mode === 'short' ? settings.short : settings.long) * 60
  })

  return (
    <div className="flex shrink-0 items-center gap-3 border-b border-line bg-panel px-4 py-1.5 text-sm" role="timer" aria-label={`Pomodoro: ${formatPomodoroTime(secondsLeft)} restantes`}>
      <span aria-hidden="true">🍅</span>
      <span className="font-medium">Pomodoro</span>
      <span className="text-muted">{MODE_LABELS[mode]}</span>
      <span className="font-mono font-medium tabular-nums">{formatPomodoroTime(secondsLeft)}</span>
      {finishedMode && <span className="text-accent-text">Tempo! {finishedMode === 'focus' ? 'Hora da pausa.' : 'De volta ao foco.'}</span>}
      <span className="flex-1" />
      <button className="rounded bg-accent px-3 py-1 text-xs font-medium text-accent-ink" onClick={() => toggle()}>
        {running ? 'Pausar' : secondsLeft < totalSeconds ? 'Continuar' : 'Iniciar'}
      </button>
      <button className="rounded border border-line px-3 py-1 text-xs" onClick={() => onOpenSection('pomodoro')}>
        Abrir pomodoro
      </button>
    </div>
  )
}
