import AdmZip from 'adm-zip'
import Database from 'better-sqlite3'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { openDatabase } from '@atlas/core/db/connection'
import { LATEST_VERSION, currentVersion, ensureBaseSchema, ensureCardPinnedColumn, runMigrations } from '@atlas/core/db/migrations'
import { SCHEMA_V1 } from '@atlas/core/db/schema'
import { exportWorldZip } from '@atlas/core/services/backup'
import { getWorldHome } from '@atlas/core/services/home'
import { addMapPin, addMapStamp, createMap, listMapSummaries } from '@atlas/core/services/maps'
import { addMapPath } from '@atlas/core/services/paths'
import { storeMedia } from '@atlas/core/services/media'
import { createCard, createWorld, getCard, getWorldStats, listCards, rowToCard, updateCard } from '@atlas/core/services/store'
import { restoreCardDelete, snapshotCardDelete } from '@atlas/core/services/undo'

function openTestDb(): Database.Database {
  const db = new Database(':memory:')
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  runMigrations(db)
  return db
}

function seedWorld(db: Database.Database) {
  const world = createWorld(db, { name: 'Aethoria' })
  return { world }
}

describe('migração v10 — card fixado (0.6.0)', () => {
  it('a versão mais recente é 10 e cards tem a coluna pinned', () => {
    const db = openTestDb()
    expect(LATEST_VERSION).toBe(15)
    expect(currentVersion(db)).toBe(15)
    const cols = db.pragma('table_info(cards)') as { name: string }[]
    expect(cols.map((c) => c.name)).toContain('pinned')
    db.close()
  })

  it('banco estilo v1 (user_version 10, sem pinned) ganha a coluna na abertura, sem perder o card', () => {
    const dir = mkdtempSync(join(tmpdir(), 'atlas-v060-'))
    const path = join(dir, 'atlas.db')
    // Banco do Atlas antigo: só o schema v1, user_version 10.
    const legacy = new Database(path)
    legacy.exec(SCHEMA_V1)
    legacy.pragma('user_version = 10')
    legacy.prepare(`INSERT INTO worlds (id, name, description, cover_media_id, theme, settings, created_at, updated_at) VALUES ('w1', 'Mundo Antigo', NULL, NULL, 'dark', '{}', 1, 1)`).run()
    legacy.prepare(`INSERT INTO cards (id, world_id, type_id, folder_id, title, content, properties, created_at, updated_at) VALUES ('c1', 'w1', NULL, NULL, 'Vicente Viscond', '{}', '{}', 1, 1)`).run()
    legacy.close()
    const db = openDatabase(path)
    const card = getCard(db, 'c1')
    expect(card).not.toBeNull()
    expect(card!.title).toBe('Vicente Viscond')
    expect(card!.pinned).toBe(false)
    // E dá para fixar o card antigo.
    expect(updateCard(db, 'c1', { pinned: true }).pinned).toBe(true)
    expect(getCard(db, 'c1')!.pinned).toBe(true)
    db.close()
  })

  it('ensureCardPinnedColumn é idempotente', () => {
    const db = openTestDb()
    ensureCardPinnedColumn(db)
    ensureCardPinnedColumn(db)
    const cols = db.pragma('table_info(cards)') as { name: string }[]
    expect(cols.filter((c) => c.name === 'pinned')).toHaveLength(1)
    db.close()
  })

  it('ensureBaseSchema também completa a coluna', () => {
    const db = new Database(':memory:')
    db.exec(SCHEMA_V1)
    ensureBaseSchema(db)
    const cols = db.pragma('table_info(cards)') as { name: string }[]
    expect(cols.map((c) => c.name)).toContain('pinned')
    db.close()
  })
})

describe('fixar card (0.6.0)', () => {
  it('card novo nasce desafixado; updateCard fixa e desafixa', () => {
    const db = openTestDb()
    const { world } = seedWorld(db)
    const card = createCard(db, { worldId: world.id, title: 'Torre Cinzenta' })
    expect(card.pinned).toBe(false)
    expect(updateCard(db, card.id, { pinned: true }).pinned).toBe(true)
    expect(updateCard(db, card.id, { pinned: false }).pinned).toBe(false)
    db.close()
  })

  it('rowToCard sem a coluna (linha antiga) lê desafixado em vez de quebrar', () => {
    const card = rowToCard({
      id: 'x',
      world_id: 'w',
      type_id: null,
      folder_id: null,
      title: 'Antigo',
      content: '{}',
      properties: '{}',
      cover_media_id: null,
      created_at: 1,
      updated_at: 1,
    })
    expect(card.pinned).toBe(false)
  })

  it('desfazer a exclusão (Ctrl+Z) restaura o card fixado e com capa', () => {
    const db = openTestDb()
    const dir = mkdtempSync(join(tmpdir(), 'atlas-v060-media-'))
    const { world } = seedWorld(db)
    const cover = storeMedia(db, dir, { worldId: world.id, buffer: Buffer.from('fake-png'), name: 'capa.png', type: 'image' })
    const card = createCard(db, { worldId: world.id, title: 'Castelo', coverMediaId: cover.id })
    updateCard(db, card.id, { pinned: true })
    const snapshot = snapshotCardDelete(db, card.id)
    expect(snapshot).not.toBeNull()
    db.prepare(`DELETE FROM cards WHERE id = ?`).run(card.id)
    expect(getCard(db, card.id)).toBeNull()
    restoreCardDelete(db, snapshot!)
    const restored = getCard(db, card.id)!
    expect(restored.pinned).toBe(true)
    expect(restored.coverMediaId).toBe(cover.id)
    db.close()
  })
})

describe('home do mundo — fixados, destaques e mapas (0.6.0)', () => {
  it('getWorldStats separa fixados e destaques (cards com capa)', () => {
    const db = openTestDb()
    const dir = mkdtempSync(join(tmpdir(), 'atlas-v060-media-'))
    const { world } = seedWorld(db)
    const cover = storeMedia(db, dir, { worldId: world.id, buffer: Buffer.from('fake-png'), name: 'capa.png', type: 'image' })
    const comCapa = createCard(db, { worldId: world.id, title: 'Com capa', coverMediaId: cover.id })
    const fixado = createCard(db, { worldId: world.id, title: 'Fixado' })
    updateCard(db, fixado.id, { pinned: true })
    createCard(db, { worldId: world.id, title: 'Comum' })
    const stats = getWorldStats(db, world.id)
    expect(stats.pinned.map((c) => c.id)).toEqual([fixado.id])
    expect(stats.featured.map((c) => c.id)).toEqual([comCapa.id])
    expect(stats.recent).toHaveLength(3)
    expect(stats.totalCards).toBe(3)
    db.close()
  })

  it('getWorldHome traz os resumos dos mapas com contagens', () => {
    const db = openTestDb()
    const { world } = seedWorld(db)
    const cardA = createCard(db, { worldId: world.id, title: 'Vila' })
    const cardB = createCard(db, { worldId: world.id, title: 'Torre' })
    const map = createMap(db, { worldId: world.id, name: 'Mapa-múndi', kind: 'drawn', width: 800, height: 600 })
    addMapPin(db, { mapId: map.id, cardId: cardA.id, x: 0.2, y: 0.3 })
    addMapPin(db, { mapId: map.id, cardId: cardB.id, x: 0.7, y: 0.6 })
    addMapStamp(db, { mapId: map.id, asset: 'montanhas/montanha-rochosa', x: 0.5, y: 0.5 })
    addMapPath(db, { mapId: map.id, style: 'trilha', points: [{ x: 0.1, y: 0.1 }, { x: 0.2, y: 0.2 }] })
    const summaries = listMapSummaries(db, world.id)
    expect(summaries).toHaveLength(1)
    expect(summaries[0].map.id).toBe(map.id)
    expect(summaries[0].pinCount).toBe(2)
    expect(summaries[0].stampCount).toBe(1)
    expect(summaries[0].pathCount).toBe(1)
    const home = getWorldHome(db, world.id)
    expect(home.maps).toHaveLength(1)
    expect(home.stats.totalCards).toBe(2)
    db.close()
  })

  it('mundo vazio tem home vazia, sem erro', () => {
    const db = openTestDb()
    const { world } = seedWorld(db)
    const home = getWorldHome(db, world.id)
    expect(home.maps).toEqual([])
    expect(home.stats.pinned).toEqual([])
    expect(home.stats.featured).toEqual([])
    expect(home.stats.recent).toEqual([])
    expect(home.stats.totalCards).toBe(0)
    db.close()
  })

  it('o save de mundo (.zip) leva o fixado junto', () => {
    const db = openTestDb()
    const dir = mkdtempSync(join(tmpdir(), 'atlas-v060-zip-'))
    const { world } = seedWorld(db)
    const card = createCard(db, { worldId: world.id, title: 'Fixado no save' })
    updateCard(db, card.id, { pinned: true })
    const dest = join(dir, 'mundo.zip')
    exportWorldZip(db, dir, world.id, dest)
    const zip = new AdmZip(dest)
    const manifest = JSON.parse(zip.getEntry('tables.json')!.getData().toString('utf-8')) as {
      tables: { cards: { id: string; pinned: number }[] }
    }
    const row = manifest.tables.cards.find((c) => c.id === card.id)
    expect(row?.pinned).toBe(1)
    expect(listCards(db, world.id).find((c) => c.id === card.id)?.pinned).toBe(true)
    db.close()
  })
})
