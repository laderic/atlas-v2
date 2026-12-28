/**
 * Transferência de mundos entre Atlas (save .zip de um mundo).
 *
 * O formato de save `.zip` (manifesto `tables.json` + mídia como entradas
 * do ZIP) nasceu no desktop (`services/backup.ts`, que lê e grava arquivos
 * com Node). Aqui mora a parte que NÃO depende de disco:
 *
 * - montar o manifesto de um mundo a partir do banco (`buildWorldManifest`);
 * - validar um manifesto (`verifyManifest`);
 * - mesclar o manifesto de um mundo no banco (`importWorldManifest`).
 *
 * Quem cuida do ZIP e dos arquivos é `backup.ts` (reexportando daqui
 * o que os testes e a tela já importavam de lá). A regra de mescla —
 * o que entra, o que é pulado, ordem das FKs, capas religadas,
 * reindexação — mora aqui. O formato não mudou na 0.6.59: mundo
 * exportado pelo antigo app de celular continua importando.
 */
import type { SqliteDatabase } from '../db/database'
import { ensure0611, ensureBaseSchema } from '../db/migrations'
import {
  BACKUP_TABLES,
  OPTIONAL_MANIFEST_TABLES,
  PLAYER_MASTER_ONLY_TABLES,
  TABLE_REGISTRY,
  WORLD_IMPORT_TABLES,
  runEnsuresBeforeImport,
} from '../db/tableRegistry'
import { indexCard, rowToCard, syncCardLinks } from './store'
import { stripSecretContent, stripSecretMentions, stripSecretText, stripSecretValue } from './secrets'
import { extractTags } from './content'

export const BACKUP_FORMAT = 'atlas-backup'
export const BACKUP_VERSION = 2

/** Tabelas incluídas no backup — geradas do registro único (1.0.19, item 22). */
export { BACKUP_TABLES }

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
  /**
   * Cópia do jogador (0.6.28): manifesto exportado SEM segredos —
   * cards secretos fora, trechos `||…||` removidos, histórico e
   * mídia só de segredo fora. Quem importa trata como save normal.
   */
  playerCopy?: boolean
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
export function readTables(db: SqliteDatabase): Record<string, Record<string, unknown>[]> {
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

/**
 * Lê só as linhas de um mundo — o save de um mundo é um ZIP com o
 * mesmo formato do backup completo, mas filtrado. Gerado do
 * registro único (1.0.19, item 22): cada tabela declara como entra
 * (por `world_id`, pelo pai, ou não entra). Tabela opcional que não
 * existe em banco antigo aberto por fora vai vazia; tabela
 * obrigatória que falta continua erro, como antes.
 */
export function readWorldTables(db: SqliteDatabase, worldId: string): Record<string, Record<string, unknown>[]> {
  const tables: Record<string, Record<string, unknown>[]> = { meta: [] }
  const tableExists = (table: string) =>
    (db.prepare(`SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = ?`).get(table) as { n: number }).n > 0
  for (const spec of TABLE_REGISTRY) {
    const scope = spec.world
    if (scope.kind === 'app') continue
    if (scope.kind === 'world-row') {
      const world = db.prepare(`SELECT * FROM worlds WHERE id = ?`).get(worldId) as Record<string, unknown> | undefined
      tables[spec.name] = world ? [world] : []
    } else if (scope.kind === 'world') {
      tables[spec.name] =
        scope.optional && !tableExists(spec.name)
          ? []
          : (db.prepare(`SELECT * FROM ${spec.name} WHERE world_id = ?`).all(worldId) as Record<string, unknown>[])
    } else if (scope.kind === 'parent') {
      if (scope.optional && !tableExists(spec.name)) {
        tables[spec.name] = []
      } else {
        const parentIds = new Set((tables[scope.parent] ?? []).map((r) => String(r.id)))
        tables[spec.name] = (db.prepare(`SELECT * FROM ${spec.name}`).all() as Record<string, unknown>[]).filter((r) =>
          parentIds.has(String(r[scope.column])),
        )
      }
    } else {
      // card_links: só entre cards deste mundo (as duas pontas dentro dele).
      const cardIds = new Set((tables.cards ?? []).map((c) => String(c.id)))
      tables[spec.name] = (db.prepare(`SELECT * FROM card_links`).all() as Record<string, unknown>[]).filter(
        (row) => cardIds.has(String(row.source_card_id)) && cardIds.has(String(row.target_card_id)),
      )
    }
  }
  return tables
}

/**
 * Monta o manifesto do save de UM mundo (scope 'world') e a lista de
 * arquivos de mídia que precisam ir junto no ZIP (`media/<file_path>`).
 * Quem chama grava o ZIP onde quiser (arquivo no PC).
 */
export function buildWorldManifest(
  db: SqliteDatabase,
  worldId: string,
): { manifest: BackupManifest; mediaFilePaths: string[] } {
  ensureBaseSchema(db)
  const world = db.prepare(`SELECT * FROM worlds WHERE id = ?`).get(worldId) as { name: string } | undefined
  if (!world) throw new Error('world-not-found')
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
  const seen = new Set<string>()
  const mediaFilePaths: string[] = []
  for (const row of tables.media as { file_path: string }[]) {
    if (seen.has(row.file_path)) continue
    seen.add(row.file_path)
    mediaFilePaths.push(row.file_path)
  }
  return { manifest, mediaFilePaths }
}

/**
 * Valida um manifesto já lido do ZIP, SEM aplicar nada. Devolve os
 * problemas como CÓDIGOS (0.6.7) — quem mostra traduz pelo
 * `translateError`. Lista vazia = manifesto válido.
 */
export function verifyManifest(manifest: BackupManifest): string[] {
  const problems: string[] = []
  if (!manifest || typeof manifest !== 'object') return ['backup-formato-invalido']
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
    // caminhos `map_paths` (0.3.4) e para as tabelas da Fase 3
    // (v8, 0.4.0): calendários, eventos, quests, sessões, livros,
    // capítulos e revisões — e para as metas diárias e o Rádio
    // (v11, 0.6.1): backups anteriores não as tinham.
    for (const table of BACKUP_TABLES.filter((t) => !OPTIONAL_MANIFEST_TABLES.has(t))) {
      if (!Array.isArray(manifest.tables[table])) problems.push('backup-tabela-ausente')
    }
  }
  return problems
}

/** Insere as linhas de uma tabela que ainda não existem (por id). Devolve quantas entraram. */
function importSaveRows(
  db: SqliteDatabase,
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
 * Mescla o manifesto de UM mundo (scope 'world') no banco, sem apagar
 * nada do que já existe; se o mundo já existe (mesmo id), ele e os
 * dependentes dele são pulados.
 *
 * Os arquivos de mídia físicos são responsabilidade de quem chama
 * (extrair do ZIP para a pasta de dados) — e devem ser gravados ANTES
 * desta chamada: se a transação falhar, sobram arquivos órfãos endereçados
 * por conteúdo, que não quebram nada. `mediaImported` no resumo conta o
 * que quem chamou gravou; aqui ele volta zerado para ser preenchido lá.
 */
export function importWorldManifest(
  db: SqliteDatabase,
  manifest: BackupManifest,
): Omit<SaveImportSummary, 'checkpoint'> {
  // Garante as tabelas do ensure antes de inserir (banco aberto por fora
  // da abertura normal pode não tê-las), como o restore do desktop.
  runEnsuresBeforeImport(db)
  const tables = manifest.tables
  const rowsOf = (t: string): Record<string, unknown>[] => (Array.isArray(tables[t]) ? tables[t] : [])
  const worldId = String(manifest.worldId ?? '')
  const worldExists =
    worldId !== '' &&
    (db.prepare(`SELECT COUNT(*) AS n FROM worlds WHERE id = ?`).get(worldId) as { n: number }).n > 0
  const summary: Omit<SaveImportSummary, 'checkpoint'> = {
    scope: 'world',
    worldsImported: 0,
    worldsSkipped: worldExists ? 1 : 0,
    cardsImported: 0,
    typesImported: 0,
    foldersImported: 0,
    mediaImported: 0,
    tagsImported: 0,
  }
  if (worldExists) return summary

  // Ordem de inserção respeitando as FKs (foreign_keys = ON): o mundo
  // entra com a capa zerada (a mídia ainda não existe) e os cards também;
  // as capas são religadas no segundo passo, quando a mídia já está lá.
  const importedCardIds: string[] = []
  db.transaction(() => {
    // Ordem e tabelas geradas do registro único (1.0.19, item 22);
    // aqui ficam só os tratamentos especiais de cada tabela
    // (referência que não veio no save vira null ou a linha é
    // pulada, sem derrubar a importação por FK).
    const existsIn = (table: string, id: unknown) =>
      typeof id === 'string' &&
      id !== '' &&
      (db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE id = ?`).get(id) as { n: number }).n > 0
    const mediaExists = (id: unknown) => existsIn('media', id)
    const cardExists = (id: unknown) => existsIn('cards', id)
    const nullIfMissing = (table: string, id: unknown) => (existsIn(table, id) ? id : null)

    const transforms: Record<string, (rows: Record<string, unknown>[]) => Record<string, unknown>[]> = {
      // Eventos (0.6.34): capa/card que não vieram viram null.
      timeline_events: (rows) =>
        rows.map((row) => ({
          ...row,
          cover_media_id: nullIfMissing('media', row.cover_media_id),
          card_id: nullIfMissing('cards', row.card_id),
        })),
      // Livros (0.6.17): capa/contracapa só se a mídia existir.
      books: (rows) =>
        rows.map((row) => ({
          ...row,
          cover_media_id: mediaExists(row.cover_media_id) ? row.cover_media_id : null,
          back_media_id: mediaExists(row.back_media_id) ? row.back_media_id : null,
        })),
      chapter_images: (rows) => rows.filter((row) => mediaExists(row.media_id)),
      // Documentos (0.6.21): documento cuja mídia não veio é pulado.
      documents: (rows) => rows.filter((row) => mediaExists(row.media_id)),
      // Mesa de RPG (0.6.46): card/vez que não vieram viram null.
      combatants: (rows) => rows.map((row) => ({ ...row, card_id: nullIfMissing('cards', row.card_id) })),
      combat_state: (rows) =>
        rows.map((row) => ({ ...row, current_combatant_id: nullIfMissing('combatants', row.current_combatant_id) })),
      // Blocos da Wiki (0.6.29): bloco de card que não veio é pulado;
      // imagem/link que não vieram viram null.
      wiki_blocks: (rows) =>
        rows
          .filter((row) => cardExists(String(row.card_id ?? '')))
          .map((row) => ({
            ...row,
            media_id: mediaExists(row.media_id) ? row.media_id : null,
            target_card_id: nullIfMissing('cards', row.target_card_id),
          })),
      // Revisão/regiões/névoa/escala (0.6.39/0.6.47): linha de mapa
      // que não veio é pulada; card da região que não veio vira null.
      map_regions: (rows) =>
        rows
          .filter((row) => existsIn('maps', String(row.map_id ?? '')))
          .map((row) => ({ ...row, card_id: nullIfMissing('cards', row.card_id) })),
      map_fog: (rows) => rows.filter((row) => existsIn('maps', String(row.map_id ?? ''))),
      map_scales: (rows) => rows.filter((row) => existsIn('maps', String(row.map_id ?? ''))),
      // Quadros livres (0.6.52): posição de quadro/coluna/card que
      // não veio é pulada.
      card_board_columns: (rows) => rows.filter((row) => existsIn('card_boards', String(row.board_id ?? ''))),
      card_board_cards: (rows) =>
        rows.filter(
          (row) =>
            existsIn('card_boards', String(row.board_id ?? '')) &&
            cardExists(String(row.card_id ?? '')) &&
            existsIn('card_board_columns', String(row.column_id ?? '')),
        ),
      // Língua inventada (0.6.39/0.6.42): card/símbolo que não
      // vieram viram null.
      language_words: (rows) =>
        rows.map((row) => ({
          ...row,
          card_id: nullIfMissing('cards', row.card_id),
          symbol_media_id: mediaExists(row.symbol_media_id) ? row.symbol_media_id : null,
        })),
      language_letters: (rows) =>
        rows.map((row) => ({
          ...row,
          card_id: nullIfMissing('cards', row.card_id),
          media_id: mediaExists(row.media_id) ? row.media_id : null,
        })),
    }

    for (const table of WORLD_IMPORT_TABLES) {
      const rows = rowsOf(table)
      if (table === 'map_terrain_grid') {
        // Grade de terreno (0.3.3): a PK é `map_id` — upsert por mapa.
        const gridUpsert = db.prepare(
          `INSERT INTO map_terrain_grid (map_id, cols, rows, data, updated_at) VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(map_id) DO UPDATE SET cols = excluded.cols, rows = excluded.rows, data = excluded.data, updated_at = excluded.updated_at`,
        )
        for (const row of rows) {
          gridUpsert.run(String(row.map_id ?? ''), Number(row.cols ?? 0), Number(row.rows ?? 0), String(row.data ?? ''), Number(row.updated_at ?? Date.now()))
        }
        continue
      }
      if (table === 'world_calendars') {
        // Calendário (0.4.0): a PK é `world_id` — upsert por mundo.
        const calendarUpsert = db.prepare(
          `INSERT INTO world_calendars (world_id, config, updated_at) VALUES (?, ?, ?)
           ON CONFLICT(world_id) DO UPDATE SET config = excluded.config, updated_at = excluded.updated_at`,
        )
        for (const row of rows) {
          calendarUpsert.run(String(row.world_id ?? ''), String(row.config ?? '{}'), Number(row.updated_at ?? Date.now()))
        }
        continue
      }
      if (table === 'card_links') {
        // Links: INSERT OR IGNORE (a PK é o trio source/target/relation).
        const linkInsert = db.prepare(
          `INSERT OR IGNORE INTO card_links (source_card_id, target_card_id, relation) VALUES (?, ?, ?)`,
        )
        for (const row of rows) {
          const src = String(row.source_card_id ?? '')
          const dst = String(row.target_card_id ?? '')
          if (!src || !dst) continue
          linkInsert.run(src, dst, String(row.relation ?? 'mention'))
        }
        continue
      }
      // O mundo e os cards entram com a capa zerada (a mídia ainda
      // não existe na vez deles) e as capas religam no fim.
      const skipCover = table === 'worlds' || table === 'cards'
      const prepared = transforms[table] ? transforms[table](rows) : rows
      if (table === 'cards') {
        const before = db.prepare(`SELECT COUNT(*) AS n FROM cards`).get() as { n: number }
        importSaveRows(db, table, prepared, skipCover)
        const after = db.prepare(`SELECT COUNT(*) AS n FROM cards`).get() as { n: number }
        summary.cardsImported = after.n - before.n
        continue
      }
      const inserted = importSaveRows(db, table, prepared, skipCover)
      if (table === 'worlds') summary.worldsImported = inserted
      else if (table === 'card_types') summary.typesImported = inserted
      else if (table === 'folders') summary.foldersImported = inserted
      else if (table === 'tags') summary.tagsImported = inserted
    }

    // Religa as capas (mundo e cards) agora que a mídia existe — só quando
    // a mídia referenciada existe de fato, para um save incompleto não
    // derrubar a importação inteira por FK.
    for (const row of rowsOf('worlds')) {
      const cover = row.cover_media_id
      if (typeof cover === 'string' && cover && mediaExists(cover)) {
        db.prepare(`UPDATE worlds SET cover_media_id = ? WHERE id = ?`).run(cover, row.id as string)
      }
    }
    for (const row of rowsOf('cards')) {
      const cover = row.cover_media_id
      if (typeof cover === 'string' && cover && mediaExists(cover)) {
        db.prepare(`UPDATE cards SET cover_media_id = ? WHERE id = ?`).run(cover, row.id as string)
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

/* ---------------- cópia do jogador, sem segredos (0.6.28) ---------------- */

type Row = Record<string, unknown>

function parseRowJson(value: unknown): unknown {
  if (typeof value !== 'string') return value
  try {
    return JSON.parse(value) as unknown
  } catch {
    return value
  }
}

function stripRowJson(value: unknown): unknown {
  const parsed = parseRowJson(value)
  const clean = stripSecretValue(parsed)
  return typeof value === 'string' ? JSON.stringify(clean) : clean
}

/**
 * Transforma as tabelas de um manifesto removendo TODOS os segredos
 * de UM mundo (a cópia do jogador): cards secretos fora; trechos
 * `||…||` fora de qualquer texto; menções, ligações, pins, nós de
 * quadro e vínculos com card secreto fora; histórico de versões de
 * card e revisões de capítulo fora (texto antigo pode conter o que
 * hoje é segredo); mídia só referenciada por segredo (ou solta na
 * biblioteca) fora. Os outros mundos do manifesto (backup completo)
 * não são tocados. O banco original não muda — isto é só a cópia.
 */
export function filterTablesForPlayer(
  tables: Record<string, Row[]>,
  worldId: string,
): Record<string, Row[]> {
  const rowsOf = (t: string): Row[] => (Array.isArray(tables[t]) ? tables[t] : [])
  const inWorld = (row: Row) => String(row.world_id ?? '') === worldId
  const secretIds = new Set(
    rowsOf('cards')
      .filter((r) => inWorld(r) && Number(r.secret ?? 0) === 1)
      .map((r) => String(r.id)),
  )
  const out: Record<string, Row[]> = { ...tables }

  // Cards públicos, limpos.
  out.cards = rowsOf('cards')
    .filter((r) => !(inWorld(r) && secretIds.has(String(r.id))))
    .map((r) => {
      if (!inWorld(r)) return r
      const properties = parseRowJson(r.properties)
      const cleanProps: Record<string, unknown> = {}
      if (properties && typeof properties === 'object' && !Array.isArray(properties)) {
        for (const [key, value] of Object.entries(properties as Record<string, unknown>)) {
          if (typeof value === 'string' && secretIds.has(value)) continue
          cleanProps[key] = Array.isArray(value)
            ? stripSecretValue(value.filter((v) => !(typeof v === 'string' && secretIds.has(v))))
            : stripSecretValue(value)
        }
      }
      const content = parseRowJson(r.content)
      // Apelidos (0.6.48): card secreto já saiu inteiro; apelido com
      // trecho secreto `||…||` é limpo na origem, igual ao modo
      // jogador na tela (secrets.ts) — apelido de segredo não vaza.
      const rawAliases = parseRowJson(r.aliases)
      const aliases = Array.isArray(rawAliases)
        ? rawAliases
            .filter((a): a is string => typeof a === 'string')
            .map((a) => stripSecretText(a).trim())
            .filter(Boolean)
        : []
      return {
        ...r,
        title: stripSecretText(String(r.title ?? '')),
        aliases: JSON.stringify(aliases),
        content: JSON.stringify(
          stripSecretContent(
            content && typeof content === 'object' ? (content as Record<string, unknown>) : {},
            secretIds,
          ),
        ),
        properties: JSON.stringify(cleanProps),
        secret: 0,
      }
    })
  const publicCardIds = new Set(out.cards.filter(inWorld).map((r) => String(r.id)))

  out.worlds = rowsOf('worlds').map((r) =>
    String(r.id) === worldId
      ? {
          ...r,
          name: stripSecretText(String(r.name ?? '')),
          description: typeof r.description === 'string' ? stripSecretText(r.description) : r.description,
          settings: stripRowJson(r.settings),
        }
      : r,
  )
  out.folders = rowsOf('folders').map((r) =>
    inWorld(r) ? { ...r, name: stripSecretText(String(r.name ?? '')) } : r,
  )
  out.card_types = rowsOf('card_types').map((r) =>
    inWorld(r) ? { ...r, name: stripSecretText(String(r.name ?? '')) } : r,
  )

  // Tags: só as que continuam existindo nos cards públicos.
  const visibleTags = new Set<string>()
  for (const card of out.cards.filter(inWorld)) {
    for (const tag of extractTags(parseRowJson(card.content) as Record<string, unknown>)) {
      visibleTags.add(tag)
    }
  }
  out.tags = rowsOf('tags')
    .filter((r) => !inWorld(r) || visibleTags.has(String(r.name ?? '').trim().toLowerCase()))
    .map((r) =>
      inWorld(r) && typeof r.description === 'string'
        ? { ...r, description: stripSecretText(r.description) }
        : r,
    )

  out.card_links = rowsOf('card_links').filter(
    (r) => !secretIds.has(String(r.source_card_id)) && !secretIds.has(String(r.target_card_id)),
  )

  const boardIds = new Set(rowsOf('boards').filter(inWorld).map((r) => String(r.id)))
  out.boards = rowsOf('boards').map((r) =>
    inWorld(r) ? { ...r, name: stripSecretText(String(r.name ?? '')) } : r,
  )
  const removedNodeIds = new Set<string>()
  out.board_nodes = rowsOf('board_nodes').filter((r) => {
    if (!boardIds.has(String(r.board_id))) return true
    if (r.card_id && secretIds.has(String(r.card_id))) {
      removedNodeIds.add(String(r.id))
      return false
    }
    return true
  }).map((r) =>
    boardIds.has(String(r.board_id)) && typeof r.text === 'string'
      ? { ...r, text: stripSecretText(r.text) }
      : r,
  )
  out.board_edges = rowsOf('board_edges')
    .filter(
      (r) =>
        !boardIds.has(String(r.board_id)) ||
        (!secretIds.has(String(r.source_card_id)) && !secretIds.has(String(r.target_card_id))),
    )
    .map((r) =>
      boardIds.has(String(r.board_id)) && typeof r.label === 'string'
        ? { ...r, label: stripSecretText(r.label) }
        : r,
    )
  out.board_node_edges = rowsOf('board_node_edges')
    .filter(
      (r) =>
        !boardIds.has(String(r.board_id)) ||
        (!removedNodeIds.has(String(r.from_node_id)) && !removedNodeIds.has(String(r.to_node_id))),
    )
    .map((r) =>
      boardIds.has(String(r.board_id)) && typeof r.label === 'string'
        ? { ...r, label: stripSecretText(r.label) }
        : r,
    )

  const mapIds = new Set(rowsOf('maps').filter(inWorld).map((r) => String(r.id)))
  out.maps = rowsOf('maps').map((r) =>
    inWorld(r) ? { ...r, name: stripSecretText(String(r.name ?? '')) } : r,
  )
  out.map_pins = rowsOf('map_pins').filter(
    (r) => !mapIds.has(String(r.map_id)) || !secretIds.has(String(r.card_id)),
  )
  // Regiões (0.6.39): região ligada a card secreto sai; nome limpo.
  // A névoa viaja como está — é ela que esconde o mapa do jogador.
  out.map_regions = rowsOf('map_regions')
    .filter((r) => !mapIds.has(String(r.map_id)) || !r.card_id || !secretIds.has(String(r.card_id)))
    .map((r) => (mapIds.has(String(r.map_id)) ? { ...r, name: stripSecretText(String(r.name ?? '')) } : r))
  out.map_fog = rowsOf('map_fog')
  // Escala do mapa (0.6.47) não é segredo: vai na cópia do jogador
  // (ele pode medir), só o nome da unidade própria sai limpo de ||…||.
  out.map_scales = rowsOf('map_scales').map((r) =>
    mapIds.has(String(r.map_id)) && typeof r.unit_name === 'string'
      ? { ...r, unit_name: stripSecretText(r.unit_name) }
      : r,
  )
  // Língua inventada (0.6.39): dicionário/alfabeto de Idioma secreto fora.
  out.language_words = rowsOf('language_words')
    .filter((r) => !inWorld(r) || !r.card_id || !secretIds.has(String(r.card_id)))
    .map((r) =>
      inWorld(r)
        ? {
            ...r,
            word: stripSecretText(String(r.word ?? '')),
            meaning: stripSecretText(String(r.meaning ?? '')),
            pronunciation: stripSecretText(String(r.pronunciation ?? '')),
          }
        : r,
    )
  out.language_letters = rowsOf('language_letters').filter(
    (r) => !inWorld(r) || !r.card_id || !secretIds.has(String(r.card_id)),
  )
  // Tabelas só do mestre (dispensa de contradição, Mesa: combate,
  // notas, fichas rápidas) não vão na cópia do jogador — lista
  // gerada do registro único (1.0.19, item 22). Missões e sessões
  // seguem a regra de sempre, filtradas mais abaixo.
  for (const table of PLAYER_MASTER_ONLY_TABLES) {
    out[table] = rowsOf(table).filter((r) => !inWorld(r))
  }
  // Quadros livres (0.6.52) viajam na cópia: nome limpo de trecho
  // secreto e posição só de card público — card secreto não aparece
  // em coluna nenhuma do jogador.
  const customBoardIds = new Set(rowsOf('card_boards').filter(inWorld).map((r) => String(r.id)))
  out.card_boards = rowsOf('card_boards').map((r) =>
    inWorld(r) ? { ...r, name: stripSecretText(String(r.name ?? '')) } : r,
  )
  out.card_board_columns = rowsOf('card_board_columns').map((r) =>
    customBoardIds.has(String(r.board_id))
      ? { ...r, name: stripSecretText(String(r.name ?? '')) }
      : r,
  )
  out.card_board_cards = rowsOf('card_board_cards').filter(
    (r) => !customBoardIds.has(String(r.board_id)) || !secretIds.has(String(r.card_id)),
  )

  out.timeline_events = rowsOf('timeline_events').map((r) =>
    inWorld(r)
      ? {
          ...r,
          title: stripSecretText(String(r.title ?? '')),
          description: stripSecretText(String(r.description ?? '')),
          card_id: r.card_id && secretIds.has(String(r.card_id)) ? null : r.card_id,
          // Capa de evento ligado a card secreto sai junto (0.6.34).
          cover_media_id: r.card_id && secretIds.has(String(r.card_id)) ? null : r.cover_media_id,
        }
      : r,
  )
  out.quests = rowsOf('quests').map((r) =>
    inWorld(r)
      ? { ...r, title: stripSecretText(String(r.title ?? '')), description: stripSecretText(String(r.description ?? '')) }
      : r,
  )
  const questIds = new Set(rowsOf('quests').filter(inWorld).map((r) => String(r.id)))
  out.quest_cards = rowsOf('quest_cards').filter(
    (r) => !questIds.has(String(r.quest_id)) || !secretIds.has(String(r.card_id)),
  )
  out.sessions = rowsOf('sessions').map((r) =>
    inWorld(r)
      ? { ...r, title: stripSecretText(String(r.title ?? '')), notes: stripSecretText(String(r.notes ?? '')) }
      : r,
  )

  const bookIds = new Set(rowsOf('books').filter(inWorld).map((r) => String(r.id)))
  out.books = rowsOf('books').map((r) => {
    if (!inWorld(r)) return r
    // Ficha catalográfica (0.6.50): os textos dela também saem limpos
    // de trecho secreto; o ISBN não é segredo e fica.
    let catalog: unknown = r.catalog
    const parsedCatalog = parseRowJson(r.catalog)
    if (parsedCatalog && typeof parsedCatalog === 'object') {
      const c = { ...(parsedCatalog as Record<string, unknown>) }
      for (const field of ['author', 'title', 'subtitle', 'subjects', 'publisher', 'city']) {
        if (typeof c[field] === 'string') c[field] = stripSecretText(c[field] as string)
      }
      catalog = JSON.stringify(c)
    }
    return {
      ...r,
      title: stripSecretText(String(r.title ?? '')),
      author: stripSecretText(String(r.author ?? '')),
      synopsis: stripSecretText(String(r.synopsis ?? '')),
      catalog,
    }
  })
  const chapterIds = new Set(
    rowsOf('chapters').filter((r) => bookIds.has(String(r.book_id))).map((r) => String(r.id)),
  )
  // Título E apelidos dos cards secretos: `@apelido` no capítulo é
  // segredo igual a `@Título` (0.6.48).
  const secretTitles = rowsOf('cards')
    .filter((r) => inWorld(r) && secretIds.has(String(r.id)))
    .flatMap((r) => {
      const rawAliases = parseRowJson(r.aliases)
      const aliases = Array.isArray(rawAliases)
        ? rawAliases.filter((a): a is string => typeof a === 'string' && a !== '')
        : []
      return [String(r.title ?? ''), ...aliases]
    })
  out.chapters = rowsOf('chapters').map((r) =>
    bookIds.has(String(r.book_id))
      ? {
          ...r,
          title: stripSecretText(String(r.title ?? '')),
          content: stripSecretMentions(stripSecretText(String(r.content ?? '')), secretTitles),
        }
      : r,
  )
  // Histórico fora: revisão/versão antiga pode conter o segredo.
  out.chapter_revisions = rowsOf('chapter_revisions').filter(
    (r) => !chapterIds.has(String(r.chapter_id)),
  )
  out.chapter_images = rowsOf('chapter_images').map((r) =>
    chapterIds.has(String(r.chapter_id)) && typeof r.caption === 'string'
      ? { ...r, caption: stripSecretText(r.caption) }
      : r,
  )
  out.card_versions = rowsOf('card_versions').filter((r) => !publicCardIds.has(String(r.card_id)) && !secretIds.has(String(r.card_id)))
  out.card_sheets = rowsOf('card_sheets')
    .filter((r) => !secretIds.has(String(r.card_id)))
    .map((r) => (publicCardIds.has(String(r.card_id)) ? { ...r, cells: stripRowJson(r.cells) } : r))
  out.character_sheets = rowsOf('character_sheets')
    .filter((r) => !(inWorld(r) && r.card_id && secretIds.has(String(r.card_id))))
    .map((r) =>
      inWorld(r)
        ? { ...r, name: stripSecretText(String(r.name ?? '')), data: stripRowJson(r.data) }
        : r,
    )
  out.documents = rowsOf('documents').map((r) =>
    inWorld(r) ? { ...r, name: stripSecretText(String(r.name ?? '')) } : r,
  )
  out.dice_rolls = rowsOf('dice_rolls').map((r) =>
    inWorld(r) && typeof r.label === 'string' ? { ...r, label: stripSecretText(r.label) } : r,
  )
  out.roll_tables = rowsOf('roll_tables').map((r) =>
    inWorld(r) ? { ...r, name: stripSecretText(String(r.name ?? '')), items: stripRowJson(r.items) } : r,
  )
  // Blocos da caixa da Wiki (0.6.29): bloco de card secreto sai junto;
  // bloco de link para card secreto sai; rótulo/texto limpos de ||…||.
  out.wiki_blocks = rowsOf('wiki_blocks')
    .filter(
      (r) =>
        !secretIds.has(String(r.card_id)) &&
        !(r.target_card_id && secretIds.has(String(r.target_card_id))),
    )
    .map((r) =>
      publicCardIds.has(String(r.card_id))
        ? {
            ...r,
            label: stripSecretText(String(r.label ?? '')),
            text: stripSecretText(String(r.text ?? '')),
          }
        : r,
    )
  out.world_calendars = rowsOf('world_calendars').map((r) =>
    String(r.world_id ?? '') === worldId ? { ...r, config: stripRowJson(r.config) } : r,
  )

  // Mídia do mundo: só a referenciada por algo público que sobrou.
  const referenced = new Set<string>()
  const ref = (value: unknown) => {
    if (typeof value === 'string' && value) referenced.add(value)
  }
  for (const r of out.worlds) if (String(r.id) === worldId) ref(r.cover_media_id)
  for (const r of out.cards) if (inWorld(r)) ref(r.cover_media_id)
  for (const r of out.maps) if (inWorld(r)) ref(r.background_media_id)
  for (const r of out.board_nodes) if (boardIds.has(String(r.board_id))) ref(r.media_id)
  for (const r of out.books) if (inWorld(r)) { ref(r.cover_media_id); ref(r.back_media_id) }
  for (const r of out.chapter_images) if (chapterIds.has(String(r.chapter_id))) ref(r.media_id)
  for (const r of out.character_sheets) if (inWorld(r)) ref(r.file_media_id)
  for (const r of out.documents) if (inWorld(r)) ref(r.media_id)
  for (const r of out.wiki_blocks) if (publicCardIds.has(String(r.card_id))) ref(r.media_id)
  for (const r of out.timeline_events) if (inWorld(r)) ref(r.cover_media_id)
  for (const r of out.language_letters) if (inWorld(r)) ref(r.media_id)
  for (const r of out.language_words) if (inWorld(r)) ref(r.symbol_media_id)
  out.media = rowsOf('media')
    .filter((r) => !inWorld(r) || referenced.has(String(r.id)))
    .map((r) => (inWorld(r) ? { ...r, name: stripSecretText(String(r.name ?? '')) } : r))

  return out
}

/**
 * Manifesto da cópia do jogador de UM mundo (0.6.28): o mesmo save de
 * mundo, sem nenhum segredo. Importar a cópia em outro Atlas mostra
 * só o que o jogador pode ver — porque o resto não
 * está no arquivo.
 */
export function buildPlayerWorldManifest(
  db: SqliteDatabase,
  worldId: string,
): { manifest: BackupManifest; mediaFilePaths: string[] } {
  const { manifest } = buildWorldManifest(db, worldId)
  const tables = filterTablesForPlayer(manifest.tables, worldId)
  const playerManifest: BackupManifest = {
    ...manifest,
    playerCopy: true,
    worldName: stripSecretText(manifest.worldName ?? ''),
    tables,
  }
  const seen = new Set<string>()
  const mediaFilePaths: string[] = []
  for (const row of tables.media as { file_path: string }[]) {
    if (seen.has(row.file_path)) continue
    seen.add(row.file_path)
    mediaFilePaths.push(row.file_path)
  }
  return { manifest: playerManifest, mediaFilePaths }
}
