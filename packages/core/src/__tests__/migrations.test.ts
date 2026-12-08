import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { checkIntegrity, openDatabase } from '@atlas/core/db/connection'
import { LATEST_VERSION, currentVersion, runMigrations } from '@atlas/core/db/migrations'
import { createCard, createWorld, listCards, rebuildSearchIndex, searchIndexIsHealthy } from '@atlas/core/services/store'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

function openTestDb(): Database.Database {
  const db = new Database(':memory:')
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  runMigrations(db)
  return db
}

describe('migrações', () => {
  it('cria o schema v1 e marca a versão', () => {
    const db = openTestDb()
    expect(currentVersion(db)).toBe(LATEST_VERSION)
    expect(currentVersion(db)).toBe(1)
    const tables = db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table'`).all() as { name: string }[]
    const names = tables.map((t) => t.name)
    for (const expected of ['meta', 'worlds', 'media', 'folders', 'card_types', 'cards', 'card_links']) {
      expect(names).toContain(expected)
    }
    expect(checkIntegrity(db)).toBe(true)
    db.close()
  })

  it('é idempotente: rodar duas vezes não quebra nada', () => {
    const db = openTestDb()
    runMigrations(db)
    runMigrations(db)
    expect(currentVersion(db)).toBe(1)
    db.close()
  })

  it('openDatabase em arquivo aplica migrações e verifica integridade', () => {
    const dir = mkdtempSync(join(tmpdir(), 'atlas-test-'))
    const db = openDatabase(join(dir, 'atlas.db'))
    expect(currentVersion(db)).toBe(1)
    expect(checkIntegrity(db)).toBe(true)
    db.close()
  })

  it('FKs ligadas: excluir mundo apaga os cards (CASCADE)', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo Teste' })
    createCard(db, { worldId: world.id, title: 'Card A' })
    expect(listCards(db, world.id)).toHaveLength(1)
    db.prepare(`DELETE FROM worlds WHERE id = ?`).run(world.id)
    expect(listCards(db, world.id)).toHaveLength(0)
    db.close()
  })

  it('índice de busca é mantido dentro da transação e pode ser reconstruído', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo' })
    const card = createCard(db, { worldId: world.id, title: 'Dragão de Fogo' })
    expect(searchIndexIsHealthy(db)).toBe(true)
    const found = db.prepare(`SELECT entity_id FROM search_index WHERE search_index MATCH 'Dragão'`).all() as { entity_id: string }[]
    expect(found.map((f) => f.entity_id)).toContain(card.id)
    // Corrompe o índice e reconstrói.
    db.prepare(`DELETE FROM search_index WHERE entity_id = ?`).run(card.id)
    expect(searchIndexIsHealthy(db)).toBe(false)
    rebuildSearchIndex(db)
    expect(searchIndexIsHealthy(db)).toBe(true)
    db.close()
  })
})
