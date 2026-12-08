import Database from 'better-sqlite3'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { ensureBaseSchema, runMigrations } from './migrations'

export class IntegrityError extends Error {
  constructor() {
    super('integrity-check-failed: o banco de dados está corrompido')
    this.name = 'IntegrityError'
  }
}

/**
 * Abre (ou cria) o banco. WAL + FK ligados, migrações rodadas e
 * `integrity_check` na abertura (revisão, gap 5): se o resultado não for
 * 'ok', nada é escrito — o chamador deve oferecer restaurar um backup.
 */
export function openDatabase(dbPath: string): Database.Database {
  mkdirSync(dirname(dbPath), { recursive: true })
  const db = new Database(dbPath)
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  runMigrations(db)
  // Cria as tabelas da v1 que estiverem faltando (ex.: banco do Atlas
  // antigo, sem `meta` — ver ensureBaseSchema). Antes de qualquer uso.
  ensureBaseSchema(db)
  if (!checkIntegrity(db)) {
    db.close()
    throw new IntegrityError()
  }
  return db
}

/** `true` quando o banco está íntegro. */
export function checkIntegrity(db: Database.Database): boolean {
  const result = db.pragma('integrity_check', { simple: true }) as unknown
  return result === 'ok'
}

export function getMeta(db: Database.Database, key: string): string | null {
  const row = db.prepare('SELECT value FROM meta WHERE key = ?').get(key) as { value: string } | undefined
  return row ? row.value : null
}

export function setMeta(db: Database.Database, key: string, value: string): void {
  db.prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value)
}
