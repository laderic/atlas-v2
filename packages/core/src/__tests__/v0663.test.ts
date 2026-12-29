import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { initializeDatabase } from '@atlas/core/db/initialize'
import { countCardTags, docFromText, setTags } from '@atlas/core/services/content'
import { listWorldTags } from '@atlas/core/services/links'
import { getWorldStatistics } from '@atlas/core/services/statistics'
import { createCard, createWorld, getWorldStats, listCards, updateCard } from '@atlas/core/services/store'

/**
 * 0.6.63 — item 15 da análise: abrir o mundo, a home e as
 * Estatísticas liam todos os cards várias vezes (texto inteiro).
 * Agora é uma leitura só em cada caminho, e tag conta dos cards que
 * já estão na mão. Resultado igual, modo jogador igual.
 */

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const PLAYER = { playerMode: true }

function readSource(...parts: string[]): string {
  return readFileSync(join(ROOT, ...parts), 'utf8').replace(/\r\n/g, '\n')
}

function openTestDb(): Database.Database {
  const db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  initializeDatabase(db)
  return db
}

describe('0.6.63 — uma leitura só dos cards', () => {
  it('countCardTags conta e ordena como a lista de tags de sempre', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo' })
    const a = createCard(db, { worldId: world.id, title: 'Ana' })
    const b = createCard(db, { worldId: world.id, title: 'Bruno' })
    updateCard(db, a.id, { content: setTags(docFromText('Ana'), ['heroi', 'norte']) })
    updateCard(db, b.id, { content: setTags(docFromText('Bruno'), ['heroi']) })
    const cards = listCards(db, world.id)
    expect(countCardTags(cards)).toEqual([
      { tag: 'heroi', count: 2 },
      { tag: 'norte', count: 1 },
    ])
    expect(countCardTags(cards)).toEqual(listWorldTags(db, world.id))
    // Modo jogador: card secreto não entra na contagem.
    const secret = createCard(db, { worldId: world.id, title: 'Oculto', secret: true })
    updateCard(db, secret.id, { content: setTags(docFromText('x'), ['segredo']) })
    expect(countCardTags(listCards(db, world.id, undefined, PLAYER))).toEqual([
      { tag: 'heroi', count: 2 },
      { tag: 'norte', count: 1 },
    ])
  })

  it('home continua com recentes, fixados e destaques — sem segredo no jogador', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo' })
    const a = createCard(db, { worldId: world.id, title: 'Ana' })
    createCard(db, { worldId: world.id, title: 'Oculto', secret: true })
    updateCard(db, a.id, { pinned: true })
    const stats = getWorldStats(db, world.id)
    expect(stats.totalCards).toBe(2)
    expect(stats.pinned.map((c) => c.title)).toEqual(['Ana'])
    expect(stats.recent).toHaveLength(2)
    const playerStats = getWorldStats(db, world.id, PLAYER)
    expect(playerStats.totalCards).toBe(1)
    expect(playerStats.recent.map((c) => c.title)).toEqual(['Ana'])
  })

  it('Estatísticas continuam contando tags e ligações', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo' })
    const a = createCard(db, { worldId: world.id, title: 'Ana' })
    updateCard(db, a.id, { content: setTags(docFromText('Ana aventureira'), ['heroi']) })
    const stats = getWorldStatistics(db, world.id)
    expect(stats.totals.cards).toBe(1)
    expect(stats.totals.tags).toBe(1)
  })

  it('nenhum caminho relê todos os cards à toa', () => {
    const store = readSource('packages', 'core', 'src', 'services', 'store.ts')
    const statsBlock = store.slice(store.indexOf('export function getWorldStats'), store.indexOf('/* ---------------- tipos de card'))
    expect(statsBlock.match(/listCardSummaries\(db/g)).toHaveLength(1)
    const statistics = readSource('packages', 'core', 'src', 'services', 'statistics.ts')
    expect(statistics).toContain('countCardTags(cards)')
    expect(statistics).toContain('buildWorldGraph(db, worldId, opts, { cards, types })')
    expect(statistics).not.toContain('listWorldTags')
    const workspace = readSource('apps', 'desktop', 'src', 'renderer', 'src', 'store', 'workspace.ts')
    expect(workspace).toContain('countCardTags(cards)')
    expect(workspace).not.toContain('window.atlas.cards.tags(')
  })

  it('versão raiz 1.0.17', () => {
    const pkg = JSON.parse(readSource('package.json')) as { version: string }
    const lock = JSON.parse(readSource('package-lock.json')) as {
      version: string
      packages: Record<string, { version: string }>
    }
    expect(pkg.version).toBe('1.0.37')
    expect(lock.version).toBe('1.0.37')
    expect(lock.packages[''].version).toBe('1.0.37')
  })
})
