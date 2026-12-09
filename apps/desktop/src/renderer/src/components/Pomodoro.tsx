import { useEffect, useRef, useState } from 'react'

type Mode = 'focus' | 'short' | 'long'

const STORAGE_KEY = 'atlas-pomodoro-settings'

export interface PomodoroSettings {
  /** Minutos de foco. */
  focus: number
  /** Minutos da pausa curta. */
  short: number
  /** Minutos da pausa longa. */
  long: number
  /** A cada quantos ciclos de foco vem uma pausa longa. */
  cyclesBeforeLong: number
}

const DEFAULT_SETTINGS: PomodoroSettings = { focus: 25, short: 5, long: 15, cyclesBeforeLong: 4 }

function loadSettings(): PomodoroSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return DEFAULT_SETTINGS
    const parsed = JSON.parse(raw) as Partial<PomodoroSettings>
    const num = (v: unknown, fallback: number, min: number, max: number) =>
      typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : fallback
    return {
      focus: num(parsed.focus, 25, 1, 180),
      short: num(parsed.short, 5, 1, 60),
      long: num(parsed.long, 15, 1, 120),
      cyclesBeforeLong: num(parsed.cyclesBeforeLong, 4, 1, 12),
    }
  } catch {
    return DEFAULT_SETTINGS
  }
}

const MODE_LABELS: Record<Mode, string> = { focus: 'Foco', short: 'Pausa curta', long: 'Pausa longa' }

/**
 * Pomodoro (0.2.2, configurável na 0.2.3): timer dentro do app, com o
 * tempo total de foco e a quantidade de pausas configuráveis — os valores
 * ficam salvos no computador (localStorage) e valem na próxima abertura.
 *
 * Funciona sozinho: ao terminar um foco, vai para a pausa (curta, ou longa
 * a cada N ciclos); ao terminar a pausa, volta para o foco. Iniciar,
 * pausar e recomeçar. Quando o tempo acaba, avisa na tela e conta um ciclo.
 */
export function Pomodoro() {
  const [settings, setSettings] = useState<PomodoroSettings>(loadSettings)
  const [showSettings, setShowSettings] = useState(false)
  const [mode, setMode] = useState<Mode>('focus')
  const [secondsLeft, setSecondsLeft] = useState(() => loadSettings().focus * 60)
  const [running, setRunning] = useState(false)
  const [cycles, setCycles] = useState(0)
  const [finished, setFinished] = useState(false)
  /** O modo que acabou (o `mode` já muda para o próximo ao terminar). */
  const [finishedMode, setFinishedMode] = useState<Mode | null>(null)
  const timerRef = useRef<number | undefined>(undefined)
  const settingsRef = useRef(settings)
  settingsRef.current = settings
  const cyclesRef = useRef(cycles)
  cyclesRef.current = cycles

  const minutesFor = (m: Mode) => (m === 'focus' ? settings.focus : m === 'short' ? settings.short : settings.long)

  const pickMode = (next: Mode) => {
    window.clearInterval(timerRef.current)
    setMode(next)
    setSecondsLeft(minutesFor(next) * 60)
    setRunning(false)
    setFinished(false)
    setFinishedMode(null)
  }

  const saveSettings = (next: PomodoroSettings) => {
    setSettings(next)
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    } catch {
      // Sem armazenamento disponível: vale só nesta sessão.
    }
  }

  const applySettings = () => {
    window.clearInterval(timerRef.current)
    setRunning(false)
    setFinished(false)
    setMode('focus')
    setSecondsLeft(settings.focus * 60)
    setShowSettings(false)
  }

  useEffect(() => {
    if (!running) return
    timerRef.current = window.setInterval(() => {
      setSecondsLeft((s) => {
        if (s <= 1) {
          window.clearInterval(timerRef.current)
          setRunning(false)
          setFinished(true)
          setFinishedMode(mode)
          if (mode === 'focus') {
            const done = cyclesRef.current + 1
            setCycles(done)
            // Pausa longa a cada N ciclos de foco; senão, pausa curta.
            const next: Mode = done % settingsRef.current.cyclesBeforeLong === 0 ? 'long' : 'short'
            setMode(next)
            setSecondsLeft(minutesFor(next) * 60)
          } else {
            setMode('focus')
            setSecondsLeft(settingsRef.current.focus * 60)
          }
          return 0
        }
        return s - 1
      })
    }, 1000)
    return () => window.clearInterval(timerRef.current)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, mode])

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, '0')
  const ss = String(secondsLeft % 60).padStart(2, '0')
  const totalSeconds = minutesFor(mode) * 60

  return (
    <div className="flex min-h-0 flex-1 flex-col items-center gap-6 py-8">
      <h2 className="font-serif text-2xl">Pomodoro</h2>
      <div className="flex gap-2">
        {(['focus', 'short', 'long'] as Mode[]).map((m) => (
          <button
            key={m}
            className={`rounded-full px-4 py-1.5 text-sm ${mode === m ? 'bg-accent text-accent-ink' : 'bg-raised'}`}
            onClick={() => pickMode(m)}
          >
            {MODE_LABELS[m]} · {minutesFor(m)} min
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
        <span className="text-sm text-muted">{MODE_LABELS[mode]}</span>
      </div>
      {finished && finishedMode && (
        <p className="rounded bg-raised px-4 py-2 text-sm">
          Tempo! {finishedMode === 'focus' ? 'Hora da pausa.' : 'De volta ao foco.'} O próximo período já está pronto — é só iniciar.
        </p>
      )}
      <div className="flex gap-2">
        <button
          className="rounded bg-accent px-6 py-2.5 font-medium text-accent-ink"
          onClick={() => {
            setFinished(false)
            setRunning((r) => !r)
          }}
        >
          {running ? 'Pausar' : secondsLeft < totalSeconds ? 'Continuar' : 'Iniciar'}
        </button>
        <button
          className="rounded border border-line px-6 py-2.5"
          onClick={() => {
            window.clearInterval(timerRef.current)
            setRunning(false)
            setFinished(false)
            setSecondsLeft(totalSeconds)
          }}
        >
          Recomeçar
        </button>
        <button className="rounded border border-line px-6 py-2.5" onClick={() => setShowSettings((v) => !v)}>
          Configurar
        </button>
      </div>
      <p className="text-sm text-muted">
        Ciclos de foco concluídos: {cycles} · Pausa longa a cada {settings.cyclesBeforeLong} {settings.cyclesBeforeLong === 1 ? 'ciclo' : 'ciclos'}.
      </p>

      {showSettings && (
        <div className="w-full max-w-md rounded-xl border border-line bg-panel p-4">
          <h3 className="mb-3 font-medium">Configurar pomodoro</h3>
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-muted">Foco (minutos)</span>
              <input
                type="number"
                min={1}
                max={180}
                className="rounded bg-raised px-3 py-2 outline-none"
                value={settings.focus}
                onChange={(e) => saveSettings({ ...settings, focus: Math.min(180, Math.max(1, Number(e.target.value) || 1)) })}
              />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-muted">Pausa curta (minutos)</span>
              <input
                type="number"
                min={1}
                max={60}
                className="rounded bg-raised px-3 py-2 outline-none"
                value={settings.short}
                onChange={(e) => saveSettings({ ...settings, short: Math.min(60, Math.max(1, Number(e.target.value) || 1)) })}
              />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-muted">Pausa longa (minutos)</span>
              <input
                type="number"
                min={1}
                max={120}
                className="rounded bg-raised px-3 py-2 outline-none"
                value={settings.long}
                onChange={(e) => saveSettings({ ...settings, long: Math.min(120, Math.max(1, Number(e.target.value) || 1)) })}
              />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-muted">Pausas até a longa (ciclos)</span>
              <input
                type="number"
                min={1}
                max={12}
                className="rounded bg-raised px-3 py-2 outline-none"
                value={settings.cyclesBeforeLong}
                onChange={(e) => saveSettings({ ...settings, cyclesBeforeLong: Math.min(12, Math.max(1, Number(e.target.value) || 1)) })}
              />
            </label>
          </div>
          <p className="mt-2 text-xs text-muted">
            A pausa longa acontece a cada {settings.cyclesBeforeLong} {settings.cyclesBeforeLong === 1 ? 'ciclo de foco' : 'ciclos de foco'}. Os
            valores ficam salvos e valem na próxima abertura.
          </p>
          <div className="mt-3 flex gap-2">
            <button className="rounded bg-accent px-4 py-2 text-sm text-accent-ink" onClick={applySettings}>
              Aplicar e voltar ao foco
            </button>
            <button
              className="rounded border border-line px-4 py-2 text-sm"
              onClick={() => {
                saveSettings(DEFAULT_SETTINGS)
                setShowSettings(false)
              }}
            >
              Voltar ao padrão (25/5/15)
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
