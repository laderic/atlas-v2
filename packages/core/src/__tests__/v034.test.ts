import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ensureMapPathsTable, runMigrations } from '@atlas/core/db/migrations'
import { exportBackupZip, exportWorldZip, importSaveZip, readTables, readWorldTables, restoreBackupZip } from '@atlas/core/services/backup'
import { createMap } from '@atlas/core/services/maps'
import { storeMedia } from '@atlas/core/services/media'
import { addMapPath, listMapPaths, removeMapPath, restoreMapPath } from '@atlas/core/services/paths'
import { stampBrushPlacement } from '@atlas/core/services/stampBrush'
import { createWorld } from '@atlas/core/services/store'
import { countGridCells, createEmptyGrid, fillEllipse, fillPolygon, fillRect, floodFill, gridCodeAt, paintDisc } from '@atlas/core/services/terrainGrid'
import { TERRAIN_BORDER_INK, terrainBorderStyle, terrainCodeForKind } from '@atlas/core/services/terrainMeta'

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

describe('borda do terreno no estilo dos carimbos (0.3.4)', () => {
  it('toda fronteira entre terrenos diferentes é uma linha fina de tinta marrom', () => {
    expect(TERRAIN_BORDER_INK).toBe('#4a3428')
    // Mar x Terra, Floresta x Terra, Deserto x Neve, Mar x Neve: uma só cor.
    for (const [a, b] of [[1, 2], [2, 1], [3, 1], [4, 5], [2, 5], [3, 4]] as const) {
      expect(terrainBorderStyle(a, b)).toEqual({ color: '#4a3428', width: 2 })
    }
    // Sem borda no mesmo terreno nem entre terreno e pergaminho.
    expect(terrainBorderStyle(1, 1)).toBeNull()
    expect(terrainBorderStyle(0, 1)).toBeNull()
    expect(terrainBorderStyle(2, 0)).toBeNull()
    expect(terrainBorderStyle(0, 0)).toBeNull()
  })
})

describe('pincel de carimbo determinístico (0.3.4)', () => {
  it('usa exatamente o tamanho e a rotação configurados, sem sortear nada', () => {
    expect(stampBrushPlacement(1.5, 30)).toEqual({ scale: 1.5, rotation: 30, flip: false })
    // Duas chamadas com os mesmos valores devolvem sempre o mesmo resultado.
    expect(stampBrushPlacement(1.5, 30)).toEqual(stampBrushPlacement(1.5, 30))
    // Padrão: tamanho natural, sem rotação, sem espelho.
    expect(stampBrushPlacement(1, 0)).toEqual({ scale: 1, rotation: 0, flip: false })
  })

  it('limita aos intervalos dos sliders da paleta', () => {
    expect(stampBrushPlacement(0.1, 0)).toEqual({ scale: 0.5, rotation: 0, flip: false })
    expect(stampBrushPlacement(10, 0)).toEqual({ scale: 2.5, rotation: 0, flip: false })
    expect(stampBrushPlacement(1, 200)).toEqual({ scale: 1, rotation: 180, flip: false })
    expect(stampBrushPlacement(1, -200)).toEqual({ scale: 1, rotation: -180, flip: false })
  })
})

describe('balde e marcação na grade (0.3.4)', () => {
  it('balde preenche só a região contígua do mesmo terreno', () => {
    const grid = createEmptyGrid(20, 15)
    // Dois lagos de terra separados por uma faixa de mar.
    paintDisc(grid, 5, 7, 3, terrainCodeForKind('terra'))
    paintDisc(grid, 15, 7, 3, terrainCodeForKind('terra'))
    paintDisc(grid, 10, 7, 1, terrainCodeForKind('mar'))
    const terraBefore = countGridCells(grid)[1] ?? 0
    // Balde de neve no lago da esquerda: só ele vira neve.
    const filled = floodFill(grid, 5, 7, terrainCodeForKind('neve'))
    expect(filled).toBeGreaterThan(0)
    expect(filled).toBeLessThan(terraBefore)
    expect(gridCodeAt(grid, 5 / 20, 7 / 15)).toBe(5)
    expect(gridCodeAt(grid, 15 / 20, 7 / 15)).toBe(1)
    expect(gridCodeAt(grid, 10 / 20, 7 / 15)).toBe(2)
  })

  it('balde não faz nada quando a região já tem o terreno pedido', () => {
    const grid = createEmptyGrid(10, 8)
    paintDisc(grid, 5, 4, 2, terrainCodeForKind('terra'))
    expect(floodFill(grid, 5, 4, terrainCodeForKind('terra'))).toBe(0)
    // Balde da borracha (código 0) limpa a região de volta ao pergaminho.
    expect(floodFill(grid, 5, 4, 0)).toBeGreaterThan(0)
    expect(gridCodeAt(grid, 0.5, 0.5)).toBe(0)
  })

  it('balde fora da grade não quebra', () => {
    const grid = createEmptyGrid(10, 8)
    expect(floodFill(grid, -1, -1, 1)).toBe(0)
    expect(floodFill(grid, 99, 99, 1)).toBe(0)
  })

  it('polígono preenche a área de dentro; menos de 3 vértices não pinta', () => {
    const grid = createEmptyGrid(20, 15)
    const triangle = [
      { x: 0.2, y: 0.2 },
      { x: 0.8, y: 0.2 },
      { x: 0.5, y: 0.8 },
    ]
    expect(fillPolygon(grid, triangle, terrainCodeForKind('floresta'))).toBeGreaterThan(0)
    // Centro do triângulo virou floresta; fora continua pergaminho.
    expect(gridCodeAt(grid, 0.5, 0.35)).toBe(3)
    expect(gridCodeAt(grid, 0.05, 0.05)).toBe(0)
    expect(gridCodeAt(grid, 0.5, 0.95)).toBe(0)
    const empty = createEmptyGrid(20, 15)
    expect(fillPolygon(empty, triangle.slice(0, 2), 1)).toBe(0)
  })

  it('retângulo e círculo preenchem a área da forma', () => {
    const grid = createEmptyGrid(20, 15)
    expect(fillRect(grid, 0.1, 0.1, 0.4, 0.4, terrainCodeForKind('deserto'))).toBeGreaterThan(0)
    expect(gridCodeAt(grid, 0.25, 0.25)).toBe(4)
    expect(gridCodeAt(grid, 0.5, 0.5)).toBe(0)
    // Retângulo com os cantos invertidos dá no mesmo.
    const grid2 = createEmptyGrid(20, 15)
    expect(fillRect(grid2, 0.4, 0.4, 0.1, 0.1, terrainCodeForKind('deserto'))).toBe(countGridCells(grid)[4])
    // Círculo: centro pintado, canto do quadrado envolvente não.
    const grid3 = createEmptyGrid(20, 15)
    expect(fillEllipse(grid3, 0.7, 0.5, 0.15, 0.2, terrainCodeForKind('neve'))).toBeGreaterThan(0)
    expect(gridCodeAt(grid3, 0.7, 0.5)).toBe(5)
    expect(gridCodeAt(grid3, 0.84, 0.68)).toBe(0)
    expect(fillEllipse(createEmptyGrid(10, 8), 0.5, 0.5, 0, 0.2, 1)).toBe(0)
  })
})

describe('caminhos no mapa (0.3.4)', () => {
  it('cria, lista e apaga caminhos; valida estilo, largura e pontos', () => {
    const db = openTestDb()
    const { map } = seedDrawnMap(db)
    const pts = [
      { x: 0.1, y: 0.1 },
      { x: 0.3, y: 0.2 },
      { x: 0.5, y: 0.1 },
    ]
    const path = addMapPath(db, { mapId: map.id, style: 'trilha', width: 6, points: pts })
    expect(path.style).toBe('trilha')
    expect(path.width).toBe(6)
    expect(listMapPaths(db, map.id)).toHaveLength(1)
    expect(listMapPaths(db, map.id)[0].points).toEqual(pts)
    // Validação.
    expect(() => addMapPath(db, { mapId: 'mapa-que-nao-existe', style: 'trilha', points: pts })).toThrow(/map-not-found/)
    expect(() => addMapPath(db, { mapId: map.id, style: 'asfalto' as never, points: pts })).toThrow(/path-estilo-invalido/)
    expect(() => addMapPath(db, { mapId: map.id, style: 'rio', width: 99, points: pts })).toThrow(/path-largura-invalida/)
    expect(() => addMapPath(db, { mapId: map.id, style: 'rio', points: [{ x: 0.5, y: 0.5 }] })).toThrow(/path-pontos-insuficientes/)
    expect(() => addMapPath(db, { mapId: map.id, style: 'rio', points: [{ x: 0.5, y: 0.5 }, { x: 2, y: 0.5 }] })).toThrow(/path-x-fora-do-mapa/)
    // Apagar some da lista.
    removeMapPath(db, path.id)
    expect(listMapPaths(db, map.id)).toHaveLength(0)
    db.close()
  })

  it('restaurar reinsere o caminho com o mesmo id (Ctrl+Z de uma exclusão)', () => {
    const db = openTestDb()
    const { map } = seedDrawnMap(db)
    const path = addMapPath(db, { mapId: map.id, style: 'estrada', points: [{ x: 0.2, y: 0.2 }, { x: 0.8, y: 0.8 }] })
    removeMapPath(db, path.id)
    expect(listMapPaths(db, map.id)).toHaveLength(0)
    const restored = restoreMapPath(db, path)
    expect(restored.id).toBe(path.id)
    expect(listMapPaths(db, map.id)).toHaveLength(1)
    expect(listMapPaths(db, map.id)[0].id).toBe(path.id)
    db.close()
  })

  it('caminhos valem em mapa de imagem também, não só no desenhado', () => {
    const db = openTestDb()
    const dataDir = mkdtempSync(join(tmpdir(), 'atlas-data-'))
    const world = createWorld(db, { name: 'Mundo Teste' })
    const media = storeMedia(db, join(dataDir, 'media'), { worldId: world.id, buffer: Buffer.from('imagem-falsa'), name: 'fundo.png', type: 'image/png' })
    const img = createMap(db, { worldId: world.id, name: 'Imagem', kind: 'image', backgroundMediaId: media.id, width: 800, height: 600 })
    const path = addMapPath(db, { mapId: img.id, style: 'estrada', points: [{ x: 0.1, y: 0.1 }, { x: 0.9, y: 0.9 }] })
    expect(path.mapId).toBe(img.id)
    expect(listMapPaths(db, img.id)).toHaveLength(1)
    db.close()
  })

  it('ensure recria a tabela de caminhos num banco estilo v1 (idempotente)', () => {
    const db = openTestDb()
    const { map } = seedDrawnMap(db)
    db.exec(`DROP TABLE map_paths`)
    const before = db.prepare(`SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'map_paths'`).get() as { n: number }
    expect(before.n).toBe(0)
    ensureMapPathsTable(db)
    ensureMapPathsTable(db)
    const path = addMapPath(db, { mapId: map.id, style: 'rio', points: [{ x: 0.1, y: 0.1 }, { x: 0.9, y: 0.9 }] })
    expect(listMapPaths(db, map.id)).toHaveLength(1)
    expect(listMapPaths(db, map.id)[0].id).toBe(path.id)
    db.close()
  })

  it('caminhos entram no backup e no save de mundo (e voltam no restore)', async () => {
    const db = openTestDb()
    const dataDir = mkdtempSync(join(tmpdir(), 'atlas-data-'))
    const { world, map } = seedDrawnMap(db)
    const otherWorld = createWorld(db, { name: 'Outro Mundo' })
    const otherMap = createMap(db, { worldId: otherWorld.id, name: 'Outro mapa', kind: 'drawn' })
    addMapPath(db, { mapId: map.id, style: 'trilha', points: [{ x: 0.1, y: 0.1 }, { x: 0.5, y: 0.5 }] })
    addMapPath(db, { mapId: otherMap.id, style: 'rio', points: [{ x: 0.2, y: 0.2 }, { x: 0.6, y: 0.6 }] })

    expect(readTables(db).map_paths).toHaveLength(2)
    const zipPath = join(dataDir, 'backup.zip')
    exportBackupZip(db, join(dataDir, 'media'), zipPath)
    removeMapPath(db, listMapPaths(db, map.id)[0].id)
    expect(listMapPaths(db, map.id)).toHaveLength(0)
    await restoreBackupZip(db, dataDir, zipPath)
    expect(listMapPaths(db, map.id)).toHaveLength(1)
    expect(listMapPaths(db, map.id)[0].style).toBe('trilha')

    // Save de um mundo só: só os caminhos dos mapas daquele mundo.
    const worldTables = readWorldTables(db, world.id)
    expect(worldTables.map_paths).toHaveLength(1)
    expect((worldTables.map_paths[0] as { map_id: string }).map_id).toBe(map.id)
    const otherTables = readWorldTables(db, otherWorld.id)
    expect(otherTables.map_paths).toHaveLength(1)

    // Importar o save de um mundo noutro banco traz o caminho junto.
    const worldZip = join(dataDir, 'mundo.zip')
    exportWorldZip(db, join(dataDir, 'media'), world.id, worldZip)
    const db2 = openTestDb()
    const dataDir2 = mkdtempSync(join(tmpdir(), 'atlas-data-'))
    await importSaveZip(db2, dataDir2, worldZip)
    expect(listMapPaths(db2, map.id)).toHaveLength(1)
    expect(listMapPaths(db2, map.id)[0].points).toEqual([
      { x: 0.1, y: 0.1 },
      { x: 0.5, y: 0.5 },
    ])
    db.close()
    db2.close()
  })
})
