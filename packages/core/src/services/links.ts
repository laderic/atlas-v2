/**
 * Menções, backlinks e busca — Fase 1.
 *
 * Menção é uma relação de verdade no banco (`card_links`, relation =
 * 'mention'), não só um desenho: quando o conteúdo do card muda, os links
 * são sincronizados DENTRO da mesma transação da escrita — o mesmo padrão
 * do índice de busca (revisão, item 6).
 *
 * Modo jogador (0.6.28): com `playerMode`, menções/backlinks escondem
 * cards secretos e trechos secretos, e a busca não encontra segredo —
 * nem pelo título do card secreto, nem por palavra que só existe
 * dentro de um trecho `||…||`.
 */
import type { SqliteDatabase } from '../db/database'
import { ensureTagsTable } from '../db/migrations'
import { asDoc, countCardTags, mergeTagCounts, plainText } from './content'
import { playerCards, secretCardIds, type PlayerViewOptions } from './secrets'
import { listCards, rowToCard } from './store'
import type { Card, CardSummary } from '../types'
import { cardsToSummaries } from './cardSummary'

/** Cards que este card menciona. */
export function listMentions(db: SqliteDatabase, cardId: string, opts?: PlayerViewOptions): CardSummary[] {
  const rows = db
    .prepare(
      `SELECT c.* FROM cards c
       JOIN card_links l ON l.target_card_id = c.id
       WHERE l.source_card_id = ? AND l.relation = 'mention'
       ORDER BY c.title COLLATE NOCASE`,
    )
    .all(cardId) as Record<string, unknown>[]
  const cards = rows.map(rowToCard)
  if (!opts?.playerMode) return cardsToSummaries(cards)
  // Se o próprio card é secreto, no modo jogador ele não existe —
  // nem as menções dele aparecem.
  const worldId = cards[0]?.worldId
  const secretIds = secretCardIds(db, worldId)
  if (secretIds.has(cardId)) return []
  return cardsToSummaries(playerCards(cards, secretIds))
}

/** Cards que mencionam este card (backlinks). */
export function listBacklinks(db: SqliteDatabase, cardId: string, opts?: PlayerViewOptions): CardSummary[] {
  const rows = db
    .prepare(
      `SELECT c.* FROM cards c
       JOIN card_links l ON l.source_card_id = c.id
       WHERE l.target_card_id = ? AND l.relation = 'mention'
       ORDER BY c.title COLLATE NOCASE`,
    )
    .all(cardId) as Record<string, unknown>[]
  const cards = rows.map(rowToCard)
  if (!opts?.playerMode) return cardsToSummaries(cards)
  const secretIds = secretCardIds(db, cards[0]?.worldId)
  if (secretIds.has(cardId)) return []
  return cardsToSummaries(playerCards(cards, secretIds))
}

/**
 * Todas as tags de um mundo, com contagem, ordenadas por uso: as dos
 * cards e as que existem sozinhas na tabela `tags` (criadas pelo
 * "+ Tag", 1.0.7, ou com descrição) — essas entram com 0 até um card
 * usar. No modo jogador só aparecem as tags dos cards públicos: tag
 * sozinha ou só de card secreto não vaza para a tela compartilhada
 * (o mesmo critério da cópia do jogador).
 */
export function listWorldTags(
  db: SqliteDatabase,
  worldId: string,
  opts?: PlayerViewOptions,
): { tag: string; count: number }[] {
  const counts = countCardTags(listCards(db, worldId, undefined, opts))
  if (opts?.playerMode) return counts
  ensureTagsTable(db)
  const rows = db.prepare(`SELECT name FROM tags WHERE world_id = ?`).all(worldId) as { name: string }[]
  return mergeTagCounts(counts, rows.map((r) => r.name))
}

/** Normaliza para comparar com a busca: minúsculas, sem acentos. */
function normalizeForSearch(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
}

/**
 * `true` quando todos os termos da busca aparecem (como prefixo de
 * palavra, igual ao FTS) no texto VISÍVEL do card já limpo de
 * segredos. É a conferência que impede a busca do modo jogador de
 * achar um card por palavra que só existe no trecho secreto: o
 * índice FTS continua completo (o mestre busca nos segredos dele),
 * mas o resultado só entra se casar com o que o jogador pode ver.
 */
function matchesVisibleText(card: Card, tokens: string[]): boolean {
  const visible = normalizeForSearch(
    `${card.title} ${(card.aliases ?? []).join(' ')} ${plainText(asDoc(card.content))} ${JSON.stringify(card.properties)}`,
  )
  const words = visible.match(/[\p{L}\p{N}]+/gu) ?? []
  return tokens.every((token) => {
    const wanted = normalizeForSearch(token)
    return words.some((w) => w.startsWith(wanted))
  })
}

/**
 * Busca FTS5 na interface. A consulta do usuário é higienizada: só ficam
 * letras e números (o tokenizador remove diacríticos), cada termo vira uma
 * busca por prefixo — `MATCH ?` com parâmetro ligado, nunca interpolado.
 */
export function searchCards(
  db: SqliteDatabase,
  worldId: string,
  query: string,
  opts?: PlayerViewOptions,
): CardSummary[] {
  const tokens = [...new Set(query.match(/[\p{L}\p{N}]+/gu) ?? [])].slice(0, 8)
  if (tokens.length === 0) return []
  const match = tokens.map((t) => `"${t.replace(/"/g, '""')}"*`).join(' ')
  const rows = db
    .prepare(
      `SELECT c.* FROM search_index s
       JOIN cards c ON c.id = s.entity_id
       WHERE s.entity_type = 'card' AND s.world_id = ? AND search_index MATCH ?
       ORDER BY bm25(search_index)`,
    )
    .all(worldId, match) as Record<string, unknown>[]
  const cards = rows.map(rowToCard)
  if (!opts?.playerMode) return cardsToSummaries(cards)
  return cardsToSummaries(
    playerCards(cards, secretCardIds(db, worldId)).filter((card) => matchesVisibleText(card, tokens)),
  )
}
