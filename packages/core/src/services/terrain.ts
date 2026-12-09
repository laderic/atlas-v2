import type Database from 'better-sqlite3'
import type { MapTerrain, TerrainKind, TerrainPoint } from '../types'
import { newId } from './store'
import { isValidTerrainKind } from './terrainMeta'

/**
 * Pincel de terreno (0.3.2): traços pintados à mão num mapa desenhado,
 * como no Inkarnate, mas no estilo de pergaminho do Atlas. Cada traço é
 * uma polilinha de pontos relativos ao mapa (0..1), com o tipo de terreno
 * e a espessura (fração da largura do mapa). Os traços vivem na tabela
 * `map_terrain` (migração v5) e entram no backup e no save de mundo.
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

export function listTerrain(db: Database.Database, mapId: string): MapTerrain[] {
  const rows = db.prepare(`SELECT * FROM map_terrain WHERE map_id = ? ORDER BY rowid`).all(mapId) as Record<string, unknown>[]
  return rows.map(rowToTerrain)
}

export function addTerrainStroke(
  db: Database.Database,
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

export function removeTerrainStroke(db: Database.Database, id: string): void {
  db.prepare(`DELETE FROM map_terrain WHERE id = ?`).run(id)
}
