/**
 * Transferência de mundos entre Atlas (0.7.0, fundação do mobile).
 *
 * O formato de save `.zip` (manifesto `tables.json` + mídia como entradas
 * do ZIP) nasceu no desktop (`services/backup.ts`, que lê e grava arquivos
 * com Node). Aqui mora a parte que NÃO depende de disco:
 *
 * - montar o manifesto de um mundo a partir do banco (`buildWorldManifest`);
 * - validar um manifesto (`verifyManifest`);
 * - mesclar o manifesto de um mundo no banco (`importWorldManifest`).
 *
 * O desktop continua cuidando do ZIP e dos arquivos em `backup.ts`
 * (reexportando daqui o que os testes e a tela já importavam de lá); o
 * mobile faz o mesmo com o ZIP em memória e os arquivos do celular. A
 * regra de mescla — o que entra, o que é pulado, ordem das FKs, capas
 * religadas, reindexação — é uma só, nos dois lados.
 */
import type { SqliteDatabase } from '../db/database'
import { ensure0610, ensure0611, ensure0617, ensure061Tables, ensure0621, ensure0624, ensure0627, ensure0628, ensure0629, ensure0634, ensure0639, ensure0642, ensure0643, ensure0646, ensure0647, ensure0648, ensure0650, ensure0652, ensure068, ensureBaseSchema, ensureCharacterSheetsTable, ensurePhase3Tables } from '../db/migrations'
import { indexCard, rowToCard, syncCardLinks } from './store'
import { stripSecretContent, stripSecretMentions, stripSecretText, stripSecretValue } from './secrets'
import { extractTags } from './content'

export const BACKUP_FORMAT = 'atlas-backup'
export const BACKUP_VERSION = 2

/** Tabelas incluídas no backup. O restore só aceita colunas que existem (PRAGMA). */
export const BACKUP_TABLES = ['meta', 'worlds', 'media', 'folders', 'card_types', 'cards', 'card_links', 'tags', 'maps', 'map_pins', 'map_stamps', 'map_terrain', 'map_terrain_grid', 'map_paths', 'boards', 'board_nodes', 'board_edges', 'board_node_edges', 'world_calendars', 'timeline_events', 'timeline_events_v1', 'quests', 'quest_cards', 'sessions', 'books', 'chapters', 'chapter_revisions', 'chapter_images', 'card_versions', 'card_sheets', 'character_sheets', 'documents', 'dice_rolls', 'roll_tables', 'wiki_blocks', 'daily_goals', 'radio_tracks', 'contradiction_dismissals', 'map_regions', 'map_fog', 'language_words', 'language_letters', 'combatants', 'combat_state', 'gm_notes', 'quick_monsters', 'map_scales', 'card_boards', 'card_board_columns', 'card_board_cards'] as const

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

/** Lê só as linhas de um mundo — o save de um mundo é um ZIP com o mesmo formato do backup completo, mas filtrado. */
export function readWorldTables(db: SqliteDatabase, worldId: string): Record<string, Record<string, unknown>[]> {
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
  // Imagens livres nos capítulos (0.6.17) — tabela pode não existir num
  // banco aberto por fora do openDatabase; aí vai vazia.
  const chapterImagesExists = (db.prepare(`SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'chapter_images'`).get() as { n: number }).n > 0
  tables.chapter_images = chapterImagesExists
    ? (db.prepare(`SELECT * FROM chapter_images`).all() as Record<string, unknown>[]).filter((r) => chapterIds.has(String(r.chapter_id)))
    : []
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
  // Documentos do mundo (0.6.21) — tabela pode não existir num banco
  // aberto por fora do openDatabase; aí vai vazia. Os arquivos já vão
  // junto porque moram em linhas de `media` deste mundo.
  const documentsExists = (db.prepare(`SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'documents'`).get() as { n: number }).n > 0
  tables.documents = documentsExists
    ? (db.prepare(`SELECT * FROM documents WHERE world_id = ?`).all(worldId) as Record<string, unknown>[])
    : []
  // Histórico de dados (0.6.24) — idem: tabela pode não existir num
  // banco aberto por fora do openDatabase; aí vai vazio.
  const diceRollsExists = (db.prepare(`SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'dice_rolls'`).get() as { n: number }).n > 0
  tables.dice_rolls = diceRollsExists
    ? (db.prepare(`SELECT * FROM dice_rolls WHERE world_id = ?`).all(worldId) as Record<string, unknown>[])
    : []
  // Tabelas próprias (0.6.27) — idem.
  const rollTablesExists = (db.prepare(`SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'roll_tables'`).get() as { n: number }).n > 0
  tables.roll_tables = rollTablesExists
    ? (db.prepare(`SELECT * FROM roll_tables WHERE world_id = ?`).all(worldId) as Record<string, unknown>[])
    : []
  // Blocos da caixa da Wiki (0.6.29) — idem: tabela pode não existir
  // num banco aberto por fora do openDatabase; aí vai vazia. Só os
  // blocos dos cards deste mundo (a tabela não tem world_id).
  const wikiBlocksExists = (db.prepare(`SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'wiki_blocks'`).get() as { n: number }).n > 0
  const worldCardIds = new Set((tables.cards as { id: string }[]).map((c) => String(c.id)))
  tables.wiki_blocks = wikiBlocksExists
    ? (db.prepare(`SELECT * FROM wiki_blocks`).all() as Record<string, unknown>[]).filter((r) => worldCardIds.has(String(r.card_id)))
    : []
  // Revisão, regiões/névoa e língua inventada (0.6.39) — tabelas podem
  // não existir num banco aberto por fora do openDatabase; aí vão vazias.
  const optionalWorld = (table: string) => {
    const exists = (db.prepare(`SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = ?`).get(table) as { n: number }).n > 0
    tables[table] = exists
      ? (db.prepare(`SELECT * FROM ${table} WHERE world_id = ?`).all(worldId) as Record<string, unknown>[])
      : []
  }
  optionalWorld('contradiction_dismissals')
  // Mesa de RPG (0.6.46): combate, notas e fichas rápidas viajam no
  // save do mundo (e saem na cópia do jogador, em filterTablesForPlayer).
  optionalWorld('combatants')
  optionalWorld('combat_state')
  optionalWorld('gm_notes')
  optionalWorld('quick_monsters')
  optionalWorld('language_words')
  optionalWorld('language_letters')
  const regionsExist = (db.prepare(`SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'map_regions'`).get() as { n: number }).n > 0
  tables.map_regions = regionsExist
    ? (db.prepare(`SELECT * FROM map_regions`).all() as Record<string, unknown>[]).filter((r) => mapIds.has(String(r.map_id)))
    : []
  const fogExists = (db.prepare(`SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'map_fog'`).get() as { n: number }).n > 0
  tables.map_fog = fogExists
    ? (db.prepare(`SELECT * FROM map_fog`).all() as Record<string, unknown>[]).filter((r) => mapIds.has(String(r.map_id)))
    : []
  // Escala do mapa (0.6.47): tamanho/unidade/velocidades viajam junto.
  const scalesExist = (db.prepare(`SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'map_scales'`).get() as { n: number }).n > 0
  tables.map_scales = scalesExist
    ? (db.prepare(`SELECT * FROM map_scales`).all() as Record<string, unknown>[]).filter((r) => mapIds.has(String(r.map_id)))
    : []
  // Quadros livres dos cards (0.6.52): quadros do mundo, colunas e
  // posições deles — tabelas podem não existir num banco aberto por
  // fora do openDatabase; aí vão vazias.
  optionalWorld('card_boards')
  const customBoardIds = new Set((tables.card_boards as { id: string }[]).map((b) => String(b.id)))
  const customColumnsExist = (db.prepare(`SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'card_board_columns'`).get() as { n: number }).n > 0
  tables.card_board_columns = customColumnsExist
    ? (db.prepare(`SELECT * FROM card_board_columns`).all() as Record<string, unknown>[]).filter((r) => customBoardIds.has(String(r.board_id)))
    : []
  const customCardsExist = (db.prepare(`SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'card_board_cards'`).get() as { n: number }).n > 0
  tables.card_board_cards = customCardsExist
    ? (db.prepare(`SELECT * FROM card_board_cards`).all() as Record<string, unknown>[]).filter((r) => customBoardIds.has(String(r.board_id)))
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
 * Monta o manifesto do save de UM mundo (scope 'world') e a lista de
 * arquivos de mídia que precisam ir junto no ZIP (`media/<file_path>`).
 * Quem chama grava o ZIP onde quiser: arquivo no PC, memória no celular.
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
    const optional = new Set(['tags', 'maps', 'map_pins', 'map_stamps', 'map_terrain', 'map_terrain_grid', 'map_paths', 'boards', 'board_nodes', 'board_edges', 'board_node_edges', 'world_calendars', 'timeline_events', 'timeline_events_v1', 'quests', 'quest_cards', 'sessions', 'books', 'chapters', 'chapter_revisions', 'chapter_images', 'card_versions', 'card_sheets', 'character_sheets', 'documents', 'dice_rolls', 'roll_tables', 'wiki_blocks', 'daily_goals', 'radio_tracks', 'contradiction_dismissals', 'map_regions', 'map_fog', 'language_words', 'language_letters', 'combatants', 'combat_state', 'gm_notes', 'quick_monsters', 'map_scales', 'card_boards', 'card_board_columns', 'card_board_cards'])
    for (const table of BACKUP_TABLES.filter((t) => !optional.has(t))) {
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
 * Os arquivos de mídia físicos são responsabilidade de quem chama (o
 * desktop extrai do ZIP para a pasta de dados; o mobile grava na pasta
 * do app) — e devem ser gravados ANTES desta chamada, como o desktop
 * sempre fez: se a transação falhar, sobram arquivos órfãos endereçados
 * por conteúdo, que não quebram nada. `mediaImported` no resumo conta o
 * que quem chamou gravou; aqui ele volta zerado para ser preenchido lá.
 */
export function importWorldManifest(
  db: SqliteDatabase,
  manifest: BackupManifest,
): Omit<SaveImportSummary, 'checkpoint'> {
  // Garante as tabelas do ensure antes de inserir (banco aberto por fora
  // da abertura normal pode não tê-las), como o restore do desktop.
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
  ensure0634(db)
  ensure0628(db)
  ensure0639(db)
  ensure0642(db)
  ensure0643(db)
  ensure0646(db)
  ensure0647(db)
  ensure0648(db)
  ensure0650(db)
  ensure0652(db)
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
    // Eventos (0.6.34): capa/card que não vieram no save viram null,
    // sem derrubar a importação por FK; save antigo sem as colunas
    // novas entra pontual, sem cor e sem capa.
    importSaveRows(
      db,
      'timeline_events',
      rowsOf('timeline_events').map((row) => ({
        ...row,
        cover_media_id:
          typeof row.cover_media_id === 'string' &&
          (db.prepare(`SELECT COUNT(*) AS n FROM media WHERE id = ?`).get(row.cover_media_id) as { n: number }).n > 0
            ? row.cover_media_id
            : null,
        card_id:
          typeof row.card_id === 'string' &&
          (db.prepare(`SELECT COUNT(*) AS n FROM cards WHERE id = ?`).get(row.card_id) as { n: number }).n > 0
            ? row.card_id
            : null,
      })),
    )
    importSaveRows(db, 'quests', rowsOf('quests'))
    importSaveRows(db, 'quest_cards', rowsOf('quest_cards'))
    importSaveRows(db, 'sessions', rowsOf('sessions'))
    // Livros (0.6.17): capa/contracapa só entram se a mídia existir —
    // save incompleto não derruba a importação por FK.
    const bookMediaExists = (id: unknown) =>
      typeof id === 'string' && id !== '' &&
      (db.prepare(`SELECT COUNT(*) AS n FROM media WHERE id = ?`).get(id) as { n: number }).n > 0
    importSaveRows(
      db,
      'books',
      rowsOf('books').map((row) => ({
        ...row,
        cover_media_id: bookMediaExists(row.cover_media_id) ? row.cover_media_id : null,
        back_media_id: bookMediaExists(row.back_media_id) ? row.back_media_id : null,
      })),
    )
    importSaveRows(db, 'chapters', rowsOf('chapters'))
    importSaveRows(db, 'chapter_revisions', rowsOf('chapter_revisions'))
    importSaveRows(
      db,
      'chapter_images',
      rowsOf('chapter_images').filter((row) => bookMediaExists(row.media_id)),
    )
    importSaveRows(db, 'card_versions', rowsOf('card_versions'))
    // Planilha da ficha: a PK é o card (não há coluna `id`); o
    // importSaveRows insere pelas colunas que existem.
    importSaveRows(db, 'card_sheets', rowsOf('card_sheets'))
    // Fichas de personagem (0.4.1): depois dos cards e da mídia, que a
    // ficha pode referenciar (card_id e file_media_id).
    importSaveRows(db, 'character_sheets', rowsOf('character_sheets'))
    // Documentos (0.6.21): depois do mundo e da mídia, que referenciam;
    // documento cuja mídia não veio no save é pulado, sem derrubar o resto.
    importSaveRows(
      db,
      'documents',
      rowsOf('documents').filter((row) => bookMediaExists(row.media_id)),
    )
    // Histórico de dados (0.6.24): depois do mundo, que referencia.
    importSaveRows(db, 'dice_rolls', rowsOf('dice_rolls'))
    // Tabelas próprias (0.6.27): depois do mundo, que referenciam.
    importSaveRows(db, 'roll_tables', rowsOf('roll_tables'))
    // Mesa de RPG (0.6.46): depois do mundo e dos cards, que os
    // combatentes referenciam; card/vez que não vieram viram null,
    // sem derrubar a importação. Save antigo sem as tabelas importa
    // com a Mesa vazia.
    importSaveRows(
      db,
      'combatants',
      rowsOf('combatants').map((row) => ({
        ...row,
        card_id:
          typeof row.card_id === 'string' &&
          (db.prepare(`SELECT COUNT(*) AS n FROM cards WHERE id = ?`).get(row.card_id) as { n: number }).n > 0
            ? row.card_id
            : null,
      })),
    )
    importSaveRows(
      db,
      'combat_state',
      rowsOf('combat_state').map((row) => ({
        ...row,
        current_combatant_id:
          typeof row.current_combatant_id === 'string' &&
          (db.prepare(`SELECT COUNT(*) AS n FROM combatants WHERE id = ?`).get(row.current_combatant_id) as { n: number }).n > 0
            ? row.current_combatant_id
            : null,
      })),
    )
    importSaveRows(db, 'gm_notes', rowsOf('gm_notes'))
    importSaveRows(db, 'quick_monsters', rowsOf('quick_monsters'))
    // Blocos da caixa da Wiki (0.6.29): depois dos cards e da mídia,
    // que referenciam; bloco cuja mídia não veio entra sem imagem, e
    // bloco de card que não veio é pulado, sem derrubar o resto.
    importSaveRows(
      db,
      'wiki_blocks',
      rowsOf('wiki_blocks')
        .filter((row) => (db.prepare(`SELECT COUNT(*) AS n FROM cards WHERE id = ?`).get(String(row.card_id ?? '')) as { n: number }).n > 0)
        .map((row) => ({
          ...row,
          media_id: bookMediaExists(row.media_id) ? row.media_id : null,
          target_card_id:
            typeof row.target_card_id === 'string' &&
            (db.prepare(`SELECT COUNT(*) AS n FROM cards WHERE id = ?`).get(row.target_card_id) as { n: number }).n > 0
              ? row.target_card_id
              : null,
        })),
    )
    // Revisão, regiões/névoa e língua inventada (0.6.39): depois dos
    // mapas/cards/mídia que referenciam; referência que não veio vira
    // null ou a linha é pulada, sem derrubar o resto.
    importSaveRows(db, 'contradiction_dismissals', rowsOf('contradiction_dismissals'))
    importSaveRows(
      db,
      'map_regions',
      rowsOf('map_regions')
        .filter((row) => (db.prepare(`SELECT COUNT(*) AS n FROM maps WHERE id = ?`).get(String(row.map_id ?? '')) as { n: number }).n > 0)
        .map((row) => ({
          ...row,
          card_id:
            typeof row.card_id === 'string' &&
            (db.prepare(`SELECT COUNT(*) AS n FROM cards WHERE id = ?`).get(row.card_id) as { n: number }).n > 0
              ? row.card_id
              : null,
        })),
    )
    importSaveRows(
      db,
      'map_fog',
      rowsOf('map_fog').filter(
        (row) => (db.prepare(`SELECT COUNT(*) AS n FROM maps WHERE id = ?`).get(String(row.map_id ?? '')) as { n: number }).n > 0,
      ),
    )
    // Escala do mapa (0.6.47): depois dos mapas que referencia; save
    // antigo sem a tabela importa com o padrão na leitura.
    importSaveRows(
      db,
      'map_scales',
      rowsOf('map_scales').filter(
        (row) => (db.prepare(`SELECT COUNT(*) AS n FROM maps WHERE id = ?`).get(String(row.map_id ?? '')) as { n: number }).n > 0,
      ),
    )
    // Quadros livres dos cards (0.6.52): depois do mundo, dos cards e
    // das colunas que referenciam; posição de card/coluna que não
    // veio é pulada, sem derrubar o resto. Save antigo sem as
    // tabelas importa com nenhum quadro livre.
    importSaveRows(db, 'card_boards', rowsOf('card_boards'))
    importSaveRows(
      db,
      'card_board_columns',
      rowsOf('card_board_columns').filter(
        (row) => (db.prepare(`SELECT COUNT(*) AS n FROM card_boards WHERE id = ?`).get(String(row.board_id ?? '')) as { n: number }).n > 0,
      ),
    )
    importSaveRows(
      db,
      'card_board_cards',
      rowsOf('card_board_cards').filter(
        (row) =>
          (db.prepare(`SELECT COUNT(*) AS n FROM card_boards WHERE id = ?`).get(String(row.board_id ?? '')) as { n: number }).n > 0 &&
          (db.prepare(`SELECT COUNT(*) AS n FROM cards WHERE id = ?`).get(String(row.card_id ?? '')) as { n: number }).n > 0 &&
          (db.prepare(`SELECT COUNT(*) AS n FROM card_board_columns WHERE id = ?`).get(String(row.column_id ?? '')) as { n: number }).n > 0,
      ),
    )
    importSaveRows(
      db,
      'language_words',
      rowsOf('language_words').map((row) => ({
        ...row,
        card_id:
          typeof row.card_id === 'string' &&
          (db.prepare(`SELECT COUNT(*) AS n FROM cards WHERE id = ?`).get(row.card_id) as { n: number }).n > 0
            ? row.card_id
            : null,
        // Símbolo da palavra (0.6.42): save antigo não tem a coluna;
        // save com símbolo cuja imagem não veio importa sem símbolo.
        symbol_media_id: bookMediaExists(row.symbol_media_id) ? row.symbol_media_id : null,
      })),
    )
    importSaveRows(
      db,
      'language_letters',
      rowsOf('language_letters').map((row) => ({
        ...row,
        card_id:
          typeof row.card_id === 'string' &&
          (db.prepare(`SELECT COUNT(*) AS n FROM cards WHERE id = ?`).get(row.card_id) as { n: number }).n > 0
            ? row.card_id
            : null,
        media_id: bookMediaExists(row.media_id) ? row.media_id : null,
      })),
    )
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
  // Dispensa de contradição é do mestre — não vai na cópia do jogador.
  out.contradiction_dismissals = rowsOf('contradiction_dismissals').filter((r) => !inWorld(r))
  // Mesa do mestre (0.6.46) não vaza: combate/iniciativa, notas da
  // sessão e fichas rápidas ficam fora da cópia do jogador. Missões e
  // sessões seguem a regra de sempre, filtradas mais abaixo.
  out.combatants = rowsOf('combatants').filter((r) => !inWorld(r))
  out.combat_state = rowsOf('combat_state').filter((r) => !inWorld(r))
  out.gm_notes = rowsOf('gm_notes').filter((r) => !inWorld(r))
  out.quick_monsters = rowsOf('quick_monsters').filter((r) => !inWorld(r))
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
 * mundo, sem nenhum segredo. Importar a cópia em outro Atlas (ou no
 * celular) mostra só o que o jogador pode ver — porque o resto não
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
