/**
 * Língua inventada (0.6.39) — a ferramenta de idioma do mundo, ligada
 * ao card de tipo Idioma que já existe:
 *
 * - **Dicionário**: palavra na língua, significado, pronúncia e classe
 *   (substantivo, verbo…), guardado por card de Idioma.
 * - **Alfabeto próprio**: símbolo por letra — digitado (runa, sinal) ou
 *   imagem da biblioteca do mundo.
 * - **Tradutor simples**: frase a frase pelo dicionário, nos dois
 *   sentidos; palavra sem tradução fica marcada, nunca inventada.
 * - **Gerador de nomes**: monta nomes com as sílabas das palavras do
 *   dicionário (os sons da língua), sem IA.
 *
 * Modo jogador: dicionário/alfabeto de card de Idioma secreto não sai
 * daqui — a língua secreta continua secreta.
 */
import type { SqliteDatabase } from '../db/database'
import type { LanguageLetter, LanguageWord } from '../types'
import { secretCardIds, stripSecretText, type PlayerViewOptions } from './secrets'
import { newId } from './store'

function now(): number {
  return Date.now()
}

function tableExists(db: SqliteDatabase, name: string): boolean {
  return (
    (db.prepare(`SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = ?`).get(name) as { n: number }).n > 0
  )
}

function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()
}

/* ---------------- dicionário ---------------- */

export function rowToLanguageWord(row: Record<string, unknown>): LanguageWord {
  return {
    id: String(row.id),
    worldId: String(row.world_id),
    cardId: (row.card_id as string | null) ?? null,
    word: String(row.word),
    meaning: String(row.meaning ?? ''),
    pronunciation: String(row.pronunciation ?? ''),
    wordClass: String(row.word_class ?? ''),
    symbolMediaId: (row.symbol_media_id as string | null) ?? null,
  }
}

export function listLanguageWords(
  db: SqliteDatabase,
  worldId: string,
  cardId?: string | null,
  opts?: PlayerViewOptions,
): LanguageWord[] {
  if (!tableExists(db, 'language_words')) return []
  const rows = (
    cardId
      ? db.prepare(`SELECT * FROM language_words WHERE world_id = ? AND card_id = ? ORDER BY word COLLATE NOCASE`).all(worldId, cardId)
      : db.prepare(`SELECT * FROM language_words WHERE world_id = ? ORDER BY word COLLATE NOCASE`).all(worldId)
  ) as Record<string, unknown>[]
  const words = rows.map(rowToLanguageWord)
  if (!opts?.playerMode) return words
  const secretIds = secretCardIds(db, worldId)
  return words
    .filter((w) => !w.cardId || !secretIds.has(w.cardId))
    .map((w) => ({
      ...w,
      word: stripSecretText(w.word),
      meaning: stripSecretText(w.meaning),
      pronunciation: stripSecretText(w.pronunciation),
    }))
}

export function createLanguageWord(
  db: SqliteDatabase,
  input: { worldId: string; cardId?: string | null; word: string; meaning?: string; pronunciation?: string; wordClass?: string; symbolMediaId?: string | null },
): LanguageWord {
  const word = input.word.trim()
  if (!word) throw new Error('palavra-vazia: a palavra da língua não pode ficar vazia')
  const entry: LanguageWord = {
    id: newId(),
    worldId: input.worldId,
    cardId: input.cardId ?? null,
    word,
    meaning: (input.meaning ?? '').trim(),
    pronunciation: (input.pronunciation ?? '').trim(),
    wordClass: (input.wordClass ?? '').trim(),
    symbolMediaId: input.symbolMediaId ?? null,
  }
  db.prepare(
    `INSERT INTO language_words (id, world_id, card_id, word, meaning, pronunciation, word_class, symbol_media_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(entry.id, entry.worldId, entry.cardId, entry.word, entry.meaning, entry.pronunciation, entry.wordClass, entry.symbolMediaId, now(), now())
  return entry
}

export function updateLanguageWord(
  db: SqliteDatabase,
  id: string,
  patch: Partial<Pick<LanguageWord, 'word' | 'meaning' | 'pronunciation' | 'wordClass' | 'symbolMediaId'>>,
): LanguageWord {
  const row = db.prepare(`SELECT * FROM language_words WHERE id = ?`).get(id) as Record<string, unknown> | undefined
  if (!row) throw new Error('palavra-not-found')
  const updated = { ...rowToLanguageWord(row), ...patch }
  if (!updated.word.trim()) throw new Error('palavra-vazia: a palavra da língua não pode ficar vazia')
  db.prepare(
    `UPDATE language_words SET word = ?, meaning = ?, pronunciation = ?, word_class = ?, symbol_media_id = ?, updated_at = ? WHERE id = ?`,
  ).run(updated.word.trim(), updated.meaning, updated.pronunciation, updated.wordClass, updated.symbolMediaId, now(), id)
  return { ...updated, word: updated.word.trim() }
}

export function removeLanguageWord(db: SqliteDatabase, id: string): void {
  db.prepare(`DELETE FROM language_words WHERE id = ?`).run(id)
}

/* ---------------- alfabeto ---------------- */

export function rowToLanguageLetter(row: Record<string, unknown>): LanguageLetter {
  return {
    id: String(row.id),
    worldId: String(row.world_id),
    cardId: (row.card_id as string | null) ?? null,
    letter: String(row.letter),
    symbol: String(row.symbol ?? ''),
    mediaId: (row.media_id as string | null) ?? null,
  }
}

export function listLanguageLetters(
  db: SqliteDatabase,
  worldId: string,
  cardId?: string | null,
  opts?: PlayerViewOptions,
): LanguageLetter[] {
  if (!tableExists(db, 'language_letters')) return []
  const rows = (
    cardId
      ? db.prepare(`SELECT * FROM language_letters WHERE world_id = ? AND card_id = ? ORDER BY letter COLLATE NOCASE`).all(worldId, cardId)
      : db.prepare(`SELECT * FROM language_letters WHERE world_id = ? ORDER BY letter COLLATE NOCASE`).all(worldId)
  ) as Record<string, unknown>[]
  const letters = rows.map(rowToLanguageLetter)
  if (!opts?.playerMode) return letters
  const secretIds = secretCardIds(db, worldId)
  return letters.filter((l) => !l.cardId || !secretIds.has(l.cardId))
}

/** Guarda o símbolo de uma letra (cria ou troca o que já tinha). */
export function setLanguageLetter(
  db: SqliteDatabase,
  input: { worldId: string; cardId?: string | null; letter: string; symbol?: string; mediaId?: string | null },
): LanguageLetter {
  const letter = input.letter.trim()
  if (!letter) throw new Error('letra-vazia')
  const existing = db
    .prepare(
      `SELECT * FROM language_letters WHERE world_id = ? AND IFNULL(card_id, '') = IFNULL(?, '') AND letter = ? COLLATE NOCASE`,
    )
    .get(input.worldId, input.cardId ?? null, letter) as Record<string, unknown> | undefined
  if (existing) {
    db.prepare(`UPDATE language_letters SET symbol = ?, media_id = ?, updated_at = ? WHERE id = ?`).run(
      input.symbol ?? '',
      input.mediaId ?? null,
      now(),
      String(existing.id),
    )
    return { ...rowToLanguageLetter(existing), symbol: input.symbol ?? '', mediaId: input.mediaId ?? null }
  }
  const entry: LanguageLetter = {
    id: newId(),
    worldId: input.worldId,
    cardId: input.cardId ?? null,
    letter,
    symbol: input.symbol ?? '',
    mediaId: input.mediaId ?? null,
  }
  db.prepare(
    `INSERT INTO language_letters (id, world_id, card_id, letter, symbol, media_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(entry.id, entry.worldId, entry.cardId, entry.letter, entry.symbol, entry.mediaId, now(), now())
  return entry
}

export function removeLanguageLetter(db: SqliteDatabase, id: string): void {
  db.prepare(`DELETE FROM language_letters WHERE id = ?`).run(id)
}

export { generateLanguageNames, syllablesOf, translatePhrase, type TranslationToken } from './languageTools'
