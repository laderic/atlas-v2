import { useEffect, useState } from 'react'
import { formatFantasyDate, formatFantasyDateShort } from '@atlas/core/browser'
import type { WorldCalendar, WorldStatistics } from '@atlas/core'
import { safeCall } from '../lib/safeApi'
import { useLocale, useT } from '../store/locale'
import { LoadingState } from './LoadingState'

/**
 * Estatísticas do mundo (0.6.38): o retrato do que a pessoa já fez —
 * números grandes no topo (palavras, cards, ligações, anos de
 * história), cards por tipo com barra, destaques clicáveis, atividade
 * dos últimos meses em gráfico de barras feito à mão e a lista de
 * tudo que tem no mundo. A montagem é do núcleo
 * (`services/statistics.ts`), já filtrada no modo jogador — aqui só
 * desenho.
 */
export function StatisticsView({
  worldId,
  onOpenCard,
  onOpenTag,
}: {
  worldId: string
  onOpenCard: (id: string) => void
  onOpenTag: (tag: string) => void
}) {
  const t = useT()
  const locale = useLocale((s) => s.locale)
  const [stats, setStats] = useState<WorldStatistics | null>(null)
  const [calendar, setCalendar] = useState<WorldCalendar | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)

  useEffect(() => {
    let cancelled = false
    setStats(null)
    setLoadFailed(false)
    void (async () => {
      try {
        const [data, cal] = await Promise.all([
          safeCall(t('statistics.loadError'), () => window.atlas.statistics.world(worldId)),
          safeCall(t('statistics.loadError'), () => window.atlas.calendar.get(worldId)),
        ])
        if (!cancelled) {
          setStats(data)
          setCalendar(cal)
        }
      } catch {
        if (!cancelled) setLoadFailed(true)
      }
    })()
    return () => {
      cancelled = true
    }
    // t muda com o idioma; recarregar por idioma não é necessário.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [worldId])

  const fmt = (n: number) => n.toLocaleString(locale === 'en' ? 'en-US' : 'pt-BR')
  const dateLabel = (date: { day: number; month: number; year: number }) =>
    calendar ? formatFantasyDate(calendar, date, locale) : `${date.day}/${date.month + 1}/${date.year}`
  const shortDateLabel = (date: { day: number; month: number; year: number }) =>
    calendar ? formatFantasyDateShort(calendar, date, locale) : `${date.day}/${date.month + 1}/${date.year}`

  if (loadFailed) {
    return (
      <div className="rounded-xl border border-line bg-panel p-6">
        <p className="text-danger">{t('statistics.loadError')}</p>
      </div>
    )
  }
  if (!stats) return <LoadingState label={t('statistics.title')} lines={4} />

  const { totals, byType, highlights, activity } = stats
  const maxTypeCount = Math.max(1, ...byType.map((b) => b.count))
  const maxMonth = Math.max(1, ...activity.byMonth.map((m) => m.created + m.edited))
  const monthLabel = (key: string) => {
    const [year, month] = key.split('-').map(Number)
    const name = new Date(year, month - 1, 1).toLocaleDateString(locale === 'en' ? 'en-US' : 'pt-BR', {
      month: 'short',
    })
    return `${name.replace('.', '')}/${String(year).slice(2)}`
  }
  const worldAge =
    highlights.worldAgeDays === 0
      ? t('statistics.worldAgeToday')
      : highlights.worldAgeDays === 1
        ? t('statistics.worldAgeOne')
        : t('statistics.worldAge', { days: fmt(highlights.worldAgeDays) })

  const bigNumbers: { value: string; label: string; detail: string }[] = [
    {
      value: fmt(totals.wordsTotal),
      label: t('statistics.words'),
      detail: `${t('statistics.wordsCards', { count: fmt(totals.wordsCards) })} · ${t('statistics.wordsChapters', { count: fmt(totals.wordsChapters) })}`,
    },
    {
      value: fmt(totals.cards),
      label: t('statistics.cards'),
      detail:
        t('statistics.canonDraft', { canon: fmt(totals.canon), draft: fmt(totals.draft) }) +
        (totals.secret > 0 ? ` · ${t('statistics.secret', { count: fmt(totals.secret) })}` : ''),
    },
    {
      value: fmt(totals.links),
      label: t('statistics.links'),
      detail: t('statistics.mentions', { count: fmt(totals.mentions) }),
    },
    {
      value: highlights.historySpanYears !== null ? fmt(highlights.historySpanYears) : '—',
      label: t('statistics.historyYears'),
      detail:
        highlights.oldestEvent && highlights.newestEvent
          ? t('statistics.historySpan', {
              from: shortDateLabel(highlights.oldestEvent.date),
              to: shortDateLabel(highlights.newestEvent.date),
            })
          : worldAge,
    },
  ]

  const highlightRows: { label: string; name: string; detail: string; onClick?: () => void }[] = []
  if (highlights.mostConnected) {
    const h = highlights.mostConnected
    highlightRows.push({
      label: t('statistics.mostConnected'),
      name: h.title,
      detail: t('statistics.mostConnectedValue', { count: fmt(h.value) }),
      onClick: () => onOpenCard(h.cardId),
    })
  }
  if (highlights.mostMentioned) {
    const h = highlights.mostMentioned
    highlightRows.push({
      label: t('statistics.mostMentioned'),
      name: h.title,
      detail: t('statistics.mostMentionedValue', { count: fmt(h.value) }),
      onClick: () => onOpenCard(h.cardId),
    })
  }
  if (highlights.longestCard) {
    const h = highlights.longestCard
    highlightRows.push({
      label: t('statistics.longestCard'),
      name: h.title,
      detail: t('statistics.longestCardValue', { count: fmt(h.value) }),
      onClick: () => onOpenCard(h.cardId),
    })
  }
  if (highlights.biggestType) {
    highlightRows.push({
      label: t('statistics.biggestType'),
      name: highlights.biggestType.typeId === null ? t('statistics.noType') : highlights.biggestType.name,
      detail: t('statistics.biggestTypeValue', { count: fmt(highlights.biggestType.count) }),
    })
  }
  if (highlights.mostUsedTag) {
    const tag = highlights.mostUsedTag
    highlightRows.push({
      label: t('statistics.mostUsedTag'),
      name: `#${tag.tag}`,
      detail: t('statistics.mostUsedTagValue', { count: fmt(tag.count) }),
      onClick: () => onOpenTag(tag.tag),
    })
  }
  if (highlights.oldestCharacter) {
    const h = highlights.oldestCharacter
    highlightRows.push({
      label: t('statistics.oldestCharacter'),
      name: h.title,
      detail:
        h.ageYears !== null
          ? t('statistics.oldestCharacterAge', { date: shortDateLabel(h.birth), age: fmt(h.ageYears) })
          : t('statistics.oldestCharacterValue', { date: shortDateLabel(h.birth) }),
      onClick: () => onOpenCard(h.cardId),
    })
  }
  if (highlights.oldestEvent) {
    const h = highlights.oldestEvent
    highlightRows.push({
      label: t('statistics.oldestEvent'),
      name: h.title,
      detail: shortDateLabel(h.date),
      onClick: h.cardId ? () => onOpenCard(h.cardId as string) : undefined,
    })
  }
  if (highlights.newestEvent && highlights.newestEvent.eventId !== highlights.oldestEvent?.eventId) {
    const h = highlights.newestEvent
    highlightRows.push({
      label: t('statistics.newestEvent'),
      name: h.title,
      detail: shortDateLabel(h.date),
      onClick: h.cardId ? () => onOpenCard(h.cardId as string) : undefined,
    })
  }

  const totalRows: { label: string; value: number }[] = [
    { label: t('statistics.total.maps'), value: totals.maps },
    { label: t('statistics.total.pins'), value: totals.pins },
    { label: t('statistics.total.boards'), value: totals.boards },
    { label: t('statistics.total.events'), value: totals.events },
    { label: t('statistics.total.birthdays'), value: totals.birthdays },
    { label: t('statistics.total.documents'), value: totals.documents },
    { label: t('statistics.total.images'), value: totals.images },
    { label: t('statistics.total.videos'), value: totals.videos },
    { label: t('statistics.total.tags'), value: totals.tags },
    { label: t('statistics.total.sheets'), value: totals.sheets },
    { label: t('statistics.total.books'), value: totals.books },
    { label: t('statistics.total.chapters'), value: totals.chapters },
    { label: t('statistics.total.quests'), value: totals.quests },
    { label: t('statistics.total.sessions'), value: totals.sessions },
    { label: t('statistics.total.rollTables'), value: totals.rollTables },
    { label: t('statistics.total.diceRolls'), value: totals.diceRolls },
    { label: t('statistics.total.folders'), value: totals.folders },
    { label: t('statistics.total.types'), value: totals.types },
  ]

  return (
    <div className="flex flex-col gap-4" data-statistics>
      <div>
        <h2 className="font-serif text-2xl">{t('statistics.title')}</h2>
        <p className="mt-1 max-w-3xl text-sm text-muted">{t('statistics.subtitle')}</p>
        <p className="mt-1 text-sm text-muted">
          {worldAge}
          {highlights.currentDate && <> · {t('statistics.currentDate', { date: dateLabel(highlights.currentDate) })}</>}
        </p>
      </div>

      {totals.cards === 0 && totals.events === 0 && totals.books === 0 ? (
        <div className="rounded-xl border border-line bg-panel p-6 text-muted">{t('statistics.empty')}</div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            {bigNumbers.map((n) => (
              <div key={n.label} className="rounded-xl border border-line bg-panel p-4">
                <p className="font-serif text-4xl leading-none text-accent">{n.value}</p>
                <p className="mt-2 font-medium">{n.label}</p>
                <p className="mt-0.5 text-sm text-muted">{n.detail}</p>
              </div>
            ))}
          </div>

          <div className="grid gap-4 xl:grid-cols-2">
            <section className="rounded-xl border border-line bg-panel p-4" aria-label={t('statistics.byType')}>
              <h3 className="font-serif text-lg">{t('statistics.byType')}</h3>
              <div className="mt-3 flex flex-col gap-2">
                {byType.map((b) => (
                  <div key={b.typeId ?? 'sem-tipo'} className="flex items-center gap-2 text-sm">
                    <span
                      className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ background: b.color ?? 'var(--muted)' }}
                      aria-hidden
                    />
                    <span className="w-32 shrink-0 truncate">{b.typeId === null ? t('statistics.noType') : b.name}</span>
                    <span className="h-3 min-w-0 flex-1 overflow-hidden rounded bg-raised">
                      <span
                        className="block h-full rounded"
                        style={{ width: `${Math.max(3, (b.count / maxTypeCount) * 100)}%`, background: b.color ?? 'var(--accent)' }}
                      />
                    </span>
                    <span className="w-10 shrink-0 text-right font-medium">{fmt(b.count)}</span>
                    <span className="hidden w-28 shrink-0 text-right text-muted sm:block">
                      {t('statistics.typeWords', { count: fmt(b.words) })}
                    </span>
                  </div>
                ))}
              </div>
            </section>

            <section className="rounded-xl border border-line bg-panel p-4" aria-label={t('statistics.highlights')}>
              <h3 className="font-serif text-lg">{t('statistics.highlights')}</h3>
              <div className="mt-2 flex flex-col">
                {highlightRows.map((row) => {
                  const inner = (
                    <>
                      <span className="w-44 shrink-0 text-sm text-muted">{row.label}</span>
                      <span className="min-w-0 flex-1 truncate font-medium">{row.name}</span>
                      <span className="shrink-0 text-sm text-muted">{row.detail}</span>
                    </>
                  )
                  return row.onClick ? (
                    <button
                      key={row.label}
                      className="flex items-baseline gap-2 rounded px-1 py-1.5 text-left hover:bg-raised"
                      onClick={row.onClick}
                    >
                      {inner}
                    </button>
                  ) : (
                    <div key={row.label} className="flex items-baseline gap-2 px-1 py-1.5">
                      {inner}
                    </div>
                  )
                })}
              </div>
            </section>
          </div>

          <section className="rounded-xl border border-line bg-panel p-4" aria-label={t('statistics.activity')}>
            <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1">
              <h3 className="font-serif text-lg">{t('statistics.activity')}</h3>
              <p className="text-sm text-muted">
                {t('statistics.last7')}:{' '}
                <span className="text-ink">
                  {t('statistics.createdEdited', {
                    created: fmt(activity.last7Days.created),
                    edited: fmt(activity.last7Days.edited),
                  })}
                </span>
              </p>
              <p className="text-sm text-muted">
                {t('statistics.last30')}:{' '}
                <span className="text-ink">
                  {t('statistics.createdEdited', {
                    created: fmt(activity.last30Days.created),
                    edited: fmt(activity.last30Days.edited),
                  })}
                </span>
              </p>
              <p className="ml-auto flex items-center gap-3 text-xs text-muted">
                <span className="flex items-center gap-1">
                  <span className="inline-block h-2.5 w-2.5 rounded-sm bg-accent" aria-hidden />
                  {t('statistics.legendCreated')}
                </span>
                <span className="flex items-center gap-1">
                  <span className="inline-block h-2.5 w-2.5 rounded-sm bg-raised ring-1 ring-line" aria-hidden />
                  {t('statistics.legendEdited')}
                </span>
              </p>
            </div>
            <p className="mt-1 text-sm text-muted">{t('statistics.byMonth')}</p>
            <div className="mt-3 flex h-36 items-end gap-1.5" role="img" aria-label={t('statistics.byMonth')}>
              {activity.byMonth.map((m) => (
                <div key={m.month} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1">
                  <span className="text-xs text-muted">{m.created + m.edited > 0 ? fmt(m.created + m.edited) : ''}</span>
                  <div
                    className="flex w-full max-w-10 flex-col-reverse overflow-hidden rounded-t"
                    style={{ height: `${Math.max(2, ((m.created + m.edited) / maxMonth) * 100)}%` }}
                    title={`${monthLabel(m.month)}: ${t('statistics.createdEdited', { created: fmt(m.created), edited: fmt(m.edited) })}`}
                  >
                    <div className="bg-accent" style={{ height: `${m.created + m.edited === 0 ? 0 : (m.created / (m.created + m.edited)) * 100}%` }} />
                    <div className="flex-1 bg-raised ring-1 ring-inset ring-line" />
                  </div>
                  <span className="truncate text-xs text-muted">{monthLabel(m.month)}</span>
                </div>
              ))}
            </div>
            {activity.recentCards.length > 0 && (
              <div className="mt-3 border-t border-line pt-3">
                <p className="text-sm font-medium">{t('statistics.recent')}</p>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {activity.recentCards.map((c) => (
                    <button
                      key={c.cardId}
                      className="rounded-full bg-raised px-3 py-1 text-sm hover:text-accent"
                      onClick={() => onOpenCard(c.cardId)}
                    >
                      {c.title}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>

          <section className="rounded-xl border border-line bg-panel p-4" aria-label={t('statistics.totals')}>
            <h3 className="font-serif text-lg">{t('statistics.totals')}</h3>
            <div className="mt-3 grid grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-3 xl:grid-cols-6">
              {totalRows.map((row) => (
                <div key={row.label} className="flex items-baseline justify-between gap-2 border-b border-line/60 pb-1">
                  <span className="text-sm text-muted">{row.label}</span>
                  <span className="font-serif text-lg">{fmt(row.value)}</span>
                </div>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  )
}
