import Database from 'better-sqlite3'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { initializeDatabase } from '@atlas/core/db/initialize'
import { LATEST_VERSION, ensure0652 } from '@atlas/core/db/migrations'
import { translate } from '@atlas/core/locales'
import {
  createCustomBoard,
  createCustomBoardColumn,
  listCustomBoards,
  moveCardInCustomBoard,
  moveCustomBoardColumn,
  removeCustomBoard,
  removeCustomBoardColumn,
  renameCustomBoard,
  renameCustomBoardColumn,
} from '@atlas/core/services/cardBoards'
import { groupCardsForCustomBoard } from '@atlas/core/services/cardViews'
import { createCard, createWorld, getCard, listCards, updateCard } from '@atlas/core/services/store'
import {
  BACKUP_TABLES,
  buildPlayerWorldManifest,
  buildWorldManifest,
  importWorldManifest,
  readTables,
} from '@atlas/core/services/worldTransfer'

/**
 * 0.6.52 — quadros livres dos cards (pedido do laderic: "na parte de
 * quadros deixe que possa criar quadros novos na parte de cards, aí a
 * pessoa pode organizar em quadros que ela quer"): vários quadros por
 * mundo com nome e colunas próprios ao lado dos automáticos
 * (Canon/Rascunho e propriedade de escolha), arrastar salvando a
 * posição naquele quadro, mesmo card em quadros diferentes, entrada
 * "Sem coluna", apagar quadro/coluna sem apagar card, modo jogador
 * só leitura e sem segredo, migração v32 idempotente com banco
 * antigo, save/backup carregando e save antigo importando.
 */

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const PLAYER = { playerMode: true }

function openTestDb() {
  const db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  initializeDatabase(db)
  return db
}

function worldWithCards() {
  const db = openTestDb()
  const world = createWorld(db, { name: 'Starm' })
  const ana = createCard(db, { worldId: world.id, title: 'Ana Prado' })
  const borin = createCard(db, { worldId: world.id, title: 'Borin' })
  const covil = createCard(db, { worldId: world.id, title: 'Covil do vilão' })
  updateCard(db, covil.id, { secret: true })
  return { db, world, ana, borin, covil }
}

describe('0.6.52 — quadros livres: criar, colunas e arrastar', () => {
  it('cria vários quadros com colunas próprias e renomeia os dois', () => {
    const { db, world } = worldWithCards()
    let data = createCustomBoard(db, world.id, 'Arcos da história')
    data = createCustomBoard(db, world.id, 'Mortos e vivos')
    expect(data.boards.map((b) => b.name)).toEqual(['Arcos da história', 'Mortos e vivos'])
    const arcos = data.boards[0]
    data = createCustomBoardColumn(db, arcos.id, 'Começo')
    data = createCustomBoardColumn(db, arcos.id, 'Clímax')
    expect(data.columns.map((c) => c.name)).toEqual(['Começo', 'Clímax'])
    data = renameCustomBoard(db, arcos.id, 'Arcos')
    data = renameCustomBoardColumn(db, data.columns[1].id, 'Final')
    expect(data.boards[0].name).toBe('Arcos')
    expect(data.columns.map((c) => c.name)).toEqual(['Começo', 'Final'])
    // Nome vazio é recusado nos dois.
    expect(() => createCustomBoard(db, world.id, '  ')).toThrow('card-board-name-required')
    expect(() => createCustomBoardColumn(db, arcos.id, '')).toThrow('card-board-column-name-required')
    expect(() => renameCustomBoard(db, 'nada', 'X')).toThrow('card-board-not-found')
    expect(() => renameCustomBoardColumn(db, 'nada', 'X')).toThrow('card-board-column-not-found')
  })

  it('arrastar salva a posição naquele quadro; mesmo card em dois quadros', () => {
    const { db, world, ana, borin } = worldWithCards()
    let data = createCustomBoard(db, world.id, 'Arcos da história')
    const arcos = data.boards[0]
    data = createCustomBoardColumn(db, arcos.id, 'Começo')
    data = createCustomBoardColumn(db, arcos.id, 'Clímax')
    const [comeco, climax] = data.columns
    data = createCustomBoard(db, world.id, 'Mortos e vivos')
    const mortos = data.boards[1]
    data = createCustomBoardColumn(db, mortos.id, 'Vivos')
    const vivos = data.columns.find((c) => c.boardId === mortos.id)!

    data = moveCardInCustomBoard(db, arcos.id, ana.id, comeco.id)
    data = moveCardInCustomBoard(db, mortos.id, ana.id, vivos.id)
    // Ana está nos dois quadros, em colunas diferentes.
    expect(data.placements).toHaveLength(2)
    expect(data.placements.find((p) => p.boardId === arcos.id)?.columnId).toBe(comeco.id)
    expect(data.placements.find((p) => p.boardId === mortos.id)?.columnId).toBe(vivos.id)

    // Arrastar de novo troca a coluna sem duplicar a posição.
    data = moveCardInCustomBoard(db, arcos.id, ana.id, climax.id)
    expect(data.placements.filter((p) => p.boardId === arcos.id)).toHaveLength(1)
    expect(data.placements.find((p) => p.boardId === arcos.id)?.columnId).toBe(climax.id)

    // "Sem coluna" tira a posição só daquele quadro.
    data = moveCardInCustomBoard(db, arcos.id, ana.id, null)
    expect(data.placements.filter((p) => p.boardId === arcos.id)).toHaveLength(0)
    expect(data.placements.filter((p) => p.boardId === mortos.id)).toHaveLength(1)

    // Card de outro mundo e coluna de outro quadro são recusados.
    const outro = createWorld(db, { name: 'Outro' })
    const estranho = createCard(db, { worldId: outro.id, title: 'Estranho' })
    expect(() => moveCardInCustomBoard(db, arcos.id, estranho.id, comeco.id)).toThrow('card-not-found')
    expect(() => moveCardInCustomBoard(db, arcos.id, borin.id, vivos.id)).toThrow('card-board-column-not-found')
  })

  it('agrupamento: Sem coluna primeiro, ordem de chegada na coluna', () => {
    const { db, world, ana, borin, covil } = worldWithCards()
    let data = createCustomBoard(db, world.id, 'Arcos')
    const board = data.boards[0]
    data = createCustomBoardColumn(db, board.id, 'Começo')
    const comeco = data.columns[0]
    data = moveCardInCustomBoard(db, board.id, borin.id, comeco.id)
    data = moveCardInCustomBoard(db, board.id, ana.id, comeco.id)
    const cards = listCards(db, world.id)
    const grouped = groupCardsForCustomBoard(
      cards,
      data.columns.filter((c) => c.boardId === board.id),
      data.placements.filter((p) => p.boardId === board.id),
    )
    expect(grouped.map((c) => c.key)).toEqual(['', comeco.id])
    // Covil sem posição cai na entrada; na coluna vale a chegada.
    expect(grouped[0].cards.map((c) => c.title)).toEqual(['Covil do vilão'])
    expect(grouped[1].cards.map((c) => c.title)).toEqual(['Borin', 'Ana Prado'])
    void covil
  })

  it('reordenar coluna e apagar coluna/quadro sem apagar card', () => {
    const { db, world, ana } = worldWithCards()
    let data = createCustomBoard(db, world.id, 'Facções em guerra')
    const board = data.boards[0]
    data = createCustomBoardColumn(db, board.id, 'Aliados')
    data = createCustomBoardColumn(db, board.id, 'Inimigos')
    data = createCustomBoardColumn(db, board.id, 'Neutros')
    const [aliados, inimigos] = data.columns
    data = moveCustomBoardColumn(db, inimigos.id, 'left')
    expect(data.columns.map((c) => c.name)).toEqual(['Inimigos', 'Aliados', 'Neutros'])
    data = moveCustomBoardColumn(db, inimigos.id, 'left')
    expect(data.columns.map((c) => c.name)).toEqual(['Inimigos', 'Aliados', 'Neutros'])

    data = moveCardInCustomBoard(db, board.id, ana.id, aliados.id)
    data = removeCustomBoardColumn(db, aliados.id)
    expect(data.columns.map((c) => c.name)).toEqual(['Inimigos', 'Neutros'])
    expect(data.placements).toEqual([])
    expect(getCard(db, ana.id)?.title).toBe('Ana Prado')

    data = removeCustomBoard(db, board.id)
    expect(data.boards).toEqual([])
    expect(data.columns).toEqual([])
    expect(listCards(db, world.id)).toHaveLength(3)
  })
})

describe('0.6.52 — modo jogador, save e banco antigo', () => {
  it('modo jogador: posição de card secreto fora, nome limpo de trecho secreto', () => {
    const { db, world, ana, covil } = worldWithCards()
    let data = createCustomBoard(db, world.id, 'Arcos ||o vilão é o ferreiro||')
    const board = data.boards[0]
    data = createCustomBoardColumn(db, board.id, 'Final ||segredo||')
    const coluna = data.columns[0]
    moveCardInCustomBoard(db, board.id, ana.id, coluna.id)
    moveCardInCustomBoard(db, board.id, covil.id, coluna.id)

    const player = listCustomBoards(db, world.id, PLAYER)
    expect(player.boards[0].name).toBe('Arcos')
    expect(player.columns[0].name).toBe('Final')
    expect(player.placements.map((p) => p.cardId)).toEqual([ana.id])
    // No modo do mestre está tudo lá.
    expect(listCustomBoards(db, world.id).placements).toHaveLength(2)
  })

  it('save do mundo carrega quadros; cópia do jogador sem posição de segredo', () => {
    const { db, world, ana, covil } = worldWithCards()
    let data = createCustomBoard(db, world.id, 'Arcos da história')
    const board = data.boards[0]
    data = createCustomBoardColumn(db, board.id, 'Começo')
    const coluna = data.columns[0]
    moveCardInCustomBoard(db, board.id, ana.id, coluna.id)
    moveCardInCustomBoard(db, board.id, covil.id, coluna.id)

    for (const table of ['card_boards', 'card_board_columns', 'card_board_cards'] as const) {
      expect(BACKUP_TABLES).toContain(table)
    }
    const tables = readTables(db)
    expect(tables.card_boards).toHaveLength(1)
    expect(tables.card_board_cards).toHaveLength(2)

    const { manifest } = buildWorldManifest(db, world.id)
    const db2 = openTestDb()
    importWorldManifest(db2, manifest)
    const imported = listCustomBoards(db2, world.id)
    expect(imported.boards[0].name).toBe('Arcos da história')
    expect(imported.columns[0].name).toBe('Começo')
    expect(imported.placements).toHaveLength(2)

    const player = buildPlayerWorldManifest(db, world.id).manifest
    expect(player.tables.card_boards).toHaveLength(1)
    expect(player.tables.card_board_cards).toHaveLength(1)
    expect(JSON.stringify(player.tables.card_board_cards)).not.toContain(covil.id)
  })

  it('save antigo sem as tabelas importa com nenhum quadro livre', () => {
    const { db, world } = worldWithCards()
    const { manifest } = buildWorldManifest(db, world.id)
    const oldManifest = structuredClone(manifest)
    delete oldManifest.tables.card_boards
    delete oldManifest.tables.card_board_columns
    delete oldManifest.tables.card_board_cards
    const db2 = openTestDb()
    expect(() => importWorldManifest(db2, oldManifest)).not.toThrow()
    expect(listCustomBoards(db2, world.id).boards).toEqual([])
  })

  it('banco antigo com tabela de mesmo nome em formato velho não bloqueia salvar', () => {
    const db = new Database(':memory:')
    db.pragma('foreign_keys = ON')
    // Tabelas de outra época: sem colunas novas e com coluna extra
    // NOT NULL sem padrão (lições 0.6.40/0.6.43).
    db.exec(`CREATE TABLE card_boards (id TEXT PRIMARY KEY, legacy_code TEXT NOT NULL)`)
    db.exec(`CREATE TABLE card_board_columns (id TEXT PRIMARY KEY, legacy_code TEXT NOT NULL)`)
    db.exec(
      `CREATE TABLE card_board_cards (board_id TEXT NOT NULL, card_id TEXT NOT NULL, legacy_code TEXT NOT NULL)`,
    )
    initializeDatabase(db)
    const world = createWorld(db, { name: 'Mundo' })
    const ana = createCard(db, { worldId: world.id, title: 'Ana' })
    let data = createCustomBoard(db, world.id, 'Arcos')
    const board = data.boards[0]
    data = createCustomBoardColumn(db, board.id, 'Começo')
    data = moveCardInCustomBoard(db, board.id, ana.id, data.columns[0].id)
    expect(data.placements).toHaveLength(1)
    // Reabrir (ensure de novo) é idempotente e não perde nada.
    ensure0652(db)
    expect(listCustomBoards(db, world.id).placements).toHaveLength(1)
  })

  it('migração v32 e versão do pacote', () => {
    expect(LATEST_VERSION).toBe(32)
    const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf-8')) as { version: string }
    const lock = JSON.parse(readFileSync(join(ROOT, 'package-lock.json'), 'utf-8')) as {
      version: string
      packages: Record<string, { version: string }>
    }
    expect(pkg.version).toBe('0.6.53')
    expect(lock.version).toBe('0.6.53')
    expect(lock.packages[''].version).toBe('0.6.53')
  })

  it('textos pt/en dos quadros livres e tutorial atualizado', () => {
    expect(translate('pt-BR', 'cards.view.board.new')).toBe('+ Novo quadro')
    expect(translate('en', 'cards.view.board.new')).toBe('+ New board')
    expect(translate('pt-BR', 'cards.view.board.noColumn')).toBe('Sem coluna')
    expect(translate('en', 'cards.view.board.noColumn')).toBe('No column')
    expect(translate('pt-BR', 'tutorial.step.3.text')).toContain('quadros seus')
    expect(translate('en', 'tutorial.step.3.text')).toContain('your own boards')
  })
})
