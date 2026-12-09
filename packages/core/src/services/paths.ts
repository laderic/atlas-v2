import type Database from 'better-sqlite3'
import type { MapPath, PathStyle, TerrainPoint } from '../types'
import { newId } from './store'
import { getMap } from './maps'

/**
 * Caminhos nos mapas (0.3.4): traçados à mão livre sobre o mapa desenhado
 * ou de imagem, no mesmo traço de tinta dos carimbos. Um caminho é uma
 * polilinha de pontos relativos (0..1), com estilo e largura em px de mapa.
 */

/** Tinta dos caminhos — o mesmo marrom escuro dos carimbos e das bordas. */
export const PATH_INK = '#4a3428'
/** Azul suave do rio — o único caminho que não é tinta marrom. */
export const PATH_RIVER_BLUE = '#7a9bb0'
/** Pergaminho claro do meio da estrada. */
export const PATH_ROAD_INNER = '#e9dcbd'

export interface PathStyleMeta {
  id: PathStyle
  label: string
  hint: string
  color: string
  /** Traço e espaço do pontilhado, como múltiplos da largura. */
  dash?: readonly [number, number]
  /** Meio claro da estrada, como fração da largura. */
  innerRatio?: number
  innerColor?: string
  /** Transparência do traço (o rio é levemente translúcido). */
  alpha?: number
}

export const PATH_STYLES: readonly PathStyleMeta[] = [
  {
    id: 'trilha',
    label: 'Trilha',
    hint: 'Linha pontilhada de tinta, estilo mapa de fantasia.',
    color: PATH_INK,
    dash: [2, 1.2],
  },
  {
    id: 'estrada',
    label: 'Estrada',
    hint: 'Linha grossa de tinta com o meio claro, como uma estrada.',
    color: PATH_INK,
    innerRatio: 0.45,
    innerColor: PATH_ROAD_INNER,
  },
  {
    id: 'rio',
    label: 'Rio',
    hint: 'Linha azul suave, como um rio.',
    color: PATH_RIVER_BLUE,
    alpha: 0.85,
  },
]

export function isValidPathStyle(style: string): style is PathStyle {
  return (PATH_STYLES as readonly { id: string }[]).some((s) => s.id === style)
}

export function pathStyleMeta(style: PathStyle): PathStyleMeta {
  return PATH_STYLES.find((s) => s.id === style) ?? PATH_STYLES[0]
}

/** Largura do traço em px de mapa: de 2 (fino) a 20 (bem grosso). */
export const PATH_WIDTH_MIN = 2
export const PATH_WIDTH_MAX = 20

function assertRel(value: number, field: string): void {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1) {
    throw new Error(`${field}-fora-do-mapa: a posição tem que estar entre 0 e 1`)
  }
}

function assertPoints(points: TerrainPoint[]): void {
  if (!Array.isArray(points) || points.length < 2) {
    throw new Error('path-pontos-insuficientes: um caminho precisa de pelo menos 2 pontos')
  }
  for (const p of points) {
    assertRel(p.x, 'path-x')
    assertRel(p.y, 'path-y')
  }
}

export function rowToMapPath(row: Record<string, unknown>): MapPath {
  let points: TerrainPoint[] = []
  try {
    const parsed: unknown = JSON.parse(String(row.points ?? '[]'))
    if (Array.isArray(parsed)) points = parsed as TerrainPoint[]
  } catch {
    points = []
  }
  const style = typeof row.style === 'string' && isValidPathStyle(row.style) ? row.style : 'trilha'
  return {
    id: String(row.id),
    mapId: String(row.map_id),
    style,
    width: Number(row.width),
    points,
  }
}

export function listMapPaths(db: Database.Database, mapId: string): MapPath[] {
  const rows = db.prepare(`SELECT * FROM map_paths WHERE map_id = ? ORDER BY rowid`).all(mapId) as Record<string, unknown>[]
  return rows.map(rowToMapPath)
}

export function getMapPath(db: Database.Database, id: string): MapPath | null {
  const row = db.prepare(`SELECT * FROM map_paths WHERE id = ?`).get(id) as Record<string, unknown> | undefined
  return row ? rowToMapPath(row) : null
}

export function addMapPath(
  db: Database.Database,
  input: { mapId: string; style: PathStyle; width?: number; points: TerrainPoint[] },
): MapPath {
  const map = getMap(db, input.mapId)
  if (!map) throw new Error('map-not-found')
  if (!isValidPathStyle(input.style)) throw new Error('path-estilo-invalido')
  const width = input.width ?? 6
  if (typeof width !== 'number' || !Number.isFinite(width) || width < PATH_WIDTH_MIN || width > PATH_WIDTH_MAX) {
    throw new Error('path-largura-invalida: a largura tem que estar entre 2 e 20')
  }
  assertPoints(input.points)
  const path: MapPath = {
    id: newId(),
    mapId: input.mapId,
    style: input.style,
    width,
    points: input.points.map((p) => ({ x: p.x, y: p.y })),
  }
  db.prepare(`INSERT INTO map_paths (id, map_id, style, width, points) VALUES (?, ?, ?, ?, ?)`).run(
    path.id, path.mapId, path.style, path.width, JSON.stringify(path.points),
  )
  return path
}

/**
 * Reinsere um caminho com o MESMO id (para o Ctrl+Z desfazer uma
 * exclusão): o caminho volta exatamente como era.
 */
export function restoreMapPath(db: Database.Database, path: MapPath): MapPath {
  const map = getMap(db, path.mapId)
  if (!map) throw new Error('map-not-found')
  if (!isValidPathStyle(path.style)) throw new Error('path-estilo-invalido')
  assertPoints(path.points)
  db.prepare(
    `INSERT OR REPLACE INTO map_paths (id, map_id, style, width, points) VALUES (?, ?, ?, ?, ?)`,
  ).run(path.id, path.mapId, path.style, path.width, JSON.stringify(path.points))
  return path
}

export function removeMapPath(db: Database.Database, id: string): void {
  db.prepare(`DELETE FROM map_paths WHERE id = ?`).run(id)
}
