import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Card, Quest, QuestStatus, Session } from '@atlas/core'
import { safeCall } from '../lib/safeApi'
import { useLocale, useT } from '../store/locale'
import { useWorkspace } from '../store/workspace'
import { ConfirmDialog } from './ConfirmDialog'

/**
 * Eventos (Fase 3, 0.4.0): quests da campanha (ativa / concluída / falhada,
 * com cards ligados) e registro de sessões (título, data real, notas e
 * quest ligada). Tudo por mundo.
 */

const STATUS_ORDER: QuestStatus[] = ['ativa', 'concluida', 'falhada']

function questStatusLabel(status: QuestStatus, t: (key: string) => string): string {
  if (status === 'concluida') return t('quests.status.completed')
  if (status === 'falhada') return t('quests.status.failed')
  return t('quests.status.active')
}

function toDateInput(ms: number): string {
  const d = new Date(ms)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

function fromDateInput(value: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!m) return null
  const ms = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime()
  return Number.isFinite(ms) && ms > 0 ? ms : null
}

function formatRealDate(ms: number, locale: string): string {
  return new Date(ms).toLocaleDateString(locale, { day: '2-digit', month: '2-digit', year: 'numeric' })
}

export function QuestsView({ worldId, onOpenCard }: { worldId: string; onOpenCard: (id: string) => void }) {
  const t = useT()
  const locale = useLocale((s) => s.locale)
  const cards = useWorkspace((s) => s.cards)
  const [quests, setQuests] = useState<Quest[]>([])
  const [sessions, setSessions] = useState<Session[]>([])
  const [questCards, setQuestCards] = useState<Record<string, string[]>>({})
  const [loading, setLoading] = useState(true)
  const [selectedQuestId, setSelectedQuestId] = useState<string | null>(null)
  const [questToDelete, setQuestToDelete] = useState<Quest | null>(null)
  const [sessionToDelete, setSessionToDelete] = useState<Session | null>(null)

  // Nova quest.
  const [questTitle, setQuestTitle] = useState('')
  const [questDescription, setQuestDescription] = useState('')
  // Nova sessão.
  const [sessionTitle, setSessionTitle] = useState('')
  const [sessionDate, setSessionDate] = useState(toDateInput(Date.now()))
  const [sessionNotes, setSessionNotes] = useState('')
  const [sessionQuestId, setSessionQuestId] = useState('')
  // Ligar card à quest selecionada.
  const [linkCardId, setLinkCardId] = useState('')

  const cardsById = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards])

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [qs, ss] = await Promise.all([
        safeCall(t('quests.loadError'), () => window.atlas.quests.list(worldId)),
        safeCall(t('quests.sessions.loadError'), () => window.atlas.sessions.list(worldId)),
      ])
      setQuests(qs)
      setSessions(ss)
      if (qs.length > 0) setSelectedQuestId((prev) => prev ?? qs[0].id)
      const linked: Record<string, string[]> = {}
      for (const q of qs) {
        linked[q.id] = await safeCall(t('quests.cards.loadError'), () => window.atlas.quests.cards(q.id))
      }
      setQuestCards(linked)
    } finally {
      setLoading(false)
    }
  }, [worldId])

  useEffect(() => {
    void load()
  }, [load])

  const selectedQuest = quests.find((q) => q.id === selectedQuestId) ?? null

  const createQuest = async () => {
    if (!questTitle.trim()) return
    const created = await safeCall(t('quests.createError'), () =>
      window.atlas.quests.create(worldId, { title: questTitle.trim(), description: questDescription }),
    )
    setQuests((prev) => [...prev, created])
    setQuestCards((prev) => ({ ...prev, [created.id]: [] }))
    setSelectedQuestId(created.id)
    setQuestTitle('')
    setQuestDescription('')
  }

  const changeStatus = async (quest: Quest, status: QuestStatus) => {
    const updated = await safeCall(t('quests.status.changeError'), () => window.atlas.quests.update(quest.id, { status }))
    setQuests((prev) => prev.map((q) => (q.id === quest.id ? updated : q)))
  }

  const deleteQuest = async () => {
    if (!questToDelete) return
    await safeCall(t('quests.deleteError'), () => window.atlas.quests.remove(questToDelete.id))
    setQuests((prev) => prev.filter((q) => q.id !== questToDelete.id))
    setSessions((prev) => prev.map((s) => (s.questId === questToDelete.id ? { ...s, questId: null } : s)))
    if (selectedQuestId === questToDelete.id) setSelectedQuestId(null)
    setQuestToDelete(null)
  }

  const addCardToQuest = async () => {
    if (!selectedQuest || linkCardId === '') return
    await safeCall(t('quests.cards.linkError'), () => window.atlas.quests.addCard(selectedQuest.id, linkCardId))
    setQuestCards((prev) => ({ ...prev, [selectedQuest.id]: [...(prev[selectedQuest.id] ?? []), linkCardId] }))
    setLinkCardId('')
  }

  const removeCardFromQuest = async (cardId: string) => {
    if (!selectedQuest) return
    await safeCall(t('quests.cards.unlinkError'), () => window.atlas.quests.removeCard(selectedQuest.id, cardId))
    setQuestCards((prev) => ({ ...prev, [selectedQuest.id]: (prev[selectedQuest.id] ?? []).filter((id) => id !== cardId) }))
  }

  const createSession = async () => {
    if (!sessionTitle.trim()) return
    const date = fromDateInput(sessionDate)
    if (date === null) return
    const created = await safeCall(t('quests.sessions.createError'), () =>
      window.atlas.sessions.create(worldId, {
        title: sessionTitle.trim(),
        date,
        notes: sessionNotes,
        questId: sessionQuestId === '' ? null : sessionQuestId,
      }),
    )
    setSessions((prev) => [created, ...prev])
    setSessionTitle('')
    setSessionNotes('')
    setSessionQuestId('')
  }

  const deleteSession = async () => {
    if (!sessionToDelete) return
    await safeCall(t('quests.sessions.deleteError'), () => window.atlas.sessions.remove(sessionToDelete.id))
    setSessions((prev) => prev.filter((s) => s.id !== sessionToDelete.id))
    setSessionToDelete(null)
  }

  if (loading) {
    return <p className="text-muted">{t('quests.loading')}</p>
  }

  return (
    <div className="flex flex-col gap-6">
      <section aria-label={t('quests.title')}>
        <h2 className="font-serif text-2xl">{t('quests.title')}</h2>
        <div className="mt-3 flex flex-col gap-2 rounded-xl border border-line bg-panel p-4">
          <div className="flex flex-wrap items-end gap-2">
            <label className="flex min-w-48 flex-1 flex-col gap-1 text-sm">
              <span className="text-muted">{t('quests.newLabel')}</span>
              <input
                className="rounded bg-raised px-3 py-2 outline-none"
                value={questTitle}
                onChange={(e) => setQuestTitle(e.target.value)}
                placeholder={t('quests.newPlaceholder')}
              />
            </label>
            <button
              className="rounded bg-accent px-4 py-2 text-sm font-medium text-accent-ink disabled:opacity-40"
              disabled={!questTitle.trim()}
              onClick={() => void createQuest()}
            >
              {t('quests.create')}
            </button>
          </div>
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-muted">{t('quests.descriptionLabel')}</span>
            <textarea
              spellCheck
              lang={locale}
              className="min-h-14 rounded bg-raised px-3 py-2 outline-none"
              value={questDescription}
              onChange={(e) => setQuestDescription(e.target.value)}
              placeholder={t('quests.descriptionPlaceholder')}
            />
          </label>
        </div>

        {quests.length === 0 ? (
          <p className="mt-3 text-sm text-muted">{t('quests.empty')}</p>
        ) : (
          <div className="mt-3 flex gap-4">
            <ul className="flex w-72 shrink-0 flex-col gap-1" aria-label={t('quests.listAria')}>
              {quests.map((q) => (
                <li key={q.id}>
                  <button
                    className={`w-full rounded-lg border px-3 py-2 text-left ${
                      q.id === selectedQuestId ? 'border-accent bg-raised' : 'border-line bg-panel hover:bg-raised'
                    }`}
                    onClick={() => setSelectedQuestId(q.id)}
                  >
                    <span className="block truncate font-medium">{q.title}</span>
                    <span className="text-xs text-muted">{questStatusLabel(q.status, t)}</span>
                  </button>
                </li>
              ))}
            </ul>
            {selectedQuest && (
              <div className="flex min-w-0 flex-1 flex-col gap-3 rounded-xl border border-line bg-panel p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="font-serif text-lg">{selectedQuest.title}</h3>
                    {selectedQuest.description && <p className="whitespace-pre-wrap text-sm text-muted">{selectedQuest.description}</p>}
                  </div>
                  <button
                    className="shrink-0 rounded border border-line px-2 py-1 text-xs text-danger"
                    onClick={() => setQuestToDelete(selectedQuest)}
                    aria-label={t('quests.deleteAria', { title: selectedQuest.title })}
                  >
                    {t('quests.delete')}
                  </button>
                </div>
                <div className="flex flex-wrap gap-2" role="group" aria-label={t('quests.status.groupAria')}>
                  {STATUS_ORDER.map((status) => (
                    <button
                      key={status}
                      className={`rounded-full border px-3 py-1 text-sm ${
                        selectedQuest.status === status ? 'border-accent bg-accent font-medium text-accent-ink' : 'border-line hover:bg-raised'
                      }`}
                      onClick={() => void changeStatus(selectedQuest, status)}
                    >
                      {questStatusLabel(status, t)}
                    </button>
                  ))}
                </div>
                <div>
                  <span className="text-sm text-muted">{t('quests.cards.title')}</span>
                  <div className="mt-1 flex flex-wrap gap-2">
                    {(questCards[selectedQuest.id] ?? []).map((cardId) => {
                      const card: Card | undefined = cardsById.get(cardId)
                      if (!card) return null
                      return (
                        <span key={cardId} className="flex items-center gap-1 rounded-full bg-raised px-3 py-1 text-sm">
                          <button className="hover:underline" onClick={() => onOpenCard(card.id)}>
                            {card.title}
                          </button>
                          <button className="text-muted hover:text-danger" onClick={() => void removeCardFromQuest(cardId)} aria-label={t('quests.cards.unlinkAria', { title: card.title })}>
                            ×
                          </button>
                        </span>
                      )
                    })}
                    {(questCards[selectedQuest.id] ?? []).length === 0 && <span className="text-sm text-muted">{t('quests.cards.empty')}</span>}
                  </div>
                  <div className="mt-2 flex gap-2">
                    <select
                      className="min-w-0 flex-1 rounded bg-raised px-3 py-2 text-sm outline-none"
                      value={linkCardId}
                      onChange={(e) => setLinkCardId(e.target.value)}
                      aria-label={t('quests.cards.selectAria')}
                    >
                      <option value="">{t('quests.cards.linkPlaceholder')}</option>
                      {cards
                        .filter((c) => !(questCards[selectedQuest.id] ?? []).includes(c.id))
                        .map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.title}
                          </option>
                        ))}
                    </select>
                    <button
                      className="rounded border border-line px-3 py-2 text-sm disabled:opacity-40"
                      disabled={linkCardId === ''}
                      onClick={() => void addCardToQuest()}
                    >
                      {t('quests.cards.link')}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      <section aria-label={t('quests.sessions.title')}>
        <h2 className="font-serif text-2xl">{t('quests.sessions.title')}</h2>
        <div className="mt-3 flex flex-col gap-2 rounded-xl border border-line bg-panel p-4">
          <div className="flex flex-wrap items-end gap-2">
            <label className="flex min-w-48 flex-1 flex-col gap-1 text-sm">
              <span className="text-muted">{t('quests.sessions.titleLabel')}</span>
              <input
                className="rounded bg-raised px-3 py-2 outline-none"
                value={sessionTitle}
                onChange={(e) => setSessionTitle(e.target.value)}
                placeholder={t('quests.sessions.titlePlaceholder')}
              />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-muted">{t('quests.sessions.dateLabel')}</span>
              <input
                className="rounded bg-raised px-3 py-2 outline-none"
                type="date"
                value={sessionDate}
                onChange={(e) => setSessionDate(e.target.value)}
                aria-label={t('quests.sessions.dateAria')}
              />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-muted">{t('quests.sessions.questLabel')}</span>
              <select
                className="rounded bg-raised px-3 py-2 outline-none"
                value={sessionQuestId}
                onChange={(e) => setSessionQuestId(e.target.value)}
                aria-label={t('quests.sessions.questAria')}
              >
                <option value="">{t('quests.sessions.noQuest')}</option>
                {quests.map((q) => (
                  <option key={q.id} value={q.id}>
                    {q.title}
                  </option>
                ))}
              </select>
            </label>
            <button
              className="rounded bg-accent px-4 py-2 text-sm font-medium text-accent-ink disabled:opacity-40"
              disabled={!sessionTitle.trim() || fromDateInput(sessionDate) === null}
              onClick={() => void createSession()}
            >
              {t('quests.sessions.create')}
            </button>
          </div>
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-muted">{t('quests.sessions.notesLabel')}</span>
            <textarea
              spellCheck
              lang={locale}
              className="min-h-14 rounded bg-raised px-3 py-2 outline-none"
              value={sessionNotes}
              onChange={(e) => setSessionNotes(e.target.value)}
              placeholder={t('quests.sessions.notesPlaceholder')}
            />
          </label>
        </div>
        {sessions.length === 0 ? (
          <p className="mt-3 text-sm text-muted">{t('quests.sessions.empty')}</p>
        ) : (
          <ul className="mt-3 flex flex-col gap-2">
            {sessions.map((session) => {
              const quest = session.questId ? quests.find((q) => q.id === session.questId) : undefined
              return (
                <li key={session.id} className="flex flex-col gap-1 rounded-xl border border-line bg-panel p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-medium">{session.title}</p>
                      <p className="text-sm text-muted">
                        {formatRealDate(session.date, locale)}
                        {quest ? ` · ${t('quests.sessions.linkedQuest', { title: quest.title })}` : ''}
                      </p>
                    </div>
                    <button
                      className="shrink-0 rounded border border-line px-2 py-1 text-xs text-danger"
                      onClick={() => setSessionToDelete(session)}
                      aria-label={t('quests.sessions.deleteAria', { title: session.title })}
                    >
                      {t('quests.delete')}
                    </button>
                  </div>
                  {session.notes && <p className="whitespace-pre-wrap text-sm">{session.notes}</p>}
                </li>
              )
            })}
          </ul>
        )}
      </section>

      {questToDelete !== null && (
        <ConfirmDialog
          title={t('quests.deleteTitle')}
          message={t('quests.deleteMessage', { title: questToDelete.title })}
          confirmLabel={t('quests.delete')}
          onCancel={() => setQuestToDelete(null)}
          onConfirm={() => void deleteQuest()}
        />
      )}
      {sessionToDelete !== null && (
        <ConfirmDialog
          title={t('quests.sessions.deleteTitle')}
          message={t('quests.sessions.deleteMessage', { title: sessionToDelete.title })}
          confirmLabel={t('quests.delete')}
          onCancel={() => setSessionToDelete(null)}
          onConfirm={() => void deleteSession()}
        />
      )}
    </div>
  )
}
