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
import { ensureBaseSchema, ensure061Tables, ensure0610, ensure0611, ensure068, ensureCharacterSheetsTable, ensurePhase3Tables } from '../db/migrations'
import { copyMediaDir } from './media'
import { indexCard, rowToCard, syncCardLinks } from './store'

export const BACKUP_FORMAT = 'atlas-backup'
export const BACKUP_VERSION = 2
export const MAX_AUTO_BACKUPS = 7

/** Tabelas incluídas no backup. O restore só aceita colunas que existem (PRAGMA). */
export const BACKUP_TABLES = ['meta', 'worlds', 'media', 'folders', 'card_types', 'cards', 'card_links', 'tags', 'maps', 'map_pins', 'map_stamps', 'map_terrain', 'map_terrain_grid', 'map_paths', 'boards', 'board_nodes', 'board_edges', 'board_node_edges', 'world_calendars', 'timeline_events', 'timeline_events_v1', 'quests', 'quest_cards', 'sessions', 'books', 'chapters', 'chapter_revisions', 'card_versions', 'card_sheets', 'character_sheets', 'daily_goals', 'radio_tracks'] as const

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
  /**
   * Escopo do save (0.2.6): 'full' é o backup do app inteiro (todos os
   * mundos); 'world' é o save de UM mundo só. Backups antigos não têm
   * `scope` — são tratados como 'full'.
   */
  scope?: 'full' | 'world'
  /** Mundo do save, quando scope === 'world'. */
  worldId?: string
  worldName?: string
  tables: Record<string, Record<string, unknown>[]>
}

/** Resumo de uma importação de save da v2 (full ou de um mundo só). */
export interface SaveImportSummary {
  scope: 'full' | 'world'
  worldsImported: number
  worldsSkipped: number
  cardsImported: number
  typesImported: number
  foldersImported: number
  mediaImported: number
  tagsImported: number
  /** Backup de segurança feito antes de importar (caminho da pasta). */
  checkpoint: string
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
    scope: 'full',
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

/* ---------------- export de UM mundo (save do mundo, 0.2.6) ---------------- */

/** Lê só as linhas de um mundo — o save de um mundo é um ZIP com o mesmo formato do backup completo, mas filtrado. */
export function readWorldTables(db: Database.Database, worldId: string): Record<string, Record<string, unknown>[]> {
  const tables: Record<string, Record<string, unknown>[]> = { meta: [] }
  const world = db.prepare(`SELECT * FROM worlds WHERE id = ?`).get(worldId) as Record<string, unknown> | undefined
  tables.worlds = world ? [world] : []
  for (const table of ['media', 'folders', 'card_types', 'cards', 'tags', 'maps', 'boards', 'world_calendars', 'timeline_events', 'quests', 'sessions', 'books', 'character_sheets'] as const) {
    tables[table] = db.prepare(`SELECT * FROM ${table} WHERE world_id = ?`).all(worldId) as Record<string, unknown>[]
  }
  // Capítulos só dos livros deste mundo; revisões só desses capítulos;
  // cards ligados às quests só das quests deste mundo.
  const bookIds = new Set((tables.books as { id: string }[]).map((b) => String(b.id)))
  const questIds = new Set((tables.quests as { id: string }[]).map((q) => String(q.id)))
  tables.chapters = (db.prepare(`SELECT * FROM chapters`).all() as Record<string, unknown>[]).filter((r) => bookIds.has(String(r.book_id)))
  const chapterIds = new Set((tables.chapters as { id: string }[]).map((c) => String(c.id)))
  tables.chapter_revisions = (db.prepare(`SELECT * FROM chapter_revisions`).all() as Record<string, unknown>[]).filter((r) => chapterIds.has(String(r.chapter_id)))
  tables.quest_cards = (db.prepare(`SELECT * FROM quest_cards`).all() as Record<string, unknown>[]).filter((r) => questIds.has(String(r.quest_id)))
  // Pins, carimbos e terrenos só dos mapas deste mundo; nós e arestas só
  // dos quadros deste mundo (as tabelas não têm world_id).
  const mapIds = new Set((tables.maps as { id: string }[]).map((m) => String(m.id)))
  const boardIds = new Set((tables.boards as { id: string }[]).map((b) => String(b.id)))
  tables.map_pins = (db.prepare(`SELECT * FROM map_pins`).all() as Record<string, unknown>[]).filter((r) => mapIds.has(String(r.map_id)))
  tables.map_stamps = (db.prepare(`SELECT * FROM map_stamps`).all() as Record<string, unknown>[]).filter((r) => mapIds.has(String(r.map_id)))
  tables.map_terrain = (db.prepare(`SELECT * FROM map_terrain`).all() as Record<string, unknown>[]).filter((r) => mapIds.has(String(r.map_id)))
  tables.map_terrain_grid = (db.prepare(`SELECT * FROM map_terrain_grid`).all() as Record<string, unknown>[]).filter((r) => mapIds.has(String(r.map_id)))
  tables.map_paths = (db.prepare(`SELECT * FROM map_paths`).all() as Record<string, unknown>[]).filter((r) => mapIds.has(String(r.map_id)))
  tables.board_nodes = (db.prepare(`SELECT * FROM board_nodes`).all() as Record<string, unknown>[]).filter((r) => boardIds.has(String(r.board_id)))
  tables.board_edges = (db.prepare(`SELECT * FROM board_edges`).all() as Record<string, unknown>[]).filter((r) => boardIds.has(String(r.board_id)))
  // Ligações dos nós de texto/imagem/em branco (0.6.10) — tabela pode não
  // existir num banco aberto por fora do openDatabase; aí vai vazia.
  const nodeEdgesExists = (db.prepare(`SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'board_node_edges'`).get() as { n: number }).n > 0
  tables.board_node_edges = nodeEdgesExists
    ? (db.prepare(`SELECT * FROM board_node_edges`).all() as Record<string, unknown>[]).filter((r) => boardIds.has(String(r.board_id)))
    : []
  // Links só entre cards deste mundo (as duas pontas dentro dele).
  const cardIds = new Set((tables.cards as { id: string }[]).map((c) => String(c.id)))
  tables.card_links = (db.prepare(`SELECT * FROM card_links`).all() as Record<string, unknown>[]).filter(
    (row) => cardIds.has(String(row.source_card_id)) && cardIds.has(String(row.target_card_id)),
  )
  // Planilhas só dos cards deste mundo.
  tables.card_sheets = (db.prepare(`SELECT * FROM card_sheets`).all() as Record<string, unknown>[]).filter((r) => cardIds.has(String(r.card_id)))
  // Versões só dos cards deste mundo.
  tables.card_versions = (db.prepare(`SELECT * FROM card_versions`).all() as Record<string, unknown>[]).filter((r) => cardIds.has(String(r.card_id)))
  return tables
}

/**
 * Exporta UM mundo para um .zip (o "save" do mundo): o mundo, seus tipos,
 * pastas, cards, tags, links e só a mídia dele. O arquivo tem o mesmo
 * formato do backup completo, com `scope: 'world'` — importar ele em outro
 * Atlas (ou no mesmo) NÃO apaga os mundos que já existem lá.
 */
export function exportWorldZip(db: Database.Database, mediaDir: string, worldId: string, destZip: string): string {
  ensureBaseSchema(db)
  const world = db.prepare(`SELECT * FROM worlds WHERE id = ?`).get(worldId) as { name: string } | undefined
  if (!world) throw new Error('world-not-found')
  mkdirSync(dirname(destZip), { recursive: true })
  const tables = readWorldTables(db, worldId)
  const manifest: BackupManifest = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    createdAt: Date.now(),
    scope: 'world',
    worldId,
    worldName: world.name,
    tables,
  }
  const zip = new AdmZip()
  zip.addFile('tables.json', Buffer.from(JSON.stringify(manifest), 'utf-8'))
  const seen = new Set<string>()
  for (const row of tables.media as { file_path: string }[]) {
    if (seen.has(row.file_path)) continue
    seen.add(row.file_path)
    const abs = join(mediaDir, row.file_path)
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
  if (manifest.format !== BACKUP_FORMAT) problems.push('backup-formato-invalido')
  if (manifest.version !== BACKUP_VERSION) problems.push('backup-versao-nao-suportada')
  // scope ausente = backup completo antigo; 'world' precisa dizer qual mundo.
  if (manifest.scope !== undefined && manifest.scope !== 'full' && manifest.scope !== 'world') {
    problems.push('backup-escopo-invalido')
  }
  if (manifest.scope === 'world' && typeof manifest.worldId !== 'string') problems.push('backup-mundo-sem-id')
  if (!manifest.tables || typeof manifest.tables !== 'object') {
    problems.push('backup-tabelas-ausentes')
  } else {
    // 'tags' é opcional: backups da 0.2.2 e anteriores não a tinham (v3).
    // As tabelas de mapas e quadros também são opcionais: saves da 0.2.6
    // e anteriores não as tinham (v4) — o restore trata tabelas ausentes
    // como vazias. O mesmo vale para `map_terrain` (v5, 0.3.2) e para a
    // grade de terreno `map_terrain_grid` (v6, 0.3.3) e para os
    // caminhos `map_paths` (v7, 0.3.4) e para as tabelas da Fase 3
    // (v8, 0.4.0): calendários, eventos, quests, sessões, livros,
    // capítulos e revisões — e para as metas diárias e o Rádio
    // (v11, 0.6.1): backups anteriores não as tinham.
    const optional = new Set(['tags', 'maps', 'map_pins', 'map_stamps', 'map_terrain', 'map_terrain_grid', 'map_paths', 'boards', 'board_nodes', 'board_edges', 'board_node_edges', 'world_calendars', 'timeline_events', 'timeline_events_v1', 'quests', 'quest_cards', 'sessions', 'books', 'chapters', 'chapter_revisions', 'card_versions', 'card_sheets', 'character_sheets', 'daily_goals', 'radio_tracks'])
    for (const table of BACKUP_TABLES.filter((t) => !optional.has(t))) {
      if (!Array.isArray(manifest.tables[table])) problems.push('backup-tabela-ausente')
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
  // As tabelas do ensure (timeline_events_v1, character_sheets) não nascem
  // das migrações — um banco recém-migrado pode não tê-las. O restore
  // garante que existam antes de apagar/inserir, como a abertura do app.
  ensurePhase3Tables(db)
  ensureCharacterSheetsTable(db)
  ensure061Tables(db)
  ensure068(db)
  ensure0610(db)
  ensure0611(db)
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
    const covers: { table: 'worlds' | 'cards'; id: string; cover: string }[] = []
    db.transaction(() => {
      for (const table of BACKUP_TABLES) {
        const cols = (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name)
        // Tabela que não existe no banco de destino (ex.: de versão mais
        // nova) é pulada — o restore não pode quebrar por ela.
        if (cols.length === 0) continue
        db.prepare(`DELETE FROM ${table}`).run()
        for (const row of (manifest.tables[table] ?? []) as Record<string, unknown>[]) {
          if ((table === 'worlds' || table === 'cards') && typeof row.cover_media_id === 'string' && row.cover_media_id) {
            covers.push({ table, id: String(row.id), cover: row.cover_media_id })
          }
          const keys = Object.keys(row).filter((k) => cols.includes(k) && k !== 'cover_media_id')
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
        if (mediaExists) db.prepare(`UPDATE ${c.table} SET cover_media_id = ? WHERE id = ?`).run(c.cover, c.id)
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

/** Insere as linhas de uma tabela que ainda não existem (por id). Devolve quantas entraram. */
function importSaveRows(
  db: Database.Database,
  table: string,
  rows: Record<string, unknown>[],
  skipCover = false,
): number {
  const cols = (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name)
  // Tabelas sem coluna `id` (ex.: `quest_cards`, `card_sheets` — a chave é
  // outro campo) não têm como pular duplicadas por id: insere direto.
  // Reimportar o mesmo save é seguro porque o mundo inteiro é pulado
  // quando já existe (worldExists), então não há duplicata para pular.
  const exists = cols.includes('id') ? db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE id = ?`) : null
  let inserted = 0
  for (const row of rows) {
    const id = row.id
    if (typeof id === 'string' && exists && (exists.get(id) as { n: number }).n > 0) continue
    const keys = Object.keys(row).filter((k) => cols.includes(k) && !(skipCover && k === 'cover_media_id'))
    if (keys.length === 0) continue
    const placeholders = keys.map(() => '?').join(', ')
    db.prepare(`INSERT INTO ${table} (${keys.join(', ')}) VALUES (${placeholders})`).run(
      ...keys.map((k) => {
        const v = row[k]
        return typeof v === 'object' && v !== null ? JSON.stringify(v) : v
      }),
    )
    inserted++
  }
  return inserted
}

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

  // Save de um mundo: mescla, sem apagar nada.
  // Mesmo motivo do restore: garante as tabelas do ensure antes de inserir.
  ensurePhase3Tables(db)
  ensureCharacterSheetsTable(db)
  ensure061Tables(db)
  ensure068(db)
  ensure0610(db)
  ensure0611(db)
  const checkpoint = await autoBackup(db, dataDir)
  const mediaDir = join(dataDir, 'media')
  const tables = manifest.tables
  const rowsOf = (t: string): Record<string, unknown>[] => (Array.isArray(tables[t]) ? tables[t] : [])
  const worldId = String(manifest.worldId ?? '')
  const worldExists =
    worldId !== '' &&
    (db.prepare(`SELECT COUNT(*) AS n FROM worlds WHERE id = ?`).get(worldId) as { n: number }).n > 0
  const summary: SaveImportSummary = {
    scope: 'world',
    worldsImported: 0,
    worldsSkipped: worldExists ? 1 : 0,
    cardsImported: 0,
    typesImported: 0,
    foldersImported: 0,
    mediaImported: 0,
    tagsImported: 0,
    checkpoint: checkpoint.path,
  }
  if (worldExists) return summary

  // Mídia física primeiro (fora da transação): só os arquivos que faltam.
  for (const entry of zip.getEntries()) {
    if (!entry.entryName.startsWith('media/') || entry.isDirectory) continue
    const rel = entry.entryName.slice('media/'.length)
    const dest = join(mediaDir, rel)
    if (existsSync(dest)) continue
    mkdirSync(dirname(dest), { recursive: true })
    writeFileSync(dest, entry.getData())
    summary.mediaImported++
  }

  // Ordem de inserção respeitando as FKs (foreign_keys = ON): o mundo
  // entra com a capa zerada (a mídia ainda não existe) e os cards também;
  // as capas são religadas no segundo passo, quando a mídia já está lá.
  const importedCardIds: string[] = []
  db.transaction(() => {
    summary.worldsImported = importSaveRows(db, 'worlds', rowsOf('worlds'), true)
    summary.typesImported = importSaveRows(db, 'card_types', rowsOf('card_types'))
    summary.foldersImported = importSaveRows(db, 'folders', rowsOf('folders'))
    importSaveRows(db, 'media', rowsOf('media'))
    summary.tagsImported = importSaveRows(db, 'tags', rowsOf('tags'))
    const before = db.prepare(`SELECT COUNT(*) AS n FROM cards`).get() as { n: number }
    importSaveRows(db, 'cards', rowsOf('cards'), true)
    const after = db.prepare(`SELECT COUNT(*) AS n FROM cards`).get() as { n: number }
    summary.cardsImported = after.n - before.n
    // Mapas e quadros (0.3.0): depois dos cards, que pins, nós e arestas
    // referenciam. As FKs de background_media_id dos mapas já existem
    // (a mídia entrou antes).
    importSaveRows(db, 'maps', rowsOf('maps'))
    importSaveRows(db, 'map_pins', rowsOf('map_pins'))
    importSaveRows(db, 'map_stamps', rowsOf('map_stamps'))
    importSaveRows(db, 'map_terrain', rowsOf('map_terrain'))
    importSaveRows(db, 'map_paths', rowsOf('map_paths'))
    // Grade de terreno (0.3.3): a PK é `map_id` (não há coluna `id`), então
    // não passa pelo importSaveRows — upsert direto por mapa.
    const gridUpsert = db.prepare(
      `INSERT INTO map_terrain_grid (map_id, cols, rows, data, updated_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(map_id) DO UPDATE SET cols = excluded.cols, rows = excluded.rows, data = excluded.data, updated_at = excluded.updated_at`,
    )
    for (const row of rowsOf('map_terrain_grid')) {
      gridUpsert.run(String(row.map_id ?? ''), Number(row.cols ?? 0), Number(row.rows ?? 0), String(row.data ?? ''), Number(row.updated_at ?? Date.now()))
    }
    importSaveRows(db, 'boards', rowsOf('boards'))
    importSaveRows(db, 'board_nodes', rowsOf('board_nodes'))
    importSaveRows(db, 'board_edges', rowsOf('board_edges'))
    importSaveRows(db, 'board_node_edges', rowsOf('board_node_edges'))
    // Fase 3 (0.4.0): calendário, eventos, quests, sessões, livros,
    // capítulos e revisões — depois dos cards, que eventos, quests e
    // sessões podem referenciar. `world_calendars` e `quest_cards` não
    // têm coluna `id` (a PK é world_id / o par quest+card); o
    // importSaveRows insere pelas colunas que existem.
    const calendarUpsert = db.prepare(
      `INSERT INTO world_calendars (world_id, config, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(world_id) DO UPDATE SET config = excluded.config, updated_at = excluded.updated_at`,
    )
    for (const row of rowsOf('world_calendars')) {
      calendarUpsert.run(String(row.world_id ?? ''), String(row.config ?? '{}'), Number(row.updated_at ?? Date.now()))
    }
    importSaveRows(db, 'timeline_events', rowsOf('timeline_events'))
    importSaveRows(db, 'quests', rowsOf('quests'))
    importSaveRows(db, 'quest_cards', rowsOf('quest_cards'))
    importSaveRows(db, 'sessions', rowsOf('sessions'))
    importSaveRows(db, 'books', rowsOf('books'))
    importSaveRows(db, 'chapters', rowsOf('chapters'))
    importSaveRows(db, 'chapter_revisions', rowsOf('chapter_revisions'))
    importSaveRows(db, 'card_versions', rowsOf('card_versions'))
    // Planilha da ficha: a PK é o card (não há coluna `id`); o
    // importSaveRows insere pelas colunas que existem.
    importSaveRows(db, 'card_sheets', rowsOf('card_sheets'))
    // Fichas de personagem (0.4.1): depois dos cards e da mídia, que a
    // ficha pode referenciar (card_id e file_media_id).
    importSaveRows(db, 'character_sheets', rowsOf('character_sheets'))
    // Links: INSERT OR IGNORE (a PK é o trio source/target/relation).
    const linkInsert = db.prepare(
      `INSERT OR IGNORE INTO card_links (source_card_id, target_card_id, relation) VALUES (?, ?, ?)`,
    )
    for (const row of rowsOf('card_links')) {
      const src = String(row.source_card_id ?? '')
      const dst = String(row.target_card_id ?? '')
      if (!src || !dst) continue
      linkInsert.run(src, dst, String(row.relation ?? 'mention'))
    }
    // Religa as capas (mundo e cards) agora que a mídia existe — só quando
    // a mídia referenciada existe de fato, para um save incompleto não
    // derrubar a importação inteira por FK.
    const mediaExists = (id: string) =>
      (db.prepare(`SELECT COUNT(*) AS n FROM media WHERE id = ?`).get(id) as { n: number }).n > 0
    for (const row of rowsOf('worlds')) {
      const cover = row.cover_media_id
      if (typeof cover === 'string' && cover && mediaExists(cover)) {
        db.prepare(`UPDATE worlds SET cover_media_id = ? WHERE id = ?`).run(cover, row.id)
      }
    }
    for (const row of rowsOf('cards')) {
      const cover = row.cover_media_id
      if (typeof cover === 'string' && cover && mediaExists(cover)) {
        db.prepare(`UPDATE cards SET cover_media_id = ? WHERE id = ?`).run(cover, row.id)
      }
      if (typeof row.id === 'string') importedCardIds.push(row.id)
    }
  })()

  // Save antigo não tem width/height nos nós do quadro (0.6.11).
  ensure0611(db)
  // Reindexa os cards importados (o índice FTS5 não vem no backup) e
  // resincroniza os links de menção.
  for (const cardId of importedCardIds) {
    const row = db.prepare(`SELECT * FROM cards WHERE id = ?`).get(cardId) as Record<string, unknown> | undefined
    if (!row) continue
    const card = rowToCard(row)
    indexCard(db, card)
    syncCardLinks(db, card)
  }
  return summary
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
    const optional = new Set(['tags', 'maps', 'map_pins', 'map_stamps', 'map_terrain', 'map_terrain_grid', 'map_paths', 'boards', 'board_nodes', 'board_edges', 'board_node_edges', 'world_calendars', 'timeline_events', 'timeline_events_v1', 'quests', 'quest_cards', 'sessions', 'books', 'chapters', 'chapter_revisions', 'card_versions', 'card_sheets', 'character_sheets', 'daily_goals', 'radio_tracks'])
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
  const checkpoint = await autoBackup(db, dataDir)
  const data = JSON.parse(raw) as LegacyBackupV1
  const mediaDir = join(dataDir, 'media')
  const tmpDir = mkdtempSync(join(tmpdir(), 'atlas-restore-'))
  try {
    const tables = data.tables as Record<string, Record<string, unknown>[]>
    // Mundos e cards entram com a capa zerada (a mídia ainda não foi
    // inserida — a FK de cover_media_id quebraria) e as capas são
    // religadas depois, como no restore do ZIP.
    const covers: { table: 'worlds' | 'cards'; id: string; cover: string }[] = []
    db.transaction(() => {
      for (const table of BACKUP_TABLES) {
        const cols = (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name)
        // Tabela que não existe no banco de destino é pulada, como no
        // restore do ZIP.
        if (cols.length === 0) continue
        db.prepare(`DELETE FROM ${table}`).run()
        for (const row of (tables[table] ?? []) as Record<string, unknown>[]) {
          if ((table === 'worlds' || table === 'cards') && typeof row.cover_media_id === 'string' && row.cover_media_id) {
            covers.push({ table, id: String(row.id), cover: row.cover_media_id })
          }
          const keys = Object.keys(row).filter((k) => cols.includes(k) && k !== 'cover_media_id')
          if (keys.length === 0) continue
          const placeholders = keys.map(() => '?').join(', ')
          db.prepare(`INSERT INTO ${table} (${keys.join(', ')}) VALUES (${placeholders})`).run(
            ...keys.map((k) => (typeof row[k] === 'object' && row[k] !== null ? JSON.stringify(row[k]) : row[k])),
          )
        }
      }
      for (const c of covers) {
        const mediaExists = (db.prepare(`SELECT COUNT(*) AS n FROM media WHERE id = ?`).get(c.cover) as { n: number }).n > 0
        if (mediaExists) db.prepare(`UPDATE ${c.table} SET cover_media_id = ? WHERE id = ?`).run(c.cover, c.id)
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
