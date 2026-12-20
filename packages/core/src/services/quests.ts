import type { SqliteDatabase } from '../db/database'
import type { Quest, QuestStatus, Session } from '../types'
import type { Locale } from '../locales'
import { translate } from '../locales'
import { newId } from './store'
import { secretCardIds, stripSecretText, type PlayerViewOptions } from './secrets'

/**
 * Quests e sessões de campanha (Fase 3, 0.4.0) — tudo por mundo.
 * Quest: título, descrição e status (ativa / concluída / falhada), com
 * cards ligados (tabela `quest_cards`). Sessão: título, data real, notas
 * e quest ligada (opcional).
 */

export const QUEST_STATUSES: readonly QuestStatus[] = ['ativa', 'concluida', 'falhada']

export function isValidQuestStatus(status: string): status is QuestStatus {
  return (QUEST_STATUSES as readonly string[]).includes(status)
}

export function questStatusLabel(status: QuestStatus, locale: Locale = 'pt-BR'): string {
  if (status === 'concluida') return translate(locale, 'quests.status.completed')
  if (status === 'falhada') return translate(locale, 'quests.status.failed')
  return translate(locale, 'quests.status.active')
}

function rowToQuest(row: Record<string, unknown>): Quest {
  const status = typeof row.status === 'string' && isValidQuestStatus(row.status) ? row.status : 'ativa'
  return {
    id: String(row.id),
    worldId: String(row.world_id),
    title: String(row.title),
    description: String(row.description ?? ''),
    status,
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  }
}

function assertWorld(db: SqliteDatabase, worldId: string): void {
  const world = db.prepare(`SELECT id FROM worlds WHERE id = ?`).get(worldId) as { id: string } | undefined
  if (!world) throw new Error('world-not-found')
}

function assertCardInWorld(db: SqliteDatabase, worldId: string, cardId: string): void {
  const card = db.prepare(`SELECT id FROM cards WHERE id = ? AND world_id = ?`).get(cardId, worldId) as { id: string } | undefined
  if (!card) throw new Error('card-not-found')
}

/* ---------------- quests ---------------- */

export function listQuests(db: SqliteDatabase, worldId: string, opts?: PlayerViewOptions): Quest[] {
  const rows = db.prepare(`SELECT * FROM quests WHERE world_id = ? ORDER BY created_at`).all(worldId) as Record<string, unknown>[]
  const quests = rows.map(rowToQuest)
  if (!opts?.playerMode) return quests
  return quests.map((q) => ({ ...q, title: stripSecretText(q.title), description: stripSecretText(q.description) }))
}

export function getQuest(db: SqliteDatabase, id: string): Quest | null {
  const row = db.prepare(`SELECT * FROM quests WHERE id = ?`).get(id) as Record<string, unknown> | undefined
  return row ? rowToQuest(row) : null
}

export function createQuest(db: SqliteDatabase, worldId: string, input: { title: string; description?: string }): Quest {
  assertWorld(db, worldId)
  if (typeof input.title !== 'string' || input.title.trim() === '') {
    throw new Error('quest-sem-titulo: a quest precisa de um título')
  }
  const now = Date.now()
  const quest: Quest = {
    id: newId(),
    worldId,
    title: input.title.trim(),
    description: typeof input.description === 'string' ? input.description : '',
    status: 'ativa',
    createdAt: now,
    updatedAt: now,
  }
  db.prepare(
    `INSERT INTO quests (id, world_id, title, description, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(quest.id, quest.worldId, quest.title, quest.description, quest.status, quest.createdAt, quest.updatedAt)
  return quest
}

export function updateQuest(
  db: SqliteDatabase,
  id: string,
  patch: Partial<{ title: string; description: string; status: QuestStatus }>,
): Quest {
  const existing = getQuest(db, id)
  if (!existing) throw new Error('quest-not-found')
  const next: Quest = {
    ...existing,
    title: patch.title !== undefined ? patch.title.trim() : existing.title,
    description: patch.description !== undefined ? patch.description : existing.description,
    status: patch.status !== undefined ? patch.status : existing.status,
    updatedAt: Date.now(),
  }
  if (next.title === '') throw new Error('quest-sem-titulo: a quest precisa de um título')
  if (!isValidQuestStatus(next.status)) throw new Error('quest-status-invalido')
  db.prepare(`UPDATE quests SET title = ?, description = ?, status = ?, updated_at = ? WHERE id = ?`).run(
    next.title, next.description, next.status, next.updatedAt, next.id,
  )
  return next
}

export function setQuestStatus(db: SqliteDatabase, id: string, status: QuestStatus): Quest {
  return updateQuest(db, id, { status })
}

export function removeQuest(db: SqliteDatabase, id: string): void {
  db.prepare(`DELETE FROM quests WHERE id = ?`).run(id)
}

/** Cards ligados a uma quest (ids, na ordem em que foram ligados). */
export function listQuestCards(db: SqliteDatabase, questId: string, opts?: PlayerViewOptions): string[] {
  const rows = db.prepare(`SELECT card_id FROM quest_cards WHERE quest_id = ? ORDER BY rowid`).all(questId) as { card_id: string }[]
  const ids = rows.map((r) => String(r.card_id))
  if (!opts?.playerMode) return ids
  const secretIds = secretCardIds(db)
  return ids.filter((id) => !secretIds.has(id))
}

export function addQuestCard(db: SqliteDatabase, questId: string, cardId: string): void {
  const quest = getQuest(db, questId)
  if (!quest) throw new Error('quest-not-found')
  assertCardInWorld(db, quest.worldId, cardId)
  db.prepare(`INSERT OR IGNORE INTO quest_cards (quest_id, card_id) VALUES (?, ?)`).run(questId, cardId)
}

export function removeQuestCard(db: SqliteDatabase, questId: string, cardId: string): void {
  db.prepare(`DELETE FROM quest_cards WHERE quest_id = ? AND card_id = ?`).run(questId, cardId)
}

/* ---------------- sessões ---------------- */

function rowToSession(row: Record<string, unknown>): Session {
  return {
    id: String(row.id),
    worldId: String(row.world_id),
    title: String(row.title),
    date: Number(row.date),
    notes: String(row.notes ?? ''),
    questId: row.quest_id === null || row.quest_id === undefined ? null : String(row.quest_id),
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  }
}

/** Sessões do mundo, da mais recente para a mais antiga (data real). */
export function listSessions(db: SqliteDatabase, worldId: string, opts?: PlayerViewOptions): Session[] {
  const rows = db.prepare(`SELECT * FROM sessions WHERE world_id = ? ORDER BY date DESC, created_at DESC`).all(worldId) as Record<string, unknown>[]
  const sessions = rows.map(rowToSession)
  if (!opts?.playerMode) return sessions
  return sessions.map((s) => ({ ...s, title: stripSecretText(s.title), notes: stripSecretText(s.notes) }))
}

export function getSession(db: SqliteDatabase, id: string): Session | null {
  const row = db.prepare(`SELECT * FROM sessions WHERE id = ?`).get(id) as Record<string, unknown> | undefined
  return row ? rowToSession(row) : null
}

export function createSession(
  db: SqliteDatabase,
  worldId: string,
  input: { title: string; date: number; notes?: string; questId?: string | null },
): Session {
  assertWorld(db, worldId)
  if (typeof input.title !== 'string' || input.title.trim() === '') {
    throw new Error('sessao-sem-titulo: a sessão precisa de um título')
  }
  if (typeof input.date !== 'number' || !Number.isFinite(input.date) || input.date <= 0) {
    throw new Error('sessao-data-invalida: a data da sessão tem que ser uma data real')
  }
  const questId = input.questId ?? null
  if (questId !== null) {
    const quest = db.prepare(`SELECT id FROM quests WHERE id = ? AND world_id = ?`).get(questId, worldId) as { id: string } | undefined
    if (!quest) throw new Error('quest-not-found')
  }
  const now = Date.now()
  const session: Session = {
    id: newId(),
    worldId,
    title: input.title.trim(),
    date: input.date,
    notes: typeof input.notes === 'string' ? input.notes : '',
    questId,
    createdAt: now,
    updatedAt: now,
  }
  db.prepare(
    `INSERT INTO sessions (id, world_id, title, date, notes, quest_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(session.id, session.worldId, session.title, session.date, session.notes, session.questId, session.createdAt, session.updatedAt)
  return session
}

export function updateSession(
  db: SqliteDatabase,
  id: string,
  patch: Partial<{ title: string; date: number; notes: string; questId: string | null }>,
): Session {
  const existing = getSession(db, id)
  if (!existing) throw new Error('sessao-not-found')
  const next: Session = {
    ...existing,
    title: patch.title !== undefined ? patch.title.trim() : existing.title,
    date: patch.date !== undefined ? patch.date : existing.date,
    notes: patch.notes !== undefined ? patch.notes : existing.notes,
    questId: patch.questId !== undefined ? patch.questId : existing.questId,
    updatedAt: Date.now(),
  }
  if (next.title === '') throw new Error('sessao-sem-titulo: a sessão precisa de um título')
  if (typeof next.date !== 'number' || !Number.isFinite(next.date) || next.date <= 0) {
    throw new Error('sessao-data-invalida: a data da sessão tem que ser uma data real')
  }
  if (next.questId !== null) {
    const quest = db.prepare(`SELECT id FROM quests WHERE id = ? AND world_id = ?`).get(next.questId, existing.worldId) as { id: string } | undefined
    if (!quest) throw new Error('quest-not-found')
  }
  db.prepare(`UPDATE sessions SET title = ?, date = ?, notes = ?, quest_id = ?, updated_at = ? WHERE id = ?`).run(
    next.title, next.date, next.notes, next.questId, next.updatedAt, next.id,
  )
  return next
}

export function removeSession(db: SqliteDatabase, id: string): void {
  db.prepare(`DELETE FROM sessions WHERE id = ?`).run(id)
}
