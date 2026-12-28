import type {
  CardBirthday,
  CardBirthdayValue,
  FantasyDate,
  FantasyEra,
  FantasyMoon,
  TimelineEvent,
  WorldCalendar,
} from '../types'
import type { Locale } from '../locales'
import { translate } from '../locales'
import { stripTextFormat } from './textFormat'

/**
 * Calendário de fantasia (Fase 3, 0.4.0) — lógica pura, sem banco nem Node.
 *
 * O calendário é configurável por mundo: meses com nome e duração, dias da
 * semana e luas (nome + ciclo em dias). A data de fantasia vira um número
 * absoluto de dias (para ordenar eventos) e um dia da semana.
 */

/** Meses padrão: 12 meses de 30 dias, com nomes em português. */
export const DEFAULT_MONTH_NAMES = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
] as const

/** Dias da semana padrão: 7 dias. */
export const DEFAULT_WEEKDAYS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'] as const

/** Meses padrão em inglês (0.6.7): 12 meses de 30 dias. */
export const DEFAULT_MONTH_NAMES_EN = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
] as const

/** Dias da semana padrão em inglês (0.6.7): 7 dias. */
export const DEFAULT_WEEKDAYS_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const

/**
 * Calendário padrão de um mundo novo (0.6.7): os nomes padrão dos meses
 * (e dos dias da semana e da lua) vêm no idioma. Só vale para mundos
 * novos — os meses de um calendário já gravado no banco NÃO mudam, são
 * conteúdo do mundo.
 */
export function defaultCalendar(locale: Locale = 'pt-BR'): WorldCalendar {
  const months = locale === 'en' ? DEFAULT_MONTH_NAMES_EN : DEFAULT_MONTH_NAMES
  const weekdays = locale === 'en' ? DEFAULT_WEEKDAYS_EN : DEFAULT_WEEKDAYS
  return {
    months: months.map((name) => ({ name, days: 30 })),
    weekdays: [...weekdays],
    moons: [{ name: locale === 'en' ? 'Moon' : 'Lua', cycleDays: 28 }],
    currentDate: null,
  }
}

/** Quantos dias tem o ano no calendário. */
export function daysPerYear(calendar: WorldCalendar): number {
  return calendar.months.reduce((sum, m) => sum + m.days, 0)
}

/** Valida um mês/dia no calendário — `month` é o índice (0..n-1). */
export function isValidFantasyDate(calendar: WorldCalendar, date: FantasyDate): boolean {
  if (!Number.isInteger(date.year) || date.year < 1) return false
  if (!Number.isInteger(date.month) || date.month < 0 || date.month >= calendar.months.length) return false
  if (!Number.isInteger(date.day) || date.day < 1 || date.day > calendar.months[date.month].days) return false
  return true
}

/**
 * Número absoluto de dias desde o dia 1 do mês 1 do ano 1 — serve para
 * ordenar eventos cronologicamente, qualquer que seja o calendário.
 */
export function fantasyDayNumber(calendar: WorldCalendar, date: FantasyDate): number {
  const yearDays = daysPerYear(calendar)
  let days = (date.year - 1) * yearDays
  for (let i = 0; i < date.month; i++) days += calendar.months[i].days
  return days + (date.day - 1)
}

/** Nome do dia da semana de uma data (o dia 1 do ano 1 cai no 1º dia). */
export function fantasyWeekday(calendar: WorldCalendar, date: FantasyDate): string {
  if (calendar.weekdays.length === 0) return ''
  const n = fantasyDayNumber(calendar, date)
  return calendar.weekdays[((n % calendar.weekdays.length) + calendar.weekdays.length) % calendar.weekdays.length]
}

/**
 * Era de um ano absoluto (0.6.36) e o ano dentro dela. Era normal cobre
 * do `startYear` até a próxima era normal começar; ano dentro dela é
 * `year - startYear + 1`. Era regressiva (`backward`) cobre os anos
 * ANTES do `startYear`, contando para trás: `startYear - year` (ano 99
 * com começo em 100 = ano 1 da era de antes). Sem era para o ano,
 * devolve null e a data fica como sempre foi.
 */
export function eraForYear(
  calendar: WorldCalendar,
  year: number,
): { era: FantasyEra; yearInEra: number } | null {
  const eras = calendar.eras ?? []
  if (eras.length === 0 || !Number.isInteger(year) || year < 1) return null
  // Era normal mais recente que já começou vence.
  let best: FantasyEra | null = null
  for (const era of eras) {
    if (era.backward) continue
    if (era.startYear <= year && (best === null || era.startYear > best.startYear)) best = era
  }
  if (best) return { era: best, yearInEra: year - best.startYear + 1 }
  // Nenhuma era normal começou: vale a regressiva cujo começo está
  // mais perto (o menor startYear ainda no futuro).
  let back: FantasyEra | null = null
  for (const era of eras) {
    if (!era.backward) continue
    if (era.startYear > year && (back === null || era.startYear < back.startYear)) back = era
  }
  if (back) return { era: back, yearInEra: back.startYear - year }
  return null
}

/** "ano 501 11E" / "year 501 11E" — sem era, o ano absoluto de sempre. */
function yearLabel(calendar: WorldCalendar, year: number, locale: Locale): string {
  const found = eraForYear(calendar, year)
  if (!found) return locale === 'en' ? `year ${year}` : `ano ${year}`
  return locale === 'en'
    ? `year ${found.yearInEra} ${found.era.abbr}`
    : `ano ${found.yearInEra} ${found.era.abbr}`
}

/**
 * "15 de Março, ano 342" — com o dia da semana quando o calendário tem.
 * Em inglês (0.6.7): "Sunday, March 15, year 342". Os nomes de mês e de
 * dia da semana são os do calendário (conteúdo do mundo) — o idioma só
 * muda o formato. Sem `locale`, o português fica exatamente como antes.
 * Com eras (0.6.36), o ano vira o ano dentro da era: "ano 501 11E".
 */
export function formatFantasyDate(calendar: WorldCalendar, date: FantasyDate, locale: Locale = 'pt-BR'): string {
  const month = calendar.months[date.month]
  const monthName = month ? month.name : locale === 'en' ? `Month ${date.month + 1}` : `Mês ${date.month + 1}`
  const weekday = fantasyWeekday(calendar, date)
  if (locale === 'en') {
    return weekday
      ? `${weekday}, ${monthName} ${date.day}, ${yearLabel(calendar, date.year, locale)}`
      : `${monthName} ${date.day}, ${yearLabel(calendar, date.year, locale)}`
  }
  return weekday
    ? `${weekday}, ${date.day} de ${monthName}, ${yearLabel(calendar, date.year, locale)}`
    : `${date.day} de ${monthName}, ${yearLabel(calendar, date.year, locale)}`
}

/**
 * "15 de Março" — ou "15 de Março, ano 320" quando o ano é conhecido
 * (aniversário com ano de nascimento). Em inglês (0.6.7): "March 15"
 * (ou "March 15, year 320"). Sem `locale`, o português fica exatamente
 * como antes.
 */
export function formatFantasyDateShort(
  calendar: WorldCalendar,
  date: { day: number; month: number; year?: number | null },
  locale: Locale = 'pt-BR',
): string {
  const month = calendar.months[date.month]
  const monthName = month ? month.name : locale === 'en' ? `Month ${date.month + 1}` : `Mês ${date.month + 1}`
  if (locale === 'en') {
    return date.year ? `${monthName} ${date.day}, ${yearLabel(calendar, date.year, locale)}` : `${monthName} ${date.day}`
  }
  return date.year ? `${date.day} de ${monthName}, ${yearLabel(calendar, date.year, locale)}` : `${date.day} de ${monthName}`
}

/**
 * `true` quando o valor parece uma data de fantasia (`{day, month, year?}`) —
 * é o formato do campo `date` das propriedades do card (ex.: o Nascimento
 * do Personagem). O ano pode faltar (null) ou vir como número.
 */
export function isFantasyDateValue(value: unknown): value is FantasyDate {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const v = value as Record<string, unknown>
  return Number.isInteger(v.day) && Number.isInteger(v.month)
}

/**
 * Lê e valida uma data de nascimento guardada nas propriedades do card
 * (0.4.4): dia e mês inteiros, ano inteiro ≥ 1 ou ausente (null). Qualquer
 * outro formato vira null — o aniversário é ignorado em vez de quebrar.
 */
export function parseBirthdayValue(raw: unknown): CardBirthdayValue | null {
  if (!isFantasyDateValue(raw)) return null
  const o = raw as unknown as Record<string, unknown>
  if (o.year !== null && o.year !== undefined && (!Number.isInteger(o.year) || (o.year as number) < 1)) return null
  return {
    day: o.day as number,
    month: o.month as number,
    year: o.year === null || o.year === undefined ? null : (o.year as number),
  }
}

/**
 * Dias de `from` até a próxima ocorrência de (day, month) no calendário
 * (0.4.4, aniversários): 0 = hoje; a data já passada este ano volta no
 * ano que vem (circula pelos dias do ano). O dia e o mês têm que existir
 * no calendário — quem chama valida antes.
 */
export function daysUntilMonthDay(calendar: WorldCalendar, from: FantasyDate, month: number, day: number): number {
  const yearDays = daysPerYear(calendar)
  if (yearDays < 1) return 0
  const todayDoy = fantasyDayNumber(calendar, from) - (from.year - 1) * yearDays
  const targetDoy = fantasyDayNumber(calendar, { day, month, year: 1 })
  return (((targetDoy - todayDoy) % yearDays) + yearDays) % yearDays
}
export function moonPhase(moon: FantasyMoon, absoluteDay: number, locale: Locale = 'pt-BR'): string {
  if (!moon.cycleDays || moon.cycleDays < 2) return ''
  const pos = (((absoluteDay % moon.cycleDays) + moon.cycleDays) % moon.cycleDays) / moon.cycleDays
  if (pos < 0.125 || pos >= 0.875) return translate(locale, 'timeline.moonPhase.new')
  if (pos < 0.375) return translate(locale, 'timeline.moonPhase.waxing')
  if (pos < 0.625) return translate(locale, 'timeline.moonPhase.full')
  return translate(locale, 'timeline.moonPhase.waning')
}

/** Fase de cada lua do calendário numa data. */
export function moonPhases(calendar: WorldCalendar, date: FantasyDate, locale: Locale = 'pt-BR'): { name: string; phase: string }[] {
  const absolute = fantasyDayNumber(calendar, date)
  return calendar.moons.map((moon) => ({ name: moon.name, phase: moonPhase(moon, absolute, locale) }))
}

/**
 * Lê a configuração do calendário salva no banco (JSON), completando o
 * que faltar com os padrões — nunca quebra com configuração antiga ou
 * incompleta, e nunca aceita mês com 0 dias ou lista vazia.
 */
export function parseCalendarConfig(raw: unknown): WorldCalendar {
  const fallback = defaultCalendar()
  if (typeof raw !== 'object' || raw === null) return fallback
  const obj = raw as Record<string, unknown>

  const months = Array.isArray(obj.months)
    ? (obj.months as unknown[])
        .map((m) => {
          if (typeof m !== 'object' || m === null) return null
          const mm = m as Record<string, unknown>
          const name = typeof mm.name === 'string' && mm.name.trim() !== '' ? mm.name.trim() : null
          const days = typeof mm.days === 'number' && Number.isFinite(mm.days) ? Math.floor(mm.days) : 0
          return name && days >= 1 && days <= 366 ? { name, days } : null
        })
        .filter((m): m is { name: string; days: number } => m !== null)
    : []
  const weekdays = Array.isArray(obj.weekdays)
    ? (obj.weekdays as unknown[]).filter((w): w is string => typeof w === 'string' && w.trim() !== '').map((w) => w.trim())
    : []
  const moons = Array.isArray(obj.moons)
    ? (obj.moons as unknown[])
        .map((m) => {
          if (typeof m !== 'object' || m === null) return null
          const mm = m as Record<string, unknown>
          const name = typeof mm.name === 'string' && mm.name.trim() !== '' ? mm.name.trim() : null
          const cycleDays = typeof mm.cycleDays === 'number' && Number.isFinite(mm.cycleDays) ? Math.floor(mm.cycleDays) : 0
          return name && cycleDays >= 2 && cycleDays <= 366 ? { name, cycleDays } : null
        })
        .filter((m): m is FantasyMoon => m !== null)
    : []
  const monthsOut = months.length > 0 ? months : fallback.months
  // Data atual do mundo (0.4.4): só vale se o dia e o mês existirem no
  // calendário que acabou de ser lido — se os meses mudaram e a data
  // ficou inválida, ela some em vez de quebrar a contagem de aniversários.
  let currentDate: FantasyDate | null = null
  const rawCurrent = obj.currentDate
  if (typeof rawCurrent === 'object' && rawCurrent !== null) {
    const cd = rawCurrent as Record<string, unknown>
    const candidate: FantasyDate = {
      day: typeof cd.day === 'number' ? cd.day : 0,
      month: typeof cd.month === 'number' ? cd.month : -1,
      year: typeof cd.year === 'number' ? cd.year : 0,
    }
    if (isValidFantasyDate({ months: monthsOut, weekdays: [], moons: [] }, candidate)) currentDate = candidate
  }
  // Eras (0.6.36): sigla e nome não vazios, ano de começo inteiro ≥ 1;
  // ordenadas pelo começo e sem repetir sigla+começo. Configuração
  // antiga sem o campo continua sem era nenhuma.
  const erasRaw = Array.isArray(obj.eras)
    ? (obj.eras as unknown[])
        .map((e) => {
          if (typeof e !== 'object' || e === null) return null
          const ee = e as Record<string, unknown>
          const abbr = typeof ee.abbr === 'string' ? ee.abbr.trim().slice(0, 12) : ''
          const name = typeof ee.name === 'string' ? ee.name.trim().slice(0, 80) : ''
          const startYear =
            typeof ee.startYear === 'number' && Number.isFinite(ee.startYear) ? Math.floor(ee.startYear) : 0
          if (!abbr || !name || startYear < 1) return null
          const era: FantasyEra = { abbr, name, startYear }
          if (ee.backward === true) era.backward = true
          return era
        })
        .filter((e): e is FantasyEra => e !== null)
    : []
  const eras: FantasyEra[] = []
  for (const era of erasRaw.sort((a, b) => a.startYear - b.startYear)) {
    if (!eras.some((e) => e.abbr === era.abbr && e.startYear === era.startYear)) eras.push(era)
    if (eras.length >= 50) break
  }
  return {
    months: monthsOut,
    weekdays: weekdays.length > 0 ? weekdays : fallback.weekdays,
    moons,
    ...(eras.length > 0 ? { eras } : {}),
    currentDate,
  }
}

/** Conta as palavras de um texto (para o contador e as revisões). */
export function countWords(text: string): number {
  // Marcador de tamanho de trecho (1.0.30) não é palavra.
  const words = stripTextFormat(text).split(/\s+/).filter((w) => w !== '')
  return words.length
}

/**
 * Calendários prontos (0.6.36): ponto de partida para configurar o
 * mundo sem digitar mês por mês. Aplicar um preset troca meses, dias
 * da semana e luas — eras e data atual do mundo ficam como estão
 * (quem aplica decide). Nomes genéricos, sem copiar sistema de
 * terceiros: o gregoriano é o calendário real e o de fantasia é
 * inventado aqui (13 meses de 28 dias, duas luas).
 */
export interface CalendarPreset {
  id: 'gregorian' | 'fantasy'
  months: { name: string; days: number }[]
  weekdays: string[]
  moons: FantasyMoon[]
}

export function calendarPresets(locale: Locale = 'pt-BR'): CalendarPreset[] {
  const monthNames = locale === 'en' ? DEFAULT_MONTH_NAMES_EN : DEFAULT_MONTH_NAMES
  const weekdays = locale === 'en' ? DEFAULT_WEEKDAYS_EN : DEFAULT_WEEKDAYS
  const gregorianDays = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
  const fantasyNames =
    locale === 'en'
      ? ['Dawn', 'Sowing', 'Bloom', 'Sun', 'Harvest', 'Gold', 'Mist', 'Rain', 'Wind', 'Ember', 'Frost', 'Night', 'Turning']
      : ['Alvorada', 'Semeadura', 'Flores', 'Sol', 'Colheita', 'Ouro', 'Névoa', 'Chuva', 'Vento', 'Brasa', 'Geada', 'Noite', 'Virada']
  return [
    {
      id: 'gregorian',
      months: monthNames.map((name, i) => ({ name, days: gregorianDays[i] })),
      weekdays: [...weekdays],
      moons: [{ name: locale === 'en' ? 'Moon' : 'Lua', cycleDays: 29 }],
    },
    {
      id: 'fantasy',
      months: fantasyNames.map((name) => ({ name, days: 28 })),
      weekdays: [...weekdays],
      moons: [
        { name: locale === 'en' ? 'Greater Moon' : 'Lua Maior', cycleDays: 28 },
        { name: locale === 'en' ? 'Lesser Moon' : 'Lua Menor', cycleDays: 14 },
      ],
    },
  ]
}

/**
 * Grade de um mês (0.6.36, vista de calendário): semanas de células na
 * ordem dos dias da semana do calendário — `null` é o espaço vazio
 * antes do dia 1 / depois do último dia. O dia 1 do ano 1 cai no
 * primeiro dia da semana, como em `fantasyWeekday`.
 */
export function calendarMonthGrid(
  calendar: WorldCalendar,
  year: number,
  month: number,
): { weeks: (number | null)[][]; monthDays: number } {
  const monthDays = calendar.months[month]?.days ?? 0
  const columns = Math.max(1, calendar.weekdays.length)
  if (monthDays < 1 || year < 1) return { weeks: [], monthDays: 0 }
  const offset = ((fantasyDayNumber(calendar, { day: 1, month, year }) % columns) + columns) % columns
  const cells: (number | null)[] = []
  for (let i = 0; i < offset; i++) cells.push(null)
  for (let d = 1; d <= monthDays; d++) cells.push(d)
  while (cells.length % columns !== 0) cells.push(null)
  const weeks: (number | null)[][] = []
  for (let i = 0; i < cells.length; i += columns) weeks.push(cells.slice(i, i + columns))
  return { weeks, monthDays }
}

/** Mês anterior/seguinte na grade, virando o ano (nunca antes do ano 1). */
export function shiftCalendarMonth(
  calendar: WorldCalendar,
  year: number,
  month: number,
  delta: number,
): { year: number; month: number } {
  const total = calendar.months.length
  if (total < 1) return { year, month }
  const index = year * total + month + delta
  const nextYear = Math.floor(index / total)
  if (nextYear < 1) return { year: 1, month: 0 }
  return { year: nextYear, month: index - nextYear * total }
}

/**
 * "Ir para" da grade (0.6.37): converte o ano digitado em ano absoluto.
 * Sem era escolhida, o número é o ano absoluto de sempre. Com era, é o
 * ano dentro dela (era normal: `startYear + ano - 1`; regressiva:
 * `startYear - ano`). Devolve null quando o ano cai fora da era (ex.:
 * ano 9999 de uma era que já acabou) ou antes do ano 1 — a tela avisa
 * em vez de pular para um mês errado.
 */
export function absoluteYearFromEraYear(
  calendar: WorldCalendar,
  yearInEra: number,
  eraAbbr: string | null,
): number | null {
  if (!Number.isInteger(yearInEra) || yearInEra < 1) return null
  if (!eraAbbr) return yearInEra
  const era = (calendar.eras ?? []).find((e) => e.abbr === eraAbbr)
  if (!era) return null
  const absolute = era.backward ? era.startYear - yearInEra : era.startYear + yearInEra - 1
  if (absolute < 1) return null
  const found = eraForYear(calendar, absolute)
  if (!found || found.era.abbr !== era.abbr || found.yearInEra !== yearInEra) return null
  return absolute
}

/**
 * Lê o campo de ano do "Ir para" (0.6.37): aceita só o número ("7501",
 * ano absoluto ou da era escolhida no seletor) e também o jeito que a
 * data aparece na tela ("501 11E"), que vence o seletor. Número com
 * separador de milhar ("7.501" / "7,501") também vale. Qualquer outra
 * coisa devolve null.
 */
export function parseGoToYearInput(
  calendar: WorldCalendar,
  text: string,
  selectedEraAbbr: string | null,
): number | null {
  const trimmed = text.trim()
  if (trimmed === '') return null
  const withEra = /^(\d[\d.,]*)\s+(\S+)$/.exec(trimmed)
  if (withEra) {
    const yearInEra = Number(withEra[1].replace(/[.,]/g, ''))
    const era = (calendar.eras ?? []).find(
      (e) => e.abbr.toLocaleLowerCase() === withEra[2].toLocaleLowerCase(),
    )
    if (!era) return null
    return absoluteYearFromEraYear(calendar, yearInEra, era.abbr)
  }
  if (!/^\d[\d.,]*$/.test(trimmed)) return null
  const year = Number(trimmed.replace(/[.,]/g, ''))
  return absoluteYearFromEraYear(calendar, year, selectedEraAbbr)
}

/** Um achado da busca da grade: evento ou aniversário, com a data dele. */
export interface CalendarSearchHit {
  kind: 'event' | 'birthday'
  /** Id do evento, ou do card do aniversariante. */
  id: string
  title: string
  day: number
  month: number
  /** Ano do evento/nascimento; null = aniversário sem ano conhecido. */
  year: number | null
}

function foldForSearch(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase()
    .trim()
}

/**
 * Busca da grade (0.6.37): acha evento ou aniversariante pelo nome, sem
 * diferenciar maiúsculas nem acentos ("coroacao" acha "A coroação").
 * Quem começa com o texto buscado vem primeiro; depois, ordem
 * cronológica (aniversário sem ano por último). A lista que entra já
 * vem filtrada pela origem — no modo jogador, segredo nem chega aqui.
 */
export function searchCalendarEntries(
  events: TimelineEvent[],
  birthdays: CardBirthday[],
  query: string,
  limit = 12,
): CalendarSearchHit[] {
  const needle = foldForSearch(query)
  if (needle === '') return []
  const hits: CalendarSearchHit[] = []
  for (const event of events) {
    if (foldForSearch(event.title).includes(needle)) {
      hits.push({ kind: 'event', id: event.id, title: event.title, day: event.day, month: event.month, year: event.year })
    }
  }
  for (const birthday of birthdays) {
    if (foldForSearch(birthday.title).includes(needle)) {
      hits.push({
        kind: 'birthday',
        id: birthday.cardId,
        title: birthday.title,
        day: birthday.day,
        month: birthday.month,
        year: birthday.year,
      })
    }
  }
  const rank = (hit: CalendarSearchHit) => (foldForSearch(hit.title).startsWith(needle) ? 0 : 1)
  hits.sort(
    (a, b) =>
      rank(a) - rank(b) ||
      (a.year ?? Number.POSITIVE_INFINITY) - (b.year ?? Number.POSITIVE_INFINITY) ||
      a.month - b.month ||
      a.day - b.day ||
      a.title.localeCompare(b.title),
  )
  return hits.slice(0, Math.max(0, limit))
}
