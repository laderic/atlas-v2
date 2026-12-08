import type Database from 'better-sqlite3'
import { SCHEMA_V1 } from './schema'

export interface Migration {
  version: number
  sql: string
}

/** Adicione novas migrações no fim da lista. Nunca edite as antigas. */
export const MIGRATIONS: Migration[] = [
  { version: 1, sql: SCHEMA_V1 },
  // v2 (0.2.2): capa de imagem/vídeo do card.
  {
    version: 2,
    sql: `ALTER TABLE cards ADD COLUMN cover_media_id TEXT REFERENCES media(id) ON DELETE SET NULL;`,
  },
]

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

/**
 * Garante que todas as tabelas da v1 existam, sem depender do
 * `user_version` — idempotente, pode rodar em qualquer banco.
 *
 * Por quê (0.2.1): o Atlas antigo NÃO tem a tabela `meta`, mas tem
 * `user_version = 10` (dez migrações próprias), e o instalador novo tem o
 * mesmo `productName` ("Atlas") — ou seja, o mesmo caminho de dados. Quando
 * o usuário abre o recomeço pela primeira vez, ele abre o banco ANTIGO:
 * `runMigrations` pula a v1 (1 não é > 10) e a `meta` nunca é criada. O
 * primeiro backup então quebra com "no such table: meta" (o `setMeta` do
 * `autoBackup` e o `readTables` do export batem na tabela ausente), mesmo
 * o app abrindo e mostrando os mundos antigos normalmente.
 *
 * A correção é criar o que falta (só o que falta — `IF NOT EXISTS` nunca
 * apaga dados) na abertura do banco, antes de qualquer backup. Bancos
 * criados por builds quebradas, sem alguma tabela, ganham a tabela do
 * mesmo jeito.
 */
export function ensureBaseSchema(db: Database.Database): void {
  const sql = SCHEMA_V1.replace(/CREATE TABLE /g, 'CREATE TABLE IF NOT EXISTS ')
    .replace(/CREATE VIRTUAL TABLE /g, 'CREATE VIRTUAL TABLE IF NOT EXISTS ')
    .replace(/CREATE INDEX /g, 'CREATE INDEX IF NOT EXISTS ')
  db.exec(sql)
  ensureCardCoverColumn(db)
}

/**
 * Garante a coluna `cover_media_id` em `cards` (migração v2, 0.2.2), mesmo
 * em bancos cujo `user_version` já passou de 2 — é o caso do banco do Atlas
 * antigo (`user_version = 10`), em que o `runMigrations` pula a v2 como
 * pulava a v1. Idempotente: só altera quando a coluna não existe.
 */
export function ensureCardCoverColumn(db: Database.Database): void {
  const cols = db.pragma('table_info(cards)') as { name: string }[]
  if (!cols.some((c) => c.name === 'cover_media_id')) {
    db.exec(`ALTER TABLE cards ADD COLUMN cover_media_id TEXT REFERENCES media(id) ON DELETE SET NULL`)
  }
}
