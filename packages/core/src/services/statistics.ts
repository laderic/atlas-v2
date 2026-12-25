/**
 * Estatísticas do mundo (0.6.38) — o retrato do que a pessoa já fez:
 * totais (cards, palavras, mapas, pins, quadros, eventos, documentos,
 * imagens, tags, ligações, fichas, livros, quests, tabelas, dados),
 * cards por tipo, destaques (mais ligado, mais mencionado, personagem
 * mais velho, evento mais antigo/recente, quanto tempo de história a
 * linha do tempo cobre) e atividade recente (criados/editados).
 *
 * Nada de tabela nova: tudo é lido do banco que já existe, reusando as
 * leituras de cada área. Modo jogador (0.6.28): filtrado na origem,
 * como o resto — as leituras recebem `opts` e o card secreto fica fora
 * de toda contagem e de todo destaque; nem o total denuncia quantos
 * segredos existem. Atividade usa só o que o banco prova
 * (`created_at`/`updated_at` dos cards) — sem histórico inventado.
 */
import type { SqliteDatabase } from '../db/database'
import type { FantasyDate, StatisticsCardHighlight, WorldStatistics } from '../types'
import { listBirthdays } from './birthdays'
import { listBoards } from './boards'
import { listBooks, listChapters } from './books'
import { countWords, daysPerYear, fantasyDayNumber, isValidFantasyDate } from './calendar'
import { listCharacterSheets } from './characterSheets'
import { docText } from './content'
import { listDocuments } from './documents'
import { buildWorldGraph } from './graph'
import { listWorldTags } from './links'
import { listMaps } from './maps'
import { listWorldMedia } from './mediaLibrary'
import { listQuests, listSessions } from './quests'
import { listRollTables } from './rollTables'
import { type PlayerViewOptions } from './secrets'
import { getWorld, listCards, listCardTypes } from './store'
import { getCalendar, listTimelineEvents } from './timeline'

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * Palavras de um texto do mundo. A marcação `||…||` não é palavra: no
 * modo do mestre o trecho secreto conta (foi escrito por ele); no modo
 * jogador o texto já chega limpo da leitura, então nada vaza.
 */
function wordsIn(text: string): number {
  return countWords(text.replace(/\|\|/g, ' '))
}

function tableExists(db: SqliteDatabase, name: string): boolean {
  return (
    (db.prepare(`SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = ?`).get(name) as { n: number }).n > 0
  )
}

function countRows(db: SqliteDatabase, sql: string, ...params: unknown[]): number {
  return (db.prepare(sql).get(...params) as { n: number }).n
}

/** Chave 'AAAA-MM' do mês local de um instante (atividade por mês). */
function monthKey(ms: number): string {
  const d = new Date(ms)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export function getWorldStatistics(
  db: SqliteDatabase,
  worldId: string,
  opts?: PlayerViewOptions,
  nowMs: number = Date.now(),
): WorldStatistics {
  const world = getWorld(db, worldId)
  if (!world) throw new Error('world-not-found')
  const player = opts?.playerMode === true

  const cards = listCards(db, worldId, undefined, opts)
  const cardIds = new Set(cards.map((c) => c.id))
  const types = listCardTypes(db, worldId)
  const typeById = new Map(types.map((t) => [t.id, t]))

  // Palavras por card (uma passada só: total, por tipo e mais longo).
  const wordsByCard = new Map<string, number>()
  let wordsCards = 0
  for (const card of cards) {
    const words = wordsIn(docText(card.content))
    wordsByCard.set(card.id, words)
    wordsCards += words
  }

  const byTypeMap = new Map<string | null, WorldStatistics['byType'][number]>()
  for (const card of cards) {
    const type = card.typeId ? typeById.get(card.typeId) : undefined
    const key = type ? type.id : null
    let entry = byTypeMap.get(key)
    if (!entry) {
      entry = {
        typeId: key,
        name: type?.name ?? '',
        color: type?.color ?? null,
        icon: type?.icon ?? null,
        count: 0,
        words: 0,
      }
      byTypeMap.set(key, entry)
    }
    entry.count += 1
    entry.words += wordsByCard.get(card.id) ?? 0
  }
  const byType = [...byTypeMap.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))

  // Ligações reais (grafo) e menções no texto.
  const graph = buildWorldGraph(db, worldId, opts)
  const mentionRows = db
    .prepare(
      `SELECT l.source_card_id AS source, l.target_card_id AS target
       FROM card_links l
       JOIN cards s ON s.id = l.source_card_id
       JOIN cards t ON t.id = l.target_card_id
       WHERE l.relation = 'mention' AND s.world_id = ? AND t.world_id = ?`,
    )
    .all(worldId, worldId) as { source: string; target: string }[]
  const mentionsByTarget = new Map<string, number>()
  let mentions = 0
  for (const row of mentionRows) {
    if (!cardIds.has(String(row.source)) || !cardIds.has(String(row.target))) continue
    mentions += 1
    mentionsByTarget.set(String(row.target), (mentionsByTarget.get(String(row.target)) ?? 0) + 1)
  }

  const highlight = (
    pick: (card: (typeof cards)[number]) => number,
  ): StatisticsCardHighlight | null => {
    let best: StatisticsCardHighlight | null = null
    for (const card of cards) {
      const value = pick(card)
      if (value <= 0) continue
      if (!best || value > best.value) {
        best = { cardId: card.id, title: card.title, typeId: card.typeId, coverMediaId: card.coverMediaId, value }
      }
    }
    return best
  }
  const degreeById = new Map(graph.nodes.map((n) => [n.id, n.degree]))

  // Livros e capítulos (palavras da escrita).
  const books = listBooks(db, worldId, opts)
  let chapters = 0
  let wordsChapters = 0
  for (const book of books) {
    for (const chapter of listChapters(db, book.id, opts)) {
      chapters += 1
      wordsChapters += wordsIn(chapter.content)
    }
  }

  // Mapas e pins (pin de card secreto fora no modo jogador).
  const maps = listMaps(db, worldId, opts)
  let pins = 0
  if (tableExists(db, 'map_pins')) {
    const pinRows = db
      .prepare(
        `SELECT p.card_id AS cardId FROM map_pins p JOIN maps m ON m.id = p.map_id WHERE m.world_id = ?`,
      )
      .all(worldId) as { cardId: string }[]
    pins = pinRows.filter((r) => cardIds.has(String(r.cardId))).length
  }

  const media = listWorldMedia(db, worldId, opts)
  const tags = listWorldTags(db, worldId, opts)
  const events = listTimelineEvents(db, worldId, opts)
  const birthdays = listBirthdays(db, worldId, opts)
  const calendar = getCalendar(db, worldId)
  const currentDate =
    calendar.currentDate && isValidFantasyDate(calendar, calendar.currentDate) ? calendar.currentDate : null

  // Evento mais antigo / mais recente e quanto tempo a história cobre.
  const eventDay = (e: (typeof events)[number]) => fantasyDayNumber(calendar, { day: e.day, month: e.month, year: e.year })
  const sortedEvents = [...events].sort((a, b) => eventDay(a) - eventDay(b))
  const toEventHighlight = (e: (typeof events)[number] | undefined) =>
    e
      ? {
          eventId: e.id,
          title: e.title,
          date: { day: e.day, month: e.month, year: e.year } as FantasyDate,
          cardId: e.cardId,
        }
      : null
  const oldestEvent = toEventHighlight(sortedEvents[0])
  const newestEvent = toEventHighlight(sortedEvents[sortedEvents.length - 1])
  const historySpanYears =
    oldestEvent && newestEvent ? newestEvent.date.year - oldestEvent.date.year : null

  // Personagem mais velho: nascimento com ano conhecido, o mais antigo.
  let oldestCharacter: WorldStatistics['highlights']['oldestCharacter'] = null
  for (const b of birthdays) {
    if (b.year === null) continue
    const birth: FantasyDate = { day: b.day, month: b.month, year: b.year }
    if (!oldestCharacter || fantasyDayNumber(calendar, birth) < fantasyDayNumber(calendar, oldestCharacter.birth)) {
      let ageYears: number | null = null
      if (currentDate) {
        const days = fantasyDayNumber(calendar, currentDate) - fantasyDayNumber(calendar, birth)
        ageYears = days >= 0 ? Math.floor(days / daysPerYear(calendar)) : null
      }
      oldestCharacter = { cardId: b.cardId, title: b.title, birth, ageYears }
    }
  }

  // Atividade: o que created_at/updated_at provam, nada além.
  const activityIn = (fromMs: number) => {
    let created = 0
    let edited = 0
    for (const card of cards) {
      if (card.createdAt >= fromMs) created += 1
      else if (card.updatedAt >= fromMs) edited += 1
    }
    return { created, edited }
  }
  const byMonth: WorldStatistics['activity']['byMonth'] = []
  const nowDate = new Date(nowMs)
  for (let back = 11; back >= 0; back--) {
    const start = new Date(nowDate.getFullYear(), nowDate.getMonth() - back, 1)
    const end = new Date(nowDate.getFullYear(), nowDate.getMonth() - back + 1, 1)
    let created = 0
    let edited = 0
    for (const card of cards) {
      if (card.createdAt >= start.getTime() && card.createdAt < end.getTime()) created += 1
      else if (card.createdAt < start.getTime() && card.updatedAt >= start.getTime() && card.updatedAt < end.getTime()) {
        edited += 1
      }
    }
    byMonth.push({ month: monthKey(start.getTime()), created, edited })
  }

  return {
    worldId,
    totals: {
      cards: cards.length,
      canon: cards.filter((c) => c.status === 'canon').length,
      draft: cards.filter((c) => c.status !== 'canon').length,
      secret: player ? 0 : cards.filter((c) => c.secret).length,
      types: types.length,
      folders: countRows(db, `SELECT COUNT(*) AS n FROM folders WHERE world_id = ?`, worldId),
      wordsCards,
      wordsChapters,
      wordsTotal: wordsCards + wordsChapters,
      maps: maps.length,
      pins,
      boards: listBoards(db, worldId, opts).length,
      events: events.length,
      birthdays: birthdays.length,
      documents: listDocuments(db, worldId, opts).length,
      images: media.filter((m) => m.type === 'image').length,
      videos: media.filter((m) => m.type === 'video').length,
      media: media.length,
      tags: tags.length,
      links: graph.edges.length,
      mentions,
      sheets: listCharacterSheets(db, worldId, opts).length,
      books: books.length,
      chapters,
      quests: listQuests(db, worldId, opts).length,
      sessions: listSessions(db, worldId, opts).length,
      rollTables: listRollTables(db, worldId, opts).length,
      diceRolls: tableExists(db, 'dice_rolls')
        ? countRows(db, `SELECT COUNT(*) AS n FROM dice_rolls WHERE world_id = ?`, worldId)
        : 0,
    },
    byType,
    highlights: {
      mostConnected: highlight((c) => degreeById.get(c.id) ?? 0),
      mostMentioned: highlight((c) => mentionsByTarget.get(c.id) ?? 0),
      longestCard: highlight((c) => wordsByCard.get(c.id) ?? 0),
      biggestType: byType[0]
        ? { typeId: byType[0].typeId, name: byType[0].name, color: byType[0].color, count: byType[0].count }
        : null,
      mostUsedTag: tags[0] ? { tag: tags[0].tag, count: tags[0].count } : null,
      oldestCharacter,
      oldestEvent,
      newestEvent,
      currentDate,
      historySpanYears,
      worldCreatedAt: world.createdAt,
      worldAgeDays: Math.max(0, Math.floor((nowMs - world.createdAt) / DAY_MS)),
    },
    activity: {
      last7Days: activityIn(nowMs - 7 * DAY_MS),
      last30Days: activityIn(nowMs - 30 * DAY_MS),
      byMonth,
      recentCards: [...cards]
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, 5)
        .map((c) => ({ cardId: c.id, title: c.title, createdAt: c.createdAt, updatedAt: c.updatedAt })),
    },
  }
}
