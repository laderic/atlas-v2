import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  cellRefName,
  displayCellValue,
  evaluateFormula,
  evaluateSheet,
  expandRange,
  isValidFormula,
  parseCellRef,
  type CellResult,
} from '@atlas/core/services/formula'
import {
  evaluateSheetFormula,
  formatSheetNumber,
  normalizeSheetFieldName,
  parseSheetNumber,
  sheetFieldNumericValue,
} from '@atlas/core/services/sheetCalc'
import type { SheetField } from '@atlas/core/types'

/**
 * 1.0.21 — Fase 5 item 34: UM motor de conta só (calcEngine) para a
 * planilha (=SOMA(A1:A3)) e para o campo calculado da ficha
 * (10 + Destreza). Este arquivo captura o comportamento das DUAS
 * sintaxes como ele era antes da junção — valores, precedência,
 * funções, referências, nomes, vazio/texto e erros (código incluído) —
 * e prova que continua idêntico depois. Nada do que a pessoa já
 * escreveu pode mudar de resultado.
 */

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const read = (rel: string) => readFileSync(join(root, rel), 'utf8').replace(/\r\n/g, '\n')

/* ---------------- planilha ---------------- */

const CELLS: Record<string, string> = {
  A1: '2',
  A2: '3',
  A3: '',
  A4: 'texto',
  B1: '1,5',
  C1: '1e3',
}
const sheet = (formula: string, cells: Record<string, string> = CELLS): CellResult =>
  evaluateSheet({ ...cells, Z9: formula }).Z9
const sheetValue = (formula: string, cells?: Record<string, string>) => {
  const r = sheet(formula, cells)
  if (!r.ok) throw new Error(`${formula} deu erro: ${r.error}`)
  return r.value
}
const sheetError = (formula: string, cells?: Record<string, string>) => {
  const r = sheet(formula, cells)
  if (r.ok) throw new Error(`${formula} devia dar erro, deu ${JSON.stringify(r.value)}`)
  return r.error.split(':')[0]
}

describe('1.0.21 — equivalência da planilha (=...)', () => {
  it('valores e precedência', () => {
    const cases: [string, number][] = [
      ['=2+3*4', 14],
      ['=(2+3)*4', 20],
      ['=10-3-2', 5],
      ['=100/10/2', 5],
      ['=-3+1', -2],
      ['=--3', 3],
      ['=+5', 5],
      ['=2*-3', -6],
      ['=10/4', 2.5],
      ['=1,5*2', 3],
      ['=1.5*2', 3],
      ['=.5+.5', 1],
      ['=1/3', 1 / 3],
    ]
    for (const [formula, expected] of cases) expect(sheetValue(formula), formula).toBe(expected)
  })

  it('referências de célula e intervalo', () => {
    expect(sheetValue('=A1+A2')).toBe(5)
    expect(sheetValue('=a1+a2')).toBe(5)
    expect(sheetValue('=SOMA(A1:A2)')).toBe(5)
    expect(sheetValue('=SOMA(A2:A1)')).toBe(5)
    expect(sheetValue('=SOMA(A1:B1)')).toBe(3.5)
    expect(sheetValue('=SOMA(A1:A2;10)')).toBe(15)
    expect(sheetValue('=B1*2')).toBe(3)
    // Célula que não existe vale vazia: em conta fica em branco.
    expect(sheetValue('=Q7+1')).toBe('')
    expect(sheetValue('=SOMA(Q7;A1)')).toBe(2)
  })

  it('funções pt (com e sem acento) e literais', () => {
    expect(sheetValue('=MÉDIA(A1:A3)')).toBe(2.5)
    expect(sheetValue('=MEDIA(A1;A2)')).toBe(2.5)
    expect(sheetValue('=MÁXIMO(A1;A2;10)')).toBe(10)
    expect(sheetValue('=MAXIMO(A1;A2)')).toBe(3)
    expect(sheetValue('=MÍNIMO(A1;A2)')).toBe(2)
    expect(sheetValue('=MINIMO(A1;A2)')).toBe(2)
    expect(sheetValue('=SOMA()')).toBe(0)
    expect(sheetValue('=CONT.NÚM(A1:A4)')).toBe(2)
    expect(sheetValue('=CONT.NUM(A1)')).toBe(1)
    expect(sheetValue('=CONT.VALORES(A1:A4)')).toBe(3)
    expect(sheetValue('=SE(A1>1;"alto";"baixo")')).toBe('alto')
    expect(sheetValue('=SE(A1>10;"alto";"baixo")')).toBe('baixo')
    expect(sheetValue('=SE(VERDADEIRO;1;1/0)')).toBe(1)
    expect(sheetValue('=SE(FALSO;1/0;2)')).toBe(2)
    expect(sheetValue('=E(VERDADEIRO;1)')).toBe(true)
    expect(sheetValue('=E(FALSO;1/0)')).toBe(false)
    expect(sheetValue('=OU(VERDADEIRO;1/0)')).toBe(true)
    expect(sheetValue('=OU(FALSO;0)')).toBe(false)
    expect(sheetValue('=NÃO(FALSO)')).toBe(true)
    expect(sheetValue('=NAO(VERDADEIRO)')).toBe(false)
    expect(sheetValue('=CONCATENAR("a";A1;"b")')).toBe('a2b')
    expect(sheetValue('="a"&A1&VERDADEIRO')).toBe('a2VERDADEIRO')
    expect(sheetValue('=ARRED(2,567;2)')).toBe(2.57)
    expect(sheetValue('=ARRED(2.5;0)')).toBe(3)
    expect(sheetValue('=ABS(-3)')).toBe(3)
    expect(sheetValue('=INT(-1,5)')).toBe(-2)
    expect(sheetValue('=ARRED.PARA.BAIXO(2,9)')).toBe(2)
    expect(sheetValue('=ARRED.PARA.BAIXO(-2,1)')).toBe(-2)
    expect(sheetValue('=ARRED.PARA.BAIXO(2,567;2)')).toBe(2.56)
    expect(sheetValue('=ARRED.PARA.CIMA(2,1)')).toBe(3)
    expect(sheetValue('=ARRED.PARA.CIMA(-2,1)')).toBe(-3)
    // Inglês NÃO é função da planilha (quem traduz é a importação Excel).
    expect(sheetError('=SUM(A1:A2)')).toBe('formula-unknown-function')
  })

  it('comparações', () => {
    expect(sheetValue('=A1=A2')).toBe(false)
    expect(sheetValue('=A1<>A2')).toBe(true)
    expect(sheetValue('=A1<10')).toBe(true)
    expect(sheetValue('=A2>=3')).toBe(true)
    expect(sheetValue('="10">"2"')).toBe(true)
    expect(sheetValue('="a"<"b"')).toBe(true)
    expect(sheetValue('=VERDADEIRO=1')).toBe(true)
    expect(sheetValue('=VERDADEIRO=FALSO')).toBe(false)
  })

  it('célula vazia propaga em branco; texto e tipos', () => {
    expect(sheetValue('=A3+1')).toBe('')
    expect(sheetValue('=A3=0')).toBe('')
    expect(sheetValue('=SE(A3;1;2)')).toBe('')
    expect(sheetValue('=E(A3;VERDADEIRO)')).toBe('')
    expect(sheetValue('=ABS(A3)')).toBe('')
    expect(sheetValue('=ARRED(A3;0)')).toBe('')
    expect(sheetValue('=INT(A3)')).toBe('')
    expect(sheetValue('="x"&A3')).toBe('x')
    expect(sheetValue('=SOMA(A3)')).toBe(0)
    expect(sheetError('=MÉDIA(A3)')).toBe('formula-empty')
    expect(sheetError('=MÁXIMO()')).toBe('formula-empty')
    expect(sheetError('=A4+1')).toBe('formula-type')
    expect(sheetError('=SOMA(A4)')).toBe('formula-type')
    expect(sheetValue('=SOMA("5";1)')).toBe(6)
    expect(sheetValue('="5"+1')).toBe(6)
    expect(sheetValue('=VERDADEIRO+1')).toBe(2)
    // Texto "1e3" na célula não vira número sozinho, mas em conta vale 1000.
    expect(evaluateSheet(CELLS).C1).toEqual({ ok: true, value: '1e3' })
    expect(sheetValue('=C1+1')).toBe(1001)
    expect(evaluateSheet(CELLS).B1).toEqual({ ok: true, value: 1.5 })
    expect(evaluateSheet({ A1: '-2' }).A1).toEqual({ ok: true, value: -2 })
  })

  it('erros com o mesmo código de antes', () => {
    expect(sheetError('=1/0')).toBe('formula-div-zero')
    expect(sheetError('=0/0')).toBe('formula-div-zero')
    expect(sheetError('=SOMA(')).toBe('formula-syntax')
    expect(sheetError('=FOO(1)')).toBe('formula-unknown-function')
    // Argumento é avaliado antes de a função desconhecida ser recusada.
    expect(sheetError('=FOO(1/0)')).toBe('formula-div-zero')
    expect(sheetError('=SE(1)')).toBe('formula-args')
    expect(sheetError('=SE(1;2;3;4)')).toBe('formula-args')
    expect(sheetError('=ABS(1;2)')).toBe('formula-args')
    expect(sheetError('=ARRED(1)')).toBe('formula-args')
    expect(sheetError('=A1:A2')).toBe('formula-ref')
    expect(sheetError('=SOMA(A1:ZZ1000)')).toBe('formula-ref')
    expect(sheetError('=ABC1')).toBe('formula-syntax')
    expect(sheetError('=A1+')).toBe('formula-syntax')
    expect(sheetError('=1,2,3')).toBe('formula-syntax')
    expect(sheetError('=1.2.3')).toBe('formula-syntax')
    const empty = evaluateFormula('=', () => ({ ok: true, value: '' }))
    expect(empty.ok).toBe(false)
    if (!empty.ok) expect(empty.error).toBe('formula-syntax: sintaxe da fórmula inválida')
    const div = sheet('=1/0')
    if (!div.ok) expect(div.error).toBe('formula-div-zero: divisão por zero')
  })

  it('referência circular e exibição', () => {
    const cycle = evaluateSheet({ A1: '=B1+1', B1: '=A1+1' })
    for (const ref of ['A1', 'B1']) {
      const r = cycle[ref]
      expect(r.ok).toBe(false)
      if (!r.ok) expect(r.error.startsWith('formula-circular: ')).toBe(true)
    }
    const self = evaluateSheet({ A1: '=A1+1' })
    expect(self.A1.ok).toBe(false)
    expect(displayCellValue({ ok: true, value: 2.5 }, '=5/2')).toBe('2,5')
    expect(displayCellValue({ ok: true, value: true }, '=VERDADEIRO')).toBe('VERDADEIRO')
    expect(displayCellValue({ ok: false, error: 'x' }, '=1/0')).toBe('#ERRO')
    expect(isValidFormula('=SOMA(A1:A3)')).toBe(true)
    expect(isValidFormula('=FOO(1)')).toBe(true)
    expect(isValidFormula('=SOMA(')).toBe(false)
    expect(isValidFormula('')).toBe(false)
    expect(parseCellRef('ZZ1000')).toEqual({ col: 701, row: 999 })
    expect(parseCellRef('ZZ1001')).toBeNull()
    expect(parseCellRef('A0')).toBeNull()
    expect(cellRefName(701, 999)).toBe('ZZ1000')
    expect(expandRange('B2:A1')).toEqual(['A1', 'A2', 'B1', 'B2'])
  })
})

/* ---------------- ficha (campo calculado) ---------------- */

const FIELDS: SheetField[] = [
  { id: 'des', label: 'Destreza', kind: 'number', value: '3' },
  { id: 'arm', label: 'Armadura', kind: 'number', value: '2' },
  { id: 'pv', label: 'PV', kind: 'resource', value: '12', max: 20 },
  { id: 'bonus', label: 'Bônus de ataque', kind: 'number', value: '5' },
  { id: 'def', label: 'Defesa', kind: 'calculated', value: '', formula: '10 + Destreza' },
  { id: 'vazio', label: 'Vazio', kind: 'number', value: '' },
  { id: 'texto', label: 'Texto', kind: 'text', value: 'abc' },
  { id: 'numtexto', label: 'NumeroTexto', kind: 'text', value: '7' },
  { id: 'bol', label: 'Bolinhas', kind: 'dots', value: '3', dots: 5 },
  { id: 'cai', label: 'Caixinhas', kind: 'uses', value: '', uses: 4 },
  { id: 'vivo', label: 'Vivo', kind: 'checkbox', value: 'true' },
  { id: 'morto', label: 'Morto', kind: 'checkbox', value: 'false' },
  { id: 'soma', label: 'Soma', kind: 'number', value: '4' },
  { id: 'pvmax', label: 'PV Máximo', kind: 'number', value: '20' },
]
const calc = (formula: string, fields: SheetField[] = FIELDS) => evaluateSheetFormula(formula, fields)

describe('1.0.21 — equivalência da ficha (campo calculado)', () => {
  it('valores e precedência', () => {
    const cases: [string, number][] = [
      ['10 + Destreza', 13],
      ['2 + 3 * 4', 14],
      ['(2 + 3) * 4', 20],
      ['10 - 3 - 2', 5],
      ['100 / 10 / 2', 5],
      ['-Destreza', -3],
      ['--3', 3],
      ['+5', 5],
      ['2 * -3', -6],
      ['Destreza × 2 − 1', 5],
      ['PV ÷ 3', 4],
      ['1,5 + Destreza', 4.5],
      ['1.5 * 2', 3],
      [',5 + 1', 1.5],
      ['.5 + 1', 1.5],
      ['=10 + Destreza', 13],
      ['  10 + Destreza  ', 13],
      ['1 / 3', 0.3333],
      ['2 / 3', 0.6667],
    ]
    for (const [formula, expected] of cases) {
      const r = calc(formula)
      expect(r.error, formula).toBeNull()
      expect(r.value, formula).toBe(expected)
    }
  })

  it('nomes de campo: colchetes, acento, caixa, compacto, calculado dentro de calculado', () => {
    expect(calc('[Bônus de ataque] + 1').value).toBe(6)
    expect(calc('[bonus de ataque] + 1').value).toBe(6)
    expect(calc('bonusdeataque + 1').value).toBe(6)
    expect(calc('DESTREZA + 1').value).toBe(4)
    expect(calc('Defesa + 5').value).toBe(18)
    expect(calc('PVMáximo').value).toBe(20)
    expect(calc('[PV Maximo]').value).toBe(20)
    // Campo chamado "Soma" solto vale o campo; com parênteses é a função.
    expect(calc('Soma').value).toBe(4)
    expect(calc('SOMA(Destreza; Armadura)').value).toBe(5)
    // Nome repetido: vale o primeiro campo.
    const dup: SheetField[] = [
      { id: 'a', label: 'Destreza', kind: 'number', value: '3' },
      { id: 'b', label: 'Destreza', kind: 'number', value: '99' },
    ]
    expect(calc('Destreza', dup).value).toBe(3)
  })

  it('funções da ficha e valor por tipo de campo', () => {
    expect(calc('MÍNIMO(PV; 10)').value).toBe(10)
    expect(calc('minimo(PV; 10)').value).toBe(10)
    expect(calc('MÁXIMO(Destreza; Armadura)').value).toBe(3)
    expect(calc('MÉDIA(Destreza; Armadura)').value).toBe(2.5)
    expect(calc('media(Destreza; Armadura)').value).toBe(2.5)
    expect(calc('SOMA(1)').value).toBe(1)
    expect(calc('PV').value).toBe(12)
    expect(calc('NumeroTexto + 1').value).toBe(8)
    expect(calc('Bolinhas + 1').value).toBe(4)
    expect(calc('Caixinhas + 1').value).toBe(1)
    expect(calc('Vivo + Morto').value).toBe(1)
    expect(sheetFieldNumericValue(FIELDS[4], FIELDS)).toBe(13)
    expect(parseSheetNumber('1,5')).toBe(1.5)
    expect(parseSheetNumber('')).toBeNull()
    expect(parseSheetNumber('abc')).toBeNull()
    expect(parseSheetNumber(' 7 ')).toBe(7)
    expect(parseSheetNumber('-2')).toBe(-2)
    expect(parseSheetNumber('1e3')).toBe(1000)
    expect(formatSheetNumber(15)).toBe('15')
    expect(formatSheetNumber(4.5)).toBe('4,5')
    expect(formatSheetNumber(2.567)).toBe('2,57')
    expect(normalizeSheetFieldName('Bônus  de Ataque')).toBe('bonus de ataque')
  })

  it('erros com o mesmo código de antes', () => {
    expect(calc('10 + Carisma').error).toBe('formula-campo')
    expect(calc('Vazio + 1').error).toBe('formula-campo')
    expect(calc('Texto + 1').error).toBe('formula-campo')
    expect(calc('10 / 0').error).toBe('formula-divisao')
    expect(calc('10 / (2 - 2)').error).toBe('formula-divisao')
    expect(calc('10 +').error).toBe('formula-sintaxe')
    expect(calc('')).toEqual({ value: null, error: null })
    expect(calc('   ')).toEqual({ value: null, error: null })
    expect(calc('SOMA()').error).toBe('formula-sintaxe')
    expect(calc('FOO(1)').error).toBe('formula-campo')
    expect(calc('Destreza(1)').error).toBe('formula-sintaxe')
    expect(calc('10 20').error).toBe('formula-sintaxe')
    // "x" não multiplica: é nome de campo (comportamento de sempre).
    expect(calc('2x3').error).toBe('formula-sintaxe')
    expect(calc('2 x 3').error).toBe('formula-sintaxe')
    // Ciclo e calculado quebrado viram formula-ciclo para quem depende.
    const cycle: SheetField[] = [
      { id: 'a', label: 'A', kind: 'calculated', value: '', formula: 'B + 1' },
      { id: 'b', label: 'B', kind: 'calculated', value: '', formula: 'A + 1' },
    ]
    expect(calc('A + 1', cycle).error).toBe('formula-ciclo')
    const self: SheetField[] = [{ id: 'd', label: 'Defesa', kind: 'calculated', value: '', formula: 'Defesa + 1' }]
    expect(calc('Defesa + 1', self).error).toBe('formula-ciclo')
    const broken: SheetField[] = [
      { id: 'x', label: 'Xis', kind: 'calculated', value: '', formula: '10 / 0' },
      { id: 'y', label: 'Ypsilon', kind: 'calculated', value: '', formula: 'Carisma' },
    ]
    expect(calc('Xis + 1', broken).error).toBe('formula-ciclo')
    expect(calc('Ypsilon + 1', broken).error).toBe('formula-ciclo')
    // Conta com dois problemas: o erro explicado é o último encontrado,
    // como sempre foi (a conta antiga seguia avaliando até o fim).
    expect(calc('Carisma + 10 / 0').error).toBe('formula-divisao')
    expect(calc('10 / 0 + Carisma').error).toBe('formula-campo')
    expect(calc('SOMA(Carisma; 10 / 0)').error).toBe('formula-divisao')
    expect(calc('10 / 0 * Carisma').error).toBe('formula-divisao')
    expect(calc('(10 / 0) + Carisma').error).toBe('formula-campo')
    expect(calc('10 / Carisma').error).toBe('formula-divisao')
    expect(calc('Carisma Carisma').error).toBe('formula-campo')
    expect(calc('(10 / 0) + 1').error).toBe('formula-divisao')
    expect(calc('SOMA(10 / 0; Carisma)').error).toBe('formula-campo')
    expect(calc('10 / 0 * Carisma + Destreza').error).toBe('formula-divisao')
    expect(calc('2 + 10 / 0 + Carisma').error).toBe('formula-campo')
  })
})

describe('1.0.21 — as duas sintaxes, um motor só', () => {
  it('a mesma conta dá o mesmo número nas duas sintaxes', () => {
    const pairs: [string, string][] = [
      ['=2+3*4', '2 + 3 * 4'],
      ['=(2+3)*4', '(2 + 3) * 4'],
      ['=10-3-2', '10 - 3 - 2'],
      ['=100/10/2', '100 / 10 / 2'],
      ['=SOMA(A1;A2)', 'SOMA(Destreza; Armadura)'],
      ['=MÉDIA(A1;A2)', 'MÉDIA(Destreza; Armadura)'],
      ['=MÍNIMO(A1;A2)', 'MÍNIMO(Destreza; Armadura)'],
      ['=MÁXIMO(A1;A2)', 'MÁXIMO(Destreza; Armadura)'],
      ['=A1+A2', 'Destreza + Armadura'],
      ['=1,5+A2', '1,5 + Destreza'],
    ]
    for (const [planilha, ficha] of pairs) {
      expect(sheetValue(planilha), planilha).toBe(calc(ficha).value)
    }
    // Divisão por zero é erro explicado nas duas (código de cada uma).
    expect(sheetError('=1/0')).toBe('formula-div-zero')
    expect(calc('1 / 0').error).toBe('formula-divisao')
  })

  it('o motor mora num lugar só; formula e sheetCalc são adaptadores', () => {
    expect(existsSync(join(root, 'packages/core/src/services/calcEngine.ts'))).toBe(true)
    const formula = read('packages/core/src/services/formula.ts')
    const sheetCalc = read('packages/core/src/services/sheetCalc.ts')
    expect(formula).toContain("from './calcEngine'")
    expect(sheetCalc).toContain("from './calcEngine'")
    // Nenhum dos dois guarda tokenizador/parser/avaliador próprio.
    expect(formula).not.toContain('class Parser')
    expect(formula).not.toContain('function tokenize')
    expect(sheetCalc).not.toContain('function parseExpression')
    expect(sheetCalc).not.toContain('function tokenize')
  })

  it('versão 1.0.21 nos campos do app', () => {
    expect(JSON.parse(read('package.json')).version).toBe('1.0.41')
    const lock = JSON.parse(read('package-lock.json'))
    expect(lock.version).toBe('1.0.41')
    expect(lock.packages[''].version).toBe('1.0.41')
    expect(read('README.md')).toContain('Versão atual: **1.0.41**')
    expect(read('README.md')).toContain('Current version: **1.0.41**')
    expect(read('CHANGELOG.md')).toContain('## 1.0.21')
    expect(existsSync(join(root, 'apps/desktop/package.json'))).toBe(false)
  })
})
