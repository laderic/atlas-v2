import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { initializeDatabase } from '@atlas/core/db/initialize'
import {
  createLanguageWord,
  listLanguageLetters,
  listLanguageWords,
  setLanguageLetter,
} from '@atlas/core/services/language'
import {
  addMapPin,
  createMap,
  createMapRegion,
  getMapFog,
  listMapPins,
  listMapRegions,
  saveMapFog,
  setMapPinTarget,
} from '@atlas/core/services/maps'
import {
  buildFamilyTree,
  dismissContradiction,
  dismissedContradictionKeys,
  listContradictions,
} from '@atlas/core/services/review'
import { createCard, createWorld, listCardTypes } from '@atlas/core/services/store'

/**
 * 0.6.40 — banco antigo atualizado por cima: o mundo do laderic já
 * existia antes da 0.6.39 e a tela da língua quebrou com
 * "no such column: world_id". O banco dele carrega tabelas de formato
 * antigo com os mesmos nomes das tabelas novas da v25 (como já
 * aconteceu com `maps` e `timeline_events` da v1): o
 * `CREATE TABLE IF NOT EXISTS` não toca nelas e a consulta quebra.
 * A garantia tem que completar as colunas que faltam, sem apagar o
 * que já estava lá — língua, revisão, regiões, névoa e pin aninhado.
 */

function openLegacyDb() {
  const db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  initializeDatabase(db)
  const world = createWorld(db, { name: 'Mundo antigo' })
  const tipo = listCardTypes(db, world.id).find((t) => t.icon === 'user')!
  const lingua = createCard(db, { worldId: world.id, title: 'Élfico', typeId: tipo.id })
  const mapa = createMap(db, { worldId: world.id, name: 'Continente', kind: 'drawn' })
  const cidade = createMap(db, { worldId: world.id, name: 'Cidade', kind: 'drawn' })

  // Volta as tabelas da v25 ao formato antigo (sem world_id e sem as
  // outras colunas novas), com dado dentro — é o banco que já existia.
  db.pragma('foreign_keys = OFF')
  db.exec(`
    DROP TABLE language_words;
    CREATE TABLE language_words (
      id TEXT PRIMARY KEY,
      card_id TEXT,
      word TEXT NOT NULL,
      meaning TEXT NOT NULL DEFAULT ''
    );
    DROP TABLE language_letters;
    CREATE TABLE language_letters (
      id TEXT PRIMARY KEY,
      card_id TEXT,
      letter TEXT NOT NULL,
      symbol TEXT NOT NULL DEFAULT ''
    );
    DROP TABLE contradiction_dismissals;
    CREATE TABLE contradiction_dismissals (
      key TEXT PRIMARY KEY,
      created_at INTEGER NOT NULL
    );
    DROP TABLE map_regions;
    CREATE TABLE map_regions (
      id TEXT PRIMARY KEY,
      map_id TEXT NOT NULL,
      name TEXT NOT NULL,
      points TEXT NOT NULL DEFAULT '[]'
    );
    DROP TABLE map_fog;
    CREATE TABLE map_fog (
      map_id TEXT PRIMARY KEY,
      data TEXT NOT NULL
    );
    ALTER TABLE map_pins DROP COLUMN target_map_id;
  `)
  db.prepare(`INSERT INTO language_words (id, card_id, word, meaning) VALUES ('w1', ?, 'sila', 'luz')`).run(lingua.id)
  db.prepare(`INSERT INTO language_letters (id, card_id, letter, symbol) VALUES ('l1', ?, 'a', 'ᚨ')`).run(lingua.id)
  db.prepare(`INSERT INTO contradiction_dismissals (key, created_at) VALUES ('aviso-antigo', 1)`).run()
  db.prepare(
    `INSERT INTO map_regions (id, map_id, name, points) VALUES ('r1', ?, 'Reino', '[{"x":0.1,"y":0.1},{"x":0.5,"y":0.1},{"x":0.5,"y":0.5}]')`,
  ).run(mapa.id)
  db.prepare(`INSERT INTO map_fog (map_id, data) VALUES (?, '0101')`).run(mapa.id)
  db.pragma('foreign_keys = ON')

  // Atualizar por cima = abrir de novo com a versão nova.
  initializeDatabase(db)
  return { db, world, lingua, mapa, cidade }
}

describe('0.6.40 — banco antigo com tabelas da v25 em formato antigo', () => {
  it('língua abre, mantém a palavra antiga e aceita palavra nova', () => {
    const { db, world, lingua } = openLegacyDb()
    const words = listLanguageWords(db, world.id, lingua.id)
    expect(words.map((w) => w.word)).toEqual(['sila'])
    expect(words[0].meaning).toBe('luz')
    expect(words[0].worldId).toBe(world.id)

    const nova = createLanguageWord(db, { worldId: world.id, cardId: lingua.id, word: 'mor', meaning: 'escuridão' })
    expect(listLanguageWords(db, world.id, lingua.id).map((w) => w.id)).toContain(nova.id)

    const letters = listLanguageLetters(db, world.id, lingua.id)
    expect(letters.map((l) => l.letter)).toEqual(['a'])
    setLanguageLetter(db, { worldId: world.id, cardId: lingua.id, letter: 'b', symbol: 'ᛒ' })
    expect(listLanguageLetters(db, world.id, lingua.id)).toHaveLength(2)
  })

  it('revisão abre e dispensa aviso no banco antigo', () => {
    const { db, world } = openLegacyDb()
    expect(() => listContradictions(db, world.id)).not.toThrow()
    expect(() => buildFamilyTree(db, world.id)).not.toThrow()
    dismissContradiction(db, world.id, 'aviso-novo')
    expect(dismissedContradictionKeys(db, world.id).has('aviso-novo')).toBe(true)
  })

  it('mapa abre região e névoa antigas, aceita novas e pin aninhado', () => {
    const { db, lingua, mapa, cidade } = openLegacyDb()
    const regions = listMapRegions(db, mapa.id)
    expect(regions.map((r) => r.name)).toEqual(['Reino'])
    const nova = createMapRegion(db, {
      mapId: mapa.id,
      name: 'Floresta',
      points: [
        { x: 0.6, y: 0.6 },
        { x: 0.9, y: 0.6 },
        { x: 0.9, y: 0.9 },
      ],
    })
    expect(listMapRegions(db, mapa.id).map((r) => r.id)).toContain(nova.id)

    const fog = getMapFog(db, mapa.id)
    expect(fog.data).toBe('0101')
    saveMapFog(db, { mapId: mapa.id, cols: 2, rows: 2, data: '11\n11' })
    expect(getMapFog(db, mapa.id).data).toBe('11\n11')

    const pin = addMapPin(db, { mapId: mapa.id, cardId: lingua.id, x: 0.5, y: 0.5 })
    setMapPinTarget(db, pin.id, cidade.id)
    expect(listMapPins(db, mapa.id)[0].targetMapId).toBe(cidade.id)
  })

  it('abrir de novo não quebra nem duplica (idempotente)', () => {
    const { db, world, lingua } = openLegacyDb()
    initializeDatabase(db)
    initializeDatabase(db)
    expect(listLanguageWords(db, world.id, lingua.id)).toHaveLength(1)
  })
})
