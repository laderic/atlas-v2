import AdmZip from 'adm-zip'
import type Database from 'better-sqlite3'
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { checkIntegrity, getMeta, setMeta } from '../db/connection'
import { ensureBaseSchema, ensure061Tables, ensure0610, ensure0611, ensure0617, ensure0621, ensure0624, ensure0627, ensure0629, ensure068, ensureCharacterSheetsTable, ensurePhase3Tables } from '../db/migrations'
import { copyMediaDir } from './media'
import {
  BACKUP_FORMAT,
  BACKUP_TABLES,
  BACKUP_VERSION,
  buildPlayerWorldManifest,
  buildWorldManifest,
  filterTablesForPlayer,
  importWorldManifest,
  readTables,
  verifyManifest,
  type BackupManifest,
  type SaveImportSummary,
} from './worldTransfer'

// A lógica sem disco (manifesto, validação, mescla de um mundo) mora em
// `worldTransfer.ts` desde a 0.7.0 — o mobile usa a mesma. Reexportado
// daqui porque testes e telas já importavam destes nomes por este módulo.
export {
  BACKUP_FORMAT,
  BACKUP_TABLES,
  BACKUP_VERSION,
  readTables,
  readWorldTables,
  type BackupManifest,
  type SaveImportSummary,
} from './worldTransfer'

export const MAX_AUTO_BACKUPS = 7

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

/* -------- fechamento da confiabilidade (0.6.16) -------- */

/** Dias sem backup automático antes de o app lembrar de exportar um. */
export const BACKUP_REMINDER_DAYS = 7

export interface BackupReminderState {
  /** `true` quando vale mostrar o lembrete nesta abertura. */
  stale: boolean
  /** Epoch ms do último backup automático, ou `null` se nunca houve. */
  lastBackupAt: number | null
  /** Dias inteiros desde o último backup (null se nunca houve). */
  daysSince: number | null
  worldCount: number
}

/**
 * Estado do lembrete de backup antigo (0.6.16), lido ANTES do backup
 * automático da abertura — depois dele o `lastBackupAt` é sempre agora.
 * Lembra quando já há mundos e o último backup automático tem mais de
 * 7 dias, ou nunca houve um: o backup automático mora no mesmo disco,
 * então o lembrete é para exportar uma cópia para fora dele.
 */
export function backupReminderState(db: Database.Database, now = Date.now()): BackupReminderState {
  ensureBaseSchema(db)
  const raw = getMeta(db, 'lastBackupAt')
  const parsed = raw === null ? NaN : Number(raw)
  const lastBackupAt = Number.isFinite(parsed) && parsed > 0 ? parsed : null
  const row = db.prepare(`SELECT COUNT(*) AS n FROM worlds`).get() as { n: number }
  const worldCount = row.n
  const daysSince = lastBackupAt === null ? null : Math.floor((now - lastBackupAt) / 86_400_000)
  const stale = worldCount > 0 && (lastBackupAt === null || now - lastBackupAt > BACKUP_REMINDER_DAYS * 86_400_000)
  return { stale, lastBackupAt, daysSince, worldCount }
}

export interface CorruptRestoreResult {
  /** Pasta do backup automático usado. */
  backupDir: string
  /** Para onde o arquivo corrompido foi guardado (nunca apagado). */
  preservedPath: string
}

/**
 * Restaura o `atlas.db` do backup automático mais recente por cima de um
 * banco corrompido (0.6.16). O arquivo corrompido NÃO é apagado: é
 * renomeado para `atlas-corrompido-<data>.db` (com os `-wal`/`-shm`
 * junto, para um WAL velho não contaminar o banco restaurado) e só
 * então o backup entra no lugar, via arquivo temporário + rename.
 * Lança `sem-backup-automatico` se não houver backup utilizável — nesse
 * caso nada é tocado.
 */
export function restoreLatestAutoBackupFile(
  dataDir: string,
  dbPath: string,
  now = new Date(),
): CorruptRestoreResult {
  const latest = latestAutoBackup(dataDir)
  const backupDb = latest ? join(latest, 'atlas.db') : null
  if (!latest || !backupDb || !existsSync(backupDb)) {
    throw new Error('sem-backup-automatico')
  }
  let preservedPath = join(dirname(dbPath), `atlas-corrompido-${stamp(now)}.db`)
  for (let n = 2; existsSync(preservedPath); n++) {
    preservedPath = join(dirname(dbPath), `atlas-corrompido-${stamp(now)}-${n}.db`)
  }
  if (existsSync(dbPath)) renameSync(dbPath, preservedPath)
  for (const suffix of ['-wal', '-shm']) {
    if (existsSync(dbPath + suffix)) renameSync(dbPath + suffix, preservedPath + suffix)
  }
  const tmpPath = `${dbPath}.restaurando`
  copyFileSync(backupDb, tmpPath)
  renameSync(tmpPath, dbPath)
  return { backupDir: latest, preservedPath }
}

/* ---------------- export em ZIP (formato v2) ---------------- */

/** Exporta o banco inteiro para um .zip: `tables.json` + cada mídia como entrada separada. */
export function exportBackupZip(
  db: Database.Database,
  mediaDir: string,
  destZip: string,
  opts?: { playerWorldId?: string },
): string {
  ensureBaseSchema(db)
  mkdirSync(dirname(destZip), { recursive: true })
  // Com o modo jogador ligado (0.6.28), até o save completo sai sem
  // os segredos daquele mundo — exportação nenhuma vaza segredo.
  const tables = opts?.playerWorldId
    ? filterTablesForPlayer(readTables(db), opts.playerWorldId)
    : readTables(db)
  const manifest: BackupManifest = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    createdAt: Date.now(),
    scope: 'full',
    ...(opts?.playerWorldId ? { playerCopy: true } : {}),
    tables,
  }
  const zip = new AdmZip()
  zip.addFile('tables.json', Buffer.from(JSON.stringify(manifest), 'utf-8'))
  const mediaRows = (tables.media ?? []) as { file_path: string }[]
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

/* ---------------- export de UM mundo (save do mundo, 0.2.6) ---------------- */

/**
 * Exporta UM mundo para um .zip (o "save" do mundo): o mundo, seus tipos,
 * pastas, cards, tags, links e só a mídia dele. O arquivo tem o mesmo
 * formato do backup completo, com `scope: 'world'` — importar ele em outro
 * Atlas (ou no mesmo) NÃO apaga os mundos que já existem lá. O manifesto
 * é montado em `worldTransfer.ts` (o mobile monta o mesmo, em memória).
 */
export function exportWorldZip(
  db: Database.Database,
  mediaDir: string,
  worldId: string,
  destZip: string,
  opts?: { playerCopy?: boolean },
): string {
  const { manifest, mediaFilePaths } = opts?.playerCopy
    ? buildPlayerWorldManifest(db, worldId)
    : buildWorldManifest(db, worldId)
  mkdirSync(dirname(destZip), { recursive: true })
  const zip = new AdmZip()
  zip.addFile('tables.json', Buffer.from(JSON.stringify(manifest), 'utf-8'))
  for (const filePath of mediaFilePaths) {
    const abs = join(mediaDir, filePath)
    if (existsSync(abs)) zip.addLocalFile(abs, join('media', dirname(filePath)))
  }
  zip.writeZip(destZip)
  return destZip
}

/* ---------------- validação ---------------- */

export interface BackupVerification {
  ok: boolean
  problems: string[]
}

/** Valida um backup SEM aplicar nada (revisão, gap 5). Problemas são CÓDIGOS (0.6.7) — o renderer traduz cada um pelo `translateError`. */
export function verifyBackupZip(zipPath: string): BackupVerification {
  const problems: string[] = []
  if (!existsSync(zipPath)) return { ok: false, problems: ['arquivo-not-found'] }
  let manifest: BackupManifest
  try {
    const zip = new AdmZip(zipPath)
    const entry = zip.getEntry('tables.json')
    if (!entry) return { ok: false, problems: ['backup-manifest-ausente'] }
    manifest = JSON.parse(entry.getData().toString('utf-8')) as BackupManifest
  } catch {
    return { ok: false, problems: ['backup-zip-invalido'] }
  }
  problems.push(...verifyManifest(manifest))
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
  // As tabelas do ensure (timeline_events_v1, character_sheets) não nascem
  // das migrações — um banco recém-migrado pode não tê-las. O restore
  // garante que existam antes de apagar/inserir, como a abertura do app.
  ensurePhase3Tables(db)
  ensureCharacterSheetsTable(db)
  ensure061Tables(db)
  ensure068(db)
  ensure0610(db)
  ensure0611(db)
  ensure0617(db)
  ensure0621(db)
  ensure0624(db)
  ensure0627(db)
  ensure0629(db)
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
    // Transação: só colunas que existem (PRAGMA table_info). Mundos e
    // cards entram com a capa zerada (a mídia ainda não foi inserida — a
    // FK de cover_media_id quebraria) e as capas são religadas depois.
    const covers: { table: 'worlds' | 'cards' | 'books'; column: 'cover_media_id' | 'back_media_id'; id: string; cover: string }[] = []
    db.transaction(() => {
      for (const table of BACKUP_TABLES) {
        const cols = (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name)
        // Tabela que não existe no banco de destino (ex.: de versão mais
        // nova) é pulada — o restore não pode quebrar por ela.
        if (cols.length === 0) continue
        db.prepare(`DELETE FROM ${table}`).run()
        for (const row of (manifest.tables[table] ?? []) as Record<string, unknown>[]) {
          if ((table === 'worlds' || table === 'cards' || table === 'books') && typeof row.cover_media_id === 'string' && row.cover_media_id) {
            covers.push({ table, column: 'cover_media_id', id: String(row.id), cover: row.cover_media_id })
          }
          if (table === 'books' && typeof row.back_media_id === 'string' && row.back_media_id) {
            covers.push({ table, column: 'back_media_id', id: String(row.id), cover: row.back_media_id })
          }
          const keys = Object.keys(row).filter((k) => cols.includes(k) && k !== 'cover_media_id' && k !== 'back_media_id')
          if (keys.length === 0) continue
          const placeholders = keys.map(() => '?').join(', ')
          db.prepare(`INSERT INTO ${table} (${keys.join(', ')}) VALUES (${placeholders})`).run(
            ...keys.map((k) => (typeof row[k] === 'object' && row[k] !== null ? JSON.stringify(row[k]) : row[k])),
          )
        }
      }
      for (const c of covers) {
        // Só religa quando a mídia referenciada existe no backup — um
        // backup incompleto não pode derrubar o restore inteiro por FK.
        const mediaExists = (db.prepare(`SELECT COUNT(*) AS n FROM media WHERE id = ?`).get(c.cover) as { n: number }).n > 0
        if (mediaExists) db.prepare(`UPDATE ${c.table} SET ${c.column} = ? WHERE id = ?`).run(c.cover, c.id)
      }
    })()
    // Backup antigo não tem width/height nos nós do quadro: preenche o
    // tamanho padrão de cada tipo (0.6.11), sem tocar no resto.
    ensure0611(db)
    // Só agora a mídia vai para o lugar, preservando a árvore por conteúdo.
    cpSync(tmpMedia, mediaDir, { recursive: true, force: true })
    if (!checkIntegrity(db)) {
      throw new Error('integrity-check-failed: a verificação de integridade falhou após o restore')
    }
  } catch (err) {
    rmSync(tmpDir, { recursive: true, force: true })
    throw err
  }
  rmSync(tmpDir, { recursive: true, force: true })
  return { checkpoint: checkpoint.path }
}

/* ---------------- importar um save da v2 (0.2.6) ---------------- */

/**
 * Importa um save da v2 (.zip do "Exportar"): o app decide pelo `scope`
 * do manifesto.
 * - Save COMPLETO (scope 'full' ou ausente): restaura tudo, substituindo
 *   os mundos atuais — com checkpoint de segurança antes, como o restore.
 * - Save DE UM MUNDO (scope 'world'): mescla — o mundo entra sem apagar
 *   nada do que já existe; se o mundo já existe (mesmo id), ele e os
 *   dependentes dele são pulados. Também com checkpoint antes.
 */
export async function importSaveZip(
  db: Database.Database,
  dataDir: string,
  zipPath: string,
): Promise<SaveImportSummary> {
  const verification = verifyBackupZip(zipPath)
  if (!verification.ok) {
    throw new Error(`backup-invalido: ${verification.problems.join('; ')}`)
  }
  const zip = new AdmZip(zipPath)
  const manifest = JSON.parse(zip.getEntry('tables.json')!.getData().toString('utf-8')) as BackupManifest
  const scope = manifest.scope === 'world' ? 'world' : 'full'

  if (scope === 'full') {
    const { checkpoint } = await restoreBackupZip(db, dataDir, zipPath)
    const tables = manifest.tables
    return {
      scope: 'full',
      worldsImported: (tables.worlds ?? []).length,
      worldsSkipped: 0,
      cardsImported: (tables.cards ?? []).length,
      typesImported: (tables.card_types ?? []).length,
      foldersImported: (tables.folders ?? []).length,
      mediaImported: (tables.media ?? []).length,
      tagsImported: (tables.tags ?? []).length,
      checkpoint,
    }
  }

  // Save de um mundo: mescla, sem apagar nada. Checkpoint de segurança
  // antes, mídia física primeiro (só os arquivos que faltam) e a mescla
  // no banco pela lógica compartilhada com o mobile (worldTransfer.ts).
  const checkpoint = await autoBackup(db, dataDir)
  // Mundo que já existe é pulado inteiro — nem a mídia é gravada, como
  // sempre foi (o resumo volta com mediaImported zerado).
  const worldId = String(manifest.worldId ?? '')
  const worldExists =
    worldId !== '' &&
    (db.prepare(`SELECT COUNT(*) AS n FROM worlds WHERE id = ?`).get(worldId) as { n: number }).n > 0
  if (worldExists) {
    return {
      scope: 'world',
      worldsImported: 0,
      worldsSkipped: 1,
      cardsImported: 0,
      typesImported: 0,
      foldersImported: 0,
      mediaImported: 0,
      tagsImported: 0,
      checkpoint: checkpoint.path,
    }
  }
  const mediaDir = join(dataDir, 'media')
  let mediaImported = 0
  for (const entry of zip.getEntries()) {
    if (!entry.entryName.startsWith('media/') || entry.isDirectory) continue
    const rel = entry.entryName.slice('media/'.length)
    const dest = join(mediaDir, rel)
    if (existsSync(dest)) continue
    mkdirSync(dirname(dest), { recursive: true })
    writeFileSync(dest, entry.getData())
    mediaImported++
  }
  const summary = importWorldManifest(db, manifest)
  return { ...summary, mediaImported, checkpoint: checkpoint.path }
}

/* ---------------- compatibilidade com o Atlas antigo (JSON v1) ---------------- */

export interface LegacyBackupV1 {
  format?: string
  version?: number
  tables?: Record<string, Record<string, unknown>[]>
  mediaFiles?: { path: string; data: string }[]
}

/** Valida um backup JSON v1 do Atlas antigo antes de apagar qualquer coisa. Problemas são CÓDIGOS (0.6.7). */
export function verifyLegacyJson(raw: string): BackupVerification {
  const problems: string[] = []
  let data: LegacyBackupV1
  try {
    data = JSON.parse(raw) as LegacyBackupV1
  } catch {
    return { ok: false, problems: ['backup-json-invalido'] }
  }
  if (!data.tables || typeof data.tables !== 'object') problems.push('backup-tabelas-ausentes')
  else {
    // `tags` é opcional aqui: backups da v1 sem ela (ou v2 antigas) ainda
    // restauram — o restore trata tabelas ausentes como vazias. O mesmo
    // vale para as tabelas de mapas e quadros (0.3.0), `map_terrain`
    // (0.3.2), a grade `map_terrain_grid` (0.3.3) e os caminhos
    // `map_paths` (0.3.4), e para as tabelas da Fase 3 (0.4.0) — e para
    // as metas diárias e o Rádio (0.6.1).
    const optional = new Set(['tags', 'maps', 'map_pins', 'map_stamps', 'map_terrain', 'map_terrain_grid', 'map_paths', 'boards', 'board_nodes', 'board_edges', 'board_node_edges', 'world_calendars', 'timeline_events', 'timeline_events_v1', 'quests', 'quest_cards', 'sessions', 'books', 'chapters', 'chapter_revisions', 'chapter_images', 'card_versions', 'card_sheets', 'character_sheets', 'documents', 'dice_rolls', 'roll_tables', 'wiki_blocks', 'daily_goals', 'radio_tracks'])
    for (const table of BACKUP_TABLES.filter((t) => !optional.has(t))) {
      if (!Array.isArray(data.tables[table])) problems.push('backup-tabela-ausente')
    }
  }
  for (const file of data.mediaFiles ?? []) {
    if (typeof file.data !== 'string' || !/^[A-Za-z0-9+/=]+$/.test(file.data)) {
      problems.push('backup-midia-base64-invalido')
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
  ensure0621(db)
  ensure0624(db)
  ensure0627(db)
  ensure0629(db)
  const checkpoint = await autoBackup(db, dataDir)
  const data = JSON.parse(raw) as LegacyBackupV1
  const mediaDir = join(dataDir, 'media')
  const tmpDir = mkdtempSync(join(tmpdir(), 'atlas-restore-'))
  try {
    const tables = data.tables as Record<string, Record<string, unknown>[]>
    // Mundos e cards entram com a capa zerada (a mídia ainda não foi
    // inserida — a FK de cover_media_id quebraria) e as capas são
    // religadas depois, como no restore do ZIP.
    const covers: { table: 'worlds' | 'cards' | 'books'; column: 'cover_media_id' | 'back_media_id'; id: string; cover: string }[] = []
    db.transaction(() => {
      for (const table of BACKUP_TABLES) {
        const cols = (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name)
        // Tabela que não existe no banco de destino é pulada, como no
        // restore do ZIP.
        if (cols.length === 0) continue
        db.prepare(`DELETE FROM ${table}`).run()
        for (const row of (tables[table] ?? []) as Record<string, unknown>[]) {
          if ((table === 'worlds' || table === 'cards' || table === 'books') && typeof row.cover_media_id === 'string' && row.cover_media_id) {
            covers.push({ table, column: 'cover_media_id', id: String(row.id), cover: row.cover_media_id })
          }
          if (table === 'books' && typeof row.back_media_id === 'string' && row.back_media_id) {
            covers.push({ table, column: 'back_media_id', id: String(row.id), cover: row.back_media_id })
          }
          const keys = Object.keys(row).filter((k) => cols.includes(k) && k !== 'cover_media_id' && k !== 'back_media_id')
          if (keys.length === 0) continue
          const placeholders = keys.map(() => '?').join(', ')
          db.prepare(`INSERT INTO ${table} (${keys.join(', ')}) VALUES (${placeholders})`).run(
            ...keys.map((k) => (typeof row[k] === 'object' && row[k] !== null ? JSON.stringify(row[k]) : row[k])),
          )
        }
      }
      for (const c of covers) {
        const mediaExists = (db.prepare(`SELECT COUNT(*) AS n FROM media WHERE id = ?`).get(c.cover) as { n: number }).n > 0
        if (mediaExists) db.prepare(`UPDATE ${c.table} SET ${c.column} = ? WHERE id = ?`).run(c.cover, c.id)
      }
    })()
    for (const file of data.mediaFiles ?? []) {
      const dest = join(mediaDir, file.path)
      mkdirSync(dirname(dest), { recursive: true })
      writeFileSync(dest, Buffer.from(file.data, 'base64'))
    }
    if (!checkIntegrity(db)) throw new Error('integrity-check-failed: a verificação de integridade falhou após o restore')
  } catch (err) {
    rmSync(tmpDir, { recursive: true, force: true })
    throw err
  }
  rmSync(tmpDir, { recursive: true, force: true })
  return { checkpoint: checkpoint.path }
}
