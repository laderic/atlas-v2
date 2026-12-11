import { formatPomodoroTime, type PomodoroMode, type PomodoroSettings } from '@atlas/core/browser'
import { useT } from '../store/locale'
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
  const t = useT()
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

  const modeLabel = (m: PomodoroMode) => t(`pomodoro.mode.${m}`)
  const minutesFor = (m: PomodoroMode) => (m === 'focus' ? settings.focus : m === 'short' ? settings.short : settings.long)
  const totalSeconds = minutesFor(mode) * 60
  const time = formatPomodoroTime(secondsLeft)

  const saveSettings = (next: PomodoroSettings) => setSettings(next)

  return (
    <div className="flex min-h-0 flex-1 flex-col items-center gap-6 py-8">
      <h2 className="font-serif text-2xl">{t('nav.pomodoro')}</h2>
      <div className="flex gap-2">
        {(['focus', 'short', 'long'] as PomodoroMode[]).map((m) => (
          <button
            key={m}
            className={`rounded-full px-4 py-1.5 text-sm ${mode === m ? 'bg-accent text-accent-ink' : 'bg-raised'}`}
            onClick={() => pickMode(m)}
          >
            {modeLabel(m)} · {minutesFor(m)} min
          </button>
        ))}
      </div>
      <div
        className="flex h-56 w-56 flex-col items-center justify-center rounded-full border-8 border-accent"
        role="timer"
        aria-label={t('pomodoro.timeLeftAria', { time })}
      >
        <span className="font-serif text-6xl tabular-nums">{time}</span>
        <span className="text-sm text-muted">{modeLabel(mode)}</span>
      </div>
      {finished && finishedMode && (
        <p className="rounded bg-raised px-4 py-2 text-sm">
          {t('pomodoro.finished')} {finishedMode === 'focus' ? t('pomodoro.finishedFocus') : t('pomodoro.finishedBreak')} {t('pomodoro.finishedReady')}
        </p>
      )}
      <div className="flex gap-2">
        <button
          className="rounded bg-accent px-6 py-2.5 font-medium text-accent-ink"
          onClick={() => {
            toggle()
          }}
        >
          {running ? t('pomodoro.pause') : secondsLeft < totalSeconds ? t('pomodoro.continue') : t('pomodoro.start')}
        </button>
        <button className="rounded border border-line px-6 py-2.5" onClick={() => reset()}>
          {t('pomodoro.reset')}
        </button>
        <button className="rounded border border-line px-6 py-2.5" onClick={() => setShowSettings(!showSettings)}>
          {t('pomodoro.configure')}
        </button>
      </div>
      <p className="text-sm text-muted">
        {t('pomodoro.cyclesDone', { cycles, count: settings.cyclesBeforeLong })} {settings.cyclesBeforeLong === 1 ? t('pomodoro.cycle.one') : t('pomodoro.cycle.other')}.
      </p>

      {showSettings && (
        <div className="w-full max-w-md rounded-xl border border-line bg-panel p-4">
          <h3 className="mb-3 font-medium">{t('pomodoro.settings.title')}</h3>
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-muted">{t('pomodoro.settings.focus')}</span>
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
              <span className="text-muted">{t('pomodoro.settings.short')}</span>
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
              <span className="text-muted">{t('pomodoro.settings.long')}</span>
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
              <span className="text-muted">{t('pomodoro.settings.cyclesBeforeLong')}</span>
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
          <label className="mt-3 flex cursor-pointer items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="h-4 w-4 accent-current"
              checked={settings.sound}
              onChange={(e) => saveSettings({ ...settings, sound: e.target.checked })}
            />
            <span>{t('pomodoro.settings.sound')}</span>
          </label>
          <p className="mt-2 text-xs text-muted">
            {t('pomodoro.settings.hint', { count: settings.cyclesBeforeLong, cycleWord: settings.cyclesBeforeLong === 1 ? t('pomodoro.focusCycle.one') : t('pomodoro.focusCycle.other') })}
          </p>
          <div className="mt-3 flex gap-2">
            <button className="rounded bg-accent px-4 py-2 text-sm text-accent-ink" onClick={() => applySettings()}>
              {t('pomodoro.settings.apply')}
            </button>
            <button
              className="rounded border border-line px-4 py-2 text-sm"
              onClick={() => {
                saveSettings({ focus: 25, short: 5, long: 15, cyclesBeforeLong: 4, sound: settings.sound })
                setShowSettings(false)
              }}
            >
              {t('pomodoro.settings.resetDefault')}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
