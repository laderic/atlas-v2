import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { initializeDatabase } from '@atlas/core/db/initialize'
import { translate } from '@atlas/core/locales'
import { createBook, createChapter, updateChapter } from '@atlas/core/services/books'
import { defaultCalendar } from '@atlas/core/services/calendar'
import { addMention, docFromText, setTags } from '@atlas/core/services/content'
import { addMapPin, createMap } from '@atlas/core/services/maps'
import { getWorldStatistics } from '@atlas/core/services/statistics'
import { createCard, listCardTypes, createWorld, updateCard } from '@atlas/core/services/store'
import { createTimelineEvent, saveCalendar } from '@atlas/core/services/timeline'

/**
 * 0.6.38 — Estatísticas do mundo (pedido do laderic: "uma forma de
 * ver estatisticas do mundo do que vc fez"). Aqui fica a regra:
 * contagens certas a partir do banco existente, destaques (mais
 * ligado/mencionado, personagem mais velho, história coberta),
 * atividade pelo created_at/updated_at e modo jogador sem segredo
 * em nenhuma contagem.
 */

const PLAYER = { playerMode: true }

function openTestDb(): Database.Database {
  const db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  initializeDatabase(db)
  return db
}

describe('0.6.38 — Estatísticas do mundo', () => {
  it('conta totais, palavras, por tipo e destaques de um mundo variado', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo' })
    const types = listCardTypes(db, world.id)
    const personagem = types.find((t) => t.name === 'Personagem')!
    const lugar = types.find((t) => t.name === 'Lugar')!

    const hero = createCard(db, {
      worldId: world.id,
      title: 'Amryn',
      typeId: personagem.id,
      properties: { nascimento: { day: 10, month: 0, year: 480 } },
    })
    const elder = createCard(db, {
      worldId: world.id,
      title: 'Velho sábio',
      typeId: personagem.id,
      properties: { nascimento: { day: 1, month: 0, year: 300 } },
    })
    const city = createCard(db, { worldId: world.id, title: 'Bramhall', typeId: lugar.id })

    // Amryn menciona Bramhall e tem tag; Velho sábio menciona Amryn.
    updateCard(db, hero.id, {
      content: setTags(addMention(docFromText('Mora em'), city.id, 'Bramhall'), ['heroi']),
    })
    updateCard(db, elder.id, { content: addMention(docFromText('Treinou'), hero.id, 'Amryn') })
    updateCard(db, city.id, { content: docFromText('Cidade grande e antiga do norte') })

    // Livro com capítulo (palavras da escrita).
    const book = createBook(db, world.id, { title: 'Crônicas' })
    const chapter = createChapter(db, book.id, { title: 'Capítulo 1' })
    updateChapter(db, chapter.id, { content: 'Era uma vez um reino distante' })

    // Mapa com pin, eventos cobrindo anos, data atual do mundo.
    const map = createMap(db, { worldId: world.id, name: 'Mapa', kind: 'drawn' })
    addMapPin(db, { mapId: map.id, cardId: city.id, x: 0.5, y: 0.5 })
    createTimelineEvent(db, world.id, { title: 'Fundação', day: 1, month: 0, year: 100 })
    createTimelineEvent(db, world.id, { title: 'Coroação', day: 15, month: 2, year: 501, cardId: hero.id })
    saveCalendar(db, world.id, { ...defaultCalendar(), currentDate: { day: 1, month: 0, year: 501 } })

    // Jogada de dados registrada.
    db.prepare(
      `INSERT INTO dice_rolls (id, world_id, modifier, total, items, created_at) VALUES ('r1', ?, 0, 15, '[]', ?)`,
    ).run(world.id, Date.now())

    const stats = getWorldStatistics(db, world.id)
    expect(stats.totals.cards).toBe(3)
    expect(stats.totals.maps).toBe(1)
    expect(stats.totals.pins).toBe(1)
    expect(stats.totals.events).toBe(2)
    expect(stats.totals.birthdays).toBe(2)
    expect(stats.totals.books).toBe(1)
    expect(stats.totals.chapters).toBe(1)
    expect(stats.totals.wordsChapters).toBe(6)
    expect(stats.totals.wordsCards).toBeGreaterThan(0)
    expect(stats.totals.wordsTotal).toBe(stats.totals.wordsCards + 6)
    expect(stats.totals.mentions).toBe(2)
    expect(stats.totals.links).toBe(2)
    expect(stats.totals.tags).toBe(1)
    expect(stats.totals.diceRolls).toBe(1)
    expect(stats.totals.secret).toBe(0)

    const byName = new Map(stats.byType.map((b) => [b.name, b.count]))
    expect(byName.get('Personagem')).toBe(2)
    expect(byName.get('Lugar')).toBe(1)
    expect(stats.highlights.biggestType?.name).toBe('Personagem')
    expect(stats.highlights.mostUsedTag).toEqual({ tag: 'heroi', count: 1 })
    // Amryn liga nos dois outros cards; menções empatam em 1.
    expect(stats.highlights.mostConnected?.title).toBe('Amryn')
    expect(stats.highlights.mostConnected?.value).toBe(2)
    expect(stats.highlights.mostMentioned?.value).toBe(1)
    expect(stats.highlights.longestCard?.title).toBe('Bramhall')

    expect(stats.highlights.oldestCharacter?.title).toBe('Velho sábio')
    expect(stats.highlights.oldestCharacter?.ageYears).toBe(201)
    expect(stats.highlights.oldestEvent?.title).toBe('Fundação')
    expect(stats.highlights.newestEvent?.title).toBe('Coroação')
    expect(stats.highlights.historySpanYears).toBe(401)
    expect(stats.highlights.currentDate).toEqual({ day: 1, month: 0, year: 501 })
    expect(stats.activity.last7Days.created).toBe(3)
    expect(stats.activity.byMonth).toHaveLength(12)
    expect(stats.activity.byMonth[11].created).toBe(3)
    expect(stats.activity.recentCards).toHaveLength(3)
  })

  it('modo jogador: card secreto fora de toda contagem e destaque', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo' })
    const types = listCardTypes(db, world.id)
    const personagem = types.find((t) => t.name === 'Personagem')!

    const hero = createCard(db, { worldId: world.id, title: 'Amryn', typeId: personagem.id })
    const villain = createCard(db, {
      worldId: world.id,
      title: 'Vilão secreto',
      typeId: personagem.id,
      secret: true,
      properties: { nascimento: { day: 1, month: 0, year: 100 } },
    })
    // O herói menciona o vilão e tem trecho secreto com muitas palavras.
    updateCard(db, hero.id, {
      content: addMention(
        docFromText('Desconfia de alguém. ||O vilão secreto comanda tudo por trás das cortinas sempre.||'),
        villain.id,
        'Vilão secreto',
      ),
    })
    const map = createMap(db, { worldId: world.id, name: 'Mapa', kind: 'drawn' })
    addMapPin(db, { mapId: map.id, cardId: villain.id, x: 0.1, y: 0.1 })
    createTimelineEvent(db, world.id, { title: 'Plano secreto', day: 1, month: 0, year: 50, cardId: villain.id })

    const master = getWorldStatistics(db, world.id)
    expect(master.totals.cards).toBe(2)
    expect(master.totals.secret).toBe(1)
    expect(master.totals.pins).toBe(1)

    const player = getWorldStatistics(db, world.id, PLAYER)
    expect(player.totals.cards).toBe(1)
    expect(player.totals.secret).toBe(0)
    expect(player.totals.pins).toBe(0)
    expect(player.totals.mentions).toBe(0)
    expect(player.totals.links).toBe(0)
    expect(player.totals.birthdays).toBe(0)
    // Palavras do trecho secreto não contam para o jogador.
    expect(player.totals.wordsCards).toBeLessThan(master.totals.wordsCards)
    expect(player.highlights.oldestCharacter).toBeNull()
    expect(player.highlights.mostConnected).toBeNull()
    expect(player.byType.reduce((sum, b) => sum + b.count, 0)).toBe(1)
    expect(JSON.stringify(player)).not.toContain('Vilão secreto')
  })

  it('mundo vazio não quebra e atividade separa criado de editado', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Vazio' })
    const empty = getWorldStatistics(db, world.id)
    expect(empty.totals.cards).toBe(0)
    expect(empty.highlights.mostConnected).toBeNull()
    expect(empty.highlights.historySpanYears).toBeNull()
    expect(empty.activity.byMonth).toHaveLength(12)

    const now = Date.now()
    const old = createCard(db, { worldId: world.id, title: 'Antigo' })
    const fresh = createCard(db, { worldId: world.id, title: 'Novo' })
    // Antigo criado há 60 dias e editado ontem; novo criado agora.
    db.prepare(`UPDATE cards SET created_at = ?, updated_at = ? WHERE id = ?`).run(
      now - 60 * 24 * 60 * 60 * 1000,
      now - 24 * 60 * 60 * 1000,
      old.id,
    )
    db.prepare(`UPDATE cards SET created_at = ?, updated_at = ? WHERE id = ?`).run(now, now, fresh.id)
    const stats = getWorldStatistics(db, world.id, undefined, now)
    expect(stats.activity.last7Days).toEqual({ created: 1, edited: 1 })
    expect(stats.activity.last30Days).toEqual({ created: 1, edited: 1 })
    expect(stats.activity.recentCards[0].title).toBe('Novo')
  })

  it('textos e passo do tutorial nos dois idiomas', () => {
    for (const locale of ['pt-BR', 'en'] as const) {
      for (const key of [
        'nav.estatisticas',
        'statistics.title',
        'statistics.byType',
        'statistics.highlights',
        'statistics.activity',
        'statistics.totals',
        'tutorial.step.13.title',
        'tutorial.step.31.title',
      ]) {
        expect(translate(locale, key)).not.toBe(key)
      }
    }
    expect(translate('pt-BR', 'tutorial.step.13.title')).toBe('Estatísticas do mundo')
    expect(translate('en', 'tutorial.step.13.title')).toBe('World statistics')
    expect(translate('pt-BR', 'tutorial.step.31.title')).toBe('Pronto!')
  })
})
