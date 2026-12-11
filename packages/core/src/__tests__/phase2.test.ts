import AdmZip from 'adm-zip'
import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ensure068, runMigrations } from '@atlas/core/db/migrations'
import { exportWorldZip, importSaveZip, verifyBackupZip } from '@atlas/core/services/backup'
import { addBoardEdge, addBoardNode, createBoard, ensureBoard, listBoardEdges, listBoardNodes, moveBoardNode, removeBoardEdge, removeBoardNode } from '@atlas/core/services/boards'
import { addMapPin, addMapStamp, createMap, listMapPins, listMapStamps, listMaps, moveMapPin, removeMap, updateMapStamp } from '@atlas/core/services/maps'
import { storeMedia } from '@atlas/core/services/media'
import { createCard, createWorld, listCards } from '@atlas/core/services/store'

function openTestDb(): Database.Database {
  const db = new Database(':memory:')
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  runMigrations(db)
  // runMigrations cria board_nodes no esquema antigo (v4, sem kind);
  // ensure068 reconstrói no esquema novo — igual ao openDatabase (0.6.8).
  ensure068(db)
  return db
}

function seedWorld(db: Database.Database, dataDir: string) {
  const world = createWorld(db, { name: 'Mundo Teste' })
  const hero = createCard(db, { worldId: world.id, title: 'Herói' })
  const city = createCard(db, { worldId: world.id, title: 'Cidade' })
  const media = storeMedia(db, join(dataDir, 'media'), { worldId: world.id, buffer: Buffer.from('mapa-falso'), name: 'mapa.png', type: 'image/png' })
  return { world, hero, city, media }
}

describe('mapas (Fase 2, 0.3.0)', () => {
  it('cria mapa de imagem com fundo e mapa desenhado em pergaminho', () => {
    const db = openTestDb()
    const dataDir = mkdtempSync(join(tmpdir(), 'atlas-data-'))
    const { world, media } = seedWorld(db, dataDir)
    const img = createMap(db, { worldId: world.id, name: 'Mapa do Reino', kind: 'image', backgroundMediaId: media.id })
    expect(img.kind).toBe('image')
    expect(img.backgroundMediaId).toBe(media.id)
    const drawn = createMap(db, { worldId: world.id, name: 'Mapa desenhado', kind: 'drawn' })
    expect(drawn.kind).toBe('drawn')
    expect(drawn.width).toBe(1600)
    expect(drawn.height).toBe(1200)
    expect(listMaps(db, world.id)).toHaveLength(2)
    // Mapa de imagem sem fundo e desenhado com fundo são recusados.
    expect(() => createMap(db, { worldId: world.id, name: 'Sem fundo', kind: 'image' })).toThrow(/map-background-required/)
    expect(() => createMap(db, { worldId: world.id, name: 'Errado', kind: 'drawn', backgroundMediaId: media.id })).toThrow(/map-drawn-no-background/)
    db.close()
  })

  it('pin liga o card ao mapa; clicar no pin abre o card; mover não duplica', () => {
    const db = openTestDb()
    const dataDir = mkdtempSync(join(tmpdir(), 'atlas-data-'))
    const { world, hero, media } = seedWorld(db, dataDir)
    const map = createMap(db, { worldId: world.id, name: 'Mapa', kind: 'image', backgroundMediaId: media.id })
    const pin = addMapPin(db, { mapId: map.id, cardId: hero.id, x: 0.5, y: 0.25 })
    expect(pin.cardId).toBe(hero.id)
    // Colocar o mesmo card de novo move o pin em vez de duplicar.
    const moved = addMapPin(db, { mapId: map.id, cardId: hero.id, x: 0.1, y: 0.9 })
    expect(moved.id).toBe(pin.id)
    expect(listMapPins(db, map.id)).toHaveLength(1)
    expect(listMapPins(db, map.id)[0].x).toBe(0.1)
    const moved2 = moveMapPin(db, pin.id, 0.3, 0.3)
    expect(moved2.x).toBe(0.3)
    // Posição fora do mapa e card de outro mundo são recusados.
    expect(() => addMapPin(db, { mapId: map.id, cardId: hero.id, x: 1.5, y: 0.5 })).toThrow(/fora-do-mapa/)
    const other = createWorld(db, { name: 'Outro' })
    const foreign = createCard(db, { worldId: other.id, title: 'Estrangeiro' })
    expect(() => addMapPin(db, { mapId: map.id, cardId: foreign.id, x: 0.5, y: 0.5 })).toThrow(/outro-mundo/)
    db.close()
  })

  it('carimbos só vão em mapa desenhado, com asset, escala e rotação validados', () => {
    const db = openTestDb()
    const dataDir = mkdtempSync(join(tmpdir(), 'atlas-data-'))
    const { world, media } = seedWorld(db, dataDir)
    const img = createMap(db, { worldId: world.id, name: 'Imagem', kind: 'image', backgroundMediaId: media.id })
    expect(() => addMapStamp(db, { mapId: img.id, asset: 'montanhas/montanha-rochosa', x: 0.5, y: 0.5 })).toThrow(/somente-desenhado/)
    const drawn = createMap(db, { worldId: world.id, name: 'Desenhado', kind: 'drawn' })
    const stamp = addMapStamp(db, { mapId: drawn.id, asset: 'montanhas/montanha-rochosa', x: 0.4, y: 0.6, scale: 1.5, rotation: 30 })
    expect(stamp.scale).toBe(1.5)
    expect(stamp.rotation).toBe(30)
    expect(listMapStamps(db, drawn.id)).toHaveLength(1)
    expect(() => addMapStamp(db, { mapId: drawn.id, asset: 'inkarnate/montanha', x: 0.5, y: 0.5 })).toThrow(/asset-invalido/)
    expect(() => addMapStamp(db, { mapId: drawn.id, asset: 'montanhas/x', x: 0.5, y: 0.5, scale: 0 })).toThrow(/scale-invalida/)
    const updated = updateMapStamp(db, stamp.id, { rotation: -45, scale: 2 })
    expect(updated.rotation).toBe(-45)
    // Excluir o mapa apaga pins e carimbos junto.
    removeMap(db, drawn.id)
    expect(listMapStamps(db, drawn.id)).toHaveLength(0)
    db.close()
  })
})

describe('quadros (Fase 2, 0.3.0)', () => {
  it('ensureBoard cria o quadro padrão do mundo; nó não duplica o card', () => {
    const db = openTestDb()
    const dataDir = mkdtempSync(join(tmpdir(), 'atlas-data-'))
    const { world, hero } = seedWorld(db, dataDir)
    const board = ensureBoard(db, world.id)
    expect(board.name).toBe('Quadro')
    expect(ensureBoard(db, world.id).id).toBe(board.id)
    const node = addBoardNode(db, { boardId: board.id, cardId: hero.id, x: 100, y: 200 })
    expect(node.x).toBe(100)
    const again = addBoardNode(db, { boardId: board.id, cardId: hero.id, x: 300, y: 400 })
    expect(again.id).toBe(node.id)
    expect(listBoardNodes(db, board.id)).toHaveLength(1)
    expect(moveBoardNode(db, node.id, 150, 250).x).toBe(150)
    db.close()
  })

  it('aresta cria relação real em card_links; apagar a aresta apaga o link', () => {
    const db = openTestDb()
    const dataDir = mkdtempSync(join(tmpdir(), 'atlas-data-'))
    const { world, hero, city } = seedWorld(db, dataDir)
    const board = createBoard(db, { worldId: world.id, name: 'Relações' })
    addBoardNode(db, { boardId: board.id, cardId: hero.id, x: 0, y: 0 })
    addBoardNode(db, { boardId: board.id, cardId: city.id, x: 200, y: 0 })
    const edge = addBoardEdge(db, { boardId: board.id, sourceCardId: hero.id, targetCardId: city.id, label: 'mora em' })
    expect(edge.label).toBe('mora em')
    expect(listBoardEdges(db, board.id)).toHaveLength(1)
    // A relação existe de verdade no banco (não é só um desenho).
    const link = db.prepare(`SELECT * FROM card_links WHERE source_card_id = ? AND target_card_id = ? AND relation = 'board'`).get(hero.id, city.id)
    expect(link).toBeTruthy()
    removeBoardEdge(db, edge.id)
    expect(listBoardEdges(db, board.id)).toHaveLength(0)
    const gone = db.prepare(`SELECT * FROM card_links WHERE source_card_id = ? AND target_card_id = ? AND relation = 'board'`).get(hero.id, city.id)
    expect(gone).toBeUndefined()
    // Ligar card a si mesmo e ligar card fora do quadro são recusados.
    expect(() => addBoardEdge(db, { boardId: board.id, sourceCardId: hero.id, targetCardId: hero.id })).toThrow(/mesmo-card/)
    const outsider = createCard(db, { worldId: world.id, title: 'Fora' })
    expect(() => addBoardEdge(db, { boardId: board.id, sourceCardId: hero.id, targetCardId: outsider.id })).toThrow(/fora-do-quadro/)
    db.close()
  })

  it('tirar o card do quadro apaga as arestas dele e os links', () => {
    const db = openTestDb()
    const dataDir = mkdtempSync(join(tmpdir(), 'atlas-data-'))
    const { world, hero, city } = seedWorld(db, dataDir)
    const board = ensureBoard(db, world.id)
    const n1 = addBoardNode(db, { boardId: board.id, cardId: hero.id, x: 0, y: 0 })
    addBoardNode(db, { boardId: board.id, cardId: city.id, x: 100, y: 0 })
    addBoardEdge(db, { boardId: board.id, sourceCardId: hero.id, targetCardId: city.id })
    removeBoardNode(db, n1.id)
    expect(listBoardNodes(db, board.id)).toHaveLength(1)
    expect(listBoardEdges(db, board.id)).toHaveLength(0)
    expect(db.prepare(`SELECT COUNT(*) AS n FROM card_links WHERE relation = 'board'`).get()).toEqual({ n: 0 })
    db.close()
  })
})

describe('mapas e quadros no save do mundo (Fase 2, 0.3.0)', () => {
  it('exportar um mundo leva mapas, pins, carimbos e quadro; importar mescla', async () => {
    const db = openTestDb()
    const dataDir = mkdtempSync(join(tmpdir(), 'atlas-data-'))
    const { world, hero, city, media } = seedWorld(db, dataDir)
    const map = createMap(db, { worldId: world.id, name: 'Mapa', kind: 'image', backgroundMediaId: media.id })
    addMapPin(db, { mapId: map.id, cardId: hero.id, x: 0.2, y: 0.3 })
    const drawn = createMap(db, { worldId: world.id, name: 'Desenhado', kind: 'drawn' })
    addMapStamp(db, { mapId: drawn.id, asset: 'floresta/pinheiro', x: 0.5, y: 0.5 })
    const board = ensureBoard(db, world.id)
    addBoardNode(db, { boardId: board.id, cardId: hero.id, x: 0, y: 0 })
    addBoardNode(db, { boardId: board.id, cardId: city.id, x: 200, y: 0 })
    addBoardEdge(db, { boardId: board.id, sourceCardId: hero.id, targetCardId: city.id })

    const zipPath = join(dataDir, 'mundo.zip')
    exportWorldZip(db, join(dataDir, 'media'), world.id, zipPath)
    expect(verifyBackupZip(zipPath).ok).toBe(true)

    const db2 = openTestDb()
    const dataDir2 = mkdtempSync(join(tmpdir(), 'atlas-data-'))
    const summary = await importSaveZip(db2, dataDir2, zipPath)
    expect(summary.worldsImported).toBe(1)
    expect(listMaps(db2, world.id)).toHaveLength(2)
    expect(listMapPins(db2, map.id)).toHaveLength(1)
    expect(listMapStamps(db2, drawn.id)).toHaveLength(1)
    expect(listBoardNodes(db2, board.id)).toHaveLength(2)
    expect(listBoardEdges(db2, board.id)).toHaveLength(1)
    // O link 'board' voltou junto (relação real, não só desenho).
    expect(db2.prepare(`SELECT COUNT(*) AS n FROM card_links WHERE relation = 'board'`).get()).toEqual({ n: 1 })
    expect(listCards(db2, world.id)).toHaveLength(2)
    db.close()
    db2.close()
  })

  it('save antigo (0.2.6, sem as tabelas novas) continua válido', () => {
    const db = openTestDb()
    const dataDir = mkdtempSync(join(tmpdir(), 'atlas-data-'))
    const { world } = seedWorld(db, dataDir)
    const zipPath = join(dataDir, 'antigo.zip')
    exportWorldZip(db, join(dataDir, 'media'), world.id, zipPath)
    // Simula um save da 0.2.6: tira as tabelas novas do manifesto.
    const zip = new AdmZip(zipPath)
    const manifest = JSON.parse(zip.getEntry('tables.json')!.getData().toString('utf-8'))
    for (const t of ['maps', 'map_pins', 'map_stamps', 'boards', 'board_nodes', 'board_edges']) delete manifest.tables[t]
    zip.deleteFile('tables.json')
    zip.addFile('tables.json', Buffer.from(JSON.stringify(manifest), 'utf-8'))
    const oldPath = join(dataDir, 'antigo-sem-fase2.zip')
    zip.writeZip(oldPath)
    expect(verifyBackupZip(oldPath).ok).toBe(true)
    expect(existsSync(oldPath)).toBe(true)
    db.close()
  })
})
