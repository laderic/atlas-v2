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
import { ensure0610, ensure0611, ensure0617, ensure061Tables, ensure0621, ensure0624, ensure0627, ensure068, ensureBaseSchema, ensureCharacterSheetsTable, ensurePhase3Tables } from '../db/migrations'
import { indexCard, rowToCard, syncCardLinks } from './store'

export const BACKUP_FORMAT = 'atlas-backup'
export const BACKUP_VERSION = 2

/** Tabelas incluídas no backup. O restore só aceita colunas que existem (PRAGMA). */
export const BACKUP_TABLES = ['meta', 'worlds', 'media', 'folders', 'card_types', 'cards', 'card_links', 'tags', 'maps', 'map_pins', 'map_stamps', 'map_terrain', 'map_terrain_grid', 'map_paths', 'boards', 'board_nodes', 'board_edges', 'board_node_edges', 'world_calendars', 'timeline_events', 'timeline_events_v1', 'quests', 'quest_cards', 'sessions', 'books', 'chapters', 'chapter_revisions', 'chapter_images', 'card_versions', 'card_sheets', 'character_sheets', 'documents', 'dice_rolls', 'roll_tables', 'daily_goals', 'radio_tracks'] as const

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
    const optional = new Set(['tags', 'maps', 'map_pins', 'map_stamps', 'map_terrain', 'map_terrain_grid', 'map_paths', 'boards', 'board_nodes', 'board_edges', 'board_node_edges', 'world_calendars', 'timeline_events', 'timeline_events_v1', 'quests', 'quest_cards', 'sessions', 'books', 'chapters', 'chapter_revisions', 'chapter_images', 'card_versions', 'card_sheets', 'character_sheets', 'documents', 'dice_rolls', 'roll_tables', 'daily_goals', 'radio_tracks'])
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
    importSaveRows(db, 'timeline_events', rowsOf('timeline_events'))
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
