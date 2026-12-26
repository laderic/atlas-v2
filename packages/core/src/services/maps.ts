import type { SqliteDatabase } from '../db/database'
import type { MapFog, MapPin, MapRegion, MapScale, MapStamp, MapSummary, WorldMap } from '../types'
import { parseJson } from '../parseJson'
import { newId } from './store'
import { secretCardIds, stripSecretText, type PlayerViewOptions } from './secrets'
import { emptyFog } from './fogTools'
import { assertValidMapScale, normalizeMapScale } from './mapScale'

export { fogGridSize, emptyFog, paintFog, fogHiddenCount } from './fogTools'

/**
 * Mapas (Fase 2, 0.3.0): importar uma imagem e colocar pins ligados a
 * cards, ou desenhar um mapa em pergaminho com carimbos.
 */

function now(): number {
  return Date.now()
}

export const DRAWN_MAP_WIDTH = 1600
export const DRAWN_MAP_HEIGHT = 1200

/** Categorias de carimbos que existem no app (ver scripts/copy-map-stamps.mjs). */
export const STAMP_CATEGORIES = [
  'montanhas',
  'floresta',
  'cidades',
  'costa',
  'agua',
  'construcoes',
  'terreno',
  'marcadores',
  'estradas',
  'ornamentos',
] as const

function assertRel(value: number, field: string): void {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1) {
    throw new Error(`${field}-fora-do-mapa: a posição tem que estar entre 0 e 1`)
  }
}

/** "categoria/arquivo" válido — categoria conhecida, arquivo sem caminho. */
export function isValidStampAsset(asset: string): boolean {
  const [category, file] = asset.split('/')
  if (!category || !file || asset.split('/').length !== 2) return false
  if (!(STAMP_CATEGORIES as readonly string[]).includes(category)) return false
  return /^[a-z0-9][a-z0-9-]*$/.test(file)
}

export function rowToWorldMap(row: Record<string, unknown>): WorldMap {
  // Linhas vindas do Atlas antigo (v1) têm width/height NULL — sem o
  // fallback o mapa nasceria com tamanho 0 e não apareceria (0.3.1).
  const w = Number(row.width)
  const h = Number(row.height)
  return {
    id: String(row.id),
    worldId: String(row.world_id),
    name: String(row.name),
    kind: row.kind === 'drawn' ? 'drawn' : 'image',
    backgroundMediaId: (row.background_media_id as string | null) ?? null,
    width: Number.isFinite(w) && w > 0 ? w : DRAWN_MAP_WIDTH,
    height: Number.isFinite(h) && h > 0 ? h : DRAWN_MAP_HEIGHT,
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  }
}

export function rowToMapPin(row: Record<string, unknown>): MapPin {
  return {
    id: String(row.id),
    mapId: String(row.map_id),
    cardId: String(row.card_id),
    x: Number(row.x),
    y: Number(row.y),
    targetMapId: (row.target_map_id as string | null) ?? null,
  }
}

export function rowToMapStamp(row: Record<string, unknown>): MapStamp {
  return {
    id: String(row.id),
    mapId: String(row.map_id),
    asset: String(row.asset),
    x: Number(row.x),
    y: Number(row.y),
    scale: Number(row.scale),
    rotation: Number(row.rotation),
    // Bancos sem a coluna `flip` (antes da 0.3.3) leem como não espelhado.
    flip: row.flip === 1 || row.flip === true,
  }
}

export function listMaps(db: SqliteDatabase, worldId: string, opts?: PlayerViewOptions): WorldMap[] {
  const rows = db.prepare(`SELECT * FROM maps WHERE world_id = ? ORDER BY created_at, rowid`).all(worldId) as Record<string, unknown>[]
  const maps = rows.map(rowToWorldMap)
  return opts?.playerMode ? maps.map((m) => ({ ...m, name: stripSecretText(m.name) })) : maps
}

/**
 * Resumos dos mapas do mundo para a home (0.6.0): cada mapa com a contagem
 * do que tem nele (pins, carimbos e caminhos), sem carregar os desenhos.
 */
export function listMapSummaries(db: SqliteDatabase, worldId: string, opts?: PlayerViewOptions): MapSummary[] {
  return listMaps(db, worldId, opts).map((map) => {
    const count = (table: string): number =>
      (db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE map_id = ?`).get(map.id) as { n: number }).n
    return {
      map,
      // No modo jogador a contagem de pins também esconde os secretos.
      pinCount: opts?.playerMode ? listMapPins(db, map.id, opts).length : count('map_pins'),
      stampCount: count('map_stamps'),
      pathCount: count('map_paths'),
    }
  })
}

export function getMap(db: SqliteDatabase, id: string): WorldMap | null {
  const row = db.prepare(`SELECT * FROM maps WHERE id = ?`).get(id) as Record<string, unknown> | undefined
  return row ? rowToWorldMap(row) : null
}

export function createMap(
  db: SqliteDatabase,
  input: { worldId: string; name: string; kind?: 'image' | 'drawn'; backgroundMediaId?: string | null; width?: number; height?: number },
): WorldMap {
  const name = input.name.trim()
  if (!name) throw new Error('map-name-required')
  const world = db.prepare(`SELECT id FROM worlds WHERE id = ?`).get(input.worldId)
  if (!world) throw new Error('world-not-found')
  const kind = input.kind ?? 'image'
  if (kind === 'image' && !input.backgroundMediaId) throw new Error('map-background-required: um mapa de imagem precisa de uma imagem de fundo')
  if (kind === 'drawn' && input.backgroundMediaId) throw new Error('map-drawn-no-background: um mapa desenhado não tem imagem de fundo')
  if (input.backgroundMediaId) {
    const media = db.prepare(`SELECT id FROM media WHERE id = ?`).get(input.backgroundMediaId)
    if (!media) throw new Error('map-background-not-found')
  }
  const map: WorldMap = {
    id: newId(),
    worldId: input.worldId,
    name,
    kind,
    backgroundMediaId: kind === 'image' ? (input.backgroundMediaId ?? null) : null,
    width: kind === 'drawn' ? (input.width ?? DRAWN_MAP_WIDTH) : (input.width ?? DRAWN_MAP_WIDTH),
    height: kind === 'drawn' ? (input.height ?? DRAWN_MAP_HEIGHT) : (input.height ?? DRAWN_MAP_HEIGHT),
    createdAt: now(),
    updatedAt: now(),
  }
  db.prepare(
    `INSERT INTO maps (id, world_id, name, kind, background_media_id, width, height, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(map.id, map.worldId, map.name, map.kind, map.backgroundMediaId, map.width, map.height, map.createdAt, map.updatedAt)
  return map
}

export function updateMap(db: SqliteDatabase, id: string, patch: Partial<Pick<WorldMap, 'name' | 'backgroundMediaId' | 'width' | 'height'>>): WorldMap {
  const existing = getMap(db, id)
  if (!existing) throw new Error('map-not-found')
  const updated: WorldMap = { ...existing, ...patch, updatedAt: now() }
  if (patch.name !== undefined) {
    updated.name = patch.name.trim()
    if (!updated.name) throw new Error('map-name-required')
  }
  if (updated.kind === 'drawn' && updated.backgroundMediaId) throw new Error('map-drawn-no-background')
  if (updated.backgroundMediaId) {
    const media = db.prepare(`SELECT id FROM media WHERE id = ?`).get(updated.backgroundMediaId)
    if (!media) throw new Error('map-background-not-found')
  }
  db.prepare(`UPDATE maps SET name = ?, background_media_id = ?, width = ?, height = ?, updated_at = ? WHERE id = ?`).run(
    updated.name, updated.backgroundMediaId, updated.width, updated.height, updated.updatedAt, id,
  )
  return updated
}

export function removeMap(db: SqliteDatabase, id: string): void {
  // Pins e carimbos somem junto (FK CASCADE).
  db.prepare(`DELETE FROM maps WHERE id = ?`).run(id)
}

/* ---------------- pins ---------------- */

export function listMapPins(db: SqliteDatabase, mapId: string, opts?: PlayerViewOptions): MapPin[] {
  const rows = db.prepare(`SELECT * FROM map_pins WHERE map_id = ? ORDER BY rowid`).all(mapId) as Record<string, unknown>[]
  const pins = rows.map(rowToMapPin)
  if (!opts?.playerMode) return pins
  const secretIds = secretCardIds(db)
  return pins.filter((pin) => !secretIds.has(pin.cardId))
}

export function addMapPin(db: SqliteDatabase, input: { mapId: string; cardId: string; x: number; y: number }): MapPin {
  const map = getMap(db, input.mapId)
  if (!map) throw new Error('map-not-found')
  const card = db.prepare(`SELECT id, world_id FROM cards WHERE id = ?`).get(input.cardId) as { id: string; world_id: string } | undefined
  if (!card) throw new Error('card-not-found')
  if (card.world_id !== map.worldId) throw new Error('pin-card-outro-mundo: o pin só pode apontar para um card do mesmo mundo')
  assertRel(input.x, 'pin-x')
  assertRel(input.y, 'pin-y')
  const existing = db.prepare(`SELECT * FROM map_pins WHERE map_id = ? AND card_id = ?`).get(input.mapId, input.cardId) as Record<string, unknown> | undefined
  if (existing) {
    // Um card tem um pin por mapa: colocar de novo move o pin, não duplica.
    db.prepare(`UPDATE map_pins SET x = ?, y = ? WHERE id = ?`).run(input.x, input.y, String(existing.id))
    return { ...rowToMapPin(existing), x: input.x, y: input.y }
  }
  const pin: MapPin = { id: newId(), mapId: input.mapId, cardId: input.cardId, x: input.x, y: input.y, targetMapId: null }
  db.prepare(`INSERT INTO map_pins (id, map_id, card_id, x, y) VALUES (?, ?, ?, ?, ?)`).run(pin.id, pin.mapId, pin.cardId, pin.x, pin.y)
  return pin
}

export function moveMapPin(db: SqliteDatabase, id: string, x: number, y: number): MapPin {
  assertRel(x, 'pin-x')
  assertRel(y, 'pin-y')
  const row = db.prepare(`SELECT * FROM map_pins WHERE id = ?`).get(id) as Record<string, unknown> | undefined
  if (!row) throw new Error('pin-not-found')
  db.prepare(`UPDATE map_pins SET x = ?, y = ? WHERE id = ?`).run(x, y, id)
  return { ...rowToMapPin(row), x, y }
}

export function removeMapPin(db: SqliteDatabase, id: string): void {
  db.prepare(`DELETE FROM map_pins WHERE id = ?`).run(id)
}

/* ---------------- carimbos (mapas desenhados) ---------------- */

export function listMapStamps(db: SqliteDatabase, mapId: string): MapStamp[] {
  const rows = db.prepare(`SELECT * FROM map_stamps WHERE map_id = ? ORDER BY rowid`).all(mapId) as Record<string, unknown>[]
  return rows.map(rowToMapStamp)
}

export function addMapStamp(
  db: SqliteDatabase,
  input: { mapId: string; asset: string; x: number; y: number; scale?: number; rotation?: number; flip?: boolean },
): MapStamp {
  const map = getMap(db, input.mapId)
  if (!map) throw new Error('map-not-found')
  if (map.kind !== 'drawn') throw new Error('stamp-somente-desenhado: carimbos só vão em mapas desenhados em pergaminho')
  if (!isValidStampAsset(input.asset)) throw new Error('stamp-asset-invalido')
  assertRel(input.x, 'stamp-x')
  assertRel(input.y, 'stamp-y')
  const scale = input.scale ?? 1
  const rotation = input.rotation ?? 0
  if (typeof scale !== 'number' || !Number.isFinite(scale) || scale <= 0 || scale > 5) throw new Error('stamp-scale-invalida: a escala tem que estar entre 0 e 5')
  if (typeof rotation !== 'number' || !Number.isFinite(rotation) || rotation < -360 || rotation > 360) throw new Error('stamp-rotation-invalida')
  const flip = input.flip === true
  const stamp: MapStamp = { id: newId(), mapId: input.mapId, asset: input.asset, x: input.x, y: input.y, scale, rotation, flip }
  db.prepare(`INSERT INTO map_stamps (id, map_id, asset, x, y, scale, rotation, flip) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(
    stamp.id, stamp.mapId, stamp.asset, stamp.x, stamp.y, stamp.scale, stamp.rotation, stamp.flip ? 1 : 0,
  )
  return stamp
}

export function updateMapStamp(
  db: SqliteDatabase,
  id: string,
  patch: Partial<Pick<MapStamp, 'x' | 'y' | 'scale' | 'rotation' | 'asset' | 'flip'>>,
): MapStamp {
  const row = db.prepare(`SELECT * FROM map_stamps WHERE id = ?`).get(id) as Record<string, unknown> | undefined
  if (!row) throw new Error('stamp-not-found')
  const updated = { ...rowToMapStamp(row), ...patch }
  if (patch.asset !== undefined && !isValidStampAsset(updated.asset)) throw new Error('stamp-asset-invalido')
  if (patch.x !== undefined) assertRel(updated.x, 'stamp-x')
  if (patch.y !== undefined) assertRel(updated.y, 'stamp-y')
  if (patch.scale !== undefined && (updated.scale <= 0 || updated.scale > 5)) throw new Error('stamp-scale-invalida')
  if (patch.rotation !== undefined && (updated.rotation < -360 || updated.rotation > 360)) throw new Error('stamp-rotation-invalida')
  db.prepare(`UPDATE map_stamps SET asset = ?, x = ?, y = ?, scale = ?, rotation = ?, flip = ? WHERE id = ?`).run(
    updated.asset, updated.x, updated.y, updated.scale, updated.rotation, updated.flip ? 1 : 0, id,
  )
  return updated
}

export function removeMapStamp(db: SqliteDatabase, id: string): void {
  db.prepare(`DELETE FROM map_stamps WHERE id = ?`).run(id)
}

/**
 * Reinsere um carimbo com o MESMO id (0.6.20, para o Ctrl+Z desfazer
 * uma exclusão — de um carimbo ou de vários de uma vez): o carimbo
 * volta exatamente como era, na posição, escala e rotação de antes.
 */
export function restoreMapStamp(db: SqliteDatabase, stamp: MapStamp): MapStamp {
  const map = getMap(db, stamp.mapId)
  if (!map) throw new Error('map-not-found')
  if (map.kind !== 'drawn') throw new Error('stamp-somente-desenhado: carimbos só vão em mapas desenhados em pergaminho')
  if (!isValidStampAsset(stamp.asset)) throw new Error('stamp-asset-invalido')
  assertRel(stamp.x, 'stamp-x')
  assertRel(stamp.y, 'stamp-y')
  if (typeof stamp.scale !== 'number' || !Number.isFinite(stamp.scale) || stamp.scale <= 0 || stamp.scale > 5) throw new Error('stamp-scale-invalida: a escala tem que estar entre 0 e 5')
  if (typeof stamp.rotation !== 'number' || !Number.isFinite(stamp.rotation) || stamp.rotation < -360 || stamp.rotation > 360) throw new Error('stamp-rotation-invalida')
  const restored: MapStamp = { ...stamp, flip: stamp.flip === true }
  db.prepare(
    `INSERT OR REPLACE INTO map_stamps (id, map_id, asset, x, y, scale, rotation, flip) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(restored.id, restored.mapId, restored.asset, restored.x, restored.y, restored.scale, restored.rotation, restored.flip ? 1 : 0)
  return restored
}

/* ---------------- mapa aninhado, regiões e névoa (0.6.39) ---------------- */

/**
 * Liga (ou desliga, com null) o mapa aninhado de um pin: clicar no pin
 * abre o mapa filho (cidade dentro do mundo, masmorra dentro da
 * cidade). O mapa filho tem que ser do mesmo mundo e não pode ser o
 * próprio mapa do pin.
 */
export function setMapPinTarget(db: SqliteDatabase, pinId: string, targetMapId: string | null): MapPin {
  const row = db.prepare(`SELECT * FROM map_pins WHERE id = ?`).get(pinId) as Record<string, unknown> | undefined
  if (!row) throw new Error('pin-not-found')
  if (targetMapId !== null) {
    if (targetMapId === String(row.map_id)) throw new Error('pin-mapa-ele-mesmo: o pin não pode abrir o próprio mapa')
    const parent = getMap(db, String(row.map_id))
    const target = getMap(db, targetMapId)
    if (!target) throw new Error('map-not-found')
    if (!parent || target.worldId !== parent.worldId) {
      throw new Error('pin-mapa-outro-mundo: o mapa aninhado tem que ser do mesmo mundo')
    }
  }
  db.prepare(`UPDATE map_pins SET target_map_id = ? WHERE id = ?`).run(targetMapId, pinId)
  return { ...rowToMapPin(row), targetMapId }
}

export function rowToMapRegion(row: Record<string, unknown>): MapRegion {
  const points = parseJson<{ x: number; y: number }[]>(String(row.points ?? '[]'), [])
  return {
    id: String(row.id),
    mapId: String(row.map_id),
    name: String(row.name),
    color: String(row.color ?? '#b5542d'),
    points: Array.isArray(points)
      ? points.filter((p) => p && Number.isFinite(p.x) && Number.isFinite(p.y))
      : [],
    cardId: (row.card_id as string | null) ?? null,
  }
}

/** Regiões do mapa; no modo jogador, nome limpo e região de card secreto fora. */
export function listMapRegions(db: SqliteDatabase, mapId: string, opts?: PlayerViewOptions): MapRegion[] {
  const exists =
    (db.prepare(`SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'map_regions'`).get() as { n: number }).n > 0
  if (!exists) return []
  const rows = db.prepare(`SELECT * FROM map_regions WHERE map_id = ? ORDER BY created_at, rowid`).all(mapId) as Record<string, unknown>[]
  const regions = rows.map(rowToMapRegion)
  if (!opts?.playerMode) return regions
  const secretIds = secretCardIds(db)
  return regions
    .filter((r) => !r.cardId || !secretIds.has(r.cardId))
    .map((r) => ({ ...r, name: stripSecretText(r.name) }))
}

export function createMapRegion(
  db: SqliteDatabase,
  input: { mapId: string; name: string; color?: string; points: { x: number; y: number }[]; cardId?: string | null },
): MapRegion {
  const map = getMap(db, input.mapId)
  if (!map) throw new Error('map-not-found')
  const name = input.name.trim()
  if (!name) throw new Error('regiao-sem-nome: a região precisa de um nome')
  if (!Array.isArray(input.points) || input.points.length < 3) {
    throw new Error('regiao-pontos: desenhe pelo menos 3 pontos para fechar a região')
  }
  for (const p of input.points) {
    assertRel(p.x, 'regiao-x')
    assertRel(p.y, 'regiao-y')
  }
  const region: MapRegion = {
    id: newId(),
    mapId: input.mapId,
    name,
    color: input.color && /^#[0-9a-fA-F]{6}$/.test(input.color) ? input.color : '#b5542d',
    points: input.points,
    cardId: input.cardId ?? null,
  }
  db.prepare(
    `INSERT INTO map_regions (id, map_id, name, color, points, card_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(region.id, region.mapId, region.name, region.color, JSON.stringify(region.points), region.cardId, now(), now())
  return region
}

export function removeMapRegion(db: SqliteDatabase, id: string): void {
  db.prepare(`DELETE FROM map_regions WHERE id = ?`).run(id)
}

/**
 * Edita a zona já criada (0.6.44): forma (pontos), nome, cor e card
 * ligado. Mesmas regras da criação — nome não vazio, pelo menos 3
 * pontos dentro do mapa. O que não vier no patch fica como está.
 */
export function updateMapRegion(
  db: SqliteDatabase,
  id: string,
  patch: { name?: string; color?: string; points?: { x: number; y: number }[]; cardId?: string | null },
): MapRegion {
  const row = db.prepare(`SELECT * FROM map_regions WHERE id = ?`).get(id) as Record<string, unknown> | undefined
  if (!row) throw new Error('region-not-found')
  const current = rowToMapRegion(row)
  const name = patch.name !== undefined ? patch.name.trim() : current.name
  if (!name) throw new Error('regiao-sem-nome: a região precisa de um nome')
  const points = patch.points !== undefined ? patch.points : current.points
  if (!Array.isArray(points) || points.length < 3) {
    throw new Error('regiao-pontos: desenhe pelo menos 3 pontos para fechar a região')
  }
  for (const p of points) {
    assertRel(p.x, 'regiao-x')
    assertRel(p.y, 'regiao-y')
  }
  const updated: MapRegion = {
    ...current,
    name,
    color: patch.color && /^#[0-9a-fA-F]{6}$/.test(patch.color) ? patch.color : current.color,
    points,
    cardId: patch.cardId !== undefined ? patch.cardId : current.cardId,
  }
  db.prepare(`UPDATE map_regions SET name = ?, color = ?, points = ?, card_id = ?, updated_at = ? WHERE id = ?`).run(
    updated.name,
    updated.color,
    JSON.stringify(updated.points),
    updated.cardId,
    now(),
    id,
  )
  return updated
}

/** Névoa guardada do mapa — sem linha no banco, grade vazia (tudo visível). */
export function getMapFog(db: SqliteDatabase, mapId: string): MapFog {
  const map = getMap(db, mapId)
  if (!map) throw new Error('map-not-found')
  const exists =
    (db.prepare(`SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'map_fog'`).get() as { n: number }).n > 0
  if (!exists) return emptyFog(mapId, map)
  const row = db.prepare(`SELECT * FROM map_fog WHERE map_id = ?`).get(mapId) as Record<string, unknown> | undefined
  if (!row) return emptyFog(mapId, map)
  return { mapId, cols: Number(row.cols), rows: Number(row.rows), data: String(row.data) }
}

export function saveMapFog(db: SqliteDatabase, fog: MapFog): MapFog {
  const map = getMap(db, fog.mapId)
  if (!map) throw new Error('map-not-found')
  const lines = fog.data.split('\n')
  if (fog.cols < 1 || fog.cols > 512 || fog.rows < 1 || fog.rows > 512 || lines.length !== fog.rows) {
    throw new Error('nevoa-invalida')
  }
  const clean = lines.map((l) => l.replace(/[^01]/g, '0').padEnd(fog.cols, '0').slice(0, fog.cols)).join('\n')
  db.prepare(
    `INSERT INTO map_fog (map_id, cols, rows, data, updated_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(map_id) DO UPDATE SET cols = excluded.cols, rows = excluded.rows, data = excluded.data, updated_at = excluded.updated_at`,
  ).run(fog.mapId, fog.cols, fog.rows, clean, now())
  return { ...fog, data: clean }
}

/* ---------------- escala, régua e tempo de viagem (0.6.47) ---------------- */

/**
 * Escala customizável do mapa: quanto a largura inteira mede, na
 * unidade escolhida, e as velocidades de viagem (unidade/dia). Sem
 * linha no banco (mapa antigo, save antigo), vale o padrão — a régua
 * funciona igual e o usuário ajusta quando quiser. Não é segredo: no
 * modo jogador lê igual (medir pode; mudar, o main recusa).
 */
export function getMapScale(db: SqliteDatabase, mapId: string): MapScale {
  const map = getMap(db, mapId)
  if (!map) throw new Error('map-not-found')
  const exists =
    (db.prepare(`SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'map_scales'`).get() as { n: number }).n > 0
  if (!exists) return normalizeMapScale(mapId, null)
  const row = db.prepare(`SELECT * FROM map_scales WHERE map_id = ?`).get(mapId) as Record<string, unknown> | undefined
  if (!row) return normalizeMapScale(mapId, null)
  return normalizeMapScale(mapId, {
    widthValue: Number(row.width_value),
    unit: row.unit as MapScale['unit'],
    unitName: typeof row.unit_name === 'string' ? row.unit_name : '',
    walkPerDay: Number(row.walk_per_day),
    horsePerDay: Number(row.horse_per_day),
    boatCartPerDay: Number(row.boat_cart_per_day),
  })
}

export function saveMapScale(db: SqliteDatabase, scale: MapScale): MapScale {
  const map = getMap(db, scale.mapId)
  if (!map) throw new Error('map-not-found')
  assertValidMapScale(scale)
  const clean = normalizeMapScale(scale.mapId, scale)
  db.prepare(
    `INSERT INTO map_scales (map_id, width_value, unit, unit_name, walk_per_day, horse_per_day, boat_cart_per_day, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(map_id) DO UPDATE SET width_value = excluded.width_value, unit = excluded.unit,
       unit_name = excluded.unit_name, walk_per_day = excluded.walk_per_day,
       horse_per_day = excluded.horse_per_day, boat_cart_per_day = excluded.boat_cart_per_day,
       updated_at = excluded.updated_at`,
  ).run(
    clean.mapId, clean.widthValue, clean.unit, clean.unitName,
    clean.walkPerDay, clean.horsePerDay, clean.boatCartPerDay, now(),
  )
  return clean
}
