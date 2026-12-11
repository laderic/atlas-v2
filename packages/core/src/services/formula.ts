/**
 * Motor de fórmulas em português (Fase 3, 0.4.0) — código puro, sem banco
 * nem Node. É a planilha da ficha do card.
 *
 * Sintaxe (estilo Excel em português):
 * - A fórmula começa com `=` — ex.: `=SOMA(A1:A3)`, `=SE(B2>10;"Alto";"Baixo")`.
 * - Referências de célula: A1, B2, AA12. Intervalos: A1:A5.
 * - Operadores: + - * / ( ) e comparações = <> > < >= <=, e & (concatenar).
 * - Números com vírgula decimal (1,5) ou ponto (1.5); argumentos
 *   separados por `;` (estilo Excel pt-BR).
 * - Funções: SOMA, MÉDIA, MÁXIMO, MÍNIMO, CONT.NÚM, CONT.VALORES, SE, E,
 *   OU, NÃO, CONCATENAR, ARRED, ABS, INT, ARRED.PARA.BAIXO e
 *   ARRED.PARA.CIMA. Literais: VERDADEIRO, FALSO e texto entre aspas
 *   duplas.
 * - Célula vazia é vazia, não 0 (0.4.2): em conta, comparação ou função,
 *   um valor vazio propaga em branco (o modificador de um atributo vazio
 *   fica em branco, não -5); em intervalo (SOMA, MÉDIA…), as células
 *   vazias são ignoradas, como no Excel.
 * - Qualquer erro de fórmula (sintaxe, divisão por zero, referência
 *   circular, tipo errado) vira `#ERRO` na célula — nunca quebra a
 *   planilha.
 */

export type CellValue = number | string | boolean

export type CellResult =
  | { ok: true; value: CellValue }
  | { ok: false; error: string }

export const FORMULA_ERROR = '#ERRO'

/**
 * Erro de fórmula (0.6.7): o `error` do CellResult vem no formato
 * `codigo: mensagem em português` — os códigos vivem em
 * `locales/errors.ts` (`errors.formula-*`) e o renderer exibe com
 * `translateError`. A célula continua mostrando `#ERRO` (ver
 * `displayCellValue`); o código só aparece onde o erro é explicado.
 */
function formulaError(code: string, message: string): CellResult {
  return { ok: false, error: `${code}: ${message}` }
}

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

/* ---------------- tokenização ---------------- */

type Token =
  | { kind: 'num'; value: number }
  | { kind: 'str'; value: string }
  | { kind: 'ref'; value: string }
  | { kind: 'ident'; value: string }
  | { kind: 'op'; value: string }
  | { kind: 'lparen' }
  | { kind: 'rparen' }
  | { kind: 'semi' }
  | { kind: 'colon' }

function isIdentChar(ch: string): boolean {
  return /[A-Za-zÀ-ÖØ-öø-ÿ_]/.test(ch)
}

function tokenize(input: string): Token[] | null {
  const tokens: Token[] = []
  let i = 0
  while (i < input.length) {
    const ch = input[i]
    if (ch === ' ' || ch === '\t' || ch === '\n') {
      i++
      continue
    }
    if (ch === '"') {
      const end = input.indexOf('"', i + 1)
      if (end === -1) return null
      tokens.push({ kind: 'str', value: input.slice(i + 1, end) })
      i = end + 1
      continue
    }
    if (ch >= '0' && ch <= '9' || (ch === '.' && i + 1 < input.length && input[i + 1] >= '0' && input[i + 1] <= '9')) {
      let j = i
      while (j < input.length && ((input[j] >= '0' && input[j] <= '9') || input[j] === '.' || input[j] === ',')) j++
      const raw = input.slice(i, j).replace(',', '.')
      const value = Number(raw)
      if (!Number.isFinite(value) || raw.split('.').length > 2) return null
      tokens.push({ kind: 'num', value })
      i = j
      continue
    }
    if (isIdentChar(ch) || ch === '.') {
      let j = i
      while (j < input.length && (isIdentChar(input[j]) || (input[j] >= '0' && input[j] <= '9') || input[j] === '.')) j++
      const word = input.slice(i, j)
      if (/^[A-Za-z]{1,2}[0-9]{1,4}$/.test(word)) tokens.push({ kind: 'ref', value: word.toUpperCase() })
      else tokens.push({ kind: 'ident', value: word.toUpperCase() })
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
  return tokens
}

/* ---------------- AST ---------------- */

type Expr =
  | { kind: 'num'; value: number }
  | { kind: 'str'; value: string }
  | { kind: 'bool'; value: boolean }
  | { kind: 'ref'; name: string }
  | { kind: 'range'; from: string; to: string }
  | { kind: 'call'; name: string; args: Expr[] }
  | { kind: 'unary'; op: string; expr: Expr }
  | { kind: 'binary'; op: string; left: Expr; right: Expr }

class Parser {
  private pos = 0
  constructor(private readonly tokens: Token[]) {}

  parse(): Expr | null {
    const expr = this.parseComparison()
    if (!expr || this.pos !== this.tokens.length) return null
    return expr
  }

  private peek(): Token | undefined {
    return this.tokens[this.pos]
  }

  private parseComparison(): Expr | null {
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

  private parseAdditive(): Expr | null {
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

  private parseMultiplicative(): Expr | null {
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

  private parseUnary(): Expr | null {
    const t = this.peek()
    if (t?.kind === 'op' && (t.value === '-' || t.value === '+')) {
      this.pos++
      const expr = this.parseUnary()
      if (!expr) return null
      return { kind: 'unary', op: t.value, expr }
    }
    return this.parsePrimary()
  }

  private parsePrimary(): Expr | null {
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
      const next = this.peek()
      if (next?.kind === 'colon') {
        this.pos++
        const to = this.peek()
        if (to?.kind !== 'ref') return null
        this.pos++
        return { kind: 'range', from: t.value, to: to.value }
      }
      return { kind: 'ref', name: t.value }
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
      const next = this.tokens[this.pos + 1]
      if (next?.kind !== 'lparen') return null
      this.pos += 2
      const args: Expr[] = []
      if (this.peek()?.kind !== 'rparen') {
        for (;;) {
          const arg = this.parseComparison()
          if (!arg) return null
          args.push(arg)
          const sep = this.peek()
          if (sep?.kind === 'semi') {
            this.pos++
            continue
          }
          break
        }
      }
      if (this.peek()?.kind !== 'rparen') return null
      this.pos++
      return { kind: 'call', name: t.value, args }
    }
    if (t.kind === 'lparen') {
      this.pos++
      const expr = this.parseComparison()
      if (!expr) return null
      if (this.peek()?.kind !== 'rparen') return null
      this.pos++
      return expr
    }
    return null
  }
}

/* ---------------- avaliação ---------------- */

function toNumber(value: CellValue): number | null {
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

function toBoolean(value: CellValue): boolean | null {
  if (typeof value === 'boolean') return value
  if (typeof value === 'number') return value !== 0
  if (typeof value === 'string') {
    const t = value.trim().toUpperCase()
    if (t === 'VERDADEIRO' || t === 'TRUE') return true
    if (t === 'FALSO' || t === 'FALSE') return false
  }
  return null
}

function displayValue(value: CellValue): string {
  if (typeof value === 'boolean') return value ? 'VERDADEIRO' : 'FALSO'
  if (typeof value === 'number') return String(value)
  return value
}

/** `true` quando o valor é uma célula vazia (texto vazio) — 0.4.2. */
function isEmptyValue(value: CellValue): boolean {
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

type Resolver = (ref: string) => CellResult

/** Valores de um intervalo: só entram os valores que existem (célula vazia não conta). Devolve o erro da célula que falhou, para o código chegar a quem chamou. */
function rangeValues(expr: Expr, resolve: Resolver): CellValue[] | CellResult {
  if (expr.kind === 'range') {
    const refs = expandRange(`${expr.from}:${expr.to}`)
    if (!refs) return formulaError('formula-ref', 'referência de célula inválida')
    const values: CellValue[] = []
    for (const ref of refs) {
      const r = resolve(ref)
      if (!r.ok) return r
      values.push(r.value)
    }
    return values
  }
  return formulaError('formula-ref', 'referência de célula inválida')
}

/** Argumentos de função: um intervalo vira vários valores; o resto vira um valor cada. Células vazias são ignoradas (0.4.2). Devolve o erro do argumento que falhou, para o código chegar a quem chamou. */
function flattenArgs(args: Expr[], resolve: Resolver): CellValue[] | CellResult {
  const out: CellValue[] = []
  for (const arg of args) {
    if (arg.kind === 'range') {
      const values = rangeValues(arg, resolve)
      if (!Array.isArray(values)) return values
      out.push(...values.filter((v) => !isEmptyValue(v)))
    } else {
      const r = evalExpr(arg, resolve)
      if (!r.ok) return r
      if (!isEmptyValue(r.value)) out.push(r.value)
    }
  }
  return out
}

function numbersOf(values: CellValue[]): number[] | null {
  const nums: number[] = []
  for (const v of values) {
    const n = toNumber(v)
    if (n === null) return null
    nums.push(n)
  }
  return nums
}

function callFunction(name: string, args: Expr[], resolve: Resolver): CellResult {
  // SE, E, OU e NÃO avaliam os argumentos sob demanda (lazy): o ramo que
  // não foi escolhido no SE não pode dar erro — `=SE(VERDADEIRO;1;1/0)`
  // vale 1, não #ERRO.
  switch (name) {
    case 'SE': {
      if (args.length !== 3) return formulaError('formula-args', 'número de argumentos errado')
      const cond = evalExpr(args[0], resolve)
      if (!cond.ok) return cond
      // Condição vazia não é nem verdadeira nem falsa — fica em branco.
      if (isEmptyValue(cond.value)) return { ok: true, value: '' }
      const b = toBoolean(cond.value)
      if (b === null) return formulaError('formula-type', 'tipo de valor errado para a fórmula')
      return evalExpr(args[b ? 1 : 2], resolve)
    }
    case 'E': {
      if (args.length === 0) return formulaError('formula-args', 'número de argumentos errado')
      for (const arg of args) {
        const r = evalExpr(arg, resolve)
        if (!r.ok) return r
        if (isEmptyValue(r.value)) return { ok: true, value: '' }
        const b = toBoolean(r.value)
        if (b === null) return formulaError('formula-type', 'tipo de valor errado para a fórmula')
        if (!b) return { ok: true, value: false }
      }
      return { ok: true, value: true }
    }
    case 'OU': {
      if (args.length === 0) return formulaError('formula-args', 'número de argumentos errado')
      for (const arg of args) {
        const r = evalExpr(arg, resolve)
        if (!r.ok) return r
        if (isEmptyValue(r.value)) return { ok: true, value: '' }
        const b = toBoolean(r.value)
        if (b === null) return formulaError('formula-type', 'tipo de valor errado para a fórmula')
        if (b) return { ok: true, value: true }
      }
      return { ok: true, value: false }
    }
    case 'NÃO':
    case 'NAO': {
      if (args.length !== 1) return formulaError('formula-args', 'número de argumentos errado')
      const r = evalExpr(args[0], resolve)
      if (!r.ok) return r
      if (isEmptyValue(r.value)) return { ok: true, value: '' }
      const b = toBoolean(r.value)
      if (b === null) return formulaError('formula-type', 'tipo de valor errado para a fórmula')
      return { ok: true, value: !b }
    }
    case 'ARRED.PARA.BAIXO':
    case 'ARRED.PARA.CIMA': {
      // ROUNDDOWN/ROUNDUP do Excel (0.4.2): 1 ou 2 argumentos (casas
      // decimais, padrão 0). Valor vazio fica em branco, não 0.
      if (args.length < 1 || args.length > 2) return formulaError('formula-args', 'número de argumentos errado')
      const x = evalExpr(args[0], resolve)
      if (!x.ok) return x
      if (isEmptyValue(x.value)) return { ok: true, value: '' }
      const xn = toNumber(x.value)
      if (xn === null) return formulaError('formula-type', 'tipo de valor errado para a fórmula')
      let casas = 0
      if (args.length === 2) {
        const c = evalExpr(args[1], resolve)
        if (!c.ok) return c
        if (isEmptyValue(c.value)) return { ok: true, value: '' }
        const cn = toNumber(c.value)
        if (cn === null) return formulaError('formula-type', 'tipo de valor errado para a fórmula')
        casas = cn
      }
      return { ok: true, value: name === 'ARRED.PARA.BAIXO' ? roundDownValue(xn, casas) : roundUpValue(xn, casas) }
    }
    case 'INT': {
      if (args.length !== 1) return formulaError('formula-args', 'número de argumentos errado')
      const r = evalExpr(args[0], resolve)
      if (!r.ok) return r
      if (isEmptyValue(r.value)) return { ok: true, value: '' }
      const n = toNumber(r.value)
      if (n === null) return formulaError('formula-type', 'tipo de valor errado para a fórmula')
      return { ok: true, value: Math.floor(n) }
    }
    default:
      break
  }
  const flat = flattenArgs(args, resolve)
  if (!Array.isArray(flat)) return flat
  switch (name) {
    case 'SOMA': {
      const nums = numbersOf(flat)
      if (nums === null) return formulaError('formula-type', 'tipo de valor errado para a fórmula')
      return { ok: true, value: nums.reduce((a, b) => a + b, 0) }
    }
    case 'MÉDIA':
    case 'MEDIA': {
      const nums = numbersOf(flat.filter((v) => !(typeof v === 'string' && v.trim() === '')))
      if (nums === null) return formulaError('formula-type', 'tipo de valor errado para a fórmula')
      if (nums.length === 0) return formulaError('formula-empty', 'sem valores para calcular')
      return { ok: true, value: nums.reduce((a, b) => a + b, 0) / nums.length }
    }
    case 'MÁXIMO':
    case 'MAXIMO': {
      const nums = numbersOf(flat)
      if (nums === null) return formulaError('formula-type', 'tipo de valor errado para a fórmula')
      if (nums.length === 0) return formulaError('formula-empty', 'sem valores para calcular')
      return { ok: true, value: Math.max(...nums) }
    }
    case 'MÍNIMO':
    case 'MINIMO': {
      const nums = numbersOf(flat)
      if (nums === null) return formulaError('formula-type', 'tipo de valor errado para a fórmula')
      if (nums.length === 0) return formulaError('formula-empty', 'sem valores para calcular')
      return { ok: true, value: Math.min(...nums) }
    }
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
      return { ok: true, value: flat.map(displayValue).join('') }
    }
    case 'ARRED': {
      if (args.length !== 2) return formulaError('formula-args', 'número de argumentos errado')
      const x = evalExpr(args[0], resolve)
      const casas = evalExpr(args[1], resolve)
      if (!x.ok) return x
      if (!casas.ok) return casas
      if (isEmptyValue(x.value) || isEmptyValue(casas.value)) return { ok: true, value: '' }
      const xn = toNumber(x.value)
      const cn = toNumber(casas.value)
      if (xn === null || cn === null) return formulaError('formula-type', 'tipo de valor errado para a fórmula')
      const f = 10 ** Math.max(0, Math.floor(cn))
      return { ok: true, value: Math.round(xn * f) / f }
    }
    case 'ABS': {
      if (args.length !== 1) return formulaError('formula-args', 'número de argumentos errado')
      const r = evalExpr(args[0], resolve)
      if (!r.ok) return r
      if (isEmptyValue(r.value)) return { ok: true, value: '' }
      const n = toNumber(r.value)
      if (n === null) return formulaError('formula-type', 'tipo de valor errado para a fórmula')
      return { ok: true, value: Math.abs(n) }
    }
    default:
      return formulaError('formula-unknown-function', 'função desconhecida')
  }
}

function evalExpr(expr: Expr, resolve: Resolver): CellResult {
  switch (expr.kind) {
    case 'num':
      return { ok: true, value: expr.value }
    case 'str':
      return { ok: true, value: expr.value }
    case 'bool':
      return { ok: true, value: expr.value }
    case 'ref':
      return resolve(expr.name)
    case 'range':
      return formulaError('formula-ref', 'referência de célula inválida')
    case 'call':
      return callFunction(expr.name, expr.args, resolve)
    case 'unary': {
      const r = evalExpr(expr.expr, resolve)
      if (!r.ok) return r
      if (isEmptyValue(r.value)) return { ok: true, value: '' }
      const n = toNumber(r.value)
      if (n === null) return formulaError('formula-type', 'tipo de valor errado para a fórmula')
      return { ok: true, value: expr.op === '-' ? -n : n }
    }
    case 'binary': {
      if (expr.op === '&') {
        const l = evalExpr(expr.left, resolve)
        const r = evalExpr(expr.right, resolve)
        if (!l.ok) return l
        if (!r.ok) return r
        return { ok: true, value: displayValue(l.value) + displayValue(r.value) }
      }
      const l = evalExpr(expr.left, resolve)
      const r = evalExpr(expr.right, resolve)
      if (!l.ok) return l
      if (!r.ok) return r
      // Célula vazia em conta ou comparação propaga em branco (0.4.2) —
      // não vira 0 nem erro: `=A1+1` com A1 vazio fica em branco.
      if (isEmptyValue(l.value) || isEmptyValue(r.value)) return { ok: true, value: '' }
      if (['=', '<>', '>', '<', '>=', '<='].includes(expr.op)) {
        const ln = toNumber(l.value)
        const rn = toNumber(r.value)
        if (ln !== null && rn !== null) {
          if (expr.op === '=') return { ok: true, value: ln === rn }
          if (expr.op === '<>') return { ok: true, value: ln !== rn }
          if (expr.op === '>') return { ok: true, value: ln > rn }
          if (expr.op === '<') return { ok: true, value: ln < rn }
          if (expr.op === '>=') return { ok: true, value: ln >= rn }
          return { ok: true, value: ln <= rn }
        }
        const ls = displayValue(l.value)
        const rs = displayValue(r.value)
        if (expr.op === '=') return { ok: true, value: ls === rs }
        if (expr.op === '<>') return { ok: true, value: ls !== rs }
        if (expr.op === '>') return { ok: true, value: ls > rs }
        if (expr.op === '<') return { ok: true, value: ls < rs }
        if (expr.op === '>=') return { ok: true, value: ls >= rs }
        return { ok: true, value: ls <= rs }
      }
      const ln = toNumber(l.value)
      const rn = toNumber(r.value)
      if (ln === null || rn === null) return formulaError('formula-type', 'tipo de valor errado para a fórmula')
      if (expr.op === '+') return { ok: true, value: ln + rn }
      if (expr.op === '-') return { ok: true, value: ln - rn }
      if (expr.op === '*') return { ok: true, value: ln * rn }
      if (expr.op === '/') {
        if (rn === 0) return formulaError('formula-div-zero', 'divisão por zero')
        return { ok: true, value: ln / rn }
      }
      return formulaError('formula-syntax', 'sintaxe da fórmula inválida')
    }
  }
}

/**
 * Avalia UMA fórmula (texto com `=` na frente). `getCell` devolve o valor
 * bruto da célula referenciada (o texto digitado nela, sem avaliar).
 */
export function evaluateFormula(formula: string, getCell: (ref: string) => CellResult): CellResult {
  const body = formula.trim().startsWith('=') ? formula.trim().slice(1) : formula.trim()
  if (body === '') return formulaError('formula-syntax', 'sintaxe da fórmula inválida')
  const tokens = tokenize(body)
  if (!tokens || tokens.length === 0) return formulaError('formula-syntax', 'sintaxe da fórmula inválida')
  const ast = new Parser(tokens).parse()
  if (!ast) return formulaError('formula-syntax', 'sintaxe da fórmula inválida')
  return evalExpr(ast, getCell)
}

/**
 * Avalia a planilha inteira: `cells` é o mapa ref -> texto digitado.
 * Célula sem `=` vale o texto (ou o número, se for só número); célula com
 * `=` é calculada. Referência circular vira `#ERRO` nas células do ciclo.
 */
export function evaluateSheet(cells: Record<string, string>): Record<string, CellResult> {
  const out: Record<string, CellResult> = {}
  const evaluating = new Set<string>()
  const resolve = (ref: string): CellResult => {
    const name = ref.toUpperCase()
    if (name in out) return out[name]
    if (evaluating.has(name)) return formulaError('formula-circular', 'referência circular entre células')
    const raw = cells[name]
    if (raw === undefined || raw.trim() === '') return { ok: true, value: '' }
    if (!raw.trim().startsWith('=')) {
      const trimmed = raw.trim()
      const n = Number(trimmed.replace(',', '.'))
      if (trimmed !== '' && Number.isFinite(n) && /^[-+]?[0-9]*[.,]?[0-9]+$/.test(trimmed)) {
        out[name] = { ok: true, value: n }
      } else {
        out[name] = { ok: true, value: raw }
      }
      return out[name]
    }
    evaluating.add(name)
    const result = evaluateFormula(raw, resolve)
    evaluating.delete(name)
    out[name] = result
    return result
  }
  for (const ref of Object.keys(cells)) {
    resolve(ref.toUpperCase())
  }
  return out
}

/**
 * `true` quando o texto é uma fórmula válida no motor (sintaxe) — sem
 * avaliar. Usado pela importação de Excel: uma fórmula traduzida que não
 * passa aqui vira valor calculado, com aviso, em vez de `#ERRO`.
 */
export function isValidFormula(formula: string): boolean {
  const body = formula.trim().startsWith('=') ? formula.trim().slice(1) : formula.trim()
  if (body === '') return false
  const tokens = tokenize(body)
  if (!tokens || tokens.length === 0) return false
  return new Parser(tokens).parse() !== null
}

/** Texto a mostrar na célula: o valor calculado, ou #ERRO. */
export function displayCellValue(result: CellResult | undefined, raw: string | undefined): string {
  if (raw === undefined || raw === '') return ''
  if (!result) return raw
  if (!result.ok) return FORMULA_ERROR
  if (typeof result.value === 'number') {
    if (!Number.isFinite(result.value)) return FORMULA_ERROR
    // Números com vírgula decimal, no estilo brasileiro.
    return Number.isInteger(result.value) ? String(result.value) : String(result.value).replace('.', ',')
  }
  return displayValue(result.value)
}

/** A célula tem fórmula (começa com `=`)? */
export function isFormula(raw: string | undefined): boolean {
  return typeof raw === 'string' && raw.trim().startsWith('=')
}
