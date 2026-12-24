import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Card, CardBirthday, TimelineEvent, WorldCalendar } from '@atlas/core'
import {
  calendarMonthGrid,
  calendarPresets,
  cardBaseImagePath,
  eraForYear,
  formatFantasyDate,
  formatFantasyDateShort,
  formatTimelineDuration,
  layoutBirthdayTimeline,
  layoutTimelineBars,
  parseGoToYearInput,
  searchCalendarEntries,
  shiftCalendarMonth,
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
import { MediaPickerModal } from './MediaPickerModal'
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
  const [showCoverPicker, setShowCoverPicker] = useState(false)
  const [cardId, setCardId] = useState('')
  // Vista da linha do tempo: vertical (cards) ou horizontal (barras).
  const [viewMode, setViewMode] = useState<'vertical' | 'horizontal'>('vertical')
  // Linha separada de aniversários (0.6.35): aba própria, fora dos eventos.
  const [tab, setTab] = useState<'events' | 'birthdays' | 'calendar'>('events')
  // Grade do calendário (0.6.36): mês mostrado, começa na data atual.
  const [gridYear, setGridYear] = useState<number | null>(null)
  const [gridMonth, setGridMonth] = useState<number | null>(null)
  // "Ir para" + busca da grade (0.6.37): pular direto a um ano distante
  // ou ao mês de um evento/aniversário, sem passar mês a mês.
  const [goDay, setGoDay] = useState('')
  const [goMonth, setGoMonth] = useState<number | null>(null)
  const [goYear, setGoYear] = useState('')
  const [goEra, setGoEra] = useState('')
  const [goInvalid, setGoInvalid] = useState(false)
  const [gridSearch, setGridSearch] = useState('')
  const [gridHighlight, setGridHighlight] = useState<{ day: number; month: number; year: number } | null>(null)
  const [birthdayZoom, setBirthdayZoom] = useState(1)
  const [birthdaysExpanded, setBirthdaysExpanded] = useState(false)
  const birthdayScrollRef = useRef<HTMLDivElement | null>(null)
  const [birthdayWidth, setBirthdayWidth] = useState(900)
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

  useEffect(() => {
    if (tab !== 'birthdays') return
    const el = birthdayScrollRef.current
    if (!el) return
    const update = () => setBirthdayWidth(Math.max(320, el.clientWidth - 2))
    update()
    const observer = new ResizeObserver(update)
    observer.observe(el)
    return () => observer.disconnect()
  }, [tab, birthdays.length])

  // Os aniversários vêm das propriedades dos cards — se um card muda (ex.:
  // a data de nascimento foi editada no editor), recarrega a lista.
  useEffect(() => {
    if (!calendar) return
    void loadBirthdays()
  }, [cards, calendar, loadBirthdays])

  const monthDays = calendar?.months[month]?.days ?? 30
  const cardsById = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards])
  const mediaById = useMemo(() => new Map(media.map((m) => [m.id, m])), [media])
  // Capas dos eventos e dos cards ligados podem não estar na lista do
  // mundo — busca por id, como a lista de cards faz (0.6.6).
  useEffect(() => {
    void ensureMediaItems([
      ...birthdays.map((b) => cardsById.get(b.cardId)?.coverMediaId),
      ...events.map((e) => e.coverMediaId),
      ...events.map((e) => (e.cardId ? cardsById.get(e.cardId)?.coverMediaId : null)),
    ])
  }, [events, birthdays, cardsById, media, ensureMediaItems])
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

      <div className="flex items-center gap-1" role="tablist" aria-label={t('timeline.tabs.aria')}>
        <button
          role="tab"
          aria-selected={tab === 'events'}
          className={`rounded-full px-4 py-1.5 text-sm ${tab === 'events' ? 'bg-accent font-medium text-accent-ink' : 'border border-line'}`}
          onClick={() => setTab('events')}
        >
          {t('timeline.tabs.events')}
        </button>
        <button
          role="tab"
          aria-selected={tab === 'birthdays'}
          className={`rounded-full px-4 py-1.5 text-sm ${tab === 'birthdays' ? 'bg-accent font-medium text-accent-ink' : 'border border-line'}`}
          onClick={() => setTab('birthdays')}
        >
          {t('timeline.tabs.birthdays')} ({birthdays.length})
        </button>
        <button
          role="tab"
          aria-selected={tab === 'calendar'}
          className={`rounded-full px-4 py-1.5 text-sm ${tab === 'calendar' ? 'bg-accent font-medium text-accent-ink' : 'border border-line'}`}
          onClick={() => setTab('calendar')}
        >
          {t('timeline.tabs.calendar')}
        </button>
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
            <span className="text-sm text-muted">{t('timeline.calendar.presetsLabel')}</span>
            <p className="text-xs text-muted">{t('timeline.calendar.presetsHint')}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {calendarPresets(locale).map((preset) => (
                <button
                  key={preset.id}
                  className="rounded border border-line px-3 py-1.5 text-sm"
                  onClick={() =>
                    setCalendarDraft({
                      ...calendarDraft,
                      months: preset.months,
                      weekdays: preset.weekdays,
                      moons: preset.moons,
                    })
                  }
                >
                  {t(`timeline.calendar.preset.${preset.id}`)}
                </button>
              ))}
            </div>
          </div>
          <div>
            <span className="text-sm text-muted">{t('timeline.calendar.erasLabel')}</span>
            <p className="text-xs text-muted">{t('timeline.calendar.erasHint')}</p>
            <div className="mt-2 flex flex-col gap-2">
              {(calendarDraft.eras ?? []).map((era, i) => (
                <div key={i} className="flex flex-wrap items-center gap-2">
                  <input
                    className="w-20 rounded bg-raised px-3 py-2 text-sm outline-none"
                    value={era.abbr}
                    onChange={(e) => {
                      const eras = (calendarDraft.eras ?? []).map((x, j) => (j === i ? { ...x, abbr: e.target.value } : x))
                      setCalendarDraft({ ...calendarDraft, eras })
                    }}
                    aria-label={t('timeline.calendar.eraAbbrAria', { n: i + 1 })}
                  />
                  <input
                    className="min-w-0 flex-1 rounded bg-raised px-3 py-2 text-sm outline-none"
                    value={era.name}
                    onChange={(e) => {
                      const eras = (calendarDraft.eras ?? []).map((x, j) => (j === i ? { ...x, name: e.target.value } : x))
                      setCalendarDraft({ ...calendarDraft, eras })
                    }}
                    aria-label={t('timeline.calendar.eraNameAria', { n: i + 1 })}
                  />
                  <input
                    className="w-24 rounded bg-raised px-3 py-2 text-sm outline-none"
                    type="number"
                    min={1}
                    value={era.startYear}
                    onChange={(e) => {
                      const startYear = Math.max(1, Number(e.target.value) || 1)
                      const eras = (calendarDraft.eras ?? []).map((x, j) => (j === i ? { ...x, startYear } : x))
                      setCalendarDraft({ ...calendarDraft, eras })
                    }}
                    aria-label={t('timeline.calendar.eraStartAria', { n: i + 1 })}
                  />
                  <label className="flex items-center gap-1.5 text-sm">
                    <input
                      type="checkbox"
                      checked={era.backward === true}
                      onChange={(e) => {
                        const eras = (calendarDraft.eras ?? []).map((x, j) =>
                          j === i ? { ...x, backward: e.target.checked } : x,
                        )
                        setCalendarDraft({ ...calendarDraft, eras })
                      }}
                    />
                    {t('timeline.calendar.eraBackward')}
                  </label>
                  <button
                    className="rounded border border-line px-2 py-1 text-sm text-danger"
                    onClick={() =>
                      setCalendarDraft({ ...calendarDraft, eras: (calendarDraft.eras ?? []).filter((_, j) => j !== i) })
                    }
                    aria-label={t('timeline.calendar.removeEraAria', { name: era.name })}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
            <button
              className="mt-2 rounded border border-line px-3 py-1.5 text-sm"
              onClick={() => {
                const eras = calendarDraft.eras ?? []
                const n = eras.length + 1
                setCalendarDraft({
                  ...calendarDraft,
                  eras: [
                    ...eras,
                    {
                      abbr: t('timeline.calendar.newEraAbbr', { n }),
                      name: t('timeline.calendar.newEraName', { n }),
                      startYear: eras.length > 0 ? Math.max(...eras.map((e) => e.startYear)) + 100 : 1,
                    },
                  ],
                })
              }}
            >
              {t('timeline.calendar.addEra')}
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

      {tab === 'events' && !readOnly && (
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
          <div className="flex flex-col gap-1 text-sm">
            <span className="text-muted">{t('timeline.events.coverLabel')}</span>
            <div className="flex items-center gap-2">
              {coverId && mediaById.get(coverId) ? (
                isVideoMedia(mediaById.get(coverId)!) ? (
                  <video
                    src={mediaUrl(mediaById.get(coverId)!.filePath)}
                    className="h-10 w-14 shrink-0 rounded-md border border-line object-cover"
                    preload="metadata"
                    muted
                  />
                ) : (
                  <img
                    src={mediaUrl(mediaById.get(coverId)!.filePath)}
                    alt=""
                    className="h-10 w-14 shrink-0 rounded-md border border-line object-cover"
                  />
                )
              ) : (
                <span className="flex h-10 w-14 shrink-0 items-center justify-center rounded-md border border-dashed border-line text-muted" aria-hidden>
                  ◆
                </span>
              )}
              <div className="flex min-w-0 flex-col items-start gap-0.5">
                <span className="max-w-48 truncate text-xs text-muted">
                  {coverId && mediaById.get(coverId) ? mediaById.get(coverId)!.name : t('timeline.events.coverNone')}
                </span>
                <span className="flex gap-1.5">
                  <button
                    type="button"
                    className="rounded bg-raised px-3 py-1.5 text-sm"
                    onClick={() => setShowCoverPicker(true)}
                    aria-label={t('timeline.events.coverAria')}
                  >
                    {t('timeline.events.coverChoose')}
                  </button>
                  {coverId && (
                    <button
                      type="button"
                      className="rounded border border-line px-3 py-1.5 text-sm text-muted hover:text-danger"
                      onClick={() => setCoverId('')}
                    >
                      {t('timeline.events.coverRemove')}
                    </button>
                  )}
                </span>
              </div>
            </div>
          </div>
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

      {tab === 'events' && (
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
                      const openEvent = () => (linked ? onOpenCard(linked.id) : !readOnly && startEdit(event))
                      const barTitle = `${event.title} — ${formatFantasyDate(calendar, event, locale)}${end ? ` – ${formatFantasyDate(calendar, end, locale)}` : ''}`
                      const barAria = linked
                        ? t('timeline.events.openCardAria', { title: event.title })
                        : t('timeline.events.editAria', { title: event.title })
                      return (
                        <span key={bar.eventId}>
                          <button
                            className="absolute flex items-center overflow-hidden rounded-md px-2 text-left text-xs font-medium text-white shadow-sm hover:brightness-110"
                            style={{
                              left: bar.x,
                              width: bar.width,
                              top: 30 + bar.lane * laneHeight,
                              height: 30,
                              background: accent,
                              minWidth: 10,
                            }}
                            title={barTitle}
                            aria-label={barAria}
                            onClick={openEvent}
                          >
                            {bar.labelSide === 'inside' && <span className="truncate">{bar.label}</span>}
                          </button>
                          {/* Título fora da barra (0.6.35): evento curto
                              continua com o nome visível ao lado da marca. */}
                          {bar.labelSide !== 'inside' && (
                            <button
                              className="absolute flex items-center whitespace-nowrap rounded bg-panel/85 px-1 text-left text-xs font-medium text-ink hover:underline"
                              style={{
                                left:
                                  bar.labelSide === 'right'
                                    ? bar.x + bar.width + 6
                                    : bar.x - 6 - bar.labelWidth,
                                width: bar.labelWidth,
                                top: 30 + bar.lane * laneHeight,
                                height: 30,
                              }}
                              title={barTitle}
                              aria-label={barAria}
                              onClick={openEvent}
                            >
                              <span className={bar.labelSide === 'left' ? 'ml-auto truncate' : 'truncate'}>
                                {bar.label}
                              </span>
                            </button>
                          )}
                        </span>
                      )
                    })}
                  </div>
                )
              })()}
            </div>
          </div>
        )}
      </section>
      )}

      {tab === 'calendar' && (() => {
        const shownYear = gridYear ?? calendar.currentDate?.year ?? events[0]?.year ?? 1
        const shownMonth = Math.min(gridMonth ?? calendar.currentDate?.month ?? events[0]?.month ?? 0, calendar.months.length - 1)
        const grid = calendarMonthGrid(calendar, shownYear, shownMonth)
        const era = eraForYear(calendar, shownYear)
        const monthStart = { day: 1, month: shownMonth, year: shownYear }
        const monthEnd = { day: grid.monthDays, month: shownMonth, year: shownYear }
        const dayNumber = (d: { day: number; month: number; year: number }) =>
          (d.year - 1) * calendar.months.reduce((sum, m) => sum + m.days, 0) +
          calendar.months.slice(0, d.month).reduce((sum, m) => sum + m.days, 0) +
          d.day
        const eventsOnDay = (day: number) =>
          events.filter((event) => {
            const end = timelineEventEnd(event) ?? event
            const start = Math.max(dayNumber(event), dayNumber(monthStart))
            const finish = Math.min(dayNumber(end), dayNumber(monthEnd))
            return start <= finish && dayNumber({ day, month: shownMonth, year: shownYear }) === start
          })
        const birthdaysOnDay = (day: number) => birthdays.filter((b) => b.month === shownMonth && b.day === day)
        const move = (delta: number) => {
          const next = shiftCalendarMonth(calendar, shownYear, shownMonth, delta)
          setGridYear(next.year)
          setGridMonth(next.month)
          setGridHighlight(null)
        }
        const jumpYears = (delta: number) => {
          setGridYear(Math.max(1, shownYear + delta))
          setGridMonth(shownMonth)
          setGridHighlight(null)
        }
        const eras = calendar.eras ?? []
        const goTo = () => {
          const year = parseGoToYearInput(calendar, goYear, goEra === '' ? null : goEra)
          if (year === null) {
            setGoInvalid(true)
            return
          }
          const month = Math.min(goMonth ?? shownMonth, calendar.months.length - 1)
          const dayText = goDay.trim()
          const day = dayText === '' ? null : Number(dayText)
          if (day !== null && (!Number.isInteger(day) || day < 1 || day > calendar.months[month].days)) {
            setGoInvalid(true)
            return
          }
          setGoInvalid(false)
          setGridYear(year)
          setGridMonth(month)
          setGridHighlight(day === null ? null : { day, month, year })
        }
        const searchHits = searchCalendarEntries(events, birthdays, gridSearch)
        const goToHit = (hit: (typeof searchHits)[number]) => {
          const year = hit.year ?? shownYear
          setGridYear(year)
          setGridMonth(hit.month)
          setGridHighlight({ day: hit.day, month: hit.month, year })
        }
        const inputClass = 'rounded border border-line bg-raised px-2 py-1.5 text-sm'
        return (
          <section aria-label={t('timeline.tabs.calendar')} className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-serif text-lg">
                {calendar.months[shownMonth]?.name} ·{' '}
                {era ? `${era.yearInEra} ${era.era.abbr} — ${era.era.name}` : shownYear}
              </h3>
              <div className="flex flex-wrap items-center gap-1">
                {[-100, -10, -1].map((delta) => (
                  <button
                    key={delta}
                    className="rounded border border-line px-2 py-1.5 text-xs text-muted"
                    onClick={() => jumpYears(delta)}
                    aria-label={t('timeline.grid.jumpBackAria', { count: -delta })}
                    title={t('timeline.grid.jumpBackAria', { count: -delta })}
                  >
                    {t('timeline.grid.jumpYears', { delta })}
                  </button>
                ))}
                <button className="rounded border border-line px-2.5 py-1.5 text-sm" onClick={() => move(-1)} aria-label={t('timeline.grid.prevMonth')} title={t('timeline.grid.prevMonth')}>
                  ‹
                </button>
                {calendar.currentDate && (
                  <button
                    className="rounded border border-line px-2.5 py-1.5 text-sm"
                    onClick={() => {
                      setGridYear(calendar.currentDate!.year)
                      setGridMonth(calendar.currentDate!.month)
                      setGridHighlight(null)
                    }}
                  >
                    {t('timeline.grid.today')}
                  </button>
                )}
                <button className="rounded border border-line px-2.5 py-1.5 text-sm" onClick={() => move(1)} aria-label={t('timeline.grid.nextMonth')} title={t('timeline.grid.nextMonth')}>
                  ›
                </button>
                {[1, 10, 100].map((delta) => (
                  <button
                    key={delta}
                    className="rounded border border-line px-2 py-1.5 text-xs text-muted"
                    onClick={() => jumpYears(delta)}
                    aria-label={t('timeline.grid.jumpForwardAria', { count: delta })}
                    title={t('timeline.grid.jumpForwardAria', { count: delta })}
                  >
                    {t('timeline.grid.jumpYears', { delta: `+${delta}` })}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap items-start gap-x-6 gap-y-2">
              <form
                className="flex flex-wrap items-center gap-1.5"
                onSubmit={(e) => {
                  e.preventDefault()
                  goTo()
                }}
              >
                <span className="text-sm font-medium">{t('timeline.grid.goTo')}</span>
                <input
                  className={`${inputClass} w-16`}
                  inputMode="numeric"
                  value={goDay}
                  onChange={(e) => setGoDay(e.target.value)}
                  placeholder={t('timeline.grid.goToDayPlaceholder')}
                  aria-label={t('timeline.grid.goToDayAria')}
                />
                <select
                  className={inputClass}
                  value={goMonth ?? shownMonth}
                  onChange={(e) => setGoMonth(Number(e.target.value))}
                  aria-label={t('timeline.grid.goToMonthAria')}
                >
                  {calendar.months.map((m, i) => (
                    <option key={i} value={i}>
                      {m.name}
                    </option>
                  ))}
                </select>
                <input
                  className={`${inputClass} w-28`}
                  value={goYear}
                  onChange={(e) => {
                    setGoYear(e.target.value)
                    setGoInvalid(false)
                  }}
                  placeholder={eras.length > 0 ? t('timeline.grid.goToYearEraPlaceholder') : t('timeline.grid.goToYearPlaceholder')}
                  aria-label={t('timeline.grid.goToYearAria')}
                />
                {eras.length > 0 && (
                  <select
                    className={inputClass}
                    value={goEra}
                    onChange={(e) => setGoEra(e.target.value)}
                    aria-label={t('timeline.grid.goToEraAria')}
                  >
                    <option value="">{t('timeline.grid.goToAbsoluteYear')}</option>
                    {eras.map((e) => (
                      <option key={`${e.abbr}-${e.startYear}`} value={e.abbr}>
                        {t('timeline.grid.goToEraOption', { abbr: e.abbr, name: e.name })}
                      </option>
                    ))}
                  </select>
                )}
                <button type="submit" className="rounded bg-accent px-3 py-1.5 text-sm font-medium text-accent-ink">
                  {t('timeline.grid.goToButton')}
                </button>
                {goInvalid && <span className="text-xs text-danger">{t('timeline.grid.goToInvalid')}</span>}
              </form>
              <div className="relative min-w-56 flex-1 sm:max-w-xs">
                <input
                  className={`${inputClass} w-full`}
                  value={gridSearch}
                  onChange={(e) => setGridSearch(e.target.value)}
                  placeholder={t('timeline.grid.searchPlaceholder')}
                  aria-label={t('timeline.grid.searchAria')}
                />
                {gridSearch.trim() !== '' && (
                  <ul className="absolute inset-x-0 top-full z-10 mt-1 max-h-72 overflow-y-auto rounded-xl border border-line bg-panel p-1 shadow-lg">
                    {searchHits.length === 0 && (
                      <li className="px-2 py-1.5 text-sm text-muted">{t('timeline.grid.searchEmpty')}</li>
                    )}
                    {searchHits.map((hit) => (
                      <li key={`${hit.kind}-${hit.id}`}>
                        <button
                          className="flex w-full items-baseline justify-between gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-raised"
                          onClick={() => goToHit(hit)}
                        >
                          <span className="truncate font-medium">{hit.title}</span>
                          <span className="shrink-0 text-xs text-muted">
                            {t(hit.kind === 'birthday' ? 'timeline.grid.searchBirthdayDate' : 'timeline.grid.searchEventDate', {
                              date: formatFantasyDateShort(calendar, { day: hit.day, month: hit.month, year: hit.year }, locale),
                            })}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
            <p className="text-xs text-muted">{t('timeline.grid.hint')}</p>
            <div className="overflow-x-auto rounded-xl border border-line bg-panel p-2">
              <table className="w-full table-fixed border-collapse">
                <thead>
                  <tr>
                    {calendar.weekdays.map((weekday) => (
                      <th key={weekday} className="px-1 py-1.5 text-left text-xs font-medium text-muted">
                        {weekday}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {grid.weeks.map((week, wi) => (
                    <tr key={wi}>
                      {week.map((day, di) => {
                        const isToday =
                          day !== null &&
                          calendar.currentDate?.day === day &&
                          calendar.currentDate?.month === shownMonth &&
                          calendar.currentDate?.year === shownYear
                        const isHighlighted =
                          day !== null &&
                          gridHighlight?.day === day &&
                          gridHighlight?.month === shownMonth &&
                          gridHighlight?.year === shownYear
                        return (
                          <td key={di} className="h-24 border border-line align-top">
                            {day !== null && (
                              <div
                                data-grid-day={day}
                                className={`flex h-full flex-col gap-1 p-1 ${isToday ? 'bg-accent/10' : ''} ${isHighlighted ? 'bg-accent/20 ring-2 ring-inset ring-accent' : ''} ${readOnly ? '' : 'cursor-pointer'}`}
                                title={readOnly ? undefined : t('timeline.grid.newEventOnDay')}
                                onClick={() => {
                                  if (readOnly) return
                                  setEditingId(null)
                                  setDay(day)
                                  setMonth(shownMonth)
                                  setYear(shownYear)
                                  setTab('events')
                                  window.scrollTo({ top: 0, behavior: 'smooth' })
                                }}
                              >
                                <span className={`text-xs ${isToday ? 'font-bold text-accent' : 'text-muted'}`}>{day}</span>
                                {eventsOnDay(day).map((event) => (
                                  <button
                                    key={event.id}
                                    className="truncate rounded px-1.5 py-0.5 text-left text-[11px] font-medium text-white"
                                    style={{ backgroundColor: event.color ?? '#5d7a4a' }}
                                    title={`${event.title} — ${formatFantasyDate(calendar, event, locale)}`}
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      if (event.cardId) onOpenCard(event.cardId)
                                      else if (!readOnly) {
                                        startEdit(event)
                                        setTab('events')
                                      }
                                    }}
                                  >
                                    {event.title}
                                  </button>
                                ))}
                                {birthdaysOnDay(day).map((b) => (
                                  <button
                                    key={b.cardId}
                                    className="truncate rounded border border-line bg-raised px-1.5 py-0.5 text-left text-[11px]"
                                    title={t('timeline.grid.birthdayAria', { title: b.title })}
                                    aria-label={t('timeline.grid.birthdayAria', { title: b.title })}
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      onOpenCard(b.cardId)
                                    }}
                                  >
                                    🎂 {b.title}
                                  </button>
                                ))}
                              </div>
                            )}
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )
      })()}

      {tab === 'birthdays' && (
      <section aria-label={t('timeline.birthdays.title', { count: birthdays.length })}>
        <h3 className="mb-2 font-serif text-lg">{t('timeline.birthdays.title', { count: birthdays.length })}</h3>
        {birthdays.some((b) => b.year !== null) && (
          <div className="mb-4">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-muted">{t('timeline.birthdays.timelineHint')}</p>
              <div className="flex items-center gap-1">
                {birthdaysExpanded && (
                  <button
                    className="rounded border border-line px-2.5 py-1.5 text-sm"
                    onClick={() => setBirthdaysExpanded(false)}
                  >
                    {t('timeline.birthdays.collapse')}
                  </button>
                )}
                <button
                  className="rounded border border-line px-2.5 py-1.5 text-sm"
                  onClick={() => setBirthdayZoom((z) => Math.max(1, z / 1.6))}
                  aria-label={t('timeline.view.zoomOut')}
                  title={t('timeline.view.zoomOut')}
                >
                  −
                </button>
                <button
                  className="rounded border border-line px-2.5 py-1.5 text-sm"
                  onClick={() => setBirthdayZoom((z) => Math.min(200, z * 1.6))}
                  aria-label={t('timeline.view.zoomIn')}
                  title={t('timeline.view.zoomIn')}
                >
                  +
                </button>
                <button
                  className="rounded border border-line px-2.5 py-1.5 text-sm"
                  onClick={() => setBirthdayZoom(1)}
                  aria-label={t('timeline.view.zoomFit')}
                  title={t('timeline.view.zoomFit')}
                >
                  ⛶
                </button>
              </div>
            </div>
            <div
              ref={birthdayScrollRef}
              className="overflow-x-auto rounded-xl border border-line bg-panel"
              aria-label={t('timeline.tabs.birthdays')}
              onWheel={(e) => {
                if (!e.ctrlKey) return
                e.preventDefault()
                setBirthdayZoom((z) => Math.max(1, Math.min(200, z * (e.deltaY < 0 ? 1.25 : 0.8))))
              }}
            >
              {(() => {
                const layout = layoutBirthdayTimeline(calendar, birthdays, {
                  widthPx: birthdayWidth,
                  zoom: birthdayZoom,
                  locale,
                  maxRows: birthdaysExpanded ? Number.POSITIVE_INFINITY : 6,
                })
                const byId = new Map(birthdays.map((b) => [b.cardId, b]))
                const rowHeight = 42
                const axisY = 16 + Math.max(1, layout.rows) * rowHeight
                const height = axisY + 34
                return (
                  <div className="relative" style={{ width: layout.widthPx, height }}>
                    {layout.ticks.map((tick) => (
                      <div key={tick.day} className="absolute" style={{ left: tick.x, top: axisY }} aria-hidden>
                        <span className="absolute h-2 border-l border-line" />
                        <span className="absolute left-1 top-2.5 whitespace-nowrap text-[11px] text-muted">{tick.label}</span>
                      </div>
                    ))}
                    <span className="absolute inset-x-0 border-t border-line" style={{ top: axisY }} aria-hidden />
                    {layout.points
                      .filter((point) => !point.hidden)
                      .map((point) => {
                        const b = byId.get(point.cardId)!
                        const card = cardsById.get(b.cardId)
                        const type = card ? cardTypes.find((ct) => ct.id === card.typeId) : undefined
                        const cover = card?.coverMediaId ? mediaById.get(card.coverMediaId) : undefined
                        const baseImage = !cover ? cardBaseImagePath(type) : null
                        const labelTop = axisY - (point.row + 1) * rowHeight + 6
                        return (
                          <span key={point.cardId}>
                            <span
                              className="absolute border-l border-dashed border-line"
                              style={{ left: point.x, top: labelTop + 30, height: axisY - labelTop - 30 }}
                              aria-hidden
                            />
                            <span
                              className="absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-panel bg-accent"
                              style={{ left: point.x, top: axisY }}
                              aria-hidden
                            />
                            <button
                              className="absolute flex h-[30px] items-center gap-1.5 rounded-full border border-line bg-raised py-0.5 pl-0.5 pr-2.5 text-xs font-medium shadow-sm hover:border-accent"
                              style={{ left: point.labelLeft, top: labelTop, width: point.labelWidth }}
                              title={`${b.title} — ${formatFantasyDate(calendar, { day: b.day, month: b.month, year: b.year ?? 1 }, locale)}`}
                              aria-label={t('timeline.birthdays.openCardAria', { title: b.title })}
                              onClick={() => onOpenCard(b.cardId)}
                            >
                              {cover && !isVideoMedia(cover) ? (
                                <img src={mediaUrl(cover.filePath)} alt="" className="h-6 w-6 shrink-0 rounded-full object-cover" loading="lazy" />
                              ) : baseImage ? (
                                <img src={baseImage} alt="" className="h-6 w-6 shrink-0 rounded-full object-cover" loading="lazy" />
                              ) : (
                                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent text-[11px] text-accent-ink" aria-hidden>
                                  {b.title.trim().charAt(0).toUpperCase() || '?'}
                                </span>
                              )}
                              <span className="truncate">{b.title}</span>
                            </button>
                          </span>
                        )
                      })}
                    {layout.badges.map((badge) => (
                      <button
                        key={badge.cardIds.join('-')}
                        className="absolute flex h-[26px] -translate-x-1/2 items-center rounded-full bg-ink px-2.5 text-xs font-semibold text-panel shadow-sm hover:brightness-125"
                        style={{ left: badge.x, top: axisY - (badge.row + 1) * rowHeight + 8 }}
                        aria-label={t('timeline.birthdays.moreAria', { count: badge.count })}
                        title={t('timeline.birthdays.moreAria', { count: badge.count })}
                        onClick={() => setBirthdaysExpanded(true)}
                      >
                        +{badge.count}
                      </button>
                    ))}
                  </div>
                )
              })()}
            </div>
            {birthdays.some((b) => b.year === null) && (
              <p className="mt-2 text-xs text-muted">
                {t('timeline.birthdays.noYear', { count: birthdays.filter((b) => b.year === null).length })}
              </p>
            )}
          </div>
        )}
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
      )}

      {showCoverPicker && (
        <MediaPickerModal
          title={t('timeline.events.coverPickerTitle')}
          currentId={coverId === '' ? null : coverId}
          noneLabel={t('timeline.events.coverNone')}
          onPick={(item) => {
            setCoverId(item ? item.id : '')
            setShowCoverPicker(false)
          }}
          onClose={() => setShowCoverPicker(false)}
        />
      )}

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
