import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ensureCardCoverColumn, runMigrations } from '@atlas/core/db/migrations'
import { SCHEMA_V1 } from '@atlas/core/db/schema'
import { deleteMedia, isMediaInUse, listMedia, storeMedia } from '@atlas/core/services/media'
import { createCard, createWorld, getCard, updateCard } from '@atlas/core/services/store'

function openTestDb(): Database.Database {
  const db = new Database(':memory:')
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  runMigrations(db)
  return db
}

function seed(db: Database.Database, mediaDir: string) {
  const world = createWorld(db, { name: 'Mundo Mídia' })
  const item = storeMedia(db, mediaDir, { worldId: world.id, buffer: Buffer.from('bytes-da-imagem'), name: 'espada.png', type: 'image/png' })
  return { world, item }
}

describe('biblioteca de mídia (0.2.2)', () => {
  it('dedup por hash: o mesmo arquivo duas vezes usa o mesmo caminho', () => {
    const db = openTestDb()
    const mediaDir = mkdtempSync(join(tmpdir(), 'atlas-media-'))
    const { world } = seed(db, mediaDir)
    const again = storeMedia(db, mediaDir, { worldId: world.id, buffer: Buffer.from('bytes-da-imagem'), name: 'espada-copia.png', type: 'image/png' })
    expect(again.filePath).toBe(listMedia(db, world.id)[0].filePath)
    expect(again.hash).toBe(listMedia(db, world.id)[0].hash)
    expect(listMedia(db, world.id)).toHaveLength(2)
    db.close()
  })

  it('lista as mídias do mundo e exclui as que não estão em uso', () => {
    const db = openTestDb()
    const mediaDir = mkdtempSync(join(tmpdir(), 'atlas-media-'))
    const { world, item } = seed(db, mediaDir)
    expect(listMedia(db, world.id)).toHaveLength(1)
    expect(isMediaInUse(db, item.id)).toBe(false)
    deleteMedia(db, mediaDir, item.id)
    expect(listMedia(db, world.id)).toHaveLength(0)
    db.close()
  })

  it('não deixa excluir mídia que é capa de um card', () => {
    const db = openTestDb()
    const mediaDir = mkdtempSync(join(tmpdir(), 'atlas-media-'))
    const { world, item } = seed(db, mediaDir)
    const card = createCard(db, { worldId: world.id, title: 'Espada', coverMediaId: item.id })
    expect(isMediaInUse(db, item.id)).toBe(true)
    expect(() => deleteMedia(db, mediaDir, item.id)).toThrow('media-in-use')
    expect(listMedia(db, world.id)).toHaveLength(1)
    // Ao tirar a capa, a exclusão volta a funcionar.
    updateCard(db, card.id, { coverMediaId: null })
    deleteMedia(db, mediaDir, item.id)
    expect(listMedia(db, world.id)).toHaveLength(0)
    db.close()
  })

  it('capa do card: grava, lê de volta e recusa mídia inexistente', () => {
    const db = openTestDb()
    const mediaDir = mkdtempSync(join(tmpdir(), 'atlas-media-'))
    const { world, item } = seed(db, mediaDir)
    const card = createCard(db, { worldId: world.id, title: 'Escudo', coverMediaId: item.id })
    expect(getCard(db, card.id)?.coverMediaId).toBe(item.id)
    const updated = updateCard(db, card.id, { coverMediaId: null })
    expect(updated.coverMediaId).toBeNull()
    expect(() => updateCard(db, card.id, { coverMediaId: 'inexistente' })).toThrow('cover-media-not-found')
    expect(() => createCard(db, { worldId: world.id, title: 'X', coverMediaId: 'inexistente' })).toThrow('cover-media-not-found')
    db.close()
  })

  it('a coluna cover_media_id existe mesmo num banco só com a v1', () => {
    // Banco criado só com a v1 (sem rodar a migração v2): a abertura tem
    // que criar a coluna — é o caso do banco do Atlas antigo.
    const db = new Database(':memory:')
    db.pragma('foreign_keys = ON')
    db.exec(SCHEMA_V1)
    ensureCardCoverColumn(db)
    const cols = db.pragma('table_info(cards)') as { name: string }[]
    expect(cols.some((c) => c.name === 'cover_media_id')).toBe(true)
    ensureCardCoverColumn(db)
    db.close()
  })
})
