import type { SqliteDatabase } from '../db/database'
import { parseJson } from '../parseJson'
import type { CardBirthday } from '../types'
import { daysPerYear, daysUntilMonthDay, fantasyDayNumber, isValidFantasyDate, parseBirthdayValue } from './calendar'
import { getCalendar } from './timeline'
import { secretCardIds, stripSecretText, type PlayerViewOptions } from './secrets'

/**
 * Aniversários da linha do tempo (0.4.4): a data de nascimento vive na
 * propriedade `nascimento` do card (campo `date` do tipo Personagem) —
 * não há tabela nova; o aniversário viaja com o card no backup e no save
 * de mundo. A lista é ordenada pelo dia do ano no calendário do mundo, e
 * os dias até o próximo aniversário usam a data atual do mundo (quando
 * definida no calendário).
 */

/** Aniversários do mundo, ordenados pelo dia do ano no calendário de fantasia. */
export function listBirthdays(db: SqliteDatabase, worldId: string, opts?: PlayerViewOptions): CardBirthday[] {
  const calendar = getCalendar(db, worldId)
  const yearDays = daysPerYear(calendar)
  const current = calendar.currentDate ?? null
  const currentValid = current !== null && isValidFantasyDate(calendar, current) ? current : null
  const todayDoy = currentValid ? fantasyDayNumber(calendar, currentValid) - (currentValid.year - 1) * yearDays : null
  const rows = db.prepare(`SELECT id, title, properties FROM cards WHERE world_id = ?`).all(worldId) as Record<string, unknown>[]
  const secretIds = opts?.playerMode ? secretCardIds(db, worldId) : new Set<string>()
  const out: CardBirthday[] = []
  for (const row of rows) {
    if (secretIds.has(String(row.id))) continue
    const props = parseJson<Record<string, unknown>>(String(row.properties ?? '{}'), {})
    const value = parseBirthdayValue(props.nascimento)
    if (!value) continue
    // A data tem que existir no calendário atual — se um mês sumiu ou
    // encurtou na configuração, o aniversário fica de fora em vez de
    // quebrar a lista.
    if (!isValidFantasyDate(calendar, { day: value.day, month: value.month, year: value.year ?? 1 })) continue
    const dayOfYear = fantasyDayNumber(calendar, { day: value.day, month: value.month, year: 1 })
    let daysUntil: number | null = null
    let nextAge: number | null = null
    if (currentValid && todayDoy !== null) {
      daysUntil = daysUntilMonthDay(calendar, currentValid, value.month, value.day)
      if (value.year !== null) {
        const nextYear = currentValid.year + (dayOfYear < todayDoy ? 1 : 0)
        nextAge = nextYear - value.year
      }
    }
    out.push({
      cardId: String(row.id),
      title: opts?.playerMode ? stripSecretText(String(row.title)) : String(row.title),
      day: value.day,
      month: value.month,
      year: value.year,
      dayOfYear,
      daysUntil,
      nextAge,
    })
  }
  out.sort((a, b) => a.dayOfYear - b.dayOfYear || a.title.localeCompare(b.title))
  return out
}
