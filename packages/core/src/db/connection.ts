import Database from 'better-sqlite3'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { IntegrityError, checkIntegrity, initializeDatabase } from './initialize'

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
  try {
    // Integridade antes de qualquer escrita (0.6.16): nem o WAL é
    // ligado num banco corrompido antes de o usuário decidir.
    if (!checkIntegrity(db)) throw new IntegrityError()
    db.pragma('journal_mode = WAL')
    db.pragma('foreign_keys = ON')
    initializeDatabase(db)
  } catch (err) {
    db.close()
    throw err
  }
  return db
}
