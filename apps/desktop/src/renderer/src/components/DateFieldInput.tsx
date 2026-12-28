import type { WorldCalendar } from '@atlas/core'
import { isFantasyDateValue } from '@atlas/core/browser'
import { useT } from '../store/locale'

/**
 * Campo de data de fantasia do app (0.6.61: um só, para card e Linha
 * do tempo). Com o calendário do mundo, o mês é um seletor com os
 * nomes dos meses e o dia respeita a duração do mês; sem calendário
 * carregado, vira dia/mês/ano simples. No card o ano é opcional —
 * vazio significa "ano desconhecido"; na Linha do tempo
 * (`yearRequired`) o ano é obrigatório e não há botão limpar.
 */
export function DateFieldInput({
  calendar,
  value,
  onChange,
  yearRequired = false,
  ariaLabels,
}: {
  calendar: WorldCalendar | null
  value: unknown
  onChange: (value: { day: number; month: number; year: number | null } | undefined) => void
  yearRequired?: boolean
  ariaLabels?: { day: string; month: string; year: string }
}) {
  const t = useT()
  const parsed = isFantasyDateValue(value) ? value : null
  const year = parsed && typeof parsed.year === 'number' ? parsed.year : null
  const day = parsed ? parsed.day : 1
  const month = parsed ? parsed.month : 0
  const monthDays = calendar?.months[month]?.days ?? 30

  const emit = (nextDay: number, nextMonth: number, nextYear: number | null) => {
    const days = calendar?.months[nextMonth]?.days ?? 30
    onChange({ day: Math.max(1, Math.min(days, nextDay)), month: nextMonth, year: nextYear })
  }

  return (
    <span className="flex flex-wrap items-end gap-2">
      <span className="flex flex-col gap-1">
        <span className="text-xs text-muted">{t('timeline.date.day')}</span>
        <input
          className="w-20 rounded bg-raised px-3 py-2 outline-none"
          type="number"
          min={1}
          max={monthDays}
          value={day}
          onChange={(e) => emit(Number(e.target.value) || 1, month, year)}
          aria-label={ariaLabels?.day ?? t('timeline.date.day')}
        />
      </span>
      <span className="flex flex-col gap-1">
        <span className="text-xs text-muted">{t('timeline.date.month')}</span>
        {calendar ? (
          <select
            className="rounded bg-raised px-3 py-2 outline-none"
            value={month}
            onChange={(e) => emit(day, Number(e.target.value), year)}
            aria-label={ariaLabels?.month ?? t('timeline.date.month')}
          >
            {calendar.months.map((m, i) => (
              <option key={i} value={i}>
                {m.name} ({t('timeline.date.daysInMonth', { count: m.days })})
              </option>
            ))}
          </select>
        ) : (
          <input
            className="w-20 rounded bg-raised px-3 py-2 outline-none"
            type="number"
            min={1}
            max={12}
            value={month + 1}
            onChange={(e) => emit(day, Math.max(0, Math.min(11, (Number(e.target.value) || 1) - 1)), year)}
            aria-label={ariaLabels?.month ?? t('timeline.date.month')}
          />
        )}
      </span>
      <span className="flex flex-col gap-1">
        <span className="text-xs text-muted">{yearRequired ? t('timeline.date.year') : t('timeline.date.yearOptional')}</span>
        <input
          className="w-24 rounded bg-raised px-3 py-2 outline-none"
          type="number"
          min={1}
          value={year ?? (yearRequired ? 1 : '')}
          placeholder="—"
          onChange={(e) =>
            emit(day, month, e.target.value === '' ? (yearRequired ? 1 : null) : Math.max(1, Number(e.target.value) || 1))
          }
          aria-label={ariaLabels?.year ?? t('timeline.date.year')}
        />
      </span>
      {parsed && !yearRequired && (
        <button
          className="rounded border border-line px-2 py-2 text-xs text-danger"
          onClick={() => onChange(undefined)}
          aria-label={t('timeline.date.clearAria')}
        >
          {t('timeline.date.clear')}
        </button>
      )}
    </span>
  )
}
