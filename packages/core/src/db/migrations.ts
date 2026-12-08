import type Database from 'better-sqlite3'
import { SCHEMA_V1 } from './schema'

export interface Migration {
  version: number
  sql: string
}

/** Adicione novas migrações no fim da lista. Nunca edite as antigas. */
export const MIGRATIONS: Migration[] = [{ version: 1, sql: SCHEMA_V1 }]

export const LATEST_VERSION = MIGRATIONS[MIGRATIONS.length - 1].version

export function currentVersion(db: Database.Database): number {
  return db.pragma('user_version', { simple: true }) as number
}

/** Roda as migrações pendentes, cada uma na sua transação. */
export function runMigrations(db: Database.Database): void {
  const current = currentVersion(db)
  for (const m of MIGRATIONS.filter((x) => x.version > current)) {
    db.transaction(() => {
      db.exec(m.sql)
      db.pragma(`user_version = ${m.version}`)
    })()
  }
}
