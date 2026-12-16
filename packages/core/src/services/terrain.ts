import type { SqliteDatabase } from '../db/database'
import type { MapTerrain, TerrainGrid, TerrainKind, TerrainPoint } from '../types'
import { getMap } from './maps'
import { newId } from './store'
import { isValidTerrainKind, terrainCodeForKind } from './terrainMeta'
import { resampleGrid } from './terrainCoast'
import {
  createEmptyGrid,
  deserializeGrid,
  gridDimensionsForMap,
  paintDisc,
  paintLine,
  serializeGrid,
} from './terrainGrid'

/**
 * Pincel de terreno (0.3.2): traços pintados à mão num mapa desenhado,
 * como no Inkarnate, mas no estilo de pergaminho do Atlas. Cada traço é
 * uma polilinha de pontos relativos ao mapa (0..1), com o tipo de terreno
 * e a espessura (fração da largura do mapa). Os traços vivem na tabela
 * `map_terrain` (migração v5) e entram no backup e no save de mundo.
 *
 * Na 0.3.3 o terreno virou GRADE (ver `terrainGrid.ts`): os traços antigos
 * são rasterizados para a grade na primeira abertura (função
 * `getOrCreateTerrainGrid`, idempotente) e a tabela `map_terrain` fica
 * sem uso — sem apagar os dados antigos. As funções de traço abaixo ficam
 * para a migração e para os testes da 0.3.2.
 */

export const TERRAIN_SIZE_MIN = 0.005
export const TERRAIN_SIZE_MAX = 0.5
export const TERRAIN_POINTS_MAX = 5000

function assertPoint(p: unknown): TerrainPoint {
  if (typeof p !== 'object' || p === null) throw new Error('terrain-point-invalido')
  const { x, y } = p as { x: unknown; y: unknown }
  if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > 1 || y < 0 || y > 1) {
    throw new Error('terrain-point-fora-do-mapa: os pontos têm que estar entre 0 e 1')
  }
  return { x, y }
}

function assertPoints(points: unknown): TerrainPoint[] {
  if (!Array.isArray(points) || points.length < 2 || points.length > TERRAIN_POINTS_MAX) {
    throw new Error('terrain-points-invalidos: o traço precisa de 2 a 5000 pontos')
  }
  return points.map(assertPoint)
}

function parsePoints(raw: unknown): TerrainPoint[] {
  if (typeof raw !== 'string') throw new Error('terrain-points-invalidos')
  try {
    return assertPoints(JSON.parse(raw) as unknown)
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('terrain-')) throw err
    throw new Error('terrain-points-invalidos')
  }
}

export function rowToTerrain(row: Record<string, unknown>): MapTerrain {
  return {
    id: String(row.id),
    mapId: String(row.map_id),
    kind: (isValidTerrainKind(String(row.kind)) ? String(row.kind) : 'terra') as TerrainKind,
    points: parsePoints(row.points),
    size: Number(row.size),
  }
}

export function listTerrain(db: SqliteDatabase, mapId: string): MapTerrain[] {
  const rows = db.prepare(`SELECT * FROM map_terrain WHERE map_id = ? ORDER BY rowid`).all(mapId) as Record<string, unknown>[]
  return rows.map(rowToTerrain)
}

export function addTerrainStroke(
  db: SqliteDatabase,
  input: { mapId: string; kind: string; points: unknown; size?: number },
): MapTerrain {
  const map = db.prepare(`SELECT id, kind FROM maps WHERE id = ?`).get(input.mapId) as { id: string; kind: string } | undefined
  if (!map) throw new Error('map-not-found')
  if (map.kind !== 'drawn') throw new Error('terrain-somente-desenhado: terrenos só vão em mapas desenhados em pergaminho')
  if (!isValidTerrainKind(input.kind)) throw new Error('terrain-kind-invalido')
  const points = assertPoints(input.points)
  const size = input.size ?? 0.05
  if (typeof size !== 'number' || !Number.isFinite(size) || size < TERRAIN_SIZE_MIN || size > TERRAIN_SIZE_MAX) {
    throw new Error('terrain-size-invalido: o tamanho do pincel tem que estar entre 0.005 e 0.5 da largura do mapa')
  }
  const stroke: MapTerrain = { id: newId(), mapId: input.mapId, kind: input.kind, points, size }
  db.prepare(`INSERT INTO map_terrain (id, map_id, kind, points, size) VALUES (?, ?, ?, ?, ?)`).run(
    stroke.id, stroke.mapId, stroke.kind, JSON.stringify(stroke.points), stroke.size,
  )
  return stroke
}

export function removeTerrainStroke(db: SqliteDatabase, id: string): void {
  db.prepare(`DELETE FROM map_terrain WHERE id = ?`).run(id)
}

/* ---------------- grade de terreno (0.3.3) ---------------- */

/**
 * Rasteriza os traços antigos (0.3.2) para dentro de uma grade vazia:
 * cada traço vira uma sequência de discos pintados ao longo dos pontos,
 * com o raio da espessura do traço. Traços mais novos passam por cima
 * dos mais antigos (a ordem é a de criação).
 */
export function rasterizeStrokesIntoGrid(grid: TerrainGrid, strokes: MapTerrain[], mapWidth: number): void {
  const cellPx = mapWidth / grid.cols
  for (const stroke of strokes) {
    const code = isValidTerrainKind(stroke.kind) ? terrainCodeForKind(stroke.kind) : 0
    const radiusCells = Math.max(0.5, ((stroke.size * mapWidth) / 2 / cellPx))
    const pts = stroke.points
    if (pts.length === 0) continue
    if (pts.length === 1) {
      paintDisc(grid, pts[0].x * grid.cols, pts[0].y * grid.rows, radiusCells, code)
      continue
    }
    for (let i = 0; i < pts.length - 1; i++) {
      paintLine(
        grid,
        pts[i].x * grid.cols,
        pts[i].y * grid.rows,
        pts[i + 1].x * grid.cols,
        pts[i + 1].y * grid.rows,
        radiusCells,
        code,
      )
    }
  }
}

/**
 * Devolve a grade de terreno de um mapa desenhado, criando-a quando ainda
 * não existe. Na criação, os traços antigos da 0.3.2 (tabela
 * `map_terrain`) são rasterizados para a grade — idempotente: depois que
 * a grade existe, os traços não são lidos de novo. A grade é salva no
 * banco na hora (criação ou migração), para o mapa abrir igual na
 * próxima vez.
 */
export function getOrCreateTerrainGrid(db: SqliteDatabase, mapId: string): TerrainGrid {
  const map = getMap(db, mapId)
  if (!map) throw new Error('map-not-found')
  if (map.kind !== 'drawn') throw new Error('terrain-somente-desenhado: terrenos só vão em mapas desenhados em pergaminho')
  const dims = gridDimensionsForMap(map.width, map.height)
  const row = db.prepare(`SELECT * FROM map_terrain_grid WHERE map_id = ?`).get(mapId) as
    | { cols: number; rows: number; data: string }
    | undefined
  if (row) {
    try {
      const grid = deserializeGrid(String(row.data), Number(row.cols), Number(row.rows))
      if (grid.cols === dims.cols && grid.rows === dims.rows) return grid
      // Grade de outro tamanho (mapa antigo, da época da célula de 8 px,
      // ou mapa que mudou de tamanho): REAMOSTRA para o tamanho atual e
      // grava — o desenho continua, só ganha a grade fina da 0.6.19.
      // Antes isto recriava a grade vazia e o terreno sumia.
      const resampled = resampleGrid(grid, dims.cols, dims.rows)
      saveTerrainGrid(db, mapId, resampled)
      return resampled
    } catch {
      // Grade corrompida: recria do zero (abaixo), sem quebrar o mapa.
    }
  }
  const grid = createEmptyGrid(dims.cols, dims.rows)
  rasterizeStrokesIntoGrid(grid, listTerrain(db, mapId), map.width)
  saveTerrainGrid(db, mapId, grid)
  return grid
}

/** Grava a grade de um mapa desenhado (cria ou substitui a linha dele). */
export function saveTerrainGrid(db: SqliteDatabase, mapId: string, grid: TerrainGrid): void {
  const map = getMap(db, mapId)
  if (!map) throw new Error('map-not-found')
  if (map.kind !== 'drawn') throw new Error('terrain-somente-desenhado: terrenos só vão em mapas desenhados em pergaminho')
  const dims = gridDimensionsForMap(map.width, map.height)
  if (grid.cols !== dims.cols || grid.rows !== dims.rows) {
    throw new Error('terrain-grid-tamanho-invalido: a grade não bate com o tamanho do mapa')
  }
  db.prepare(
    `INSERT INTO map_terrain_grid (map_id, cols, rows, data, updated_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(map_id) DO UPDATE SET cols = excluded.cols, rows = excluded.rows, data = excluded.data, updated_at = excluded.updated_at`,
  ).run(mapId, grid.cols, grid.rows, serializeGrid(grid), Date.now())
}
