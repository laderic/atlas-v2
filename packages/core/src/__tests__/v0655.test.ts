import Database from 'better-sqlite3'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { initializeDatabase } from '@atlas/core/db/initialize'
import { translate } from '@atlas/core/locales'
import {
  createCharacterSheet,
  listCharacterSheets,
  normalizeSheetField,
  normalizeSheetTable,
} from '@atlas/core/services/characterSheets'
import { createWorld } from '@atlas/core/services/store'
import { buildPlayerWorldManifest, buildWorldManifest, importWorldManifest } from '@atlas/core/services/worldTransfer'
import type { SimpleSheetData } from '@atlas/core/types'

/**
 * 0.6.55 — fichas: tabela de linhas (item 9 da lista das 5 fichas que
 * o laderic mandou): linhas que a pessoa adiciona, apaga e reordena,
 * colunas que ela escolhe (texto/número/caixinha) — a base de
 * perícias, ataques, magias e inventário. JSON da ficha, sem
 * migração; save/backup carregam, modo jogador sem segredo.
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

describe('0.6.55 — campo de tabela de linhas', () => {
  it('normaliza colunas e linhas, limpa célula de coluna apagada e caixinha', () => {
    const field = normalizeSheetField({
      label: 'Perícias',
      kind: 'table',
      columns: [
        { id: 'nome', label: 'Perícia', kind: 'text' },
        { id: 'bonus', label: 'Bônus', kind: 'number' },
        { id: 'treinada', label: 'Treinada', kind: 'checkbox' },
        { id: 'x', label: 'Estranha', kind: 'voando' },
      ],
      rows: [
        { id: 'r1', cells: { nome: 'Furtividade', bonus: '7', treinada: 'true', x: 'a', apagada: 'some' } },
        { id: 'r2', cells: { nome: 'Atletismo', bonus: 3, treinada: 'sim' } },
      ],
    })
    expect(field?.columns).toHaveLength(4)
    expect(field?.columns?.[3].kind).toBe('text')
    expect(field?.rows?.[0].cells).toEqual({ nome: 'Furtividade', bonus: '7', treinada: 'true', x: 'a' })
    expect(field?.rows?.[1].cells).toMatchObject({ bonus: '3', treinada: 'false' })
  })

  it('sem colunas nasce Nome/Valor; tetos de 8 colunas e 100 linhas', () => {
    const empty = normalizeSheetTable(undefined, undefined)
    expect(empty.columns.map((c) => c.label)).toEqual(['Nome', 'Valor'])
    const many = normalizeSheetTable(
      Array.from({ length: 20 }, (_, i) => ({ id: `c${i}`, label: `C${i}`, kind: 'text' })),
      Array.from({ length: 150 }, (_, i) => ({ id: `r${i}`, cells: {} })),
    )
    expect(many.columns).toHaveLength(8)
    expect(many.rows).toHaveLength(100)
  })

  it('tabela de perícias salva, viaja no save e a cópia do jogador limpa segredo', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Starm' })
    const data: SimpleSheetData = {
      sections: [
        {
          id: 's1',
          title: 'Perícias',
          fields: [
            {
              id: 'f1',
              label: 'Perícias',
              kind: 'table',
              value: '',
              columns: [
                { id: 'nome', label: 'Perícia', kind: 'text' },
                { id: 'bonus', label: 'Bônus', kind: 'number' },
              ],
              rows: [
                { id: 'r1', cells: { nome: 'Furtividade ||esconderijo||', bonus: '7' } },
                { id: 'r2', cells: { nome: 'Atletismo', bonus: '3' } },
              ],
            },
          ],
        },
      ],
    }
    createCharacterSheet(db, world.id, { name: 'Ana', kind: 'simples', data })

    const { manifest } = buildWorldManifest(db, world.id)
    const db2 = openTestDb()
    importWorldManifest(db2, manifest)
    const imported = listCharacterSheets(db2, world.id)[0]
    const table = (imported.data as SimpleSheetData).sections[0].fields[0]
    expect(table.rows?.map((r) => r.cells.nome)).toEqual(['Furtividade ||esconderijo||', 'Atletismo'])

    const player = buildPlayerWorldManifest(db, world.id).manifest
    expect(JSON.stringify(player.tables.character_sheets)).not.toContain('esconderijo')
    const playerSheets = listCharacterSheets(db, world.id, { playerMode: true })
    const playerTable = (playerSheets[0].data as SimpleSheetData).sections[0].fields[0]
    expect(playerTable.rows?.[0].cells.nome).not.toContain('esconderijo')
  })

  it('tela: adicionar/apagar/reordenar linhas e colunas escolhidas', () => {
    // 1.0.20 (item 33): inputs/editor/impressão moram em components/sheets/.
    const view =
      readSource('apps/desktop/src/renderer/src/components/sheets/sheetFieldInputs.tsx') +
      readSource('apps/desktop/src/renderer/src/components/sheets/SimpleSheetEditor.tsx') +
      readSource('apps/desktop/src/renderer/src/components/sheets/PrintCharacterSheet.tsx')
    expect(view).toContain('function TableInput')
    expect(view).toContain("t('sheets.simple.table.addRow')")
    expect(view).toContain("t('sheets.simple.table.addColumn')")
    expect(view).toContain('moveRow(ri, -1)')
    expect(view).toContain('moveRow(ri, 1)')
    expect(view).toContain("{ kind: 'table'")
    // Impressão com a tabela de verdade, ocupando a largura.
    expect(view).toContain("field.kind === 'table'")
    expect(view).toContain('col-span-2')
  })

  it('textos pt/en e tutorial', () => {
    expect(translate('pt-BR', 'sheets.fieldKind.table.label')).toBe('Tabela de linhas')
    expect(translate('en', 'sheets.fieldKind.table.label')).toBe('Row table')
    expect(translate('pt-BR', 'tutorial.step.19.text')).toContain('Tabela de linhas')
    expect(translate('en', 'tutorial.step.19.text')).toContain('Row table')
  })

  it('versão raiz atual', () => {
    const pkg = JSON.parse(readSource('package.json'))
    const lock = JSON.parse(readSource('package-lock.json'))
    expect(pkg.version).toBe('1.0.42')
    expect(lock.version).toBe('1.0.42')
    expect(lock.packages[''].version).toBe('1.0.42')
  })
})
