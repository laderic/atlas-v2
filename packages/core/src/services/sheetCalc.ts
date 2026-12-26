import type { SheetField } from '../types'

/**
 * Campo calculado da ficha simples (0.6.56): a conta em português
 * simples referenciando outros campos pelo nome — "10 + Destreza +
 * Armadura", "[Bônus de ataque] + Força", "MÍNIMO(PV; 20)". O
 * resultado muda sozinho quando um campo da conta muda.
 *
 * Nome com espaço vai entre colchetes; nome de uma palavra só pode ir
 * solto. A comparação ignora acento e maiúscula. Operadores + − × ÷
 * (ou * e /), parênteses e as funções MÍNIMO, MÁXIMO e MÉDIA com
 * argumentos separados por ; — como na planilha.
 */

export interface SheetFormulaResult {
  value: number | null
  /** Código do erro ('formula-campo', 'formula-sintaxe', 'formula-ciclo', 'formula-divisao'), ou null. */
  error: string | null
}

/** Nome comparável: sem acento, minúsculo, espaços colapsados. */
export function normalizeSheetFieldName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

/** Número de um texto de campo ("7", "-2", "1,5"); null quando não é número. */
export function parseSheetNumber(raw: string): number | null {
  const text = raw.trim().replace(',', '.')
  if (text === '') return null
  const n = Number(text)
  return Number.isFinite(n) ? n : null
}

/**
 * Valor numérico de um campo para a conta: número e recurso (o atual)
 * pelo valor, bolinhas/caixinhas pelas marcadas, caixinha sim/não como
 * 1/0, calculado pela própria conta (com proteção contra ciclo) e
 * texto quando o texto é um número. Sem número: null.
 */
export function sheetFieldNumericValue(field: SheetField, allFields: SheetField[], seen: Set<string> = new Set()): number | null {
  switch (field.kind) {
    case 'number':
    case 'resource':
    case 'text':
      return parseSheetNumber(field.value)
    case 'dots':
    case 'uses':
      return parseSheetNumber(field.value) ?? 0
    case 'checkbox':
      return field.value === 'true' ? 1 : 0
    case 'calculated': {
      if (seen.has(field.id)) return null
      const next = new Set(seen)
      next.add(field.id)
      return evaluateSheetFormula(field.formula ?? '', allFields, next).value
    }
    default:
      return null
  }
}

type Token =
  | { type: 'number'; value: number }
  | { type: 'name'; value: string }
  | { type: 'op'; value: string }
  | { type: 'open' }
  | { type: 'close' }
  | { type: 'sep' }

function tokenize(formula: string): Token[] | null {
  const tokens: Token[] = []
  let i = 0
  const text = formula.replace(/^=/, '')
  while (i < text.length) {
    const ch = text[i]
    if (/\s/.test(ch)) {
      i++
      continue
    }
    if (/[0-9]/.test(ch) || ((ch === ',' || ch === '.') && /[0-9]/.test(text[i + 1] ?? ''))) {
      let j = i
      let seenSep = false
      while (j < text.length && (/[0-9]/.test(text[j]) || ((text[j] === ',' || text[j] === '.') && !seenSep))) {
        if (text[j] === ',' || text[j] === '.') seenSep = true
        j++
      }
      const value = Number(text.slice(i, j).replace(',', '.'))
      if (!Number.isFinite(value)) return null
      tokens.push({ type: 'number', value })
      i = j
      continue
    }
    if (ch === '[') {
      const end = text.indexOf(']', i)
      if (end === -1) return null
      const name = text.slice(i + 1, end).trim()
      if (name === '') return null
      tokens.push({ type: 'name', value: name })
      i = end + 1
      continue
    }
    if (/[\p{L}_]/u.test(ch)) {
      let j = i
      while (j < text.length && /[\p{L}\p{N}_]/u.test(text[j])) j++
      tokens.push({ type: 'name', value: text.slice(i, j) })
      i = j
      continue
    }
    if (ch === '(') tokens.push({ type: 'open' })
    else if (ch === ')') tokens.push({ type: 'close' })
    else if (ch === ';') tokens.push({ type: 'sep' })
    else if (ch === '+') tokens.push({ type: 'op', value: '+' })
    else if (ch === '-' || ch === '−') tokens.push({ type: 'op', value: '-' })
    else if (ch === '*' || ch === '×' || ch === 'x' || ch === 'X') tokens.push({ type: 'op', value: '*' })
    else if (ch === '/' || ch === '÷') tokens.push({ type: 'op', value: '/' })
    else return null
    i++
  }
  return tokens
}

const FUNCTIONS: Record<string, (args: number[]) => number> = {
  minimo: (args) => Math.min(...args),
  maximo: (args) => Math.max(...args),
  media: (args) => args.reduce((a, b) => a + b, 0) / args.length,
  soma: (args) => args.reduce((a, b) => a + b, 0),
}

/** Avalia a conta do campo calculado contra os campos da ficha inteira. */
export function evaluateSheetFormula(formula: string, allFields: SheetField[], seen: Set<string> = new Set()): SheetFormulaResult {
  const text = formula.trim()
  if (text === '') return { value: null, error: null }
  const tokens = tokenize(text)
  if (!tokens || tokens.length === 0) return { value: null, error: 'formula-sintaxe' }

  const byName = new Map<string, SheetField>()
  for (const field of allFields) {
    const key = normalizeSheetFieldName(field.label)
    if (!byName.has(key)) byName.set(key, field)
    const compact = key.replace(/\s+/g, '')
    if (!byName.has(compact)) byName.set(compact, field)
  }

  const list: Token[] = tokens
  let pos = 0
  let error: string | null = null
  const peek = () => list[pos]

  function parseExpression(): number {
    let value = parseTerm()
    while (peek()?.type === 'op' && (peek() as { value: string }).value !== '*' && (peek() as { value: string }).value !== '/') {
      const op = (list[pos++] as { value: string }).value
      const right = parseTerm()
      value = op === '+' ? value + right : value - right
    }
    return value
  }
  function parseTerm(): number {
    let value = parseFactor()
    while (peek()?.type === 'op' && ((peek() as { value: string }).value === '*' || (peek() as { value: string }).value === '/')) {
      const op = (list[pos++] as { value: string }).value
      const right = parseFactor()
      if (op === '/') {
        if (right === 0) {
          error = 'formula-divisao'
          return 0
        }
        value = value / right
      } else {
        value = value * right
      }
    }
    return value
  }
  function parseFactor(): number {
    const token = list[pos]
    if (!token) {
      error = 'formula-sintaxe'
      return 0
    }
    if (token.type === 'op' && (token.value === '-' || token.value === '+')) {
      pos++
      const value = parseFactor()
      return token.value === '-' ? -value : value
    }
    if (token.type === 'number') {
      pos++
      return token.value
    }
    if (token.type === 'open') {
      pos++
      const value = parseExpression()
      if (peek()?.type !== 'close') error = 'formula-sintaxe'
      else pos++
      return value
    }
    if (token.type === 'name') {
      pos++
      const key = normalizeSheetFieldName(token.value)
      const fn = FUNCTIONS[key]
      if (fn && peek()?.type === 'open') {
        pos++
        const args: number[] = [parseExpression()]
        while (peek()?.type === 'sep') {
          pos++
          args.push(parseExpression())
        }
        if (peek()?.type !== 'close') error = 'formula-sintaxe'
        else pos++
        return fn(args)
      }
      const field = byName.get(key) ?? byName.get(key.replace(/\s+/g, ''))
      if (!field) {
        error = 'formula-campo'
        return 0
      }
      if (field.kind === 'calculated' && seen.has(field.id)) {
        error = 'formula-ciclo'
        return 0
      }
      const value = sheetFieldNumericValue(field, allFields, seen)
      if (value === null) {
        error = field.kind === 'calculated' ? 'formula-ciclo' : 'formula-campo'
        return 0
      }
      return value
    }
    error = 'formula-sintaxe'
    pos++
    return 0
  }

  const value = parseExpression()
  if (!error && pos < list.length) error = 'formula-sintaxe'
  if (error) return { value: null, error }
  return { value: Math.round(value * 10000) / 10000, error: null }
}

/** Resultado para mostrar: inteiro sem casa, senão até 2 casas com vírgula. */
export function formatSheetNumber(value: number): string {
  const rounded = Math.round(value * 100) / 100
  return String(rounded).replace('.', ',')
}
