import Database from 'better-sqlite3'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { initializeDatabase } from '@atlas/core/db/initialize'
import { enFeatures, ptFeatures } from '@atlas/core/locales/features'
import { enTutorial, ptTutorial } from '@atlas/core/locales/tutorial'
import { characterTemplates } from '@atlas/core/services/characterTemplates'
import { createWorld, ensureDefaultCardTypes, listCardTypes } from '@atlas/core/services/store'

/**
 * 1.0.36 — modelos de personagem mais profundos: Simples ao lado de
 * Profundo/Vilão/Mentor/Coadjuvante, campos novos do Personagem
 * chegando a mundos antigos no idioma do mundo.
 */

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const read = (rel: string) => readFileSync(join(root, rel), 'utf8').replace(/\r\n/g, '\n')

function openTestDb(): Database.Database {
  const db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  initializeDatabase(db)
  return db
}

const DEEP_KEYS = ['motivacao', 'medo', 'segredo', 'arco', 'passado', 'habitos', 'comportamento']

describe('1.0.36 — modelos', () => {
  it('cinco modelos pt/en, simples em branco, profundos com seções', () => {
    const pt = characterTemplates('pt-BR')
    const en = characterTemplates('en')
    expect(pt.map((t) => t.id)).toEqual(['simples', 'profundo', 'vilao', 'mentor', 'coadjuvante'])
    expect(en.map((t) => t.id)).toEqual(pt.map((t) => t.id))
    expect(pt[0].contentText).toBe('')
    expect(pt[1].contentText).toContain('# Motivação')
    expect(pt[1].contentText).toContain('# Arco')
    expect(en[1].contentText).toContain('# Motivation')
  })
})

describe('1.0.36 — campos profundos', () => {
  it('mundo novo nasce com os campos, pt e en', () => {
    const db = openTestDb()
    const pt = createWorld(db, { name: 'PT' })
    const en = createWorld(db, { name: 'EN', locale: 'en' })
    const ptChar = listCardTypes(db, pt.id).find((t) => t.icon === 'user')!
    const enChar = listCardTypes(db, en.id).find((t) => t.icon === 'user')!
    for (const key of DEEP_KEYS) {
      expect(ptChar.schema.some((f) => f.key === key)).toBe(true)
      expect(enChar.schema.some((f) => f.key === key)).toBe(true)
    }
    expect(ptChar.schema.find((f) => f.key === 'motivacao')?.label).toBe('Motivação')
    expect(enChar.schema.find((f) => f.key === 'motivacao')?.label).toBe('Motivation')
  })

  it('mundo antigo ganha os campos no idioma dele, sem duplicar', () => {
    const db = openTestDb()
    const pt = createWorld(db, { name: 'Antigo PT' })
    const en = createWorld(db, { name: 'Old EN', locale: 'en' })
    // Simula o schema de antes da 1.0.36 nos dois mundos.
    for (const world of [pt, en]) {
      const type = listCardTypes(db, world.id).find((t) => t.icon === 'user')!
      const oldSchema = type.schema.filter((f) => !DEEP_KEYS.includes(f.key))
      db.prepare(`UPDATE card_types SET schema = ? WHERE id = ?`).run(JSON.stringify(oldSchema), type.id)
    }
    ensureDefaultCardTypes(db)
    ensureDefaultCardTypes(db)
    const ptChar = listCardTypes(db, pt.id).find((t) => t.icon === 'user')!
    const enChar = listCardTypes(db, en.id).find((t) => t.icon === 'user')!
    expect(ptChar.schema.filter((f) => f.key === 'motivacao')).toHaveLength(1)
    expect(ptChar.schema.find((f) => f.key === 'medo')?.label).toBe('Medo')
    expect(enChar.schema.find((f) => f.key === 'medo')?.label).toBe('Fear')
    expect(enChar.schema.find((f) => f.key === 'segredo')?.label).toBe('Character secret')
  })
})

describe('1.0.36 — telas, textos e versão', () => {
  it('passo de modelo só para Personagem na criação', () => {
    const button = read('apps/desktop/src/renderer/src/components/CreateCardButton.tsx')
    expect(button).toContain('data-char-template-modal')
    expect(button).toContain("type?.icon === 'user'")
    expect(button).toContain('characterTemplates(locale)')
  })

  it('textos pt/en e tutorial', () => {
    expect(ptFeatures['chartemplate.title']).toBeTruthy()
    expect(enFeatures['chartemplate.title']).toBeTruthy()
    expect(ptTutorial['tutorial.step.3.text']).toContain('Profundo')
    expect(enTutorial['tutorial.step.3.text']).toContain('Deep')
  })

  it('versão 1.0.36 no pacote, no lock (só campos do app) e no README', () => {
    const pkg = JSON.parse(read('package.json'))
    const lock = JSON.parse(read('package-lock.json'))
    expect(pkg.version).toBe('1.0.43')
    expect(lock.version).toBe('1.0.43')
    expect(lock.packages[''].version).toBe('1.0.43')
    expect(read('README.md')).toContain('Versão atual: **1.0.43**')
    expect(read('README.md')).toContain('Current version: **1.0.43**')
  })
})
