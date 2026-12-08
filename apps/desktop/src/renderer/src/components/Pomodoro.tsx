import { useEffect, useRef, useState } from 'react'

type Mode = 'focus' | 'short' | 'long'

const MODES: { id: Mode; label: string; minutes: number }[] = [
  { id: 'focus', label: 'Foco', minutes: 25 },
  { id: 'short', label: 'Pausa curta', minutes: 5 },
  { id: 'long', label: 'Pausa longa', minutes: 15 },
]

/**
 * Pomodoro (0.2.2): timer simples dentro do app — 25 min de foco, 5 de
 * pausa curta, 15 de pausa longa. Estado só local (não é salvo): iniciar,
 * pausar e recomeçar. Quando o tempo acaba, avisa na tela e conta um ciclo.
 */
export function Pomodoro() {
  const [mode, setMode] = useState<Mode>('focus')
  const [secondsLeft, setSecondsLeft] = useState(25 * 60)
  const [running, setRunning] = useState(false)
  const [cycles, setCycles] = useState(0)
  const [finished, setFinished] = useState(false)
  const timerRef = useRef<number | undefined>(undefined)

  const pickMode = (next: Mode) => {
    window.clearInterval(timerRef.current)
    setMode(next)
    setSecondsLeft(MODES.find((m) => m.id === next)!.minutes * 60)
    setRunning(false)
    setFinished(false)
  }

  useEffect(() => {
    if (!running) return
    timerRef.current = window.setInterval(() => {
      setSecondsLeft((s) => {
        if (s <= 1) {
          window.clearInterval(timerRef.current)
          setRunning(false)
          setFinished(true)
          if (mode === 'focus') setCycles((c) => c + 1)
          return 0
        }
        return s - 1
      })
    }, 1000)
    return () => window.clearInterval(timerRef.current)
  }, [running, mode])

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, '0')
  const ss = String(secondsLeft % 60).padStart(2, '0')

  return (
    <div className="flex min-h-0 flex-1 flex-col items-center gap-6 py-8">
      <h2 className="font-serif text-2xl">Pomodoro</h2>
      <div className="flex gap-2">
        {MODES.map((m) => (
          <button
            key={m.id}
            className={`rounded-full px-4 py-1.5 text-sm ${mode === m.id ? 'bg-accent text-accent-ink' : 'bg-raised'}`}
            onClick={() => pickMode(m.id)}
          >
            {m.label} · {m.minutes} min
          </button>
        ))}
      </div>
      <div
        className="flex h-56 w-56 flex-col items-center justify-center rounded-full border-8 border-accent"
        role="timer"
        aria-label={`${mm}:${ss} restantes`}
      >
        <span className="font-serif text-6xl tabular-nums">
          {mm}:{ss}
        </span>
        <span className="text-sm text-muted">{MODES.find((m) => m.id === mode)!.label}</span>
      </div>
      {finished && <p className="rounded bg-raised px-4 py-2 text-sm">Tempo! {mode === 'focus' ? 'Hora da pausa.' : 'De volta ao foco.'}</p>}
      <div className="flex gap-2">
        <button
          className="rounded bg-accent px-6 py-2.5 font-medium text-accent-ink"
          onClick={() => {
            setFinished(false)
            setRunning((r) => !r)
          }}
        >
          {running ? 'Pausar' : secondsLeft < MODES.find((m) => m.id === mode)!.minutes * 60 ? 'Continuar' : 'Iniciar'}
        </button>
        <button
          className="rounded border border-line px-6 py-2.5"
          onClick={() => {
            window.clearInterval(timerRef.current)
            setRunning(false)
            setFinished(false)
            setSecondsLeft(MODES.find((m) => m.id === mode)!.minutes * 60)
          }}
        >
          Recomeçar
        </button>
      </div>
      <p className="text-sm text-muted">
        Ciclos de foco concluídos: {cycles} · O timer é só desta sessão — fechar o app zera a contagem.
      </p>
    </div>
  )
}
