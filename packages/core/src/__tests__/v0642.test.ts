import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { initializeDatabase } from '@atlas/core/db/initialize'
import { translate } from '@atlas/core/locales'
import {
  createLanguageWord,
  listLanguageLetters,
  listLanguageWords,
  setLanguageLetter,
  updateLanguageWord,
} from '@atlas/core/services/language'
import { mediaUsage } from '@atlas/core/services/mediaLibrary'
import { playerMediaIds } from '@atlas/core/services/secrets'
import { createCard, createWorld, listCardTypes, updateCard } from '@atlas/core/services/store'
import {
  buildPlayerWorldManifest,
  buildWorldManifest,
  importWorldManifest,
} from '@atlas/core/services/worldTransfer'

/**
 * 0.6.42 — símbolo da língua recortado, inteiro ou desenhado (pedido
 * do laderic): letra e palavra do dicionário guardam imagem de
 * símbolo da biblioteca. A palavra ganha `symbol_media_id` (v26,
 * ensure idempotente inclusive em banco antigo sem a coluna — lição
 * da 0.6.40); o símbolo viaja no save/backup, a cópia do jogador leva
 * só o de língua pública e a biblioteca não deixa apagar símbolo em
 * uso.
 */

const PLAYER = { playerMode: true }

function openTestDb() {
  const db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  initializeDatabase(db)
  return db
}

function insertMedia(db: Database.Database, worldId: string, id: string, name: string) {
  db.prepare(
    `INSERT INTO media (id, world_id, file_path, type, name, hash, size) VALUES (?, ?, ?, 'image', ?, ?, 10)`,
  ).run(id, worldId, `aa/${id}.png`, name, `hash-${id}`)
}

describe('0.6.42 — símbolo de letra e de palavra', () => {
  it('palavra guarda, troca e tira o símbolo; letra idem', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo' })
    const tipo = listCardTypes(db, world.id).find((t) => t.icon === 'languages')!
    const lang = createCard(db, { worldId: world.id, title: 'Élfico', typeId: tipo.id })
    insertMedia(db, world.id, 'simbolo-lar', 'simbolo-lar.png')
    insertMedia(db, world.id, 'simbolo-letra', 'simbolo-letra.png')

    const lar = createLanguageWord(db, {
      worldId: world.id,
      cardId: lang.id,
      word: 'thala',
      meaning: 'lar',
      symbolMediaId: 'simbolo-lar',
    })
    expect(lar.symbolMediaId).toBe('simbolo-lar')
    expect(listLanguageWords(db, world.id, lang.id)[0].symbolMediaId).toBe('simbolo-lar')
    expect(mediaUsage(db, 'simbolo-lar')).toContain('language-symbol')

    const semSimbolo = updateLanguageWord(db, lar.id, { symbolMediaId: null })
    expect(semSimbolo.symbolMediaId).toBeNull()
    expect(mediaUsage(db, 'simbolo-lar')).not.toContain('language-symbol')

    setLanguageLetter(db, { worldId: world.id, cardId: lang.id, letter: 'T', symbol: '', mediaId: 'simbolo-letra' })
    expect(listLanguageLetters(db, world.id, lang.id)[0].mediaId).toBe('simbolo-letra')
    expect(mediaUsage(db, 'simbolo-letra')).toContain('language-symbol')
  })

  it('banco antigo sem symbol_media_id: ensure completa sem apagar a palavra', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo antigo' })
    const tipo = listCardTypes(db, world.id).find((t) => t.icon === 'languages')!
    const lang = createCard(db, { worldId: world.id, title: 'Élfico', typeId: tipo.id })
    insertMedia(db, world.id, 'simbolo-lar', 'simbolo-lar.png')

    // Volta language_words ao formato anterior à 0.6.42 (sem a
    // coluna nova), com palavra dentro — é o banco que já existia.
    db.pragma('foreign_keys = OFF')
    db.exec(`
      DROP TABLE language_words;
      CREATE TABLE language_words (
        id TEXT PRIMARY KEY,
        world_id TEXT,
        card_id TEXT,
        word TEXT NOT NULL,
        meaning TEXT NOT NULL DEFAULT '',
        pronunciation TEXT NOT NULL DEFAULT '',
        word_class TEXT NOT NULL DEFAULT '',
        created_at INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL DEFAULT 0
      );
    `)
    db.prepare(
      `INSERT INTO language_words (id, world_id, card_id, word, meaning) VALUES ('w1', ?, ?, 'thala', 'lar')`,
    ).run(world.id, lang.id)
    db.pragma('foreign_keys = ON')

    initializeDatabase(db)
    initializeDatabase(db) // idempotente
    const words = listLanguageWords(db, world.id, lang.id)
    expect(words).toHaveLength(1)
    expect(words[0].word).toBe('thala')
    expect(words[0].symbolMediaId).toBeNull()
    const updated = updateLanguageWord(db, 'w1', { symbolMediaId: 'simbolo-lar' })
    expect(updated.symbolMediaId).toBe('simbolo-lar')
  })

  it('save leva o símbolo; cópia do jogador só o de língua pública; save antigo importa', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo' })
    const tipo = listCardTypes(db, world.id).find((t) => t.icon === 'languages')!
    const lang = createCard(db, { worldId: world.id, title: 'Élfico', typeId: tipo.id })
    const secretLang = createCard(db, { worldId: world.id, title: 'Língua do Vilão', typeId: tipo.id })
    updateCard(db, secretLang.id, { secret: true })
    insertMedia(db, world.id, 'simbolo-lar', 'simbolo-lar.png')
    insertMedia(db, world.id, 'simbolo-secreto', 'simbolo-secreto.png')
    createLanguageWord(db, { worldId: world.id, cardId: lang.id, word: 'thala', meaning: 'lar', symbolMediaId: 'simbolo-lar' })
    createLanguageWord(db, { worldId: world.id, cardId: secretLang.id, word: 'gorth', meaning: 'morte', symbolMediaId: 'simbolo-secreto' })

    // Modo jogador: palavra/símbolo da língua secreta fora da origem.
    expect(listLanguageWords(db, world.id, secretLang.id, PLAYER)).toEqual([])
    const visible = playerMediaIds(db, world.id)
    expect(visible.has('simbolo-lar')).toBe(true)
    expect(visible.has('simbolo-secreto')).toBe(false)

    const { manifest } = buildWorldManifest(db, world.id)
    const db2 = openTestDb()
    importWorldManifest(db2, manifest)
    expect(listLanguageWords(db2, world.id, lang.id)[0].symbolMediaId).toBe('simbolo-lar')

    const player = buildPlayerWorldManifest(db, world.id).manifest
    const playerJson = JSON.stringify(player.tables)
    expect(playerJson).toContain('simbolo-lar')
    expect(playerJson).not.toContain('simbolo-secreto')
    expect(playerJson).not.toContain('gorth')

    // Save antigo: palavra sem a coluna do símbolo importa sem quebrar.
    const oldManifest = JSON.parse(JSON.stringify(manifest)) as typeof manifest
    for (const row of oldManifest.tables.language_words as Record<string, unknown>[]) {
      delete row.symbol_media_id
    }
    const db3 = openTestDb()
    expect(() => importWorldManifest(db3, oldManifest)).not.toThrow()
    expect(listLanguageWords(db3, world.id, lang.id)[0].symbolMediaId).toBeNull()

    // Save com símbolo cuja imagem não veio: importa sem símbolo.
    const broken = JSON.parse(JSON.stringify(manifest)) as typeof manifest
    ;(broken.tables.language_words as Record<string, unknown>[])[0].symbol_media_id = 'nao-existe'
    const db4 = openTestDb()
    expect(() => importWorldManifest(db4, broken)).not.toThrow()
    expect(listLanguageWords(db4, world.id, lang.id)[0].symbolMediaId).toBeNull()
  })

  it('textos do editor de símbolo em pt e en', () => {
    for (const locale of ['pt-BR', 'en'] as const) {
      for (const key of [
        'language.symbol.choose',
        'language.symbol.tabLibrary',
        'language.symbol.tabCrop',
        'language.symbol.tabDraw',
        'language.symbol.useWhole',
        'language.symbol.useCrop',
        'language.symbol.useDrawing',
        'language.symbol.toolBrush',
        'language.symbol.toolFill',
        'language.symbol.undo',
      ]) {
        expect(translate(locale, key)).not.toBe(key)
      }
    }
    expect(translate('pt-BR', 'language.symbol.forWord', { word: 'thala' })).toContain('thala')
  })
})
