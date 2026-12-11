import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { LATEST_VERSION, currentVersion, ensure0610, ensure0611, ensure068, runMigrations } from '@atlas/core/db/migrations'
import {
  addBlankNode,
  addBoardEdge,
  addBoardNode,
  addBoardNodeEdge,
  addImageNode,
  createBoard,
  getBoardNode,
  listBoardEdges,
  listBoardNodeEdges,
  listBoardNodes,
  moveBoardNode,
  removeBoardNode,
  resizeBoardNode,
  restoreBoardNode,
  setBoardEdgeLabel,
  setBoardNodeEdgeLabel,
  setImageNode,
  setTextNode,
} from '@atlas/core/services/boards'
import { readTables, readWorldTables } from '@atlas/core/services/backup'
import { storeMedia } from '@atlas/core/services/media'
import { createCard, createWorld } from '@atlas/core/services/store'
import { dictFor } from '@atlas/core/locales'
import { enErrors, ptErrors } from '@atlas/core/locales/errors'

/**
 * 0.6.11 — detalhes do quadro: redimensionar texto, imagem e card em
 * branco arrastando a borda/canto (tamanho salvo em width/height, banco
 * v17) e editar o rótulo de uma ligação já criada, nos dois tipos de
 * ligação. O card normal mantém o tamanho padrão.
 */

function openTestDb(): Database.Database {
  const db = new Database(':memory:')
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  runMigrations(db)
  // Igual ao openDatabase: ensure068 reconstrói board_nodes, ensure0610
  // garante as ligações dos nós novos e ensure0611 o tamanho dos nós.
  ensure068(db)
  ensure0610(db)
  ensure0611(db)
  return db
}

function seed(db: Database.Database) {
  const dataDir = mkdtempSync(join(tmpdir(), 'atlas-data-'))
  const world = createWorld(db, { name: 'Mundo Teste' })
  const hero = createCard(db, { worldId: world.id, title: 'Herói' })
  const city = createCard(db, { worldId: world.id, title: 'Cidade' })
  const board = createBoard(db, { worldId: world.id, name: 'Quadro' })
  const image = storeMedia(db, join(dataDir, 'media'), {
    worldId: world.id,
    buffer: Buffer.from('foto-falsa'),
    name: 'foto.png',
    type: 'image/png',
  })
  return { world, hero, city, board, image }
}

const NEW_BOARD_KEYS = [
  'board.node.resizeError',
  'board.edge.labelError',
  'board.editLinkLabel',
  'board.saveLinkLabel',
  'board.resizeHandle',
  'board.resizeCorner',
] as const

const NEW_ERROR_CODES = [
  'errors.edge-not-found',
  'errors.edge-rotulo-longo',
  'errors.node-nao-redimensiona',
  'errors.node-tamanho-invalido',
] as const

describe('0.6.11 — migração v17 (tamanho dos nós)', () => {
  it('a versão mais recente é 17 e board_nodes tem width/height', () => {
    const db = openTestDb()
    expect(LATEST_VERSION).toBe(17)
    expect(currentVersion(db)).toBe(17)
    const cols = db.pragma('table_info(board_nodes)') as { name: string }[]
    expect(cols.map((c) => c.name)).toEqual(expect.arrayContaining(['width', 'height']))
    db.close()
  })

  it('quadro da 0.6.10 (sem width/height) abre com o tamanho padrão de cada tipo', () => {
    const db = openTestDb()
    const { board, hero, city, image } = seed(db)
    const card = addBoardNode(db, { boardId: board.id, cardId: hero.id, x: 10, y: 20 })
    addBoardNode(db, { boardId: board.id, cardId: city.id, x: 300, y: 20 })
    const blank = addBlankNode(db, { boardId: board.id, x: 10, y: 300 })
    const text = setTextNode(db, addBlankNode(db, { boardId: board.id, x: 300, y: 300 }).id, 'Nota antiga')
    const photo = addImageNode(db, { boardId: board.id, x: 600, y: 300, mediaId: image.id })
    addBoardEdge(db, { boardId: board.id, sourceCardId: hero.id, targetCardId: city.id, label: 'conhece' })
    addBoardNodeEdge(db, { boardId: board.id, fromNodeId: text.id, toNodeId: card.id, label: 'sobre' })

    // Simula um banco da 0.6.10: sem as colunas de tamanho.
    db.exec(`ALTER TABLE board_nodes DROP COLUMN width`)
    db.exec(`ALTER TABLE board_nodes DROP COLUMN height`)
    ensure0611(db)
    ensure0611(db) // idempotente

    const nodes = listBoardNodes(db, board.id)
    expect(nodes).toHaveLength(5)
    expect(getBoardNode(db, card.id)).toMatchObject({ x: 10, y: 20, width: 160, height: 116 })
    expect(getBoardNode(db, blank.id)).toMatchObject({ width: 200, height: 100 })
    expect(getBoardNode(db, text.id)).toMatchObject({ text: 'Nota antiga', width: 200, height: 80 })
    expect(getBoardNode(db, photo.id)).toMatchObject({ width: 220, height: 160 })
    expect(listBoardEdges(db, board.id)[0].label).toBe('conhece')
    expect(listBoardNodeEdges(db, board.id)[0].label).toBe('sobre')
    db.close()
  })

  it('valores ausentes ou fora dos limites são normalizados; card volta ao padrão', () => {
    const db = openTestDb()
    const { board, hero } = seed(db)
    const card = addBoardNode(db, { boardId: board.id, cardId: hero.id, x: 0, y: 0 })
    const text = setTextNode(db, addBlankNode(db, { boardId: board.id, x: 300, y: 0 }).id, 'Nota')
    db.prepare(`UPDATE board_nodes SET width = 999, height = 999 WHERE id = ?`).run(card.id)
    db.prepare(`UPDATE board_nodes SET width = NULL, height = 10 WHERE id = ?`).run(text.id)
    ensure0611(db)
    expect(getBoardNode(db, card.id)).toMatchObject({ width: 160, height: 116 })
    expect(getBoardNode(db, text.id)).toMatchObject({ width: 200, height: 80 })
    db.close()
  })
})

describe('0.6.11 — redimensionar texto, imagem e card em branco', () => {
  it('nós novos nascem no tamanho padrão e o redimensionar persiste', () => {
    const db = openTestDb()
    const { board, image } = seed(db)
    const blank = addBlankNode(db, { boardId: board.id, x: 0, y: 0 })
    expect(blank).toMatchObject({ width: 200, height: 100 })
    const text = setTextNode(db, blank.id, 'Uma nota bem longa para quebrar linhas')
    expect(text).toMatchObject({ width: 200, height: 100 })

    const resized = resizeBoardNode(db, text.id, 340.4, 150.6)
    expect(resized).toMatchObject({ width: 340, height: 151 })
    expect(getBoardNode(db, text.id)).toMatchObject({ width: 340, height: 151 })
    // Mover não perde o tamanho.
    expect(moveBoardNode(db, text.id, 50, 60)).toMatchObject({ x: 50, y: 60, width: 340, height: 151 })

    const photo = addImageNode(db, { boardId: board.id, x: 400, y: 0, mediaId: image.id })
    expect(photo).toMatchObject({ width: 220, height: 160 })
    expect(resizeBoardNode(db, photo.id, 440, 320)).toMatchObject({ width: 440, height: 320 })
    expect(listBoardNodes(db, board.id).find((n) => n.id === photo.id)).toMatchObject({ width: 440, height: 320 })
    db.close()
  })

  it('card em branco redimensionado mantém o tamanho ao virar texto ou foto', () => {
    const db = openTestDb()
    const { board, image } = seed(db)
    const blank = addBlankNode(db, { boardId: board.id, x: 0, y: 0 })
    resizeBoardNode(db, blank.id, 300, 180)
    expect(setTextNode(db, blank.id, 'Virou texto')).toMatchObject({ kind: 'text', width: 300, height: 180 })

    const blank2 = addBlankNode(db, { boardId: board.id, x: 400, y: 0 })
    resizeBoardNode(db, blank2.id, 320, 200)
    expect(setImageNode(db, blank2.id, image.id)).toMatchObject({ kind: 'image', width: 320, height: 200 })

    // Em branco no tamanho padrão vira foto no tamanho padrão de imagem.
    const blank3 = addBlankNode(db, { boardId: board.id, x: 800, y: 0 })
    expect(setImageNode(db, blank3.id, image.id)).toMatchObject({ kind: 'image', width: 220, height: 160 })
    db.close()
  })

  it('apagar e restaurar (Ctrl+Z) traz o nó com o tamanho', () => {
    const db = openTestDb()
    const { board } = seed(db)
    const text = setTextNode(db, addBlankNode(db, { boardId: board.id, x: 0, y: 0 }).id, 'Nota')
    const resized = resizeBoardNode(db, text.id, 360, 190)
    removeBoardNode(db, text.id)
    expect(getBoardNode(db, text.id)).toBeNull()
    const restored = restoreBoardNode(db, resized)
    expect(restored).toMatchObject({ width: 360, height: 190 })
    expect(getBoardNode(db, text.id)).toMatchObject({ width: 360, height: 190 })
    db.close()
  })

  it('recusa card normal, nó inexistente e tamanho fora dos limites', () => {
    const db = openTestDb()
    const { board, hero } = seed(db)
    const card = addBoardNode(db, { boardId: board.id, cardId: hero.id, x: 0, y: 0 })
    const text = setTextNode(db, addBlankNode(db, { boardId: board.id, x: 300, y: 0 }).id, 'Nota')

    expect(() => resizeBoardNode(db, card.id, 300, 200)).toThrow(/node-nao-redimensiona/)
    expect(() => resizeBoardNode(db, 'nao-existe', 300, 200)).toThrow(/node-not-found/)
    expect(() => resizeBoardNode(db, text.id, 100, 100)).toThrow(/node-tamanho-invalido/)
    expect(() => resizeBoardNode(db, text.id, 700, 100)).toThrow(/node-tamanho-invalido/)
    expect(() => resizeBoardNode(db, text.id, 200, 40)).toThrow(/node-tamanho-invalido/)
    expect(() => resizeBoardNode(db, text.id, 200, 800)).toThrow(/node-tamanho-invalido/)
    expect(() => resizeBoardNode(db, text.id, Number.NaN, 100)).toThrow(/node-tamanho-invalido/)
    // Nada mudou nas recusas.
    expect(getBoardNode(db, text.id)).toMatchObject({ width: 200, height: 100 })
    db.close()
  })
})

describe('0.6.11 — editar o rótulo de uma ligação já criada', () => {
  it('edita, apaga (vazio) e volta o rótulo nos dois tipos de ligação', () => {
    const db = openTestDb()
    const { board, hero, city } = seed(db)
    const a = addBoardNode(db, { boardId: board.id, cardId: hero.id, x: 0, y: 0 })
    addBoardNode(db, { boardId: board.id, cardId: city.id, x: 300, y: 0 })
    const text = setTextNode(db, addBlankNode(db, { boardId: board.id, x: 0, y: 300 }).id, 'Nota')

    const edge = addBoardEdge(db, { boardId: board.id, sourceCardId: hero.id, targetCardId: city.id, label: 'conhece' })
    expect(setBoardEdgeLabel(db, edge.id, '  mora em  ').label).toBe('mora em')
    expect(listBoardEdges(db, board.id)[0].label).toBe('mora em')
    expect(setBoardEdgeLabel(db, edge.id, '   ').label).toBeNull()
    expect(setBoardEdgeLabel(db, edge.id, 'conhece').label).toBe('conhece')
    // A relação de verdade continua intacta.
    const links = db.prepare(`SELECT relation FROM card_links`).all() as { relation: string }[]
    expect(links).toEqual([{ relation: 'board' }])

    const nodeEdge = addBoardNodeEdge(db, { boardId: board.id, fromNodeId: text.id, toNodeId: a.id })
    expect(nodeEdge.label).toBeNull()
    expect(setBoardNodeEdgeLabel(db, nodeEdge.id, 'sobre o herói').label).toBe('sobre o herói')
    expect(listBoardNodeEdges(db, board.id)[0].label).toBe('sobre o herói')
    expect(setBoardNodeEdgeLabel(db, nodeEdge.id, null).label).toBeNull()
    db.close()
  })

  it('recusa ligação inexistente e rótulo longo demais', () => {
    const db = openTestDb()
    const { board, hero, city } = seed(db)
    addBoardNode(db, { boardId: board.id, cardId: hero.id, x: 0, y: 0 })
    addBoardNode(db, { boardId: board.id, cardId: city.id, x: 300, y: 0 })
    const edge = addBoardEdge(db, { boardId: board.id, sourceCardId: hero.id, targetCardId: city.id })

    expect(() => setBoardEdgeLabel(db, 'nao-existe', 'x')).toThrow(/edge-not-found/)
    expect(() => setBoardNodeEdgeLabel(db, 'nao-existe', 'x')).toThrow(/edge-not-found/)
    expect(() => setBoardEdgeLabel(db, edge.id, 'x'.repeat(201))).toThrow(/edge-rotulo-longo/)
    expect(listBoardEdges(db, board.id)[0].label).toBeNull()
    db.close()
  })
})

describe('0.6.11 — backup e traduções', () => {
  it('o tamanho dos nós entra no backup completo e no save do mundo', () => {
    const db = openTestDb()
    const { world, board } = seed(db)
    const text = setTextNode(db, addBlankNode(db, { boardId: board.id, x: 0, y: 0 }).id, 'Nota')
    resizeBoardNode(db, text.id, 333, 177)
    const full = readTables(db).board_nodes as Record<string, unknown>[]
    const worldRows = readWorldTables(db, world.id).board_nodes as Record<string, unknown>[]
    expect(full.find((r) => r.id === text.id)).toMatchObject({ width: 333, height: 177 })
    expect(worldRows.find((r) => r.id === text.id)).toMatchObject({ width: 333, height: 177 })
    db.close()
  })

  it('textos novos do quadro existem em pt e en', () => {
    const pt = dictFor('pt-BR')
    const en = dictFor('en')
    for (const key of NEW_BOARD_KEYS) {
      expect(pt[key], `pt: ${key}`).toBeTruthy()
      expect(en[key], `en: ${key}`).toBeTruthy()
      expect(en[key]).not.toBe(pt[key])
    }
  })

  it('os códigos de erro novos existem em pt e en', () => {
    for (const code of NEW_ERROR_CODES) {
      expect(ptErrors[code], `pt: ${code}`).toBeTruthy()
      expect(enErrors[code], `en: ${code}`).toBeTruthy()
    }
  })
})
