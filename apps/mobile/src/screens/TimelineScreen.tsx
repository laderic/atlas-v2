import { useMemo, useState } from 'react'
import {
  createTimelineEvent,
  formatFantasyDate,
  formatFantasyDateShort,
  getCalendar,
  getCard,
  listBirthdays,
  listCards,
  listTimelineEvents,
  removeTimelineEvent,
  updateTimelineEvent,
  type TimelineEvent,
} from '@atlas/core'
import { errorMessage, useApp } from '../lib/appContext'
import { getWorldById } from '../lib/queries'
import { currentAge, groupEventsByYear } from '../lib/textEdit'
import { Sheet } from '../components/ui'

interface EventDraft {
  id: string | null
  title: string
  description: string
  day: string
  month: number
  year: string
  cardId: string
}

/**
 * Linha do tempo do mundo no celular (0.7.1): eventos em ordem de data
 * no calendário de fantasia, agrupados por ano, com os aniversários dos
 * personagens junto (mesma regra do desktop: o nascimento mora na
 * propriedade `nascimento` do card). Criar/editar evento em folha de
 * baixo. O calendário se configura no próprio celular (0.7.5,
 * Mais → Calendário), sem depender do PC.
 */
export function TimelineScreen({ worldId }: { worldId: string }) {
  const { db, t, locale, navigate, rev, changed, showToast } = useApp()
  const [draft, setDraft] = useState<EventDraft | null>(null)
  const [detail, setDetail] = useState<TimelineEvent | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<TimelineEvent | null>(null)

  const world = useMemo(() => getWorldById(db, worldId), [db, worldId, rev])
  const calendar = useMemo(() => getCalendar(db, worldId), [db, worldId, rev])
  const events = useMemo(() => listTimelineEvents(db, worldId), [db, worldId, rev])
  const birthdays = useMemo(() => listBirthdays(db, worldId), [db, worldId, rev])
  const cards = useMemo(() => listCards(db, worldId), [db, worldId, rev])
  const groups = useMemo(() => groupEventsByYear(events), [events])
  const nextBirthdayId = useMemo(() => {
    let best: (typeof birthdays)[number] | null = null
    for (const b of birthdays) {
      if (b.daysUntil === null) continue
      if (best === null || b.daysUntil < (best.daysUntil ?? Infinity)) best = b
    }
    return best?.cardId ?? null
  }, [birthdays])

  const openNew = () => {
    const current = calendar.currentDate
    setDraft({
      id: null,
      title: '',
      description: '',
      day: String(current?.day ?? 1),
      month: current?.month ?? 0,
      year: String(current?.year ?? 1),
      cardId: '',
    })
  }

  const openEdit = (event: TimelineEvent) => {
    setDetail(null)
    setDraft({
      id: event.id,
      title: event.title,
      description: event.description,
      day: String(event.day),
      month: event.month,
      year: String(event.year),
      cardId: event.cardId ?? '',
    })
  }

  const saveDraft = () => {
    if (!draft) return
    const input = {
      title: draft.title,
      description: draft.description,
      day: Number(draft.day),
      month: draft.month,
      year: Number(draft.year),
      cardId: draft.cardId || null,
    }
    try {
      if (draft.id) updateTimelineEvent(db, draft.id, input)
      else createTimelineEvent(db, worldId, input)
      setDraft(null)
      changed()
    } catch (err) {
      showToast(errorMessage(locale, err))
    }
  }

  const draftValid =
    draft !== null &&
    draft.title.trim() !== '' &&
    Number.isInteger(Number(draft.day)) &&
    Number(draft.day) >= 1 &&
    Number.isInteger(Number(draft.year)) &&
    Number(draft.year) >= 1

  return (
    <div className="screen">
      <header className="app-header">
        <div>
          <h1 className="app-title">{t('mobile.timeline.title')}</h1>
          {world ? <p className="app-subtitle">{world.name}</p> : null}
        </div>
        <button
          type="button"
          className="icon-btn"
          aria-label={t('common.back')}
          onClick={() => navigate({ name: 'world', worldId })}
        >
          ←
        </button>
      </header>

      {events.length === 0 ? (
        <p className="empty-note">{t('mobile.timeline.empty')}</p>
      ) : (
        groups.map((group) => (
          <section key={group.year}>
            <h2 className="search-group-title">{t('mobile.timeline.yearGroup', { year: group.year })}</h2>
            <div className="card-list">
              {group.events.map((event) => {
                const linked = event.cardId ? getCard(db, event.cardId) : null
                return (
                  <button
                    key={event.id}
                    type="button"
                    className="event-row"
                    onClick={() => setDetail(event)}
                  >
                    <span className="event-dot" aria-hidden="true" />
                    <span className="card-row-main">
                      <span className="card-row-title">{event.title}</span>
                      <span className="card-row-sub">
                        {formatFantasyDate(calendar, event, locale)}
                        {linked ? ` · → ${linked.title}` : ''}
                      </span>
                    </span>
                    <span className="card-row-chevron" aria-hidden="true">›</span>
                  </button>
                )
              })}
            </div>
          </section>
        ))
      )}

      <h2 className="section-title">
        {t('timeline.birthdays.title', { count: birthdays.length })}
      </h2>
      {birthdays.length === 0 ? (
        <p className="sheet-text">{t('timeline.birthdays.empty')}</p>
      ) : (
        <div className="card-list">
          {birthdays.map((b) => {
            const age = currentAge(b)
            return (
              <button
                key={b.cardId}
                type="button"
                className="event-row"
                onClick={() => navigate({ name: 'card', worldId, cardId: b.cardId })}
              >
                <span className="event-dot event-dot--birthday" aria-hidden="true">🎂</span>
                <span className="card-row-main">
                  <span className="card-row-title">{b.title}</span>
                  <span className="card-row-sub">
                    {formatFantasyDateShort(calendar, b, locale)}
                    {age !== null ? ` · ${t('mobile.birth.age', { age })}` : ''}
                    {b.daysUntil !== null
                      ? ` · ${
                          b.daysUntil === 0
                            ? t('timeline.birthdays.today')
                            : b.daysUntil === 1
                              ? t('timeline.birthdays.oneDayLeft')
                              : t('timeline.birthdays.daysLeft', { count: b.daysUntil })
                        }`
                      : ''}
                    {b.nextAge !== null && b.daysUntil !== null && b.daysUntil > 0
                      ? ` · ${t('timeline.birthdays.nextAge', { age: b.nextAge })}`
                      : ''}
                    {b.cardId === nextBirthdayId && b.daysUntil !== null && b.daysUntil > 0
                      ? ` · ${t('timeline.birthdays.next')}`
                      : ''}
                  </span>
                </span>
                <span className="card-row-chevron" aria-hidden="true">›</span>
              </button>
            )
          })}
        </div>
      )}
      {birthdays.length > 0 && !calendar.currentDate ? (
        <p className="sheet-text" style={{ marginTop: 12 }}>{t('mobile.timeline.currentDateHint')}</p>
      ) : null}

      <button type="button" className="fab" aria-label={t('mobile.timeline.newEvent')} onClick={openNew}>
        +
      </button>

      {detail ? (
        <Sheet title={detail.title} onClose={() => setDetail(null)}>
          <p className="sheet-text">{formatFantasyDate(calendar, detail, locale)}</p>
          {detail.description ? <p className="card-text">{detail.description}</p> : null}
          <div className="btn-stack">
            {detail.cardId && getCard(db, detail.cardId) ? (
              <button
                type="button"
                className="btn btn--soft"
                onClick={() => {
                  const cardId = detail.cardId!
                  setDetail(null)
                  navigate({ name: 'card', worldId, cardId })
                }}
              >
                → {t('mobile.timeline.openCard', { name: getCard(db, detail.cardId)!.title })}
              </button>
            ) : null}
            <button type="button" className="btn btn--soft" onClick={() => openEdit(detail)}>
              ✎ {t('common.edit')}
            </button>
            <button
              type="button"
              className="btn btn--danger-soft"
              onClick={() => {
                setConfirmDelete(detail)
                setDetail(null)
              }}
            >
              {t('common.delete')}
            </button>
          </div>
        </Sheet>
      ) : null}

      {draft ? (
        <Sheet
          title={draft.id ? t('mobile.timeline.editEvent') : t('mobile.timeline.newEvent')}
          onClose={() => setDraft(null)}
        >
          <label className="field">
            <span className="field-label">{t('mobile.timeline.eventTitle')}</span>
            <input
              className="text-input"
              value={draft.title}
              onChange={(e) => setDraft({ ...draft, title: e.target.value })}
              autoFocus={!draft.id}
              enterKeyHint="next"
            />
          </label>
          <div className="date-fields">
            <label className="field">
              <span className="field-label">{t('mobile.birth.day')}</span>
              <input
                className="text-input"
                type="number"
                inputMode="numeric"
                min={1}
                value={draft.day}
                onChange={(e) => setDraft({ ...draft, day: e.target.value })}
              />
            </label>
            <label className="field">
              <span className="field-label">{t('mobile.birth.month')}</span>
              <select
                className="select-input"
                value={draft.month}
                onChange={(e) => setDraft({ ...draft, month: Number(e.target.value) })}
              >
                {calendar.months.map((month, i) => (
                  <option key={i} value={i}>
                    {month.name}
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
                value={draft.year}
                onChange={(e) => setDraft({ ...draft, year: e.target.value })}
              />
            </label>
          </div>
          <label className="field">
            <span className="field-label">{t('mobile.timeline.description')}</span>
            <textarea
              className="text-area text-area--small"
              value={draft.description}
              onChange={(e) => setDraft({ ...draft, description: e.target.value })}
            />
          </label>
          <label className="field">
            <span className="field-label">{t('mobile.timeline.linkedCard')}</span>
            <select
              className="select-input"
              value={draft.cardId}
              onChange={(e) => setDraft({ ...draft, cardId: e.target.value })}
            >
              <option value="">{t('mobile.timeline.noCard')}</option>
              {cards.map((card) => (
                <option key={card.id} value={card.id}>
                  {card.title}
                </option>
              ))}
            </select>
          </label>
          <div className="btn-stack">
            <button type="button" className="btn" disabled={!draftValid} onClick={saveDraft}>
              {t('common.save')}
            </button>
            <button type="button" className="btn btn--soft" onClick={() => setDraft(null)}>
              {t('common.cancel')}
            </button>
          </div>
        </Sheet>
      ) : null}

      {confirmDelete ? (
        <Sheet
          title={t('mobile.timeline.deleteTitle', { name: confirmDelete.title })}
          onClose={() => setConfirmDelete(null)}
        >
          <p className="sheet-text">{t('mobile.timeline.deleteMessage')}</p>
          <div className="btn-stack">
            <button
              type="button"
              className="btn btn--danger"
              onClick={() => {
                removeTimelineEvent(db, confirmDelete.id)
                setConfirmDelete(null)
                changed()
              }}
            >
              {t('common.delete')}
            </button>
            <button type="button" className="btn btn--soft" onClick={() => setConfirmDelete(null)}>
              {t('common.cancel')}
            </button>
          </div>
        </Sheet>
      ) : null}
    </div>
  )
}
