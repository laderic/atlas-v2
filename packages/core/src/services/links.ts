/**
 * Menções, backlinks e busca — Fase 1.
 *
 * Menção é uma relação de verdade no banco (`card_links`, relation =
 * 'mention'), não só um desenho: quando o conteúdo do card muda, os links
 * são sincronizados DENTRO da mesma transação da escrita — o mesmo padrão
 * do índice de busca (revisão, item 6).
 */
import type Database from 'better-sqlite3'
import { extractTags } from './content'
import { listCards, rowToCard } from './store'
import type { Card } from '../types'

/** Cards que este card menciona. */
export function listMentions(db: Database.Database, cardId: string): Card[] {
  const rows = db
    .prepare(
      `SELECT c.* FROM cards c
       JOIN card_links l ON l.target_card_id = c.id
       WHERE l.source_card_id = ? AND l.relation = 'mention'
       ORDER BY c.title COLLATE NOCASE`,
    )
    .all(cardId) as Record<string, unknown>[]
  return rows.map(rowToCard)
}

/** Cards que mencionam este card (backlinks). */
export function listBacklinks(db: Database.Database, cardId: string): Card[] {
  const rows = db
    .prepare(
      `SELECT c.* FROM cards c
       JOIN card_links l ON l.source_card_id = c.id
       WHERE l.target_card_id = ? AND l.relation = 'mention'
       ORDER BY c.title COLLATE NOCASE`,
    )
    .all(cardId) as Record<string, unknown>[]
  return rows.map(rowToCard)
}

/** Todas as tags usadas num mundo, com contagem, ordenadas por uso. */
export function listWorldTags(db: Database.Database, worldId: string): { tag: string; count: number }[] {
  const counts = new Map<string, number>()
  for (const card of listCards(db, worldId)) {
    for (const tag of extractTags(card.content)) {
      counts.set(tag, (counts.get(tag) ?? 0) + 1)
    }
  }
  return [...counts.entries()]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag))
}

/**
 * Busca FTS5 na interface. A consulta do usuário é higienizada: só ficam
 * letras e números (o tokenizador remove diacríticos), cada termo vira uma
 * busca por prefixo — `MATCH ?` com parâmetro ligado, nunca interpolado.
 */
export function searchCards(db: Database.Database, worldId: string, query: string): Card[] {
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
  return rows.map(rowToCard)
}
