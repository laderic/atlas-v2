import Database from 'better-sqlite3'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { IntegrityError, initializeDatabase } from './initialize'

export { IntegrityError, checkIntegrity, getMeta, setMeta } from './initialize'

/**
 * Abre (ou cria) o banco do desktop: arquivo com better-sqlite3, WAL +
 * FK ligados, e a preparação lógica compartilhada (`initializeDatabase`:
 * migrações, tabelas garantidas, normalizações e `integrity_check`).
 * Se a integridade falhar, fecha e relança — o chamador deve oferecer
 * restaurar um backup.
 *
 * O mobile não passa por aqui (não há Node nem arquivo SQLite direto):
 * ele abre o mesmo esquema pelo adaptador WASM e chama
 * `initializeDatabase` — ver db/database.ts.
 */
export function openDatabase(dbPath: string): Database.Database {
  mkdirSync(dirname(dbPath), { recursive: true })
  const db = new Database(dbPath)
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  try {
    initializeDatabase(db)
  } catch (err) {
    if (err instanceof IntegrityError) db.close()
    throw err
  }
  return db
}
