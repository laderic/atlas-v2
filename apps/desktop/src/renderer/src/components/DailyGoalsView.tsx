import { useCallback, useEffect, useState } from 'react'
import type { DailyGoalToday } from '@atlas/core'
import { safeCall } from '../lib/safeApi'
import type { NavSection } from './IconNav'
import { LoadingState } from './LoadingState'

function formatDay(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' })
}

/**
 * Metas diárias (0.6.1): todo dia uma meta aleatória diferente para fazer
 * no app — vale até as 00:00, quando vira outra. A tela mostra a meta de
 * hoje com a barra de progresso (medida de verdade, contra o baseline do
 * começo do dia) e o histórico simples dos últimos 7 dias.
 *
 * A virada de dia é percebida sozinha: a tela recarrega a meta a cada
 * minuto, e quando a data muda a meta nova aparece sem precisar reiniciar.
 */
export function DailyGoalsView({ onOpenSection }: { onOpenSection: (section: NavSection) => void }) {
  const [today, setToday] = useState<DailyGoalToday | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const data = await safeCall('Não foi possível carregar a meta de hoje', () => window.atlas.dailyGoals.today())
      setToday(data)
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }, [])

  useEffect(() => {
    void load()
    // A meta vira à meia-noite: recarrega de minuto em minuto para a
    // virada aparecer sozinha, mesmo com o app aberto.
    const timer = window.setInterval(() => void load(), 60_000)
    return () => window.clearInterval(timer)
  }, [load])

  if (error && !today) {
    return (
      <div className="flex min-h-0 flex-1 flex-col gap-4">
        <h2 className="font-serif text-2xl">Metas diárias</h2>
        <div className="rounded-lg bg-raised p-4">
          <p className="text-danger">Não foi possível carregar a meta de hoje: {error}</p>
          <button className="btn btn-primary btn-sm mt-3" onClick={() => void load()}>
            Tentar de novo
          </button>
        </div>
      </div>
    )
  }

  if (!today) {
    return (
      <div className="flex min-h-0 flex-1 flex-col gap-4">
        <h2 className="font-serif text-2xl">Metas diárias</h2>
        <LoadingState label="Carregando a meta de hoje…" lines={3} />
      </div>
    )
  }

  const { goal, progress, done } = today
  const percent = goal.target > 0 ? Math.round((progress / goal.target) * 100) : 0
  const remaining = goal.target - progress

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-auto">
      <div>
        <h2 className="font-serif text-2xl">Metas diárias</h2>
        <p className="mt-1 text-sm text-muted">
          Todo dia uma meta diferente para fazer no app — vale até as 00:00, quando vira outra. O progresso só conta o que você fizer hoje.
        </p>
      </div>

      <section className="card-surface flex flex-col gap-4 p-5" aria-label="Meta de hoje">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="text-xs uppercase tracking-wide text-muted">Meta de hoje · {formatDay(today.date)}</p>
            <h3 className="mt-1 font-serif text-2xl">{goal.title}</h3>
            <p className="mt-1 text-sm text-muted">{goal.description}</p>
          </div>
          {done ? (
            <span className="rounded-full bg-accent px-3 py-1 text-sm font-medium text-accent-ink">Concluída ✓</span>
          ) : (
            <span className="rounded-full bg-raised px-3 py-1 text-sm text-muted">Falta{remaining === 1 ? '' : 'm'} {remaining}</span>
          )}
        </div>

        <div>
          <div className="h-3 overflow-hidden rounded-full bg-raised" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={goal.target} aria-label={`Progresso da meta de hoje: ${progress} de ${goal.target}`}>
            <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${percent}%` }} />
          </div>
          <p className="mt-2 text-sm text-muted">
            {progress} de {goal.target} · {percent}%
            {done && today.completedAt ? ` · concluída às ${new Date(today.completedAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : ''}
          </p>
        </div>

        {!done && (
          <div>
            <button className="btn btn-primary btn-sm" onClick={() => onOpenSection(goal.section as NavSection)}>
              Ir para lá
            </button>
          </div>
        )}
        {done && <p className="text-sm text-muted">Meta cumprida! Amanhã, à meia-noite, chega uma nova.</p>}
      </section>

      <section className="card-surface flex flex-col gap-3 p-5" aria-label="Histórico dos últimos 7 dias">
        <h3 className="font-serif text-lg">Últimos 7 dias</h3>
        {today.history.length === 0 ? (
          <p className="text-sm text-muted">Ainda não há histórico — ele aparece aqui conforme os dias passam.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {today.history.map((entry) => (
              <li key={entry.date} className="flex items-center justify-between gap-3 rounded-lg bg-raised px-3 py-2 text-sm">
                <span>
                  <span className="text-muted">{formatDay(entry.date)} · </span>
                  {entry.goal.title}
                </span>
                <span className={entry.done ? 'font-medium text-accent' : 'text-muted'}>{entry.done ? 'Cumprida ✓' : 'Não cumprida'}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="text-xs text-muted">Só aparecem os dias em que o Atlas foi aberto — a meta de um dia em que o app não abriu não fica no histórico.</p>
      </section>
    </div>
  )
}
