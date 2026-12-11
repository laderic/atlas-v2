import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runMigrations } from '@atlas/core/db/migrations'
import { SCHEMA_V1 } from '@atlas/core/db/schema'
import { autoBackup, exportBackupZip, latestAutoBackup, readTables, restoreBackupZip, restoreLegacyJson, verifyBackupZip } from '@atlas/core/services/backup'
import { getMeta } from '@atlas/core/db/connection'
import { storeMedia } from '@atlas/core/services/media'
import { createCard, createWorld, listCards, listWorlds } from '@atlas/core/services/store'

function openTestDb(): Database.Database {
  const db = new Database(':memory:')
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  runMigrations(db)
  return db
}

function seed(db: Database.Database, mediaDir: string) {
  const world = createWorld(db, { name: 'Mundo Backup' })
  const card = createCard(db, { worldId: world.id, title: 'Card Importante' })
  storeMedia(db, mediaDir, { worldId: world.id, buffer: Buffer.from('imagem-falsa'), name: 'mapa.png', type: 'image/png' })
  return { world, card }
}

describe('backup automático', () => {
  it('cria a cópia com db.backup e guarda no máximo 7', async () => {
    const db = openTestDb()
    const dataDir = mkdtempSync(join(tmpdir(), 'atlas-data-'))
    seed(db, join(dataDir, 'media'))
    for (let i = 0; i < 9; i++) {
      await autoBackup(db, dataDir)
    }
    const { readdirSync } = await import('node:fs')
    const kept = readdirSync(join(dataDir, 'backups'))
    expect(kept).toHaveLength(7)
    expect(latestAutoBackup(dataDir)).toContain('atlas-')
    db.close()
  })
})

describe('export ZIP e restore atômico', () => {
  it('exporta, verifica e restaura o round-trip (banco + mídia)', async () => {
    const db = openTestDb()
    const dataDir = mkdtempSync(join(tmpdir(), 'atlas-data-'))
    const mediaDir = join(dataDir, 'media')
    const { world } = seed(db, mediaDir)
    const zipPath = join(dataDir, 'backup.zip')
    exportBackupZip(db, mediaDir, zipPath)
    expect(verifyBackupZip(zipPath).ok).toBe(true)

    // Apaga tudo e restaura.
    db.prepare(`DELETE FROM cards`).run()
    db.prepare(`DELETE FROM worlds`).run()
    expect(listWorlds(db)).toHaveLength(0)
    const { checkpoint } = await restoreBackupZip(db, dataDir, zipPath)
    expect(checkpoint).toContain('backups')
    expect(listWorlds(db)).toHaveLength(1)
    expect(listWorlds(db)[0].id).toBe(world.id)
    expect(listCards(db, world.id)).toHaveLength(1)
    const { existsSync } = await import('node:fs')
    const media = db.prepare(`SELECT file_path FROM media`).all() as { file_path: string }[]
    expect(media).toHaveLength(1)
    expect(existsSync(join(mediaDir, media[0].file_path))).toBe(true)
    db.close()
  })

  it('restore de backup corrompido não apaga os dados atuais', async () => {
    const db = openTestDb()
    const dataDir = mkdtempSync(join(tmpdir(), 'atlas-data-'))
    seed(db, join(dataDir, 'media'))
    const badZip = join(dataDir, 'ruim.zip')
    const { writeFileSync } = await import('node:fs')
    writeFileSync(badZip, 'isto não é um zip')
    expect(verifyBackupZip(badZip).ok).toBe(false)
    await expect(restoreBackupZip(db, dataDir, badZip)).rejects.toThrow(/backup-invalido/)
    expect(listWorlds(db)).toHaveLength(1)
    db.close()
  })

  it('restore de ZIP com tabela faltando é rejeitado antes de apagar', async () => {
    const db = openTestDb()
    const dataDir = mkdtempSync(join(tmpdir(), 'atlas-data-'))
    seed(db, join(dataDir, 'media'))
    const AdmZip = (await import('adm-zip')).default
    const zip = new AdmZip()
    zip.addFile('tables.json', Buffer.from(JSON.stringify({ format: 'atlas-backup', version: 2, createdAt: 0, tables: { worlds: [] } }), 'utf-8'))
    const zipPath = join(dataDir, 'incompleto.zip')
    zip.writeZip(zipPath)
    await expect(restoreBackupZip(db, dataDir, zipPath)).rejects.toThrow(/backup-tabela-ausente/)
    expect(listWorlds(db)).toHaveLength(1)
    db.close()
  })
})

describe('banco do Atlas antigo, sem a tabela meta (0.2.1)', () => {
  /**
   * Reproduz o banco do laderic: o Atlas antigo não tem a tabela `meta`,
   * mas tem `user_version = 10` — e o recomeço abre esse mesmo arquivo
   * (mesmo productName, mesmo caminho de dados). Antes da correção, o
   * backup manual falhava com "no such table: meta".
   */
  function openOldAtlasDb(dir: string): Database.Database {
    const db = new Database(join(dir, 'atlas.db'))
    db.pragma('journal_mode = WAL')
    db.pragma('foreign_keys = ON')
    const withoutMeta = SCHEMA_V1.replace(/CREATE TABLE meta \([\s\S]*?\);\n/, '')
    db.exec(withoutMeta)
    db.pragma('user_version = 10')
    // Dados antigos que precisam sobreviver à correção.
    db.prepare(`INSERT INTO worlds (id, name, theme, settings, created_at, updated_at) VALUES ('w1', 'Mundo Antigo', 'dark', '{}', 1, 1)`).run()
    return db
  }

  it('openDatabase cria a meta sem apagar os dados antigos', async () => {
    const { openDatabase } = await import('@atlas/core/db/connection')
    const dir = mkdtempSync(join(tmpdir(), 'atlas-old-'))
    const raw = openOldAtlasDb(dir)
    raw.close()
    const db = openDatabase(join(dir, 'atlas.db'))
    const tables = (db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table'`).all() as { name: string }[]).map((t) => t.name)
    expect(tables).toContain('meta')
    expect(listWorlds(db)).toHaveLength(1)
    expect(listWorlds(db)[0].name).toBe('Mundo Antigo')
    db.close()
  })

  it('backup automático e export ZIP funcionam no banco antigo', async () => {
    const { openDatabase } = await import('@atlas/core/db/connection')
    const dir = mkdtempSync(join(tmpdir(), 'atlas-old-'))
    const raw = openOldAtlasDb(dir)
    raw.close()
    const db = openDatabase(join(dir, 'atlas.db'))
    const dataDir = mkdtempSync(join(tmpdir(), 'atlas-data-'))
    const info = await autoBackup(db, dataDir)
    expect(info.path).toContain('backups')
    expect(getMeta(db, 'lastBackupAt')).not.toBeNull()
    const zipPath = join(dataDir, 'backup.zip')
    exportBackupZip(db, join(dataDir, 'media'), zipPath)
    expect(verifyBackupZip(zipPath).ok).toBe(true)
    db.close()
  })

  it('readTables não quebra se uma tabela estiver ausente (registra vazia)', () => {
    const db = new Database(':memory:')
    db.exec(`CREATE TABLE worlds (id TEXT PRIMARY KEY, name TEXT NOT NULL)`)
    const tables = readTables(db)
    expect(tables.meta).toEqual([])
    expect(tables.worlds).toEqual([])
    db.close()
  })
})

describe('compatibilidade com o Atlas antigo (JSON v1)', () => {
  it('restaura um backup JSON v1 e rejeita um JSON com base64 inválido', async () => {
    const db = openTestDb()
    const dataDir = mkdtempSync(join(tmpdir(), 'atlas-data-'))
    const { world } = seed(db, join(dataDir, 'media'))
    const legacy = JSON.stringify({
      format: 'atlas-backup',
      version: 1,
      tables: {
        meta: [],
        worlds: [{ id: world.id, name: 'Mundo Antigo', description: null, theme: 'dark', settings: '{}', created_at: 1, updated_at: 1 }],
        media: [],
        folders: [],
        card_types: [],
        cards: [],
        card_links: [],
      },
      mediaFiles: [],
    })
    db.prepare(`DELETE FROM worlds`).run()
    await restoreLegacyJson(db, dataDir, legacy)
    expect(listWorlds(db)[0].name).toBe('Mundo Antigo')

    const bad = JSON.stringify({ tables: { meta: [], worlds: [], media: [], folders: [], card_types: [], cards: [], card_links: [] }, mediaFiles: [{ path: 'x.png', data: '!!!não-base64!!!' }] })
    await expect(restoreLegacyJson(db, dataDir, bad)).rejects.toThrow(/backup-midia-base64-invalido/)
    expect(listWorlds(db)).toHaveLength(1)
    db.close()
  })
})
