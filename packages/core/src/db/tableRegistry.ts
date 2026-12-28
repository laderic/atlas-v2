/**
 * Registro único das tabelas (1.0.19, Fase 4 item 22).
 *
 * Antes, cada caminho tinha a sua lista escrita à mão: backup
 * completo, save de um mundo, tabelas opcionais do manifesto,
 * ordem de importação, filtro da cópia do jogador e os ensures
 * antes de importar/restaurar. Tabela nova precisava entrar em
 * todas — e esquecer uma significava save sem aquela parte, sem
 * erro nenhum. Agora cada tabela é declarada UMA vez aqui, com:
 *
 * - `world`: como as linhas dela entram no save de UM mundo
 *   (direto por `world_id`, pelo pai — mapa, quadro, livro… —,
 *   ou não entram: `meta`, metas, rádio e a linha do tempo v1
 *   são do app inteiro, só no backup completo);
 * - `optionalInManifest`: save antigo pode não ter a tabela
 *   (a verificação do manifesto não reclama da ausência);
 * - `player`: o que acontece com ela na cópia do jogador —
 *   `master-only` sai inteira, `history` (versões/revisões) sai,
 *   `filtered` passa pelo filtro de segredos, `unchanged` vai
 *   como está (só tabelas sem texto do mundo);
 * - `importOrder`: posição na importação de um mundo (ordem das
 *   FKs); `null` = não entra na importação de mundo.
 *
 * As listas que os outros módulos usavam (`BACKUP_TABLES`,
 * opcionais, ordem de importação, ensures, tabelas só do mestre)
 * são GERADAS daqui, na mesma ordem de sempre — os testes da
 * 1.0.19 provam que save, cópia do jogador e backup não mudaram.
 *
 * Tabela nova no futuro: declarar aqui (e o ensure que a cria em
 * `ENSURE_BEFORE_IMPORT`) — backup, save, jogador e importação
 * passam a conhecê-la juntos.
 */
import type { SqliteDatabase } from './database'
import {
  ensure0610,
  ensure0611,
  ensure0617,
  ensure061Tables,
  ensure0621,
  ensure0624,
  ensure0627,
  ensure0628,
  ensure0629,
  ensure0634,
  ensure0639,
  ensure0642,
  ensure0643,
  ensure0646,
  ensure0647,
  ensure0648,
  ensure0650,
  ensure0652,
  ensure1025,
  ensure068,
  ensureCharacterSheetsTable,
  ensurePhase3Tables,
} from './migrations'

/** Como as linhas da tabela entram no save de um mundo. */
export type WorldScope =
  /** Não entra no save de um mundo (só backup completo). */
  | { kind: 'app' }
  /** A linha do próprio mundo (`worlds`). */
  | { kind: 'world-row' }
  /** Direto por `world_id`; `optional` = tabela pode não existir em banco antigo aberto por fora. */
  | { kind: 'world'; optional?: boolean }
  /** Pelas linhas do pai já lidas (`column` aponta para o id do pai). */
  | { kind: 'parent'; parent: string; column: string; optional?: boolean }
  /** Ligações entre cards: as duas pontas dentro do mundo. */
  | { kind: 'card-links' }

export type PlayerRule = 'filtered' | 'master-only' | 'history' | 'unchanged'

export interface TableSpec {
  name: string
  world: WorldScope
  optionalInManifest: boolean
  player: PlayerRule
  importOrder: number | null
}

const world = (optional = false): WorldScope => ({ kind: 'world', optional })
const parent = (parentTable: string, column: string, optional = false): WorldScope => ({
  kind: 'parent',
  parent: parentTable,
  column,
  optional,
})

/**
 * Todas as tabelas do backup, NA ORDEM de sempre (a ordem importa:
 * é a ordem de leitura do backup completo e de apagar/inserir no
 * restore).
 */
export const TABLE_REGISTRY: readonly TableSpec[] = [
  { name: 'meta', world: { kind: 'app' }, optionalInManifest: false, player: 'unchanged', importOrder: null },
  { name: 'worlds', world: { kind: 'world-row' }, optionalInManifest: false, player: 'filtered', importOrder: 0 },
  { name: 'media', world: world(), optionalInManifest: false, player: 'filtered', importOrder: 3 },
  { name: 'folders', world: world(), optionalInManifest: false, player: 'filtered', importOrder: 2 },
  { name: 'card_types', world: world(), optionalInManifest: false, player: 'filtered', importOrder: 1 },
  { name: 'cards', world: world(), optionalInManifest: false, player: 'filtered', importOrder: 5 },
  { name: 'card_links', world: { kind: 'card-links' }, optionalInManifest: false, player: 'filtered', importOrder: 44 },
  { name: 'tags', world: world(), optionalInManifest: true, player: 'filtered', importOrder: 4 },
  { name: 'maps', world: world(), optionalInManifest: true, player: 'filtered', importOrder: 6 },
  { name: 'map_pins', world: parent('maps', 'map_id'), optionalInManifest: true, player: 'filtered', importOrder: 7 },
  { name: 'map_stamps', world: parent('maps', 'map_id'), optionalInManifest: true, player: 'unchanged', importOrder: 8 },
  { name: 'map_terrain', world: parent('maps', 'map_id'), optionalInManifest: true, player: 'unchanged', importOrder: 9 },
  { name: 'map_terrain_grid', world: parent('maps', 'map_id'), optionalInManifest: true, player: 'unchanged', importOrder: 11 },
  { name: 'map_paths', world: parent('maps', 'map_id'), optionalInManifest: true, player: 'unchanged', importOrder: 10 },
  { name: 'boards', world: world(), optionalInManifest: true, player: 'filtered', importOrder: 12 },
  { name: 'board_nodes', world: parent('boards', 'board_id'), optionalInManifest: true, player: 'filtered', importOrder: 13 },
  { name: 'board_edges', world: parent('boards', 'board_id'), optionalInManifest: true, player: 'filtered', importOrder: 14 },
  { name: 'board_node_edges', world: parent('boards', 'board_id', true), optionalInManifest: true, player: 'filtered', importOrder: 15 },
  { name: 'world_calendars', world: world(), optionalInManifest: true, player: 'filtered', importOrder: 16 },
  { name: 'timeline_events', world: world(), optionalInManifest: true, player: 'filtered', importOrder: 17 },
  { name: 'timeline_events_v1', world: { kind: 'app' }, optionalInManifest: true, player: 'unchanged', importOrder: null },
  { name: 'quests', world: world(), optionalInManifest: true, player: 'filtered', importOrder: 18 },
  { name: 'quest_cards', world: parent('quests', 'quest_id'), optionalInManifest: true, player: 'filtered', importOrder: 19 },
  { name: 'sessions', world: world(), optionalInManifest: true, player: 'filtered', importOrder: 20 },
  { name: 'books', world: world(), optionalInManifest: true, player: 'filtered', importOrder: 21 },
  { name: 'chapters', world: parent('books', 'book_id'), optionalInManifest: true, player: 'filtered', importOrder: 22 },
  { name: 'chapter_revisions', world: parent('chapters', 'chapter_id'), optionalInManifest: true, player: 'history', importOrder: 23 },
  { name: 'chapter_images', world: parent('chapters', 'chapter_id', true), optionalInManifest: true, player: 'filtered', importOrder: 24 },
  { name: 'card_versions', world: parent('cards', 'card_id'), optionalInManifest: true, player: 'history', importOrder: 25 },
  { name: 'card_sheets', world: parent('cards', 'card_id'), optionalInManifest: true, player: 'filtered', importOrder: 26 },
  { name: 'character_sheets', world: world(), optionalInManifest: true, player: 'filtered', importOrder: 27 },
  { name: 'documents', world: world(true), optionalInManifest: true, player: 'filtered', importOrder: 28 },
  { name: 'dice_rolls', world: world(true), optionalInManifest: true, player: 'filtered', importOrder: 29 },
  { name: 'roll_tables', world: world(true), optionalInManifest: true, player: 'filtered', importOrder: 30 },
  { name: 'wiki_blocks', world: parent('cards', 'card_id', true), optionalInManifest: true, player: 'filtered', importOrder: 35 },
  { name: 'daily_goals', world: { kind: 'app' }, optionalInManifest: true, player: 'unchanged', importOrder: null },
  { name: 'radio_tracks', world: { kind: 'app' }, optionalInManifest: true, player: 'unchanged', importOrder: null },
  { name: 'contradiction_dismissals', world: world(true), optionalInManifest: true, player: 'master-only', importOrder: 36 },
  { name: 'map_regions', world: parent('maps', 'map_id', true), optionalInManifest: true, player: 'filtered', importOrder: 37 },
  { name: 'map_fog', world: parent('maps', 'map_id', true), optionalInManifest: true, player: 'unchanged', importOrder: 38 },
  { name: 'language_words', world: world(true), optionalInManifest: true, player: 'filtered', importOrder: 42 },
  { name: 'language_letters', world: world(true), optionalInManifest: true, player: 'filtered', importOrder: 43 },
  { name: 'combatants', world: world(true), optionalInManifest: true, player: 'master-only', importOrder: 31 },
  { name: 'combat_state', world: world(true), optionalInManifest: true, player: 'master-only', importOrder: 32 },
  { name: 'gm_notes', world: world(true), optionalInManifest: true, player: 'master-only', importOrder: 33 },
  { name: 'quick_monsters', world: world(true), optionalInManifest: true, player: 'master-only', importOrder: 34 },
  { name: 'map_scales', world: parent('maps', 'map_id', true), optionalInManifest: true, player: 'filtered', importOrder: 39 },
  { name: 'card_boards', world: world(true), optionalInManifest: true, player: 'filtered', importOrder: 40 },
  { name: 'card_board_columns', world: parent('card_boards', 'board_id', true), optionalInManifest: true, player: 'filtered', importOrder: 41 },
  { name: 'card_board_cards', world: parent('card_boards', 'board_id', true), optionalInManifest: true, player: 'filtered', importOrder: 41.5 },
  // Lixeira (1.0.25): viaja no save do mundo, mas é só do mestre —
  // fora da cópia do jogador inteira (nem nome de segredo apagado).
  { name: 'trash_items', world: world(true), optionalInManifest: true, player: 'master-only', importOrder: 43.5 },
]

/** Tabelas do backup completo, na ordem de sempre. */
export const BACKUP_TABLES: readonly string[] = TABLE_REGISTRY.map((t) => t.name)

/** Tabelas que save antigo pode não ter (verificação do manifesto). */
export const OPTIONAL_MANIFEST_TABLES: ReadonlySet<string> = new Set(
  TABLE_REGISTRY.filter((t) => t.optionalInManifest).map((t) => t.name),
)

/** Tabelas só do mestre: fora da cópia do jogador, inteiras. */
export const PLAYER_MASTER_ONLY_TABLES: readonly string[] = TABLE_REGISTRY.filter(
  (t) => t.player === 'master-only',
).map((t) => t.name)

/** Tabelas de histórico: fora da cópia do jogador. */
export const PLAYER_HISTORY_TABLES: readonly string[] = TABLE_REGISTRY.filter(
  (t) => t.player === 'history',
).map((t) => t.name)

/** Ordem de inserção ao importar um mundo (FKs), gerada do registro. */
export const WORLD_IMPORT_TABLES: readonly string[] = TABLE_REGISTRY.filter(
  (t) => t.importOrder !== null,
)
  .slice()
  .sort((a, b) => (a.importOrder ?? 0) - (b.importOrder ?? 0))
  .map((t) => t.name)

/**
 * Ensures que rodam antes de importar um mundo ou restaurar um
 * backup (banco aberto por fora da abertura normal pode não ter as
 * tabelas novas), na ordem de sempre. A abertura do app
 * (`initializeDatabase`) roda estes e mais alguns, intercalados
 * com normalizações — lá a ordem é própria e não muda.
 */
export const ENSURE_BEFORE_IMPORT: readonly ((db: SqliteDatabase) => void)[] = [
  ensurePhase3Tables,
  ensureCharacterSheetsTable,
  ensure061Tables,
  ensure068,
  ensure0610,
  ensure0611,
  ensure0617,
  ensure0621,
  ensure0624,
  ensure0627,
  ensure0629,
  ensure0634,
  ensure0628,
  ensure0639,
  ensure0642,
  ensure0643,
  ensure0646,
  ensure0647,
  ensure0648,
  ensure0650,
  ensure0652,
  ensure1025,
]

export function runEnsuresBeforeImport(db: SqliteDatabase): void {
  for (const ensure of ENSURE_BEFORE_IMPORT) ensure(db)
}
