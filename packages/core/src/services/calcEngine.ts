/**
 * Motor de conta ÚNICO do Atlas (Fase 5, item 34 — 1.0.21).
 *
 * Antes eram duas calculadoras separadas: a da planilha
 * (`=SOMA(A1:A3)`, em formula.ts) e a do campo calculado da ficha
 * (`10 + Destreza`, `[Bônus de ataque]`, em sheetCalc.ts). Agora as
 * duas são só SINTAXES (dialetos) deste motor: um tokenizador, um
 * parser (mesma precedência: comparação > soma/subtração > multiplicação/
 * divisão > unário) e um avaliador só. formula.ts e sheetCalc.ts viraram
 * adaptadores finos: traduzem a entrada, dizem ao motor quem resolve
 * cada nome (célula ou campo) e traduzem o resultado/erro de volta.
 *
 * O que cada dialeto mantém, porque é o que a pessoa já escreveu:
 * - Planilha: referências A1 e intervalos A1:A5, texto entre aspas,
 *   VERDADEIRO/FALSO, comparações, & (concatenar), funções em português
 *   (SOMA, MÉDIA, SE, E, OU, NÃO, ARRED…), célula vazia propagando em
 *   branco e erro no formato `codigo: mensagem` (códigos em
 *   locales/errors.ts, `errors.formula-*`).
 * - Ficha: nome de campo solto ou entre colchetes (sem acento/caixa),
 *   sinais × ÷ −, só número no resultado, funções MÍNIMO/MÁXIMO/MÉDIA/
 *   SOMA e os códigos de erro próprios (formula-campo, formula-sintaxe,
 *   formula-ciclo, formula-divisao). Conta com dois problemas explica o
 *   ÚLTIMO erro encontrado, como a calculadora antiga fazia ao seguir
 *   avaliando até o fim; divisão por zero encerra o termo (o que vem
 *   depois de um `*`/`/` no mesmo termo não é avaliado).
 *
 * A equivalência das duas sintaxes com o comportamento anterior está
 * provada em __tests__/v121.test.ts.
 */

export type CalcValue = number | string | boolean

export type CalcResult =
  | { ok: true; value: CalcValue }
  | { ok: false; error: string }

/** Erro no formato `codigo: mensagem em português` (ver locales/errors.ts). */
export function calcError(code: string, message: string): CalcResult {
  return { ok: false, error: `${code}: ${message}` }
}

/** Dialeto de sintaxe: planilha (`=SOMA(A1:A3)`) ou ficha (`10 + Destreza`). */
export type CalcDialect = 'spreadsheet' | 'field'

/** Nome comparável da ficha: sem acento, minúsculo, espaços colapsados. */
export function normalizeCalcName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

/* ---------------- referências de célula (dialeto planilha) ---------------- */

/** Colunas de A até ZZ (702 colunas). */
export const SHEET_MAX_COL = 702
/** Linhas de 1 até 1000. */
export const SHEET_MAX_ROW = 1000

/** "A1" -> { col: 0, row: 0 } (0-based). Null quando a referência é inválida. */
export function parseCellRef(ref: string): { col: number; row: number } | null {
  const m = /^([A-Za-z]{1,2})([0-9]{1,4})$/.exec(ref.trim())
  if (!m) return null
  const letters = m[1].toUpperCase()
  let col = 0
  for (const ch of letters) col = col * 26 + (ch.charCodeAt(0) - 64)
  col -= 1
  const row = parseInt(m[2], 10) - 1
  if (col < 0 || col >= SHEET_MAX_COL || row < 0 || row >= SHEET_MAX_ROW) return null
  return { col, row }
}

/** { col, row } (0-based) -> "A1". */
export function cellRefName(col: number, row: number): string {
  let n = col + 1
  let letters = ''
  while (n > 0) {
    const rem = (n - 1) % 26
    letters = String.fromCharCode(65 + rem) + letters
    n = Math.floor((n - 1) / 26)
  }
  return `${letters}${row + 1}`
}

/** Uma referência ("A1") ou um intervalo ("A1:A5") é válido? */
export function isValidCellRef(ref: string): boolean {
  return parseCellRef(ref) !== null
}

/** Expande "A1:A5" (ou "A1" sozinho) para a lista de referências. */
export function expandRange(range: string): string[] | null {
  const parts = range.split(':')
  if (parts.length === 1) {
    const single = parseCellRef(parts[0])
    return single ? [cellRefName(single.col, single.row)] : null
  }
  if (parts.length !== 2) return null
  const a = parseCellRef(parts[0])
  const b = parseCellRef(parts[1])
  if (!a || !b) return null
  const refs: string[] = []
  const col0 = Math.min(a.col, b.col)
  const col1 = Math.max(a.col, b.col)
  const row0 = Math.min(a.row, b.row)
  const row1 = Math.max(a.row, b.row)
  if ((col1 - col0 + 1) * (row1 - row0 + 1) > 10000) return null
  for (let c = col0; c <= col1; c++) {
    for (let r = row0; r <= row1; r++) refs.push(cellRefName(c, r))
  }
  return refs
}

/* ---------------- tokenização (um tokenizador, dois léxicos) ---------------- */

type Token =
  | { kind: 'num'; value: number }
  | { kind: 'str'; value: string }
  | { kind: 'ref'; value: string }
  | { kind: 'name'; value: string }
  | { kind: 'ident'; value: string }
  | { kind: 'op'; value: string }
  | { kind: 'lparen' }
  | { kind: 'rparen' }
  | { kind: 'semi' }
  | { kind: 'colon' }

function isSpreadsheetIdentChar(ch: string): boolean {
  return /[A-Za-zÀ-ÖØ-öø-ÿ_]/.test(ch)
}

function tokenizeCalc(input: string, dialect: CalcDialect): Token[] | null {
  const tokens: Token[] = []
  let i = 0
  while (i < input.length) {
    const ch = input[i]
    if (/\s/.test(ch)) {
      i++
      continue
    }
    if (dialect === 'spreadsheet' && ch === '"') {
      const end = input.indexOf('"', i + 1)
      if (end === -1) return null
      tokens.push({ kind: 'str', value: input.slice(i + 1, end) })
      i = end + 1
      continue
    }
    const startsNumber =
      (ch >= '0' && ch <= '9') ||
      ((ch === '.' || (dialect === 'field' && ch === ',')) &&
        i + 1 < input.length &&
        input[i + 1] >= '0' &&
        input[i + 1] <= '9')
    if (startsNumber) {
      let j = i
      if (dialect === 'spreadsheet') {
        // Planilha: consome dígitos, pontos e vírgulas e valida o todo
        // ("1,2,3" e "1.2.3" são sintaxe inválida).
        while (j < input.length && ((input[j] >= '0' && input[j] <= '9') || input[j] === '.' || input[j] === ',')) j++
        const raw = input.slice(i, j).replace(',', '.')
        const value = Number(raw)
        if (!Number.isFinite(value) || raw.split('.').length > 2) return null
        tokens.push({ kind: 'num', value })
      } else {
        // Ficha: um separador decimal só; o segundo já é outro número
        // ("1,5,5" vira 1,5 seguido de ,5 — sintaxe inválida no fim).
        let seenSep = false
        while (j < input.length && (/[0-9]/.test(input[j]) || ((input[j] === ',' || input[j] === '.') && !seenSep))) {
          if (input[j] === ',' || input[j] === '.') seenSep = true
          j++
        }
        const value = Number(input.slice(i, j).replace(',', '.'))
        if (!Number.isFinite(value)) return null
        tokens.push({ kind: 'num', value })
      }
      i = j
      continue
    }
    if (dialect === 'field' && ch === '[') {
      const end = input.indexOf(']', i)
      if (end === -1) return null
      const name = input.slice(i + 1, end).trim()
      if (name === '') return null
      tokens.push({ kind: 'name', value: name })
      i = end + 1
      continue
    }
    if (dialect === 'spreadsheet' && (isSpreadsheetIdentChar(ch) || ch === '.')) {
      let j = i
      while (j < input.length && (isSpreadsheetIdentChar(input[j]) || (input[j] >= '0' && input[j] <= '9') || input[j] === '.')) j++
      const word = input.slice(i, j)
      if (/^[A-Za-z]{1,2}[0-9]{1,4}$/.test(word)) tokens.push({ kind: 'ref', value: word.toUpperCase() })
      else tokens.push({ kind: 'ident', value: word.toUpperCase() })
      i = j
      continue
    }
    if (dialect === 'field' && /[\p{L}_]/u.test(ch)) {
      // Nome de campo de uma palavra. "x" cai aqui (é nome, não sinal de
      // multiplicar) — comportamento de sempre da ficha.
      let j = i
      while (j < input.length && /[\p{L}\p{N}_]/u.test(input[j])) j++
      tokens.push({ kind: 'name', value: input.slice(i, j) })
      i = j
      continue
    }
    if (ch === '(') {
      tokens.push({ kind: 'lparen' })
      i++
      continue
    }
    if (ch === ')') {
      tokens.push({ kind: 'rparen' })
      i++
      continue
    }
    if (ch === ';') {
      tokens.push({ kind: 'semi' })
      i++
      continue
    }
    if (dialect === 'spreadsheet') {
      if (ch === ':') {
        tokens.push({ kind: 'colon' })
        i++
        continue
      }
      const two = input.slice(i, i + 2)
      if (two === '<=' || two === '>=' || two === '<>') {
        tokens.push({ kind: 'op', value: two })
        i += 2
        continue
      }
      if ('+-*/=<>&'.includes(ch)) {
        tokens.push({ kind: 'op', value: ch })
        i++
        continue
      }
      return null
    }
    // Ficha: sinais simples e os desenhos × ÷ −.
    if (ch === '+') tokens.push({ kind: 'op', value: '+' })
    else if (ch === '-' || ch === '−') tokens.push({ kind: 'op', value: '-' })
    else if (ch === '*' || ch === '×') tokens.push({ kind: 'op', value: '*' })
    else if (ch === '/' || ch === '÷') tokens.push({ kind: 'op', value: '/' })
    else return null
    i++
  }
  return tokens
}

/* ---------------- AST e parser (precedência única) ---------------- */

export type CalcExpr =
  | { kind: 'num'; value: number }
  | { kind: 'str'; value: string }
  | { kind: 'bool'; value: boolean }
  | { kind: 'ref'; name: string }
  | { kind: 'name'; name: string }
  | { kind: 'range'; from: string; to: string }
  | { kind: 'call'; name: string; args: CalcExpr[] }
  | { kind: 'paren'; expr: CalcExpr }
  | { kind: 'unary'; op: string; expr: CalcExpr }
  | { kind: 'binary'; op: string; left: CalcExpr; right: CalcExpr }

class CalcParser {
  private pos = 0
  constructor(private readonly tokens: Token[]) {}

  /** Expressão completa; `trailing` = sobrou token depois dela. */
  parse(): { expr: CalcExpr; trailing: boolean } | null {
    const expr = this.parseComparison()
    if (!expr) return null
    return { expr, trailing: this.pos !== this.tokens.length }
  }

  private peek(): Token | undefined {
    return this.tokens[this.pos]
  }

  private parseComparison(): CalcExpr | null {
    let left = this.parseAdditive()
    if (!left) return null
    for (;;) {
      const t = this.peek()
      if (t?.kind === 'op' && ['=', '<>', '>', '<', '>=', '<='].includes(t.value)) {
        this.pos++
        const right = this.parseAdditive()
        if (!right) return null
        left = { kind: 'binary', op: t.value, left, right }
      } else {
        return left
      }
    }
  }

  private parseAdditive(): CalcExpr | null {
    let left = this.parseMultiplicative()
    if (!left) return null
    for (;;) {
      const t = this.peek()
      if (t?.kind === 'op' && (t.value === '+' || t.value === '-' || t.value === '&')) {
        this.pos++
        const right = this.parseMultiplicative()
        if (!right) return null
        left = { kind: 'binary', op: t.value, left, right }
      } else {
        return left
      }
    }
  }

  private parseMultiplicative(): CalcExpr | null {
    let left = this.parseUnary()
    if (!left) return null
    for (;;) {
      const t = this.peek()
      if (t?.kind === 'op' && (t.value === '*' || t.value === '/')) {
        this.pos++
        const right = this.parseUnary()
        if (!right) return null
        left = { kind: 'binary', op: t.value, left, right }
      } else {
        return left
      }
    }
  }

  private parseUnary(): CalcExpr | null {
    const t = this.peek()
    if (t?.kind === 'op' && (t.value === '-' || t.value === '+')) {
      this.pos++
      const expr = this.parseUnary()
      if (!expr) return null
      return { kind: 'unary', op: t.value, expr }
    }
    return this.parsePrimary()
  }

  private parseCallArgs(): CalcExpr[] | null {
    // O '(' já foi consumido; consome até o ')'.
    const args: CalcExpr[] = []
    if (this.peek()?.kind !== 'rparen') {
      for (;;) {
        const arg = this.parseComparison()
        if (!arg) return null
        args.push(arg)
        if (this.peek()?.kind === 'semi') {
          this.pos++
          continue
        }
        break
      }
    }
    if (this.peek()?.kind !== 'rparen') return null
    this.pos++
    return args
  }

  private parsePrimary(): CalcExpr | null {
    const t = this.peek()
    if (!t) return null
    if (t.kind === 'num') {
      this.pos++
      return { kind: 'num', value: t.value }
    }
    if (t.kind === 'str') {
      this.pos++
      return { kind: 'str', value: t.value }
    }
    if (t.kind === 'ref') {
      this.pos++
      if (this.peek()?.kind === 'colon') {
        this.pos++
        const to = this.peek()
        if (to?.kind !== 'ref') return null
        this.pos++
        return { kind: 'range', from: t.value, to: to.value }
      }
      return { kind: 'ref', name: t.value }
    }
    if (t.kind === 'name') {
      // Ficha: nome seguido de '(' é chamada — função conhecida ou não,
      // quem decide é o avaliador (nome que não é função volta a ser
      // campo: campo que não existe explica formula-campo).
      this.pos++
      if (this.peek()?.kind === 'lparen') {
        this.pos++
        const args = this.parseCallArgs()
        if (!args) return null
        return { kind: 'call', name: t.value, args }
      }
      return { kind: 'name', name: t.value }
    }
    if (t.kind === 'ident') {
      if (t.value === 'VERDADEIRO') {
        this.pos++
        return { kind: 'bool', value: true }
      }
      if (t.value === 'FALSO') {
        this.pos++
        return { kind: 'bool', value: false }
      }
      if (this.tokens[this.pos + 1]?.kind !== 'lparen') return null
      this.pos += 2
      const args = this.parseCallArgs()
      if (!args) return null
      return { kind: 'call', name: t.value, args }
    }
    if (t.kind === 'lparen') {
      this.pos++
      const expr = this.parseComparison()
      if (!expr) return null
      if (this.peek()?.kind !== 'rparen') return null
      this.pos++
      return { kind: 'paren', expr }
    }
    return null
  }
}

/**
 * Analisa o texto da conta (sem o `=` inicial — quem tira é o adaptador).
 * Null = sintaxe inválida. `trailing` indica token sobrando depois de uma
 * expressão completa: a planilha recusa; a ficha avalia a expressão e só
 * reclama da sobra se a conta em si não já tiver um erro para explicar.
 */
export function parseCalc(input: string, dialect: CalcDialect): { expr: CalcExpr; trailing: boolean } | null {
  const tokens = tokenizeCalc(input, dialect)
  if (!tokens || tokens.length === 0) return null
  return new CalcParser(tokens).parse()
}

/* ---------------- avaliação ---------------- */

export interface CalcContext {
  dialect: CalcDialect
  /**
   * Resolve um nome: na planilha, a referência da célula ("A1"); na ficha,
   * o nome do campo como foi escrito. Erro volta no formato do motor
   * (`codigo: mensagem`) e o adaptador traduz.
   */
  resolveName: (name: string) => CalcResult
}

function toNumber(value: CalcValue): number | null {
  if (typeof value === 'number') return value
  if (typeof value === 'boolean') return value ? 1 : 0
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (trimmed === '') return null
    const n = Number(trimmed.replace(',', '.'))
    return Number.isFinite(n) ? n : null
  }
  return null
}

function toBoolean(value: CalcValue): boolean | null {
  if (typeof value === 'boolean') return value
  if (typeof value === 'number') return value !== 0
  if (typeof value === 'string') {
    const t = value.trim().toUpperCase()
    if (t === 'VERDADEIRO' || t === 'TRUE') return true
    if (t === 'FALSO' || t === 'FALSE') return false
  }
  return null
}

/** Valor como texto de exibição/concatenação (VERDADEIRO/FALSO, número cru). */
export function calcDisplayValue(value: CalcValue): string {
  if (typeof value === 'boolean') return value ? 'VERDADEIRO' : 'FALSO'
  if (typeof value === 'number') return String(value)
  return value
}

/** `true` quando o valor é uma célula vazia (texto vazio). */
function isEmptyValue(value: CalcValue): boolean {
  return typeof value === 'string' && value.trim() === ''
}

/** Arredonda para baixo (em direção a zero) com `casas` decimais. */
function roundDownValue(x: number, casas: number): number {
  const f = 10 ** Math.max(0, Math.floor(casas))
  return (x < 0 ? Math.ceil(x * f) : Math.floor(x * f)) / f
}

/** Arredonda para cima (para longe de zero) com `casas` decimais. */
function roundUpValue(x: number, casas: number): number {
  const f = 10 ** Math.max(0, Math.floor(casas))
  return (x < 0 ? Math.floor(x * f) : Math.ceil(x * f)) / f
}

/** As quatro contas de lista que as duas sintaxes partilham. */
const AGGREGATES: Record<string, (nums: number[]) => number> = {
  SOMA: (nums) => nums.reduce((a, b) => a + b, 0),
  MEDIA: (nums) => nums.reduce((a, b) => a + b, 0) / nums.length,
  MAXIMO: (nums) => Math.max(...nums),
  MINIMO: (nums) => Math.min(...nums),
}

/** Nomes de função da planilha (maiúsculas, com e sem acento onde sempre valeu). */
const SPREADSHEET_AGGREGATES: Record<string, string> = {
  SOMA: 'SOMA',
  'MÉDIA': 'MEDIA',
  MEDIA: 'MEDIA',
  'MÁXIMO': 'MAXIMO',
  MAXIMO: 'MAXIMO',
  'MÍNIMO': 'MINIMO',
  MINIMO: 'MINIMO',
}

/** Nomes de função da ficha (comparados sem acento nem caixa). */
const FIELD_AGGREGATES: Record<string, string> = {
  soma: 'SOMA',
  media: 'MEDIA',
  maximo: 'MAXIMO',
  minimo: 'MINIMO',
}

/**
 * Resultado interno da avaliação. `aborted` só existe na ficha: divisão
 * por zero encerra o termo, e o resto dele não é avaliado (ver cabeçalho).
 */
interface EvalOut {
  result: CalcResult
  /**
   * 'term' = a divisão por zero foi neste termo e ele fechou (a conta
   * continua depois de um +/-, como na calculadora antiga); 'chain' =
   * sobrou fator de * ou / sem avaliar e o resto da conta não anda.
   */
  aborted?: 'term' | 'chain'
}

const out = (result: CalcResult): EvalOut => ({ result })
const okOut = (value: CalcValue): EvalOut => ({ result: { ok: true, value } })

/** Valores de um intervalo: só entram os valores que existem. Devolve o erro da célula que falhou. */
function rangeValues(expr: CalcExpr, ctx: CalcContext): CalcValue[] | CalcResult {
  if (expr.kind === 'range') {
    const refs = expandRange(`${expr.from}:${expr.to}`)
    if (!refs) return calcError('formula-ref', 'referência de célula inválida')
    const values: CalcValue[] = []
    for (const ref of refs) {
      const r = ctx.resolveName(ref)
      if (!r.ok) return r
      values.push(r.value)
    }
    return values
  }
  return calcError('formula-ref', 'referência de célula inválida')
}

/** Argumentos de função da planilha: intervalo vira vários valores; célula vazia é ignorada. */
function flattenArgs(args: CalcExpr[], ctx: CalcContext): CalcValue[] | CalcResult {
  const values: CalcValue[] = []
  for (const arg of args) {
    if (arg.kind === 'range') {
      const range = rangeValues(arg, ctx)
      if (!Array.isArray(range)) return range
      values.push(...range.filter((v) => !isEmptyValue(v)))
    } else {
      const r = evalExpr(arg, ctx).result
      if (!r.ok) return r
      if (!isEmptyValue(r.value)) values.push(r.value)
    }
  }
  return values
}

function numbersOf(values: CalcValue[]): number[] | null {
  const nums: number[] = []
  for (const v of values) {
    const n = toNumber(v)
    if (n === null) return null
    nums.push(n)
  }
  return nums
}

function callSpreadsheetFunction(name: string, args: CalcExpr[], ctx: CalcContext): CalcResult {
  // SE, E, OU e NÃO avaliam os argumentos sob demanda (lazy): o ramo que
  // não foi escolhido no SE não pode dar erro — `=SE(VERDADEIRO;1;1/0)`
  // vale 1, não #ERRO.
  switch (name) {
    case 'SE': {
      if (args.length !== 3) return calcError('formula-args', 'número de argumentos errado')
      const cond = evalExpr(args[0], ctx).result
      if (!cond.ok) return cond
      // Condição vazia não é nem verdadeira nem falsa — fica em branco.
      if (isEmptyValue(cond.value)) return { ok: true, value: '' }
      const b = toBoolean(cond.value)
      if (b === null) return calcError('formula-type', 'tipo de valor errado para a fórmula')
      return evalExpr(args[b ? 1 : 2], ctx).result
    }
    case 'E': {
      if (args.length === 0) return calcError('formula-args', 'número de argumentos errado')
      for (const arg of args) {
        const r = evalExpr(arg, ctx).result
        if (!r.ok) return r
        if (isEmptyValue(r.value)) return { ok: true, value: '' }
        const b = toBoolean(r.value)
        if (b === null) return calcError('formula-type', 'tipo de valor errado para a fórmula')
        if (!b) return { ok: true, value: false }
      }
      return { ok: true, value: true }
    }
    case 'OU': {
      if (args.length === 0) return calcError('formula-args', 'número de argumentos errado')
      for (const arg of args) {
        const r = evalExpr(arg, ctx).result
        if (!r.ok) return r
        if (isEmptyValue(r.value)) return { ok: true, value: '' }
        const b = toBoolean(r.value)
        if (b === null) return calcError('formula-type', 'tipo de valor errado para a fórmula')
        if (b) return { ok: true, value: true }
      }
      return { ok: true, value: false }
    }
    case 'NÃO':
    case 'NAO': {
      if (args.length !== 1) return calcError('formula-args', 'número de argumentos errado')
      const r = evalExpr(args[0], ctx).result
      if (!r.ok) return r
      if (isEmptyValue(r.value)) return { ok: true, value: '' }
      const b = toBoolean(r.value)
      if (b === null) return calcError('formula-type', 'tipo de valor errado para a fórmula')
      return { ok: true, value: !b }
    }
    case 'ARRED.PARA.BAIXO':
    case 'ARRED.PARA.CIMA': {
      // ROUNDDOWN/ROUNDUP do Excel: 1 ou 2 argumentos (casas decimais,
      // padrão 0). Valor vazio fica em branco, não 0.
      if (args.length < 1 || args.length > 2) return calcError('formula-args', 'número de argumentos errado')
      const x = evalExpr(args[0], ctx).result
      if (!x.ok) return x
      if (isEmptyValue(x.value)) return { ok: true, value: '' }
      const xn = toNumber(x.value)
      if (xn === null) return calcError('formula-type', 'tipo de valor errado para a fórmula')
      let casas = 0
      if (args.length === 2) {
        const c = evalExpr(args[1], ctx).result
        if (!c.ok) return c
        if (isEmptyValue(c.value)) return { ok: true, value: '' }
        const cn = toNumber(c.value)
        if (cn === null) return calcError('formula-type', 'tipo de valor errado para a fórmula')
        casas = cn
      }
      return { ok: true, value: name === 'ARRED.PARA.BAIXO' ? roundDownValue(xn, casas) : roundUpValue(xn, casas) }
    }
    case 'INT': {
      if (args.length !== 1) return calcError('formula-args', 'número de argumentos errado')
      const r = evalExpr(args[0], ctx).result
      if (!r.ok) return r
      if (isEmptyValue(r.value)) return { ok: true, value: '' }
      const n = toNumber(r.value)
      if (n === null) return calcError('formula-type', 'tipo de valor errado para a fórmula')
      return { ok: true, value: Math.floor(n) }
    }
    default:
      break
  }
  const flat = flattenArgs(args, ctx)
  if (!Array.isArray(flat)) return flat
  const aggregate = SPREADSHEET_AGGREGATES[name]
  if (aggregate) {
    const nums = numbersOf(flat)
    if (nums === null) return calcError('formula-type', 'tipo de valor errado para a fórmula')
    // SOMA sem valores é 0; as outras precisam de pelo menos um.
    if (aggregate !== 'SOMA' && nums.length === 0) return calcError('formula-empty', 'sem valores para calcular')
    return { ok: true, value: AGGREGATES[aggregate](nums) }
  }
  switch (name) {
    case 'CONT.NÚM':
    case 'CONT.NUM': {
      let n = 0
      for (const v of flat) if (toNumber(v) !== null) n++
      return { ok: true, value: n }
    }
    case 'CONT.VALORES': {
      let n = 0
      for (const v of flat) if (!(typeof v === 'string' && v.trim() === '')) n++
      return { ok: true, value: n }
    }
    case 'CONCATENAR': {
      return { ok: true, value: flat.map(calcDisplayValue).join('') }
    }
    case 'ARRED': {
      if (args.length !== 2) return calcError('formula-args', 'número de argumentos errado')
      const x = evalExpr(args[0], ctx).result
      const casas = evalExpr(args[1], ctx).result
      if (!x.ok) return x
      if (!casas.ok) return casas
      if (isEmptyValue(x.value) || isEmptyValue(casas.value)) return { ok: true, value: '' }
      const xn = toNumber(x.value)
      const cn = toNumber(casas.value)
      if (xn === null || cn === null) return calcError('formula-type', 'tipo de valor errado para a fórmula')
      const f = 10 ** Math.max(0, Math.floor(cn))
      return { ok: true, value: Math.round(xn * f) / f }
    }
    case 'ABS': {
      if (args.length !== 1) return calcError('formula-args', 'número de argumentos errado')
      const r = evalExpr(args[0], ctx).result
      if (!r.ok) return r
      if (isEmptyValue(r.value)) return { ok: true, value: '' }
      const n = toNumber(r.value)
      if (n === null) return calcError('formula-type', 'tipo de valor errado para a fórmula')
      return { ok: true, value: Math.abs(n) }
    }
    default:
      return calcError('formula-unknown-function', 'função desconhecida')
  }
}

/**
 * Chamada na ficha: MÍNIMO/MÁXIMO/MÉDIA/SOMA são função; outro nome com
 * parênteses volta a ser campo (não existe = formula-campo; existe =
 * sintaxe, porque campo não se chama com parênteses).
 */
function callFieldFunction(name: string, args: CalcExpr[], ctx: CalcContext): EvalOut {
  const aggregate = FIELD_AGGREGATES[normalizeCalcName(name)]
  if (!aggregate) {
    const field = ctx.resolveName(name)
    if (!field.ok) return out(field)
    return out(calcError('formula-sintaxe', 'conta incompleta ou com sinal estranho'))
  }
  if (args.length === 0) return out(calcError('formula-sintaxe', 'conta incompleta ou com sinal estranho'))
  const nums: number[] = []
  let error: CalcResult | null = null
  for (const arg of args) {
    const r = evalExpr(arg, ctx)
    if (r.aborted === 'chain') {
      // Sobrou fator sem avaliar dentro do argumento: conta incompleta.
      error = calcError('formula-sintaxe', 'conta incompleta ou com sinal estranho')
      nums.push(0)
      continue
    }
    if (!r.result.ok) {
      error = r.result
      nums.push(0)
    } else {
      nums.push(toNumber(r.result.value) ?? 0)
    }
  }
  if (error) return out(error)
  return okOut(AGGREGATES[aggregate](nums))
}

function evalBinary(expr: Extract<CalcExpr, { kind: 'binary' }>, ctx: CalcContext): EvalOut {
  const field = ctx.dialect === 'field'
  const left = evalExpr(expr.left, ctx)
  // Ficha: cadeia encerrada por divisão por zero não avalia o resto;
  // termo que fechou na divisão só pula o próximo fator de * ou / —
  // depois de um + ou - a conta continua (e o erro pode ser trocado).
  if (field && left.aborted === 'chain') return left
  if (field && left.aborted === 'term' && (expr.op === '*' || expr.op === '/')) {
    return { result: left.result, aborted: 'chain' }
  }
  const right = evalExpr(expr.right, ctx)
  if (field) {
    // A conta antiga seguia avaliando e explicava o último erro; valor
    // de lado com erro entra como 0 para a conta continuar.
    const ln = left.result.ok ? (toNumber(left.result.value) ?? 0) : 0
    const rn = right.result.ok ? (toNumber(right.result.value) ?? 0) : 0
    if (expr.op === '/' && rn === 0) {
      return { result: calcError('formula-divisao', 'divisão por zero'), aborted: 'term' }
    }
    const error = !right.result.ok ? right.result : !left.result.ok ? left.result : null
    if (error) return { result: error, aborted: right.aborted }
    if (expr.op === '+') return okOut(ln + rn)
    if (expr.op === '-') return okOut(ln - rn)
    if (expr.op === '*') return okOut(ln * rn)
    return okOut(ln / rn)
  }
  const l = left.result
  const r = right.result
  if (expr.op === '&') {
    if (!l.ok) return out(l)
    if (!r.ok) return out(r)
    return okOut(calcDisplayValue(l.value) + calcDisplayValue(r.value))
  }
  if (!l.ok) return out(l)
  if (!r.ok) return out(r)
  // Célula vazia em conta ou comparação propaga em branco — não vira 0
  // nem erro: `=A1+1` com A1 vazio fica em branco.
  if (isEmptyValue(l.value) || isEmptyValue(r.value)) return okOut('')
  if (['=', '<>', '>', '<', '>=', '<='].includes(expr.op)) {
    const ln = toNumber(l.value)
    const rn = toNumber(r.value)
    if (ln !== null && rn !== null) {
      if (expr.op === '=') return okOut(ln === rn)
      if (expr.op === '<>') return okOut(ln !== rn)
      if (expr.op === '>') return okOut(ln > rn)
      if (expr.op === '<') return okOut(ln < rn)
      if (expr.op === '>=') return okOut(ln >= rn)
      return okOut(ln <= rn)
    }
    const ls = calcDisplayValue(l.value)
    const rs = calcDisplayValue(r.value)
    if (expr.op === '=') return okOut(ls === rs)
    if (expr.op === '<>') return okOut(ls !== rs)
    if (expr.op === '>') return okOut(ls > rs)
    if (expr.op === '<') return okOut(ls < rs)
    if (expr.op === '>=') return okOut(ls >= rs)
    return okOut(ls <= rs)
  }
  const ln = toNumber(l.value)
  const rn = toNumber(r.value)
  if (ln === null || rn === null) return out(calcError('formula-type', 'tipo de valor errado para a fórmula'))
  if (expr.op === '+') return okOut(ln + rn)
  if (expr.op === '-') return okOut(ln - rn)
  if (expr.op === '*') return okOut(ln * rn)
  if (expr.op === '/') {
    if (rn === 0) return out(calcError('formula-div-zero', 'divisão por zero'))
    return okOut(ln / rn)
  }
  return out(calcError('formula-syntax', 'sintaxe da fórmula inválida'))
}

function evalExpr(expr: CalcExpr, ctx: CalcContext): EvalOut {
  switch (expr.kind) {
    case 'num':
      return okOut(expr.value)
    case 'str':
      return okOut(expr.value)
    case 'bool':
      return okOut(expr.value)
    case 'ref':
    case 'name':
      return out(ctx.resolveName(expr.name))
    case 'range':
      return out(calcError('formula-ref', 'referência de célula inválida'))
    case 'call':
      return ctx.dialect === 'field'
        ? callFieldFunction(expr.name, expr.args, ctx)
        : out(callSpreadsheetFunction(expr.name, expr.args, ctx))
    case 'paren': {
      const inner = evalExpr(expr.expr, ctx)
      if (ctx.dialect === 'field' && inner.aborted === 'chain') {
        // Dentro dos parênteses sobrou fator sem avaliar: conta incompleta.
        return out(calcError('formula-sintaxe', 'conta incompleta ou com sinal estranho'))
      }
      // Termo que fechou na divisão dentro dos parênteses: o erro fica,
      // mas a conta continua fora deles.
      return out(inner.result)
    }
    case 'unary': {
      const inner = evalExpr(expr.expr, ctx)
      if (ctx.dialect === 'field') {
        if (!inner.result.ok) return inner
        const n = toNumber(inner.result.value) ?? 0
        return okOut(expr.op === '-' ? -n : n)
      }
      const r = inner.result
      if (!r.ok) return out(r)
      if (isEmptyValue(r.value)) return okOut('')
      const n = toNumber(r.value)
      if (n === null) return out(calcError('formula-type', 'tipo de valor errado para a fórmula'))
      return okOut(expr.op === '-' ? -n : n)
    }
    case 'binary':
      return evalBinary(expr, ctx)
  }
}

/** Avalia uma expressão já analisada por parseCalc. */
export function evaluateCalc(expr: CalcExpr, ctx: CalcContext): CalcResult {
  return evalExpr(expr, ctx).result
}
