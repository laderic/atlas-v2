import type { SqliteDatabase } from '../db/database'
import type { FantasyDate, TimelineEvent, TimelineEventInput, WorldCalendar } from '../types'
import { defaultCalendar, fantasyDayNumber, isValidFantasyDate, parseCalendarConfig } from './calendar'
import { newId } from './store'
import { secretCardIds, stripSecretText, type PlayerViewOptions } from './secrets'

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
  return {
    id: String(row.id),
    worldId: String(row.world_id),
    title: String(row.title),
    description: String(row.description ?? ''),
    day: Number(row.day),
    month: Number(row.month),
    year: Number(row.year),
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

/** Eventos do mundo, em ordem cronológica no calendário de fantasia. */
export function listTimelineEvents(db: SqliteDatabase, worldId: string, opts?: PlayerViewOptions): TimelineEvent[] {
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
    }))
  }
  events.sort((a, b) => fantasyDayNumber(calendar, a) - fantasyDayNumber(calendar, b))
  return events
}

export function getTimelineEvent(db: SqliteDatabase, id: string): TimelineEvent | null {
  const row = db.prepare(`SELECT * FROM timeline_events WHERE id = ?`).get(id) as Record<string, unknown> | undefined
  return row ? rowToTimelineEvent(row) : null
}

export function createTimelineEvent(db: SqliteDatabase, worldId: string, input: TimelineEventInput): TimelineEvent {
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
  const now = Date.now()
  const event: TimelineEvent = {
    id: newId(),
    worldId,
    title: input.title.trim(),
    description: typeof input.description === 'string' ? input.description : '',
    day: input.day,
    month: input.month,
    year: input.year,
    cardId,
    createdAt: now,
    updatedAt: now,
  }
  db.prepare(
    `INSERT INTO timeline_events (id, world_id, title, description, day, month, year, card_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(event.id, event.worldId, event.title, event.description, event.day, event.month, event.year, event.cardId, event.createdAt, event.updatedAt)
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
    cardId: patch.cardId !== undefined ? patch.cardId : existing.cardId,
    updatedAt: Date.now(),
  }
  if (next.title === '') throw new Error('evento-sem-titulo: o evento precisa de um título')
  assertFantasyDate(db, existing.worldId, { day: next.day, month: next.month, year: next.year })
  if (next.cardId !== null) {
    const card = db.prepare(`SELECT id FROM cards WHERE id = ? AND world_id = ?`).get(next.cardId, existing.worldId) as { id: string } | undefined
    if (!card) throw new Error('card-not-found')
  }
  db.prepare(
    `UPDATE timeline_events SET title = ?, description = ?, day = ?, month = ?, year = ?, card_id = ?, updated_at = ? WHERE id = ?`,
  ).run(next.title, next.description, next.day, next.month, next.year, next.cardId, next.updatedAt, next.id)
  return next
}

export function removeTimelineEvent(db: SqliteDatabase, id: string): void {
  db.prepare(`DELETE FROM timeline_events WHERE id = ?`).run(id)
}
