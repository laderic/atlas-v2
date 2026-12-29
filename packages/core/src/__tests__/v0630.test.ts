import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { initializeDatabase } from '@atlas/core/db/initialize'
import { translate } from '@atlas/core/locales'
import { addBoardEdge, addBoardNode, ensureBoard } from '@atlas/core/services/boards'
import { addMention, docFromText } from '@atlas/core/services/content'
import { buildWorldGraph } from '@atlas/core/services/graph'
import {
  GraphLayout,
  MAX_GRAPH_NODES,
  filterGraphByTypes,
  graphNeighbors,
  graphNodeRadius,
  limitGraph,
  normalizeGraphSearch,
} from '@atlas/core/services/graphLayout'
import { createCard, createCardType, createWorld, listCardTypes, updateCard } from '@atlas/core/services/store'
import { createWikiBlock } from '@atlas/core/services/wikiBlocks'
import type { WorldGraph } from '@atlas/core/types'

/**
 * 0.6.30 — Grafo de relações: os cards do mundo como rede, com linha
 * só onde há ligação real (menção no texto, ligação do quadro,
 * propriedade que aponta para card — campo 'card' e inventário — e
 * bloco de link da Wiki). Aqui fica a regra: montagem dos 4 vínculos
 * sem inventar linha, modo jogador sem nó nem linha secreta, filtro
 * por tipo, corte em mundo grande e o layout por forças assentando.
 */

const PLAYER = { playerMode: true }

function openTestDb(): Database.Database {
  const db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  initializeDatabase(db)
  return db
}

function edgeBetween(graph: WorldGraph, a: string, b: string) {
  return graph.edges.find(
    (e) => (e.sourceId === a && e.targetId === b) || (e.sourceId === b && e.targetId === a),
  )
}

describe('0.6.30 — Grafo de relações', () => {
  it('monta nós e linhas dos 4 vínculos reais, sem inventar ligação', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo' })
    const types = listCardTypes(db, world.id)
    const personagem = types.find((t) => t.name === 'Personagem')!
    const item = types.find((t) => t.name === 'Item')!

    const hero = createCard(db, { worldId: world.id, title: 'Amryn', typeId: personagem.id })
    const city = createCard(db, { worldId: world.id, title: 'Bramhall' })
    const guild = createCard(db, { worldId: world.id, title: 'Guilda' })
    const sword = createCard(db, { worldId: world.id, title: 'Espada', typeId: item.id })
    const klass = createCard(db, { worldId: world.id, title: 'Paladina' })
    const lonely = createCard(db, { worldId: world.id, title: 'Sozinho' })

    // 1) Menção no texto.
    updateCard(db, hero.id, { content: addMention(docFromText('Mora em'), city.id, 'Bramhall') })
    // 2) Ligação card-card do quadro.
    const board = ensureBoard(db, world.id)
    addBoardNode(db, { boardId: board.id, cardId: hero.id, x: 0, y: 0 })
    addBoardNode(db, { boardId: board.id, cardId: guild.id, x: 200, y: 0 })
    addBoardEdge(db, { boardId: board.id, sourceCardId: hero.id, targetCardId: guild.id })
    // 3) Propriedade: inventário (item) e campo de tipo 'card'.
    updateCard(db, hero.id, { properties: { inventario: [sword.id] } })
    const relType = createCardType(db, {
      worldId: world.id,
      name: 'Relação',
      schema: [{ key: 'mentor', label: 'Mentor', kind: 'card' }],
    })
    const pupil = createCard(db, {
      worldId: world.id,
      title: 'Aprendiz',
      typeId: relType.id,
      properties: { mentor: hero.id },
    })
    // 4) Bloco de link da Wiki.
    createWikiBlock(db, { cardId: hero.id, kind: 'link', label: 'Classe', targetCardId: klass.id })

    const graph = buildWorldGraph(db, world.id)
    expect(graph.nodes).toHaveLength(7)
    expect(edgeBetween(graph, hero.id, city.id)?.kinds).toEqual(['mention'])
    expect(edgeBetween(graph, hero.id, guild.id)?.kinds).toEqual(['board'])
    expect(edgeBetween(graph, hero.id, sword.id)?.kinds).toEqual(['property'])
    expect(edgeBetween(graph, pupil.id, hero.id)?.kinds).toEqual(['property'])
    expect(edgeBetween(graph, hero.id, klass.id)?.kinds).toEqual(['wiki'])
    // Sem vínculo, sem linha: o card sozinho é nó solto.
    expect(graph.nodes.find((n) => n.id === lonely.id)?.degree).toBe(0)
    expect(graph.edges.some((e) => e.sourceId === lonely.id || e.targetId === lonely.id)).toBe(false)
    expect(graph.nodes.find((n) => n.id === hero.id)?.degree).toBe(5)

    // Mesmo par por dois caminhos vira uma linha só, tipos somados.
    createWikiBlock(db, { cardId: hero.id, kind: 'link', label: 'Cidade', targetCardId: city.id })
    const again = buildWorldGraph(db, world.id)
    expect(edgeBetween(again, hero.id, city.id)?.kinds.sort()).toEqual(['mention', 'wiki'])
    expect(again.edges).toHaveLength(graph.edges.length)
  })

  it('modo jogador: card secreto fora (sem nó nem linha) e título limpo', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo' })
    const hero = createCard(db, { worldId: world.id, title: 'Amryn ||a escolhida||' })
    const villain = createCard(db, { worldId: world.id, title: 'Vilão Secreto', secret: true })
    const city = createCard(db, { worldId: world.id, title: 'Bramhall' })
    // Menção ao secreto, bloco de link para o secreto e propriedade
    // apontando para o secreto: nada disso pode desenhar linha.
    updateCard(db, hero.id, { content: addMention(docFromText('Teme'), villain.id, 'Vilão Secreto') })
    createWikiBlock(db, { cardId: city.id, kind: 'link', label: 'Quem manda', targetCardId: villain.id })
    const relType = createCardType(db, {
      worldId: world.id,
      name: 'Relação',
      schema: [{ key: 'mentor', label: 'Mentor', kind: 'card' }],
    })
    const pupil = createCard(db, {
      worldId: world.id,
      title: 'Aprendiz',
      typeId: relType.id,
      properties: { mentor: villain.id },
    })
    // Ligação pública continua aparecendo.
    updateCard(db, city.id, { content: addMention(docFromText('Lar de'), hero.id, 'Amryn') })

    const master = buildWorldGraph(db, world.id)
    expect(master.nodes.map((n) => n.title)).toContain('Vilão Secreto')
    expect(master.nodes.find((n) => n.id === villain.id)?.secret).toBe(true)

    const player = buildWorldGraph(db, world.id, PLAYER)
    expect(player.nodes.map((n) => n.id)).not.toContain(villain.id)
    expect(player.nodes.map((n) => n.title).join(' ')).not.toContain('Vilão')
    expect(player.nodes.find((n) => n.id === hero.id)?.title).toBe('Amryn')
    expect(
      player.edges.some((e) => e.sourceId === villain.id || e.targetId === villain.id),
    ).toBe(false)
    expect(edgeBetween(player, city.id, hero.id)?.kinds).toEqual(['mention'])
    expect(player.nodes.find((n) => n.id === pupil.id)?.degree).toBe(0)
  })

  it('filtro por tipo, vizinhos, busca e corte em mundo grande', () => {
    const graph: WorldGraph = {
      nodes: [
        { id: 'a', title: 'Amryn', typeId: 'personagem', coverMediaId: null, coverAdjust: { x: 50, y: 50, zoom: 1 }, secret: false, degree: 2 },
        { id: 'b', title: 'Bramhall', typeId: 'lugar', coverMediaId: null, coverAdjust: { x: 50, y: 50, zoom: 1 }, secret: false, degree: 1 },
        { id: 'c', title: 'Sem Tipo', typeId: null, coverMediaId: null, coverAdjust: { x: 50, y: 50, zoom: 1 }, secret: false, degree: 1 },
      ],
      edges: [
        { sourceId: 'a', targetId: 'b', kinds: ['mention'] },
        { sourceId: 'a', targetId: 'c', kinds: ['board'] },
      ],
    }
    const onlyPeople = filterGraphByTypes(graph, new Set(['personagem']))
    expect(onlyPeople.nodes.map((n) => n.id)).toEqual(['a'])
    expect(onlyPeople.edges).toHaveLength(0)
    const withNoType = filterGraphByTypes(graph, new Set<string | null>(['personagem', null]))
    expect(withNoType.nodes.map((n) => n.id)).toEqual(['a', 'c'])
    expect(withNoType.edges).toHaveLength(1)
    expect(filterGraphByTypes(graph, null)).toBe(graph)
    expect([...graphNeighbors(graph.edges, 'a')].sort()).toEqual(['b', 'c'])
    expect(normalizeGraphSearch('  Facção Áurea ')).toBe('faccao aurea')
    expect(graphNodeRadius(0)).toBeLessThan(graphNodeRadius(9))

    // Mundo grande: ficam os mais ligados, com aviso de corte.
    const big: WorldGraph = {
      nodes: Array.from({ length: MAX_GRAPH_NODES + 50 }, (_, i) => ({
        id: `n${i}`,
        title: `Card ${String(i).padStart(4, '0')}`,
        typeId: null,
        coverMediaId: null,
        coverAdjust: { x: 50, y: 50, zoom: 1 },
        secret: false,
        degree: i,
      })),
      edges: [{ sourceId: 'n0', targetId: `n${MAX_GRAPH_NODES + 49}`, kinds: ['mention'] }],
    }
    const limited = limitGraph(big)
    expect(limited.truncated).toBe(true)
    expect(limited.totalNodes).toBe(MAX_GRAPH_NODES + 50)
    expect(limited.shownNodes).toBe(MAX_GRAPH_NODES)
    expect(limited.graph.nodes.some((n) => n.id === 'n0')).toBe(false)
    expect(limited.graph.edges).toHaveLength(0)
    expect(limitGraph(graph).truncated).toBe(false)
  })

  it('layout por forças assenta, separa nós e respeita nó segurado', () => {
    const nodes = Array.from({ length: 12 }, (_, i) => ({
      id: `n${i}`,
      title: `Card ${i}`,
      typeId: null,
      coverMediaId: null,
      coverAdjust: { x: 50, y: 50, zoom: 1 },
      secret: false,
      degree: 2,
    }))
    const edges = nodes.slice(1).map((n, i) => ({
      sourceId: nodes[i].id,
      targetId: n.id,
      kinds: ['mention' as const],
    }))
    const layout = new GraphLayout(nodes, edges)
    let steps = 0
    while (layout.step() && steps < 2000) steps++
    expect(steps).toBeLessThan(2000)
    expect(layout.temperature).toBeLessThan(0.01)
    // Nenhum par grudado no mesmo ponto depois de assentar.
    for (let i = 0; i < layout.nodes.length; i++) {
      for (let j = i + 1; j < layout.nodes.length; j++) {
        const a = layout.nodes[i]
        const b = layout.nodes[j]
        expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(18)
      }
    }
    // Nó segurado fica onde o usuário deixou; soltar reorganiza.
    layout.setFixed('n0', { x: 500, y: 500 })
    layout.reheat()
    for (let i = 0; i < 30; i++) layout.step()
    expect(layout.get('n0')).toMatchObject({ x: 500, y: 500, fixed: true })
    layout.setFixed('n0', null)
    expect(layout.get('n0')?.fixed).toBe(false)
  })

  it('textos pt/en do grafo e da navegação', () => {
    expect(translate('pt-BR', 'graph.title')).toBe('Grafo de relações')
    expect(translate('en', 'graph.title')).toBe('Relationship graph')
    expect(translate('pt-BR', 'graph.kind.mention')).toContain('Menção')
    expect(translate('en', 'graph.kind.wiki')).toContain('Wiki')
    expect(translate('pt-BR', 'graph.truncated', { shown: 250, total: 400 })).toContain('250')
    expect(translate('en', 'graph.truncated', { shown: 250, total: 400 })).toContain('400')
  })
})
