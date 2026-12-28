import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { initializeDatabase } from '@atlas/core/db/initialize'
import {
  addBlankNode,
  addBoardEdge,
  addBoardNode,
  addBoardNodeEdge,
  createBoard,
  listBoardEdges,
  listBoardNodeEdges,
  listBoardNodes,
  listBoards,
  moveBoardNode,
  removeBoardNode,
  setTextNode,
} from '@atlas/core/services/boards'
import {
  addMapPin,
  addMapStamp,
  createMap,
  listMapPins,
  listMaps,
  listMapStamps,
} from '@atlas/core/services/maps'
import { addMapPath, listMapPaths } from '@atlas/core/services/paths'
import { getOrCreateTerrainGrid } from '@atlas/core/services/terrain'
import { createCard, createWorld } from '@atlas/core/services/store'

/**
 * 0.7.3 — quadros e mapas pelos serviços do núcleo: listar, mover
 * nó, adicionar, apagar; mapa desenhado com terreno/caminho/
 * carimbo/pin. (Nasceu para o app de celular, removido na 0.6.59.)
 */

function freshDb(): Database.Database {
  const db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  initializeDatabase(db)
  return db
}

describe('0.7.3 — quadro pelos serviços', () => {
  it('cria quadro, puxa cards, texto, ligação com rótulo, move e tira nó', () => {
    const db = freshDb()
    const world = createWorld(db, { name: 'Asthalia' })
    const kael = createCard(db, { worldId: world.id, title: 'Kael' })
    const gali = createCard(db, { worldId: world.id, title: 'Gali Marborda' })

    const board = createBoard(db, { worldId: world.id, name: 'Relações' })
    expect(listBoards(db, world.id).map((b) => b.name)).toEqual(['Relações'])

    const nodeA = addBoardNode(db, { boardId: board.id, cardId: kael.id, x: 0, y: 0 })
    addBoardNode(db, { boardId: board.id, cardId: gali.id, x: 300, y: 40 })
    // Puxar o mesmo card de novo move o nó, não duplica.
    addBoardNode(db, { boardId: board.id, cardId: kael.id, x: 10, y: 20 })
    expect(listBoardNodes(db, board.id)).toHaveLength(2)

    const blank = addBlankNode(db, { boardId: board.id, x: 120, y: 240 })
    const text = setTextNode(db, blank.id, 'Ele deve uma ao porto.')
    expect(text.kind).toBe('text')

    addBoardEdge(db, {
      boardId: board.id,
      sourceCardId: kael.id,
      targetCardId: gali.id,
      label: 'nasceu em',
    })
    addBoardNodeEdge(db, {
      boardId: board.id,
      fromNodeId: text.id,
      toNodeId: nodeA.id,
      label: 'sobre',
    })
    expect(listBoardEdges(db, board.id)[0].label).toBe('nasceu em')
    expect(listBoardNodeEdges(db, board.id)[0].label).toBe('sobre')

    const moved = moveBoardNode(db, nodeA.id, -80, 500)
    expect([moved.x, moved.y]).toEqual([-80, 500])

    removeBoardNode(db, text.id)
    expect(listBoardNodes(db, board.id)).toHaveLength(2)
    // A ligação do texto sai junto com o nó.
    expect(listBoardNodeEdges(db, board.id)).toHaveLength(0)
  })
})

describe('0.7.3 — mapa desenhado pelos serviços', () => {
  it('lista mapas, pins, carimbos, caminhos e grade de terreno', () => {
    const db = freshDb()
    const world = createWorld(db, { name: 'Asthalia' })
    const gali = createCard(db, { worldId: world.id, title: 'Gali Marborda' })

    const map = createMap(db, { worldId: world.id, name: 'Costa de Asthalia', kind: 'drawn' })
    addMapPin(db, { mapId: map.id, cardId: gali.id, x: 0.42, y: 0.61 })
    addMapStamp(db, { mapId: map.id, asset: 'montanhas/montanha-rochosa', x: 0.3, y: 0.3, scale: 1.4 })
    addMapPath(db, {
      mapId: map.id,
      style: 'trilha',
      width: 4,
      points: [
        { x: 0.1, y: 0.9 },
        { x: 0.42, y: 0.61 },
      ],
    })

    expect(listMaps(db, world.id).map((m) => m.name)).toEqual(['Costa de Asthalia'])
    expect(listMapPins(db, map.id)).toHaveLength(1)
    expect(listMapStamps(db, map.id)[0].asset).toBe('montanhas/montanha-rochosa')
    expect(listMapPaths(db, map.id)).toHaveLength(1)

    const grid = getOrCreateTerrainGrid(db, map.id)
    expect(grid.cols).toBeGreaterThan(0)
    expect(grid.cells).toHaveLength(grid.cols * grid.rows)
  })
})
