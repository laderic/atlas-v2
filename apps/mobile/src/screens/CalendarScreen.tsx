import { useMemo, useState } from 'react'
import {
  formatFantasyDate,
  getCalendar,
  isValidFantasyDate,
  saveCalendar,
  type FantasyDate,
  type WorldCalendar,
} from '@atlas/core'
import { errorMessage, useApp } from '../lib/appContext'
import { getWorldById } from '../lib/queries'

/**
 * Calendário do mundo no celular (0.7.5): meses, dias da semana, luas
 * e a data atual — o mesmo `WorldCalendar` do PC (`saveCalendar` do
 * núcleo). Sem isto, quem só tem celular ficava sem idade e sem
 * contagem de aniversários, porque a data atual só nascia no PC.
 */
export function CalendarScreen({ worldId }: { worldId: string }) {
  const { db, t, locale, navigate, rev, changed, showToast } = useApp()
  const world = useMemo(() => getWorldById(db, worldId), [db, worldId, rev])
  const saved = useMemo(() => getCalendar(db, worldId), [db, worldId, rev])

  const [months, setMonths] = useState(() => saved.months.map((m) => ({ ...m })))
  const [weekdays, setWeekdays] = useState<string[]>(() => [...saved.weekdays])
  const [moons, setMoons] = useState(() => saved.moons.map((m) => ({ ...m })))
  const [current, setCurrent] = useState<FantasyDate | null>(() =>
    saved.currentDate ? { ...saved.currentDate } : null,
  )

  const draft: WorldCalendar = { months, weekdays, moons, currentDate: current }
  const valid =
    months.length > 0 &&
    months.every((m) => m.name.trim() !== '' && Number.isInteger(m.days) && m.days >= 1 && m.days <= 366) &&
    weekdays.length > 0 &&
    weekdays.every((w) => w.trim() !== '') &&
    moons.every((m) => m.name.trim() !== '' && Number.isInteger(m.cycleDays) && m.cycleDays >= 2) &&
    (current === null || isValidFantasyDate(draft, current))

  const save = () => {
    if (!valid) {
      showToast(t('mobile.calendar.invalid'))
      return
    }
    try {
      saveCalendar(db, worldId, {
        months: months.map((m) => ({ name: m.name.trim(), days: m.days })),
        weekdays: weekdays.map((w) => w.trim()),
        moons: moons.map((m) => ({ name: m.name.trim(), cycleDays: m.cycleDays })),
        currentDate: current,
      })
      changed()
      showToast(t('mobile.calendar.saved'))
      navigate({ name: 'more', worldId })
    } catch (err) {
      showToast(errorMessage(locale, err))
    }
  }

  const setCurrentField = (patch: Partial<FantasyDate>) => {
    const base: FantasyDate = current ?? { day: 1, month: 0, year: 1 }
    setCurrent({ ...base, ...patch })
  }

  return (
    <div className="screen">
      <header className="app-header">
        <div>
          <h1 className="app-title">{t('mobile.calendar.title')}</h1>
          {world ? <p className="app-subtitle">{world.name}</p> : null}
        </div>
        <button
          type="button"
          className="icon-btn"
          aria-label={t('common.back')}
          onClick={() => navigate({ name: 'more', worldId })}
        >
          ←
        </button>
      </header>

      <p className="sheet-text">{t('mobile.calendar.hint')}</p>

      <div className="more-row">
        <h3>{t('mobile.calendar.currentDate')}</h3>
        {current ? (
          <>
            <p style={{ marginBottom: 10 }}>
              {isValidFantasyDate(draft, current)
                ? formatFantasyDate(draft, current, locale)
                : t('mobile.calendar.invalid')}
            </p>
            <div className="date-fields">
              <label className="field">
                <span className="field-label">{t('mobile.birth.day')}</span>
                <input
                  className="text-input"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  value={current.day}
                  onChange={(e) => setCurrentField({ day: Number(e.target.value) })}
                />
              </label>
              <label className="field">
                <span className="field-label">{t('mobile.birth.month')}</span>
                <select
                  className="select-input"
                  value={current.month}
                  onChange={(e) => setCurrentField({ month: Number(e.target.value) })}
                >
                  {months.map((m, i) => (
                    <option key={i} value={i}>
                      {m.name || `${i + 1}`}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span className="field-label">{t('mobile.timeline.year')}</span>
                <input
                  className="text-input"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  value={current.year}
                  onChange={(e) => setCurrentField({ year: Number(e.target.value) })}
                />
              </label>
            </div>
            <button
              type="button"
              className="btn btn--danger-soft"
              onClick={() => setCurrent(null)}
            >
              {t('mobile.calendar.clearCurrentDate')}
            </button>
          </>
        ) : (
          <>
            <p style={{ marginBottom: 10 }}>{t('mobile.calendar.noCurrentDate')}</p>
            <button
              type="button"
              className="btn btn--soft"
              onClick={() => setCurrent({ day: 1, month: 0, year: 1 })}
            >
              + {t('mobile.calendar.setCurrentDate')}
            </button>
          </>
        )}
      </div>

      <div className="more-row">
        <h3>{t('mobile.calendar.months')}</h3>
        {months.map((month, i) => (
          <div key={i} className="calendar-row">
            <input
              className="text-input calendar-row-main"
              value={month.name}
              placeholder={t('mobile.calendar.monthName')}
              onChange={(e) =>
                setMonths(months.map((m, j) => (j === i ? { ...m, name: e.target.value } : m)))
              }
            />
            <input
              className="text-input calendar-row-days"
              type="number"
              inputMode="numeric"
              min={1}
              max={366}
              value={month.days}
              aria-label={t('mobile.calendar.monthDays')}
              onChange={(e) =>
                setMonths(months.map((m, j) => (j === i ? { ...m, days: Number(e.target.value) } : m)))
              }
            />
            <span className="calendar-row-unit">{t('mobile.calendar.monthDays').toLowerCase()}</span>
            <button
              type="button"
              className="icon-btn icon-btn--ghost"
              aria-label={t('mobile.calendar.removeMonth')}
              disabled={months.length <= 1}
              onClick={() => {
                setMonths(months.filter((_, j) => j !== i))
                if (current && current.month >= months.length - 1) {
                  setCurrent({ ...current, month: Math.max(0, months.length - 2) })
                }
              }}
            >
              ✕
            </button>
          </div>
        ))}
        <button
          type="button"
          className="btn btn--soft"
          onClick={() => setMonths([...months, { name: '', days: 30 }])}
        >
          {t('mobile.calendar.addMonth')}
        </button>
      </div>

      <div className="more-row">
        <h3>{t('mobile.calendar.weekdays')}</h3>
        {weekdays.map((day, i) => (
          <div key={i} className="calendar-row">
            <input
              className="text-input calendar-row-main"
              value={day}
              placeholder={t('mobile.calendar.weekdayName')}
              onChange={(e) => setWeekdays(weekdays.map((w, j) => (j === i ? e.target.value : w)))}
            />
            <button
              type="button"
              className="icon-btn icon-btn--ghost"
              aria-label={t('common.delete')}
              disabled={weekdays.length <= 1}
              onClick={() => setWeekdays(weekdays.filter((_, j) => j !== i))}
            >
              ✕
            </button>
          </div>
        ))}
        <button
          type="button"
          className="btn btn--soft"
          onClick={() => setWeekdays([...weekdays, ''])}
        >
          {t('mobile.calendar.addWeekday')}
        </button>
      </div>

      <div className="more-row">
        <h3>{t('mobile.calendar.moons')}</h3>
        {moons.map((moon, i) => (
          <div key={i} className="calendar-row">
            <input
              className="text-input calendar-row-main"
              value={moon.name}
              placeholder={t('mobile.calendar.moonName')}
              onChange={(e) =>
                setMoons(moons.map((m, j) => (j === i ? { ...m, name: e.target.value } : m)))
              }
            />
            <input
              className="text-input calendar-row-days"
              type="number"
              inputMode="numeric"
              min={2}
              max={366}
              value={moon.cycleDays}
              aria-label={t('mobile.calendar.moonCycle')}
              onChange={(e) =>
                setMoons(moons.map((m, j) => (j === i ? { ...m, cycleDays: Number(e.target.value) } : m)))
              }
            />
            <span className="calendar-row-unit">{t('mobile.calendar.monthDays').toLowerCase()}</span>
            <button
              type="button"
              className="icon-btn icon-btn--ghost"
              aria-label={t('common.delete')}
              onClick={() => setMoons(moons.filter((_, j) => j !== i))}
            >
              ✕
            </button>
          </div>
        ))}
        <button
          type="button"
          className="btn btn--soft"
          onClick={() => setMoons([...moons, { name: '', cycleDays: 28 }])}
        >
          {t('mobile.calendar.addMoon')}
        </button>
      </div>

      <div className="btn-stack">
        <button type="button" className="btn" disabled={!valid} onClick={save}>
          {t('mobile.calendar.save')}
        </button>
        <button
          type="button"
          className="btn btn--soft"
          onClick={() => navigate({ name: 'more', worldId })}
        >
          {t('common.cancel')}
        </button>
      </div>
    </div>
  )
}
