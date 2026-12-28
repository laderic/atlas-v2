import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { initializeDatabase } from '../db/initialize'
import { createCard, createWorld, getCard, getWorldStats, listCardSummaries, updateCard } from '../services/store'
import { listBacklinks, listMentions, listWorldTags, searchCards } from '../services/links'
import { cardToSummary } from '../services/cardSummary'
import { addMention, setBodyText, setTags } from '../services/content'
import { buildWorldGraph } from '../services/graph'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const read = (rel: string) => readFileSync(join(root, rel), 'utf8').replace(/\r\n/g, '\n')

function seed() {
  const db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  initializeDatabase(db)
  const world = createWorld(db, { name: 'Mundo' })
  const alvo = createCard(db, { worldId: world.id, title: 'Ferreiro' })
  updateCard(db, alvo.id, {
    content: setTags(setBodyText(alvo.content, 'O ferreiro é gentil e forte. ||Ele é o vilão.||'), ['vila']),
    aliases: ['Mestre das armas'],
  })
  const outro = createCard(db, { worldId: world.id, title: 'Vila' })
  updateCard(db, outro.id, { content: addMention(setBodyText(outro.content, 'A vila tem um ferreiro.'), alvo.id, 'Ferreiro') })
  const segredo = createCard(db, { worldId: world.id, title: 'Plano secreto' })
  updateCard(db, segredo.id, { secret: true, content: setBodyText(segredo.content, 'O plano é fugir. #fuga') })
  return { db, world, alvo, outro, segredo }
}

describe('1.0.18 — Fase 4 item 19: resumo leve de card', () => {
  it('a lista devolve resumo sem o texto inteiro, com trecho e tags', () => {
    const { db, world } = seed()
    const summaries = listCardSummaries(db, world.id)
    expect(summaries).toHaveLength(3)
    for (const s of summaries) {
      expect('content' in s).toBe(false)
      expect(typeof s.excerpt).toBe('string')
      expect(Array.isArray(s.tags)).toBe(true)
    }
    const ferreiro = summaries.find((s) => s.title === 'Ferreiro')!
    expect(ferreiro.excerpt).toContain('O ferreiro é gentil')
    expect(ferreiro.excerpt).not.toContain('vilão')
    expect(ferreiro.tags).toContain('vila')
    expect(ferreiro.aliases).toContain('Mestre das armas')
  })

  it('modo jogador: card secreto fora, trecho secreto fora, tag de segredo fora', () => {
    const { db, world } = seed()
    const summaries = listCardSummaries(db, world.id, undefined, { playerMode: true })
    expect(summaries.map((s) => s.title)).not.toContain('Plano secreto')
    expect(JSON.stringify(summaries)).not.toContain('vilão')
    expect(JSON.stringify(summaries)).not.toContain('fuga')
    expect(listWorldTags(db, world.id, { playerMode: true }).map((t) => t.tag)).not.toContain('fuga')
  })

  it('busca, menções e backlinks devolvem resumo; o card completo vem do getCard', () => {
    const { db, world, alvo, outro, segredo } = seed()
    const found = searchCards(db, world.id, 'ferreiro')
    expect(found.length).toBeGreaterThan(0)
    expect(found.every((c) => !('content' in c))).toBe(true)
    // Busca do jogador não acha palavra só do trecho secreto.
    expect(searchCards(db, world.id, 'vilão', { playerMode: true })).toHaveLength(0)

    const mentions = listMentions(db, outro.id)
    expect(mentions.map((c) => c.title)).toEqual(['Ferreiro'])
    expect('content' in mentions[0]).toBe(false)
    const backlinks = listBacklinks(db, alvo.id)
    expect(backlinks.map((c) => c.title)).toEqual(['Vila'])

    const full = getCard(db, alvo.id)
    expect(full?.content).toBeTruthy()
    expect(getCard(db, segredo.id, { playerMode: true })).toBeNull()
    const playerFull = getCard(db, alvo.id, { playerMode: true })
    expect(JSON.stringify(playerFull)).not.toContain('vilão')
  })

  it('home (stats) e grafo trabalham com resumo, sem perder ligação', () => {
    const { db, world, alvo } = seed()
    const stats = getWorldStats(db, world.id)
    expect(stats.recent.every((c) => !('content' in c))).toBe(true)
    expect(stats.totalCards).toBe(3)
    const graph = buildWorldGraph(db, world.id)
    expect(graph.nodes).toHaveLength(3)
    expect(graph.edges.some((e) => e.targetId === alvo.id && e.kinds.includes('mention'))).toBe(true)
    const playerGraph = buildWorldGraph(db, world.id, { playerMode: true })
    expect(playerGraph.nodes.map((n) => n.title)).not.toContain('Plano secreto')
  })

  it('resumo de card com texto enorme é curto (trecho limitado)', () => {
    const { db, world } = seed()
    const grande = createCard(db, { worldId: world.id, title: 'Grande' })
    updateCard(db, grande.id, { content: setBodyText(grande.content, 'palavra '.repeat(5000)) })
    const summary = cardToSummary(getCard(db, grande.id)!)
    expect(summary.excerpt.length).toBeLessThanOrEqual(220)
    expect(JSON.stringify(summary).length).toBeLessThan(2000)
  })

  it('a tela busca o card completo ao abrir (editor, Wiki, hover) e a lista é resumo', () => {
    const app = read('apps/desktop/src/renderer/src/App.tsx')
    expect(app).toContain('.get(selectedCardId)')
    const wiki = read('apps/desktop/src/renderer/src/components/WikiView.tsx')
    expect(wiki).toContain('.get(openCardId)')
    expect(wiki).toContain('.search(worldId, q)')
    const hover = read('apps/desktop/src/renderer/src/components/MentionHover.tsx')
    expect(hover).toContain('window.atlas.cards.get(card.id)')
    expect(hover).toContain('card.excerpt')
    const store = read('apps/desktop/src/renderer/src/store/workspace.ts')
    expect(store).toContain('cards: CardSummary[]')
    const main = read('apps/desktop/src/main/index.ts')
    expect(main).toContain('listCardSummaries(db, worldId, filters, poW(worldId))')
    expect(main).toContain('getCard(db, id, po())')
  })

  it('versão 1.0.18 nos campos do app', () => {
    expect(JSON.parse(read('package.json')).version).toBe('1.0.22')
    const lock = JSON.parse(read('package-lock.json'))
    expect(lock.version).toBe('1.0.22')
    expect(lock.packages[''].version).toBe('1.0.22')
  })
})
