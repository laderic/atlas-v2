import AdmZip from 'adm-zip'
import type Database from 'better-sqlite3'
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { checkIntegrity, setMeta } from '../db/connection'
import { ensureBaseSchema } from '../db/migrations'
import { copyMediaDir } from './media'

export const BACKUP_FORMAT = 'atlas-backup'
export const BACKUP_VERSION = 2
export const MAX_AUTO_BACKUPS = 7

/** Tabelas incluídas no backup. O restore só aceita colunas que existem (PRAGMA). */
export const BACKUP_TABLES = ['meta', 'worlds', 'media', 'folders', 'card_types', 'cards', 'card_links', 'tags'] as const

export interface BackupInfo {
  path: string
  createdAt: number
}

function stamp(date = new Date()): string {
  const p = (n: number, w = 2) => String(n).padStart(w, '0')
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}-${p(date.getHours())}${p(date.getMinutes())}${p(date.getSeconds())}${p(date.getMilliseconds(), 3)}`
}

function listAutoBackups(backupsDir: string): string[] {
  if (!existsSync(backupsDir)) return []
  return readdirSync(backupsDir)
    .map((name) => join(backupsDir, name))
    .filter((p) => statSync(p).isDirectory())
    .sort()
}

function pruneAutoBackups(backupsDir: string, keep = MAX_AUTO_BACKUPS): void {
  const all = listAutoBackups(backupsDir)
  for (const extra of all.slice(0, Math.max(0, all.length - keep))) {
    rmSync(extra, { recursive: true, force: true })
  }
}

/**
 * Backup automático (revisão, item 2).
 * Usa `db.backup()` — cópia segura com o banco aberto e com WAL.
 * NUNCA copie o arquivo .db com copyFileSync enquanto o app roda: o -wal
 * pode deixar a cópia inconsistente.
 */
export async function autoBackup(
  db: Database.Database,
  dataDir: string,
  opts: { keep?: number } = {},
): Promise<BackupInfo> {
  // Auto-cura: se o banco veio do Atlas antigo (sem `meta`), cria o que
  // falta antes de qualquer coisa — o backup nunca pode quebrar o app.
  ensureBaseSchema(db)
  const backupsDir = join(dataDir, 'backups')
  mkdirSync(backupsDir, { recursive: true })
  // Nome único mesmo com dois backups no mesmo milissegundo: nunca
  // sobrescrever um backup existente por colisão de nome.
  let destDir = join(backupsDir, `atlas-${stamp()}`)
  for (let n = 2; existsSync(destDir); n++) destDir = join(backupsDir, `atlas-${stamp()}-${n}`)
  mkdirSync(destDir, { recursive: true })
  const destDb = join(destDir, 'atlas.db')
  await db.backup(destDb)
  copyMediaDir(join(dataDir, 'media'), join(destDir, 'media'))
  pruneAutoBackups(backupsDir, opts.keep ?? MAX_AUTO_BACKUPS)
  const createdAt = Date.now()
  setMeta(db, 'lastBackupAt', String(createdAt))
  return { path: destDir, createdAt }
}

export function latestAutoBackup(dataDir: string): string | null {
  const all = listAutoBackups(join(dataDir, 'backups'))
  return all.length > 0 ? all[all.length - 1] : null
}

/* ---------------- export em ZIP (formato v2) ---------------- */

export interface BackupManifest {
  format: typeof BACKUP_FORMAT
  version: typeof BACKUP_VERSION
  createdAt: number
  tables: Record<string, Record<string, unknown>[]>
}

/** Lê todas as tabelas do banco para o manifesto (sem base64: a mídia vai como entradas do ZIP). */
export function readTables(db: Database.Database): Record<string, Record<string, unknown>[]> {
  const tables: Record<string, Record<string, unknown>[]> = {}
  for (const table of BACKUP_TABLES) {
    // Tolerante: se a tabela não existir (banco antigo ou incompleto), o
    // backup registra a tabela vazia em vez de quebrar com "no such table".
    // O `ensureBaseSchema` já cria o que falta na abertura, então na prática
    // isto só acontece em bancos abertos por fora do `openDatabase`.
    const exists = (db.prepare(`SELECT COUNT(*) AS n FROM sqlite_master WHERE type IN ('table', 'virtual table') AND name = ?`).get(table) as { n: number }).n > 0
    tables[table] = exists ? (db.prepare(`SELECT * FROM ${table}`).all() as Record<string, unknown>[]) : []
  }
  return tables
}

/** Exporta o banco inteiro para um .zip: `tables.json` + cada mídia como entrada separada. */
export function exportBackupZip(db: Database.Database, mediaDir: string, destZip: string): string {
  ensureBaseSchema(db)
  mkdirSync(dirname(destZip), { recursive: true })
  const manifest: BackupManifest = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    createdAt: Date.now(),
    tables: readTables(db),
  }
  const zip = new AdmZip()
  zip.addFile('tables.json', Buffer.from(JSON.stringify(manifest), 'utf-8'))
  const mediaRows = db.prepare(`SELECT file_path FROM media`).all() as { file_path: string }[]
  const seen = new Set<string>()
  for (const row of mediaRows) {
    if (seen.has(row.file_path)) continue
    seen.add(row.file_path)
    const abs = join(mediaDir, row.file_path)
    // Preserva o caminho por conteúdo (media/<hh>/<hash><ext>).
    if (existsSync(abs)) zip.addLocalFile(abs, join('media', dirname(row.file_path)))
  }
  zip.writeZip(destZip)
  return destZip
}

/* ---------------- validação ---------------- */

export interface BackupVerification {
  ok: boolean
  problems: string[]
}

/** Valida um backup SEM aplicar nada (revisão, gap 5). */
export function verifyBackupZip(zipPath: string): BackupVerification {
  const problems: string[] = []
  if (!existsSync(zipPath)) return { ok: false, problems: ['arquivo não encontrado'] }
  let manifest: BackupManifest
  try {
    const zip = new AdmZip(zipPath)
    const entry = zip.getEntry('tables.json')
    if (!entry) return { ok: false, problems: ['tables.json ausente'] }
    manifest = JSON.parse(entry.getData().toString('utf-8')) as BackupManifest
  } catch {
    return { ok: false, problems: ['arquivo ZIP inválido ou corrompido'] }
  }
  if (manifest.format !== BACKUP_FORMAT) problems.push(`formato inválido: ${String(manifest.format)}`)
  if (manifest.version !== BACKUP_VERSION) problems.push(`versão não suportada: ${String(manifest.version)}`)
  if (!manifest.tables || typeof manifest.tables !== 'object') {
    problems.push('tabelas ausentes')
  } else {
    // 'tags' é opcional: backups da 0.2.2 e anteriores não a tinham (v3).
    for (const table of BACKUP_TABLES.filter((t) => t !== 'tags')) {
      if (!Array.isArray(manifest.tables[table])) problems.push(`tabela ausente: ${table}`)
    }
  }
  return { ok: problems.length === 0, problems }
}

/* ---------------- restore atômico ---------------- */

/**
 * Restaura um backup .zip de forma atômica (revisão, itens 2 e 5):
 * 1. Checkpoint: backup automático do estado atual, antes de apagar qualquer coisa.
 * 2. Validação completa do arquivo.
 * 3. Mídia extraída para uma pasta temporária.
 * 4. Transação do banco (rollback automático se falhar).
 * 5. Só então a mídia vai para o lugar. Se qualquer passo falhar, o banco
 *    continua intacto e a pasta temporária é apagada.
 */
export async function restoreBackupZip(
  db: Database.Database,
  dataDir: string,
  zipPath: string,
): Promise<{ checkpoint: string }> {
  const verification = verifyBackupZip(zipPath)
  if (!verification.ok) {
    throw new Error(`backup-invalido: ${verification.problems.join('; ')}`)
  }
  const checkpoint = await autoBackup(db, dataDir)
  const mediaDir = join(dataDir, 'media')
  const tmpDir = mkdtempSync(join(tmpdir(), 'atlas-restore-'))
  const tmpMedia = join(tmpDir, 'media')
  try {
    const zip = new AdmZip(zipPath)
    const manifest = JSON.parse(zip.getEntry('tables.json')!.getData().toString('utf-8')) as BackupManifest
    // Mídia primeiro, numa pasta temporária, preservando o caminho por conteúdo.
    mkdirSync(tmpMedia, { recursive: true })
    for (const entry of zip.getEntries()) {
      if (entry.entryName.startsWith('media/') && !entry.isDirectory) {
        const rel = entry.entryName.slice('media/'.length)
        const dest = join(tmpMedia, rel)
        mkdirSync(dirname(dest), { recursive: true })
        writeFileSync(dest, entry.getData())
      }
    }
    // Transação: só colunas que existem (PRAGMA table_info).
    db.transaction(() => {
      for (const table of BACKUP_TABLES) {
        const cols = (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name)
        db.prepare(`DELETE FROM ${table}`).run()
        for (const row of (manifest.tables[table] ?? []) as Record<string, unknown>[]) {
          const keys = Object.keys(row).filter((k) => cols.includes(k))
          if (keys.length === 0) continue
          const placeholders = keys.map(() => '?').join(', ')
          db.prepare(`INSERT INTO ${table} (${keys.join(', ')}) VALUES (${placeholders})`).run(
            ...keys.map((k) => (typeof row[k] === 'object' && row[k] !== null ? JSON.stringify(row[k]) : row[k])),
          )
        }
      }
    })()
    // Só agora a mídia vai para o lugar, preservando a árvore por conteúdo.
    cpSync(tmpMedia, mediaDir, { recursive: true, force: true })
    if (!checkIntegrity(db)) {
      throw new Error('integrity-check-failed após o restore')
    }
  } catch (err) {
    rmSync(tmpDir, { recursive: true, force: true })
    throw err
  }
  rmSync(tmpDir, { recursive: true, force: true })
  return { checkpoint: checkpoint.path }
}

/* ---------------- compatibilidade com o Atlas antigo (JSON v1) ---------------- */

export interface LegacyBackupV1 {
  format?: string
  version?: number
  tables?: Record<string, Record<string, unknown>[]>
  mediaFiles?: { path: string; data: string }[]
}

/** Valida um backup JSON v1 do Atlas antigo antes de apagar qualquer coisa. */
export function verifyLegacyJson(raw: string): BackupVerification {
  const problems: string[] = []
  let data: LegacyBackupV1
  try {
    data = JSON.parse(raw) as LegacyBackupV1
  } catch {
    return { ok: false, problems: ['JSON inválido'] }
  }
  if (!data.tables || typeof data.tables !== 'object') problems.push('tabelas ausentes')
  else {
    // `tags` é opcional aqui: backups da v1 sem ela (ou v2 antigas) ainda
    // restauram — o restore trata tabelas ausentes como vazias.
    for (const table of BACKUP_TABLES.filter((t) => t !== 'tags')) {
      if (!Array.isArray(data.tables[table])) problems.push(`tabela ausente: ${table}`)
    }
  }
  for (const file of data.mediaFiles ?? []) {
    if (typeof file.data !== 'string' || !/^[A-Za-z0-9+/=]+$/.test(file.data)) {
      problems.push(`mídia com base64 inválido: ${file.path}`)
      break
    }
  }
  return { ok: problems.length === 0, problems }
}

/** Restaura um backup JSON v1 (com checkpoint prévio, como o ZIP). */
export async function restoreLegacyJson(
  db: Database.Database,
  dataDir: string,
  raw: string,
): Promise<{ checkpoint: string }> {
  const verification = verifyLegacyJson(raw)
  if (!verification.ok) throw new Error(`backup-invalido: ${verification.problems.join('; ')}`)
  const checkpoint = await autoBackup(db, dataDir)
  const data = JSON.parse(raw) as LegacyBackupV1
  const mediaDir = join(dataDir, 'media')
  const tmpDir = mkdtempSync(join(tmpdir(), 'atlas-restore-'))
  try {
    const tables = data.tables as Record<string, Record<string, unknown>[]>
    db.transaction(() => {
      for (const table of BACKUP_TABLES) {
        const cols = (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name)
        db.prepare(`DELETE FROM ${table}`).run()
        for (const row of (tables[table] ?? []) as Record<string, unknown>[]) {
          const keys = Object.keys(row).filter((k) => cols.includes(k))
          if (keys.length === 0) continue
          const placeholders = keys.map(() => '?').join(', ')
          db.prepare(`INSERT INTO ${table} (${keys.join(', ')}) VALUES (${placeholders})`).run(
            ...keys.map((k) => (typeof row[k] === 'object' && row[k] !== null ? JSON.stringify(row[k]) : row[k])),
          )
        }
      }
    })()
    for (const file of data.mediaFiles ?? []) {
      const dest = join(mediaDir, file.path)
      mkdirSync(dirname(dest), { recursive: true })
      writeFileSync(dest, Buffer.from(file.data, 'base64'))
    }
    if (!checkIntegrity(db)) throw new Error('integrity-check-failed após o restore')
  } catch (err) {
    rmSync(tmpDir, { recursive: true, force: true })
    throw err
  }
  rmSync(tmpDir, { recursive: true, force: true })
  return { checkpoint: checkpoint.path }
}
