import { formatPomodoroTime, MODE_LABELS, type PomodoroMode, type PomodoroSettings } from '@atlas/core/browser'
import { usePomodoro } from '../store/pomodoro'

/**
 * Pomodoro (0.2.2, configurável na 0.2.3, com estado fora da tela na
 * 0.6.2): timer dentro do app, com o tempo total de foco e a quantidade
 * de pausas configuráveis — os valores ficam salvos no computador
 * (localStorage) e valem na próxima abertura.
 *
 * Funciona sozinho: ao terminar um foco, vai para a pausa (curta, ou
 * longa a cada N ciclos); ao terminar a pausa, volta para o foco.
 * Iniciar, pausar e recomeçar. Quando o tempo acaba, avisa na tela e
 * conta um ciclo. O estado vive no store (`store/pomodoro.ts`), então
 * trocar de seção não reinicia o timer — o mini Pomodoro no topo do app
 * mostra o tempo em todas as telas.
 */
export function Pomodoro() {
  const settings = usePomodoro((s) => s.settings)
  const showSettings = usePomodoro((s) => s.showSettings)
  const setShowSettings = usePomodoro((s) => s.setShowSettings)
  const mode = usePomodoro((s) => s.mode)
  const secondsLeft = usePomodoro((s) => s.secondsLeft)
  const running = usePomodoro((s) => s.running)
  const cycles = usePomodoro((s) => s.cycles)
  const finished = usePomodoro((s) => s.finishedMode !== null)
  const finishedMode = usePomodoro((s) => s.finishedMode)
  const toggle = usePomodoro((s) => s.toggle)
  const reset = usePomodoro((s) => s.reset)
  const pickMode = usePomodoro((s) => s.pickMode)
  const setSettings = usePomodoro((s) => s.setSettings)
  const applySettings = usePomodoro((s) => s.applySettings)

  const minutesFor = (m: PomodoroMode) => (m === 'focus' ? settings.focus : m === 'short' ? settings.short : settings.long)
  const totalSeconds = minutesFor(mode) * 60
  const time = formatPomodoroTime(secondsLeft)

  const saveSettings = (next: PomodoroSettings) => setSettings(next)

  return (
    <div className="flex min-h-0 flex-1 flex-col items-center gap-6 py-8">
      <h2 className="font-serif text-2xl">Pomodoro</h2>
      <div className="flex gap-2">
        {(['focus', 'short', 'long'] as PomodoroMode[]).map((m) => (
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
        aria-label={`${time} restantes`}
      >
        <span className="font-serif text-6xl tabular-nums">{time}</span>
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
            toggle()
          }}
        >
          {running ? 'Pausar' : secondsLeft < totalSeconds ? 'Continuar' : 'Iniciar'}
        </button>
        <button className="rounded border border-line px-6 py-2.5" onClick={() => reset()}>
          Recomeçar
        </button>
        <button className="rounded border border-line px-6 py-2.5" onClick={() => setShowSettings(!showSettings)}>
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
            <button className="rounded bg-accent px-4 py-2 text-sm text-accent-ink" onClick={() => applySettings()}>
              Aplicar e voltar ao foco
            </button>
            <button
              className="rounded border border-line px-4 py-2 text-sm"
              onClick={() => {
                saveSettings({ focus: 25, short: 5, long: 15, cyclesBeforeLong: 4 })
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
