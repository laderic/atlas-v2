import type { FantasyDate, FantasyMoon, WorldCalendar } from '../types'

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

/** Calendário padrão de um mundo novo. */
export function defaultCalendar(): WorldCalendar {
  return {
    months: DEFAULT_MONTH_NAMES.map((name) => ({ name, days: 30 })),
    weekdays: [...DEFAULT_WEEKDAYS],
    moons: [{ name: 'Lua', cycleDays: 28 }],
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

/** "15 de Março, ano 342" — com o dia da semana quando o calendário tem. */
export function formatFantasyDate(calendar: WorldCalendar, date: FantasyDate): string {
  const month = calendar.months[date.month]
  const monthName = month ? month.name : `Mês ${date.month + 1}`
  const weekday = fantasyWeekday(calendar, date)
  return weekday ? `${weekday}, ${date.day} de ${monthName}, ano ${date.year}` : `${date.day} de ${monthName}, ano ${date.year}`
}

/** Fase de uma lua numa data: Nova, Crescente, Cheia ou Minguante. */
export function moonPhase(moon: FantasyMoon, absoluteDay: number): string {
  if (!moon.cycleDays || moon.cycleDays < 2) return ''
  const pos = (((absoluteDay % moon.cycleDays) + moon.cycleDays) % moon.cycleDays) / moon.cycleDays
  if (pos < 0.125 || pos >= 0.875) return 'Nova'
  if (pos < 0.375) return 'Crescente'
  if (pos < 0.625) return 'Cheia'
  return 'Minguante'
}

/** Fase de cada lua do calendário numa data. */
export function moonPhases(calendar: WorldCalendar, date: FantasyDate): { name: string; phase: string }[] {
  const absolute = fantasyDayNumber(calendar, date)
  return calendar.moons.map((moon) => ({ name: moon.name, phase: moonPhase(moon, absolute) }))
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
  return {
    months: months.length > 0 ? months : fallback.months,
    weekdays: weekdays.length > 0 ? weekdays : fallback.weekdays,
    moons,
  }
}

/** Conta as palavras de um texto (para o contador e as revisões). */
export function countWords(text: string): number {
  const words = text.split(/\s+/).filter((w) => w !== '')
  return words.length
}
