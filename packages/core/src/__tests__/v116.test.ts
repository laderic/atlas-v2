import Database from 'better-sqlite3'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { runMigrations } from '@atlas/core/db/migrations'
import { autoBackup, latestAutoBackup, MAX_AUTO_BACKUP_BYTES } from '@atlas/core/services/backup'
import { createWorld } from '@atlas/core/services/store'

/** 1.0.17 — Fase 4, item 17: abrir sem esperar o backup. */
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const readSource = (...parts: string[]) => readFileSync(join(ROOT, ...parts), 'utf8').replace(/\r\n/g, '\n')

function openTestDb(): Database.Database {
  const db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db)
  return db
}

function seedMedia(dataDir: string, files: Record<string, string>): void {
  for (const [rel, content] of Object.entries(files)) {
    const abs = join(dataDir, 'media', rel)
    mkdirSync(dirname(abs), { recursive: true })
    writeFileSync(abs, content)
  }
}

describe('1.0.17 — backup depois da janela, só o que falta, com teto', () => {
  it('a janela abre antes do backup de abertura (main)', () => {
    const main = readSource('apps/desktop/src/main/index.ts')
    const ready = main.slice(main.indexOf('app.whenReady()'))
    // Nada de aguardar o backup antes de criar a janela.
    expect(ready).not.toContain('await autoBackup')
    expect(ready.indexOf('createWindow()')).toBeGreaterThan(-1)
    expect(ready.indexOf('createWindow()')).toBeLessThan(ready.indexOf('autoBackup(db, dataDir())'))
  })

  it('mídia igual é reaproveitada; nova e alterada são copiadas', async () => {
    const db = openTestDb()
    createWorld(db, { name: 'Mundo Backup' })
    const dataDir = mkdtempSync(join(tmpdir(), 'atlas-data-'))
    seedMedia(dataDir, { 'aa/um.png': 'um', 'bb/dois.png': 'dois', 'cc/tres.png': 'tres' })

    const first = await autoBackup(db, dataDir)
    expect(first.copiedFiles).toBe(3)
    expect(first.reusedFiles).toBe(0)

    // Um arquivo muda (mesmo tamanho, data nova) e um novo aparece.
    const changed = join(dataDir, 'media', 'bb/dois.png')
    writeFileSync(changed, 'DOIS')
    const later = new Date(Date.now() + 60_000)
    utimesSync(changed, later, later)
    seedMedia(dataDir, { 'dd/quatro.png': 'quatro' })

    const second = await autoBackup(db, dataDir)
    expect(second.reusedFiles).toBe(2)
    expect(second.copiedFiles).toBe(2)
    expect(readFileSync(join(second.path, 'media', 'bb/dois.png'), 'utf8')).toBe('DOIS')
    expect(readFileSync(join(second.path, 'media', 'aa/um.png'), 'utf8')).toBe('um')

    // Apagar o backup antigo não apaga o arquivo reaproveitado no novo.
    rmSync(first.path, { recursive: true, force: true })
    expect(existsSync(join(second.path, 'media', 'aa/um.png'))).toBe(true)
    expect(latestAutoBackup(dataDir)).toBe(second.path)
    db.close()
  })

  it('teto de tamanho poda os antigos e mantém o mais recente restaurável', async () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo Teto' })
    const dataDir = mkdtempSync(join(tmpdir(), 'atlas-data-'))
    seedMedia(dataDir, { 'aa/um.png': 'x'.repeat(4096) })
    expect(MAX_AUTO_BACKUP_BYTES).toBe(2 * 1024 * 1024 * 1024)
    // Teto minúsculo de propósito: só o mais recente pode ficar.
    await autoBackup(db, dataDir, { maxBytes: 1 })
    await autoBackup(db, dataDir, { maxBytes: 1 })
    const last = await autoBackup(db, dataDir, { maxBytes: 1 })
    expect(readdirSync(join(dataDir, 'backups'))).toHaveLength(1)
    // O que ficou é um backup de verdade: banco abre e tem o mundo.
    const restored = new Database(join(last.path, 'atlas.db'), { readonly: true })
    const row = restored.prepare(`SELECT name FROM worlds WHERE id = ?`).get(world.id) as { name: string }
    expect(row.name).toBe('Mundo Teto')
    restored.close()
    db.close()
  })

  it('dois backups ao mesmo tempo não se atropelam', async () => {
    const db = openTestDb()
    createWorld(db, { name: 'Mundo Fila' })
    const dataDir = mkdtempSync(join(tmpdir(), 'atlas-data-'))
    seedMedia(dataDir, { 'aa/um.png': 'um' })
    const [a, b] = await Promise.all([autoBackup(db, dataDir), autoBackup(db, dataDir)])
    expect(a.path).not.toBe(b.path)
    expect(existsSync(join(a.path, 'atlas.db'))).toBe(true)
    expect(existsSync(join(b.path, 'atlas.db'))).toBe(true)
    // O segundo da fila já reaproveita a mídia do primeiro.
    expect(b.reusedFiles).toBe(1)
    db.close()
  })

  it('backup que falha no meio não fica fingindo ser válido', () => {
    const backup = readSource('packages/core/src/services/backup.ts')
    expect(backup).toContain('rmSync(destDir, { recursive: true, force: true })')
    expect(backup).toContain('media-manifest.json')
  })

  it('versão raiz 1.0.17', () => {
    const pkg = JSON.parse(readSource('package.json')) as { version: string }
    const lock = JSON.parse(readSource('package-lock.json')) as {
      version: string
      packages: Record<string, { version: string }>
    }
    expect(pkg.version).toBe('1.0.40')
    expect(lock.version).toBe('1.0.40')
    expect(lock.packages[''].version).toBe('1.0.40')
    expect(readSource('CHANGELOG.md')).toContain('## 1.0.17')
    expect(readSource('README.md')).toContain('Versão atual: **1.0.40**')
    expect(readSource('README.md')).toContain('Current version: **1.0.40**')
  })
})
