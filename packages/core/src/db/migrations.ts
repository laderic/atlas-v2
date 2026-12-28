import type { SqliteDatabase } from './database'
import { SCHEMA_V1 } from './schema'
import { deleteAppSetting, getAppSetting, setAppSetting } from '../services/appSettings'
import { parseYouTubeUrl } from '../services/youtube'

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
  // v3 (0.2.3): tabela de tags — descrição (e cor) de cada tag do mundo.
  // As tags em si continuam vivendo no conteúdo dos cards (nós tagMention);
  // esta tabela guarda só os metadados (descrição) por (mundo, tag).
  {
    version: 3,
    sql: `CREATE TABLE IF NOT EXISTS tags (
      id TEXT PRIMARY KEY,
      world_id TEXT NOT NULL REFERENCES worlds(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      color TEXT NOT NULL DEFAULT '#9a9cab',
      description TEXT,
      UNIQUE (world_id, name)
    );`,
  },
  // v4 (0.3.0, Fase 2): mapas, pins, carimbos de pergaminho e quadros.
  {
    version: 4,
    sql: `
CREATE TABLE IF NOT EXISTS maps (
  id TEXT PRIMARY KEY,
  world_id TEXT NOT NULL REFERENCES worlds(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'image',
  background_media_id TEXT REFERENCES media(id) ON DELETE SET NULL,
  width INTEGER NOT NULL DEFAULT 1600,
  height INTEGER NOT NULL DEFAULT 1200,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS map_pins (
  id TEXT PRIMARY KEY,
  map_id TEXT NOT NULL REFERENCES maps(id) ON DELETE CASCADE,
  card_id TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  x REAL NOT NULL,
  y REAL NOT NULL,
  UNIQUE (map_id, card_id)
);
CREATE TABLE IF NOT EXISTS map_stamps (
  id TEXT PRIMARY KEY,
  map_id TEXT NOT NULL REFERENCES maps(id) ON DELETE CASCADE,
  asset TEXT NOT NULL,
  x REAL NOT NULL,
  y REAL NOT NULL,
  scale REAL NOT NULL DEFAULT 1,
  rotation REAL NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS boards (
  id TEXT PRIMARY KEY,
  world_id TEXT NOT NULL REFERENCES worlds(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS board_nodes (
  id TEXT PRIMARY KEY,
  board_id TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  card_id TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  x REAL NOT NULL,
  y REAL NOT NULL,
  UNIQUE (board_id, card_id)
);
CREATE TABLE IF NOT EXISTS board_edges (
  id TEXT PRIMARY KEY,
  board_id TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  source_card_id TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  target_card_id TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  label TEXT,
  UNIQUE (board_id, source_card_id, target_card_id)
);`,
  },
  // v5 (0.3.2): traços de pincel de terreno em mapas desenhados.
  {
    version: 5,
    sql: `
CREATE TABLE IF NOT EXISTS map_terrain (
  id TEXT PRIMARY KEY,
  map_id TEXT NOT NULL REFERENCES maps(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  points TEXT NOT NULL,
  size REAL NOT NULL DEFAULT 0.05
);`,
  },
  // v6 (0.3.3): grade de terreno em mapas desenhados — uma linha por mapa,
  // com a grade serializada (uma string por linha, chars '0'..'5') — e a
  // coluna `flip` em `map_stamps` (espelho do carimbo, pincel de carimbo).
  {
    version: 6,
    sql: `
CREATE TABLE IF NOT EXISTS map_terrain_grid (
  map_id TEXT PRIMARY KEY REFERENCES maps(id) ON DELETE CASCADE,
  cols INTEGER NOT NULL,
  rows INTEGER NOT NULL,
  data TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
ALTER TABLE map_stamps ADD COLUMN flip INTEGER NOT NULL DEFAULT 0;`,
  },
  // v7 (0.3.4): caminhos desenhados à mão livre nos mapas — uma polilinha
  // de pontos relativos, com estilo (trilha, estrada ou rio) e largura.
  {
    version: 7,
    sql: `
CREATE TABLE IF NOT EXISTS map_paths (
  id TEXT PRIMARY KEY,
  map_id TEXT NOT NULL REFERENCES maps(id) ON DELETE CASCADE,
  style TEXT NOT NULL DEFAULT 'trilha',
  width REAL NOT NULL DEFAULT 6,
  points TEXT NOT NULL
);`,
  },
  // v8 (0.4.0, Fase 3): linha do tempo (calendário de fantasia + eventos),
  // quests e sessões de campanha, livros com capítulos e revisões.
  {
    version: 8,
    sql: `
CREATE TABLE IF NOT EXISTS world_calendars (
  world_id TEXT PRIMARY KEY REFERENCES worlds(id) ON DELETE CASCADE,
  config TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS timeline_events (
  id TEXT PRIMARY KEY,
  world_id TEXT NOT NULL REFERENCES worlds(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  day INTEGER NOT NULL,
  month INTEGER NOT NULL,
  year INTEGER NOT NULL,
  card_id TEXT REFERENCES cards(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS quests (
  id TEXT PRIMARY KEY,
  world_id TEXT NOT NULL REFERENCES worlds(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'ativa',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS quest_cards (
  quest_id TEXT NOT NULL REFERENCES quests(id) ON DELETE CASCADE,
  card_id TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  UNIQUE (quest_id, card_id)
);
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  world_id TEXT NOT NULL REFERENCES worlds(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  date INTEGER NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  quest_id TEXT REFERENCES quests(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS books (
  id TEXT PRIMARY KEY,
  world_id TEXT NOT NULL REFERENCES worlds(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS chapters (
  id TEXT PRIMARY KEY,
  book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  position INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS chapter_revisions (
  id TEXT PRIMARY KEY,
  chapter_id TEXT NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  word_count INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS card_sheets (
  card_id TEXT PRIMARY KEY REFERENCES cards(id) ON DELETE CASCADE,
  cells TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);`,
  },
  // v9 (0.4.1): fichas de personagem do mundo — a ficha simples (campos
  // com rótulo + valor, em seções, como as propriedades de um card), a
  // planilha (células com as fórmulas em português) e a ficha importada
  // em PDF (o arquivo fica na mídia, com dedup por hash).
  {
    version: 9,
    sql: `
CREATE TABLE IF NOT EXISTS character_sheets (
  id TEXT PRIMARY KEY,
  world_id TEXT NOT NULL REFERENCES worlds(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'simples',
  template_id TEXT,
  card_id TEXT REFERENCES cards(id) ON DELETE SET NULL,
  file_media_id TEXT REFERENCES media(id) ON DELETE SET NULL,
  data TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);`,
  },
  // v10 (0.6.0, Fase 5): card fixado na home do mundo.
  {
    version: 10,
    sql: `ALTER TABLE cards ADD COLUMN pinned INTEGER NOT NULL DEFAULT 0;`,
  },
  // v11 (0.6.1): metas diárias (estado de cada dia, com o baseline das
  // contagens no começo do dia) e músicas do PC no Rádio (só o caminho —
  // o arquivo continua no computador do usuário).
  {
    version: 11,
    sql: `
CREATE TABLE IF NOT EXISTS daily_goals (
  date TEXT PRIMARY KEY,
  goal_id TEXT NOT NULL,
  baseline TEXT NOT NULL,
  completed INTEGER NOT NULL DEFAULT 0,
  completed_at INTEGER
);
CREATE TABLE IF NOT EXISTS radio_tracks (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  path TEXT NOT NULL,
  added_at INTEGER NOT NULL
);`,
  },
  // v12 (0.6.1): histórico de versões dos cards — snapshot do título,
  // do texto, das propriedades e do tipo ANTES de cada edição relevante,
  // igual às revisões de capítulos.
  {
    version: 12,
    sql: `
CREATE TABLE IF NOT EXISTS card_versions (
  id TEXT PRIMARY KEY,
  card_id TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  properties TEXT NOT NULL,
  type_id TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_card_versions_card ON card_versions (card_id, created_at DESC);`,
  },
  // v13 (0.6.1): status Canon/Rascunho por card. Cards antigos nascem
  // Canon (já eram o mundo); cards novos nascem Rascunho (createCard).
  {
    version: 13,
    sql: `ALTER TABLE cards ADD COLUMN status TEXT NOT NULL DEFAULT 'canon';`,
  },
  // v14 (0.6.2): o limite de versões por card (20 → 5) e de revisões por
  // capítulo (50 → 5) passa a valer também para o que já existe, e a
  // playlist única do Rádio vira lista — tudo pelo `ensure062`, em JS,
  // chamado na abertura do banco (DEPOIS do `ensurePhase3Tables`, que
  // cria `chapter_revisions` nos bancos antigos). Não dá para pôr o
  // DELETE aqui: o `runMigrations` roda antes dos ensures, e num banco
  // estilo v1 a tabela ainda não existe quando a v14 rodaria — o DELETE
  // quebraria a abertura com "no such table: chapter_revisions".
  {
    version: 14,
    sql: `-- v14 (0.6.2): ver ensure062 em migrations.ts.`,
  },
  // v15 (0.6.8): nós de texto e imagem no quadro (card em branco que vira
  // texto ou foto). A tabela `board_nodes` ganha `kind`/`text`/`media_id`
  // e o `card_id` passa a aceitar NULL — o que exige reconstruir a tabela
  // (o SQLite não altera a nulidade de uma coluna). Não dá para pôr o
  // rebuild aqui: o `runMigrations` roda antes dos ensures, e num banco
  // estilo v1 a tabela ainda não existe quando a v15 rodaria — o rebuild
  // quebraria a abertura com "no such table: board_nodes". Tudo pelo
  // `ensure068`, em JS, chamado na abertura do banco (DEPOIS do
  // `ensureMapsTables`, que cria a tabela nos bancos antigos).
  {
    version: 15,
    sql: `-- v15 (0.6.8): ver ensure068 em migrations.ts.`,
  },
  // v16 (0.6.10): ligações do quadro envolvendo nós que não são card
  // (card em branco, texto e imagem também ligam). A tabela nova guarda
  // essas ligações por nó; card com card continua em `board_edges` +
  // `card_links`, sem mudar nada. O CREATE TABLE IF NOT EXISTS pode
  // rodar mesmo num banco estilo v1 (sem `boards`/`board_nodes` ainda):
  // o SQLite aceita FK para tabela que ainda não existe, e os ensures
  // criam as tabelas logo depois na abertura. O `ensure0610` repete o
  // CREATE em toda abertura (idempotente), para bancos que o
  // `runMigrations` pula.
  {
    version: 16,
    sql: `CREATE TABLE IF NOT EXISTS board_node_edges (
  id TEXT PRIMARY KEY,
  board_id TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  from_node_id TEXT NOT NULL REFERENCES board_nodes(id) ON DELETE CASCADE,
  to_node_id TEXT NOT NULL REFERENCES board_nodes(id) ON DELETE CASCADE,
  label TEXT,
  UNIQUE (board_id, from_node_id, to_node_id),
  CHECK (from_node_id <> to_node_id)
);`,
  },
  // v17 (0.6.11): tamanho dos nós do quadro (`width`/`height` em
  // `board_nodes`) para redimensionar texto, imagem e card em branco
  // arrastando a borda/canto. Não dá para pôr os ALTERs aqui: o
  // `runMigrations` roda antes dos ensures — num banco estilo v1 a
  // tabela ainda não existe, e num banco novo o `ensure068` reconstruiria
  // `board_nodes` sem as colunas novas, apagando-as. Tudo pelo
  // `ensure0611`, em JS, chamado na abertura depois do `ensure068` e do
  // `ensure0610`.
  {
    version: 17,
    sql: `-- v17 (0.6.11): ver ensure0611 em migrations.ts.`,
  },
  // v18 (0.6.17): livro diagramado — autor, sinopse, arte da capa e da
  // contracapa e o JSON da diagramação em `books`, mais a tabela
  // `chapter_images` (imagem livre na página do capítulo, com posição
  // e tamanho em mm; o texto contorna). Os ALTERs não vão aqui pelo
  // mesmo motivo da v17 (banco estilo v1 pode não ter `books` quando o
  // runMigrations roda) — tudo pelo `ensure0617`, em JS, idempotente.
  {
    version: 18,
    sql: `-- v18 (0.6.17): ver ensure0617 em migrations.ts.`,
  },
  // v19 (0.6.21): documentos do mundo para consultar (PDF, Word, texto
  // e imagens) — tabela `documents` apontando para a linha de `media`
  // onde o arquivo mora. O CREATE TABLE IF NOT EXISTS pode rodar mesmo
  // num banco estilo v1 (FK para tabela que ainda não existe é aceita,
  // como na v16); o `ensure0621` repete o CREATE em toda abertura.
  {
    version: 19,
    sql: `CREATE TABLE IF NOT EXISTS documents (
  id TEXT PRIMARY KEY,
  world_id TEXT NOT NULL REFERENCES worlds(id) ON DELETE CASCADE,
  media_id TEXT NOT NULL REFERENCES media(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  kind TEXT NOT NULL,
  ext TEXT NOT NULL,
  size INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);`,
  },
  // v20 (0.6.24): sistema de dados — histórico das jogadas do mundo
  // (data/horário, dados jogados e resultado em JSON, modificador e
  // total). Mesmo cuidado da v19: CREATE IF NOT EXISTS aqui e o
  // `ensure0624` repetindo em toda abertura.
  {
    version: 20,
    sql: `CREATE TABLE IF NOT EXISTS dice_rolls (
  id TEXT PRIMARY KEY,
  world_id TEXT NOT NULL REFERENCES worlds(id) ON DELETE CASCADE,
  modifier INTEGER NOT NULL DEFAULT 0,
  total INTEGER,
  items TEXT NOT NULL DEFAULT '[]',
  created_at INTEGER NOT NULL
);`,
  },
  // v21 (0.6.27): geradores e tabelas próprias — a tabela `roll_tables`
  // guarda as tabelas do usuário (nome + itens em JSON) por mundo. A
  // coluna `label` em `dice_rolls` (rolagem de tabela no histórico)
  // entra pelo `ensure0624`, que já roda em toda abertura. Mesmo
  // cuidado da v19/v20: CREATE IF NOT EXISTS aqui e o `ensure0627`
  // repetindo em toda abertura.
  {
    version: 21,
    sql: `CREATE TABLE IF NOT EXISTS roll_tables (
  id TEXT PRIMARY KEY,
  world_id TEXT NOT NULL REFERENCES worlds(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  items TEXT NOT NULL DEFAULT '[]',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);`,
  },
  // v22 (0.6.28): modo jogador com segredos — `cards.secret` marca o
  // card inteiro como segredo (some no modo jogador e na cópia dos
  // jogadores). Trechos secretos dentro do texto são marcação
  // `||…||` no conteúdo, sem coluna nova. O `ensure0628` repete a
  // garantia em toda abertura, para bancos cujo `user_version` já
  // passou de 22 sem a coluna.
  {
    version: 22,
    sql: `ALTER TABLE cards ADD COLUMN secret INTEGER NOT NULL DEFAULT 0;`,
  },
  // v23 (0.6.29): Wiki no estilo página com caixa de informações — a
  // tabela `wiki_blocks` guarda os blocos próprios que o usuário monta
  // na caixa lateral da página do card (texto com rótulo, imagem da
  // biblioteca, link para outro card), na ordem dele. Mesmo cuidado da
  // v21: CREATE IF NOT EXISTS aqui e o `ensure0629` repetindo em toda
  // abertura. Apagar o card apaga os blocos (CASCADE); apagar a mídia
  // ou o card de destino só zera a referência (SET NULL).
  {
    version: 23,
    sql: `CREATE TABLE IF NOT EXISTS wiki_blocks (
  id TEXT PRIMARY KEY,
  card_id TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  label TEXT NOT NULL DEFAULT '',
  text TEXT NOT NULL DEFAULT '',
  media_id TEXT REFERENCES media(id) ON DELETE SET NULL,
  target_card_id TEXT REFERENCES cards(id) ON DELETE SET NULL,
  position INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);`,
  },
  // v24 (0.6.34): linha do tempo visual — evento com duração (fim
  // opcional), cor própria e capa própria. Colunas novas em
  // `timeline_events`, todas anuláveis: evento antigo continua pontual,
  // sem cor e sem capa. O `ensure0634` repete a garantia em toda
  // abertura, para bancos cujo `user_version` já passou de 24 sem as
  // colunas (banco antigo restaurado/importado).
  {
    version: 24,
    // Sem ALTER aqui: num banco estilo v1 (user_version = 10) as
    // migrações rodam antes dos ensures e a `timeline_events` pode
    // nem existir ainda (ou ser a legada) — quem adiciona as colunas
    // é o `ensure0634`, em JS, na abertura, depois do
    // `ensurePhase3Tables` (mesmo padrão da v14/v15).
    sql: `-- v24 (0.6.34): ver ensure0634 em migrations.ts.`,
  },
  // v25 (0.6.39): contradições dispensadas, regiões e névoa do mapa,
  // pin que abre outro mapa e língua inventada (dicionário e alfabeto).
  // Mesmo padrão da v24: quem cria é o `ensure0639`, em JS, na abertura.
  {
    version: 25,
    sql: `-- v25 (0.6.39): ver ensure0639 em migrations.ts.`,
  },
  // v26 (0.6.42): símbolo próprio da palavra do dicionário
  // (`language_words.symbol_media_id`). Quem garante é o
  // `ensure0642`, em JS, na abertura — inclusive em banco antigo
  // cuja tabela já existia sem a coluna (lição da 0.6.40).
  {
    version: 26,
    sql: `-- v26 (0.6.42): ver ensure0642 em migrations.ts.`,
  },
  // v27 (0.6.43): tabela antiga com coluna extra NOT NULL sem padrão
  // (language_words.language_id) bloqueando o INSERT novo. Quem
  // reconstrói no formato novo preservando as linhas é o
  // `ensure0643`, em JS, na abertura.
  {
    version: 27,
    sql: `-- v27 (0.6.43): ver ensure0643 em migrations.ts.`,
  },
  // v28 (0.6.46): Mesa de RPG — combate/iniciativa, notas rápidas da
  // sessão e fichas rápidas de monstro/NPC por mundo. Quem cria é o
  // `ensure0646`, em JS, na abertura (inclusive completando/reconstruindo
  // tabela antiga de mesmo nome sem apagar dado — lições 0.6.40/0.6.43).
  {
    version: 28,
    sql: `-- v28 (0.6.46): ver ensure0646 em migrations.ts.`,
  },
  // v29 (0.6.47): escala customizável do mapa (tamanho, unidade e
  // velocidades de viagem por mapa, tabela `map_scales`). Quem cria é
  // o `ensure0647`, em JS, na abertura (inclusive completando/
  // reconstruindo tabela antiga de mesmo nome sem apagar dado —
  // lições 0.6.40/0.6.43).
  {
    version: 29,
    sql: `-- v29 (0.6.47): ver ensure0647 em migrations.ts.`,
  },
  // v30 (0.6.48): apelidos do card (`cards.aliases`, lista em JSON) —
  // busca e sugestão do `@` pelo apelido e ligação automática do
  // nome/apelido no texto. Mesmo padrão da v22 (`cards.secret`): o
  // ALTER entra aqui e o `ensure0648` repete a garantia em toda
  // abertura, para bancos cujo `user_version` já passou de 30 sem a
  // coluna (banco antigo restaurado/importado — lição da 0.6.40).
  {
    version: 30,
    sql: `ALTER TABLE cards ADD COLUMN aliases TEXT NOT NULL DEFAULT '[]';`,
  },
  // v31 (0.6.50): editorial do livro — `books.isbn` (ISBN-13 só com
  // dígitos) e `books.catalog` (ficha catalográfica em JSON). Mesmo
  // padrão da v18: quem cria é o `ensure0650`, em JS, porque banco
  // antigo pode ainda não ter a tabela `books` quando a migração roda.
  {
    version: 31,
    sql: `-- v31 (0.6.50): ver ensure0650 em migrations.ts.`,
  },
  // v32 (0.6.52): quadros livres dos cards — `card_boards`,
  // `card_board_columns` e `card_board_cards` (em qual coluna de
  // cada quadro cada card está). Quem cria é o `ensure0652`, em JS,
  // na abertura (inclusive completando/reconstruindo tabela antiga
  // de mesmo nome sem apagar dado — lições 0.6.40/0.6.43).
  {
    version: 32,
    sql: `-- v32 (0.6.52): ver ensure0652 em migrations.ts.`,
  },
  // v33 (0.6.64): índices de leitura (item 16 da análise) — quem
  // cria é o `ensure0664`, em JS, na abertura, conferindo tabela e
  // coluna antes (banco antigo hostil não quebra). Índice não entra
  // no save nem no backup: ele se recria sozinho ao abrir.
  {
    version: 33,
    sql: `-- v33 (0.6.64): ver ensure0664 em migrations.ts.`,
  },
  // v34 (1.0.25): lixeira do mundo — quem cria é o `ensure1025`, em
  // JS, na abertura (banco antigo sem a tabela abre igual, vazia).
  {
    version: 34,
    sql: `-- v34 (1.0.25): ver ensure1025 em migrations.ts.`,
  },
]

export const LATEST_VERSION = MIGRATIONS[MIGRATIONS.length - 1].version

export function currentVersion(db: SqliteDatabase): number {
  return db.pragma('user_version', { simple: true }) as number
}

/** Roda as migrações pendentes, cada uma na sua transação. */
export function runMigrations(db: SqliteDatabase): void {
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
export function ensureBaseSchema(db: SqliteDatabase): void {
  const sql = SCHEMA_V1.replace(/CREATE TABLE /g, 'CREATE TABLE IF NOT EXISTS ')
    .replace(/CREATE VIRTUAL TABLE /g, 'CREATE VIRTUAL TABLE IF NOT EXISTS ')
    .replace(/CREATE INDEX /g, 'CREATE INDEX IF NOT EXISTS ')
  db.exec(sql)
  ensureCardCoverColumn(db)
  ensureCardPinnedColumn(db)
  ensureCardStatusColumn(db)
}

/**
 * Garante a coluna `status` em `cards` (migração v13, 0.6.1), mesmo em
 * bancos cujo `user_version` já passou de 13 — é o caso do banco do Atlas
 * antigo (`user_version = 10`), em que o `runMigrations` pula a v13 como
 * pulava as anteriores. Idempotente: só altera quando a coluna não existe.
 * Cards antigos nascem Canon (já eram o mundo).
 */
export function ensureCardStatusColumn(db: SqliteDatabase): void {
  const cols = db.pragma('table_info(cards)') as { name: string }[]
  if (!cols.some((c) => c.name === 'status')) {
    db.exec(`ALTER TABLE cards ADD COLUMN status TEXT NOT NULL DEFAULT 'canon'`)
  }
}

/**
 * Garante a coluna `pinned` em `cards` (migração v10, 0.6.0), mesmo em
 * bancos cujo `user_version` já passou de 10 — é o caso do banco do Atlas
 * antigo (`user_version = 10`), em que o `runMigrations` pula a v10 como
 * pulava as anteriores. Idempotente: só altera quando a coluna não existe.
 */
export function ensureCardPinnedColumn(db: SqliteDatabase): void {
  const cols = db.pragma('table_info(cards)') as { name: string }[]
  if (!cols.some((c) => c.name === 'pinned')) {
    db.exec(`ALTER TABLE cards ADD COLUMN pinned INTEGER NOT NULL DEFAULT 0`)
  }
}

/**
 * Garante a coluna `cover_media_id` em `cards` (migração v2, 0.2.2), mesmo
 * em bancos cujo `user_version` já passou de 2 — é o caso do banco do Atlas
 * antigo (`user_version = 10`), em que o `runMigrations` pula a v2 como
 * pulava a v1. Idempotente: só altera quando a coluna não existe.
 */
export function ensureCardCoverColumn(db: SqliteDatabase): void {
  const cols = db.pragma('table_info(cards)') as { name: string }[]
  if (!cols.some((c) => c.name === 'cover_media_id')) {
    db.exec(`ALTER TABLE cards ADD COLUMN cover_media_id TEXT REFERENCES media(id) ON DELETE SET NULL`)
  }
}

/**
 * Garante a tabela `tags` (migração v3, 0.2.3), mesmo em bancos cujo
 * `user_version` já passou de 3 — é o caso do banco do Atlas antigo
 * (`user_version = 10`), em que o `runMigrations` pula a v3 como pulava
 * as anteriores. Idempotente.
 */
export function ensureTagsTable(db: SqliteDatabase): void {
  db.exec(`CREATE TABLE IF NOT EXISTS tags (
    id TEXT PRIMARY KEY,
    world_id TEXT NOT NULL REFERENCES worlds(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    color TEXT NOT NULL DEFAULT '#9a9cab',
    description TEXT,
    UNIQUE (world_id, name)
  )`)
}

/**
 * Garante a coluna `folder_id` em `media` (pastas da biblioteca, 0.2.3).
 * O schema v1 já a prevê, mas bancos criados por builds antigas podem não
 * tê-la. Idempotente.
 */
export function ensureMediaFolderColumn(db: SqliteDatabase): void {
  const cols = db.pragma('table_info(media)') as { name: string }[]
  if (!cols.some((c) => c.name === 'folder_id')) {
    db.exec(`ALTER TABLE media ADD COLUMN folder_id TEXT`)
  }
}

/**
 * Garante as tabelas de mapas e quadros (migração v4, 0.3.0), mesmo em
 * bancos cujo `user_version` já passou de 4 — é o caso do banco do Atlas
 * antigo (`user_version = 10`), em que o `runMigrations` pula a v4 como
 * pulava as anteriores. Idempotente.
 */
export function ensureMapsTables(db: SqliteDatabase): void {
  const v4 = MIGRATIONS.find((m) => m.version === 4)
  if (v4) db.exec(v4.sql)
  // Bancos do Atlas antigo (user_version = 10) já têm uma tabela `maps`
  // (id, world_id, folder_id, name, image_id, width, height) — o CREATE
  // TABLE IF NOT EXISTS acima não toca nela, e o INSERT de createMap
  // quebra com "table maps has no column named kind" (0.3.1). Completa
  // as colunas que faltam, sem apagar dados. Idempotente.
  const cols = db.pragma('table_info(maps)') as { name: string }[]
  const has = (name: string) => cols.some((c) => c.name === name)
  if (!has('kind')) {
    db.exec(`ALTER TABLE maps ADD COLUMN kind TEXT NOT NULL DEFAULT 'image'`)
  }
  if (!has('background_media_id')) {
    db.exec(`ALTER TABLE maps ADD COLUMN background_media_id TEXT REFERENCES media(id) ON DELETE SET NULL`)
  }
  if (!has('created_at')) {
    db.exec(`ALTER TABLE maps ADD COLUMN created_at INTEGER NOT NULL DEFAULT 0`)
  }
  if (!has('updated_at')) {
    db.exec(`ALTER TABLE maps ADD COLUMN updated_at INTEGER NOT NULL DEFAULT 0`)
  }
  // Mapas antigos da v1 passam a abrir como mapas de imagem, com o fundo
  // que já tinham (image_id -> background_media_id).
  if (has('image_id')) {
    db.exec(`UPDATE maps SET background_media_id = image_id WHERE background_media_id IS NULL AND image_id IS NOT NULL`)
  }
}

/**
 * Garante a tabela de traços de terreno (migração v5, 0.3.2), mesmo em
 * bancos cujo `user_version` já passou de 5 — é o caso do banco do Atlas
 * antigo (`user_version = 10`), em que o `runMigrations` pula a v5 como
 * pulava as anteriores. Idempotente.
 */
export function ensureTerrainTable(db: SqliteDatabase): void {
  const v5 = MIGRATIONS.find((m) => m.version === 5)
  if (v5) db.exec(v5.sql)
}

/**
 * Garante a tabela da grade de terreno (migração v6, 0.3.3), mesmo em
 * bancos cujo `user_version` já passou de 6 — é o caso do banco do Atlas
 * antigo (`user_version = 10`), em que o `runMigrations` pula a v6 como
 * pulava as anteriores. Idempotente.
 */
export function ensureTerrainGridTable(db: SqliteDatabase): void {
  // Só a tabela: o ALTER da coluna `flip` vive na migração v6 e no
  // ensureMapStampFlipColumn — rodar o SQL da v6 aqui de novo quebraria
  // com "duplicate column" em bancos onde a v6 já rodou.
  db.exec(`CREATE TABLE IF NOT EXISTS map_terrain_grid (
    map_id TEXT PRIMARY KEY REFERENCES maps(id) ON DELETE CASCADE,
    cols INTEGER NOT NULL,
    rows INTEGER NOT NULL,
    data TEXT NOT NULL,
    updated_at INTEGER NOT NULL
  )`)
}

/**
 * Garante a coluna `flip` em `map_stamps` (espelho do carimbo, 0.3.3,
 * pincel de carimbo estilo Inkarnate). Idempotente: só altera quando a
 * coluna não existe.
 */
export function ensureMapStampFlipColumn(db: SqliteDatabase): void {
  const cols = db.pragma('table_info(map_stamps)') as { name: string }[]
  if (!cols.some((c) => c.name === 'flip')) {
    db.exec(`ALTER TABLE map_stamps ADD COLUMN flip INTEGER NOT NULL DEFAULT 0`)
  }
}

/**
 * Garante a tabela de caminhos (migração v7, 0.3.4), mesmo em bancos
 * cujo `user_version` já passou de 7 — é o caso do banco do Atlas antigo
 * (`user_version = 10`), em que o `runMigrations` pula a v7 como pulava
 * as anteriores. Idempotente.
 */
export function ensureMapPathsTable(db: SqliteDatabase): void {
  const v7 = MIGRATIONS.find((m) => m.version === 7)
  if (v7) db.exec(v7.sql)
}

/**
 * Garante as tabelas da Fase 3 (migração v8, 0.4.0): calendário e eventos
 * da linha do tempo, quests e sessões, livros, capítulos e revisões.
 * Mesmo em bancos cujo `user_version` já passou de 8 — é o caso do banco
 * do Atlas antigo (`user_version = 10`), em que o `runMigrations` pula a
 * v8 como pulava as anteriores. Idempotente.
 */
export function ensurePhase3Tables(db: SqliteDatabase): void {
  // O Atlas antigo JÁ TEM uma tabela `timeline_events` — com outro formato
  // (timeline_id, era_id, version, sort_value, date_label — sem world_id,
  // sem dia/mês/ano). O `CREATE TABLE IF NOT EXISTS` da v8 não toca nela,
  // e o `listTimelineEvents` quebra com "no such column: world_id" (0.4.1):
  // a tela trava em "Carregando a linha do tempo…". A correção é guardar
  // a tabela antiga com outro nome (sem apagar os eventos da v1) e só
  // então criar a tabela nova no formato da v2. Idempotente: depois da
  // primeira vez, a tabela já é a da v2 e nada acontece.
  migrateLegacyTimelineEventsTable(db)
  const v8 = MIGRATIONS.find((m) => m.version === 8)
  if (v8) db.exec(v8.sql)
  // A tabela preservada existe sempre (vazia quando não há dados da v1),
  // para o backup/restore não quebrar com "no such table".
  db.exec(`CREATE TABLE IF NOT EXISTS timeline_events_v1 (
    id TEXT PRIMARY KEY,
    timeline_id TEXT NOT NULL,
    era_id TEXT,
    version TEXT NOT NULL DEFAULT 'canon',
    title TEXT NOT NULL,
    description TEXT,
    sort_value REAL NOT NULL,
    date_label TEXT,
    card_id TEXT
  )`)
}

/**
 * Renomeia a `timeline_events` do Atlas antigo (v1) para
 * `timeline_events_v1`, preservando os eventos. Só age quando a tabela
 * existe no formato da v1 (tem `timeline_id` e NÃO tem `world_id`) — a
 * tabela da v2 (com `world_id`) nunca é tocada.
 */
export function migrateLegacyTimelineEventsTable(db: SqliteDatabase): void {
  const exists = (db.prepare(`SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'timeline_events'`).get() as { n: number }).n > 0
  if (!exists) return
  const cols = db.pragma('table_info(timeline_events)') as { name: string }[]
  const has = (name: string) => cols.some((c) => c.name === name)
  if (!has('timeline_id') || has('world_id')) return
  const targetExists = (db.prepare(`SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'timeline_events_v1'`).get() as { n: number }).n > 0
  const target = targetExists ? `timeline_events_v1_${Date.now()}` : 'timeline_events_v1'
  db.exec(`ALTER TABLE timeline_events RENAME TO ${target}`)
}

/**
 * Garante a tabela de fichas de personagem (migração v9, 0.4.1), mesmo em
 * bancos cujo `user_version` já passou de 9 — é o caso do banco do Atlas
 * antigo (`user_version = 10`), em que o `runMigrations` pula a v9 como
 * pulava as anteriores. Idempotente.
 */
export function ensureCharacterSheetsTable(db: SqliteDatabase): void {
  const v9 = MIGRATIONS.find((m) => m.version === 9)
  if (v9) db.exec(v9.sql)
  // Bancos que já têm a tabela sem a coluna do PDF (criada por uma
  // 0.4.1 parcial) ganham a coluna, sem apagar nada.
  const cols = db.pragma('table_info(character_sheets)') as { name: string }[]
  if (!cols.some((c) => c.name === 'file_media_id')) {
    db.exec(`ALTER TABLE character_sheets ADD COLUMN file_media_id TEXT REFERENCES media(id) ON DELETE SET NULL`)
  }
}

/**
 * Garante as tabelas e colunas da 0.6.1 (migrações v11, v12 e v13): metas
 * diárias, músicas do PC no Rádio, histórico de versões dos cards e
 * status Canon/Rascunho. Mesmo em bancos cujo `user_version` já passou
 * de 13 — é o caso do banco do Atlas antigo (`user_version = 10`), em que
 * o `runMigrations` pula as novas como pulava as anteriores. Idempotente.
 */
export function ensure061Tables(db: SqliteDatabase): void {
  const v11 = MIGRATIONS.find((m) => m.version === 11)
  if (v11) db.exec(v11.sql)
  const v12 = MIGRATIONS.find((m) => m.version === 12)
  if (v12) db.exec(v12.sql)
  // A v13 é coluna (ALTER TABLE não é idempotente): vai pelo ensure
  // próprio, dentro do ensureBaseSchema.
}

/**
 * Garante a 0.6.2 (migração v14) em qualquer banco, mesmo nos que o
 * `runMigrations` pula — é o caso do banco do Atlas antigo
 * (`user_version = 10`). Idempotente: roda em toda abertura.
 *
 * - A playlist única do Rádio (`radio.youtubeUrl`, 0.6.1) vira o
 *   primeiro item da lista (`radio.youtubePlaylists`), sem perder o link
 *   — o nome é buscado depois, na tela do Rádio.
 * - Versões de cards e revisões de capítulos além de 5 por card/capítulo
 *   são aparadas (o prune em SQL no fim desta função).
 */
export function ensure062(db: SqliteDatabase): void {
  const legacy = getAppSetting(db, 'radio.youtubeUrl')
  if (legacy) {
    const parsed = parseYouTubeUrl(legacy)
    if (parsed) {
      const existing = getAppSetting(db, 'radio.youtubePlaylists')
      if (!existing) {
        setAppSetting(
          db,
          'radio.youtubePlaylists',
          JSON.stringify([{ id: crypto.randomUUID(), url: legacy.trim(), name: null, parsed }]),
        )
      }
    }
    deleteAppSetting(db, 'radio.youtubeUrl')
  }
  const v14 = MIGRATIONS.find((m) => m.version === 14)
  if (v14) db.exec(v14.sql)
  // Apaga as versões/revisões além de 5 por card/capítulo (o SQL da v14
  // não pode fazer isso — ver o comentário da migração). Só apara quando
  // a tabela existe (banco estilo v1 ainda não tem `card_versions` nem
  // `chapter_revisions` antes dos ensures — o `IF EXISTS` não vale para
  // DELETE, então confere antes).
  for (const table of ['card_versions', 'chapter_revisions']) {
    const row = db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?`).get(table) as { name: string } | undefined
    if (!row) continue
    const key = table === 'card_versions' ? 'card_id' : 'chapter_id'
    db.exec(`DELETE FROM ${table} WHERE id NOT IN (
      SELECT id FROM ${table} AS t
      WHERE t.${key} = ${table}.${key}
      ORDER BY t.created_at DESC, t.rowid DESC LIMIT 5
    )`)
  }
}

/**
 * Garante a 0.6.8 (migração v15) em qualquer banco, mesmo nos que o
 * `runMigrations` pula — é o caso do banco do Atlas antigo
 * (`user_version = 10`), em que a tabela `board_nodes` nem existe quando
 * a v15 rodaria. Idempotente: roda em toda abertura.
 *
 * - `board_nodes` ganha `kind` ('card' | 'blank' | 'text' | 'image'),
 *   `text` e `media_id`, e o `card_id` passa a aceitar NULL (só o nó de
 *   card tem card). Como o SQLite não altera a nulidade de uma coluna, a
 *   tabela é reconstruída — os nós antigos viram `kind: 'card'` e
 *   continuam exatamente onde estavam, sem perder nada.
 * - Se a tabela não existe, ela é criada já no formato novo.
 */
export function ensure068(db: SqliteDatabase): void {
  const tableExists =
    (db.prepare(`SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'board_nodes'`).get() as { n: number }).n > 0
  if (!tableExists) {
    db.exec(`CREATE TABLE board_nodes (
      id TEXT PRIMARY KEY,
      board_id TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
      card_id TEXT REFERENCES cards(id) ON DELETE CASCADE,
      kind TEXT NOT NULL DEFAULT 'card',
      text TEXT,
      media_id TEXT REFERENCES media(id) ON DELETE SET NULL,
      x REAL NOT NULL,
      y REAL NOT NULL,
      width REAL,
      height REAL,
      UNIQUE (board_id, card_id)
    )`)
    return
  }
  const cols = db.pragma('table_info(board_nodes)') as { name: string }[]
  if (cols.some((c) => c.name === 'kind')) return
  db.transaction(() => {
    db.exec(`CREATE TABLE board_nodes_new (
      id TEXT PRIMARY KEY,
      board_id TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
      card_id TEXT REFERENCES cards(id) ON DELETE CASCADE,
      kind TEXT NOT NULL DEFAULT 'card',
      text TEXT,
      media_id TEXT REFERENCES media(id) ON DELETE SET NULL,
      x REAL NOT NULL,
      y REAL NOT NULL,
      width REAL,
      height REAL,
      UNIQUE (board_id, card_id)
    )`)
    db.exec(`INSERT INTO board_nodes_new (id, board_id, card_id, kind, text, media_id, x, y, width, height)
      SELECT id, board_id, card_id, 'card', NULL, NULL, x, y, 160, 116 FROM board_nodes`)
    db.exec(`DROP TABLE board_nodes`)
    db.exec(`ALTER TABLE board_nodes_new RENAME TO board_nodes`)
  })()
}

/**
 * Garante a 0.6.10 (migração v16) em qualquer banco, mesmo nos que o
 * `runMigrations` pula — é o caso de um banco cujo `user_version` já
 * passou de 16 sem a tabela. Idempotente: roda em toda abertura, depois
 * do `ensure068` (que garante `board_nodes` no formato novo).
 *
 * A tabela `board_node_edges` guarda as ligações do quadro que envolvem
 * nós de card em branco, texto ou imagem. Quadros antigos não perdem
 * nada: a tabela nasce vazia e as ligações card-card continuam em
 * `board_edges`.
 */
export function ensure0610(db: SqliteDatabase): void {
  const v16 = MIGRATIONS.find((m) => m.version === 16)
  if (v16) db.exec(v16.sql)
}

/**
 * Garante a 0.6.11 (migração v17) em qualquer banco, mesmo nos que o
 * `runMigrations` pula. Idempotente: roda em toda abertura, depois do
 * `ensure068` (que garante `board_nodes`) e do `ensure0610`.
 *
 * `board_nodes` ganha `width`/`height` (px do canvas) para o
 * redimensionar de texto, imagem e card em branco. Nós antigos recebem
 * o tamanho que já tinham na tela, por tipo — card 160×116, em branco
 * 200×100, texto 200×80 e imagem 220×160 — então nenhum quadro muda de
 * aparência ao atualizar. Valores ausentes ou fora dos limites (backup
 * antigo, save importado) também são normalizados aqui.
 */
export function ensure0611(db: SqliteDatabase): void {
  const tableExists =
    (db.prepare(`SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'board_nodes'`).get() as { n: number }).n > 0
  if (!tableExists) return
  const cols = db.pragma('table_info(board_nodes)') as { name: string }[]
  const has = (name: string) => cols.some((c) => c.name === name)
  if (!has('width')) db.exec(`ALTER TABLE board_nodes ADD COLUMN width REAL`)
  if (!has('height')) db.exec(`ALTER TABLE board_nodes ADD COLUMN height REAL`)
  // Sem `kind` (banco muito antigo que o ensure068 ainda não
  // reconstruiu) todos os nós são cards.
  const kindExpr = has('kind') ? 'kind' : `'card'`
  db.exec(`UPDATE board_nodes SET
    width = CASE
      WHEN ${kindExpr} = 'card' OR width IS NULL OR width < 140 OR width > 640 THEN
        CASE ${kindExpr} WHEN 'card' THEN 160 WHEN 'image' THEN 220 ELSE 200 END
      ELSE width
    END,
    height = CASE
      WHEN ${kindExpr} = 'card' OR height IS NULL OR height < 64 OR height > 720 THEN
        CASE ${kindExpr} WHEN 'card' THEN 116 WHEN 'image' THEN 160 WHEN 'blank' THEN 100 ELSE 80 END
      ELSE height
    END
    WHERE width IS NULL OR width < 140 OR width > 640
       OR height IS NULL OR height < 64 OR height > 720
       OR (${kindExpr} = 'card' AND (width <> 160 OR height <> 116))`)
}

/**
 * Garante a 0.6.17 (migração v18) em qualquer banco: colunas de capa/
 * diagramação em `books` e a tabela `chapter_images`. Idempotente:
 * roda em toda abertura, depois do `ensurePhase3Tables` (que cria
 * `books`/`chapters` nos bancos antigos). Livros antigos ganham autor
 * e sinopse vazios e design nulo (o serviço completa com os padrões).
 */
export function ensure0617(db: SqliteDatabase): void {
  const booksExists =
    (db.prepare(`SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'books'`).get() as { n: number }).n > 0
  if (booksExists) {
    const cols = db.pragma('table_info(books)') as { name: string }[]
    const has = (name: string) => cols.some((c) => c.name === name)
    if (!has('author')) db.exec(`ALTER TABLE books ADD COLUMN author TEXT NOT NULL DEFAULT ''`)
    if (!has('synopsis')) db.exec(`ALTER TABLE books ADD COLUMN synopsis TEXT NOT NULL DEFAULT ''`)
    if (!has('cover_media_id')) {
      db.exec(`ALTER TABLE books ADD COLUMN cover_media_id TEXT REFERENCES media(id) ON DELETE SET NULL`)
    }
    if (!has('back_media_id')) {
      db.exec(`ALTER TABLE books ADD COLUMN back_media_id TEXT REFERENCES media(id) ON DELETE SET NULL`)
    }
    if (!has('design')) db.exec(`ALTER TABLE books ADD COLUMN design TEXT`)
  }
  db.exec(`CREATE TABLE IF NOT EXISTS chapter_images (
  id TEXT PRIMARY KEY,
  chapter_id TEXT NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
  media_id TEXT NOT NULL REFERENCES media(id) ON DELETE CASCADE,
  page_index INTEGER NOT NULL DEFAULT 0,
  x_mm REAL NOT NULL DEFAULT 20,
  y_mm REAL NOT NULL DEFAULT 30,
  width_mm REAL NOT NULL DEFAULT 60,
  height_mm REAL NOT NULL DEFAULT 45,
  caption TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
)`)
}

/**
 * Garante a 0.6.21 (migração v19) em qualquer banco: a tabela
 * `documents` (documentos do mundo para consultar). Idempotente: roda
 * em toda abertura. O arquivo de cada documento mora numa linha de
 * `media` com `type = 'document'`, na mesma pasta por conteúdo do
 * resto — então backup, save de mundo e a pasta de dados já levam os
 * documentos junto sem caminho novo.
 */
export function ensure0621(db: SqliteDatabase): void {
  db.exec(`CREATE TABLE IF NOT EXISTS documents (
  id TEXT PRIMARY KEY,
  world_id TEXT NOT NULL REFERENCES worlds(id) ON DELETE CASCADE,
  media_id TEXT NOT NULL REFERENCES media(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  kind TEXT NOT NULL,
  ext TEXT NOT NULL,
  size INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
)`)
}

/**
 * Garante a 0.6.24 (migração v20) em qualquer banco: a tabela
 * `dice_rolls` (histórico do sistema de dados). Idempotente: roda em
 * toda abertura. Cada linha é uma jogada do mundo — quando foi, quais
 * dados entraram e o que caiu em cada um (JSON em `items`), o
 * modificador e o total. Viaja no save do mundo e no backup.
 */
export function ensure0624(db: SqliteDatabase): void {
  db.exec(`CREATE TABLE IF NOT EXISTS dice_rolls (
  id TEXT PRIMARY KEY,
  world_id TEXT NOT NULL REFERENCES worlds(id) ON DELETE CASCADE,
  modifier INTEGER NOT NULL DEFAULT 0,
  total INTEGER,
  items TEXT NOT NULL DEFAULT '[]',
  label TEXT,
  created_at INTEGER NOT NULL
)`)
  // 0.6.27: a rolagem de tabela própria entra no mesmo histórico com
  // um rótulo ("nome da tabela: item") e sem dados. Banco criado
  // antes ganha a coluna aqui, idempotente.
  const cols = (db.prepare(`PRAGMA table_info(dice_rolls)`).all() as { name: string }[]).map((c) => c.name)
  if (!cols.includes('label')) {
    db.exec(`ALTER TABLE dice_rolls ADD COLUMN label TEXT`)
  }
}

/**
 * Garante a 0.6.27 (migração v21) em qualquer banco: a tabela
 * `roll_tables` (tabelas próprias do usuário, por mundo). Idempotente:
 * roda em toda abertura. Viaja no save do mundo e no backup.
 */
export function ensure0627(db: SqliteDatabase): void {
  db.exec(`CREATE TABLE IF NOT EXISTS roll_tables (
  id TEXT PRIMARY KEY,
  world_id TEXT NOT NULL REFERENCES worlds(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  items TEXT NOT NULL DEFAULT '[]',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
)`)
}

/**
 * Garante a 0.6.28 (migração v22) em qualquer banco: a coluna
 * `cards.secret` (card secreto do modo jogador). Idempotente: roda em
 * toda abertura. Cards antigos nascem não-secretos.
 */
export function ensure0628(db: SqliteDatabase): void {
  const tableExists =
    (db.prepare(`SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'cards'`).get() as { n: number }).n > 0
  if (!tableExists) return
  const cols = db.pragma('table_info(cards)') as { name: string }[]
  if (!cols.some((c) => c.name === 'secret')) {
    db.exec(`ALTER TABLE cards ADD COLUMN secret INTEGER NOT NULL DEFAULT 0`)
  }
}

/**
 * Garante a 0.6.29 (migração v23) em qualquer banco: a tabela
 * `wiki_blocks` (blocos da caixa de informações da Wiki, por card).
 * Idempotente: roda em toda abertura. Viaja no save do mundo e no
 * backup.
 */
export function ensure0629(db: SqliteDatabase): void {
  db.exec(`CREATE TABLE IF NOT EXISTS wiki_blocks (
  id TEXT PRIMARY KEY,
  card_id TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  label TEXT NOT NULL DEFAULT '',
  text TEXT NOT NULL DEFAULT '',
  media_id TEXT REFERENCES media(id) ON DELETE SET NULL,
  target_card_id TEXT REFERENCES cards(id) ON DELETE SET NULL,
  position INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
)`)
}

/**
 * Garante a 0.6.34 (migração v24) em qualquer banco: as colunas de
 * duração, cor e capa do evento da linha do tempo. Idempotente: roda
 * em toda abertura. Evento antigo nasce pontual, sem cor e sem capa.
 * Só mexe na tabela no formato atual (com `world_id`) — a tabela
 * legada da v1 é renomeada pelo `ensurePhase3Tables` antes.
 */
export function ensure0634(db: SqliteDatabase): void {
  const tableExists =
    (db.prepare(`SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'timeline_events'`).get() as { n: number }).n > 0
  if (!tableExists) return
  const cols = (db.pragma('table_info(timeline_events)') as { name: string }[]).map((c) => c.name)
  if (!cols.includes('world_id')) return
  if (!cols.includes('end_day')) db.exec(`ALTER TABLE timeline_events ADD COLUMN end_day INTEGER`)
  if (!cols.includes('end_month')) db.exec(`ALTER TABLE timeline_events ADD COLUMN end_month INTEGER`)
  if (!cols.includes('end_year')) db.exec(`ALTER TABLE timeline_events ADD COLUMN end_year INTEGER`)
  if (!cols.includes('color')) db.exec(`ALTER TABLE timeline_events ADD COLUMN color TEXT`)
  if (!cols.includes('cover_media_id')) {
    // Sem a tabela `media` (banco mínimo/legado), a coluna nasce sem
    // FK — com FK para tabela inexistente, qualquer INSERT no evento
    // quebraria com "no such table: main.media".
    const mediaExists =
      (db.prepare(`SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'media'`).get() as { n: number }).n > 0
    db.exec(
      mediaExists
        ? `ALTER TABLE timeline_events ADD COLUMN cover_media_id TEXT REFERENCES media(id) ON DELETE SET NULL`
        : `ALTER TABLE timeline_events ADD COLUMN cover_media_id TEXT`,
    )
  }
}

/**
 * Garante a 0.6.39 (migração v25) em qualquer banco: avisos de
 * contradição dispensados, regiões nomeadas e névoa (fog of war) do
 * mapa, pin que abre outro mapa (`map_pins.target_map_id`) e língua
 * inventada (palavras do dicionário e letras do alfabeto, ligadas ao
 * card de Idioma). Idempotente: roda em toda abertura. Tudo viaja no
 * save do mundo e no backup.
 *
 * Banco antigo pode JÁ TER tabelas com esses nomes em outro formato
 * (sem `world_id` etc., como já aconteceu com `maps` e
 * `timeline_events` da v1): o `CREATE TABLE IF NOT EXISTS` não toca
 * nelas e a consulta quebra com "no such column: world_id" (0.6.40,
 * tela da língua no mundo que já existia). Por isso, depois de criar
 * o que falta, completa as colunas que faltam em cada tabela, sem
 * apagar dado — e a palavra/letra antiga ganha o mundo do card dela.
 */
export function ensure0639(db: SqliteDatabase): void {
  const tableExists = (name: string) =>
    (db.prepare(`SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = ?`).get(name) as { n: number }).n > 0
  const columnsOf = (name: string) =>
    (db.pragma(`table_info(${name})`) as { name: string }[]).map((c) => c.name)
  // Completa as colunas que faltam numa tabela que já existia em
  // formato antigo. Coluna nova nasce anulável ou com padrão — o
  // SQLite não aceita NOT NULL sem padrão numa tabela com dados.
  const ensureColumns = (table: string, columns: Record<string, string>) => {
    if (!tableExists(table)) return
    const cols = columnsOf(table)
    for (const [name, ddl] of Object.entries(columns)) {
      if (!cols.includes(name)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${ddl}`)
    }
  }

  db.exec(`CREATE TABLE IF NOT EXISTS contradiction_dismissals (
  world_id TEXT NOT NULL REFERENCES worlds(id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (world_id, key)
)`)
  if (!columnsOf('contradiction_dismissals').includes('world_id')) {
    // Formato antigo: a chave primária é só `key`, então o mesmo aviso
    // não poderia ser dispensado em dois mundos. Reconstrói a tabela
    // no formato novo preservando as linhas (mundo desconhecido vira
    // NULL e não casa com mundo nenhum — nada é apagado; por isso a
    // tabela reconstruída aceita world_id nulo).
    const cols = columnsOf('contradiction_dismissals')
    const keyExpr = cols.includes('key') ? 'key' : "''"
    const createdExpr = cols.includes('created_at') ? 'created_at' : '0'
    db.exec(`CREATE TABLE contradiction_dismissals_new (
  world_id TEXT REFERENCES worlds(id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (world_id, key)
)`)
    db.exec(
      `INSERT OR IGNORE INTO contradiction_dismissals_new (world_id, key, created_at)
       SELECT NULL, ${keyExpr}, ${createdExpr} FROM contradiction_dismissals`,
    )
    db.exec(`DROP TABLE contradiction_dismissals`)
    db.exec(`ALTER TABLE contradiction_dismissals_new RENAME TO contradiction_dismissals`)
  }
  ensureColumns('contradiction_dismissals', {
    key: `TEXT NOT NULL DEFAULT ''`,
    created_at: `INTEGER NOT NULL DEFAULT 0`,
  })

  db.exec(`CREATE TABLE IF NOT EXISTS map_regions (
  id TEXT PRIMARY KEY,
  map_id TEXT NOT NULL REFERENCES maps(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '#b5542d',
  points TEXT NOT NULL DEFAULT '[]',
  card_id TEXT REFERENCES cards(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
)`)
  ensureColumns('map_regions', {
    map_id: `TEXT REFERENCES maps(id) ON DELETE CASCADE`,
    name: `TEXT NOT NULL DEFAULT ''`,
    color: `TEXT NOT NULL DEFAULT '#b5542d'`,
    points: `TEXT NOT NULL DEFAULT '[]'`,
    card_id: `TEXT REFERENCES cards(id) ON DELETE SET NULL`,
    created_at: `INTEGER NOT NULL DEFAULT 0`,
    updated_at: `INTEGER NOT NULL DEFAULT 0`,
  })

  db.exec(`CREATE TABLE IF NOT EXISTS map_fog (
  map_id TEXT PRIMARY KEY REFERENCES maps(id) ON DELETE CASCADE,
  cols INTEGER NOT NULL,
  rows INTEGER NOT NULL,
  data TEXT NOT NULL,
  updated_at INTEGER NOT NULL
)`)
  ensureColumns('map_fog', {
    cols: `INTEGER NOT NULL DEFAULT 0`,
    rows: `INTEGER NOT NULL DEFAULT 0`,
    data: `TEXT NOT NULL DEFAULT ''`,
    updated_at: `INTEGER NOT NULL DEFAULT 0`,
  })

  db.exec(`CREATE TABLE IF NOT EXISTS language_words (
  id TEXT PRIMARY KEY,
  world_id TEXT NOT NULL REFERENCES worlds(id) ON DELETE CASCADE,
  card_id TEXT REFERENCES cards(id) ON DELETE CASCADE,
  word TEXT NOT NULL,
  meaning TEXT NOT NULL DEFAULT '',
  pronunciation TEXT NOT NULL DEFAULT '',
  word_class TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
)`)
  ensureColumns('language_words', {
    world_id: `TEXT REFERENCES worlds(id) ON DELETE CASCADE`,
    card_id: `TEXT REFERENCES cards(id) ON DELETE CASCADE`,
    word: `TEXT NOT NULL DEFAULT ''`,
    meaning: `TEXT NOT NULL DEFAULT ''`,
    pronunciation: `TEXT NOT NULL DEFAULT ''`,
    word_class: `TEXT NOT NULL DEFAULT ''`,
    created_at: `INTEGER NOT NULL DEFAULT 0`,
    updated_at: `INTEGER NOT NULL DEFAULT 0`,
  })

  db.exec(`CREATE TABLE IF NOT EXISTS language_letters (
  id TEXT PRIMARY KEY,
  world_id TEXT NOT NULL REFERENCES worlds(id) ON DELETE CASCADE,
  card_id TEXT REFERENCES cards(id) ON DELETE CASCADE,
  letter TEXT NOT NULL,
  symbol TEXT NOT NULL DEFAULT '',
  media_id TEXT REFERENCES media(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
)`)
  ensureColumns('language_letters', {
    world_id: `TEXT REFERENCES worlds(id) ON DELETE CASCADE`,
    card_id: `TEXT REFERENCES cards(id) ON DELETE CASCADE`,
    letter: `TEXT NOT NULL DEFAULT ''`,
    symbol: `TEXT NOT NULL DEFAULT ''`,
    media_id: `TEXT REFERENCES media(id) ON DELETE SET NULL`,
    created_at: `INTEGER NOT NULL DEFAULT 0`,
    updated_at: `INTEGER NOT NULL DEFAULT 0`,
  })

  // Palavra/letra antiga sem mundo: o mundo é o do card dela.
  if (tableExists('cards') && columnsOf('cards').includes('world_id')) {
    for (const table of ['language_words', 'language_letters']) {
      db.exec(
        `UPDATE ${table} SET world_id = (SELECT c.world_id FROM cards c WHERE c.id = ${table}.card_id)
         WHERE (world_id IS NULL OR world_id = '') AND card_id IS NOT NULL
           AND EXISTS (SELECT 1 FROM cards c WHERE c.id = ${table}.card_id)`,
      )
    }
  }

  if (tableExists('map_pins')) {
    const cols = columnsOf('map_pins')
    if (!cols.includes('target_map_id')) {
      db.exec(`ALTER TABLE map_pins ADD COLUMN target_map_id TEXT REFERENCES maps(id) ON DELETE SET NULL`)
    }
  }
}

/**
 * Garante a 0.6.42 (migração v26) em qualquer banco: a palavra do
 * dicionário ganha símbolo próprio (`symbol_media_id`, imagem da
 * biblioteca — recortada, inteira ou desenhada no app). Idempotente.
 * Banco antigo pode ter `language_words` em formato anterior, sem a
 * coluna: completa sem apagar dado (mesma lição da 0.6.40). A letra
 * já tinha `media_id` desde a 0.6.39; o `ensure0639` continua
 * garantindo as tabelas da língua inteiras.
 */
export function ensure0642(db: SqliteDatabase): void {
  ensure0639(db)
  const tableExists = (name: string) =>
    (db.prepare(`SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = ?`).get(name) as { n: number }).n > 0
  if (!tableExists('language_words')) return
  const cols = (db.pragma('table_info(language_words)') as { name: string }[]).map((c) => c.name)
  if (!cols.includes('symbol_media_id')) {
    const mediaExists = tableExists('media')
    db.exec(
      mediaExists
        ? `ALTER TABLE language_words ADD COLUMN symbol_media_id TEXT REFERENCES media(id) ON DELETE SET NULL`
        : `ALTER TABLE language_words ADD COLUMN symbol_media_id TEXT`,
    )
  }
}

/**
 * Garante a 0.6.43 (migração v27) em qualquer banco: nenhuma tabela
 * criada pelos ensures fica bloqueada por coluna de formato antigo.
 *
 * A 0.6.40 completou as colunas que FALTAVAM nas tabelas da v25, mas o
 * banco do laderic também tinha coluna que SOBRAVA: `language_words`
 * com `language_id TEXT NOT NULL` sem padrão (formato de outra época).
 * A língua abria, mas adicionar palavra quebrava com "NOT NULL
 * constraint failed: language_words.language_id" — o código novo não
 * conhece nem preenche a coluna antiga, e todo INSERT novo morre nela.
 *
 * A correção é geral e idempotente: para cada tabela dos ensures (e
 * `board_nodes`/`timeline_events`, que ganharam colunas por ensure),
 * se a tabela existente tem algo que bloqueia o INSERT no formato novo
 * — coluna extra NOT NULL sem padrão, coluna do formato novo que virou
 * NOT NULL sem padrão onde o formato novo aceita NULL ou tem padrão,
 * chave primária diferente da do formato novo (o ON CONFLICT dos
 * serviços depende dela) ou coluna de chave que falta — a tabela é
 * RECONSTRUÍDA no formato novo preservando as linhas, como já era
 * feito com `contradiction_dismissals`. Coluna que o formato antigo
 * aceitava nula (ou nem tinha) continua aceitando nula na tabela
 * reconstruída, para nenhuma linha antiga ser perdida; referência
 * para linha que não existe mais vira NULL na cópia, pelo mesmo motivo.
 * Tabela já no formato novo não é tocada.
 */
interface EnsureTableSpec {
  columns: Record<string, string>
  constraints?: string[]
  indexes?: string[]
}

const ENSURE_TABLES_0643: Record<string, EnsureTableSpec> = {
  character_sheets: {
    columns: {
      id: 'TEXT PRIMARY KEY',
      world_id: 'TEXT NOT NULL REFERENCES worlds(id) ON DELETE CASCADE',
      name: 'TEXT NOT NULL',
      kind: `TEXT NOT NULL DEFAULT 'simples'`,
      template_id: 'TEXT',
      card_id: 'TEXT REFERENCES cards(id) ON DELETE SET NULL',
      file_media_id: 'TEXT REFERENCES media(id) ON DELETE SET NULL',
      data: `TEXT NOT NULL DEFAULT '{}'`,
      created_at: 'INTEGER NOT NULL',
      updated_at: 'INTEGER NOT NULL',
    },
  },
  daily_goals: {
    columns: {
      date: 'TEXT PRIMARY KEY',
      goal_id: 'TEXT NOT NULL',
      baseline: 'TEXT NOT NULL',
      completed: 'INTEGER NOT NULL DEFAULT 0',
      completed_at: 'INTEGER',
    },
  },
  radio_tracks: {
    columns: {
      id: 'TEXT PRIMARY KEY',
      name: 'TEXT NOT NULL',
      path: 'TEXT NOT NULL',
      added_at: 'INTEGER NOT NULL',
    },
  },
  card_versions: {
    columns: {
      id: 'TEXT PRIMARY KEY',
      card_id: 'TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE',
      title: 'TEXT NOT NULL',
      content: 'TEXT NOT NULL',
      properties: 'TEXT NOT NULL',
      type_id: 'TEXT',
      created_at: 'INTEGER NOT NULL',
    },
    indexes: ['CREATE INDEX IF NOT EXISTS idx_card_versions_card ON card_versions (card_id, created_at DESC)'],
  },
  board_nodes: {
    columns: {
      id: 'TEXT PRIMARY KEY',
      board_id: 'TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE',
      card_id: 'TEXT REFERENCES cards(id) ON DELETE CASCADE',
      kind: `TEXT NOT NULL DEFAULT 'card'`,
      text: 'TEXT',
      media_id: 'TEXT REFERENCES media(id) ON DELETE SET NULL',
      x: 'REAL NOT NULL',
      y: 'REAL NOT NULL',
      width: 'REAL',
      height: 'REAL',
    },
    constraints: ['UNIQUE (board_id, card_id)'],
  },
  board_node_edges: {
    columns: {
      id: 'TEXT PRIMARY KEY',
      board_id: 'TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE',
      from_node_id: 'TEXT NOT NULL REFERENCES board_nodes(id) ON DELETE CASCADE',
      to_node_id: 'TEXT NOT NULL REFERENCES board_nodes(id) ON DELETE CASCADE',
      label: 'TEXT',
    },
    constraints: ['UNIQUE (board_id, from_node_id, to_node_id)', 'CHECK (from_node_id <> to_node_id)'],
  },
  chapter_images: {
    columns: {
      id: 'TEXT PRIMARY KEY',
      chapter_id: 'TEXT NOT NULL REFERENCES chapters(id) ON DELETE CASCADE',
      media_id: 'TEXT NOT NULL REFERENCES media(id) ON DELETE CASCADE',
      page_index: 'INTEGER NOT NULL DEFAULT 0',
      x_mm: 'REAL NOT NULL DEFAULT 20',
      y_mm: 'REAL NOT NULL DEFAULT 30',
      width_mm: 'REAL NOT NULL DEFAULT 60',
      height_mm: 'REAL NOT NULL DEFAULT 45',
      caption: `TEXT NOT NULL DEFAULT ''`,
      created_at: 'INTEGER NOT NULL',
      updated_at: 'INTEGER NOT NULL',
    },
  },
  documents: {
    columns: {
      id: 'TEXT PRIMARY KEY',
      world_id: 'TEXT NOT NULL REFERENCES worlds(id) ON DELETE CASCADE',
      media_id: 'TEXT NOT NULL REFERENCES media(id) ON DELETE CASCADE',
      name: 'TEXT NOT NULL',
      kind: 'TEXT NOT NULL',
      ext: 'TEXT NOT NULL',
      size: 'INTEGER NOT NULL DEFAULT 0',
      created_at: 'INTEGER NOT NULL',
      updated_at: 'INTEGER NOT NULL',
    },
  },
  dice_rolls: {
    columns: {
      id: 'TEXT PRIMARY KEY',
      world_id: 'TEXT NOT NULL REFERENCES worlds(id) ON DELETE CASCADE',
      modifier: 'INTEGER NOT NULL DEFAULT 0',
      total: 'INTEGER',
      items: `TEXT NOT NULL DEFAULT '[]'`,
      label: 'TEXT',
      created_at: 'INTEGER NOT NULL',
    },
  },
  roll_tables: {
    columns: {
      id: 'TEXT PRIMARY KEY',
      world_id: 'TEXT NOT NULL REFERENCES worlds(id) ON DELETE CASCADE',
      name: 'TEXT NOT NULL',
      items: `TEXT NOT NULL DEFAULT '[]'`,
      created_at: 'INTEGER NOT NULL',
      updated_at: 'INTEGER NOT NULL',
    },
  },
  wiki_blocks: {
    columns: {
      id: 'TEXT PRIMARY KEY',
      card_id: 'TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE',
      kind: 'TEXT NOT NULL',
      label: `TEXT NOT NULL DEFAULT ''`,
      text: `TEXT NOT NULL DEFAULT ''`,
      media_id: 'TEXT REFERENCES media(id) ON DELETE SET NULL',
      target_card_id: 'TEXT REFERENCES cards(id) ON DELETE SET NULL',
      position: 'INTEGER NOT NULL DEFAULT 0',
      created_at: 'INTEGER NOT NULL',
      updated_at: 'INTEGER NOT NULL',
    },
  },
  timeline_events: {
    columns: {
      id: 'TEXT PRIMARY KEY',
      world_id: 'TEXT NOT NULL REFERENCES worlds(id) ON DELETE CASCADE',
      title: 'TEXT NOT NULL',
      description: `TEXT NOT NULL DEFAULT ''`,
      day: 'INTEGER NOT NULL',
      month: 'INTEGER NOT NULL',
      year: 'INTEGER NOT NULL',
      card_id: 'TEXT REFERENCES cards(id) ON DELETE SET NULL',
      created_at: 'INTEGER NOT NULL',
      updated_at: 'INTEGER NOT NULL',
      end_day: 'INTEGER',
      end_month: 'INTEGER',
      end_year: 'INTEGER',
      color: 'TEXT',
      cover_media_id: 'TEXT REFERENCES media(id) ON DELETE SET NULL',
    },
  },
  contradiction_dismissals: {
    columns: {
      world_id: 'TEXT NOT NULL REFERENCES worlds(id) ON DELETE CASCADE',
      key: 'TEXT NOT NULL',
      created_at: 'INTEGER NOT NULL',
    },
    constraints: ['PRIMARY KEY (world_id, key)'],
  },
  map_regions: {
    columns: {
      id: 'TEXT PRIMARY KEY',
      map_id: 'TEXT NOT NULL REFERENCES maps(id) ON DELETE CASCADE',
      name: 'TEXT NOT NULL',
      color: `TEXT NOT NULL DEFAULT '#b5542d'`,
      points: `TEXT NOT NULL DEFAULT '[]'`,
      card_id: 'TEXT REFERENCES cards(id) ON DELETE SET NULL',
      created_at: 'INTEGER NOT NULL',
      updated_at: 'INTEGER NOT NULL',
    },
  },
  map_fog: {
    columns: {
      map_id: 'TEXT PRIMARY KEY REFERENCES maps(id) ON DELETE CASCADE',
      cols: 'INTEGER NOT NULL',
      rows: 'INTEGER NOT NULL',
      data: 'TEXT NOT NULL',
      updated_at: 'INTEGER NOT NULL',
    },
  },
  language_words: {
    columns: {
      id: 'TEXT PRIMARY KEY',
      world_id: 'TEXT NOT NULL REFERENCES worlds(id) ON DELETE CASCADE',
      card_id: 'TEXT REFERENCES cards(id) ON DELETE CASCADE',
      word: 'TEXT NOT NULL',
      meaning: `TEXT NOT NULL DEFAULT ''`,
      pronunciation: `TEXT NOT NULL DEFAULT ''`,
      word_class: `TEXT NOT NULL DEFAULT ''`,
      symbol_media_id: 'TEXT REFERENCES media(id) ON DELETE SET NULL',
      created_at: 'INTEGER NOT NULL',
      updated_at: 'INTEGER NOT NULL',
    },
  },
  language_letters: {
    columns: {
      id: 'TEXT PRIMARY KEY',
      world_id: 'TEXT NOT NULL REFERENCES worlds(id) ON DELETE CASCADE',
      card_id: 'TEXT REFERENCES cards(id) ON DELETE CASCADE',
      letter: 'TEXT NOT NULL',
      symbol: `TEXT NOT NULL DEFAULT ''`,
      media_id: 'TEXT REFERENCES media(id) ON DELETE SET NULL',
      created_at: 'INTEGER NOT NULL',
      updated_at: 'INTEGER NOT NULL',
    },
  },
  // Mesa de RPG (0.6.46): mesma garantia — tabela antiga de mesmo nome
  // com coluna extra NOT NULL sem padrão é reconstruída sem perder linha.
  combatants: {
    columns: {
      id: 'TEXT PRIMARY KEY',
      world_id: 'TEXT NOT NULL REFERENCES worlds(id) ON DELETE CASCADE',
      card_id: 'TEXT REFERENCES cards(id) ON DELETE SET NULL',
      name: 'TEXT NOT NULL',
      initiative: 'INTEGER',
      initiative_bonus: 'INTEGER NOT NULL DEFAULT 0',
      hp_current: 'INTEGER NOT NULL DEFAULT 10',
      hp_max: 'INTEGER NOT NULL DEFAULT 10',
      condition: `TEXT NOT NULL DEFAULT ''`,
      seq: 'INTEGER NOT NULL DEFAULT 0',
      created_at: 'INTEGER NOT NULL',
      updated_at: 'INTEGER NOT NULL',
    },
    indexes: ['CREATE INDEX IF NOT EXISTS idx_combatants_world ON combatants (world_id, seq)'],
  },
  combat_state: {
    columns: {
      world_id: 'TEXT PRIMARY KEY REFERENCES worlds(id) ON DELETE CASCADE',
      round: 'INTEGER NOT NULL DEFAULT 1',
      current_combatant_id: 'TEXT REFERENCES combatants(id) ON DELETE SET NULL',
      updated_at: 'INTEGER NOT NULL',
    },
  },
  gm_notes: {
    columns: {
      world_id: 'TEXT PRIMARY KEY REFERENCES worlds(id) ON DELETE CASCADE',
      text: `TEXT NOT NULL DEFAULT ''`,
      updated_at: 'INTEGER NOT NULL',
    },
  },
  quick_monsters: {
    columns: {
      id: 'TEXT PRIMARY KEY',
      world_id: 'TEXT NOT NULL REFERENCES worlds(id) ON DELETE CASCADE',
      name: 'TEXT NOT NULL',
      hp: 'INTEGER NOT NULL DEFAULT 10',
      defense: `TEXT NOT NULL DEFAULT ''`,
      attack: `TEXT NOT NULL DEFAULT ''`,
      notes: `TEXT NOT NULL DEFAULT ''`,
      created_at: 'INTEGER NOT NULL',
      updated_at: 'INTEGER NOT NULL',
    },
  },
  // Escala do mapa (0.6.47): mesma garantia — tabela antiga de mesmo
  // nome com coluna extra NOT NULL sem padrão é reconstruída sem
  // perder a linha (o tamanho que o usuário já tinha definido fica).
  map_scales: {
    columns: {
      map_id: 'TEXT PRIMARY KEY REFERENCES maps(id) ON DELETE CASCADE',
      width_value: 'REAL NOT NULL DEFAULT 1000',
      unit: `TEXT NOT NULL DEFAULT 'km'`,
      unit_name: `TEXT NOT NULL DEFAULT ''`,
      walk_per_day: 'REAL NOT NULL DEFAULT 30',
      horse_per_day: 'REAL NOT NULL DEFAULT 60',
      boat_cart_per_day: 'REAL NOT NULL DEFAULT 40',
      updated_at: 'INTEGER NOT NULL',
    },
  },
  // Quadros livres dos cards (0.6.52): mesma garantia — tabela antiga
  // de mesmo nome com coluna extra NOT NULL sem padrão é reconstruída
  // sem perder linha. A ordem importa: quadro, coluna, posição.
  card_boards: {
    columns: {
      id: 'TEXT PRIMARY KEY',
      world_id: 'TEXT NOT NULL REFERENCES worlds(id) ON DELETE CASCADE',
      name: 'TEXT NOT NULL',
      seq: 'INTEGER NOT NULL DEFAULT 0',
      created_at: 'INTEGER NOT NULL',
      updated_at: 'INTEGER NOT NULL',
    },
    indexes: ['CREATE INDEX IF NOT EXISTS idx_card_boards_world ON card_boards (world_id, seq)'],
  },
  card_board_columns: {
    columns: {
      id: 'TEXT PRIMARY KEY',
      board_id: 'TEXT NOT NULL REFERENCES card_boards(id) ON DELETE CASCADE',
      name: 'TEXT NOT NULL',
      seq: 'INTEGER NOT NULL DEFAULT 0',
      created_at: 'INTEGER NOT NULL',
      updated_at: 'INTEGER NOT NULL',
    },
    indexes: ['CREATE INDEX IF NOT EXISTS idx_card_board_columns_board ON card_board_columns (board_id, seq)'],
  },
  card_board_cards: {
    columns: {
      board_id: 'TEXT NOT NULL REFERENCES card_boards(id) ON DELETE CASCADE',
      card_id: 'TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE',
      column_id: 'TEXT NOT NULL REFERENCES card_board_columns(id) ON DELETE CASCADE',
      seq: 'INTEGER NOT NULL DEFAULT 0',
      updated_at: 'INTEGER NOT NULL',
    },
    constraints: ['PRIMARY KEY (board_id, card_id)'],
    indexes: ['CREATE INDEX IF NOT EXISTS idx_card_board_cards_board ON card_board_cards (board_id, column_id, seq)'],
  },
}

export function ensure0643(db: SqliteDatabase): void {
  const tableExists = (name: string) =>
    (db.prepare(`SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = ?`).get(name) as { n: number }).n > 0
  type ColInfo = { name: string; notnull: number; dflt_value: unknown; pk: number }
  const columnsOf = (name: string) => db.pragma(`table_info(${name})`) as ColInfo[]

  const rebuilds: { table: string; spec: EnsureTableSpec; existing: ColInfo[] }[] = []
  for (const [table, spec] of Object.entries(ENSURE_TABLES_0643)) {
    if (!tableExists(table)) continue
    // A timeline_events legada da v1 (sem world_id) é renomeada pelo
    // ensurePhase3Tables antes; se ainda estiver aqui, não é a nossa.
    if (table === 'timeline_events' && !columnsOf(table).some((c) => c.name === 'world_id')) continue
    const existing = columnsOf(table)
    const byName = new Map(existing.map((c) => [c.name, c]))
    const canonicalPk = Object.entries(spec.columns)
      .filter(([, ddl]) => /\bPRIMARY KEY\b/.test(ddl))
      .map(([name]) => name)
    const constraintPk = (spec.constraints ?? [])
      .map((c) => c.match(/^PRIMARY KEY \(([^)]+)\)$/)?.[1]?.split(',').map((s) => s.trim()))
      .find(Boolean)
    const expectedPk = (constraintPk ?? canonicalPk).slice().sort()
    const existingPk = existing.filter((c) => c.pk > 0).map((c) => c.name).sort()
    const blocking =
      // Coluna extra obrigatória sem padrão: o INSERT novo não a
      // preenche e morre nela (o language_id do print).
      existing.some(
        (c) => !(c.name in spec.columns) && c.notnull === 1 && c.dflt_value === null && c.pk === 0,
      ) ||
      // Coluna do formato novo que o formato antigo travou em NOT NULL
      // sem padrão, onde o formato novo aceita NULL ou tem padrão: o
      // INSERT novo pode omiti-la e morreria nela.
      Object.entries(spec.columns).some(([name, ddl]) => {
        const col = byName.get(name)
        if (!col || col.notnull !== 1 || col.dflt_value !== null || col.pk > 0) return false
        return !/\bNOT NULL\b/.test(ddl) || /\bDEFAULT\b/.test(ddl)
      }) ||
      // Coluna de chave que falta não entra por ALTER TABLE.
      Object.entries(spec.columns).some(
        ([name, ddl]) => !byName.has(name) && /\b(PRIMARY KEY|UNIQUE)\b/.test(ddl),
      ) ||
      // Chave primária diferente: o ON CONFLICT dos serviços e a
      // unicidade esperada dependem dela.
      expectedPk.join(',') !== existingPk.join(',')
    if (blocking) rebuilds.push({ table, spec, existing })
  }
  if (rebuilds.length === 0) return

  // Reconstruir com foreign_keys ligado apagaria em cascata as linhas
  // de quem referencia a tabela (ex.: board_node_edges → board_nodes).
  // Desliga só durante a reconstrução, fora de transação (o pragma é
  // ignorado dentro dela), e religa como estava.
  const fkWasOn = (db.pragma('foreign_keys', { simple: true }) as number) === 1
  if (fkWasOn) db.pragma('foreign_keys = OFF')
  try {
    db.transaction(() => {
      for (const { table, spec, existing } of rebuilds) {
        const byName = new Map(existing.map((c) => [c.name, c]))
        const defs = Object.entries(spec.columns).map(([name, ddl]) => {
          let def = ddl
          // FK para tabela que ainda não existe quebraria todo INSERT.
          const ref = def.match(/\bREFERENCES (\w+)\(/)?.[1]
          if (ref && !tableExists(ref)) def = def.replace(/\s+REFERENCES \w+\([^)]*\)(\s+ON DELETE \w+( \w+)?)?/, '')
          // Linha antiga não pode ser perdida: coluna que faltava ou
          // aceitava NULL continua aceitando NULL na reconstruída.
          const col = byName.get(name)
          // Coluna de referência também relaxa: referência antiga para
          // linha que não existe mais vira NULL na cópia (abaixo), e a
          // linha antiga não pode ser perdida por isso.
          if ((!col || col.notnull === 0 || /\bREFERENCES\b/.test(def)) && !/\bPRIMARY KEY\b/.test(def)) {
            def = def.replace(/\s+NOT NULL\b/, '')
          }
          return `${name} ${def}`
        })
        const tmp = `${table}__atlas_new`
        db.exec(`DROP TABLE IF EXISTS ${tmp}`)
        db.exec(`CREATE TABLE ${tmp} (${[...defs, ...(spec.constraints ?? [])].join(',\n')})`)
        const targetCols = Object.keys(spec.columns)
        const sourceExprs = targetCols.map((name) => {
          if (!byName.has(name)) return 'NULL'
          const ref = spec.columns[name].match(/\bREFERENCES (\w+)\((\w+)\)/)
          if (ref && tableExists(ref[1])) {
            // Referência para linha que não existe mais vira NULL —
            // a linha antiga fica, sem quebrar a cópia.
            return `CASE WHEN ${name} IN (SELECT ${ref[2]} FROM ${ref[1]}) THEN ${name} ELSE NULL END`
          }
          return name
        })
        db.exec(
          `INSERT OR IGNORE INTO ${tmp} (${targetCols.join(', ')})
           SELECT ${sourceExprs.join(', ')} FROM ${table}`,
        )
        db.exec(`DROP TABLE ${table}`)
        db.exec(`ALTER TABLE ${tmp} RENAME TO ${table}`)
        for (const index of spec.indexes ?? []) db.exec(index)
      }
    })()
  } finally {
    if (fkWasOn) db.pragma('foreign_keys = ON')
  }
}

/**
 * Garante a 0.6.46 (migração v28) em qualquer banco: as tabelas da Mesa
 * de RPG — `combatants` + `combat_state` (iniciativa, rodada e vez),
 * `gm_notes` (notas rápidas da sessão) e `quick_monsters` (fichas
 * rápidas de monstro/NPC), tudo por mundo. Idempotente: roda em toda
 * abertura, no restore de backup e na importação de mundo.
 *
 * Banco antigo pode JÁ TER tabela com um desses nomes em outro formato
 * (sem coluna, ou com coluna extra NOT NULL sem padrão — lições da
 * 0.6.40 e da 0.6.43): cria o que falta, completa as colunas que
 * faltam sem apagar dado e, no fim, o `ensure0643` reconstrói no
 * formato novo qualquer tabela que ainda bloqueie o INSERT novo
 * (as specs da Mesa entraram no mecanismo de reconstrução).
 */
export function ensure0646(db: SqliteDatabase): void {
  const tableExists = (name: string) =>
    (db.prepare(`SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = ?`).get(name) as { n: number }).n > 0
  const columnsOf = (name: string) =>
    (db.pragma(`table_info(${name})`) as { name: string }[]).map((c) => c.name)
  const ensureColumns = (table: string, columns: Record<string, string>) => {
    if (!tableExists(table)) return
    const cols = columnsOf(table)
    for (const [name, ddl] of Object.entries(columns)) {
      if (!cols.includes(name)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${ddl}`)
    }
  }

  db.exec(`CREATE TABLE IF NOT EXISTS combatants (
  id TEXT PRIMARY KEY,
  world_id TEXT NOT NULL REFERENCES worlds(id) ON DELETE CASCADE,
  card_id TEXT REFERENCES cards(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  initiative INTEGER,
  initiative_bonus INTEGER NOT NULL DEFAULT 0,
  hp_current INTEGER NOT NULL DEFAULT 10,
  hp_max INTEGER NOT NULL DEFAULT 10,
  condition TEXT NOT NULL DEFAULT '',
  seq INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
)`)
  ensureColumns('combatants', {
    world_id: `TEXT REFERENCES worlds(id) ON DELETE CASCADE`,
    card_id: `TEXT REFERENCES cards(id) ON DELETE SET NULL`,
    name: `TEXT NOT NULL DEFAULT ''`,
    initiative: `INTEGER`,
    initiative_bonus: `INTEGER NOT NULL DEFAULT 0`,
    hp_current: `INTEGER NOT NULL DEFAULT 10`,
    hp_max: `INTEGER NOT NULL DEFAULT 10`,
    condition: `TEXT NOT NULL DEFAULT ''`,
    seq: `INTEGER NOT NULL DEFAULT 0`,
    created_at: `INTEGER NOT NULL DEFAULT 0`,
    updated_at: `INTEGER NOT NULL DEFAULT 0`,
  })

  db.exec(`CREATE TABLE IF NOT EXISTS combat_state (
  world_id TEXT PRIMARY KEY REFERENCES worlds(id) ON DELETE CASCADE,
  round INTEGER NOT NULL DEFAULT 1,
  current_combatant_id TEXT REFERENCES combatants(id) ON DELETE SET NULL,
  updated_at INTEGER NOT NULL
)`)
  ensureColumns('combat_state', {
    round: `INTEGER NOT NULL DEFAULT 1`,
    current_combatant_id: `TEXT REFERENCES combatants(id) ON DELETE SET NULL`,
    updated_at: `INTEGER NOT NULL DEFAULT 0`,
  })

  db.exec(`CREATE TABLE IF NOT EXISTS gm_notes (
  world_id TEXT PRIMARY KEY REFERENCES worlds(id) ON DELETE CASCADE,
  text TEXT NOT NULL DEFAULT '',
  updated_at INTEGER NOT NULL
)`)
  ensureColumns('gm_notes', {
    text: `TEXT NOT NULL DEFAULT ''`,
    updated_at: `INTEGER NOT NULL DEFAULT 0`,
  })

  db.exec(`CREATE TABLE IF NOT EXISTS quick_monsters (
  id TEXT PRIMARY KEY,
  world_id TEXT NOT NULL REFERENCES worlds(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  hp INTEGER NOT NULL DEFAULT 10,
  defense TEXT NOT NULL DEFAULT '',
  attack TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
)`)
  ensureColumns('quick_monsters', {
    world_id: `TEXT REFERENCES worlds(id) ON DELETE CASCADE`,
    name: `TEXT NOT NULL DEFAULT ''`,
    hp: `INTEGER NOT NULL DEFAULT 10`,
    defense: `TEXT NOT NULL DEFAULT ''`,
    attack: `TEXT NOT NULL DEFAULT ''`,
    notes: `TEXT NOT NULL DEFAULT ''`,
    created_at: `INTEGER NOT NULL DEFAULT 0`,
    updated_at: `INTEGER NOT NULL DEFAULT 0`,
  })

  // Tabela antiga com coluna extra NOT NULL sem padrão (ou chave
  // diferente) bloqueando o INSERT novo: reconstrói preservando linhas.
  ensure0643(db)
  db.exec(`CREATE INDEX IF NOT EXISTS idx_combatants_world ON combatants (world_id, seq)`)
}

/**
 * Garante a 0.6.47 (migração v29) em qualquer banco: a tabela
 * `map_scales` — tamanho customizável do mapa (quanto a largura
 * inteira mede), unidade (km/léguas/milhas/própria) e velocidades de
 * viagem por dia, uma linha por mapa. Idempotente: roda em toda
 * abertura, no restore de backup e na importação de mundo.
 *
 * Banco antigo sem a tabela: mapa sem linha usa o padrão na leitura,
 * nada quebra. Tabela antiga de mesmo nome em outro formato (sem
 * coluna, ou com coluna extra NOT NULL sem padrão — lições da 0.6.40
 * e da 0.6.43): completa as colunas que faltam sem apagar dado e, no
 * fim, o `ensure0643` reconstrói no formato novo se ainda bloquear o
 * INSERT novo (a spec entrou no mecanismo de reconstrução).
 */
export function ensure0647(db: SqliteDatabase): void {
  const tableExists = (name: string) =>
    (db.prepare(`SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = ?`).get(name) as { n: number }).n > 0
  const columnsOf = (name: string) =>
    (db.pragma(`table_info(${name})`) as { name: string }[]).map((c) => c.name)

  db.exec(`CREATE TABLE IF NOT EXISTS map_scales (
  map_id TEXT PRIMARY KEY REFERENCES maps(id) ON DELETE CASCADE,
  width_value REAL NOT NULL DEFAULT 1000,
  unit TEXT NOT NULL DEFAULT 'km',
  unit_name TEXT NOT NULL DEFAULT '',
  walk_per_day REAL NOT NULL DEFAULT 30,
  horse_per_day REAL NOT NULL DEFAULT 60,
  boat_cart_per_day REAL NOT NULL DEFAULT 40,
  updated_at INTEGER NOT NULL
)`)
  if (tableExists('map_scales')) {
    const cols = columnsOf('map_scales')
    const missing: Record<string, string> = {
      width_value: `REAL NOT NULL DEFAULT 1000`,
      unit: `TEXT NOT NULL DEFAULT 'km'`,
      unit_name: `TEXT NOT NULL DEFAULT ''`,
      walk_per_day: `REAL NOT NULL DEFAULT 30`,
      horse_per_day: `REAL NOT NULL DEFAULT 60`,
      boat_cart_per_day: `REAL NOT NULL DEFAULT 40`,
      updated_at: `INTEGER NOT NULL DEFAULT 0`,
    }
    for (const [name, ddl] of Object.entries(missing)) {
      if (!cols.includes(name)) db.exec(`ALTER TABLE map_scales ADD COLUMN ${name} ${ddl}`)
    }
  }

  // Tabela antiga com coluna extra NOT NULL sem padrão (ou chave
  // diferente) bloqueando o INSERT novo: reconstrói preservando linhas.
  ensure0643(db)
}

/**
 * Garante a 0.6.48 (migração v30) em qualquer banco: a coluna
 * `cards.aliases` (apelidos do card, lista em JSON). Idempotente:
 * roda em toda abertura, no restore de backup e na importação de
 * mundo. Card antigo nasce sem apelido (`'[]'`); banco sem a tabela
 * `cards` ainda (estilo v1) não quebra — a coluna entra quando a
 * tabela existir, na próxima abertura.
 */
export function ensure0648(db: SqliteDatabase): void {
  const tableExists =
    (db.prepare(`SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'cards'`).get() as { n: number }).n > 0
  if (!tableExists) return
  const cols = db.pragma('table_info(cards)') as { name: string }[]
  if (!cols.some((c) => c.name === 'aliases')) {
    db.exec(`ALTER TABLE cards ADD COLUMN aliases TEXT NOT NULL DEFAULT '[]'`)
  }
}

/**
 * Garante a 0.6.50 (migração v31) em qualquer banco: as colunas
 * `books.isbn` (ISBN-13 só com dígitos, '' = sem ISBN) e
 * `books.catalog` (ficha catalográfica em JSON). Idempotente: roda em
 * toda abertura, no restore de backup e na importação de mundo, depois
 * do `ensurePhase3Tables`/`ensure0617`. Livro antigo nasce sem ISBN e
 * sem ficha; banco sem a tabela `books` ainda não quebra.
 */
export function ensure0650(db: SqliteDatabase): void {
  const tableExists =
    (db.prepare(`SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'books'`).get() as { n: number }).n > 0
  if (!tableExists) return
  const cols = db.pragma('table_info(books)') as { name: string }[]
  const has = (name: string) => cols.some((c) => c.name === name)
  if (!has('isbn')) db.exec(`ALTER TABLE books ADD COLUMN isbn TEXT NOT NULL DEFAULT ''`)
  if (!has('catalog')) db.exec(`ALTER TABLE books ADD COLUMN catalog TEXT`)
}

/**
 * Garante a 0.6.52 (migração v32) em qualquer banco: as tabelas dos
 * quadros livres dos cards — `card_boards` (o quadro, por mundo),
 * `card_board_columns` (as colunas que a pessoa cria) e
 * `card_board_cards` (em qual coluna de cada quadro cada card está).
 * Idempotente: roda em toda abertura, no restore de backup e na
 * importação de mundo.
 *
 * Banco antigo pode JÁ TER tabela com um desses nomes em outro
 * formato (sem coluna, ou com coluna extra NOT NULL sem padrão —
 * lições da 0.6.40 e da 0.6.43): cria o que falta, completa as
 * colunas que faltam sem apagar dado e, no fim, o `ensure0643`
 * reconstrói no formato novo qualquer tabela que ainda bloqueie o
 * INSERT novo (as specs entraram no mecanismo de reconstrução).
 * Apagar quadro/coluna apaga só as posições (FK em cascata) — card
 * nenhum é apagado junto.
 */
export function ensure0652(db: SqliteDatabase): void {
  const tableExists = (name: string) =>
    (db.prepare(`SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = ?`).get(name) as { n: number }).n > 0
  const columnsOf = (name: string) =>
    (db.pragma(`table_info(${name})`) as { name: string }[]).map((c) => c.name)
  const ensureColumns = (table: string, columns: Record<string, string>) => {
    if (!tableExists(table)) return
    const cols = columnsOf(table)
    for (const [name, ddl] of Object.entries(columns)) {
      if (!cols.includes(name)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${ddl}`)
    }
  }

  db.exec(`CREATE TABLE IF NOT EXISTS card_boards (
  id TEXT PRIMARY KEY,
  world_id TEXT NOT NULL REFERENCES worlds(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  seq INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
)`)
  ensureColumns('card_boards', {
    world_id: `TEXT REFERENCES worlds(id) ON DELETE CASCADE`,
    name: `TEXT NOT NULL DEFAULT ''`,
    seq: `INTEGER NOT NULL DEFAULT 0`,
    created_at: `INTEGER NOT NULL DEFAULT 0`,
    updated_at: `INTEGER NOT NULL DEFAULT 0`,
  })

  db.exec(`CREATE TABLE IF NOT EXISTS card_board_columns (
  id TEXT PRIMARY KEY,
  board_id TEXT NOT NULL REFERENCES card_boards(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  seq INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
)`)
  ensureColumns('card_board_columns', {
    board_id: `TEXT REFERENCES card_boards(id) ON DELETE CASCADE`,
    name: `TEXT NOT NULL DEFAULT ''`,
    seq: `INTEGER NOT NULL DEFAULT 0`,
    created_at: `INTEGER NOT NULL DEFAULT 0`,
    updated_at: `INTEGER NOT NULL DEFAULT 0`,
  })

  db.exec(`CREATE TABLE IF NOT EXISTS card_board_cards (
  board_id TEXT NOT NULL REFERENCES card_boards(id) ON DELETE CASCADE,
  card_id TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  column_id TEXT NOT NULL REFERENCES card_board_columns(id) ON DELETE CASCADE,
  seq INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (board_id, card_id)
)`)
  ensureColumns('card_board_cards', {
    seq: `INTEGER NOT NULL DEFAULT 0`,
    updated_at: `INTEGER NOT NULL DEFAULT 0`,
  })

  // Tabela antiga com coluna extra NOT NULL sem padrão (ou chave
  // diferente) bloqueando o INSERT novo: reconstrói preservando linhas.
  ensure0643(db)
  db.exec(`CREATE INDEX IF NOT EXISTS idx_card_boards_world ON card_boards (world_id, seq)`)
  db.exec(`CREATE INDEX IF NOT EXISTS idx_card_board_columns_board ON card_board_columns (board_id, seq)`)
  db.exec(`CREATE INDEX IF NOT EXISTS idx_card_board_cards_board ON card_board_cards (board_id, column_id, seq)`)
}

/**
 * Índices de leitura (0.6.64, item 16 da análise): listar pins,
 * carimbos, nós do quadro, eventos, documentos etc. varria a tabela
 * inteira, e apagar mundo/mapa/quadro também (FK sem índice = busca
 * linha a linha). Aqui entram os índices das buscas de sempre —
 * por mundo, por mapa, por quadro, por card.
 *
 * Seguro em banco antigo hostil: só cria quando a tabela e todas as
 * colunas existem; `IF NOT EXISTS` torna idempotente (roda em toda
 * abertura, inclusive depois de restaurar backup/importar mundo,
 * porque índice não viaja no save).
 */
export const ATLAS_INDEXES: { name: string; table: string; columns: string[] }[] = [
  { name: 'idx_cards_world_updated', table: 'cards', columns: ['world_id', 'updated_at'] },
  { name: 'idx_cards_type', table: 'cards', columns: ['type_id'] },
  { name: 'idx_cards_folder', table: 'cards', columns: ['folder_id'] },
  { name: 'idx_cards_cover', table: 'cards', columns: ['cover_media_id'] },
  { name: 'idx_card_types_world', table: 'card_types', columns: ['world_id'] },
  { name: 'idx_folders_world', table: 'folders', columns: ['world_id', 'scope', 'position'] },
  { name: 'idx_media_world', table: 'media', columns: ['world_id'] },
  { name: 'idx_card_links_source', table: 'card_links', columns: ['source_card_id', 'relation'] },
  { name: 'idx_card_links_target', table: 'card_links', columns: ['target_card_id', 'relation'] },
  { name: 'idx_maps_world', table: 'maps', columns: ['world_id'] },
  { name: 'idx_map_pins_map', table: 'map_pins', columns: ['map_id'] },
  { name: 'idx_map_pins_card', table: 'map_pins', columns: ['card_id'] },
  { name: 'idx_map_stamps_map', table: 'map_stamps', columns: ['map_id'] },
  { name: 'idx_map_regions_map', table: 'map_regions', columns: ['map_id'] },
  { name: 'idx_map_paths_map', table: 'map_paths', columns: ['map_id'] },
  { name: 'idx_boards_world', table: 'boards', columns: ['world_id'] },
  { name: 'idx_board_nodes_board', table: 'board_nodes', columns: ['board_id'] },
  { name: 'idx_board_nodes_card', table: 'board_nodes', columns: ['card_id'] },
  { name: 'idx_board_edges_board', table: 'board_edges', columns: ['board_id'] },
  { name: 'idx_board_node_edges_board', table: 'board_node_edges', columns: ['board_id'] },
  { name: 'idx_books_world', table: 'books', columns: ['world_id'] },
  { name: 'idx_chapters_book', table: 'chapters', columns: ['book_id', 'position'] },
  { name: 'idx_chapter_revisions_chapter', table: 'chapter_revisions', columns: ['chapter_id'] },
  { name: 'idx_chapter_images_chapter', table: 'chapter_images', columns: ['chapter_id'] },
  { name: 'idx_timeline_events_world', table: 'timeline_events', columns: ['world_id'] },
  { name: 'idx_timeline_events_card', table: 'timeline_events', columns: ['card_id'] },
  { name: 'idx_quests_world', table: 'quests', columns: ['world_id'] },
  { name: 'idx_quest_cards_card', table: 'quest_cards', columns: ['card_id'] },
  { name: 'idx_sessions_world', table: 'sessions', columns: ['world_id'] },
  { name: 'idx_documents_world', table: 'documents', columns: ['world_id'] },
  { name: 'idx_character_sheets_world', table: 'character_sheets', columns: ['world_id'] },
  { name: 'idx_language_words_world', table: 'language_words', columns: ['world_id'] },
  { name: 'idx_language_letters_world', table: 'language_letters', columns: ['world_id'] },
  { name: 'idx_wiki_blocks_card', table: 'wiki_blocks', columns: ['card_id', 'position'] },
  { name: 'idx_roll_tables_world', table: 'roll_tables', columns: ['world_id'] },
  { name: 'idx_dice_rolls_world', table: 'dice_rolls', columns: ['world_id', 'created_at'] },
  { name: 'idx_contradiction_dismissals_world', table: 'contradiction_dismissals', columns: ['world_id'] },
  { name: 'idx_card_board_cards_card', table: 'card_board_cards', columns: ['card_id'] },
]

export function ensure0664(db: SqliteDatabase): void {
  const tables = new Set(
    (db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table'`).all() as { name: string }[]).map((r) => r.name),
  )
  for (const index of ATLAS_INDEXES) {
    if (!tables.has(index.table)) continue
    const cols = new Set((db.pragma(`table_info(${index.table})`) as { name: string }[]).map((c) => c.name))
    if (!index.columns.every((c) => cols.has(c))) continue
    db.exec(
      `CREATE INDEX IF NOT EXISTS ${index.name} ON ${index.table} (${index.columns.join(', ')})`,
    )
  }
}

/**
 * Lixeira do mundo (1.0.25): `trash_items` guarda o retrato JSON do
 * card/pasta/mapa apagado. Ensure no padrão da casa: cria se falta,
 * completa colunas se a tabela antiga (de mesmo nome) veio sem elas,
 * e o `ensure0643` reconstrói se algo bloquear o INSERT — sem apagar
 * dado. Idempotente: roda em toda abertura, restore e importação.
 */
export function ensure1025(db: SqliteDatabase): void {
  db.exec(`CREATE TABLE IF NOT EXISTS trash_items (
  id TEXT PRIMARY KEY,
  world_id TEXT NOT NULL REFERENCES worlds(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  ref_id TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  payload TEXT NOT NULL DEFAULT '{}',
  deleted_at INTEGER NOT NULL DEFAULT 0
)`)
  const cols = (db.pragma(`table_info(trash_items)`) as { name: string }[]).map((c) => c.name)
  const wanted: Record<string, string> = {
    world_id: `TEXT REFERENCES worlds(id) ON DELETE CASCADE`,
    kind: `TEXT NOT NULL DEFAULT 'card'`,
    ref_id: `TEXT NOT NULL DEFAULT ''`,
    name: `TEXT NOT NULL DEFAULT ''`,
    payload: `TEXT NOT NULL DEFAULT '{}'`,
    deleted_at: `INTEGER NOT NULL DEFAULT 0`,
  }
  for (const [name, ddl] of Object.entries(wanted)) {
    if (!cols.includes(name)) db.exec(`ALTER TABLE trash_items ADD COLUMN ${name} ${ddl}`)
  }
  ensure0643(db)
  db.exec(`CREATE INDEX IF NOT EXISTS idx_trash_items_world ON trash_items (world_id, deleted_at DESC)`)
}
