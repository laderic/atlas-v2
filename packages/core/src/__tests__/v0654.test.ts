import Database from 'better-sqlite3'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { initializeDatabase } from '@atlas/core/db/initialize'
import { translate } from '@atlas/core/locales'
import {
  createCharacterSheet,
  getCharacterSheet,
  listCharacterSheets,
  normalizeSheetField,
  normalizeSimpleSheetData,
  updateCharacterSheet,
} from '@atlas/core/services/characterSheets'
import { createWorld } from '@atlas/core/services/store'
import { buildWorldManifest, importWorldManifest } from '@atlas/core/services/worldTransfer'
import type { SimpleSheetData } from '@atlas/core/types'

/**
 * 0.6.54 — fichas: recursos e uso (o laderic mandou 5 fichas de
 * sistemas diferentes, recebeu a lista de ideias e delegou a escolha:
 * "veja você quais seriam bons para ter"). Item 3: campo de recurso
 * atual/máximo com −/+, temporário e barrinha. Item 4: caixinhas de
 * uso (até 60, mais que as 10 bolinhas) com restaurar tudo. Os dados
 * moram no JSON da ficha — sem migração; save/backup carregam e save
 * antigo importa.
 */

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')

function readSource(...parts: string[]): string {
  return readFileSync(join(ROOT, ...parts), 'utf8').replace(/\r\n/g, '\n')
}

function openTestDb() {
  const db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  initializeDatabase(db)
  return db
}

const sheetData = (): SimpleSheetData => ({
  sections: [
    {
      id: 's1',
      title: 'Recursos',
      fields: [
        { id: 'f1', label: 'PV', kind: 'resource', value: '12', max: 20, temp: 3 },
        { id: 'f2', label: 'Provisões', kind: 'uses', value: '2', uses: 6 },
      ],
    },
  ],
})

describe('0.6.54 — campo de recurso atual/máximo', () => {
  it('normaliza atual, máximo e temporário com tetos sãos', () => {
    expect(normalizeSheetField({ label: 'PV', kind: 'resource', value: '12', max: 20, temp: 3 })).toMatchObject({
      kind: 'resource',
      value: '12',
      max: 20,
      temp: 3,
    })
    // Sem máximo/temporário: nasce 10/0; atual vazio continua vazio.
    expect(normalizeSheetField({ label: 'PM', kind: 'resource', value: '' })).toMatchObject({ value: '', max: 10, temp: 0 })
    // Exageros e lixo são limpos; atual pode passar do máximo.
    expect(normalizeSheetField({ label: 'PV', kind: 'resource', value: '25', max: 20, temp: -4 })).toMatchObject({
      value: '25',
      max: 20,
      temp: 0,
    })
    expect(normalizeSheetField({ label: 'PV', kind: 'resource', value: 'abc', max: 999999 })).toMatchObject({ value: '', max: 9999 })
  })

  it('caixinhas de uso: até 60, marcadas nunca passam do total', () => {
    expect(normalizeSheetField({ label: 'Tochas', kind: 'uses', value: '3', uses: 20 })).toMatchObject({
      kind: 'uses',
      value: '3',
      uses: 20,
    })
    expect(normalizeSheetField({ label: 'Tochas', kind: 'uses', value: '99', uses: 500 })).toMatchObject({ value: '60', uses: 60 })
    expect(normalizeSheetField({ label: 'Tochas', kind: 'uses', value: '-2' })).toMatchObject({ value: '0', uses: 6 })
  })

  it('ficha com recurso e caixinhas salva, relê e viaja no save do mundo', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Starm' })
    const sheet = createCharacterSheet(db, world.id, { name: 'Ana', kind: 'simples', data: sheetData() })
    const updated = updateCharacterSheet(db, sheet.id, {
      data: {
        sections: [
          {
            id: 's1',
            title: 'Recursos',
            fields: [
              { id: 'f1', label: 'PV', kind: 'resource', value: '9', max: 20, temp: 0 },
              { id: 'f2', label: 'Provisões', kind: 'uses', value: '0', uses: 6 },
            ],
          },
        ],
      },
    })
    expect((updated.data as SimpleSheetData).sections[0].fields[0]).toMatchObject({ value: '9', max: 20, temp: 0 })

    const { manifest } = buildWorldManifest(db, world.id)
    const db2 = openTestDb()
    importWorldManifest(db2, manifest)
    const sheets = listCharacterSheets(db2, world.id)
    expect(sheets).toHaveLength(1)
    expect((sheets[0].data as SimpleSheetData).sections[0].fields).toMatchObject([
      { label: 'PV', kind: 'resource', value: '9', max: 20 },
      { label: 'Provisões', kind: 'uses', value: '0', uses: 6 },
    ])
    expect(getCharacterSheet(db, sheet.id)?.name).toBe('Ana')
  })

  it('save antigo (sem os campos novos) normaliza como antes', () => {
    const old = normalizeSimpleSheetData({
      sections: [{ id: 's', title: 'Geral', fields: [{ id: 'f', label: 'Vida', kind: 'number', value: '10' }] }],
    })
    expect(old.sections[0].fields[0]).toMatchObject({ kind: 'number', value: '10' })
  })

  it('tela: −/+ com temporário primeiro, barrinha, caixinhas e restaurar', () => {
    // 1.0.20 (item 33): inputs/editor/impressão moram em components/sheets/.
    const view =
      readSource('apps/desktop/src/renderer/src/components/sheets/sheetFieldInputs.tsx') +
      readSource('apps/desktop/src/renderer/src/components/sheets/SimpleSheetEditor.tsx') +
      readSource('apps/desktop/src/renderer/src/components/sheets/PrintCharacterSheet.tsx')
    expect(view).toContain('function ResourceInput')
    expect(view).toContain('if (temp > 0) onChange({ temp: temp - 1 })')
    expect(view).toContain('role="progressbar"')
    expect(view).toContain('function UsesInput')
    expect(view).toContain("t('sheets.simple.usesRestore')")
    expect(view).toContain("{ kind: 'resource'")
    expect(view).toContain("{ kind: 'uses'")
  })

  it('textos pt/en e tutorial', () => {
    expect(translate('pt-BR', 'sheets.fieldKind.resource.label')).toContain('Recurso')
    expect(translate('en', 'sheets.fieldKind.resource.label')).toContain('Resource')
    expect(translate('pt-BR', 'sheets.simple.usesRestore')).toBe('Restaurar tudo')
    expect(translate('en', 'sheets.simple.usesRestore')).toBe('Restore all')
    expect(translate('pt-BR', 'tutorial.step.19.text')).toContain('Caixinhas de uso')
    expect(translate('en', 'tutorial.step.19.text')).toContain('Use boxes')
  })

  it('versão raiz atual', () => {
    const pkg = JSON.parse(readSource('package.json'))
    const lock = JSON.parse(readSource('package-lock.json'))
    expect(pkg.version).toBe('1.0.41')
    expect(lock.version).toBe('1.0.41')
    expect(lock.packages[''].version).toBe('1.0.41')
  })
})
