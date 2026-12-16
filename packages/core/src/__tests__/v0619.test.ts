import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { runMigrations } from '@atlas/core/db/migrations'
import { translate } from '@atlas/core/locales'
import { createMap } from '@atlas/core/services/maps'
import { createWorld } from '@atlas/core/services/store'
import { getOrCreateTerrainGrid } from '@atlas/core/services/terrain'
import {
  COAST_ECHO_THRESHOLD,
  COAST_THRESHOLD,
  SHALLOW_THRESHOLD,
  coastContours,
  isLandCode,
  isWaterCode,
  landField,
  landFieldAt,
  resampleGrid,
  ringArea,
} from '@atlas/core/services/terrainCoast'
import {
  countGridCells,
  createEmptyGrid,
  gridCodeAt,
  paintDisc,
  paintLine,
  serializeGrid,
} from '@atlas/core/services/terrainGrid'
import { terrainCodeForKind } from '@atlas/core/services/terrainMeta'

/**
 * 0.6.19 — terreno que se monta enquanto desenha: pintar terra forma a
 * ilha e a costa nasce sozinha na borda (pedido do laderic vendo o One
 * Tools Pro; só o terreno, sem 3D). Aqui fica a matemática da costa:
 * campo de terra suavizado + contornos por marching squares, a grade
 * fina de 4 px e a reamostragem dos mapas antigos sem perder desenho.
 */

const TERRA = terrainCodeForKind('terra')
const MAR = terrainCodeForKind('mar')
const FLORESTA = terrainCodeForKind('floresta')

function islandGrid() {
  const grid = createEmptyGrid(120, 90)
  paintDisc(grid, 60, 45, 18, TERRA)
  return grid
}

describe('0.6.19 — costa automática', () => {
  it('terra é terra; mar e pergaminho são água', () => {
    expect(isLandCode(TERRA)).toBe(true)
    expect(isLandCode(FLORESTA)).toBe(true)
    expect(isLandCode(terrainCodeForKind('deserto'))).toBe(true)
    expect(isLandCode(terrainCodeForKind('neve'))).toBe(true)
    expect(isWaterCode(MAR)).toBe(true)
    expect(isWaterCode(0)).toBe(true)
  })

  it('pintar um disco de terra forma uma ilha com um anel de costa fechado', () => {
    const grid = islandGrid()
    const rings = coastContours(landField(grid), COAST_THRESHOLD)
    expect(rings).toHaveLength(1)
    const ring = rings[0]
    expect(ring.length).toBeGreaterThan(20)
    // Área do anel ≈ área do disco pintado (raio 18 → ~1018 células²),
    // sem encolher a ilha nem inflar para fora do pincel.
    const area = ringArea(ring)
    expect(area).toBeGreaterThan(Math.PI * 18 * 18 * 0.8)
    expect(area).toBeLessThan(Math.PI * 18 * 18 * 1.2)
    // O anel fica em volta do centro, dentro do mapa.
    for (const p of ring) {
      expect(p.x).toBeGreaterThan(35)
      expect(p.x).toBeLessThan(85)
      expect(p.y).toBeGreaterThan(20)
      expect(p.y).toBeLessThan(70)
    }
  })

  it('águas rasas e eco são contornos maiores que a costa, nessa ordem', () => {
    const field = landField(islandGrid())
    const coast = ringArea(coastContours(field, COAST_THRESHOLD)[0])
    const echo = ringArea(coastContours(field, COAST_ECHO_THRESHOLD)[0])
    const shallow = ringArea(coastContours(field, SHALLOW_THRESHOLD)[0])
    expect(echo).toBeGreaterThan(coast)
    expect(shallow).toBeGreaterThan(echo)
  })

  it('sem terra não há costa; mar pintado também é água', () => {
    const empty = createEmptyGrid(60, 45)
    expect(coastContours(landField(empty), COAST_THRESHOLD)).toHaveLength(0)
    const sea = createEmptyGrid(60, 45)
    paintDisc(sea, 30, 22, 15, MAR)
    expect(coastContours(landField(sea), COAST_THRESHOLD)).toHaveLength(0)
  })

  it('apagar com água abre uma baía: a costa entra pelo corte', () => {
    const grid = islandGrid()
    const before = ringArea(coastContours(landField(grid), COAST_THRESHOLD)[0])
    // Pincel de mar cortando a ilha pelo meio, de fora a fora.
    paintLine(grid, 60, 20, 60, 70, 4, MAR)
    const rings = coastContours(landField(grid), COAST_THRESHOLD)
    // O corte separa a ilha em duas.
    expect(rings.length).toBeGreaterThanOrEqual(2)
    const total = rings.reduce((sum, r) => sum + ringArea(r), 0)
    expect(total).toBeLessThan(before)
  })

  it('lago dentro da terra ganha anel próprio (recorte even-odd)', () => {
    const grid = createEmptyGrid(120, 90)
    paintDisc(grid, 60, 45, 26, TERRA)
    paintDisc(grid, 60, 45, 9, MAR)
    const rings = coastContours(landField(grid), COAST_THRESHOLD)
    expect(rings).toHaveLength(2)
    const areas = rings.map(ringArea).sort((a, b) => b - a)
    expect(areas[0]).toBeGreaterThan(Math.PI * 26 * 26 * 0.8)
    expect(areas[1]).toBeGreaterThan(Math.PI * 9 * 9 * 0.6)
    expect(areas[1]).toBeLessThan(Math.PI * 9 * 9 * 1.4)
  })

  it('terra encostando na borda do mapa fecha o contorno sem sair dele', () => {
    const grid = createEmptyGrid(80, 60)
    paintDisc(grid, 0, 30, 16, TERRA)
    paintDisc(grid, 79, 59, 12, FLORESTA)
    const rings = coastContours(landField(grid), COAST_THRESHOLD)
    expect(rings.length).toBeGreaterThanOrEqual(2)
    for (const ring of rings) {
      for (const p of ring) {
        expect(p.x).toBeGreaterThanOrEqual(-0.6)
        expect(p.x).toBeLessThanOrEqual(80.6)
        expect(p.y).toBeGreaterThanOrEqual(-0.6)
        expect(p.y).toBeLessThanOrEqual(60.6)
      }
    }
  })

  it('ilhazinha de pincel fino e península fina não somem no suavizado', () => {
    const grid = createEmptyGrid(80, 60)
    paintDisc(grid, 20, 20, 1.25, TERRA) // pincel de 10 px na grade de 4 px
    paintLine(grid, 40, 50, 70, 50, 1, TERRA) // península de ~8 px
    const rings = coastContours(landField(grid), COAST_THRESHOLD)
    expect(rings.length).toBeGreaterThanOrEqual(2)
  })

  it('o campo vale ~1 dentro da terra e ~0 longe dela', () => {
    const field = landField(islandGrid())
    expect(landFieldAt(field, 60, 45)).toBeGreaterThan(0.95)
    expect(landFieldAt(field, 5, 5)).toBeLessThan(0.05)
    // Na borda do disco, valor intermediário (é onde a costa passa).
    const edge = landFieldAt(field, 60 + 18, 45)
    expect(edge).toBeGreaterThan(0.1)
    expect(edge).toBeLessThan(0.9)
  })
})

describe('0.6.19 — grade fina e mapas antigos', () => {
  it('reamostrar preserva o desenho (vizinho mais próximo)', () => {
    const old = createEmptyGrid(200, 150) // grade antiga, célula de 8 px
    paintDisc(old, 100, 75, 20, TERRA)
    paintDisc(old, 40, 30, 8, FLORESTA)
    const fine = resampleGrid(old, 400, 300)
    expect(fine.cols).toBe(400)
    expect(gridCodeAt(fine, 0.5, 0.5)).toBe(TERRA)
    expect(gridCodeAt(fine, 0.2, 0.2)).toBe(FLORESTA)
    expect(gridCodeAt(fine, 0.05, 0.95)).toBe(0)
    // A proporção de terra se mantém.
    const oldLand = (countGridCells(old)[TERRA] ?? 0) / (200 * 150)
    const fineLand = (countGridCells(fine)[TERRA] ?? 0) / (400 * 300)
    expect(Math.abs(oldLand - fineLand)).toBeLessThan(0.01)
    // Mesmo tamanho: cópia, sem mexer no original.
    const copy = resampleGrid(old, 200, 150)
    expect(copy.cells).toEqual(old.cells)
    expect(copy.cells).not.toBe(old.cells)
  })

  it('mapa antigo (grade de 8 px) abre reamostrado, sem perder o terreno', () => {
    const db = new Database(':memory:')
    db.pragma('foreign_keys = ON')
    runMigrations(db)
    const world = createWorld(db, { name: 'Mundo Antigo' })
    const map = createMap(db, { worldId: world.id, name: 'Mapa antigo', kind: 'drawn', width: 1600, height: 1200 })
    // Grava direto uma grade do tamanho antigo, como a 0.6.18 fazia.
    const old = createEmptyGrid(200, 150)
    paintDisc(old, 100, 75, 25, TERRA)
    db.prepare(
      `INSERT INTO map_terrain_grid (map_id, cols, rows, data, updated_at) VALUES (?, ?, ?, ?, ?)`,
    ).run(map.id, old.cols, old.rows, serializeGrid(old), Date.now())

    const grid = getOrCreateTerrainGrid(db, map.id)
    expect(grid.cols).toBe(400)
    expect(grid.rows).toBe(300)
    expect(gridCodeAt(grid, 0.5, 0.5)).toBe(TERRA)
    expect(coastContours(landField(grid), COAST_THRESHOLD)).toHaveLength(1)
    // E ficou gravado no tamanho novo: abrir de novo devolve o mesmo.
    const again = getOrCreateTerrainGrid(db, map.id)
    expect(again.cells).toEqual(grid.cells)
    const row = db.prepare(`SELECT cols, rows FROM map_terrain_grid WHERE map_id = ?`).get(map.id) as {
      cols: number
      rows: number
    }
    expect(row).toEqual({ cols: 400, rows: 300 })
    db.close()
  })

  it('textos do terreno explicam a costa automática em pt/en', () => {
    expect(translate('pt-BR', 'maps.terrain.hint')).toContain('costa nasce sozinha')
    expect(translate('en', 'maps.terrain.hint')).toContain('coast forms on its own')
    expect(translate('pt-BR', 'maps.terrain.eraserActive')).toContain('água')
    expect(translate('en', 'maps.terrain.eraserActive')).toContain('water')
  })
})
