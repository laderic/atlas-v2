import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runMigrations } from '@atlas/core/db/migrations'
import { importLegacyV1Db, importLegacyV1Json, verifyLegacyV1Backup } from '@atlas/core/services/importV1'
import { extractTags } from '@atlas/core/services/content'
import { listMedia } from '@atlas/core/services/media'
import { createWorld, getCard, getWorld, listCards } from '@atlas/core/services/store'
import { searchCards } from '@atlas/core/services/links'
import { getTagDescription } from '@atlas/core/services/tags'

function openTestDb(): Database.Database {
  const db = new Database(':memory:')
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  runMigrations(db)
  return db
}

const DOC = JSON.stringify({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Uma maga errante.' }] }],
})

/** Backup v1 de exemplo, no formato do exportar do Atlas antigo. */
function v1BackupJson(): string {
  return JSON.stringify({
    format: 'atlas-backup',
    version: 1,
    exportedAt: '2026-12-01T10:00:00.000Z',
    tables: {
      worlds: [
        { id: 'w1', name: 'Reino Velho', description: 'mundo da v1', theme: 'dark', settings: null, created_at: 1, updated_at: 1 },
      ],
      card_types: [
        { id: 't1', world_id: 'w1', name: 'Personagem', icon: 'user', color: '#e0a96d', schema: [] },
      ],
      folders: [
        { id: 'f1', world_id: 'w1', parent_id: null, scope: 'cards', name: 'Heróis', color: null, position: 0 },
      ],
      tags: [
        { id: 'tg1', world_id: 'w1', name: 'humano', color: '#9a9cab', description: 'Gente comum do reino' },
      ],
      media: [
        { id: 'm1', world_id: 'w1', file_path: 'ab/abc.png', type: 'image/png', name: 'capa.png', hash: 'abc', size: 3, folder_id: null },
      ],
      cards: [
        {
          id: 'c1', world_id: 'w1', type_id: 't1', folder_id: 'f1', title: 'Aria',
          content: DOC, properties: {}, image_id: 'm1', created_at: 1, updated_at: 1,
        },
      ],
      card_tags: [{ card_id: 'c1', tag_id: 'tg1' }],
      card_links: [{ source_card_id: 'c1', target_card_id: 'c1', relation: 'mention' }],
      maps: [{ id: 'map1', world_id: 'w1', name: 'Mapa velho' }],
    },
    mediaFiles: { 'ab/abc.png': Buffer.from('png-bytes').toString('base64') },
  })
}

describe('importação da v1 (0.2.3)', () => {
  it('importa backup JSON: mundo, tipo, pasta, card, tag com descrição, mídia e capa', async () => {
    const db = openTestDb()
    const dataDir = mkdtempSync(join(tmpdir(), 'atlas-v1-'))
    const summary = await importLegacyV1Json(db, dataDir, v1BackupJson())

    expect(summary.worldsImported).toBe(1)
    expect(summary.worldsSkipped).toBe(0)
    expect(summary.cardsImported).toBe(1)
    expect(summary.typesImported).toBe(1)
    expect(summary.foldersImported).toBe(1)
    expect(summary.tagsImported).toBe(1)
    expect(summary.mediaImported).toBe(1)
    expect(summary.ignoredTables).toContain('maps')
    expect(summary.checkpoint).toBeTruthy()

    expect(getWorld(db, 'w1')?.name).toBe('Reino Velho')
    const card = getCard(db, 'c1')!
    expect(card.title).toBe('Aria')
    expect(card.coverMediaId).toBe('m1') // image_id da v1 virou capa
    expect(extractTags(card.content)).toContain('humano')
    expect(getTagDescription(db, 'w1', 'humano')).toBe('Gente comum do reino')
    expect(listMedia(db, 'w1').map((m) => m.id)).toContain('m1')
    // O card importado aparece na busca (índice FTS5 reconstruído).
    expect(searchCards(db, 'w1', 'maga').map((c) => c.id)).toContain('c1')
    db.close()
  })

  it('não apaga mundos da v2 e pula mundos já importados na segunda vez', async () => {
    const db = openTestDb()
    const dataDir = mkdtempSync(join(tmpdir(), 'atlas-v1-'))
    const meu = createWorld(db, { name: 'Meu mundo v2' })
    const raw = v1BackupJson()

    const first = await importLegacyV1Json(db, dataDir, raw)
    expect(first.worldsImported).toBe(1)
    const second = await importLegacyV1Json(db, dataDir, raw)
    expect(second.worldsImported).toBe(0)
    expect(second.worldsSkipped).toBe(1)
    expect(second.cardsImported).toBe(0)
    expect(getWorld(db, meu.id)?.name).toBe('Meu mundo v2')
    expect(listCards(db, 'w1')).toHaveLength(1)
    db.close()
  })

  it('rejeita JSON que não é backup v1', () => {
    expect(verifyLegacyV1Backup('não é json').ok).toBe(false)
    expect(verifyLegacyV1Backup(JSON.stringify({ format: 'outro', version: 2, tables: {} })).ok).toBe(false)
    expect(verifyLegacyV1Backup(v1BackupJson()).ok).toBe(true)
  })

  it('importa direto o atlas.db da v1', async () => {
    const db = openTestDb()
    const dataDir = mkdtempSync(join(tmpdir(), 'atlas-v1-'))
    const v1Path = join(mkdtempSync(join(tmpdir(), 'atlas-v1db-')), 'atlas.db')
    const v1 = new Database(v1Path)
    v1.exec(`
      CREATE TABLE worlds (id TEXT PRIMARY KEY, name TEXT, description TEXT, cover_media_id TEXT, theme TEXT, settings TEXT, created_at INTEGER, updated_at INTEGER);
      CREATE TABLE cards (id TEXT PRIMARY KEY, world_id TEXT, type_id TEXT, folder_id TEXT, title TEXT, content TEXT, properties TEXT, cover_media_id TEXT, image_id TEXT, created_at INTEGER, updated_at INTEGER);
    `)
    v1.prepare(`INSERT INTO worlds VALUES ('w9', 'Mundo do banco', NULL, NULL, 'dark', NULL, 1, 1)`).run()
    v1.prepare(`INSERT INTO cards VALUES ('c9', 'w9', NULL, NULL, 'Nota do banco', ?, '{}', NULL, NULL, 1, 1)`).run(DOC)
    v1.close()

    const summary = await importLegacyV1Db(db, dataDir, v1Path)
    expect(summary.worldsImported).toBe(1)
    expect(summary.cardsImported).toBe(1)
    expect(getWorld(db, 'w9')?.name).toBe('Mundo do banco')
    expect(getCard(db, 'c9')?.title).toBe('Nota do banco')
    db.close()
  })

  it('importar .db de arquivo inexistente ou sem as tabelas falha com erro claro', async () => {
    const db = openTestDb()
    const dataDir = mkdtempSync(join(tmpdir(), 'atlas-v1-'))
    await expect(importLegacyV1Db(db, dataDir, join(dataDir, 'nao-existe.db'))).rejects.toThrow('arquivo não encontrado')
    const vazio = join(dataDir, 'vazio.db')
    writeFileSync(vazio, '')
    await expect(importLegacyV1Db(db, dataDir, vazio)).rejects.toThrow()
    db.close()
  })
})
