import Database from 'better-sqlite3'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { initializeDatabase } from '@atlas/core/db/initialize'
import { translate } from '@atlas/core/locales'
import { createCharacterSheet } from '@atlas/core/services/characterSheets'
import { evaluateSheetFormula } from '@atlas/core/services/sheetCalc'
import { localizedSheetTemplates, SHEET_TEMPLATES } from '@atlas/core/services/sheetTemplates'
import { createWorld } from '@atlas/core/services/store'
import type { SimpleSheetData } from '@atlas/core/types'

/**
 * 0.6.57 — fichas: modelos completos (item 16 da lista das 5 fichas
 * que o laderic mandou): herói clássico, investigador de horror,
 * exploração simples e personagem narrativo, já montados com recurso,
 * caixinhas, tabela, calculado e botão de rolar — só preencher.
 * Inspirados nos jeitos das fichas dele, sem copiar arte nem texto de
 * sistema. Os modelos atuais continuam.
 */

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')

function readSource(...parts: string[]): string {
  return readFileSync(join(ROOT, ...parts), 'utf8').replace(/\r\n/g, '\n')
}

const NEW_IDS = ['heroi-classico', 'investigador-horror', 'exploracao-simples', 'personagem-narrativo']

describe('0.6.57 — modelos completos de ficha', () => {
  it('os 4 modelos novos existem ao lado dos de sempre', () => {
    const ids = SHEET_TEMPLATES.map((t) => t.id)
    expect(ids).toEqual(['personagem-rpg', 'npc-simples', 'criatura', ...NEW_IDS])
    for (const id of NEW_IDS) {
      const template = SHEET_TEMPLATES.find((t) => t.id === id)!
      expect(template.cardTypes).toEqual(['Personagem'])
      const data = template.data as SimpleSheetData
      expect(data.sections.length).toBeGreaterThanOrEqual(5)
      // Nenhuma seção vazia: modelo completo nasce pronto para preencher.
      for (const section of data.sections) expect(section.fields.length).toBeGreaterThan(0)
    }
  })

  it('herói clássico usa recurso, calculado, tabela e rolagem de verdade', () => {
    const hero = SHEET_TEMPLATES.find((t) => t.id === 'heroi-classico')!.data as SimpleSheetData
    const all = hero.sections.flatMap((s) => s.fields)
    const pv = all.find((f) => f.label === 'PV')!
    expect(pv).toMatchObject({ kind: 'resource', value: '20', max: 20 })
    const defesa = all.find((f) => f.label === 'Defesa')!
    expect(defesa).toMatchObject({ kind: 'calculated', formula: '10 + Destreza' })
    // A conta resolve contra os campos do próprio modelo.
    expect(evaluateSheetFormula(defesa.formula!, all).value).toBe(10)
    const pericias = all.find((f) => f.label === 'Perícias')!
    expect(pericias.kind).toBe('table')
    expect(pericias.rollDie).toBe('d20')
    expect(pericias.rollBonusColumnId).toBe('bonus')
    expect(pericias.rows).toHaveLength(5)
    expect(all.find((f) => f.label === 'Iniciativa')?.rollDie).toBe('d20')
  })

  it('cada modelo novo usa os campos novos do seu jeito', () => {
    const kindsOf = (id: string) =>
      new Set((SHEET_TEMPLATES.find((t) => t.id === id)!.data as SimpleSheetData).sections.flatMap((s) => s.fields.map((f) => f.kind)))
    expect(kindsOf('investigador-horror')).toContain('resource')
    expect(kindsOf('investigador-horror')).toContain('uses')
    expect(kindsOf('investigador-horror')).toContain('table')
    expect(kindsOf('exploracao-simples')).toContain('uses')
    expect(kindsOf('personagem-narrativo')).toContain('table')
    expect(kindsOf('personagem-narrativo')).toContain('uses')
  })

  it('criar ficha pelo modelo novo copia tudo e não mexe no modelo', () => {
    const db = new Database(':memory:')
    db.pragma('foreign_keys = ON')
    initializeDatabase(db)
    const world = createWorld(db, { name: 'Starm' })
    const sheet = createCharacterSheet(db, world.id, { name: 'Ana', templateId: 'heroi-classico' })
    const data = sheet.data as SimpleSheetData
    const pericias = data.sections.flatMap((s) => s.fields).find((f) => f.label === 'Perícias')!
    pericias.rows![0].cells.pericia = 'Mudou'
    const template = SHEET_TEMPLATES.find((t) => t.id === 'heroi-classico')!.data as SimpleSheetData
    const templatePericias = template.sections.flatMap((s) => s.fields).find((f) => f.label === 'Perícias')!
    expect(templatePericias.rows![0].cells.pericia).toBe('Atletismo')
  })

  it('em inglês, nomes, colunas, linhas e a conta apontam para o campo certo', () => {
    const en = localizedSheetTemplates('en')
    expect(en.map((t) => t.name)).toContain('Classic hero (complete)')
    expect(en.map((t) => t.name)).toContain('Horror investigator (complete)')
    const hero = en.find((t) => t.id === 'heroi-classico')!.data as SimpleSheetData
    const all = hero.sections.flatMap((s) => s.fields)
    const defense = all.find((f) => f.label === 'Defense')!
    expect(defense.formula).toBe('10 + Dexterity')
    expect(evaluateSheetFormula(defense.formula!, all).value).toBe(10)
    const skills = all.find((f) => f.label === 'Skills')!
    expect(skills.columns?.map((c) => c.label)).toEqual(['Skill', 'Bonus', 'Trained'])
    expect(skills.rows?.map((r) => r.cells.pericia)).toContain('Stealth')
    // Ficha criada em inglês já nasce traduzida.
    const db = new Database(':memory:')
    db.pragma('foreign_keys = ON')
    initializeDatabase(db)
    const world = createWorld(db, { name: 'Starm' })
    const sheet = createCharacterSheet(db, world.id, { name: 'Ana', templateId: 'heroi-classico', locale: 'en' })
    const labels = (sheet.data as SimpleSheetData).sections.flatMap((s) => s.fields.map((f) => f.label))
    expect(labels).toContain('Dexterity')
    expect(labels).toContain('Defense')
  })

  it('tutorial explica os modelos completos', () => {
    expect(translate('pt-BR', 'tutorial.step.19.text')).toContain('Herói clássico')
    expect(translate('en', 'tutorial.step.19.text')).toContain('Classic hero')
  })

  it('versão raiz 0.6.57', () => {
    const pkg = JSON.parse(readSource('package.json'))
    const lock = JSON.parse(readSource('package-lock.json'))
    expect(pkg.version).toBe('0.6.57')
    expect(lock.version).toBe('0.6.57')
    expect(lock.packages[''].version).toBe('0.6.57')
  })
})
