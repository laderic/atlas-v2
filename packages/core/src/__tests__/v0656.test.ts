import Database from 'better-sqlite3'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { initializeDatabase } from '@atlas/core/db/initialize'
import { translate } from '@atlas/core/locales'
import { createCharacterSheet, normalizeSheetField } from '@atlas/core/services/characterSheets'
import { listDiceRolls, recordDiceRoll } from '@atlas/core/services/dice'
import { evaluateSheetFormula, formatSheetNumber, sheetFieldNumericValue } from '@atlas/core/services/sheetCalc'
import { createWorld } from '@atlas/core/services/store'
import type { SheetField } from '@atlas/core/types'

/**
 * 0.6.56 — fichas: contas e rolagens (itens 7 e 8 da lista das 5
 * fichas). Campo calculado em português simples pelo nome dos outros
 * campos, mudando sozinho; botão de rolar na ficha (número, calculado
 * e linha de tabela) com o bônus somado, usando os dados da Mesa e
 * guardando no histórico com rótulo.
 */

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')

function readSource(...parts: string[]): string {
  return readFileSync(join(ROOT, ...parts), 'utf8').replace(/\r\n/g, '\n')
}

const fields = (): SheetField[] => [
  { id: 'des', label: 'Destreza', kind: 'number', value: '3' },
  { id: 'arm', label: 'Armadura', kind: 'number', value: '2' },
  { id: 'pv', label: 'PV', kind: 'resource', value: '12', max: 20, temp: 3 },
  { id: 'bonus', label: 'Bônus de ataque', kind: 'number', value: '5' },
  { id: 'def', label: 'Defesa', kind: 'calculated', value: '', formula: '10 + Destreza + Armadura' },
]

describe('0.6.56 — campo calculado', () => {
  it('conta pelo nome dos campos, com precedência e parênteses', () => {
    expect(evaluateSheetFormula('10 + Destreza + Armadura', fields()).value).toBe(15)
    expect(evaluateSheetFormula('2 + 3 * 4', fields()).value).toBe(14)
    expect(evaluateSheetFormula('(2 + 3) * 4', fields()).value).toBe(20)
    expect(evaluateSheetFormula('Destreza × 2 − 1', fields()).value).toBe(5)
    expect(evaluateSheetFormula('1,5 + Destreza', fields()).value).toBe(4.5)
  })

  it('nome com espaço entre colchetes, sem acento e calculado dentro de calculado', () => {
    expect(evaluateSheetFormula('[Bônus de ataque] + Destreza', fields()).value).toBe(8)
    expect(evaluateSheetFormula('bonusdeataque + 1', fields()).value).toBe(6)
    expect(evaluateSheetFormula('Defesa + 5', fields()).value).toBe(20)
    // Recurso entra pelo atual.
    expect(evaluateSheetFormula('PV + 8', fields()).value).toBe(20)
    expect(evaluateSheetFormula('MÍNIMO(PV; 10)', fields()).value).toBe(10)
    expect(evaluateSheetFormula('MÉDIA(Destreza; Armadura)', fields()).value).toBe(2.5)
  })

  it('erros claros: campo que não existe, ciclo, divisão por zero, sintaxe', () => {
    expect(evaluateSheetFormula('10 + Carisma', fields()).error).toBe('formula-campo')
    const cycle: SheetField[] = [
      { id: 'a', label: 'A', kind: 'calculated', value: '', formula: 'B + 1' },
      { id: 'b', label: 'B', kind: 'calculated', value: '', formula: 'A + 1' },
    ]
    expect(evaluateSheetFormula('A + 1', cycle).error).toBe('formula-ciclo')
    expect(evaluateSheetFormula('10 / 0', fields()).error).toBe('formula-divisao')
    expect(evaluateSheetFormula('10 +', fields()).error).toBe('formula-sintaxe')
    expect(evaluateSheetFormula('', fields())).toEqual({ value: null, error: null })
  })

  it('valor numérico por tipo de campo e formatação', () => {
    const all = fields()
    expect(sheetFieldNumericValue(all[4], all)).toBe(15)
    expect(sheetFieldNumericValue({ id: 'd', label: 'Carisma', kind: 'dots', value: '3', dots: 5 }, all)).toBe(3)
    expect(sheetFieldNumericValue({ id: 'c', label: 'Vivo', kind: 'checkbox', value: 'true' }, all)).toBe(1)
    expect(formatSheetNumber(15)).toBe('15')
    expect(formatSheetNumber(4.5)).toBe('4,5')
  })

  it('normaliza calculado e configuração de rolagem; dado inválido sai', () => {
    expect(normalizeSheetField({ label: 'Defesa', kind: 'calculated', formula: '10 + Destreza', rollDie: 'd20' })).toMatchObject({
      kind: 'calculated',
      formula: '10 + Destreza',
      rollDie: 'd20',
    })
    expect(normalizeSheetField({ label: 'X', kind: 'number', value: '1', rollDie: 'd7' })?.rollDie).toBeUndefined()
    expect(normalizeSheetField({ label: 'Nome', kind: 'text', value: 'Ana', rollDie: 'd20' })?.rollDie).toBeUndefined()
    expect(
      normalizeSheetField({
        label: 'Perícias',
        kind: 'table',
        columns: [{ id: 'b', label: 'Bônus', kind: 'number' }],
        rows: [],
        rollDie: 'd20',
        rollBonusColumnId: 'b',
      }),
    ).toMatchObject({ rollDie: 'd20', rollBonusColumnId: 'b' })
  })

  it('rolar da ficha entra no histórico da Mesa com rótulo e bônus', () => {
    const db = new Database(':memory:')
    db.pragma('foreign_keys = ON')
    initializeDatabase(db)
    const world = createWorld(db, { name: 'Starm' })
    createCharacterSheet(db, world.id, { name: 'Ana', kind: 'simples' })
    const roll = recordDiceRoll(
      db,
      { worldId: world.id, selection: [{ kind: 'd20', count: 1 }], modifier: 7, label: 'Ana: Furtividade' },
      () => 0.5,
    )
    expect(roll.items[0].value).toBe(11)
    expect(roll.total).toBe(18)
    const history = listDiceRolls(db, world.id)
    expect(history[0].label).toBe('Ana: Furtividade')
    expect(history[0].total).toBe(18)
  })

  it('tela: resultado ao vivo, botão 🎲 e configuração do dado', () => {
    // 1.0.20 (item 33): inputs/editor/impressão moram em components/sheets/.
    const view =
      readSource('apps/desktop/src/renderer/src/components/sheets/sheetFieldInputs.tsx') +
      readSource('apps/desktop/src/renderer/src/components/sheets/SimpleSheetEditor.tsx') +
      readSource('apps/desktop/src/renderer/src/components/sheets/PrintCharacterSheet.tsx')
    expect(view).toContain('evaluateSheetFormula(field.formula')
    expect(view).toContain('rollFromSheet')
    expect(view).toContain('window.atlas.dice.roll')
    expect(view).toContain("t('sheets.simple.roll.bonusColumnLabel')")
    expect(view).toContain("{ kind: 'calculated'")
    // O rótulo viaja pelo IPC até o histórico.
    expect(readSource('packages/core/src/ipc.ts')).toContain('label?: string | null')
    expect(readSource('apps/desktop/src/main/index.ts')).toContain('label?: string | null')
  })

  it('textos pt/en e tutorial', () => {
    expect(translate('pt-BR', 'sheets.fieldKind.calculated.label')).toBe('Campo calculado')
    expect(translate('en', 'sheets.fieldKind.calculated.label')).toBe('Calculated field')
    expect(translate('pt-BR', 'tutorial.step.19.text')).toContain('botão de rolar')
    expect(translate('en', 'tutorial.step.19.text')).toContain('roll button')
  })

  it('versão raiz atual', () => {
    const pkg = JSON.parse(readSource('package.json'))
    const lock = JSON.parse(readSource('package-lock.json'))
    expect(pkg.version).toBe('1.0.29')
    expect(lock.version).toBe('1.0.29')
    expect(lock.packages[''].version).toBe('1.0.29')
  })
})
