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
import { copyFile, link, mkdir, readdir, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { checkIntegrity, getMeta, setMeta } from '../db/connection'
import { ensureBaseSchema, ensure0611 } from '../db/migrations'
import { runEnsuresBeforeImport } from '../db/tableRegistry'
import { rebuildSearchIndex } from './store'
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
// `worldTransfer.ts`. Reexportado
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

/**
 * Teto de tamanho da pasta de backups automáticos (1.0.16, Fase 4
 * item 17): além de guardar no máximo 7, o conjunto não passa de
 * 2 GB — os mais antigos saem até caber. O backup mais recente
 * nunca é apagado pelo teto, mesmo se ele sozinho passar disso:
 * segurança primeiro, teto depois.
 */
export const MAX_AUTO_BACKUP_BYTES = 2 * 1024 * 1024 * 1024

/**
 * Caminho de entrada do zip é seguro? (0.6.66, item 21) Save é
 * arquivo que pode vir de outra pessoa: entrada com `../`, caminho
 * absoluto ou barra invertida não pode escrever fora da pasta de
 * mídia ao importar/restaurar.
 */
export function isSafeZipEntryName(name: string): boolean {
  if (!name || name.startsWith('/') || name.includes('\\')) return false
  if (/^[a-zA-Z]:/.test(name)) return false
  return !name.split('/').some((part) => part === '..' || part === '')
}

/** Junta `rel` dentro de `base`, ou null se escapar dela. */
function safeJoin(base: string, rel: string): string | null {
  const dest = resolve(base, rel)
  return dest === resolve(base) || dest.startsWith(resolve(base) + sep) ? dest : null
}

/**
 * Exportar não pula imagem faltando em silêncio (0.6.66, item 21):
 * se o arquivo sumiu da pasta de mídia, o save sairia incompleto sem
 * ninguém saber. Melhor avisar na hora, antes de gravar o zip.
 */
function assertMediaFilesExist(mediaDir: string, filePaths: string[]): void {
  const missing = [...new Set(filePaths)].filter((fp) => !existsSync(join(mediaDir, fp)))
  if (missing.length > 0) {
    throw new Error(
      `media-arquivo-faltando: ${missing.length} arquivo(s) de mídia não estão na pasta de dados (${missing.slice(0, 3).join(', ')}${missing.length > 3 ? '…' : ''}) — o save sairia incompleto`,
    )
  }
}

export interface BackupInfo {
  path: string
  createdAt: number
  /** Arquivos de mídia copiados de verdade neste backup (1.0.16). */
  copiedFiles?: number
  /** Arquivos reaproveitados do backup anterior, sem copiar (1.0.16). */
  reusedFiles?: number
  /** Bytes copiados de verdade (reaproveitado não conta). */
  copiedBytes?: number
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

/** Tamanho de uma árvore, sem contar duas vezes o mesmo arquivo ligado. */
function dirBytes(dir: string, seen: Set<string>): number {
  let total = 0
  let entries
  try {
    entries = readdirSync(dir, { withFileTypes: true })
  } catch {
    return 0
  }
  for (const entry of entries) {
    const abs = join(dir, entry.name)
    if (entry.isDirectory()) {
      total += dirBytes(abs, seen)
    } else if (entry.isFile()) {
      try {
        const st = statSync(abs)
        // Arquivo reaproveitado por link entre backups ocupa o disco
        // uma vez só — o teto mede o disco, não a soma lógica.
        const key = st.ino ? `${st.dev}:${st.ino}` : abs
        if (seen.has(key)) continue
        seen.add(key)
        total += st.size
      } catch {
        // Arquivo sumiu no meio da conta: não trava a poda.
      }
    }
  }
  return total
}

function pruneAutoBackups(
  backupsDir: string,
  keep = MAX_AUTO_BACKUPS,
  maxBytes = MAX_AUTO_BACKUP_BYTES,
): void {
  let all = listAutoBackups(backupsDir)
  for (const extra of all.slice(0, Math.max(0, all.length - keep))) {
    rmSync(extra, { recursive: true, force: true })
  }
  // Teto de tamanho (1.0.16): sai o mais antigo até caber, mas o
  // mais recente fica sempre — mesmo sozinho acima do teto.
  all = listAutoBackups(backupsDir)
  while (all.length > 1) {
    const seen = new Set<string>()
    const total = all.reduce((sum, dir) => sum + dirBytes(dir, seen), 0)
    if (total <= maxBytes) break
    rmSync(all[0], { recursive: true, force: true })
    all = all.slice(1)
  }
}

/* -------- mídia do backup: só copia o que falta (1.0.16) -------- */

interface MediaManifestEntry {
  size: number
  mtimeMs: number
}

/**
 * Cada backup guarda `media-manifest.json` com tamanho e data de cada
 * arquivo de mídia na hora do backup. No backup seguinte, arquivo com
 * mesmo caminho, tamanho e data é o mesmo arquivo — entra por link
 * (hardlink) a partir do backup anterior, sem copiar os bytes de
 * novo. Apagar o backup antigo não apaga o arquivo ligado no novo,
 * e apagar a mídia do app não toca nos backups. Se o link falhar
 * (disco/sistema que não aceita), copia normalmente.
 */
const MEDIA_MANIFEST = 'media-manifest.json'

function readMediaManifest(backupDir: string | null): Record<string, MediaManifestEntry> {
  if (!backupDir) return {}
  try {
    const parsed = JSON.parse(readFileSync(join(backupDir, MEDIA_MANIFEST), 'utf-8')) as unknown
    if (parsed && typeof parsed === 'object') return parsed as Record<string, MediaManifestEntry>
  } catch {
    // Backup antigo, sem manifesto: copia tudo desta vez e o próximo
    // já reaproveita.
  }
  return {}
}

async function listMediaFiles(srcDir: string): Promise<{ rel: string; size: number; mtimeMs: number }[]> {
  const out: { rel: string; size: number; mtimeMs: number }[] = []
  async function walk(dir: string): Promise<void> {
    let entries
    try {
      entries = await readdir(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      const abs = join(dir, entry.name)
      if (entry.isDirectory()) await walk(abs)
      else if (entry.isFile()) {
        const st = await stat(abs)
        out.push({ rel: relative(srcDir, abs), size: st.size, mtimeMs: Math.round(st.mtimeMs) })
      }
    }
  }
  await walk(srcDir)
  return out
}

async function copyMediaIncremental(
  srcDir: string,
  destDir: string,
  previousDir: string | null,
): Promise<{ copiedFiles: number; reusedFiles: number; copiedBytes: number; manifest: Record<string, MediaManifestEntry> }> {
  const files = await listMediaFiles(srcDir)
  const previous = readMediaManifest(previousDir)
  const manifest: Record<string, MediaManifestEntry> = {}
  let copiedFiles = 0
  let reusedFiles = 0
  let copiedBytes = 0
  // Poucos arquivos por vez: o backup roda com a janela aberta
  // (1.0.16) e não pode travar o uso do app.
  const CONCURRENCY = 8
  let index = 0
  async function worker(): Promise<void> {
    while (index < files.length) {
      const file = files[index++]
      manifest[file.rel] = { size: file.size, mtimeMs: file.mtimeMs }
      const dest = join(destDir, file.rel)
      await mkdir(dirname(dest), { recursive: true })
      const before = previous[file.rel]
      const unchanged = before && before.size === file.size && before.mtimeMs === file.mtimeMs
      if (unchanged && previousDir) {
        try {
          await link(join(previousDir, 'media', file.rel), dest)
          reusedFiles++
          continue
        } catch {
          // Sem link neste disco/sistema: copia, como antes.
        }
      }
      await copyFile(join(srcDir, file.rel), dest)
      copiedFiles++
      copiedBytes += file.size
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, files.length) }, worker))
  return { copiedFiles, reusedFiles, copiedBytes, manifest }
}

/**
 * Backup automático (revisão, item 2).
 * Usa `db.backup()` — cópia segura com o banco aberto e com WAL.
 * NUNCA copie o arquivo .db com copyFileSync enquanto o app roda: o -wal
 * pode deixar a cópia inconsistente.
 *
 * 1.0.16 (Fase 4, item 17): a mídia só copia o que falta (o resto é
 * reaproveitado do backup anterior), a poda respeita teto de tamanho
 * e backups do mesmo lugar rodam um de cada vez — o de abertura, o
 * de fechamento e o manual não se atropelam mais.
 */
const autoBackupChains = new Map<string, Promise<unknown>>()

export function autoBackup(
  db: Database.Database,
  dataDir: string,
  opts: { keep?: number; maxBytes?: number } = {},
): Promise<BackupInfo> {
  const previous = autoBackupChains.get(dataDir) ?? Promise.resolve()
  const run = previous.then(
    () => autoBackupOnce(db, dataDir, opts),
    () => autoBackupOnce(db, dataDir, opts),
  )
  autoBackupChains.set(
    dataDir,
    run.catch(() => undefined),
  )
  return run
}

async function autoBackupOnce(
  db: Database.Database,
  dataDir: string,
  opts: { keep?: number; maxBytes?: number },
): Promise<BackupInfo> {
  // Auto-cura: se o banco veio do Atlas antigo (sem `meta`), cria o que
  // falta antes de qualquer coisa — o backup nunca pode quebrar o app.
  ensureBaseSchema(db)
  const backupsDir = join(dataDir, 'backups')
  mkdirSync(backupsDir, { recursive: true })
  const previousDir = latestAutoBackup(dataDir)
  // Nome único mesmo com dois backups no mesmo milissegundo: nunca
  // sobrescrever um backup existente por colisão de nome.
  let destDir = join(backupsDir, `atlas-${stamp()}`)
  for (let n = 2; existsSync(destDir); n++) destDir = join(backupsDir, `atlas-${stamp()}-${n}`)
  mkdirSync(destDir, { recursive: true })
  try {
    const destDb = join(destDir, 'atlas.db')
    await db.backup(destDb)
    const media = await copyMediaIncremental(join(dataDir, 'media'), join(destDir, 'media'), previousDir)
    writeFileSync(join(destDir, MEDIA_MANIFEST), JSON.stringify(media.manifest), 'utf-8')
    pruneAutoBackups(backupsDir, opts.keep ?? MAX_AUTO_BACKUPS, opts.maxBytes ?? MAX_AUTO_BACKUP_BYTES)
    const createdAt = Date.now()
    setMeta(db, 'lastBackupAt', String(createdAt))
    return {
      path: destDir,
      createdAt,
      copiedFiles: media.copiedFiles,
      reusedFiles: media.reusedFiles,
      copiedBytes: media.copiedBytes,
    }
  } catch (err) {
    // Backup que falhou no meio não fica na pasta fingindo ser válido
    // (o "mais recente" poderia ser ele, incompleto).
    rmSync(destDir, { recursive: true, force: true })
    throw err
  }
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
  const mediaRows = (tables.media ?? []) as { file_path: string }[]
  assertMediaFilesExist(mediaDir, mediaRows.map((r) => r.file_path))
  const zip = new AdmZip()
  zip.addFile('tables.json', Buffer.from(JSON.stringify(manifest), 'utf-8'))
  const seen = new Set<string>()
  for (const row of mediaRows) {
    if (seen.has(row.file_path)) continue
    seen.add(row.file_path)
    const abs = join(mediaDir, row.file_path)
    // Preserva o caminho por conteúdo (media/<hh>/<hash><ext>).
    zip.addLocalFile(abs, join('media', dirname(row.file_path)))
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
 * é montado em `worldTransfer.ts`.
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
  assertMediaFilesExist(mediaDir, mediaFilePaths)
  mkdirSync(dirname(destZip), { recursive: true })
  const zip = new AdmZip()
  zip.addFile('tables.json', Buffer.from(JSON.stringify(manifest), 'utf-8'))
  for (const filePath of mediaFilePaths) {
    const abs = join(mediaDir, filePath)
    zip.addLocalFile(abs, join('media', dirname(filePath)))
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
    // Caminho de entrada conferido (0.6.66, item 21): nada de `../`
    // escrevendo fora da pasta de mídia na importação.
    for (const e of zip.getEntries()) {
      const name = e.isDirectory ? e.entryName.replace(/\/$/, '') : e.entryName
      if (!isSafeZipEntryName(name)) problems.push('backup-caminho-invalido')
    }
    const entry = zip.getEntry('tables.json')
    if (!entry) return { ok: false, problems: [...problems, 'backup-manifest-ausente'] }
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
  runEnsuresBeforeImport(db)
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
        const dest = safeJoin(tmpMedia, rel)
        if (!dest) throw new Error('backup-caminho-invalido: caminho fora da pasta de mídia no save')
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
    // Busca refeita do zero (0.6.66, item 21): o índice FTS não vem
    // no save — sem isto, a busca achava card que não existe mais e
    // não achava o card restaurado.
    rebuildSearchIndex(db)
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
  // no banco pela lógica de worldTransfer.ts.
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
    const dest = safeJoin(mediaDir, rel)
    if (!dest) throw new Error('backup-caminho-invalido: caminho fora da pasta de mídia no save')
    if (existsSync(dest)) continue
    mkdirSync(dirname(dest), { recursive: true })
    writeFileSync(dest, entry.getData())
    mediaImported++
  }
  const summary = importWorldManifest(db, manifest)
  return { ...summary, mediaImported, checkpoint: checkpoint.path }
}
