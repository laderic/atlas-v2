import AdmZip from 'adm-zip'
import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runMigrations } from '@atlas/core/db/migrations'
import { exportBackupZip, exportWorldZip, importSaveZip, verifyBackupZip } from '@atlas/core/services/backup'
import { storeMedia } from '@atlas/core/services/media'
import { createCard, createWorld, listCards, listWorlds } from '@atlas/core/services/store'

function openTestDb(): Database.Database {
  const db = new Database(':memory:')
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  runMigrations(db)
  return db
}

function seedTwoWorlds(db: Database.Database, dataDir: string) {
  const mediaDir = join(dataDir, 'media')
  const worldA = createWorld(db, { name: 'Mundo A' })
  const worldB = createWorld(db, { name: 'Mundo B' })
  const cardA = createCard(db, { worldId: worldA.id, title: 'Herói de A' })
  const cardB = createCard(db, { worldId: worldB.id, title: 'Vilão de B' })
  const mediaA = storeMedia(db, mediaDir, { worldId: worldA.id, buffer: Buffer.from('imagem-A'), name: 'a.png', type: 'image/png' })
  const mediaB = storeMedia(db, mediaDir, { worldId: worldB.id, buffer: Buffer.from('imagem-B'), name: 'b.png', type: 'image/png' })
  // Capa do mundo A + menção de A para B (link entre mundos NÃO entra no save de A).
  db.prepare(`UPDATE worlds SET cover_media_id = ? WHERE id = ?`).run(mediaA.id, worldA.id)
  db.prepare(`INSERT INTO card_links (source_card_id, target_card_id, relation) VALUES (?, ?, 'mention')`).run(cardA.id, cardB.id)
  return { worldA, worldB, cardA, cardB, mediaA, mediaB }
}

describe('exportar um mundo (save do mundo, 0.2.6)', () => {
  it('exporta só o mundo pedido, com capa e mídia dele', () => {
    const db = openTestDb()
    const dataDir = mkdtempSync(join(tmpdir(), 'atlas-data-'))
    const { worldA, mediaA } = seedTwoWorlds(db, dataDir)
    const zipPath = join(dataDir, 'mundo-a.zip')
    exportWorldZip(db, join(dataDir, 'media'), worldA.id, zipPath)
    expect(verifyBackupZip(zipPath).ok).toBe(true)
    const manifest = JSON.parse(new AdmZip(zipPath).getEntry('tables.json')!.getData().toString('utf-8'))
    expect(manifest.scope).toBe('world')
    expect(manifest.worldId).toBe(worldA.id)
    expect(manifest.tables.worlds).toHaveLength(1)
    expect(manifest.tables.cards).toHaveLength(1)
    expect(manifest.tables.cards[0].title).toBe('Herói de A')
    expect(manifest.tables.media).toHaveLength(1)
    expect(manifest.tables.media[0].id).toBe(mediaA.id)
    // O link de A para B (outro mundo) não entra no save de A.
    expect(manifest.tables.card_links).toHaveLength(0)
    db.close()
  })

  it('importar o save do mundo mescla sem apagar os mundos que já existem', async () => {
    const db = openTestDb()
    const dataDir = mkdtempSync(join(tmpdir(), 'atlas-data-'))
    const { worldA } = seedTwoWorlds(db, dataDir)
    const zipPath = join(dataDir, 'mundo-a.zip')
    exportWorldZip(db, join(dataDir, 'media'), worldA.id, zipPath)

    // Banco novo, com um mundo próprio, recebe o save de A.
    const db2 = openTestDb()
    const dataDir2 = mkdtempSync(join(tmpdir(), 'atlas-data-'))
    createWorld(db2, { name: 'Mundo Local' })
    const summary = await importSaveZip(db2, dataDir2, zipPath)
    expect(summary.scope).toBe('world')
    expect(summary.worldsImported).toBe(1)
    expect(summary.cardsImported).toBe(1)
    expect(listWorlds(db2).map((w) => w.name).sort()).toEqual(['Mundo A', 'Mundo Local'])
    expect(listCards(db2, worldA.id)).toHaveLength(1)
    // A capa do mundo A voltou ligada e o arquivo de mídia foi copiado.
    const world = listWorlds(db2).find((w) => w.id === worldA.id)!
    expect(world.coverMediaId).toBeTruthy()
    const media = db2.prepare(`SELECT file_path FROM media WHERE world_id = ?`).all(worldA.id) as { file_path: string }[]
    expect(media).toHaveLength(1)
    expect(existsSync(join(dataDir2, 'media', media[0].file_path))).toBe(true)
    // A busca encontra o card importado (índice FTS5 refeito).
    expect(db2.prepare(`SELECT COUNT(*) AS n FROM search_index WHERE search_index MATCH 'Herói'`).get()).toEqual({ n: 1 })
    db.close()
    db2.close()
  })

  it('importar o mesmo save de mundo duas vezes pula na segunda (não duplica)', async () => {
    const db = openTestDb()
    const dataDir = mkdtempSync(join(tmpdir(), 'atlas-data-'))
    const { worldA } = seedTwoWorlds(db, dataDir)
    const zipPath = join(dataDir, 'mundo-a.zip')
    exportWorldZip(db, join(dataDir, 'media'), worldA.id, zipPath)
    const db2 = openTestDb()
    const dataDir2 = mkdtempSync(join(tmpdir(), 'atlas-data-'))
    const first = await importSaveZip(db2, dataDir2, zipPath)
    expect(first.worldsImported).toBe(1)
    const second = await importSaveZip(db2, dataDir2, zipPath)
    expect(second.worldsImported).toBe(0)
    expect(second.worldsSkipped).toBe(1)
    expect(second.cardsImported).toBe(0)
    expect(listWorlds(db2)).toHaveLength(1)
    db.close()
    db2.close()
  })

  it('importar um save COMPLETO substitui os mundos atuais (com checkpoint)', async () => {
    const db = openTestDb()
    const dataDir = mkdtempSync(join(tmpdir(), 'atlas-data-'))
    seedTwoWorlds(db, dataDir)
    const zipPath = join(dataDir, 'save-completo.zip')
    exportBackupZip(db, join(dataDir, 'media'), zipPath)

    const db2 = openTestDb()
    const dataDir2 = mkdtempSync(join(tmpdir(), 'atlas-data-'))
    createWorld(db2, { name: 'Mundo que vai sumir' })
    const summary = await importSaveZip(db2, dataDir2, zipPath)
    expect(summary.scope).toBe('full')
    expect(summary.worldsImported).toBe(2)
    expect(summary.checkpoint).toContain('backups')
    expect(listWorlds(db2).map((w) => w.name).sort()).toEqual(['Mundo A', 'Mundo B'])
    db.close()
    db2.close()
  })

  it('exportar um mundo inexistente falha com world-not-found', () => {
    const db = openTestDb()
    const dataDir = mkdtempSync(join(tmpdir(), 'atlas-data-'))
    expect(() => exportWorldZip(db, join(dataDir, 'media'), 'nao-existe', join(dataDir, 'x.zip'))).toThrow(/world-not-found/)
    db.close()
  })

  it('save com escopo inválido não passa na verificação', () => {
    const db = openTestDb()
    const dataDir = mkdtempSync(join(tmpdir(), 'atlas-data-'))
    const { worldA } = seedTwoWorlds(db, dataDir)
    const zipPath = join(dataDir, 'mundo-a.zip')
    exportWorldZip(db, join(dataDir, 'media'), worldA.id, zipPath)
    // Reescreve o manifesto com scope inválido.
    const zip = new AdmZip(zipPath)
    const manifest = JSON.parse(zip.getEntry('tables.json')!.getData().toString('utf-8'))
    manifest.scope = 'outro'
    zip.deleteFile('tables.json')
    zip.addFile('tables.json', Buffer.from(JSON.stringify(manifest), 'utf-8'))
    const badPath = join(dataDir, 'ruim.zip')
    zip.writeZip(badPath)
    expect(verifyBackupZip(badPath).ok).toBe(false)
    expect(verifyBackupZip(badPath).problems.join(' ')).toMatch(/escopo inválido/)
    db.close()
  })
})
