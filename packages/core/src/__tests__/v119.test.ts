import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { initializeDatabase } from '../db/initialize'
import {
  BACKUP_TABLES,
  OPTIONAL_MANIFEST_TABLES,
  PLAYER_MASTER_ONLY_TABLES,
  TABLE_REGISTRY,
  WORLD_IMPORT_TABLES,
} from '../db/tableRegistry'
import { createCard, createWorld, updateCard } from '../services/store'
import { addMention, setBodyText, setTags } from '../services/content'
import {
  buildPlayerWorldManifest,
  buildWorldManifest,
  importWorldManifest,
  readTables,
  readWorldTables,
  verifyManifest,
} from '../services/worldTransfer'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const read = (rel: string) => readFileSync(join(root, rel), 'utf8').replace(/\r\n/g, '\n')

function openDb() {
  const db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  initializeDatabase(db)
  return db
}

function seed() {
  const db = openDb()
  const world = createWorld(db, { name: 'Mundo' })
  const ferreiro = createCard(db, { worldId: world.id, title: 'Ferreiro' })
  updateCard(db, ferreiro.id, {
    content: setTags(setBodyText(ferreiro.content, 'Gentil. ||Vilão.||'), ['vila']),
  })
  const vila = createCard(db, { worldId: world.id, title: 'Vila' })
  updateCard(db, vila.id, { content: addMention(setBodyText(vila.content, 'Tem ferreiro.'), ferreiro.id, 'Ferreiro') })
  const segredo = createCard(db, { worldId: world.id, title: 'Plano' })
  updateCard(db, segredo.id, { secret: true, content: setBodyText(segredo.content, 'Fugir.') })
  // Linhas diretas nas tabelas da Mesa/língua (só do mestre / filtradas).
  const now = Date.now()
  db.prepare(`INSERT INTO gm_notes (world_id, text, updated_at) VALUES (?, 'nota do mestre', ?)`).run(world.id, now)
  db.prepare(`INSERT INTO combatants (id, world_id, name, created_at, updated_at) VALUES ('c1', ?, 'Goblin', ?, ?)`).run(world.id, now, now)
  return { db, world, ferreiro, vila, segredo }
}

describe('1.0.19 — Fase 4 item 22: registro único das tabelas', () => {
  it('as listas geradas são exatamente as de antes, na mesma ordem', () => {
    expect([...BACKUP_TABLES]).toEqual(['meta', 'worlds', 'media', 'folders', 'card_types', 'cards', 'card_links', 'tags', 'maps', 'map_pins', 'map_stamps', 'map_terrain', 'map_terrain_grid', 'map_paths', 'boards', 'board_nodes', 'board_edges', 'board_node_edges', 'world_calendars', 'timeline_events', 'timeline_events_v1', 'quests', 'quest_cards', 'sessions', 'books', 'chapters', 'chapter_revisions', 'chapter_images', 'card_versions', 'card_sheets', 'character_sheets', 'documents', 'dice_rolls', 'roll_tables', 'wiki_blocks', 'daily_goals', 'radio_tracks', 'contradiction_dismissals', 'map_regions', 'map_fog', 'language_words', 'language_letters', 'combatants', 'combat_state', 'gm_notes', 'quick_monsters', 'map_scales', 'card_boards', 'card_board_columns', 'card_board_cards', 'trash_items'])
    expect([...OPTIONAL_MANIFEST_TABLES].sort()).toEqual(['board_edges', 'board_node_edges', 'board_nodes', 'boards', 'books', 'card_board_cards', 'card_board_columns', 'card_boards', 'card_sheets', 'card_versions', 'chapter_images', 'chapter_revisions', 'chapters', 'character_sheets', 'combat_state', 'combatants', 'contradiction_dismissals', 'daily_goals', 'dice_rolls', 'documents', 'gm_notes', 'language_letters', 'language_words', 'map_fog', 'map_paths', 'map_pins', 'map_regions', 'map_scales', 'map_stamps', 'map_terrain', 'map_terrain_grid', 'maps', 'quest_cards', 'quests', 'quick_monsters', 'radio_tracks', 'roll_tables', 'sessions', 'tags', 'timeline_events', 'timeline_events_v1', 'trash_items', 'wiki_blocks', 'world_calendars'].sort())
    expect([...PLAYER_MASTER_ONLY_TABLES].sort()).toEqual(
      ['combat_state', 'combatants', 'contradiction_dismissals', 'gm_notes', 'quick_monsters', 'trash_items'].sort(),
    )
    expect(WORLD_IMPORT_TABLES.slice(0, 6)).toEqual(['worlds', 'card_types', 'folders', 'media', 'tags', 'cards'])
    expect(WORLD_IMPORT_TABLES[WORLD_IMPORT_TABLES.length - 1]).toBe('card_links')
    // Toda tabela do backup está classificada uma vez só.
    expect(new Set(TABLE_REGISTRY.map((t) => t.name)).size).toBe(TABLE_REGISTRY.length)
    expect(TABLE_REGISTRY.every((t) => t.player && t.world)).toBe(true)
  })

  it('save do mundo: mesmas tabelas e linhas; importar de volta reproduz o mundo', () => {
    const { db, world } = seed()
    const tables = readWorldTables(db, world.id)
    // Tabelas do app inteiro não entram no save de um mundo.
    expect('daily_goals' in tables).toBe(false)
    expect('radio_tracks' in tables).toBe(false)
    expect('timeline_events_v1' in tables).toBe(false)
    expect(tables.meta).toEqual([])
    expect(tables.cards).toHaveLength(3)
    expect(tables.card_links).toHaveLength(1)
    expect(tables.gm_notes).toHaveLength(1)

    const { manifest } = buildWorldManifest(db, world.id)
    expect(verifyManifest(manifest)).toEqual([])
    const db2 = openDb()
    const summary = importWorldManifest(db2, manifest)
    expect(summary.worldsImported).toBe(1)
    expect(summary.cardsImported).toBe(3)
    const tables2 = readWorldTables(db2, world.id)
    for (const name of Object.keys(tables)) {
      expect(tables2[name], name).toEqual(tables[name])
    }
    // Reimportar o mesmo mundo pula, sem duplicar.
    expect(importWorldManifest(db2, manifest).worldsSkipped).toBe(1)
  })

  it('cópia do jogador igual: segredo, Mesa e histórico fora', () => {
    const { db, world } = seed()
    const { manifest } = buildPlayerWorldManifest(db, world.id)
    const json = JSON.stringify(manifest.tables)
    expect(json).not.toContain('Vilão')
    expect(json).not.toContain('Plano')
    expect(json).not.toContain('nota do mestre')
    expect(json).not.toContain('Goblin')
    expect(manifest.tables.cards).toHaveLength(2)
    expect(manifest.tables.gm_notes).toEqual([])
    expect(manifest.tables.combatants).toEqual([])
    expect(verifyManifest(manifest)).toEqual([])
    // E importa limpa em outro banco.
    const db2 = openDb()
    expect(importWorldManifest(db2, manifest).cardsImported).toBe(2)
  })

  it('backup completo lê todas as tabelas do registro', () => {
    const { db } = seed()
    const tables = readTables(db)
    expect(Object.keys(tables).sort()).toEqual([...BACKUP_TABLES].sort())
    expect(tables.cards).toHaveLength(3)
  })

  it('banco antigo sem tabelas opcionais: save lê vazio e importação recria', () => {
    const { db, world } = seed()
    const { manifest } = buildWorldManifest(db, world.id)
    // Banco "antigo": sem as tabelas novas.
    const old = openDb()
    old.pragma('foreign_keys = OFF')
    for (const t of ['wiki_blocks', 'gm_notes', 'combatants', 'combat_state', 'quick_monsters', 'card_board_cards', 'card_board_columns', 'card_boards', 'map_regions', 'map_fog', 'map_scales', 'language_words', 'language_letters', 'documents', 'dice_rolls', 'roll_tables', 'contradiction_dismissals']) {
      old.prepare(`DROP TABLE IF EXISTS ${t}`).run()
    }
    old.pragma('foreign_keys = ON')
    const tables = readWorldTables(old, world.id)
    expect(tables.wiki_blocks).toEqual([])
    expect(tables.gm_notes).toEqual([])
    // Importar garante as tabelas (ensures) e entra tudo.
    const summary = importWorldManifest(old, manifest)
    expect(summary.cardsImported).toBe(3)
    expect(readWorldTables(old, world.id).gm_notes).toHaveLength(1)
  })

  it('manifesto antigo sem tabela opcional continua válido; sem obrigatória, não', () => {
    const { db, world } = seed()
    const { manifest } = buildWorldManifest(db, world.id)
    const semOpcional = { ...manifest, tables: { ...manifest.tables } }
    delete semOpcional.tables.wiki_blocks
    delete semOpcional.tables.tags
    expect(verifyManifest(semOpcional)).toEqual([])
    const semObrigatoria = { ...manifest, tables: { ...manifest.tables } }
    delete semObrigatoria.tables.cards
    expect(verifyManifest(semObrigatoria)).toContain('backup-tabela-ausente')
  })

  it('versão 1.0.19 nos campos do app', () => {
    expect(JSON.parse(read('package.json')).version).toBe('1.0.36')
    const lock = JSON.parse(read('package-lock.json'))
    expect(lock.version).toBe('1.0.36')
    expect(lock.packages[''].version).toBe('1.0.36')
  })
})
