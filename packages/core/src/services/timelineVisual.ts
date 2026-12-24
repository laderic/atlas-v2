import type { FantasyDate, TimelineEvent, WorldCalendar } from '../types'
import type { Locale } from '../locales'
import { translate } from '../locales'
import { daysPerYear, fantasyDayNumber } from './calendar'

/**
 * Linha do tempo visual (0.6.34) — lógica pura, sem banco nem tela:
 * duração do evento, salto de tempo entre eventos e o desenho da
 * vista horizontal (barras em faixas, escala que aguenta milênios).
 * O renderer só desenha o que sai daqui; os testes provam a conta.
 */

/** Data de fim do evento, ou null quando é pontual. */
export function timelineEventEnd(event: TimelineEvent): FantasyDate | null {
  if (event.endDay === null || event.endMonth === null || event.endYear === null) return null
  return { day: event.endDay, month: event.endMonth, year: event.endYear }
}

/** Dias entre o começo e o fim (0 = pontual ou mesmo dia). */
export function timelineEventDurationDays(calendar: WorldCalendar, event: TimelineEvent): number {
  const end = timelineEventEnd(event)
  if (!end) return 0
  return Math.max(0, fantasyDayNumber(calendar, end) - fantasyDayNumber(calendar, event))
}

/**
 * Duração escrita no calendário do mundo: "160 dias", "3 meses",
 * "2 anos", "1 ano e 3 meses", "504 anos". Anos cheios primeiro;
 * resto vira meses (pelo tamanho médio do mês) e depois dias. Acima
 * de 9 anos, só os anos — o resto é ruído numa era de séculos.
 */
export function formatTimelineDuration(calendar: WorldCalendar, days: number, locale: Locale = 'pt-BR'): string {
  const total = Math.max(0, Math.floor(days))
  const yearDays = Math.max(1, daysPerYear(calendar))
  const years = Math.floor(total / yearDays)
  let rest = total - years * yearDays
  const monthDays = Math.max(1, Math.round(yearDays / Math.max(1, calendar.months.length)))
  let months = Math.floor(rest / monthDays)
  rest -= months * monthDays
  // Resto que é quase um mês inteiro arredonda para o mês.
  if (months > 0 && rest >= monthDays - 2) {
    months += 1
    rest = 0
  }
  const part = (count: number, one: string, other: string) =>
    count === 1 ? translate(locale, one) : translate(locale, other, { count: formatCount(count, locale) })
  const yearPart = years > 0 ? part(years, 'timeline.duration.year.one', 'timeline.duration.year.other') : ''
  const monthPart = months > 0 ? part(months, 'timeline.duration.month.one', 'timeline.duration.month.other') : ''
  const dayPart = part(Math.max(rest, years === 0 && months === 0 ? total : rest), 'timeline.duration.day.one', 'timeline.duration.day.other')
  if (years >= 10) return yearPart
  if (years > 0 && months > 0) return translate(locale, 'timeline.duration.join', { first: yearPart, second: monthPart })
  if (years > 0) return yearPart
  if (months > 0 && rest > 0 && months < 3) {
    return translate(locale, 'timeline.duration.join', { first: monthPart, second: dayPart })
  }
  if (months > 0) return monthPart
  return dayPart
}

/** Número com separador de milhar do idioma ("1.437" / "1,437"). */
export function formatCount(count: number, locale: Locale = 'pt-BR'): string {
  return count.toLocaleString(locale === 'en' ? 'en-US' : 'pt-BR')
}

/**
 * Salto escrito entre um evento e o anterior: "1.437 anos depois",
 * "160 dias depois", "no mesmo dia". Conta do começo do anterior
 * (como na referência) — evento longo não empurra o salto do próximo.
 */
export function timelineGapLabel(
  calendar: WorldCalendar,
  previous: TimelineEvent,
  event: TimelineEvent,
  locale: Locale = 'pt-BR',
): string {
  const gap = fantasyDayNumber(calendar, event) - fantasyDayNumber(calendar, previous)
  if (gap <= 0) return translate(locale, 'timeline.gap.sameDay')
  return translate(locale, 'timeline.gap.later', { duration: formatTimelineDuration(calendar, gap, locale) })
}

/** Data de fantasia a partir do número absoluto de dias (inverso de fantasyDayNumber). */
export function fantasyDateFromDayNumber(calendar: WorldCalendar, dayNumber: number): FantasyDate {
  const yearDays = Math.max(1, daysPerYear(calendar))
  const year = Math.floor(dayNumber / yearDays) + 1
  let rest = dayNumber - (year - 1) * yearDays
  let month = 0
  while (month < calendar.months.length - 1 && rest >= calendar.months[month].days) {
    rest -= calendar.months[month].days
    month += 1
  }
  return { day: rest + 1, month, year }
}

export interface TimelineBar {
  eventId: string
  /** Faixa (linha) da barra — eventos que se sobrepõem ficam em faixas diferentes. */
  lane: number
  /** Começo e fim em dias absolutos do calendário. */
  startDay: number
  endDay: number
  /** Posição e largura em px na escala atual (largura mínima para o pontual aparecer). */
  x: number
  width: number
  /** Título escrito na barra (com a duração, quando tem fim). */
  label: string
  /**
   * Onde o título fica (0.6.35): dentro da barra quando cabe; senão
   * fora, ao lado dela — evento pequeno nunca fica sem nome visível.
   */
  labelSide: 'inside' | 'right' | 'left'
  /** Largura estimada do título em px (fonte de 12px da vista). */
  labelWidth: number
}

export interface TimelineTick {
  day: number
  x: number
  label: string
}

export interface TimelineBarsLayout {
  bars: TimelineBar[]
  lanes: number
  ticks: TimelineTick[]
  /** Largura total do desenho em px (cresce com o zoom; a tela rola para o lado). */
  widthPx: number
  minDay: number
  maxDay: number
  pxPerDay: number
}

/**
 * Vista horizontal: cada evento vira uma barra na escala do tempo.
 * `zoom` 1 = tudo cabe na largura dada (milênios comprimidos); zoom
 * maior estica o desenho e a tela rola. Faixas por ganância: a barra
 * entra na primeira faixa livre na época dela, então sobreposição
 * aparece empilhada, nunca escondida.
 */
export function layoutTimelineBars(
  calendar: WorldCalendar,
  events: TimelineEvent[],
  opts: { widthPx: number; zoom?: number; locale?: Locale },
): TimelineBarsLayout {
  const locale = opts.locale ?? 'pt-BR'
  const zoom = Math.max(1, Math.min(200, opts.zoom ?? 1))
  const widthPx = Math.max(320, Math.floor(opts.widthPx)) * zoom
  if (events.length === 0) {
    return { bars: [], lanes: 0, ticks: [], widthPx, minDay: 0, maxDay: 0, pxPerDay: 1 }
  }
  const spans = events.map((event) => {
    const startDay = fantasyDayNumber(calendar, event)
    const end = timelineEventEnd(event)
    const endDay = end ? Math.max(startDay, fantasyDayNumber(calendar, end)) : startDay
    return { event, startDay, endDay }
  })
  const minDay = Math.min(...spans.map((s) => s.startDay))
  const maxDay = Math.max(...spans.map((s) => s.endDay))
  // Folga nas pontas para a primeira/última barra não colar na borda.
  const spanDays = Math.max(1, maxDay - minDay)
  const padDays = Math.max(1, Math.round(spanDays * 0.04))
  const from = minDay - padDays
  const to = maxDay + padDays
  const pxPerDay = widthPx / Math.max(1, to - from)
  const xOf = (day: number) => (day - from) * pxPerDay

  const sorted = [...spans].sort((a, b) => a.startDay - b.startDay || b.endDay - a.endDay)
  // Título sempre visível (0.6.35): dentro da barra quando cabe; fora,
  // ao lado, quando a barra é curta demais. A faixa é escolhida pelo
  // espaço que barra + título ocupam em px — assim o título de fora
  // não fica por cima do vizinho, ele desce para outra faixa.
  const LABEL_GAP = 6
  const placed = sorted.map((s) => {
    const x = xOf(s.startDay)
    const width = Math.max(10, (s.endDay - s.startDay) * pxPerDay)
    const durationDays = s.endDay - s.startDay
    const label =
      timelineEventEnd(s.event) && durationDays > 0
        ? `${s.event.title} (${formatTimelineDuration(calendar, durationDays, locale)})`
        : s.event.title
    // Estimativa da fonte de 12px da vista (média ~6,6px por caractere).
    const labelWidth = Math.ceil(label.length * 6.6) + 8
    const inside = width >= labelWidth + 16
    // Fora à direita, a menos que encoste na borda direita do desenho
    // e caiba à esquerda.
    const labelSide: TimelineBar['labelSide'] = inside
      ? 'inside'
      : x + width + LABEL_GAP + labelWidth > widthPx && x - LABEL_GAP - labelWidth >= 0
        ? 'left'
        : 'right'
    const fromPx = labelSide === 'left' ? x - LABEL_GAP - labelWidth : x
    const toPx = labelSide === 'right' ? x + width + LABEL_GAP + labelWidth : x + width
    return { s, x, width, label, labelWidth, labelSide, fromPx, toPx }
  })
  const laneEndsPx: number[] = []
  const bars: TimelineBar[] = placed.map((p) => {
    let lane = laneEndsPx.findIndex((end) => end + 4 <= p.fromPx)
    if (lane === -1) {
      lane = laneEndsPx.length
      laneEndsPx.push(p.toPx)
    } else {
      laneEndsPx[lane] = p.toPx
    }
    return {
      eventId: p.s.event.id,
      lane,
      startDay: p.s.startDay,
      endDay: p.s.endDay,
      x: p.x,
      width: p.width,
      label: p.label,
      labelSide: p.labelSide,
      labelWidth: p.labelWidth,
    }
  })
  // O desenho cresce para o título da direita não ser cortado.
  const contentWidthPx = Math.max(widthPx, ...placed.map((p) => p.toPx + 8))

  // Marcas da grade: passo redondo (dia/semana/mês/ano/década/século…)
  // mirando umas 8 marcas na largura visível.
  const yearDays = Math.max(1, daysPerYear(calendar))
  const monthDays = Math.max(1, Math.round(yearDays / Math.max(1, calendar.months.length)))
  const steps = [1, 7, monthDays, yearDays, yearDays * 5, yearDays * 10, yearDays * 25, yearDays * 50, yearDays * 100, yearDays * 250, yearDays * 500, yearDays * 1000, yearDays * 5000]
  const targetStep = (to - from) / 8
  const step = steps.find((s) => s >= targetStep) ?? steps[steps.length - 1]
  const ticks: TimelineTick[] = []
  const firstTick = Math.ceil(from / step) * step
  for (let day = firstTick; day <= to; day += step) {
    const date = fantasyDateFromDayNumber(calendar, day)
    const label =
      step >= yearDays
        ? translate(locale, 'timeline.date.year') + ' ' + formatCount(date.year, locale)
        : `${date.day} ${calendar.months[date.month]?.name ?? ''} · ${formatCount(date.year, locale)}`
    ticks.push({ day, x: xOf(day), label })
  }

  return { bars, lanes: laneEndsPx.length, ticks, widthPx: contentWidthPx, minDay, maxDay, pxPerDay }
}

/* ------------------------------------------------------------------ */
/* Linha do tempo de aniversários (0.6.35)                             */
/* ------------------------------------------------------------------ */

export interface BirthdayPoint {
  cardId: string
  /** Posição do ponto no eixo, em px. */
  x: number
  /** Altura da etiqueta (0 = colada no eixo; maior = mais empilhada). */
  row: number
  /** Largura estimada da etiqueta (foto + nome) e onde ela começa. */
  labelWidth: number
  labelLeft: number
  /** Fora da vista porque juntou gente demais (vai para o selo +N). */
  hidden: boolean
}

export interface BirthdayClusterBadge {
  /** Posição do selo +N no eixo, em px. */
  x: number
  row: number
  count: number
  cardIds: string[]
}

export interface BirthdayTimelineLayout {
  points: BirthdayPoint[]
  badges: BirthdayClusterBadge[]
  ticks: TimelineTick[]
  widthPx: number
  /** Quantas alturas de etiqueta a vista precisa. */
  rows: number
}

/**
 * Aniversários numa linha separada (referência do laderic): eixo
 * horizontal do tempo, um ponto por personagem no ano de nascimento e
 * etiqueta em pílula (foto + nome) ligada ao ponto, empilhada em
 * alturas diferentes quando as datas são próximas. Juntando gente
 * demais no mesmo trecho, o excedente vira um selo "+N" — expandindo,
 * todos aparecem. Só entra quem tem ano de nascimento.
 */
export function layoutBirthdayTimeline(
  calendar: WorldCalendar,
  birthdays: { cardId: string; title: string; day: number; month: number; year: number | null }[],
  opts: { widthPx: number; zoom?: number; locale?: Locale; maxRows?: number },
): BirthdayTimelineLayout {
  const locale = opts.locale ?? 'pt-BR'
  const zoom = Math.max(1, Math.min(200, opts.zoom ?? 1))
  const widthPx = Math.max(320, Math.floor(opts.widthPx)) * zoom
  const maxRows = opts.maxRows ?? 6
  const dated = birthdays
    .filter((b): b is typeof b & { year: number } => b.year !== null)
    .map((b) => ({ ...b, dayNumber: fantasyDayNumber(calendar, b) }))
    .sort((a, b) => a.dayNumber - b.dayNumber || a.title.localeCompare(b.title))
  if (dated.length === 0) return { points: [], badges: [], ticks: [], widthPx, rows: 0 }

  const minDay = Math.min(...dated.map((b) => b.dayNumber))
  const maxDay = Math.max(...dated.map((b) => b.dayNumber))
  const spanDays = Math.max(1, maxDay - minDay)
  const padDays = Math.max(1, Math.round(spanDays * 0.06))
  const from = minDay - padDays
  const to = maxDay + padDays
  const pxPerDay = widthPx / Math.max(1, to - from)
  const xOf = (day: number) => (day - from) * pxPerDay

  // Etiqueta centrada no ponto (presa nas bordas), empilhada na
  // primeira altura livre naquele trecho — nunca por cima da vizinha.
  const rowEnds: number[] = []
  const points: BirthdayPoint[] = dated.map((b) => {
    const x = xOf(b.dayNumber)
    const labelWidth = Math.ceil(b.title.length * 6.6) + 52
    const labelLeft = Math.max(0, Math.min(widthPx - labelWidth, x - labelWidth / 2))
    let row = rowEnds.findIndex((end) => end + 8 <= labelLeft)
    if (row === -1) {
      row = rowEnds.length
      rowEnds.push(labelLeft + labelWidth)
    } else {
      rowEnds[row] = labelLeft + labelWidth
    }
    return { cardId: b.cardId, x, row, labelWidth, labelLeft, hidden: row >= maxRows }
  })

  // Excedente vira selo +N agrupado por trecho próximo do eixo.
  const badges: BirthdayClusterBadge[] = []
  for (const point of points.filter((p) => p.hidden)) {
    const badge = badges.find((bd) => Math.abs(bd.x - point.x) <= 28)
    if (badge) {
      badge.count += 1
      badge.cardIds.push(point.cardId)
    } else {
      badges.push({ x: point.x, row: maxRows, count: 1, cardIds: [point.cardId] })
    }
  }
  const visibleRows = points.some((p) => !p.hidden)
    ? Math.max(...points.filter((p) => !p.hidden).map((p) => p.row)) + 1
    : 0
  const rows = badges.length > 0 ? Math.max(visibleRows, maxRows + 1) : visibleRows

  const yearDays = Math.max(1, daysPerYear(calendar))
  const monthDays = Math.max(1, Math.round(yearDays / Math.max(1, calendar.months.length)))
  const steps = [1, 7, monthDays, yearDays, yearDays * 5, yearDays * 10, yearDays * 25, yearDays * 50, yearDays * 100, yearDays * 250, yearDays * 500, yearDays * 1000]
  const step = steps.find((s) => s >= (to - from) / 8) ?? steps[steps.length - 1]
  const ticks: TimelineTick[] = []
  for (let day = Math.ceil(from / step) * step; day <= to; day += step) {
    const date = fantasyDateFromDayNumber(calendar, day)
    ticks.push({
      day,
      x: xOf(day),
      label:
        step >= yearDays
          ? translate(locale, 'timeline.date.year') + ' ' + formatCount(date.year, locale)
          : `${date.day} ${calendar.months[date.month]?.name ?? ''} · ${formatCount(date.year, locale)}`,
    })
  }

  return { points, badges, ticks, widthPx, rows }
}
