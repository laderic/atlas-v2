import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ensureTerrainTable, runMigrations } from '@atlas/core/db/migrations'
import { exportBackupZip, readTables, readWorldTables, restoreBackupZip } from '@atlas/core/services/backup'
import { createMap } from '@atlas/core/services/maps'
import { storeMedia } from '@atlas/core/services/media'
import { createWorld } from '@atlas/core/services/store'
import { addTerrainStroke, listTerrain, removeTerrainStroke } from '@atlas/core/services/terrain'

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

const LINE = [
  { x: 0.1, y: 0.1 },
  { x: 0.2, y: 0.15 },
  { x: 0.3, y: 0.1 },
]

describe('terreno (0.3.2)', () => {
  it('ensureTerrainTable cria a tabela num banco estilo v1 que não a tem', () => {
    const db = openTestDb()
    // Simula o banco antigo: a tabela ainda não existe.
    db.exec(`DROP TABLE map_terrain`)
    const before = db.prepare(`SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'map_terrain'`).get() as { n: number }
    expect(before.n).toBe(0)
    ensureTerrainTable(db)
    // Idempotente: rodar de novo não quebra nem duplica.
    ensureTerrainTable(db)
    const { world, map } = seedDrawnMap(db)
    const stroke = addTerrainStroke(db, { mapId: map.id, kind: 'mar', points: LINE, size: 0.08 })
    expect(stroke.kind).toBe('mar')
    expect(listTerrain(db, map.id)).toHaveLength(1)
    expect(listTerrain(db, map.id)[0].points).toEqual(LINE)
    expect(world.id).toBeTruthy()
    db.close()
  })

  it('cria, lista e remove traços; valida kind, pontos e tamanho', () => {
    const db = openTestDb()
    const { map } = seedDrawnMap(db)
    const a = addTerrainStroke(db, { mapId: map.id, kind: 'terra', points: LINE, size: 0.05 })
    const b = addTerrainStroke(db, { mapId: map.id, kind: 'floresta', points: LINE, size: 0.12 })
    expect(listTerrain(db, map.id).map((s) => s.id)).toEqual([a.id, b.id])
    removeTerrainStroke(db, a.id)
    expect(listTerrain(db, map.id)).toHaveLength(1)

    expect(() => addTerrainStroke(db, { mapId: map.id, kind: 'lava', points: LINE })).toThrow(/terrain-kind-invalido/)
    expect(() => addTerrainStroke(db, { mapId: map.id, kind: 'terra', points: [{ x: 0.1, y: 0.1 }] })).toThrow(/terrain-points-invalidos/)
    expect(() => addTerrainStroke(db, { mapId: map.id, kind: 'terra', points: [{ x: 1.2, y: 0.1 }, { x: 0.2, y: 0.1 }] })).toThrow(/terrain-point-fora-do-mapa/)
    expect(() => addTerrainStroke(db, { mapId: map.id, kind: 'terra', points: LINE, size: 0.9 })).toThrow(/terrain-size-invalido/)
    expect(() => addTerrainStroke(db, { mapId: map.id, kind: 'terra', points: LINE, size: 0.001 })).toThrow(/terrain-size-invalido/)
    expect(() => addTerrainStroke(db, { mapId: 'mapa-que-nao-existe', kind: 'terra', points: LINE })).toThrow(/map-not-found/)
    db.close()
  })

  it('terreno só vai em mapa desenhado, não em mapa de imagem', () => {
    const db = openTestDb()
    const dataDir = mkdtempSync(join(tmpdir(), 'atlas-data-'))
    const world = createWorld(db, { name: 'Mundo Teste' })
    const media = storeMedia(db, join(dataDir, 'media'), { worldId: world.id, buffer: Buffer.from('mapa-falso'), name: 'mapa.png', type: 'image/png' })
    const img = createMap(db, { worldId: world.id, name: 'Mapa de imagem', kind: 'image', backgroundMediaId: media.id })
    expect(() => addTerrainStroke(db, { mapId: img.id, kind: 'mar', points: LINE })).toThrow(/terrain-somente-desenhado/)
    db.close()
  })

  it('a tabela entra no backup e no save de mundo (e volta no restore)', async () => {
    const db = openTestDb()
    const dataDir = mkdtempSync(join(tmpdir(), 'atlas-data-'))
    const { world, map } = seedDrawnMap(db)
    const otherWorld = createWorld(db, { name: 'Outro Mundo' })
    const otherMap = createMap(db, { worldId: otherWorld.id, name: 'Outro mapa', kind: 'drawn' })
    addTerrainStroke(db, { mapId: map.id, kind: 'deserto', points: LINE, size: 0.06 })
    addTerrainStroke(db, { mapId: otherMap.id, kind: 'neve', points: LINE, size: 0.06 })

    // Backup completo: a tabela está lá e o restore traz os traços de volta.
    expect(readTables(db).map_terrain).toHaveLength(2)
    const zipPath = join(dataDir, 'backup.zip')
    exportBackupZip(db, join(dataDir, 'media'), zipPath)
    removeTerrainStroke(db, listTerrain(db, map.id)[0].id)
    expect(listTerrain(db, map.id)).toHaveLength(0)
    await restoreBackupZip(db, dataDir, zipPath)
    expect(listTerrain(db, map.id)).toHaveLength(1)
    expect(listTerrain(db, map.id)[0].kind).toBe('deserto')

    // Save de um mundo só: só os traços dos mapas daquele mundo.
    const worldTables = readWorldTables(db, world.id)
    expect(worldTables.map_terrain).toHaveLength(1)
    expect((worldTables.map_terrain[0] as { kind: string }).kind).toBe('deserto')
    const otherTables = readWorldTables(db, otherWorld.id)
    expect(otherTables.map_terrain).toHaveLength(1)
    expect((otherTables.map_terrain[0] as { kind: string }).kind).toBe('neve')
    expect(world.id).toBeTruthy()
    db.close()
  })

  it('traço com muitos pontos e tamanho padrão funciona', () => {
    const db = openTestDb()
    const { map } = seedDrawnMap(db)
    const points = Array.from({ length: 200 }, (_, i) => ({ x: i / 200, y: 0.5 + Math.sin(i / 10) * 0.05 }))
    const stroke = addTerrainStroke(db, { mapId: map.id, kind: 'mar', points })
    expect(stroke.points).toHaveLength(200)
    expect(stroke.size).toBe(0.05)
    db.close()
  })
})
