import type { CardBirthdayValue, FantasyDate, FantasyMoon, WorldCalendar } from '../types'
import type { Locale } from '../locales'
import { translate } from '../locales'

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
 * "15 de Março, ano 342" — com o dia da semana quando o calendário tem.
 * Em inglês (0.6.7): "Sunday, March 15, year 342". Os nomes de mês e de
 * dia da semana são os do calendário (conteúdo do mundo) — o idioma só
 * muda o formato. Sem `locale`, o português fica exatamente como antes.
 */
export function formatFantasyDate(calendar: WorldCalendar, date: FantasyDate, locale: Locale = 'pt-BR'): string {
  const month = calendar.months[date.month]
  const monthName = month ? month.name : locale === 'en' ? `Month ${date.month + 1}` : `Mês ${date.month + 1}`
  const weekday = fantasyWeekday(calendar, date)
  if (locale === 'en') {
    return weekday ? `${weekday}, ${monthName} ${date.day}, year ${date.year}` : `${monthName} ${date.day}, year ${date.year}`
  }
  return weekday ? `${weekday}, ${date.day} de ${monthName}, ano ${date.year}` : `${date.day} de ${monthName}, ano ${date.year}`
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
    return date.year ? `${monthName} ${date.day}, year ${date.year}` : `${monthName} ${date.day}`
  }
  return date.year ? `${date.day} de ${monthName}, ano ${date.year}` : `${date.day} de ${monthName}`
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
  return {
    months: monthsOut,
    weekdays: weekdays.length > 0 ? weekdays : fallback.weekdays,
    moons,
    currentDate,
  }
}

/** Conta as palavras de um texto (para o contador e as revisões). */
export function countWords(text: string): number {
  const words = text.split(/\s+/).filter((w) => w !== '')
  return words.length
}
