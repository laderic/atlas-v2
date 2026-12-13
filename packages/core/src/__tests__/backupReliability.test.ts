import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runMigrations } from '@atlas/core/db/migrations'
import { IntegrityError, openDatabase } from '@atlas/core/db/connection'
import { setMeta } from '@atlas/core/db/initialize'
import {
  autoBackup,
  backupReminderState,
  latestAutoBackup,
  restoreLatestAutoBackupFile,
} from '@atlas/core/services/backup'
import { createWorld, listWorlds } from '@atlas/core/services/store'

const DAY = 86_400_000

function openTestDb(): Database.Database {
  const db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db)
  return db
}

describe('lembrete de backup antigo (0.6.16)', () => {
  it('não lembra sem mundos, mesmo sem backup nenhum', () => {
    const db = openTestDb()
    const state = backupReminderState(db)
    expect(state.stale).toBe(false)
    expect(state.lastBackupAt).toBeNull()
    db.close()
  })

  it('lembra quando há mundo e nunca houve backup automático', () => {
    const db = openTestDb()
    createWorld(db, { name: 'Mundo Sem Backup' })
    const state = backupReminderState(db)
    expect(state.stale).toBe(true)
    expect(state.daysSince).toBeNull()
    expect(state.worldCount).toBe(1)
    db.close()
  })

  it('não lembra com backup recente e lembra depois de 7 dias', () => {
    const db = openTestDb()
    createWorld(db, { name: 'Mundo Com Backup' })
    const now = Date.now()
    setMeta(db, 'lastBackupAt', String(now - 3 * DAY))
    expect(backupReminderState(db, now).stale).toBe(false)
    setMeta(db, 'lastBackupAt', String(now - 7 * DAY))
    expect(backupReminderState(db, now).stale).toBe(false)
    setMeta(db, 'lastBackupAt', String(now - 8 * DAY))
    const state = backupReminderState(db, now)
    expect(state.stale).toBe(true)
    expect(state.daysSince).toBe(8)
    db.close()
  })

  it('lastBackupAt inválido conta como nunca houve', () => {
    const db = openTestDb()
    createWorld(db, { name: 'Mundo Meta Quebrada' })
    setMeta(db, 'lastBackupAt', 'ontem')
    const state = backupReminderState(db)
    expect(state.stale).toBe(true)
    expect(state.lastBackupAt).toBeNull()
    db.close()
  })
})

describe('restaurar backup com banco corrompido (0.6.16)', () => {
  it('preserva o corrompido renomeado (com -wal/-shm) e o backup abre com os mundos', async () => {
    const dataDir = mkdtempSync(join(tmpdir(), 'atlas-corrupt-'))
    const dbPath = join(dataDir, 'atlas.db')
    const db = openDatabase(dbPath)
    createWorld(db, { name: 'Mundo Salvo' })
    await autoBackup(db, dataDir)
    db.close()
    expect(latestAutoBackup(dataDir)).not.toBeNull()

    // Corrompe o arquivo e deixa -wal/-shm velhos ao lado.
    writeFileSync(dbPath, 'isto não é um banco sqlite')
    expect(() => openDatabase(dbPath)).toThrow(IntegrityError)
    // -wal/-shm velhos ao lado (a tentativa de abertura pode consumir os
    // que existiam; os que estiverem lá na restauração vão junto).
    writeFileSync(`${dbPath}-wal`, 'wal velho')
    writeFileSync(`${dbPath}-shm`, 'shm velho')

    const { backupDir, preservedPath } = restoreLatestAutoBackupFile(dataDir, dbPath)
    expect(backupDir).toBe(latestAutoBackup(dataDir))
    expect(preservedPath).toContain('atlas-corrompido-')
    expect(readFileSync(preservedPath, 'utf-8')).toBe('isto não é um banco sqlite')
    expect(readFileSync(`${preservedPath}-wal`, 'utf-8')).toBe('wal velho')
    expect(readFileSync(`${preservedPath}-shm`, 'utf-8')).toBe('shm velho')
    expect(existsSync(`${dbPath}-wal`)).toBe(false)

    const restored = openDatabase(dbPath)
    expect(listWorlds(restored).map((w) => w.name)).toEqual(['Mundo Salvo'])
    restored.close()
  })

  it('sem backup automático, lança e não toca em nada', () => {
    const dataDir = mkdtempSync(join(tmpdir(), 'atlas-sem-backup-'))
    const dbPath = join(dataDir, 'atlas.db')
    writeFileSync(dbPath, 'corrompido')
    expect(() => restoreLatestAutoBackupFile(dataDir, dbPath)).toThrow(/sem-backup-automatico/)
    expect(readFileSync(dbPath, 'utf-8')).toBe('corrompido')
  })

  it('escolhe o backup automático mais recente', async () => {
    const dataDir = mkdtempSync(join(tmpdir(), 'atlas-mais-recente-'))
    const dbPath = join(dataDir, 'atlas.db')
    const db = openDatabase(dbPath)
    createWorld(db, { name: 'Primeiro' })
    await autoBackup(db, dataDir)
    createWorld(db, { name: 'Segundo' })
    await autoBackup(db, dataDir)
    db.close()

    writeFileSync(dbPath, 'corrompido')
    restoreLatestAutoBackupFile(dataDir, dbPath)
    const restored = openDatabase(dbPath)
    expect(listWorlds(restored).map((w) => w.name).sort()).toEqual(['Primeiro', 'Segundo'])
    restored.close()
  })
})
