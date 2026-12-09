import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { ensureMapsTables, runMigrations } from '@atlas/core/db/migrations'
import { createMap, listMaps } from '@atlas/core/services/maps'
import { createWorld } from '@atlas/core/services/store'

/**
 * Banco estilo Atlas antigo (v1, user_version = 10): a tabela `maps`
 * existe com as colunas antigas (id, world_id, folder_id, name, image_id,
 * width, height) — sem kind, background_media_id, created_at, updated_at.
 * Ver ~/workspace/atlas-review/src/main/db/schema.sql.ts.
 */
function openV1StyleDb(): Database.Database {
  const db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  db.exec(`
    CREATE TABLE worlds (id TEXT PRIMARY KEY, name TEXT NOT NULL);
    CREATE TABLE media (id TEXT PRIMARY KEY, world_id TEXT, file_path TEXT, type TEXT, name TEXT);
    CREATE TABLE maps (
      id TEXT PRIMARY KEY,
      world_id TEXT NOT NULL REFERENCES worlds(id) ON DELETE CASCADE,
      folder_id TEXT,
      name TEXT NOT NULL,
      image_id TEXT REFERENCES media(id) ON DELETE SET NULL,
      width INTEGER,
      height INTEGER
    );
  `)
  db.prepare(`INSERT INTO worlds (id, name) VALUES ('w1', 'Mundo Antigo')`).run()
  db.prepare(`INSERT INTO media (id, world_id, file_path, type, name) VALUES ('midia-1', 'w1', 'ab/abc.png', 'image', 'fundo.png')`).run()
  // Mapa antigo da v1: com image_id e sem tamanho (width/height NULL).
  db.prepare(
    `INSERT INTO maps (id, world_id, folder_id, name, image_id, width, height)
     VALUES ('map-antigo', 'w1', NULL, 'Mapa Antigo', 'midia-1', NULL, NULL)`,
  ).run()
  return db
}

describe('maps no banco do Atlas antigo (0.3.1)', () => {
  it('ensureMapsTables completa as colunas que faltam e migra image_id', () => {
    const db = openV1StyleDb()
    ensureMapsTables(db)
    const cols = db.pragma('table_info(maps)') as { name: string }[]
    const names = cols.map((c) => c.name)
    expect(names).toContain('kind')
    expect(names).toContain('background_media_id')
    expect(names).toContain('created_at')
    expect(names).toContain('updated_at')
    // O mapa antigo vira mapa de imagem com o fundo que já tinha.
    const [old] = listMaps(db, 'w1')
    expect(old.id).toBe('map-antigo')
    expect(old.kind).toBe('image')
    expect(old.backgroundMediaId).toBe('midia-1')
    // width/height NULL não viram 0 — caem no tamanho padrão.
    expect(old.width).toBe(1600)
    expect(old.height).toBe(1200)
    db.close()
  })

  it('criar mapa desenhado funciona no banco antigo (era "table maps has no column named kind")', () => {
    const db = openV1StyleDb()
    ensureMapsTables(db)
    const drawn = createMap(db, { worldId: 'w1', name: 'Novo desenhado', kind: 'drawn' })
    expect(drawn.kind).toBe('drawn')
    expect(drawn.width).toBe(1600)
    expect(listMaps(db, 'w1')).toHaveLength(2)
    // Rodar de novo não quebra nada (idempotente).
    ensureMapsTables(db)
    expect(listMaps(db, 'w1')).toHaveLength(2)
    db.close()
  })

  it('mapa desenhado aceita tamanho escolhido (0.3.1, item 6)', () => {
    const db = openV1StyleDb()
    ensureMapsTables(db)
    const small = createMap(db, { worldId: 'w1', name: 'Pequeno', kind: 'drawn', width: 800, height: 600 })
    expect(small.width).toBe(800)
    expect(small.height).toBe(600)
    const huge = createMap(db, { worldId: 'w1', name: 'Enorme', kind: 'drawn', width: 3200, height: 2400 })
    expect(huge.width).toBe(3200)
    expect(huge.height).toBe(2400)
    expect(listMaps(db, 'w1')).toHaveLength(3)
    db.close()
  })

  it('ensureMapsTables num banco novo continua funcionando', () => {
    const db = new Database(':memory:')
    db.pragma('foreign_keys = ON')
    runMigrations(db)
    ensureMapsTables(db)
    const world = createWorld(db, { name: 'Mundo Novo' })
    const drawn = createMap(db, { worldId: world.id, name: 'Desenhado', kind: 'drawn' })
    expect(drawn.kind).toBe('drawn')
    expect(listMaps(db, world.id)).toHaveLength(1)
    db.close()
  })
})
