import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import Database from 'better-sqlite3'
import { initializeDatabase } from '@atlas/core/db/initialize'
import { enFeatures, ptFeatures } from '@atlas/core/locales/features'
import { enTutorial, ptTutorial } from '@atlas/core/locales/tutorial'
import { cleanCardDecor, decorStickerPath, hasDecor } from '@atlas/core/services/cardDecor'
import { createCard, createWorld, listCardTypes, updateCard } from '@atlas/core/services/store'
import { playerCard } from '@atlas/core/services/secrets'

/**
 * 1.0.35 — decorar o card: moldura/fundo/adesivo por grade de
 * miniaturas, ids de catálogo validados ao salvar, save antigo sem
 * decor abre igual, card secreto decorado fora do modo jogador.
 */

function openTestDb(): Database.Database {
  const db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  initializeDatabase(db)
  return db
}

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const read = (rel: string) => readFileSync(join(root, rel), 'utf8').replace(/\r\n/g, '\n')

describe('1.0.35 — decoração: catálogo', () => {
  it('só ids do catálogo sobrevivem', () => {
    expect(cleanCardDecor({ frame: 'ouro', background: 'ceu', sticker: 'ornamentos/coroa' })).toEqual({
      frame: 'ouro',
      background: 'ceu',
      sticker: 'ornamentos/coroa',
    })
    expect(cleanCardDecor({ frame: 'neon', background: 42, sticker: '../../etc' })).toEqual({
      frame: 'none',
      background: 'none',
      sticker: 'none',
    })
    expect(cleanCardDecor(undefined)).toEqual({ frame: 'none', background: 'none', sticker: 'none' })
    expect(decorStickerPath('ornamentos/coroa')).toBe('map-stamps/ornamentos/coroa.png')
    expect(decorStickerPath('none')).toBeNull()
  })
})

describe('1.0.35 — decoração: salvar e jogador', () => {
  it('decor sobrevive ao salvar card com tipo; tudo nenhum não ocupa', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo' })
    const type = listCardTypes(db, world.id).find((t) => t.icon === 'user')!
    const card = createCard(db, { worldId: world.id, title: 'Vera', typeId: type.id })
    const decorated = updateCard(db, card.id, {
      properties: { titulo: 'Capitã', decor: { frame: 'ouro', background: 'vinho', sticker: 'marcadores/escudo' } },
    })
    expect(decorated.properties.decor).toEqual({ frame: 'ouro', background: 'vinho', sticker: 'marcadores/escudo' })
    expect(decorated.properties.titulo).toBe('Capitã')
    const cleaned = updateCard(db, card.id, {
      properties: { titulo: 'Capitã', decor: { frame: 'none', background: 'none', sticker: 'none' } },
    })
    expect(cleaned.properties.decor).toBeUndefined()
  })

  it('card secreto decorado continua fora do jogador; público mantém a decoração', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo' })
    const secret = createCard(db, { worldId: world.id, title: 'Segredo' })
    const decoratedSecret = updateCard(db, secret.id, {
      secret: true,
      properties: { decor: { frame: 'ouro', background: 'none', sticker: 'none' } },
    })
    expect(playerCard(decoratedSecret, new Set([secret.id]))).toBeNull()
    const open = createCard(db, { worldId: world.id, title: 'Aberto' })
    const decoratedOpen = updateCard(db, open.id, {
      properties: { decor: { frame: 'musgo', background: 'none', sticker: 'none' } },
    })
    expect(playerCard(decoratedOpen, new Set())?.properties.decor).toEqual({
      frame: 'musgo',
      background: 'none',
      sticker: 'none',
    })
    expect(hasDecor(cleanCardDecor(decoratedOpen.properties.decor))).toBe(true)
  })
})

describe('1.0.35 — telas, textos e versão', () => {
  it('grade de miniaturas nas três escolhas; lista e editor decorados', () => {
    const picker = read('apps/desktop/src/renderer/src/components/CardDecorPicker.tsx')
    expect(picker).toContain('data-decor-frames')
    expect(picker).toContain('data-decor-backgrounds')
    expect(picker).toContain('data-decor-stickers')
    expect(picker).toContain('data-decor-preview')
    expect(read('apps/desktop/src/renderer/src/components/CardObject.tsx')).toContain('data-card-sticker')
    expect(read('apps/desktop/src/renderer/src/components/CardEditor.tsx')).toContain('CardDecorButton')
  })

  it('textos pt/en e tutorial', () => {
    expect(ptFeatures['decor.title']).toBeTruthy()
    expect(enFeatures['decor.title']).toBeTruthy()
    expect(ptTutorial['tutorial.step.3.text']).toContain('Decorar')
    expect(enTutorial['tutorial.step.3.text']).toContain('Decorate')
  })

  it('versão 1.0.35 no pacote, no lock (só campos do app) e no README', () => {
    const pkg = JSON.parse(read('package.json'))
    const lock = JSON.parse(read('package-lock.json'))
    expect(pkg.version).toBe('1.0.40')
    expect(lock.version).toBe('1.0.40')
    expect(lock.packages[''].version).toBe('1.0.40')
    expect(read('README.md')).toContain('Versão atual: **1.0.40**')
    expect(read('README.md')).toContain('Current version: **1.0.40**')
  })
})
