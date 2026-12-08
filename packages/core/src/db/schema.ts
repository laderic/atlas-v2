/**
 * Migração v1 — schema mínimo da fundação: meta, mundos, mídia, pastas,
 * tipos de card, cards, links entre cards e índice de busca (FTS5).
 *
 * Regra de ouro (herdada do antigo, que era disciplinado aqui): para evoluir
 * o schema, adicione uma nova migração — nunca edite as antigas.
 * Tabelas futuras (mapas, linhas do tempo, quadros, escrita, wiki) entram
 * nas suas próprias migrações, nas Fases 1 a 4.
 */
export const SCHEMA_V1 = `
CREATE TABLE meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE worlds (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  cover_media_id TEXT REFERENCES media(id) ON DELETE SET NULL,
  theme TEXT NOT NULL DEFAULT 'dark',
  settings TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE media (
  id TEXT PRIMARY KEY,
  world_id TEXT REFERENCES worlds(id) ON DELETE CASCADE,
  file_path TEXT NOT NULL,
  type TEXT NOT NULL,
  name TEXT NOT NULL,
  hash TEXT,
  size INTEGER,
  folder_id TEXT
);
CREATE INDEX idx_media_hash ON media(hash);

CREATE TABLE folders (
  id TEXT PRIMARY KEY,
  world_id TEXT NOT NULL REFERENCES worlds(id) ON DELETE CASCADE,
  parent_id TEXT REFERENCES folders(id) ON DELETE CASCADE,
  scope TEXT NOT NULL,
  name TEXT NOT NULL,
  color TEXT,
  position INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE card_types (
  id TEXT PRIMARY KEY,
  world_id TEXT NOT NULL REFERENCES worlds(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  icon TEXT,
  color TEXT,
  schema TEXT NOT NULL DEFAULT '[]'
);

CREATE TABLE cards (
  id TEXT PRIMARY KEY,
  world_id TEXT NOT NULL REFERENCES worlds(id) ON DELETE CASCADE,
  type_id TEXT REFERENCES card_types(id) ON DELETE SET NULL,
  folder_id TEXT REFERENCES folders(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  content TEXT NOT NULL DEFAULT '{}',
  properties TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_cards_world ON cards(world_id);

CREATE TABLE card_links (
  source_card_id TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  target_card_id TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  relation TEXT NOT NULL DEFAULT 'mention',
  PRIMARY KEY (source_card_id, target_card_id, relation)
);

CREATE VIRTUAL TABLE search_index USING fts5(
  entity_type, entity_id UNINDEXED, world_id UNINDEXED, title, body,
  tokenize = 'unicode61 remove_diacritics 2'
);
`
