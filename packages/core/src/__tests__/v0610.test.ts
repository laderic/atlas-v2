import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { LATEST_VERSION, ensure0610, ensure068, runMigrations } from '@atlas/core/db/migrations'
import {
  addBlankNode,
  addBoardEdge,
  addBoardNode,
  addBoardNodeEdge,
  addImageNode,
  createBoard,
  listBoardEdges,
  listBoardNodeEdges,
  listBoardNodes,
  removeBoard,
  removeBoardNode,
  removeBoardNodeEdge,
  restoreBoardNode,
  setTextNode,
} from '@atlas/core/services/boards'
import { BACKUP_TABLES, readTables, readWorldTables } from '@atlas/core/services/backup'
import { storeMedia } from '@atlas/core/services/media'
import { createCard, createWorld } from '@atlas/core/services/store'
import { dictFor } from '@atlas/core/locales'
import { enErrors, ptErrors } from '@atlas/core/locales/errors'

/**
 * 0.6.10 — o card em branco (e o texto e a imagem que nascem dele)
 * também tem ligações no quadro. Card com card continua relação de
 * verdade em `card_links`; as demais ligações vivem em
 * `board_node_edges` (migração v16), só no quadro.
 */

function openTestDb(): Database.Database {
  const db = new Database(':memory:')
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  runMigrations(db)
  // Igual ao openDatabase: ensure068 reconstrói board_nodes no formato
  // novo e ensure0610 garante a tabela das ligações dos nós novos.
  ensure068(db)
  ensure0610(db)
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

function cardLinks(db: Database.Database) {
  return db.prepare(`SELECT source_card_id, target_card_id, relation FROM card_links ORDER BY rowid`).all() as {
    source_card_id: string
    target_card_id: string
    relation: string
  }[]
}

const NEW_ERROR_CODES = [
  'errors.edge-card-card',
  'errors.edge-duplicada',
  'errors.edge-mesmo-no',
  'errors.edge-no-fora-do-quadro',
] as const

describe('0.6.10 — migração v16 (board_node_edges)', () => {
  it('a versão mais recente é 16 e a tabela nova existe', () => {
    const db = openTestDb()
    expect(LATEST_VERSION).toBe(16)
    const cols = db.pragma('table_info(board_node_edges)') as { name: string }[]
    expect(cols.map((c) => c.name)).toEqual(
      expect.arrayContaining(['id', 'board_id', 'from_node_id', 'to_node_id', 'label']),
    )
    db.close()
  })

  it('quadro antigo (nós e aresta card-card) abre sem perder nada', () => {
    const db = new Database(':memory:')
    db.pragma('journal_mode = WAL')
    db.pragma('foreign_keys = ON')
    runMigrations(db)
    ensure068(db)
    const { board, hero, city } = seed(db)
    const a = addBoardNode(db, { boardId: board.id, cardId: hero.id, x: 0, y: 0 })
    const b = addBoardNode(db, { boardId: board.id, cardId: city.id, x: 300, y: 0 })
    addBoardEdge(db, { boardId: board.id, sourceCardId: hero.id, targetCardId: city.id, label: 'conhece' })
    // Simula um banco da 0.6.9: sem a tabela nova.
    db.exec(`DROP TABLE board_node_edges`)
    ensure0610(db)
    ensure0610(db) // idempotente
    expect(listBoardNodes(db, board.id).map((n) => n.id)).toEqual([a.id, b.id])
    expect(listBoardEdges(db, board.id)).toHaveLength(1)
    expect(listBoardEdges(db, board.id)[0].label).toBe('conhece')
    expect(listBoardNodeEdges(db, board.id)).toEqual([])
    expect(cardLinks(db)).toHaveLength(1)
    db.close()
  })

  it('banco estilo v1 (sem tabelas de quadro) ganha a tabela nova sem quebrar', () => {
    const db = new Database(':memory:')
    db.pragma('journal_mode = WAL')
    db.pragma('foreign_keys = ON')
    // Como um banco antigo com user_version alto: as migrações rodam
    // antes de boards/board_nodes existirem.
    db.exec(`DROP TABLE IF EXISTS board_edges`)
    runMigrations(db)
    ensure068(db)
    ensure0610(db)
    const { board } = seed(db)
    const blank = addBlankNode(db, { boardId: board.id, x: 0, y: 0 })
    const text = setTextNode(db, addBlankNode(db, { boardId: board.id, x: 300, y: 0 }).id, 'Nota')
    const edge = addBoardNodeEdge(db, { boardId: board.id, fromNodeId: blank.id, toNodeId: text.id })
    expect(edge.fromNodeId).toBe(blank.id)
    expect(listBoardNodeEdges(db, board.id)).toHaveLength(1)
    db.close()
  })
})

describe('0.6.10 — ligações de em branco, texto e imagem', () => {
  it('liga em qualquer combinação, com rótulo, sem tocar em card_links', () => {
    const db = openTestDb()
    const { board, hero, image } = seed(db)
    const card = addBoardNode(db, { boardId: board.id, cardId: hero.id, x: 0, y: 0 })
    const blank = addBlankNode(db, { boardId: board.id, x: 300, y: 0 })
    const text = setTextNode(db, addBlankNode(db, { boardId: board.id, x: 0, y: 300 }).id, 'Anotação')
    const photo = addImageNode(db, { boardId: board.id, x: 300, y: 300, mediaId: image.id })

    const e1 = addBoardNodeEdge(db, { boardId: board.id, fromNodeId: blank.id, toNodeId: card.id, label: '  aponta para  ' })
    expect(e1).toMatchObject({ boardId: board.id, fromNodeId: blank.id, toNodeId: card.id, label: 'aponta para' })
    const e2 = addBoardNodeEdge(db, { boardId: board.id, fromNodeId: text.id, toNodeId: photo.id })
    expect(e2.label).toBeNull()
    const e3 = addBoardNodeEdge(db, { boardId: board.id, fromNodeId: card.id, toNodeId: text.id, label: 'nota' })
    expect(e3.fromNodeId).toBe(card.id)
    const e4 = addBoardNodeEdge(db, { boardId: board.id, fromNodeId: photo.id, toNodeId: blank.id })
    expect(e4.toNodeId).toBe(blank.id)

    expect(listBoardNodeEdges(db, board.id)).toHaveLength(4)
    // Nada disso vira relação de verdade nem aresta card-card.
    expect(cardLinks(db)).toEqual([])
    expect(listBoardEdges(db, board.id)).toEqual([])
    db.close()
  })

  it('o nó que vira texto/foto depois mantém as ligações (mesmo id)', () => {
    const db = openTestDb()
    const { board, hero } = seed(db)
    const card = addBoardNode(db, { boardId: board.id, cardId: hero.id, x: 0, y: 0 })
    const blank = addBlankNode(db, { boardId: board.id, x: 300, y: 0 })
    addBoardNodeEdge(db, { boardId: board.id, fromNodeId: blank.id, toNodeId: card.id })
    setTextNode(db, blank.id, 'Virou texto')
    expect(listBoardNodeEdges(db, board.id)).toHaveLength(1)
    db.close()
  })

  it('recusa nó consigo mesmo, duplicada no mesmo sentido e nó de outro quadro', () => {
    const db = openTestDb()
    const { world, board, hero } = seed(db)
    const otherBoard = createBoard(db, { worldId: world.id, name: 'Outro quadro' })
    const card = addBoardNode(db, { boardId: board.id, cardId: hero.id, x: 0, y: 0 })
    const blank = addBlankNode(db, { boardId: board.id, x: 300, y: 0 })
    const foreign = addBlankNode(db, { boardId: otherBoard.id, x: 0, y: 0 })

    expect(() => addBoardNodeEdge(db, { boardId: board.id, fromNodeId: blank.id, toNodeId: blank.id })).toThrow(/edge-mesmo-no/)
    expect(() => addBoardNodeEdge(db, { boardId: board.id, fromNodeId: blank.id, toNodeId: foreign.id })).toThrow(/edge-no-fora-do-quadro/)
    expect(() => addBoardNodeEdge(db, { boardId: board.id, fromNodeId: blank.id, toNodeId: 'nao-existe' })).toThrow(/edge-no-fora-do-quadro/)
    expect(() => addBoardNodeEdge(db, { boardId: 'nao-existe', fromNodeId: blank.id, toNodeId: card.id })).toThrow(/board-not-found/)

    addBoardNodeEdge(db, { boardId: board.id, fromNodeId: blank.id, toNodeId: card.id })
    expect(() => addBoardNodeEdge(db, { boardId: board.id, fromNodeId: blank.id, toNodeId: card.id })).toThrow(/edge-duplicada/)
    // O sentido contrário é outra ligação — pode.
    const reverse = addBoardNodeEdge(db, { boardId: board.id, fromNodeId: card.id, toNodeId: blank.id })
    expect(reverse.fromNodeId).toBe(card.id)
    expect(listBoardNodeEdges(db, board.id)).toHaveLength(2)
    db.close()
  })

  it('card com card não entra na tabela nova — continua relação de verdade', () => {
    const db = openTestDb()
    const { board, hero, city } = seed(db)
    const a = addBoardNode(db, { boardId: board.id, cardId: hero.id, x: 0, y: 0 })
    const b = addBoardNode(db, { boardId: board.id, cardId: city.id, x: 300, y: 0 })
    expect(() => addBoardNodeEdge(db, { boardId: board.id, fromNodeId: a.id, toNodeId: b.id })).toThrow(/edge-card-card/)

    const edge = addBoardEdge(db, { boardId: board.id, sourceCardId: hero.id, targetCardId: city.id, label: 'mora em' })
    expect(edge.label).toBe('mora em')
    expect(cardLinks(db)).toEqual([{ source_card_id: hero.id, target_card_id: city.id, relation: 'board' }])
    expect(listBoardNodeEdges(db, board.id)).toEqual([])
    // Duplicada card-card no mesmo sentido também é recusada com código.
    expect(() => addBoardEdge(db, { boardId: board.id, sourceCardId: hero.id, targetCardId: city.id })).toThrow(/edge-duplicada/)
    db.close()
  })
})

describe('0.6.10 — apagar nó/ligação e desfazer', () => {
  it('apagar um nó apaga as ligações dele junto (dos dois sentidos)', () => {
    const db = openTestDb()
    const { board, hero, image } = seed(db)
    const card = addBoardNode(db, { boardId: board.id, cardId: hero.id, x: 0, y: 0 })
    const text = setTextNode(db, addBlankNode(db, { boardId: board.id, x: 300, y: 0 }).id, 'Nota')
    const photo = addImageNode(db, { boardId: board.id, x: 0, y: 300, mediaId: image.id })
    addBoardNodeEdge(db, { boardId: board.id, fromNodeId: text.id, toNodeId: card.id })
    addBoardNodeEdge(db, { boardId: board.id, fromNodeId: photo.id, toNodeId: text.id })
    addBoardNodeEdge(db, { boardId: board.id, fromNodeId: photo.id, toNodeId: card.id })
    expect(listBoardNodeEdges(db, board.id)).toHaveLength(3)

    removeBoardNode(db, text.id)
    const rest = listBoardNodeEdges(db, board.id)
    expect(rest).toHaveLength(1)
    expect(rest[0]).toMatchObject({ fromNodeId: photo.id, toNodeId: card.id })

    // Apagar o card também leva a ligação do quadro dele.
    removeBoardNode(db, card.id)
    expect(listBoardNodeEdges(db, board.id)).toEqual([])
    db.close()
  })

  it('apagar a ligação não apaga os nós; restaurar nó + religar funciona (Ctrl+Z)', () => {
    const db = openTestDb()
    const { board, hero } = seed(db)
    const card = addBoardNode(db, { boardId: board.id, cardId: hero.id, x: 0, y: 0 })
    const text = setTextNode(db, addBlankNode(db, { boardId: board.id, x: 300, y: 0 }).id, 'Nota')
    const edge = addBoardNodeEdge(db, { boardId: board.id, fromNodeId: text.id, toNodeId: card.id, label: 'sobre' })
    removeBoardNodeEdge(db, edge.id)
    expect(listBoardNodeEdges(db, board.id)).toEqual([])
    expect(listBoardNodes(db, board.id)).toHaveLength(2)

    // Ctrl+Z de apagar o nó: restoreNode (mesmo id) + recriar a ligação.
    const again = addBoardNodeEdge(db, { boardId: board.id, fromNodeId: text.id, toNodeId: card.id, label: 'sobre' })
    removeBoardNode(db, text.id)
    expect(listBoardNodeEdges(db, board.id)).toEqual([])
    restoreBoardNode(db, text)
    const restored = addBoardNodeEdge(db, {
      boardId: board.id,
      fromNodeId: again.fromNodeId,
      toNodeId: again.toNodeId,
      label: again.label,
    })
    expect(restored.label).toBe('sobre')
    expect(listBoardNodeEdges(db, board.id)).toHaveLength(1)
    db.close()
  })

  it('apagar o quadro apaga as ligações novas e os links board, sem tocar em menções', () => {
    const db = openTestDb()
    const { board, hero, city } = seed(db)
    const a = addBoardNode(db, { boardId: board.id, cardId: hero.id, x: 0, y: 0 })
    addBoardNode(db, { boardId: board.id, cardId: city.id, x: 300, y: 0 })
    const blank = addBlankNode(db, { boardId: board.id, x: 0, y: 300 })
    addBoardEdge(db, { boardId: board.id, sourceCardId: hero.id, targetCardId: city.id })
    addBoardNodeEdge(db, { boardId: board.id, fromNodeId: blank.id, toNodeId: a.id })
    db.prepare(`INSERT INTO card_links (source_card_id, target_card_id, relation) VALUES (?, ?, 'mention')`).run(city.id, hero.id)

    removeBoard(db, board.id)
    expect(listBoardNodeEdges(db, board.id)).toEqual([])
    expect(cardLinks(db)).toEqual([{ source_card_id: city.id, target_card_id: hero.id, relation: 'mention' }])
    db.close()
  })
})

describe('0.6.10 — backup e traduções', () => {
  it('a tabela nova entra no backup completo e no save do mundo', () => {
    const db = openTestDb()
    const { world, board, hero } = seed(db)
    const card = addBoardNode(db, { boardId: board.id, cardId: hero.id, x: 0, y: 0 })
    const blank = addBlankNode(db, { boardId: board.id, x: 300, y: 0 })
    addBoardNodeEdge(db, { boardId: board.id, fromNodeId: blank.id, toNodeId: card.id, label: 'liga' })
    expect(BACKUP_TABLES).toContain('board_node_edges')
    expect(readTables(db).board_node_edges).toHaveLength(1)
    expect(readWorldTables(db, world.id).board_node_edges).toHaveLength(1)
    db.close()
  })

  it('textos do modo Ligar falam de item (não só card) em pt e en', () => {
    const pt = dictFor('pt-BR')
    const en = dictFor('en')
    for (const key of ['board.linkingFirst', 'board.linkingSecond', 'board.linkToOther'] as const) {
      expect(pt[key], `pt: ${key}`).toBeTruthy()
      expect(en[key], `en: ${key}`).toBeTruthy()
      expect(en[key]).not.toBe(pt[key])
    }
    expect(pt['board.linkToOther']).toContain('item')
    expect(en['board.linkToOther']).toContain('item')
  })

  it('os códigos de erro novos existem em pt e en', () => {
    for (const code of NEW_ERROR_CODES) {
      expect(ptErrors[code], `pt: ${code}`).toBeTruthy()
      expect(enErrors[code], `en: ${code}`).toBeTruthy()
    }
  })
})
