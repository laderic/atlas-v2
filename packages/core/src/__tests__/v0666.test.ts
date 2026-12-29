import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import AdmZip from 'adm-zip'
import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { initializeDatabase } from '@atlas/core/db/initialize'
import { translate } from '@atlas/core/locales'
import {
  exportBackupZip,
  exportWorldZip,
  isSafeZipEntryName,
  restoreBackupZip,
  verifyBackupZip,
} from '@atlas/core/services/backup'
import { searchCards } from '@atlas/core/services/links'
import { storeMedia } from '@atlas/core/services/media'
import { createCard, createWorld, searchIndexIsHealthy } from '@atlas/core/services/store'

/**
 * 0.6.66 — item 21 da análise: save/segurança.
 * - Restaurar backup completo refez a busca (o índice FTS não vem no
 *   save: sem refazer, achava card morto e não achava o restaurado).
 * - Exportar não pula imagem faltando em silêncio.
 * - Caminho de entrada do zip conferido (`../` não escreve fora).
 */

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')

function readSource(...parts: string[]): string {
  return readFileSync(join(ROOT, ...parts), 'utf8').replace(/\r\n/g, '\n')
}

function openTestDb(): Database.Database {
  const db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  initializeDatabase(db)
  return db
}

describe('0.6.66 — save e segurança', () => {
  it('restaurar backup refez a busca', async () => {
    const db = openTestDb()
    const dataDir = mkdtempSync(join(tmpdir(), 'atlas-data-'))
    const mediaDir = join(dataDir, 'media')
    const world = createWorld(db, { name: 'Mundo' })
    createCard(db, { worldId: world.id, title: 'Dragão Antigo' })
    const zipPath = join(dataDir, 'backup.zip')
    exportBackupZip(db, mediaDir, zipPath)
    // Estado atual diferente: outro card, índice apontando para ele.
    db.prepare(`DELETE FROM cards`).run()
    createCard(db, { worldId: world.id, title: 'Fantasma Novo' })
    expect(searchCards(db, world.id, 'Fantasma').map((c) => c.title)).toEqual(['Fantasma Novo'])
    await restoreBackupZip(db, dataDir, zipPath)
    expect(searchIndexIsHealthy(db)).toBe(true)
    expect(searchCards(db, world.id, 'Dragão').map((c) => c.title)).toEqual(['Dragão Antigo'])
    expect(searchCards(db, world.id, 'Fantasma')).toEqual([])
  })

  it('exportar avisa imagem faltando em vez de pular em silêncio', () => {
    const db = openTestDb()
    const dataDir = mkdtempSync(join(tmpdir(), 'atlas-data-'))
    const mediaDir = join(dataDir, 'media')
    const world = createWorld(db, { name: 'Mundo' })
    const item = storeMedia(db, mediaDir, { worldId: world.id, buffer: Buffer.from('img'), name: 'capa.png', type: 'image/png' })
    rmSync(join(mediaDir, item.filePath))
    const zipPath = join(dataDir, 'save.zip')
    expect(() => exportWorldZip(db, mediaDir, world.id, zipPath)).toThrow(/media-arquivo-faltando/)
    expect(() => exportBackupZip(db, mediaDir, zipPath)).toThrow(/media-arquivo-faltando/)
    expect(existsSync(zipPath)).toBe(false)
    expect(translate('pt-BR', 'errors.media-arquivo-faltando')).not.toBe('errors.media-arquivo-faltando')
    expect(translate('en', 'errors.media-arquivo-faltando')).not.toBe('errors.media-arquivo-faltando')
  })

  it('caminho de entrada do zip conferido', () => {
    expect(isSafeZipEntryName('tables.json')).toBe(true)
    expect(isSafeZipEntryName('media/ab/abc.png')).toBe(true)
    expect(isSafeZipEntryName('media/../../evil.png')).toBe(false)
    expect(isSafeZipEntryName('../evil.png')).toBe(false)
    expect(isSafeZipEntryName('/etc/passwd')).toBe(false)
    expect(isSafeZipEntryName('C:\\evil.png')).toBe(false)
    expect(isSafeZipEntryName('media\\evil.png')).toBe(false)
    // Zip com caminho mau é recusado na verificação, antes de aplicar.
    const dataDir = mkdtempSync(join(tmpdir(), 'atlas-data-'))
    const zip = new AdmZip()
    zip.addFile('tables.json', Buffer.from(JSON.stringify({ format: 'atlas-backup', version: 2, createdAt: 0, tables: {} }), 'utf-8'))
    zip.addFile('evil.txt', Buffer.from('x'))
    // O adm-zip limpa o caminho ao adicionar; renomear a entrada é
    // como um zip montado à mão chegaria.
    zip.getEntries().find((e) => e.entryName === 'evil.txt')!.entryName = 'media/../../evil.txt'
    const zipPath = join(dataDir, 'mau.zip')
    zip.writeZip(zipPath)
    const verification = verifyBackupZip(zipPath)
    expect(verification.ok).toBe(false)
    expect(verification.problems).toContain('backup-caminho-invalido')
    expect(translate('pt-BR', 'errors.backup-caminho-invalido')).not.toBe('errors.backup-caminho-invalido')
  })

  it('versão raiz 1.0.17', () => {
    const pkg = JSON.parse(readSource('package.json')) as { version: string }
    const lock = JSON.parse(readSource('package-lock.json')) as {
      version: string
      packages: Record<string, { version: string }>
    }
    expect(pkg.version).toBe('1.0.38')
    expect(lock.version).toBe('1.0.38')
    expect(lock.packages[''].version).toBe('1.0.38')
  })
})
