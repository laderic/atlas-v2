import type { SqliteDatabase } from '../db/database'
import type { FantasyDate, TimelineEvent, TimelineEventInput, WorldCalendar } from '../types'
import { defaultCalendar, fantasyDayNumber, isValidFantasyDate, parseCalendarConfig } from './calendar'
import { newId } from './store'
import { secretCardIds, stripSecretText, type PlayerViewOptions } from './secrets'
import { ensure0634 } from '../db/migrations'

/**
 * Linha do tempo (Fase 3, 0.4.0): calendário de fantasia por mundo e
 * eventos datados nele. A tabela `world_calendars` guarda a configuração
 * em JSON; sem linha, o mundo usa o calendário padrão.
 */

export function getCalendar(db: SqliteDatabase, worldId: string): WorldCalendar {
  const row = db.prepare(`SELECT config FROM world_calendars WHERE world_id = ?`).get(worldId) as { config: string } | undefined
  if (!row) return defaultCalendar()
  try {
    return parseCalendarConfig(JSON.parse(row.config) as unknown)
  } catch {
    return defaultCalendar()
  }
}

export function saveCalendar(db: SqliteDatabase, worldId: string, calendar: WorldCalendar): WorldCalendar {
  const world = db.prepare(`SELECT id FROM worlds WHERE id = ?`).get(worldId) as { id: string } | undefined
  if (!world) throw new Error('world-not-found')
  const parsed = parseCalendarConfig(calendar)
  db.prepare(
    `INSERT INTO world_calendars (world_id, config, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(world_id) DO UPDATE SET config = excluded.config, updated_at = excluded.updated_at`,
  ).run(worldId, JSON.stringify(parsed), Date.now())
  return parsed
}

function rowToTimelineEvent(row: Record<string, unknown>): TimelineEvent {
  const numOrNull = (v: unknown) => (v === null || v === undefined ? null : Number(v))
  const strOrNull = (v: unknown) => (v === null || v === undefined || v === '' ? null : String(v))
  // Fim só vale inteiro (os três campos): linha antiga ou save parcial
  // com fim incompleto volta a ser evento pontual, sem quebrar.
  const endDay = numOrNull(row.end_day)
  const endMonth = numOrNull(row.end_month)
  const endYear = numOrNull(row.end_year)
  const hasEnd = endDay !== null && endMonth !== null && endYear !== null
  return {
    id: String(row.id),
    worldId: String(row.world_id),
    title: String(row.title),
    description: String(row.description ?? ''),
    day: Number(row.day),
    month: Number(row.month),
    year: Number(row.year),
    endDay: hasEnd ? endDay : null,
    endMonth: hasEnd ? endMonth : null,
    endYear: hasEnd ? endYear : null,
    color: strOrNull(row.color),
    coverMediaId: strOrNull(row.cover_media_id),
    cardId: row.card_id === null || row.card_id === undefined ? null : String(row.card_id),
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  }
}

function assertFantasyDate(db: SqliteDatabase, worldId: string, date: FantasyDate): void {
  const calendar = getCalendar(db, worldId)
  if (!isValidFantasyDate(calendar, date)) {
    throw new Error('data-invalida: o dia ou o mês não existe no calendário deste mundo')
  }
}

const EVENT_COLOR_RE = /^#[0-9a-fA-F]{6}$/

/**
 * Valida fim/cor/capa do evento (0.6.34) e devolve os valores limpos:
 * fim inteiro e não antes do começo, cor `#rrggbb` ou nenhuma, capa
 * sendo mídia de imagem do próprio mundo.
 */
function cleanEventExtras(
  db: SqliteDatabase,
  worldId: string,
  start: FantasyDate,
  input: {
    endDay?: number | null
    endMonth?: number | null
    endYear?: number | null
    color?: string | null
    coverMediaId?: string | null
  },
): { endDay: number | null; endMonth: number | null; endYear: number | null; color: string | null; coverMediaId: string | null } {
  const hasAnyEnd = input.endDay != null || input.endMonth != null || input.endYear != null
  let end: FantasyDate | null = null
  if (hasAnyEnd) {
    if (input.endDay == null || input.endMonth == null || input.endYear == null) {
      throw new Error('evento-fim-incompleto: o fim do evento precisa de dia, mês e ano')
    }
    end = { day: input.endDay, month: input.endMonth, year: input.endYear }
    assertFantasyDate(db, worldId, end)
    const calendar = getCalendar(db, worldId)
    if (fantasyDayNumber(calendar, end) < fantasyDayNumber(calendar, start)) {
      throw new Error('evento-fim-antes-inicio: o fim do evento não pode ser antes do começo')
    }
  }
  const color = input.color == null || input.color === '' ? null : input.color
  if (color !== null && !EVENT_COLOR_RE.test(color)) {
    throw new Error('evento-cor-invalida: a cor do evento precisa ser um código #rrggbb')
  }
  const coverMediaId = input.coverMediaId == null || input.coverMediaId === '' ? null : input.coverMediaId
  if (coverMediaId !== null) {
    const media = db
      .prepare(`SELECT id FROM media WHERE id = ? AND world_id = ? AND type <> 'document'`)
      .get(coverMediaId, worldId) as { id: string } | undefined
    if (!media) throw new Error('media-not-found')
  }
  return {
    endDay: end?.day ?? null,
    endMonth: end?.month ?? null,
    endYear: end?.year ?? null,
    color: color?.toLowerCase() ?? null,
    coverMediaId,
  }
}

/** Eventos do mundo, em ordem cronológica no calendário de fantasia. */
export function listTimelineEvents(db: SqliteDatabase, worldId: string, opts?: PlayerViewOptions): TimelineEvent[] {
  ensure0634(db)
  const calendar = getCalendar(db, worldId)
  const rows = db.prepare(`SELECT * FROM timeline_events WHERE world_id = ?`).all(worldId) as Record<string, unknown>[]
  let events = rows.map(rowToTimelineEvent)
  if (opts?.playerMode) {
    // Modo jogador (0.6.28): evento ligado a card secreto perde o
    // vínculo (o evento em si continua, sem denunciar o card) e os
    // trechos ||…|| do título/descrição somem.
    const secretIds = secretCardIds(db, worldId)
    events = events.map((e) => ({
      ...e,
      title: stripSecretText(e.title),
      description: stripSecretText(e.description),
      cardId: e.cardId && secretIds.has(e.cardId) ? null : e.cardId,
      // Capa de evento ligado a card secreto também sai: a imagem pode
      // denunciar o segredo mesmo sem o nome do card (0.6.34).
      coverMediaId: e.cardId && secretIds.has(e.cardId) ? null : e.coverMediaId,
    }))
  }
  events.sort((a, b) => fantasyDayNumber(calendar, a) - fantasyDayNumber(calendar, b))
  return events
}

export function getTimelineEvent(db: SqliteDatabase, id: string): TimelineEvent | null {
  ensure0634(db)
  const row = db.prepare(`SELECT * FROM timeline_events WHERE id = ?`).get(id) as Record<string, unknown> | undefined
  return row ? rowToTimelineEvent(row) : null
}

export function createTimelineEvent(db: SqliteDatabase, worldId: string, input: TimelineEventInput): TimelineEvent {
  ensure0634(db)
  const world = db.prepare(`SELECT id FROM worlds WHERE id = ?`).get(worldId) as { id: string } | undefined
  if (!world) throw new Error('world-not-found')
  if (typeof input.title !== 'string' || input.title.trim() === '') {
    throw new Error('evento-sem-titulo: o evento precisa de um título')
  }
  assertFantasyDate(db, worldId, { day: input.day, month: input.month, year: input.year })
  const cardId = input.cardId ?? null
  if (cardId !== null) {
    const card = db.prepare(`SELECT id FROM cards WHERE id = ? AND world_id = ?`).get(cardId, worldId) as { id: string } | undefined
    if (!card) throw new Error('card-not-found')
  }
  const extras = cleanEventExtras(db, worldId, { day: input.day, month: input.month, year: input.year }, input)
  const now = Date.now()
  const event: TimelineEvent = {
    id: newId(),
    worldId,
    title: input.title.trim(),
    description: typeof input.description === 'string' ? input.description : '',
    day: input.day,
    month: input.month,
    year: input.year,
    ...extras,
    cardId,
    createdAt: now,
    updatedAt: now,
  }
  db.prepare(
    `INSERT INTO timeline_events (id, world_id, title, description, day, month, year, end_day, end_month, end_year, color, cover_media_id, card_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(event.id, event.worldId, event.title, event.description, event.day, event.month, event.year, event.endDay, event.endMonth, event.endYear, event.color, event.coverMediaId, event.cardId, event.createdAt, event.updatedAt)
  return event
}

export function updateTimelineEvent(
  db: SqliteDatabase,
  id: string,
  patch: Partial<TimelineEventInput>,
): TimelineEvent {
  const existing = getTimelineEvent(db, id)
  if (!existing) throw new Error('evento-not-found')
  const next: TimelineEvent = {
    ...existing,
    title: patch.title !== undefined ? patch.title.trim() : existing.title,
    description: patch.description !== undefined ? patch.description : existing.description,
    day: patch.day !== undefined ? patch.day : existing.day,
    month: patch.month !== undefined ? patch.month : existing.month,
    year: patch.year !== undefined ? patch.year : existing.year,
    endDay: patch.endDay !== undefined ? patch.endDay : existing.endDay,
    endMonth: patch.endMonth !== undefined ? patch.endMonth : existing.endMonth,
    endYear: patch.endYear !== undefined ? patch.endYear : existing.endYear,
    color: patch.color !== undefined ? patch.color : existing.color,
    coverMediaId: patch.coverMediaId !== undefined ? patch.coverMediaId : existing.coverMediaId,
    cardId: patch.cardId !== undefined ? patch.cardId : existing.cardId,
    updatedAt: Date.now(),
  }
  if (next.title === '') throw new Error('evento-sem-titulo: o evento precisa de um título')
  assertFantasyDate(db, existing.worldId, { day: next.day, month: next.month, year: next.year })
  if (next.cardId !== null) {
    const card = db.prepare(`SELECT id FROM cards WHERE id = ? AND world_id = ?`).get(next.cardId, existing.worldId) as { id: string } | undefined
    if (!card) throw new Error('card-not-found')
  }
  const extras = cleanEventExtras(db, existing.worldId, { day: next.day, month: next.month, year: next.year }, next)
  Object.assign(next, extras)
  db.prepare(
    `UPDATE timeline_events SET title = ?, description = ?, day = ?, month = ?, year = ?, end_day = ?, end_month = ?, end_year = ?, color = ?, cover_media_id = ?, card_id = ?, updated_at = ? WHERE id = ?`,
  ).run(next.title, next.description, next.day, next.month, next.year, next.endDay, next.endMonth, next.endYear, next.color, next.coverMediaId, next.cardId, next.updatedAt, next.id)
  return next
}

export function removeTimelineEvent(db: SqliteDatabase, id: string): void {
  db.prepare(`DELETE FROM timeline_events WHERE id = ?`).run(id)
}
