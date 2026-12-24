import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Card, CardBirthday, TimelineEvent, WorldCalendar } from '@atlas/core'
import {
  cardBaseImagePath,
  formatFantasyDate,
  formatFantasyDateShort,
  formatTimelineDuration,
  layoutTimelineBars,
  timelineEventDurationDays,
  timelineEventEnd,
  timelineGapLabel,
} from '@atlas/core/browser'
import { isPdfMedia, isVideoMedia, mediaUrl } from '../lib/media'
import { safeCall } from '../lib/safeApi'
import { useLocale, useT } from '../store/locale'
import { usePlayerMode } from '../store/player'
import { useWorkspace } from '../store/workspace'
import { ConfirmDialog } from './ConfirmDialog'
import { TypeFallback } from '../lib/typeGlyphs'

/** Cores prontas do evento (0.6.34) — tons que combinam com o pergaminho. */
const EVENT_COLORS = ['#b5542d', '#c9a227', '#5d7a4a', '#3e6b7e', '#6b4e8e', '#8e3b54', '#4a4a55']

/**
 * Linha do tempo (Fase 3, 0.4.0): calendário de fantasia configurável do
 * mundo + eventos datados nele, em ordem cronológica. Clicar num evento
 * com card ligado abre o card.
 */
export function TimelineView({ worldId, onOpenCard }: { worldId: string; onOpenCard: (id: string) => void }) {
  const t = useT()
  const locale = useLocale((s) => s.locale)
  const cards = useWorkspace((s) => s.cards)
  const cardTypes = useWorkspace((s) => s.cardTypes)
  const media = useWorkspace((s) => s.media)
  const ensureMediaItems = useWorkspace((s) => s.ensureMediaItems)
  const readOnly = usePlayerMode()
  const [calendar, setCalendar] = useState<WorldCalendar | null>(null)
  const [events, setEvents] = useState<TimelineEvent[]>([])
  const [birthdays, setBirthdays] = useState<CardBirthday[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [showCalendar, setShowCalendar] = useState(false)
  const [calendarDraft, setCalendarDraft] = useState<WorldCalendar | null>(null)
  const [eventToDelete, setEventToDelete] = useState<TimelineEvent | null>(null)

  // Novo evento / editar evento (0.6.34: duração, cor e capa próprios).
  const [editingId, setEditingId] = useState<string | null>(null)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [day, setDay] = useState(1)
  const [month, setMonth] = useState(0)
  const [year, setYear] = useState(1)
  const [hasEnd, setHasEnd] = useState(false)
  const [endDay, setEndDay] = useState(1)
  const [endMonth, setEndMonth] = useState(0)
  const [endYear, setEndYear] = useState(1)
  const [color, setColor] = useState('')
  const [coverId, setCoverId] = useState('')
  const [cardId, setCardId] = useState('')
  // Vista da linha do tempo: vertical (cards) ou horizontal (barras).
  const [viewMode, setViewMode] = useState<'vertical' | 'horizontal'>('vertical')
  const [zoom, setZoom] = useState(1)
  const barsScrollRef = useRef<HTMLDivElement | null>(null)
  const [barsWidth, setBarsWidth] = useState(900)

  const loadBirthdays = useCallback(async () => {
    try {
      const list = await safeCall(t('timeline.birthdays.loadError'), () => window.atlas.timeline.birthdays(worldId))
      setBirthdays(list)
    } catch {
      // A seção de aniversários fica vazia em vez de quebrar a tela.
      setBirthdays([])
    }
  }, [worldId])

  const load = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    // Calendário e eventos carregam separados (0.4.1): antes, um
    // `Promise.all` fazia o erro dos eventos derrubar o calendário junto,
    // e a tela ficava travada em "Carregando a linha do tempo…" sem o
    // botão de tentar de novo.
    try {
      const cal = await safeCall(t('timeline.calendar.loadError'), () => window.atlas.calendar.get(worldId))
      setCalendar(cal)
      setCalendarDraft(cal)
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : String(err))
    }
    try {
      const evts = await safeCall(t('timeline.events.loadError'), () => window.atlas.timeline.list(worldId))
      setEvents(evts)
    } catch (err) {
      setLoadError((prev) => prev ?? (err instanceof Error ? err.message : String(err)))
    }
    await loadBirthdays()
    setLoading(false)
  }, [worldId, loadBirthdays])

  useEffect(() => {
    void load()
  }, [load])

  // Largura real da vista horizontal (o zoom estica além dela e rola).
  useEffect(() => {
    if (viewMode !== 'horizontal') return
    const el = barsScrollRef.current
    if (!el) return
    const update = () => setBarsWidth(Math.max(320, el.clientWidth - 2))
    update()
    const observer = new ResizeObserver(update)
    observer.observe(el)
    return () => observer.disconnect()
  }, [viewMode, events.length])

  // Os aniversários vêm das propriedades dos cards — se um card muda (ex.:
  // a data de nascimento foi editada no editor), recarrega a lista.
  useEffect(() => {
    if (!calendar) return
    void loadBirthdays()
  }, [cards, calendar, loadBirthdays])

  const monthDays = calendar?.months[month]?.days ?? 30
  const cardsById = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards])
  const mediaById = useMemo(() => new Map(media.map((m) => [m.id, m])), [media])
  const coverOptions = useMemo(
    () => media.filter((m) => !isPdfMedia(m) && m.type !== 'document'),
    [media],
  )
  // Capas dos eventos e dos cards ligados podem não estar na lista do
  // mundo — busca por id, como a lista de cards faz (0.6.6).
  useEffect(() => {
    void ensureMediaItems([
      ...events.map((e) => e.coverMediaId),
      ...events.map((e) => (e.cardId ? cardsById.get(e.cardId)?.coverMediaId : null)),
    ])
  }, [events, cardsById, media, ensureMediaItems])
  // O próximo aniversário é o que está a menos dias da data atual do mundo.
  const nextBirthdayId = useMemo(() => {
    let best: CardBirthday | null = null
    for (const b of birthdays) {
      if (b.daysUntil === null) continue
      if (best === null || b.daysUntil < (best.daysUntil ?? Infinity)) best = b
    }
    return best?.cardId ?? null
  }, [birthdays])

  const saveCalendar = async () => {
    if (!calendarDraft) return
    const saved = await safeCall(t('timeline.calendar.saveError'), () => window.atlas.calendar.save(worldId, calendarDraft))
    setCalendar(saved)
    setCalendarDraft(saved)
    setShowCalendar(false)
    // A data dos eventos pode ter mudado de validade — recarrega a lista.
    const evts = await safeCall(t('timeline.events.loadError'), () => window.atlas.timeline.list(worldId))
    setEvents(evts)
    // O calendário mudou: a ordem e os dias até os aniversários também.
    await loadBirthdays()
  }

  const sortEvents = (list: TimelineEvent[]) =>
    [...list].sort((a, b) => a.year - b.year || a.month - b.month || a.day - b.day)

  const resetForm = () => {
    setEditingId(null)
    setTitle('')
    setDescription('')
    setHasEnd(false)
    setColor('')
    setCoverId('')
    setCardId('')
  }

  const startEdit = (event: TimelineEvent) => {
    setEditingId(event.id)
    setTitle(event.title)
    setDescription(event.description)
    setDay(event.day)
    setMonth(event.month)
    setYear(event.year)
    const end = timelineEventEnd(event)
    setHasEnd(end !== null)
    setEndDay(end?.day ?? event.day)
    setEndMonth(end?.month ?? event.month)
    setEndYear(end?.year ?? event.year)
    setColor(event.color ?? '')
    setCoverId(event.coverMediaId ?? '')
    setCardId(event.cardId ?? '')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const saveEvent = async () => {
    if (!title.trim() || readOnly) return
    const input = {
      title: title.trim(),
      description,
      day,
      month,
      year,
      endDay: hasEnd ? endDay : null,
      endMonth: hasEnd ? endMonth : null,
      endYear: hasEnd ? endYear : null,
      color: color === '' ? null : color,
      coverMediaId: coverId === '' ? null : coverId,
      cardId: cardId === '' ? null : cardId,
    }
    if (editingId) {
      const updated = await safeCall(t('timeline.events.updateError'), () =>
        window.atlas.timeline.update(editingId, input),
      )
      setEvents((prev) => sortEvents(prev.map((e) => (e.id === updated.id ? updated : e))))
    } else {
      const created = await safeCall(t('timeline.events.createError'), () =>
        window.atlas.timeline.create(worldId, input),
      )
      setEvents((prev) => sortEvents([...prev, created]))
    }
    resetForm()
  }

  const deleteEvent = async () => {
    if (!eventToDelete) return
    await safeCall(t('timeline.events.deleteError'), () => window.atlas.timeline.remove(eventToDelete.id))
    setEvents((prev) => prev.filter((e) => e.id !== eventToDelete.id))
    setEventToDelete(null)
  }

  if (loading) {
    return <p className="text-muted">{t('timeline.loading')}</p>
  }

  if (!calendar) {
    return (
      <div className="flex flex-col items-start gap-3 rounded-xl border border-line bg-panel p-5">
        <h2 className="font-serif text-2xl">{t('nav.timeline')}</h2>
        <p className="text-sm text-danger">{t('timeline.loadFailed', { error: loadError ?? t('timeline.unknownError') })}</p>
        <button className="rounded bg-accent px-4 py-2 text-sm font-medium text-accent-ink" onClick={() => void load()}>
          {t('common.retry')}
        </button>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-serif text-2xl">{t('nav.timeline')}</h2>
          <p className="text-sm text-muted">
            {calendar.months.length} {calendar.months.length === 1 ? t('timeline.summary.month.one') : t('timeline.summary.month.other')} · {t('timeline.summary.week', { count: calendar.weekdays.length })}
            {calendar.moons.length > 0 && ` · ${calendar.moons.map((m) => t('timeline.summary.moon', { name: m.name, days: m.cycleDays })).join(', ')}`}
          </p>
        </div>
        {!readOnly && (
        <button
          className="rounded border border-line px-3 py-2 text-sm"
          onClick={() => {
            setCalendarDraft(calendar)
            setShowCalendar((v) => !v)
          }}
        >
          {showCalendar ? t('timeline.calendar.close') : t('timeline.calendar.configure')}
        </button>
        )}
      </div>

      {showCalendar && calendarDraft && (
        <section className="flex flex-col gap-4 rounded-xl border border-line bg-panel p-4" aria-label={t('timeline.calendar.configure')}>
          <h3 className="font-serif text-lg">{t('timeline.calendar.title')}</h3>
          <div>
            <span className="text-sm text-muted">{t('timeline.calendar.monthsLabel')}</span>
            <div className="mt-2 flex flex-col gap-2">
              {calendarDraft.months.map((m, i) => (
                <div key={i} className="flex items-center gap-2">
                  <span className="w-6 text-sm text-muted">{t('timeline.calendar.monthNumber', { n: i + 1 })}</span>
                  <input
                    className="min-w-0 flex-1 rounded bg-raised px-3 py-2 text-sm outline-none"
                    value={m.name}
                    onChange={(e) => {
                      const months = calendarDraft.months.map((x, j) => (j === i ? { ...x, name: e.target.value } : x))
                      setCalendarDraft({ ...calendarDraft, months })
                    }}
                    aria-label={t('timeline.calendar.monthNameAria', { n: i + 1 })}
                  />
                  <input
                    className="w-20 rounded bg-raised px-3 py-2 text-sm outline-none"
                    type="number"
                    min={1}
                    max={366}
                    value={m.days}
                    onChange={(e) => {
                      const days = Math.max(1, Math.min(366, Number(e.target.value) || 1))
                      const months = calendarDraft.months.map((x, j) => (j === i ? { ...x, days } : x))
                      setCalendarDraft({ ...calendarDraft, months })
                    }}
                    aria-label={t('timeline.calendar.monthDaysAria', { n: i + 1 })}
                  />
                  <span className="text-sm text-muted">{t('timeline.calendar.days')}</span>
                  <button
                    className="rounded border border-line px-2 py-1 text-sm text-danger"
                    onClick={() => setCalendarDraft({ ...calendarDraft, months: calendarDraft.months.filter((_, j) => j !== i) })}
                    disabled={calendarDraft.months.length <= 1}
                    aria-label={t('timeline.calendar.removeMonthAria', { name: m.name })}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
            <button
              className="mt-2 rounded border border-line px-3 py-1.5 text-sm"
              onClick={() => setCalendarDraft({ ...calendarDraft, months: [...calendarDraft.months, { name: t('timeline.calendar.newMonth', { n: calendarDraft.months.length + 1 }), days: 30 }] })}
            >
              {t('timeline.calendar.addMonth')}
            </button>
          </div>
          <div>
            <span className="text-sm text-muted">{t('timeline.calendar.weekdaysLabel')}</span>
            <input
              className="mt-1 w-full rounded bg-raised px-3 py-2 text-sm outline-none"
              value={calendarDraft.weekdays.join(', ')}
              onChange={(e) =>
                setCalendarDraft({ ...calendarDraft, weekdays: e.target.value.split(',').map((w) => w.trim()).filter((w) => w !== '') })
              }
              aria-label={t('timeline.calendar.weekdaysAria')}
            />
          </div>
          <div>
            <span className="text-sm text-muted">{t('timeline.calendar.moonsLabel')}</span>
            <div className="mt-2 flex flex-col gap-2">
              {calendarDraft.moons.map((moon, i) => (
                <div key={i} className="flex items-center gap-2">
                  <input
                    className="min-w-0 flex-1 rounded bg-raised px-3 py-2 text-sm outline-none"
                    value={moon.name}
                    onChange={(e) => {
                      const moons = calendarDraft.moons.map((x, j) => (j === i ? { ...x, name: e.target.value } : x))
                      setCalendarDraft({ ...calendarDraft, moons })
                    }}
                    aria-label={t('timeline.calendar.moonNameAria', { n: i + 1 })}
                  />
                  <input
                    className="w-20 rounded bg-raised px-3 py-2 text-sm outline-none"
                    type="number"
                    min={2}
                    max={366}
                    value={moon.cycleDays}
                    onChange={(e) => {
                      const cycleDays = Math.max(2, Math.min(366, Number(e.target.value) || 2))
                      const moons = calendarDraft.moons.map((x, j) => (j === i ? { ...x, cycleDays } : x))
                      setCalendarDraft({ ...calendarDraft, moons })
                    }}
                    aria-label={t('timeline.calendar.moonCycleAria', { n: i + 1 })}
                  />
                  <span className="text-sm text-muted">{t('timeline.calendar.days')}</span>
                  <button
                    className="rounded border border-line px-2 py-1 text-sm text-danger"
                    onClick={() => setCalendarDraft({ ...calendarDraft, moons: calendarDraft.moons.filter((_, j) => j !== i) })}
                    aria-label={t('timeline.calendar.removeMoonAria', { name: moon.name })}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
            <button
              className="mt-2 rounded border border-line px-3 py-1.5 text-sm"
              onClick={() => setCalendarDraft({ ...calendarDraft, moons: [...calendarDraft.moons, { name: t('timeline.calendar.newMoon'), cycleDays: 28 }] })}
            >
              {t('timeline.calendar.addMoon')}
            </button>
          </div>
          <div>
            <span className="text-sm text-muted">{t('timeline.calendar.currentDateTitle')}</span>
            <p className="text-xs text-muted">
              {t('timeline.calendar.currentDateHint')}
            </p>
            {calendarDraft.currentDate ? (
              <div className="mt-2 flex flex-wrap items-end gap-2">
                <label className="flex flex-col gap-1 text-sm">
                  <span className="text-muted">{t('timeline.date.day')}</span>
                  <input
                    className="w-20 rounded bg-raised px-3 py-2 outline-none"
                    type="number"
                    min={1}
                    max={calendarDraft.months[calendarDraft.currentDate.month]?.days ?? 30}
                    value={calendarDraft.currentDate.day}
                    onChange={(e) => {
                      const days = calendarDraft.months[calendarDraft.currentDate!.month]?.days ?? 30
                      const day = Math.max(1, Math.min(days, Number(e.target.value) || 1))
                      setCalendarDraft({ ...calendarDraft, currentDate: { ...calendarDraft.currentDate!, day } })
                    }}
                    aria-label={t('timeline.date.day')}
                  />
                </label>
                <label className="flex flex-col gap-1 text-sm">
                  <span className="text-muted">{t('timeline.date.month')}</span>
                  <select
                    className="rounded bg-raised px-3 py-2 outline-none"
                    value={calendarDraft.currentDate.month}
                    onChange={(e) => {
                      const m = Number(e.target.value)
                      const days = calendarDraft.months[m]?.days ?? 30
                      setCalendarDraft({
                        ...calendarDraft,
                        currentDate: { ...calendarDraft.currentDate!, month: m, day: Math.min(calendarDraft.currentDate!.day, days) },
                      })
                    }}
                    aria-label={t('timeline.date.month')}
                  >
                    {calendarDraft.months.map((m, i) => (
                      <option key={i} value={i}>
                        {m.name} ({t('timeline.date.daysInMonth', { count: m.days })})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-sm">
                  <span className="text-muted">{t('timeline.date.year')}</span>
                  <input
                    className="w-24 rounded bg-raised px-3 py-2 outline-none"
                    type="number"
                    min={1}
                    value={calendarDraft.currentDate.year}
                    onChange={(e) => {
                      const year = Math.max(1, Number(e.target.value) || 1)
                      setCalendarDraft({ ...calendarDraft, currentDate: { ...calendarDraft.currentDate!, year } })
                    }}
                    aria-label={t('timeline.date.year')}
                  />
                </label>
                <button
                  className="rounded border border-line px-3 py-2 text-sm text-danger"
                  onClick={() => setCalendarDraft({ ...calendarDraft, currentDate: null })}
                >
                  {t('timeline.calendar.clearCurrentDate')}
                </button>
              </div>
            ) : (
              <button
                className="mt-2 rounded border border-line px-3 py-1.5 text-sm"
                onClick={() => setCalendarDraft({ ...calendarDraft, currentDate: { day: 1, month: 0, year: 1 } })}
              >
                {t('timeline.calendar.setCurrentDate')}
              </button>
            )}
          </div>
          <div>
            <button className="rounded bg-accent px-4 py-2 text-sm font-medium text-accent-ink" onClick={() => void saveCalendar()}>
              {t('timeline.calendar.save')}
            </button>
          </div>
        </section>
      )}

      {!readOnly && (
      <section className="flex flex-col gap-2 rounded-xl border border-line bg-panel p-4" aria-label={editingId ? t('timeline.events.editTitle') : t('timeline.events.newTitle')}>
        <h3 className="font-serif text-lg">{editingId ? t('timeline.events.editTitle') : t('timeline.events.newTitle')}</h3>
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex min-w-48 flex-1 flex-col gap-1 text-sm">
            <span className="text-muted">{t('timeline.events.titleLabel')}</span>
            <input
              className="rounded bg-raised px-3 py-2 outline-none"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t('timeline.events.titlePlaceholder')}
            />
          </label>
          <span className="pb-2 text-sm font-medium text-muted">{t('timeline.events.startLabel')}</span>
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-muted">{t('timeline.date.day')}</span>
            <input
              className="w-20 rounded bg-raised px-3 py-2 outline-none"
              type="number"
              min={1}
              max={monthDays}
              value={day}
              onChange={(e) => setDay(Math.max(1, Math.min(monthDays, Number(e.target.value) || 1)))}
              aria-label={t('timeline.events.dayAria')}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-muted">{t('timeline.date.month')}</span>
            <select
              className="rounded bg-raised px-3 py-2 outline-none"
              value={month}
              onChange={(e) => {
                const m = Number(e.target.value)
                setMonth(m)
                setDay((d) => Math.min(d, calendar.months[m]?.days ?? 30))
              }}
              aria-label={t('timeline.events.monthAria')}
            >
              {calendar.months.map((m, i) => (
                <option key={i} value={i}>
                  {m.name} ({t('timeline.date.daysInMonth', { count: m.days })})
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-muted">{t('timeline.date.year')}</span>
            <input
              className="w-24 rounded bg-raised px-3 py-2 outline-none"
              type="number"
              min={1}
              value={year}
              onChange={(e) => setYear(Math.max(1, Number(e.target.value) || 1))}
              aria-label={t('timeline.events.yearAria')}
            />
          </label>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={hasEnd}
            onChange={(e) => {
              setHasEnd(e.target.checked)
              if (e.target.checked && endYear < year) {
                setEndDay(day)
                setEndMonth(month)
                setEndYear(year)
              }
            }}
          />
          {t('timeline.events.hasEnd')}
        </label>
        {hasEnd && (
          <div className="flex flex-wrap items-end gap-2">
            <span className="pb-2 text-sm font-medium text-muted">{t('timeline.events.endLabel')}</span>
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-muted">{t('timeline.date.day')}</span>
              <input
                className="w-20 rounded bg-raised px-3 py-2 outline-none"
                type="number"
                min={1}
                max={calendar.months[endMonth]?.days ?? 30}
                value={endDay}
                onChange={(e) =>
                  setEndDay(Math.max(1, Math.min(calendar.months[endMonth]?.days ?? 30, Number(e.target.value) || 1)))
                }
                aria-label={t('timeline.events.endDayAria')}
              />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-muted">{t('timeline.date.month')}</span>
              <select
                className="rounded bg-raised px-3 py-2 outline-none"
                value={endMonth}
                onChange={(e) => {
                  const m = Number(e.target.value)
                  setEndMonth(m)
                  setEndDay((d) => Math.min(d, calendar.months[m]?.days ?? 30))
                }}
                aria-label={t('timeline.events.endMonthAria')}
              >
                {calendar.months.map((m, i) => (
                  <option key={i} value={i}>
                    {m.name} ({t('timeline.date.daysInMonth', { count: m.days })})
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-muted">{t('timeline.date.year')}</span>
              <input
                className="w-24 rounded bg-raised px-3 py-2 outline-none"
                type="number"
                min={1}
                value={endYear}
                onChange={(e) => setEndYear(Math.max(1, Number(e.target.value) || 1))}
                aria-label={t('timeline.events.endYearAria')}
              />
            </label>
          </div>
        )}
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-muted">{t('timeline.events.linkedCardLabel')}</span>
            <select
              className="rounded bg-raised px-3 py-2 outline-none"
              value={cardId}
              onChange={(e) => setCardId(e.target.value)}
              aria-label={t('timeline.events.linkedCardAria')}
            >
              <option value="">{t('timeline.events.noCard')}</option>
              {cards.map((c: Card) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-muted">{t('timeline.events.coverLabel')}</span>
            <select
              className="max-w-56 rounded bg-raised px-3 py-2 outline-none"
              value={coverId}
              onChange={(e) => setCoverId(e.target.value)}
              aria-label={t('timeline.events.coverAria')}
            >
              <option value="">{t('timeline.events.coverNone')}</option>
              {coverOptions.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
          <div className="flex flex-col gap-1 text-sm">
            <span className="text-muted">{t('timeline.events.colorLabel')}</span>
            <div className="flex items-center gap-1.5 pb-1">
              <button
                type="button"
                className={`flex h-7 w-7 items-center justify-center rounded-full border text-xs ${color === '' ? 'border-accent ring-2 ring-accent' : 'border-line'}`}
                onClick={() => setColor('')}
                aria-label={t('timeline.events.colorNone')}
                title={t('timeline.events.colorNone')}
              >
                ∅
              </button>
              {EVENT_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  className={`h-7 w-7 rounded-full border ${color === c ? 'border-accent ring-2 ring-accent' : 'border-line'}`}
                  style={{ background: c }}
                  onClick={() => setColor(c)}
                  aria-label={t('timeline.events.colorAria', { color: c })}
                  title={c}
                />
              ))}
              <input
                type="color"
                className="h-7 w-9 cursor-pointer rounded border border-line bg-raised"
                value={color === '' ? '#b5542d' : color}
                onChange={(e) => setColor(e.target.value)}
                aria-label={t('timeline.events.colorLabel')}
              />
            </div>
          </div>
        </div>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-muted">{t('timeline.events.descriptionLabel')}</span>
          <textarea
            spellCheck
            lang={locale}
            className="min-h-16 rounded bg-raised px-3 py-2 outline-none"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={t('timeline.events.descriptionPlaceholder')}
          />
        </label>
        <div className="flex gap-2">
          <button
            className="rounded bg-accent px-4 py-2 text-sm font-medium text-accent-ink disabled:opacity-40"
            disabled={!title.trim()}
            onClick={() => void saveEvent()}
          >
            {editingId ? t('timeline.events.save') : t('timeline.events.add')}
          </button>
          {editingId && (
            <button className="rounded border border-line px-4 py-2 text-sm" onClick={resetForm}>
              {t('timeline.events.cancel')}
            </button>
          )}
        </div>
      </section>
      )}

      <section aria-label={t('timeline.events.title', { count: events.length })}>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-serif text-lg">{t('timeline.events.title', { count: events.length })}</h3>
          {events.length > 0 && (
            <div className="flex items-center gap-1" role="group" aria-label={t('timeline.view.groupAria')}>
              <button
                className={`rounded px-3 py-1.5 text-sm ${viewMode === 'vertical' ? 'bg-accent font-medium text-accent-ink' : 'border border-line'}`}
                onClick={() => setViewMode('vertical')}
                aria-pressed={viewMode === 'vertical'}
              >
                {t('timeline.view.vertical')}
              </button>
              <button
                className={`rounded px-3 py-1.5 text-sm ${viewMode === 'horizontal' ? 'bg-accent font-medium text-accent-ink' : 'border border-line'}`}
                onClick={() => setViewMode('horizontal')}
                aria-pressed={viewMode === 'horizontal'}
              >
                {t('timeline.view.horizontal')}
              </button>
              {viewMode === 'horizontal' && (
                <>
                  <button
                    className="rounded border border-line px-2.5 py-1.5 text-sm"
                    onClick={() => setZoom((z) => Math.max(1, z / 1.6))}
                    aria-label={t('timeline.view.zoomOut')}
                    title={t('timeline.view.zoomOut')}
                  >
                    −
                  </button>
                  <button
                    className="rounded border border-line px-2.5 py-1.5 text-sm"
                    onClick={() => setZoom((z) => Math.min(200, z * 1.6))}
                    aria-label={t('timeline.view.zoomIn')}
                    title={t('timeline.view.zoomIn')}
                  >
                    +
                  </button>
                  <button
                    className="rounded border border-line px-2.5 py-1.5 text-sm"
                    onClick={() => setZoom(1)}
                    aria-label={t('timeline.view.zoomFit')}
                    title={t('timeline.view.zoomFit')}
                  >
                    ⛶
                  </button>
                </>
              )}
            </div>
          )}
        </div>
        {events.length === 0 ? (
          <p className="text-sm text-muted">{t('timeline.events.empty')}</p>
        ) : viewMode === 'vertical' ? (
          <ol className="relative flex flex-col" aria-label={t('timeline.view.vertical')}>
            {events.map((event, index) => {
              const linked = event.cardId ? cardsById.get(event.cardId) : undefined
              const linkedType = linked ? cardTypes.find((ct) => ct.id === linked.typeId) : undefined
              const cover =
                (event.coverMediaId ? mediaById.get(event.coverMediaId) : undefined) ??
                (linked?.coverMediaId ? mediaById.get(linked.coverMediaId) : undefined)
              const baseImage = !cover && linked ? cardBaseImagePath(linkedType) : null
              const end = timelineEventEnd(event)
              const durationDays = timelineEventDurationDays(calendar, event)
              const accent = event.color ?? linkedType?.color ?? 'var(--accent)'
              const previous = index > 0 ? events[index - 1] : null
              return (
                <li key={event.id} className="relative flex gap-3 pb-5 sm:gap-4">
                  {/* Data e salto à esquerda do eixo */}
                  <div className="w-28 shrink-0 pt-3 text-right sm:w-40">
                    <p className="text-sm font-medium leading-tight">
                      {formatFantasyDateShort(calendar, event, locale)}
                    </p>
                    {previous && (
                      <p className="mt-1 text-xs italic text-muted">
                        {timelineGapLabel(calendar, previous, event, locale)}
                      </p>
                    )}
                  </div>
                  {/* Eixo com marcador em losango */}
                  <div className="relative flex w-5 shrink-0 justify-center" aria-hidden>
                    <span className="absolute inset-y-0 w-0.5 bg-line" />
                    <span
                      className="relative mt-4 h-3 w-3 rotate-45 border-2 bg-panel"
                      style={{ borderColor: accent }}
                    />
                  </div>
                  {/* Card do evento */}
                  <article
                    className="min-w-0 flex-1 overflow-hidden rounded-xl border border-line bg-panel"
                    style={{ borderTop: `3px solid ${accent}` }}
                  >
                    {(cover || baseImage) && (
                      <button
                        className="block w-full"
                        onClick={() => (linked ? onOpenCard(linked.id) : !readOnly && startEdit(event))}
                        aria-label={linked ? t('timeline.events.openCardAria', { title: event.title }) : t('timeline.events.editAria', { title: event.title })}
                      >
                        {cover && isVideoMedia(cover) ? (
                          <video src={mediaUrl(cover.filePath)} className="h-36 w-full object-cover" preload="metadata" muted />
                        ) : (
                          <img
                            src={cover ? mediaUrl(cover.filePath) : baseImage!}
                            alt=""
                            className="h-36 w-full object-cover"
                            loading="lazy"
                          />
                        )}
                      </button>
                    )}
                    <div className="flex flex-col gap-1 p-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex min-w-0 items-start gap-2">
                          <span
                            className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm"
                            style={{ background: accent, color: '#fff8ec' }}
                            aria-hidden
                          >
                            {linkedType ? (
                              <TypeFallback icon={linkedType.icon} initial={event.title.trim().charAt(0).toUpperCase() || '?'} size={16} />
                            ) : (
                              '◆'
                            )}
                          </span>
                          <div className="min-w-0">
                            <button
                              className="text-left font-serif text-lg font-medium leading-tight hover:underline"
                              onClick={() => (linked ? onOpenCard(linked.id) : !readOnly && startEdit(event))}
                              aria-label={linked ? t('timeline.events.openCardAria', { title: event.title }) : t('timeline.events.editAria', { title: event.title })}
                            >
                              {event.title}
                            </button>
                            <p className="text-sm text-muted">
                              {formatFantasyDate(calendar, event, locale)}
                              {end && (
                                <>
                                  {' – '}
                                  {formatFantasyDate(calendar, end, locale)}
                                  {durationDays > 0 && (
                                    <span className="font-medium text-ink">
                                      {' ('}
                                      {formatTimelineDuration(calendar, durationDays, locale)}
                                      {')'}
                                    </span>
                                  )}
                                </>
                              )}
                            </p>
                          </div>
                        </div>
                        {!readOnly && (
                          <div className="flex shrink-0 gap-1">
                            <button
                              className="rounded border border-line px-2 py-1 text-xs"
                              onClick={() => startEdit(event)}
                              aria-label={t('timeline.events.editAria', { title: event.title })}
                            >
                              ✎
                            </button>
                            <button
                              className="rounded border border-line px-2 py-1 text-xs text-danger"
                              onClick={() => setEventToDelete(event)}
                              aria-label={t('timeline.events.deleteAria', { title: event.title })}
                            >
                              {t('timeline.delete')}
                            </button>
                          </div>
                        )}
                      </div>
                      {event.description && <p className="whitespace-pre-wrap text-sm">{event.description}</p>}
                      {linked && (
                        <button className="self-start text-sm text-accent hover:underline" onClick={() => onOpenCard(linked.id)}>
                          → {t('timeline.events.linkedCard', { title: linked.title })}
                        </button>
                      )}
                    </div>
                  </article>
                </li>
              )
            })}
          </ol>
        ) : (
          <div>
            <p className="mb-2 text-xs text-muted">{t('timeline.view.horizontalHint')}</p>
            <div
              ref={barsScrollRef}
              className="overflow-x-auto rounded-xl border border-line bg-panel"
              aria-label={t('timeline.view.horizontal')}
              onWheel={(e) => {
                if (!e.ctrlKey) return
                e.preventDefault()
                setZoom((z) => Math.max(1, Math.min(200, z * (e.deltaY < 0 ? 1.25 : 0.8))))
              }}
            >
              {(() => {
                const layout = layoutTimelineBars(calendar, events, { widthPx: barsWidth, zoom, locale })
                const byId = new Map(events.map((e) => [e.id, e]))
                const laneHeight = 44
                const height = 34 + Math.max(1, layout.lanes) * laneHeight + 10
                return (
                  <div className="relative" style={{ width: layout.widthPx, height }}>
                    {layout.ticks.map((tick) => (
                      <div key={tick.day} className="absolute inset-y-0" style={{ left: tick.x }} aria-hidden>
                        <span className="absolute inset-y-0 border-l border-dashed border-line opacity-70" />
                        <span className="absolute left-1 top-1 whitespace-nowrap text-[11px] text-muted">{tick.label}</span>
                      </div>
                    ))}
                    {layout.bars.map((bar) => {
                      const event = byId.get(bar.eventId)!
                      const linked = event.cardId ? cardsById.get(event.cardId) : undefined
                      const linkedType = linked ? cardTypes.find((ct) => ct.id === linked.typeId) : undefined
                      const accent = event.color ?? linkedType?.color ?? 'var(--accent)'
                      const end = timelineEventEnd(event)
                      const durationDays = timelineEventDurationDays(calendar, event)
                      const label = end && durationDays > 0
                        ? `${event.title} (${formatTimelineDuration(calendar, durationDays, locale)})`
                        : event.title
                      return (
                        <button
                          key={bar.eventId}
                          className="absolute flex items-center overflow-hidden rounded-md px-2 text-left text-xs font-medium text-white shadow-sm hover:brightness-110"
                          style={{
                            left: bar.x,
                            width: bar.width,
                            top: 30 + bar.lane * laneHeight,
                            height: 30,
                            background: accent,
                            minWidth: 10,
                          }}
                          title={`${event.title} — ${formatFantasyDate(calendar, event, locale)}${end ? ` – ${formatFantasyDate(calendar, end, locale)}` : ''}`}
                          aria-label={linked ? t('timeline.events.openCardAria', { title: event.title }) : t('timeline.events.editAria', { title: event.title })}
                          onClick={() => (linked ? onOpenCard(linked.id) : !readOnly && startEdit(event))}
                        >
                          <span className="truncate">{bar.width >= 56 ? label : ''}</span>
                        </button>
                      )
                    })}
                  </div>
                )
              })()}
            </div>
          </div>
        )}
      </section>

      <section aria-label={t('timeline.birthdays.title', { count: birthdays.length })}>
        <h3 className="mb-2 font-serif text-lg">{t('timeline.birthdays.title', { count: birthdays.length })}</h3>
        {birthdays.length === 0 ? (
          <p className="text-sm text-muted">
            {t('timeline.birthdays.empty')}
          </p>
        ) : (
          <ol className="flex flex-col gap-2">
            {birthdays.map((b) => (
              <li key={b.cardId} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-line bg-panel p-3">
                <button className="font-medium text-accent hover:underline" onClick={() => onOpenCard(b.cardId)}>
                  {b.title}
                </button>
                <span className="text-sm text-muted">{formatFantasyDateShort(calendar, b, locale)}</span>
                {b.daysUntil !== null && (
                  <span className="text-sm">
                    {b.daysUntil === 0 ? (
                      <span className="font-medium text-accent">{t('timeline.birthdays.today')}</span>
                    ) : b.daysUntil === 1 ? (
                      t('timeline.birthdays.oneDayLeft')
                    ) : (
                      t('timeline.birthdays.daysLeft', { count: b.daysUntil })
                    )}
                    {b.nextAge !== null && ` · ${t('timeline.birthdays.nextAge', { age: b.nextAge })}`}
                  </span>
                )}
                {b.cardId === nextBirthdayId && b.daysUntil !== null && b.daysUntil > 0 && (
                  <span className="rounded bg-accent px-2 py-0.5 text-xs font-medium text-accent-ink">{t('timeline.birthdays.next')}</span>
                )}
              </li>
            ))}
          </ol>
        )}
        {birthdays.length > 0 && !calendar.currentDate && (
          <p className="mt-2 text-sm text-muted">
            {t('timeline.birthdays.setCurrentDateHint')}
          </p>
        )}
      </section>

      {eventToDelete !== null && (
        <ConfirmDialog
          title={t('timeline.events.deleteTitle')}
          message={t('timeline.events.deleteMessage', { title: eventToDelete.title })}
          confirmLabel={t('timeline.delete')}
          onCancel={() => setEventToDelete(null)}
          onConfirm={() => void deleteEvent()}
        />
      )}
    </div>
  )
}
