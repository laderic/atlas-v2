import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { LATEST_VERSION, ensure068, runMigrations } from '@atlas/core/db/migrations'
import {
  addBlankNode,
  addBoardEdge,
  addBoardNode,
  addImageNode,
  createBoard,
  getBoardNode,
  listBoardEdges,
  listBoardNodes,
  moveBoardNode,
  removeBoardNode,
  restoreBoardNode,
  setImageNode,
  setTextNode,
} from '@atlas/core/services/boards'
import { storeMedia } from '@atlas/core/services/media'
import { createCard, createWorld } from '@atlas/core/services/store'
import { dictFor } from '@atlas/core/locales'
import { enErrors, ptErrors } from '@atlas/core/locales/errors'

/**
 * 0.6.8 — card em branco no quadro: vira texto (dois cliques) ou foto
 * (arrastar uma imagem da biblioteca). Migração dos nós antigos para
 * `kind: 'card'`, serviços dos novos nós e paridade das traduções.
 */

function openTestDb(): Database.Database {
  const db = new Database(':memory:')
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  runMigrations(db)
  // runMigrations cria board_nodes no esquema antigo (v4, sem kind);
  // ensure068 reconstrói no esquema novo — igual ao openDatabase.
  ensure068(db)
  return db
}

function seed(db: Database.Database) {
  const dataDir = mkdtempSync(join(tmpdir(), 'atlas-data-'))
  const world = createWorld(db, { name: 'Mundo Teste' })
  const otherWorld = createWorld(db, { name: 'Outro Mundo' })
  const hero = createCard(db, { worldId: world.id, title: 'Herói' })
  const city = createCard(db, { worldId: world.id, title: 'Cidade' })
  const board = createBoard(db, { worldId: world.id, name: 'Quadro' })
  const image = storeMedia(db, join(dataDir, 'media'), {
    worldId: world.id,
    buffer: Buffer.from('foto-falsa'),
    name: 'foto.png',
    type: 'image/png',
  })
  const otherImage = storeMedia(db, join(dataDir, 'media'), {
    worldId: otherWorld.id,
    buffer: Buffer.from('outra-foto-falsa'),
    name: 'outra.png',
    type: 'image/png',
  })
  return { world, otherWorld, hero, city, board, image, otherImage }
}

/** Chaves novas do quadro (0.6.8) — têm que existir em pt e en. */
const NEW_BOARD_KEYS = [
  'board.addBlank',
  'board.blank.hint',
  'board.blank.write',
  'board.blank.addPhoto',
  'board.blank.title',
  'board.text.title',
  'board.text.placeholder',
  'board.text.edit',
  'board.image.title',
  'board.image.changePhoto',
  'board.image.missing',
  'board.media.title',
  'board.media.empty',
  'board.media.pickTitle',
  'board.blank.addError',
  'board.text.setError',
  'board.image.addError',
  'board.image.setError',
] as const

const NEW_ERROR_CODES = [
  'errors.node-media-outro-mundo',
  'errors.node-nao-e-imagem',
  'errors.node-nao-e-texto',
] as const

describe('0.6.8 — migração dos nós antigos do quadro', () => {
  it('a versão mais recente é 15', () => {
    expect(LATEST_VERSION).toBe(15)
  })

  it('nós antigos (sem kind) viram kind card e não perdem nada', () => {
    const db = new Database(':memory:')
    db.pragma('journal_mode = WAL')
    db.pragma('foreign_keys = ON')
    runMigrations(db)
    const world = createWorld(db, { name: 'Mundo Antigo' })
    const card = createCard(db, { worldId: world.id, title: 'Antigo' })
    const board = createBoard(db, { worldId: world.id, name: 'Quadro Antigo' })
    // Simula o esquema da 0.6.7: board_nodes sem kind/text/media_id.
    const cols = db.pragma('table_info(board_nodes)') as { name: string }[]
    expect(cols.map((c) => c.name)).not.toContain('kind')
    db.prepare(`INSERT INTO board_nodes (id, board_id, card_id, x, y) VALUES (?, ?, ?, ?, ?)`).run(
      'node-antigo',
      board.id,
      card.id,
      120,
      80,
    )
    ensure068(db)
    const nodes = listBoardNodes(db, board.id)
    expect(nodes).toHaveLength(1)
    expect(nodes[0]).toMatchObject({ id: 'node-antigo', boardId: board.id, cardId: card.id, kind: 'card', x: 120, y: 80 })
    // A tabela nova tem as colunas novas, e rodar de novo não muda nada.
    const after = db.pragma('table_info(board_nodes)') as { name: string }[]
    expect(after.map((c) => c.name)).toEqual(expect.arrayContaining(['kind', 'text', 'media_id']))
    ensure068(db)
    expect(listBoardNodes(db, board.id)).toHaveLength(1)
    db.close()
  })

  it('banco estilo v1 (sem board_nodes) abre e ganha a tabela nova', () => {
    const db = new Database(':memory:')
    db.pragma('journal_mode = WAL')
    db.pragma('foreign_keys = ON')
    runMigrations(db)
    db.exec(`DROP TABLE IF EXISTS board_nodes`)
    ensure068(db)
    const { board } = seed(db)
    const blank = addBlankNode(db, { boardId: board.id, x: 10, y: 10 })
    expect(blank.kind).toBe('blank')
    db.close()
  })
})

describe('0.6.8 — card em branco vira texto', () => {
  it('cria em branco, vira texto com dois cliques, texto vazio volta a em branco', () => {
    const db = openTestDb()
    const { board } = seed(db)
    const blank = addBlankNode(db, { boardId: board.id, x: 100, y: 50 })
    expect(blank).toMatchObject({ kind: 'blank', cardId: null, text: null, mediaId: null, x: 100, y: 50 })
    const text = setTextNode(db, blank.id, '  A taverna fica na praça. ')
    expect(text).toMatchObject({ id: blank.id, kind: 'text', text: 'A taverna fica na praça.' })
    // Editar o texto de novo funciona; apagar o texto volta a em branco.
    const edited = setTextNode(db, blank.id, 'A taverna fica na praça, perto do porto.')
    expect(edited.text).toBe('A taverna fica na praça, perto do porto.')
    const backToBlank = setTextNode(db, blank.id, '   ')
    expect(backToBlank).toMatchObject({ kind: 'blank', text: null })
    expect(listBoardNodes(db, board.id)).toHaveLength(1)
    db.close()
  })

  it('nó de card e nó de imagem não aceitam texto', () => {
    const db = openTestDb()
    const { board, hero, image } = seed(db)
    const cardNode = addBoardNode(db, { boardId: board.id, cardId: hero.id, x: 0, y: 0 })
    expect(() => setTextNode(db, cardNode.id, 'oi')).toThrow(/node-nao-e-texto/)
    const imageNode = addImageNode(db, { boardId: board.id, x: 10, y: 10, mediaId: image.id })
    expect(() => setTextNode(db, imageNode.id, 'oi')).toThrow(/node-nao-e-texto/)
    expect(() => setTextNode(db, 'nao-existe', 'oi')).toThrow(/node-not-found/)
    db.close()
  })
})

describe('0.6.8 — card em branco vira foto', () => {
  it('cria nó de imagem direto e troca a foto de um em branco', () => {
    const db = openTestDb()
    const { board, image } = seed(db)
    const node = addImageNode(db, { boardId: board.id, x: 200, y: 100, mediaId: image.id })
    expect(node).toMatchObject({ kind: 'image', cardId: null, mediaId: image.id, x: 200, y: 100 })
    const blank = addBlankNode(db, { boardId: board.id, x: 0, y: 0 })
    const turned = setImageNode(db, blank.id, image.id)
    expect(turned).toMatchObject({ id: blank.id, kind: 'image', mediaId: image.id })
    // Trocar a foto de um nó de imagem funciona.
    const again = setImageNode(db, blank.id, image.id)
    expect(again.kind).toBe('image')
    db.close()
  })

  it('recusa imagem de outro mundo, mídia inexistente e nó de card', () => {
    const db = openTestDb()
    const { board, hero, image, otherImage } = seed(db)
    const blank = addBlankNode(db, { boardId: board.id, x: 0, y: 0 })
    expect(() => setImageNode(db, blank.id, otherImage.id)).toThrow(/node-media-outro-mundo/)
    expect(() => addImageNode(db, { boardId: board.id, x: 0, y: 0, mediaId: 'nao-existe' })).toThrow(/media-not-found/)
    expect(() => addImageNode(db, { boardId: board.id, x: 0, y: 0, mediaId: otherImage.id })).toThrow(/node-media-outro-mundo/)
    const cardNode = addBoardNode(db, { boardId: board.id, cardId: hero.id, x: 50, y: 50 })
    expect(() => setImageNode(db, cardNode.id, image.id)).toThrow(/node-nao-e-imagem/)
    expect(() => setImageNode(db, 'nao-existe', image.id)).toThrow(/node-not-found/)
    db.close()
  })
})

describe('0.6.8 — mover, apagar e desfazer nós de texto e imagem', () => {
  it('texto e imagem movem como os cards e persistem ao reler', () => {
    const db = openTestDb()
    const { board, image } = seed(db)
    const text = setTextNode(db, addBlankNode(db, { boardId: board.id, x: 0, y: 0 }).id, 'Nota')
    const photo = addImageNode(db, { boardId: board.id, x: 10, y: 10, mediaId: image.id })
    const movedText = moveBoardNode(db, text.id, 300, 250)
    expect(movedText).toMatchObject({ id: text.id, kind: 'text', x: 300, y: 250 })
    const movedPhoto = moveBoardNode(db, photo.id, 400, 350)
    expect(movedPhoto).toMatchObject({ id: photo.id, kind: 'image', x: 400, y: 350 })
    const nodes = listBoardNodes(db, board.id)
    expect(nodes.find((n) => n.id === text.id)).toMatchObject({ kind: 'text', text: 'Nota', x: 300, y: 250 })
    expect(nodes.find((n) => n.id === photo.id)).toMatchObject({ kind: 'image', mediaId: image.id, x: 400, y: 350 })
    db.close()
  })

  it('apagar texto ou imagem não toca nas ligações entre cards', () => {
    const db = openTestDb()
    const { board, hero, city } = seed(db)
    const a = addBoardNode(db, { boardId: board.id, cardId: hero.id, x: 0, y: 0 })
    const b = addBoardNode(db, { boardId: board.id, cardId: city.id, x: 200, y: 0 })
    const edge = addBoardEdge(db, { boardId: board.id, sourceCardId: hero.id, targetCardId: city.id, label: 'mora em' })
    expect(edge.label).toBe('mora em')
    const text = setTextNode(db, addBlankNode(db, { boardId: board.id, x: 50, y: 50 }).id, 'Anotação')
    removeBoardNode(db, text.id)
    expect(getBoardNode(db, text.id)).toBeNull()
    expect(listBoardEdges(db, board.id)).toHaveLength(1)
    // Apagar um card apaga as ligações dele (comportamento de sempre).
    removeBoardNode(db, a.id)
    expect(listBoardEdges(db, board.id)).toHaveLength(0)
    expect(listBoardNodes(db, board.id).map((n) => n.id)).toEqual([b.id])
    db.close()
  })

  it('restaurar traz o nó de texto de volta com o mesmo id e texto (Ctrl+Z)', () => {
    const db = openTestDb()
    const { board } = seed(db)
    const text = setTextNode(db, addBlankNode(db, { boardId: board.id, x: 10, y: 20 }).id, 'Restaurar isto')
    removeBoardNode(db, text.id)
    expect(getBoardNode(db, text.id)).toBeNull()
    const restored = restoreBoardNode(db, text)
    expect(restored).toMatchObject({ id: text.id, kind: 'text', text: 'Restaurar isto', x: 10, y: 20 })
    expect(getBoardNode(db, text.id)).toMatchObject({ kind: 'text', text: 'Restaurar isto' })
    db.close()
  })
})

describe('0.6.8 — traduções novas do quadro', () => {
  it('todas as chaves novas existem em pt e en, com texto', () => {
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
