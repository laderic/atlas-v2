import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ensureMapStampFlipColumn, ensureTerrainGridTable, runMigrations } from '@atlas/core/db/migrations'
import { exportBackupZip, exportWorldZip, importSaveZip, readTables, readWorldTables, restoreBackupZip } from '@atlas/core/services/backup'
import { addMapStamp, createMap, listMapStamps, updateMapStamp } from '@atlas/core/services/maps'
import { storeMedia } from '@atlas/core/services/media'
import { createWorld } from '@atlas/core/services/store'
import { addTerrainStroke, getOrCreateTerrainGrid, listTerrain, saveTerrainGrid } from '@atlas/core/services/terrain'
import {
  brushRadiusCells,
  countGridCells,
  createEmptyGrid,
  deserializeGrid,
  gridCodeAt,
  gridDimensionsForMap,
  paintDisc,
  paintLine,
  serializeGrid,
  terrainBorders,
} from '@atlas/core/services/terrainGrid'
import { terrainBorderStyle, terrainCodeForKind } from '@atlas/core/services/terrainMeta'

function openTestDb(): Database.Database {
  const db = new Database(':memory:')
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  runMigrations(db)
  return db
}

function seedDrawnMap(db: Database.Database) {
  const world = createWorld(db, { name: 'Mundo Teste' })
  const map = createMap(db, { worldId: world.id, name: 'Mapa desenhado', kind: 'drawn', width: 1600, height: 1200 })
  return { world, map }
}

const LINE_TERRA = [
  { x: 0.1, y: 0.1 },
  { x: 0.2, y: 0.15 },
  { x: 0.3, y: 0.1 },
]
const LINE_MAR = [
  { x: 0.18, y: 0.15 },
  { x: 0.2, y: 0.15 },
  { x: 0.22, y: 0.15 },
]

describe('grade de terreno (0.3.3)', () => {
  it('dimensões da grade: célula de ~4 px para cada tamanho de mapa (0.6.19)', () => {
    expect(gridDimensionsForMap(800, 600)).toEqual({ cols: 200, rows: 150 })
    expect(gridDimensionsForMap(1600, 1200)).toEqual({ cols: 400, rows: 300 })
    expect(gridDimensionsForMap(2400, 1800)).toEqual({ cols: 600, rows: 450 })
    expect(gridDimensionsForMap(3200, 2400)).toEqual({ cols: 800, rows: 600 })
  })

  it('pintar disco e linha define as células; fora da grade não quebra', () => {
    const grid = createEmptyGrid(20, 15)
    paintDisc(grid, 10, 7, 2, terrainCodeForKind('terra'))
    expect(gridCodeAt(grid, 0.5, 0.5)).toBe(1)
    expect(gridCodeAt(grid, 0.05, 0.05)).toBe(0)
    paintLine(grid, 2, 2, 18, 2, 1, terrainCodeForKind('mar'))
    expect(gridCodeAt(grid, 0.5, 2 / 15)).toBe(2)
    expect(countGridCells(grid)[1]).toBeGreaterThan(0)
    expect(countGridCells(grid)[2]).toBeGreaterThan(0)
    // Fora dos limites: não lança erro nem escreve fora do array.
    paintDisc(grid, -5, -5, 2, 3)
    paintDisc(grid, 99, 99, 2, 3)
    expect(grid.cells.length).toBe(300)
  })

  it('água por cima de terra substitui as células e cria fronteira de costa', () => {
    const grid = createEmptyGrid(40, 30)
    paintDisc(grid, 20, 15, 8, terrainCodeForKind('terra'))
    expect(gridCodeAt(grid, 0.5, 0.5)).toBe(1)
    paintDisc(grid, 22, 15, 5, terrainCodeForKind('mar'))
    // O centro do mar virou água; a terra ao redor continua terra.
    expect(gridCodeAt(grid, 0.55, 0.5)).toBe(2)
    expect(gridCodeAt(grid, 0.3, 0.5)).toBe(1)
    const borders = terrainBorders(grid)
    expect(borders.length).toBeGreaterThan(0)
    // Alguma fronteira é mar x terra — e o estilo dela é uma linha de
    // tinta marrom escura, igual para qualquer par de terrenos (0.3.4:
    // sem faixa colorida por terreno).
    const coast = borders.find((b) => (b.a === 1 && b.b === 2) || (b.a === 2 && b.b === 1))
    expect(coast).toBeDefined()
    expect(terrainBorderStyle(1, 2)).toEqual({ color: '#4a3428', width: 2 })
    expect(terrainBorderStyle(3, 1)).toEqual({ color: '#4a3428', width: 2 })
    expect(terrainBorderStyle(1, 1)).toBeNull()
    expect(terrainBorderStyle(0, 1)).toBeNull()
  })

  it('serialização round-trip e desserialização inválida', () => {
    const grid = createEmptyGrid(10, 8)
    paintDisc(grid, 5, 4, 3, terrainCodeForKind('floresta'))
    paintDisc(grid, 2, 2, 1, terrainCodeForKind('neve'))
    const data = serializeGrid(grid)
    expect(data.split('\n')).toHaveLength(8)
    expect(data.split('\n')[0]).toHaveLength(10)
    const back = deserializeGrid(data, 10, 8)
    expect(back.cells).toEqual(grid.cells)
    expect(() => deserializeGrid(data, 10, 7)).toThrow(/terrain-grid-invalido/)
    expect(() => deserializeGrid('1234567890\n123', 10, 2)).toThrow(/terrain-grid-invalido/)
    expect(() => deserializeGrid('9999999999', 10, 1)).toThrow(/terrain-grid-invalido/)
  })

  it('raio do pincel em células a partir do tamanho em px', () => {
    // Pincel de 60 px num mapa de 1600 px (célula de 8 px): raio ~3,75 células.
    expect(brushRadiusCells(60, 1600, 200)).toBeCloseTo(3.75)
    expect(brushRadiusCells(20, 1600, 200)).toBeCloseTo(1.25)
  })
})

describe('grade no banco (0.3.3)', () => {
  it('getOrCreateTerrainGrid cria, salva e devolve a mesma grade depois', () => {
    const db = openTestDb()
    const { map } = seedDrawnMap(db)
    const grid = getOrCreateTerrainGrid(db, map.id)
    expect(grid.cols).toBe(400)
    expect(grid.rows).toBe(300)
    expect(countGridCells(grid)[0]).toBe(400 * 300)
    // Pintar e salvar: a próxima abertura lê a grade salva, não uma vazia.
    paintDisc(grid, 200, 150, 8, terrainCodeForKind('deserto'))
    saveTerrainGrid(db, map.id, grid)
    const again = getOrCreateTerrainGrid(db, map.id)
    expect(gridCodeAt(again, 0.5, 0.5)).toBe(4)
    db.close()
  })

  it('migra os traços antigos da 0.3.2 rasterizando-os (idempotente)', () => {
    const db = openTestDb()
    const { map } = seedDrawnMap(db)
    addTerrainStroke(db, { mapId: map.id, kind: 'terra', points: LINE_TERRA, size: 0.08 })
    addTerrainStroke(db, { mapId: map.id, kind: 'mar', points: LINE_MAR, size: 0.08 })
    const grid = getOrCreateTerrainGrid(db, map.id)
    // O mar passou por cima da terra no meio; a terra continua nas pontas.
    expect(gridCodeAt(grid, 0.2, 0.15)).toBe(2)
    expect(gridCodeAt(grid, 0.1, 0.1)).toBe(1)
    // Os traços antigos continuam na tabela (não apagamos dados).
    expect(listTerrain(db, map.id)).toHaveLength(2)
    // Segunda abertura: a grade é a mesma, sem duplicar nem repintar.
    const again = getOrCreateTerrainGrid(db, map.id)
    expect(again.cells).toEqual(grid.cells)
    db.close()
  })

  it('saveTerrainGrid valida mapa, tipo e tamanho da grade', () => {
    const db = openTestDb()
    const dataDir = mkdtempSync(join(tmpdir(), 'atlas-data-'))
    const { map } = seedDrawnMap(db)
    const grid = createEmptyGrid(400, 300)
    expect(() => saveTerrainGrid(db, 'mapa-que-nao-existe', grid)).toThrow(/map-not-found/)
    expect(() => saveTerrainGrid(db, map.id, createEmptyGrid(100, 75))).toThrow(/terrain-grid-tamanho-invalido/)
    const world = createWorld(db, { name: 'Outro Mundo' })
    const media = storeMedia(db, join(dataDir, 'media'), { worldId: world.id, buffer: Buffer.from('mapa-falso'), name: 'mapa.png', type: 'image/png' })
    const img = createMap(db, { worldId: world.id, name: 'Mapa de imagem', kind: 'image', backgroundMediaId: media.id })
    expect(() => getOrCreateTerrainGrid(db, img.id)).toThrow(/terrain-somente-desenhado/)
    expect(() => saveTerrainGrid(db, img.id, grid)).toThrow(/terrain-somente-desenhado/)
    db.close()
  })

  it('ensure recria a tabela da grade e a coluna flip num banco estilo v1', () => {
    const db = openTestDb()
    const { map } = seedDrawnMap(db)
    // Simula o banco antigo: sem a tabela da grade e sem a coluna flip.
    db.exec(`DROP TABLE map_terrain_grid`)
    db.exec(`ALTER TABLE map_stamps DROP COLUMN flip`)
    const before = db.prepare(`SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'map_terrain_grid'`).get() as { n: number }
    expect(before.n).toBe(0)
    ensureTerrainGridTable(db)
    ensureMapStampFlipColumn(db)
    // Idempotente: rodar de novo não quebra nem duplica.
    ensureTerrainGridTable(db)
    ensureMapStampFlipColumn(db)
    const grid = getOrCreateTerrainGrid(db, map.id)
    expect(grid.cols).toBe(400)
    const stamp = addMapStamp(db, { mapId: map.id, asset: 'montanhas/montanha-media', x: 0.5, y: 0.5, flip: true })
    expect(stamp.flip).toBe(true)
    expect(listMapStamps(db, map.id)[0].flip).toBe(true)
    const flipped = updateMapStamp(db, stamp.id, { flip: false })
    expect(flipped.flip).toBe(false)
    db.close()
  })

  it('carimbo sem flip explícito nasce sem espelho', () => {
    const db = openTestDb()
    const { map } = seedDrawnMap(db)
    const stamp = addMapStamp(db, { mapId: map.id, asset: 'montanhas/montanha-media', x: 0.5, y: 0.5 })
    expect(stamp.flip).toBe(false)
    db.close()
  })

  it('a grade entra no backup e no save de mundo (e volta no restore)', async () => {
    const db = openTestDb()
    const dataDir = mkdtempSync(join(tmpdir(), 'atlas-data-'))
    const { world, map } = seedDrawnMap(db)
    const otherWorld = createWorld(db, { name: 'Outro Mundo' })
    const otherMap = createMap(db, { worldId: otherWorld.id, name: 'Outro mapa', kind: 'drawn' })
    const grid = getOrCreateTerrainGrid(db, map.id)
    paintDisc(grid, 200, 150, 8, terrainCodeForKind('deserto'))
    saveTerrainGrid(db, map.id, grid)
    const otherGrid = getOrCreateTerrainGrid(db, otherMap.id)
    paintDisc(otherGrid, 100, 75, 4, terrainCodeForKind('neve'))
    saveTerrainGrid(db, otherMap.id, otherGrid)

    // Backup completo: a tabela está lá e o restore traz as grades de volta.
    expect(readTables(db).map_terrain_grid).toHaveLength(2)
    const zipPath = join(dataDir, 'backup.zip')
    exportBackupZip(db, join(dataDir, 'media'), zipPath)
    db.prepare(`DELETE FROM map_terrain_grid WHERE map_id = ?`).run(map.id)
    expect(getOrCreateTerrainGrid(db, map.id).cells.every((c) => c === 0)).toBe(true)
    await restoreBackupZip(db, dataDir, zipPath)
    expect(gridCodeAt(getOrCreateTerrainGrid(db, map.id), 0.5, 0.5)).toBe(4)

    // Save de um mundo só: só a grade dos mapas daquele mundo.
    const worldTables = readWorldTables(db, world.id)
    expect(worldTables.map_terrain_grid).toHaveLength(1)
    expect((worldTables.map_terrain_grid[0] as { map_id: string }).map_id).toBe(map.id)
    const otherTables = readWorldTables(db, otherWorld.id)
    expect(otherTables.map_terrain_grid).toHaveLength(1)
    expect((otherTables.map_terrain_grid[0] as { map_id: string }).map_id).toBe(otherMap.id)

    // Importar o save de um mundo noutro banco traz a grade junto.
    const worldZip = join(dataDir, 'mundo.zip')
    exportWorldZip(db, join(dataDir, 'media'), world.id, worldZip)
    const db2 = openTestDb()
    const dataDir2 = mkdtempSync(join(tmpdir(), 'atlas-data-'))
    await importSaveZip(db2, dataDir2, worldZip)
    const imported = getOrCreateTerrainGrid(db2, map.id)
    expect(gridCodeAt(imported, 0.5, 0.5)).toBe(4)
    db.close()
    db2.close()
  })
})
