import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { initializeDatabase } from '@atlas/core/db/initialize'
import { createLanguageWord, listLanguageLetters, listLanguageWords, setLanguageLetter } from '@atlas/core/services/language'
import { createMap, createMapRegion, getMapFog, listMapRegions, saveMapFog } from '@atlas/core/services/maps'
import { dismissContradiction, dismissedContradictionKeys } from '@atlas/core/services/review'
import { createCard, createWorld, listCardTypes } from '@atlas/core/services/store'

/**
 * 0.6.43 — mesma família da 0.6.40: a língua abria, mas adicionar
 * palavra quebrava com "NOT NULL constraint failed:
 * language_words.language_id". A tabela antiga no banco do laderic tem
 * uma coluna `language_id` NOT NULL sem padrão (formato de outra época)
 * que o código novo não preenche. Completar as colunas que faltam não
 * basta: coluna extra obrigatória continua bloqueando todo INSERT novo.
 * A garantia tem que reconstruir a tabela no formato novo preservando
 * as linhas — e valer para TODAS as tabelas criadas pelos ensures, não
 * só as da v25.
 */

// Tabelas dos ensures em formato antigo: colunas do formato novo que
// importam + uma coluna extra NOT NULL sem padrão que o código novo
// não conhece nem preenche.
const LEGACY_TABLES = `
  DROP TABLE language_words;
  CREATE TABLE language_words (
    id TEXT PRIMARY KEY, language_id TEXT NOT NULL, card_id TEXT,
    word TEXT NOT NULL, meaning TEXT NOT NULL DEFAULT ''
  );
  DROP TABLE language_letters;
  CREATE TABLE language_letters (
    id TEXT PRIMARY KEY, language_id TEXT NOT NULL, card_id TEXT,
    letter TEXT NOT NULL, symbol TEXT NOT NULL DEFAULT ''
  );
  DROP TABLE map_regions;
  CREATE TABLE map_regions (
    id TEXT PRIMARY KEY, region_group_id TEXT NOT NULL, map_id TEXT NOT NULL,
    name TEXT NOT NULL, points TEXT NOT NULL DEFAULT '[]'
  );
  DROP TABLE map_fog;
  CREATE TABLE map_fog (
    map_id TEXT PRIMARY KEY, layer_id TEXT NOT NULL, data TEXT NOT NULL
  );
  DROP TABLE contradiction_dismissals;
  CREATE TABLE contradiction_dismissals (
    world_id TEXT NOT NULL, scope_id TEXT NOT NULL, key TEXT NOT NULL,
    created_at INTEGER NOT NULL, PRIMARY KEY (world_id, key)
  );
  DROP TABLE wiki_blocks;
  CREATE TABLE wiki_blocks (
    id TEXT PRIMARY KEY, section_id TEXT NOT NULL, card_id TEXT NOT NULL,
    kind TEXT NOT NULL, label TEXT NOT NULL DEFAULT '', text TEXT NOT NULL DEFAULT '',
    position INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
  );
  DROP TABLE documents;
  CREATE TABLE documents (
    id TEXT PRIMARY KEY, folder_id TEXT NOT NULL, world_id TEXT NOT NULL,
    media_id TEXT NOT NULL, name TEXT NOT NULL, kind TEXT NOT NULL,
    ext TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
  );
  DROP TABLE dice_rolls;
  CREATE TABLE dice_rolls (
    id TEXT PRIMARY KEY, session_id TEXT NOT NULL, world_id TEXT NOT NULL,
    items TEXT NOT NULL DEFAULT '[]', created_at INTEGER NOT NULL
  );
  DROP TABLE roll_tables;
  CREATE TABLE roll_tables (
    id TEXT PRIMARY KEY, category_id TEXT NOT NULL, world_id TEXT NOT NULL,
    name TEXT NOT NULL, items TEXT NOT NULL DEFAULT '[]',
    created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
  );
  DROP TABLE chapter_images;
  CREATE TABLE chapter_images (
    id TEXT PRIMARY KEY, book_id TEXT NOT NULL, chapter_id TEXT NOT NULL,
    media_id TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
  );
  DROP TABLE board_node_edges;
  CREATE TABLE board_node_edges (
    id TEXT PRIMARY KEY, kind_id TEXT NOT NULL, board_id TEXT NOT NULL,
    from_node_id TEXT NOT NULL, to_node_id TEXT NOT NULL, label TEXT
  );
  DROP TABLE character_sheets;
  CREATE TABLE character_sheets (
    id TEXT PRIMARY KEY, system_id TEXT NOT NULL, world_id TEXT NOT NULL,
    name TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
  );
  DROP TABLE daily_goals;
  CREATE TABLE daily_goals (
    date TEXT PRIMARY KEY, user_id TEXT NOT NULL, goal_id TEXT NOT NULL,
    baseline TEXT NOT NULL
  );
  DROP TABLE radio_tracks;
  CREATE TABLE radio_tracks (
    id TEXT PRIMARY KEY, playlist_id TEXT NOT NULL, name TEXT NOT NULL,
    path TEXT NOT NULL, added_at INTEGER NOT NULL
  );
  DROP TABLE card_versions;
  CREATE TABLE card_versions (
    id TEXT PRIMARY KEY, editor_id TEXT NOT NULL, card_id TEXT NOT NULL,
    title TEXT NOT NULL, content TEXT NOT NULL, properties TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
`

function openLegacyDb() {
  const db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  initializeDatabase(db)
  const world = createWorld(db, { name: 'Mundo antigo' })
  const tipo = listCardTypes(db, world.id).find((t) => t.icon === 'user')!
  const lingua = createCard(db, { worldId: world.id, title: 'Élfico', typeId: tipo.id })
  const mapa = createMap(db, { worldId: world.id, name: 'Continente', kind: 'drawn' })

  db.pragma('foreign_keys = OFF')
  db.exec(LEGACY_TABLES)
  db.prepare(`INSERT INTO language_words (id, language_id, card_id, word, meaning) VALUES ('w1', 'lingua-velha', ?, 'sila', 'luz')`).run(lingua.id)
  db.prepare(`INSERT INTO language_letters (id, language_id, card_id, letter, symbol) VALUES ('l1', 'lingua-velha', ?, 'a', 'ᚨ')`).run(lingua.id)
  db.prepare(`INSERT INTO map_regions (id, region_group_id, map_id, name, points) VALUES ('r1', 'g1', ?, 'Reino', '[{"x":0.1,"y":0.1},{"x":0.5,"y":0.1},{"x":0.5,"y":0.5}]')`).run(mapa.id)
  db.prepare(`INSERT INTO map_fog (map_id, layer_id, data) VALUES (?, 'camada1', '0101')`).run(mapa.id)
  db.prepare(`INSERT INTO contradiction_dismissals (world_id, scope_id, key, created_at) VALUES (?, 's1', 'aviso-antigo', 1)`).run(world.id)
  db.prepare(`INSERT INTO wiki_blocks (id, section_id, card_id, kind, created_at, updated_at) VALUES ('b1', 'sec1', ?, 'text', 1, 1)`).run(lingua.id)
  db.prepare(`INSERT INTO documents (id, folder_id, world_id, media_id, name, kind, ext, created_at, updated_at) VALUES ('d1', 'pasta1', ?, 'm1', 'doc', 'text', 'txt', 1, 1)`).run(world.id)
  db.prepare(`INSERT INTO dice_rolls (id, session_id, world_id, created_at) VALUES ('dr1', 'sess1', ?, 1)`).run(world.id)
  db.prepare(`INSERT INTO roll_tables (id, category_id, world_id, name, created_at, updated_at) VALUES ('rt1', 'cat1', ?, 'Tabela', 1, 1)`).run(world.id)
  db.prepare(`INSERT INTO chapter_images (id, book_id, chapter_id, media_id, created_at, updated_at) VALUES ('ci1', 'livro1', 'cap1', 'm1', 1, 1)`).run()
  db.prepare(`INSERT INTO board_node_edges (id, kind_id, board_id, from_node_id, to_node_id) VALUES ('e1', 'k1', 'quadro1', 'n1', 'n2')`).run()
  db.prepare(`INSERT INTO character_sheets (id, system_id, world_id, name, created_at, updated_at) VALUES ('cs1', 'sis1', ?, 'Ficha', 1, 1)`).run(world.id)
  db.prepare(`INSERT INTO daily_goals (date, user_id, goal_id, baseline) VALUES ('2026-12-25', 'u1', 'meta1', '{}')`).run()
  db.prepare(`INSERT INTO radio_tracks (id, playlist_id, name, path, added_at) VALUES ('t1', 'pl1', 'Musica', '/tmp/m.mp3', 1)`).run()
  db.prepare(`INSERT INTO card_versions (id, editor_id, card_id, title, content, properties, created_at) VALUES ('cv1', 'ed1', ?, 'T', 'C', '{}', 1)`).run(lingua.id)
  db.pragma('foreign_keys = ON')

  initializeDatabase(db)
  return { db, world, lingua, mapa }
}

describe('0.6.43 — tabela antiga com coluna extra NOT NULL sem padrão', () => {
  it('adicionar palavra "casa" salva e a palavra antiga fica', () => {
    const { db, world, lingua } = openLegacyDb()
    const nova = createLanguageWord(db, { worldId: world.id, cardId: lingua.id, word: 'casa', meaning: 'local para descansar' })
    const words = listLanguageWords(db, world.id, lingua.id)
    expect(words.map((w) => w.word).sort()).toEqual(['casa', 'sila'])
    expect(words.find((w) => w.id === nova.id)?.meaning).toBe('local para descansar')

    setLanguageLetter(db, { worldId: world.id, cardId: lingua.id, letter: 'b', symbol: 'ᛒ' })
    expect(listLanguageLetters(db, world.id, lingua.id)).toHaveLength(2)
  })

  it('região, névoa e dispensa salvam no banco antigo, dado antigo preservado', () => {
    const { db, world, mapa } = openLegacyDb()
    expect(listMapRegions(db, mapa.id).map((r) => r.name)).toEqual(['Reino'])
    createMapRegion(db, {
      mapId: mapa.id,
      name: 'Floresta',
      points: [
        { x: 0.6, y: 0.6 },
        { x: 0.9, y: 0.6 },
        { x: 0.9, y: 0.9 },
      ],
    })
    expect(listMapRegions(db, mapa.id)).toHaveLength(2)

    expect(getMapFog(db, mapa.id).data).toBe('0101')
    saveMapFog(db, { mapId: mapa.id, cols: 2, rows: 2, data: '11\n11' })
    expect(getMapFog(db, mapa.id).data).toBe('11\n11')

    expect(dismissedContradictionKeys(db, world.id).has('aviso-antigo')).toBe(true)
    dismissContradiction(db, world.id, 'aviso-novo')
    expect(dismissedContradictionKeys(db, world.id).has('aviso-novo')).toBe(true)
  })

  it('as demais tabelas dos ensures aceitam INSERT novo e mantêm a linha antiga', () => {
    const { db, world, lingua } = openLegacyDb()
    const count = (table: string) =>
      (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n
    // INSERT no formato novo (sem a coluna antiga) em cada tabela auditada.
    // FK desligada: as linhas de referência são inventadas; o que está
    // em teste é a coluna antiga não bloquear mais o INSERT.
    db.pragma('foreign_keys = OFF')
    db.prepare(`INSERT INTO wiki_blocks (id, card_id, kind, created_at, updated_at) VALUES ('b2', ?, 'text', 2, 2)`).run(lingua.id)
    db.prepare(`INSERT INTO documents (id, world_id, media_id, name, kind, ext, created_at, updated_at) VALUES ('d2', ?, 'm2', 'doc2', 'text', 'txt', 2, 2)`).run(world.id)
    db.prepare(`INSERT INTO dice_rolls (id, world_id, created_at) VALUES ('dr2', ?, 2)`).run(world.id)
    db.prepare(`INSERT INTO roll_tables (id, world_id, name, created_at, updated_at) VALUES ('rt2', ?, 'Outra', 2, 2)`).run(world.id)
    db.prepare(`INSERT INTO chapter_images (id, chapter_id, media_id, created_at, updated_at) VALUES ('ci2', 'cap1', 'm2', 2, 2)`).run()
    db.prepare(`INSERT INTO board_node_edges (id, board_id, from_node_id, to_node_id) VALUES ('e2', 'quadro1', 'n3', 'n4')`).run()
    db.prepare(`INSERT INTO character_sheets (id, world_id, name, created_at, updated_at) VALUES ('cs2', ?, 'Ficha 2', 2, 2)`).run(world.id)
    db.prepare(`INSERT INTO daily_goals (date, goal_id, baseline) VALUES ('2026-12-26', 'meta1', '{}')`).run()
    db.prepare(`INSERT INTO radio_tracks (id, name, path, added_at) VALUES ('t2', 'Outra', '/tmp/o.mp3', 2)`).run()
    db.prepare(`INSERT INTO card_versions (id, card_id, title, content, properties, created_at) VALUES ('cv2', ?, 'T2', 'C2', '{}', 2)`).run(lingua.id)
    db.pragma('foreign_keys = ON')
    for (const table of [
      'wiki_blocks', 'documents', 'dice_rolls', 'roll_tables', 'chapter_images',
      'board_node_edges', 'character_sheets', 'daily_goals', 'radio_tracks', 'card_versions',
    ]) {
      expect(count(table), table).toBe(2)
    }
  })

  it('abrir de novo não quebra nem duplica (idempotente)', () => {
    const { db, world, lingua } = openLegacyDb()
    initializeDatabase(db)
    initializeDatabase(db)
    expect(listLanguageWords(db, world.id, lingua.id)).toHaveLength(1)
  })
})
