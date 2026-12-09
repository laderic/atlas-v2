import * as XLSX from 'xlsx'
import { evaluateSheet, isValidFormula, type CellResult } from './formula'
import { normalizeSheetCells, SHEET_MAX_CELLS } from './sheets'

/**
 * Importar e exportar planilha em Excel (.xlsx) — 0.4.1.
 *
 * O .xlsx guarda as fórmulas em inglês, com `,` separando argumentos e
 * `.` como decimal (`=SUM(A1:A3)`, `=IF(A1>10,"Alto","Baixo")`); o motor
 * do Atlas usa português, com `;` e vírgula decimal (`=SOMA(A1:A3)`,
 * `=SE(A1>10;"Alto";"Baixo")`). A tradução é feita por tokenização —
 * nunca por `replace` no texto solto, para não trocar vírgula dentro de
 * texto entre aspas. Quando uma fórmula não tem tradução (função que o
 * motor não conhece, `^`, `%`, referência a outra planilha…), a célula
 * fica com o valor calculado que o .xlsx já traz, e o aviso vai para a
 * lista de avisos — nada se perde em silêncio.
 *
 * Este módulo é Node (lê/escreve arquivo com o SheetJS) — NÃO entra no
 * `browser.ts`: o renderer nunca importa ele.
 */

/** Nome da função em inglês -> nome em português (o motor do Atlas). */
const EN_TO_PT: Record<string, string> = {
  SUM: 'SOMA',
  AVERAGE: 'MÉDIA',
  MAX: 'MÁXIMO',
  MIN: 'MÍNIMO',
  COUNT: 'CONT.NÚM',
  COUNTA: 'CONT.VALORES',
  IF: 'SE',
  AND: 'E',
  OR: 'OU',
  NOT: 'NÃO',
  CONCATENATE: 'CONCATENAR',
  CONCAT: 'CONCATENAR',
  ROUND: 'ARRED',
  ABS: 'ABS',
}

/** Nome em português -> nome em inglês (para exportar de volta). */
const PT_TO_EN: Record<string, string> = Object.fromEntries(
  Object.entries(EN_TO_PT).map(([en, pt]) => [pt, en]),
)
// Grafias sem acento que o motor aceita.
PT_TO_EN.MEDIA = 'AVERAGE'
PT_TO_EN.MAXIMO = 'MAX'
PT_TO_EN.MINIMO = 'MIN'
PT_TO_EN['CONT.NUM'] = 'COUNT'
PT_TO_EN.NAO = 'NOT'

export interface XlsxImportWarning {
  ref: string
  reason: string
}

export interface XlsxImportResult {
  /** Nome da primeira planilha do arquivo (só ela é importada). */
  sheetName: string
  /** Células no formato do Atlas (ref -> texto digitado). */
  cells: Record<string, string>
  /** O que não virou fórmula viva — a célula ficou com o valor calculado. */
  warnings: XlsxImportWarning[]
}

/* ---------------- tokenização da fórmula (os dois idiomas) ---------------- */

type Token =
  | { kind: 'str'; value: string }
  | { kind: 'num'; value: string }
  | { kind: 'ident'; value: string }
  | { kind: 'ref'; value: string }
  | { kind: 'op'; value: string }
  | { kind: 'comma' }
  | { kind: 'semi' }
  | { kind: 'lparen' }
  | { kind: 'rparen' }
  | { kind: 'colon' }

function isIdentStart(ch: string): boolean {
  return /[A-Za-zÀ-ÖØ-öø-ÿ_]/.test(ch)
}

function isIdentChar(ch: string): boolean {
  return /[A-Za-zÀ-ÖØ-öø-ÿ_0-9.]/.test(ch)
}

/** Tokeniza uma fórmula (com ou sem `=` na frente). `null` = não deu para ler. */
function tokenizeFormula(input: string): Token[] | null {
  const body = input.trim().startsWith('=') ? input.trim().slice(1) : input.trim()
  const tokens: Token[] = []
  let i = 0
  while (i < body.length) {
    const ch = body[i]
    if (ch === ' ' || ch === '\t' || ch === '\n') {
      i++
      continue
    }
    if (ch === '"') {
      // Texto entre aspas — no Excel, `""` é uma aspa dentro do texto.
      let j = i + 1
      let value = ''
      let closed = false
      while (j < body.length) {
        if (body[j] === '"') {
          if (body[j + 1] === '"') {
            value += '"'
            j += 2
            continue
          }
          closed = true
          j++
          break
        }
        value += body[j]
        j++
      }
      if (!closed) return null
      tokens.push({ kind: 'str', value })
      i = j
      continue
    }
    if ((ch >= '0' && ch <= '9') || (ch === '.' && i + 1 < body.length && body[i + 1] >= '0' && body[i + 1] <= '9')) {
      let j = i
      while (j < body.length && ((body[j] >= '0' && body[j] <= '9') || body[j] === '.' || body[j] === ',')) j++
      tokens.push({ kind: 'num', value: body.slice(i, j) })
      i = j
      continue
    }
    if (isIdentStart(ch) || ch === '$') {
      let j = i
      // `$A$1` (referência absoluta do Excel) vira `A1`.
      while (j < body.length && (isIdentChar(body[j]) || body[j] === '$')) j++
      const word = body.slice(i, j).replace(/\$/g, '')
      if (/^[A-Za-z]{1,2}[0-9]{1,4}$/.test(word)) tokens.push({ kind: 'ref', value: word.toUpperCase() })
      else if (word !== '') tokens.push({ kind: 'ident', value: word.toUpperCase() })
      else return null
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
    if (ch === ',') {
      tokens.push({ kind: 'comma' })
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
    const two = body.slice(i, i + 2)
    if (two === '<=' || two === '>=' || two === '<>') {
      tokens.push({ kind: 'op', value: two })
      i += 2
      continue
    }
    if ('+-*/=<>&%^!'.includes(ch)) {
      tokens.push({ kind: 'op', value: ch })
      i++
      continue
    }
    return null
  }
  return tokens
}

/** Conta os argumentos de uma chamada: quantos há no nível do parêntese que abre em `open`. */
function countCallArgs(tokens: Token[], open: number): { count: number; close: number } | null {
  let depth = 0
  let count = 1
  let close = -1
  for (let i = open; i < tokens.length; i++) {
    const t = tokens[i]
    if (t.kind === 'lparen') depth++
    else if (t.kind === 'rparen') {
      depth--
      if (depth === 0) {
        close = i
        break
      }
    } else if (depth === 1 && (t.kind === 'comma' || t.kind === 'semi')) {
      count++
    }
  }
  if (close === -1) return null
  // Chamada vazia `F()` não tem argumento.
  if (tokens[open + 1]?.kind === 'rparen') count = 0
  return { count, close }
}

/**
 * Traduz uma fórmula de Excel (inglês, `,` e `.`) para o motor do Atlas
 * (português, `;` e `,`). Devolve `null` quando não dá para traduzir.
 */
export function translateExcelFormulaToAtlas(formula: string): string | null {
  const tokens = tokenizeFormula(formula)
  if (!tokens) return null
  const out: string[] = []
  // `SE` do Excel aceita 2 argumentos (o "senão" vira FALSO); o nosso
  // `SE` exige 3 — completa com `;FALSO` quando faltar.
  const ifPads = new Map<number, number>() // índice do `)` de fechamento -> nada (só marca)
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]
    if (t.kind === 'ident') {
      const name = t.value
      if (name === 'TRUE') {
        out.push('VERDADEIRO')
        continue
      }
      if (name === 'FALSE') {
        out.push('FALSO')
        continue
      }
      const pt = EN_TO_PT[name]
      if (!pt) return null
      out.push(pt)
      if (name === 'IF' && tokens[i + 1]?.kind === 'lparen') {
        const counted = countCallArgs(tokens, i + 1)
        if (!counted) return null
        if (counted.count === 2) ifPads.set(counted.close, 1)
      }
      continue
    }
    if (t.kind === 'num') {
      // Decimal com ponto vira vírgula; milhar não existe em fórmula.
      out.push(t.value.replace('.', ','))
      continue
    }
    if (t.kind === 'str') {
      out.push(`"${t.value.replace(/"/g, '""')}"`)
      continue
    }
    if (t.kind === 'ref') {
      out.push(t.value)
      continue
    }
    if (t.kind === 'comma') {
      out.push(';')
      continue
    }
    if (t.kind === 'semi') {
      // `;` não existe em fórmula de .xlsx — algo estranho no arquivo.
      return null
    }
    if (t.kind === 'op') {
      // `%`, `^` e `!` (outra planilha) o motor não conhece.
      if (t.value === '%' || t.value === '^' || t.value === '!') return null
      out.push(t.value)
      continue
    }
    if (t.kind === 'lparen' || t.kind === 'rparen' || t.kind === 'colon') {
      if (t.kind === 'rparen' && ifPads.has(i)) out.push(';FALSO')
      out.push(t.kind === 'lparen' ? '(' : t.kind === 'rparen' ? ')' : ':')
      continue
    }
  }
  const translated = `=${out.join('')}`
  return isValidFormula(translated) ? translated : null
}

/**
 * Traduz uma fórmula do motor do Atlas (português, `;` e `,`) para Excel
 * (inglês, `,` e `.`). Devolve `null` quando não dá para traduzir.
 */
export function translateAtlasFormulaToExcel(formula: string): string | null {
  const tokens = tokenizeFormula(formula)
  if (!tokens) return null
  const out: string[] = []
  for (const t of tokens) {
    if (t.kind === 'ident') {
      const name = t.value
      if (name === 'VERDADEIRO') {
        out.push('TRUE')
        continue
      }
      if (name === 'FALSO') {
        out.push('FALSE')
        continue
      }
      const en = PT_TO_EN[name]
      if (!en) return null
      out.push(en)
      continue
    }
    if (t.kind === 'num') {
      out.push(t.value.replace(',', '.'))
      continue
    }
    if (t.kind === 'str') {
      out.push(`"${t.value.replace(/"/g, '""')}"`)
      continue
    }
    if (t.kind === 'ref') {
      out.push(t.value)
      continue
    }
    if (t.kind === 'semi') {
      out.push(',')
      continue
    }
    if (t.kind === 'comma') {
      // `,` decimal num número já virou token `num`; vírgula solta aqui é
      // separador no estilo inglês — não devia aparecer numa fórmula do Atlas.
      return null
    }
    if (t.kind === 'op') {
      if (t.value === '%' || t.value === '^' || t.value === '!') return null
      out.push(t.value)
      continue
    }
    if (t.kind === 'lparen' || t.kind === 'rparen' || t.kind === 'colon') {
      out.push(t.kind === 'lparen' ? '(' : t.kind === 'rparen' ? ')' : ':')
      continue
    }
  }
  return `=${out.join('')}`
}

/* ---------------- valores ---------------- */

/** Valor calculado de uma célula do .xlsx -> texto no formato do Atlas. */
function cachedValueToText(value: unknown): string | null {
  if (value === null || value === undefined) return null
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return null
    return String(value)
  }
  if (typeof value === 'boolean') return value ? 'VERDADEIRO' : 'FALSO'
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null
    return value.toISOString().slice(0, 10)
  }
  if (typeof value === 'string') return value === '' ? null : value
  return null
}

/** Referência de célula do .xlsx ("A1", "$B$2") -> "A1" ou null. */
function cleanRef(raw: string): string | null {
  const ref = raw.replace(/\$/g, '').toUpperCase()
  return /^[A-Z]{1,2}[0-9]{1,4}$/.test(ref) ? ref : null
}

/* ---------------- importar ---------------- */

/**
 * Lê um .xlsx (buffer) e converte a PRIMEIRA planilha para as células do
 * Atlas. Fórmulas traduzidas continuam vivas; as que não têm tradução
 * ficam com o valor calculado e entram nos avisos.
 */
export function importXlsxBuffer(buffer: Buffer): XlsxImportResult {
  // Um .xlsx de verdade é um ZIP (começa com "PK\x03\x04"). Sem isso, o
  // SheetJS leria até um .txt renomeado como se fosse planilha.
  if (buffer.length < 4 || buffer[0] !== 0x50 || buffer[1] !== 0x4b || buffer[2] !== 0x03 || buffer[3] !== 0x04) {
    throw new Error('xlsx-invalido: o arquivo não é um .xlsx válido')
  }
  let workbook: XLSX.WorkBook
  try {
    workbook = XLSX.read(buffer, { type: 'buffer', cellDates: true })
  } catch {
    throw new Error('xlsx-invalido: não consegui ler este arquivo .xlsx')
  }
  const sheetName = workbook.SheetNames[0]
  if (!sheetName) throw new Error('xlsx-vazio: o arquivo não tem nenhuma planilha')
  const ws = workbook.Sheets[sheetName]
  const cells: Record<string, string> = {}
  const warnings: XlsxImportWarning[] = []
  // Ordem de linha/coluna, para o limite de células cortar o fim, não o meio.
  const refs = Object.keys(ws)
    .map((k) => cleanRef(k))
    .filter((r): r is string => r !== null)
    .sort((a, b) => {
      const ma = /^([A-Z]+)([0-9]+)$/.exec(a)!
      const mb = /^([A-Z]+)([0-9]+)$/.exec(b)!
      return Number(ma[2]) - Number(mb[2]) || ma[1].localeCompare(mb[1])
    })
  for (const ref of refs) {
    const cell = ws[ref] as { f?: unknown; v?: unknown; t?: string } | undefined
    if (!cell) continue
    const formula = typeof cell.f === 'string' ? cell.f : null
    if (formula) {
      const translated = translateExcelFormulaToAtlas(`=${formula}`)
      if (translated) {
        cells[ref] = translated
      } else {
        const cached = cachedValueToText(cell.v)
        if (cached !== null) cells[ref] = cached
        warnings.push({ ref, reason: `a fórmula ${formula} não tem tradução no motor do Atlas — ficou o valor calculado` })
      }
    } else {
      const text = cachedValueToText(cell.v)
      if (text !== null) cells[ref] = text
    }
    if (Object.keys(cells).length >= SHEET_MAX_CELLS) {
      warnings.push({ ref, reason: `a planilha tem mais de ${SHEET_MAX_CELLS} células — só as primeiras foram importadas` })
      break
    }
  }
  return { sheetName, cells: normalizeSheetCells(cells), warnings }
}

/* ---------------- exportar ---------------- */

/** Valor calculado de uma célula do Atlas -> valor para o .xlsx. */
function atlasResultToXlsxValue(result: CellResult | undefined, raw: string): string | number | boolean | null {
  if (raw.trim().startsWith('=')) {
    if (!result || !result.ok) return null
    return result.value
  }
  const trimmed = raw.trim()
  const n = Number(trimmed.replace(',', '.'))
  if (trimmed !== '' && Number.isFinite(n) && /^[-+]?[0-9]*[.,]?[0-9]+$/.test(trimmed)) return n
  if (trimmed.toUpperCase() === 'VERDADEIRO') return true
  if (trimmed.toUpperCase() === 'FALSO') return false
  return raw
}

/**
 * Monta um .xlsx (buffer) a partir das células do Atlas. As fórmulas
 * voltam em inglês; as que não têm tradução viram o valor calculado.
 * Devolve o buffer e os avisos (refs que perderam a fórmula).
 */
export function exportXlsxBuffer(cells: Record<string, string>): { buffer: Buffer; warnings: XlsxImportWarning[] } {
  const clean = normalizeSheetCells(cells)
  const results = evaluateSheet(clean)
  const ws: XLSX.WorkSheet = {}
  const warnings: XlsxImportWarning[] = []
  let maxCol = 0
  let maxRow = 0
  for (const [ref, raw] of Object.entries(clean)) {
    const m = /^([A-Z]+)([0-9]+)$/.exec(ref)
    if (!m) continue
    let col = 0
    for (const ch of m[1]) col = col * 26 + (ch.charCodeAt(0) - 64)
    maxCol = Math.max(maxCol, col)
    maxRow = Math.max(maxRow, Number(m[2]))
    if (raw.trim().startsWith('=')) {
      const translated = translateAtlasFormulaToExcel(raw)
      const cached = atlasResultToXlsxValue(results[ref], raw)
      if (translated) {
        ws[ref] = { f: translated.slice(1), v: cached ?? undefined, t: typeof cached === 'number' ? 'n' : typeof cached === 'boolean' ? 'b' : 's' } as XLSX.CellObject
      } else {
        if (cached !== null) ws[ref] = { v: cached, t: typeof cached === 'number' ? 'n' : typeof cached === 'boolean' ? 'b' : 's' } as XLSX.CellObject
        warnings.push({ ref, reason: `a fórmula ${raw} não tem tradução para o Excel — ficou o valor calculado` })
      }
    } else {
      const value = atlasResultToXlsxValue(results[ref], raw)
      if (value !== null) ws[ref] = { v: value, t: typeof value === 'number' ? 'n' : typeof value === 'boolean' ? 'b' : 's' } as XLSX.CellObject
    }
  }
  if (maxCol > 0 && maxRow > 0) {
    const endCol = (() => {
      let n = maxCol
      let out = ''
      while (n > 0) {
        const rem = (n - 1) % 26
        out = String.fromCharCode(65 + rem) + out
        n = Math.floor((n - 1) / 26)
      }
      return out
    })()
    ws['!ref'] = `A1:${endCol}${maxRow}`
  }
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Ficha')
  const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer
  return { buffer, warnings }
}
