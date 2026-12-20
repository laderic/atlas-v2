import type { SqliteDatabase } from '../db/database'
import type { Card, CardContent, CardVersion } from '../types'
import { parseJson, toJson } from '../parseJson'
import { docText } from './content'
import { countWords } from './calendar'
import { newId } from './store'
import type { PlayerViewOptions } from './secrets'

/**
 * Histórico de versões dos cards (0.6.1): igual às revisões de
 * capítulos, mas guardando a versão ANTERIOR a cada edição — título,
 * texto, propriedades e tipo. O `updateCard` guarda o estado anterior
 * antes de aplicar a edição; a lista de versões fica no editor do card,
 * com data, ver, restaurar e apagar.
 *
 * Regra da versão (para o autosave não criar uma versão por tecla): ao
 * editar um card, guarda o estado anterior quando ele é diferente do da
 * última versão — e, se a última versão é recente (menos de 10 minutos),
 * só guarda quando a mudança é relevante: 20 palavras ou mais de
 * diferença no texto, ou qualquer mudança nas propriedades ou no título.
 * Sem versão anterior, a primeira edição já cria uma.
 */

/** Quantas versões guardar por card (as mais antigas são apagadas). */
export const CARD_VERSION_KEEP = 5
/** Tempo mínimo entre versões automáticas (10 minutos). */
export const CARD_VERSION_MIN_INTERVAL_MS = 10 * 60 * 1000
/** Diferença mínima de palavras para a mudança no texto contar como relevante. */
export const CARD_VERSION_WORD_DIFF = 20

export type CardSnapshot = Pick<CardVersion, 'title' | 'content' | 'properties' | 'typeId'>

/** O snapshot (título, texto, propriedades, tipo) de um card. */
export function snapshotOf(card: Card): CardSnapshot {
  return { title: card.title, content: card.content, properties: card.properties, typeId: card.typeId }
}

function rowToVersion(row: Record<string, unknown>): CardVersion {
  return {
    id: String(row.id),
    cardId: String(row.card_id),
    title: String(row.title ?? ''),
    content: parseJson<CardContent>(String(row.content ?? '{}'), {}),
    properties: parseJson<Record<string, unknown>>(String(row.properties ?? '{}'), {}),
    typeId: row.type_id === null || row.type_id === undefined ? null : String(row.type_id),
    createdAt: Number(row.created_at),
  }
}

/** Compara dois snapshots (título, texto, propriedades, tipo). */
export function snapshotsEqual(a: CardSnapshot, b: CardSnapshot): boolean {
  return a.title === b.title && JSON.stringify(a.content) === JSON.stringify(b.content) && JSON.stringify(a.properties) === JSON.stringify(b.properties) && a.typeId === b.typeId
}

/** Última versão de um card (a mais recente). O `rowid DESC` desempatas versões criadas no mesmo milissegundo (a restauração cria duas seguidas) — aqui o rowid só ordena linhas vivas, nunca identifica nada. */
export function latestCardVersion(db: SqliteDatabase, cardId: string): CardVersion | null {
  const row = db.prepare(`SELECT * FROM card_versions WHERE card_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1`).get(cardId) as Record<string, unknown> | undefined
  return row ? rowToVersion(row) : null
}

/**
 * Guarda uma versão nova com o snapshot dado, sem perguntar se a mudança
 * é relevante — usado pela restauração, que nunca pode perder o estado
 * atual. Apaga as mais antigas além das 5.
 */
export function createCardVersion(db: SqliteDatabase, cardId: string, snapshot: CardSnapshot, now = Date.now()): CardVersion {
  const version: CardVersion = { id: newId(), cardId, ...snapshot, createdAt: now }
  db.prepare(`INSERT INTO card_versions (id, card_id, title, content, properties, type_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`).run(
    version.id, version.cardId, version.title, toJson(version.content), toJson(version.properties), version.typeId, version.createdAt,
  )
  // Guarda no máximo CARD_VERSION_KEEP por card — apaga as mais antigas.
  const extra = db.prepare(`SELECT id FROM card_versions WHERE card_id = ? ORDER BY created_at DESC, rowid DESC LIMIT -1 OFFSET ?`).all(cardId, CARD_VERSION_KEEP) as { id: string }[]
  for (const row of extra) {
    db.prepare(`DELETE FROM card_versions WHERE id = ?`).run(row.id)
  }
  return version
}

/**
 * Decide se guardar o estado anterior merece uma versão nova — e, se sim,
 * guarda. Chamado dentro de `updateCard`, com o estado ANTES da edição.
 */
export function maybeCreateCardVersion(db: SqliteDatabase, cardId: string, previous: CardSnapshot, now = Date.now()): CardVersion | null {
  const latest = latestCardVersion(db, cardId)
  if (latest && snapshotsEqual(latest, previous)) return null
  if (latest) {
    const wordDiff = Math.abs(countWords(docText(previous.content)) - countWords(docText(latest.content)))
    const propertiesChanged = JSON.stringify(previous.properties) !== JSON.stringify(latest.properties)
    const titleChanged = previous.title !== latest.title
    const typeChanged = previous.typeId !== latest.typeId
    const young = now - latest.createdAt < CARD_VERSION_MIN_INTERVAL_MS
    if (wordDiff < CARD_VERSION_WORD_DIFF && !propertiesChanged && !titleChanged && !typeChanged && young) return null
  }
  return createCardVersion(db, cardId, previous, now)
}

/** Versões de um card, da mais recente para a mais antiga. */
export function listCardVersions(db: SqliteDatabase, cardId: string, opts?: PlayerViewOptions): CardVersion[] {
  // Histórico é texto antigo: no modo jogador não aparece (pode
  // conter o que hoje é segredo, inclusive título antigo).
  if (opts?.playerMode) return []
  const rows = db.prepare(`SELECT * FROM card_versions WHERE card_id = ? ORDER BY created_at DESC, rowid DESC`).all(cardId) as Record<string, unknown>[]
  return rows.map(rowToVersion)
}

export function getCardVersion(db: SqliteDatabase, id: string): CardVersion | null {
  const row = db.prepare(`SELECT * FROM card_versions WHERE id = ?`).get(id) as Record<string, unknown> | undefined
  return row ? rowToVersion(row) : null
}

/** Apaga UMA versão: o card não muda, só o snapshot some. */
export function removeCardVersion(db: SqliteDatabase, id: string): void {
  const existing = getCardVersion(db, id)
  if (!existing) throw new Error('versao-not-found')
  db.prepare(`DELETE FROM card_versions WHERE id = ?`).run(id)
}
