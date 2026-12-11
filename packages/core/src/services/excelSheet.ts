import AdmZip from 'adm-zip'
import ExcelJS from 'exceljs'
import { evaluateSheet, isValidFormula, type CellResult } from './formula'
import { normalizeHexColor, normalizeSpreadsheetData, spreadsheetMergeMap, SHEET_MAX_CELLS, SHEET_MAX_LAYOUT_COLS, SHEET_MAX_LAYOUT_ROWS, SHEET_MAX_MERGES, SHEET_MAX_STYLES } from './sheets'
import type { SpreadsheetCellStyle, SpreadsheetSheetData } from '../types'
import type { Locale } from '../locales'
import { translate } from '../locales'

/**
 * Importar e exportar planilha em Excel (.xlsx) — 0.4.1, reescrito na
 * 0.4.2 sobre o exceljs (o SheetJS só devolvia o `fill` do estilo; o
 * exceljs lê fonte, borda, alinhamento, mesclagem, larguras e alturas).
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
 * Além das células, a importação preserva o layout: células mescladas,
 * larguras de coluna, alturas de linha e formatação básica (negrito,
 * cor do texto, cor de fundo, bordas, alinhamento). A exportação
 * devolve tudo isso para o .xlsx.
 *
 * Este módulo é Node (lê/escreve arquivo com o exceljs) — NÃO entra no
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
  ROUNDDOWN: 'ARRED.PARA.BAIXO',
  ROUNDUP: 'ARRED.PARA.CIMA',
  INT: 'INT',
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
  /** Quantas planilhas o arquivo tem (só a primeira é importada). */
  sheetCount: number
  /** Células + layout no formato do Atlas. */
  data: SpreadsheetSheetData
  /** O que não virou fórmula viva — a célula ficou com o valor calculado. */
  warnings: XlsxImportWarning[]
}

/** Opções da tradução inglês -> português. */
export interface TranslateOptions {
  /** Nome da planilha importada (para resolver `'Planilha'!A1`). */
  sheetName?: string
  /** Nomes definidos do arquivo (NOME -> ref, ex.: FOR -> K12). */
  definedNames?: Map<string, string>
}

/* ---------------- tokenização da fórmula (os dois idiomas) ---------------- */

type Token =
  | { kind: 'str'; value: string }
  | { kind: 'num'; value: string }
  | { kind: 'ident'; value: string }
  | { kind: 'ref'; value: string }
  | { kind: 'sheetref'; sheet: string; ref: string }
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

/**
 * Tokeniza uma fórmula (com ou sem `=` na frente). `null` = não deu para ler.
 * `decimalComma`: em fórmula do Atlas (português), a vírgula é decimal
 * (`10,5` é um número só); em .xlsx (inglês), a vírgula separa os
 * argumentos e nunca faz parte de um número — comê-la aqui juntava
 * `10,2` num número só e a tradução do `IF` falhava (0.4.2).
 */
function tokenizeFormula(input: string, decimalComma = false): Token[] | null {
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
    if (ch === "'") {
      // Nome de planilha entre aspas: `'Ficha Pessoal'!F23`.
      let j = i + 1
      let sheet = ''
      let closed = false
      while (j < body.length) {
        if (body[j] === "'") {
          if (body[j + 1] === "'") {
            sheet += "'"
            j += 2
            continue
          }
          closed = true
          j++
          break
        }
        sheet += body[j]
        j++
      }
      if (!closed || body[j] !== '!') return null
      let k = j + 1
      while (k < body.length && (isIdentChar(body[k]) || body[k] === '$')) k++
      const word = body.slice(j + 1, k).replace(/\$/g, '')
      if (!/^[A-Za-z]{1,3}[0-9]{1,4}$/.test(word)) return null
      tokens.push({ kind: 'sheetref', sheet, ref: word.toUpperCase() })
      i = k
      continue
    }
    if ((ch >= '0' && ch <= '9') || (ch === '.' && i + 1 < body.length && body[i + 1] >= '0' && body[i + 1] <= '9')) {
      let j = i
      while (j < body.length) {
        const c = body[j]
        if ((c >= '0' && c <= '9') || c === '.') {
          j++
          continue
        }
        // Vírgula decimal só no dialeto português (e só antes de dígito).
        if (decimalComma && c === ',' && j + 1 < body.length && body[j + 1] >= '0' && body[j + 1] <= '9') {
          j++
          continue
        }
        break
      }
      tokens.push({ kind: 'num', value: body.slice(i, j) })
      i = j
      continue
    }
    if (isIdentStart(ch) || ch === '$') {
      let j = i
      // `$A$1` (referência absoluta do Excel) vira `A1`.
      while (j < body.length && (isIdentChar(body[j]) || body[j] === '$')) j++
      const word = body.slice(i, j).replace(/\$/g, '')
      if (/^[A-Za-z]{1,3}[0-9]{1,4}$/.test(word)) tokens.push({ kind: 'ref', value: word.toUpperCase() })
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
 * Com `opts`, resolve nomes definidos (ex.: `For` -> `K12`) e referências
 * à própria planilha (`'Ficha Pessoal'!F23` ou `Ficha!A1`).
 */
export function translateExcelFormulaToAtlas(formula: string, opts?: TranslateOptions): string | null {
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
      // Referência a outra planilha sem aspas: `Ficha!A1`.
      if (tokens[i + 1]?.kind === 'op' && tokens[i + 1].kind === 'op' && (tokens[i + 1] as { value: string }).value === '!' && tokens[i + 2]?.kind === 'ref') {
        if (!opts?.sheetName || name.toLowerCase() !== opts.sheetName.toLowerCase()) return null
        out.push((tokens[i + 2] as { value: string }).value)
        i += 2
        continue
      }
      // Função só quando vem `(` depois. Sem parêntese, o nome é uma
      // referência — e o nome definido ganha da função (0.4.2): a ficha
      // do usuário tem um nome definido `Int` (o modificador de
      // Inteligência) e usa `Int+Prof*1,5` como referência, não como a
      // função INT — como no Excel, que só lê função com `(` depois.
      if (tokens[i + 1]?.kind === 'lparen') {
        const pt = EN_TO_PT[name]
        if (!pt) return null
        out.push(pt)
        if (name === 'IF') {
          const counted = countCallArgs(tokens, i + 1)
          if (!counted) return null
          if (counted.count === 2) ifPads.set(counted.close, 1)
        }
        continue
      }
      // Nome definido do arquivo (ex.: `For`, `Prof`, `Int`, `Sab`).
      const defined = opts?.definedNames?.get(name)
      if (defined) {
        out.push(defined)
        continue
      }
      return null
    }
    if (t.kind === 'sheetref') {
      if (!opts?.sheetName || t.sheet.toLowerCase() !== opts.sheetName.toLowerCase()) return null
      out.push(t.ref)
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
  const tokens = tokenizeFormula(formula, true)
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
    if (t.kind === 'sheetref') return null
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

/** Valor de uma célula do exceljs -> texto no formato do Atlas. */
function excelValueToText(value: ExcelJS.CellValue): string | null {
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
  if (typeof value === 'object') {
    if ('richText' in value && Array.isArray(value.richText)) {
      const text = value.richText.map((part) => part.text).join('')
      return text === '' ? null : text
    }
    if ('text' in value && typeof value.text === 'string') {
      return value.text === '' ? null : value.text
    }
    if ('formula' in value) {
      return excelValueToText(value.result as ExcelJS.CellValue)
    }
  }
  return null
}

/** Estilo de uma célula do exceljs -> estilo do Atlas (só o que difere do padrão). */
function styleFromExcel(style: Partial<ExcelJS.Style>): SpreadsheetCellStyle | null {
  const out: SpreadsheetCellStyle = {}
  const font = style.font
  if (font?.bold) out.bold = true
  if (font?.italic) out.italic = true
  if (typeof font?.size === 'number' && Number.isFinite(font.size)) out.fontSize = Math.round(font.size)
  const fontColor = normalizeHexColor((font?.color as { argb?: string } | undefined)?.argb)
  if (fontColor) out.fontColor = fontColor
  const fill = style.fill as { fgColor?: { argb?: string }; pattern?: string } | undefined
  if (fill && (fill.pattern === 'solid' || fill.pattern === 'darkVertical' || fill.pattern === 'darkHorizontal')) {
    const fillColor = normalizeHexColor(fill.fgColor?.argb)
    if (fillColor) out.fill = fillColor
  }
  const alignment = style.alignment
  if (alignment?.horizontal === 'left' || alignment?.horizontal === 'center' || alignment?.horizontal === 'right') out.align = alignment.horizontal
  if (alignment?.vertical === 'top' || alignment?.vertical === 'middle' || alignment?.vertical === 'bottom') out.valign = alignment.vertical
  const border = style.border
  if (border) {
    const b: NonNullable<SpreadsheetCellStyle['border']> = {}
    if (border.top?.style) b.top = true
    if (border.right?.style) b.right = true
    if (border.bottom?.style) b.bottom = true
    if (border.left?.style) b.left = true
    if (Object.keys(b).length > 0) out.border = b
  }
  return Object.keys(out).length > 0 ? out : null
}

/** Estilo do Atlas -> célula do exceljs. */
function applyCellStyle(cell: ExcelJS.Cell, style: SpreadsheetCellStyle): void {
  const font: Partial<ExcelJS.Font> = {}
  if (style.bold) font.bold = true
  if (style.italic) font.italic = true
  if (style.fontSize) font.size = style.fontSize
  if (style.fontColor) font.color = { argb: `FF${style.fontColor.slice(1)}` }
  if (Object.keys(font).length > 0) cell.font = font as ExcelJS.Font
  if (style.fill) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${style.fill.slice(1)}` } }
  const alignment: Partial<ExcelJS.Alignment> = {}
  if (style.align) alignment.horizontal = style.align
  if (style.valign) alignment.vertical = style.valign
  if (Object.keys(alignment).length > 0) cell.alignment = alignment as ExcelJS.Alignment
  if (style.border) {
    const thin = { style: 'thin' as const }
    cell.border = {
      top: style.border.top ? thin : undefined,
      right: style.border.right ? thin : undefined,
      bottom: style.border.bottom ? thin : undefined,
      left: style.border.left ? thin : undefined,
    }
  }
}

/** Largura do Excel (unidades) -> px na tela. */
export function excelWidthToPx(width: number): number {
  return Math.max(8, Math.min(400, Math.round(width * 7 + 5)))
}

/** px na tela -> largura do Excel (unidades). */
export function pxToExcelWidth(px: number): number {
  return Math.max(1, (px - 5) / 7)
}

/** Altura em pontos (Excel) -> px na tela. */
export function excelHeightToPx(pt: number): number {
  return Math.max(12, Math.min(200, Math.round((pt * 96) / 72)))
}

/* ---------------- nomes definidos ---------------- */

/**
 * Lê os nomes definidos do arquivo (`xl/workbook.xml`) que apontam para
 * a planilha importada — ex.: `For` -> `K12`. O exceljs expõe os nomes
 * numa estrutura confusa (`wb.definedNames.matrixMap`), então o XML é
 * lido direto do ZIP com o adm-zip (que já é dependência do núcleo).
 */
function extractDefinedNames(buffer: Buffer, sheetName: string): Map<string, string> {
  const map = new Map<string, string>()
  try {
    const zip = new AdmZip(buffer)
    const entry = zip.getEntry('xl/workbook.xml')
    if (!entry) return map
    const xml = entry.getData().toString('utf8')
    const re = /<definedName[^>]*\sname="([^"]+)"[^>]*>([^<]*)<\/definedName>/g
    let m: RegExpExecArray | null
    while ((m = re.exec(xml)) !== null) {
      const target = m[2].trim()
      const tm = /^(?:'([^']+)'|([^!]+))!\$?([A-Z]{1,3})\$?([0-9]+)$/i.exec(target)
      if (!tm) continue
      const sheet = tm[1] ?? tm[2]
      if (sheet.toLowerCase() !== sheetName.toLowerCase()) continue
      map.set(m[1].toUpperCase(), `${tm[3].toUpperCase()}${tm[4]}`)
    }
  } catch {
    // Sem nomes definidos — segue sem eles.
  }
  return map
}

/* ---------------- importar ---------------- */

/**
 * Lê um .xlsx (buffer) e converte a PRIMEIRA planilha para os dados do
 * Atlas (células + layout). Fórmulas traduzidas continuam vivas; as que
 * não têm tradução ficam com o valor calculado e entram nos avisos.
 */
export async function importXlsxBuffer(buffer: Buffer): Promise<XlsxImportResult> {
  // Um .xlsx de verdade é um ZIP (começa com "PK\x03\x04"). Sem isso, o
  // leitor aceitaria até um .txt renomeado como se fosse planilha.
  if (buffer.length < 4 || buffer[0] !== 0x50 || buffer[1] !== 0x4b || buffer[2] !== 0x03 || buffer[3] !== 0x04) {
    throw new Error('xlsx-invalido: o arquivo não é um .xlsx válido')
  }
  let workbook: ExcelJS.Workbook
  try {
    workbook = new ExcelJS.Workbook()
    await workbook.xlsx.load(buffer as unknown as ArrayBuffer)
  } catch {
    throw new Error('xlsx-invalido: não consegui ler este arquivo .xlsx')
  }
  const sheetName = workbook.worksheets[0]?.name
  if (!sheetName) throw new Error('xlsx-vazio: o arquivo não tem nenhuma planilha')
  const ws = workbook.worksheets[0]
  const sheetCount = workbook.worksheets.length
  const definedNames = extractDefinedNames(buffer, sheetName)
  const cells: Record<string, string> = {}
  const styles: Record<string, SpreadsheetCellStyle> = {}
  const warnings: XlsxImportWarning[] = []
  if (sheetCount > 1) {
    warnings.push({ ref: 'A1', reason: `o arquivo tem ${sheetCount} planilhas — só a primeira ("${sheetName}") foi importada` })
  }
  // Mesclagens (o exceljs guarda em `ws.model.merges`, ex.: ['B1:D1']).
  const merges = (((ws as unknown as { model?: { merges?: unknown } }).model?.merges as string[] | undefined) ?? [])
    .filter((m): m is string => typeof m === 'string' && /^[A-Z]{1,3}[0-9]{1,4}:[A-Z]{1,3}[0-9]{1,4}$/.test(m))
    .slice(0, SHEET_MAX_MERGES)
  // Larguras de coluna (unidades do Excel -> px).
  const colWidths: Record<string, number> = {}
  for (const col of ws.columns ?? []) {
    if (typeof col.width !== 'number' || !Number.isFinite(col.width)) continue
    const idx = (col.number ?? 0) - 1
    if (idx < 0 || idx >= SHEET_MAX_LAYOUT_COLS) continue
    colWidths[String(idx)] = excelWidthToPx(col.width)
  }
  // Alturas de linha (pontos -> px).
  const rowHeights: Record<string, number> = {}
  const maxRow = Math.min(ws.rowCount, SHEET_MAX_LAYOUT_ROWS)
  for (let r = 1; r <= maxRow; r++) {
    const height = ws.getRow(r).height
    if (typeof height === 'number' && Number.isFinite(height)) rowHeights[String(r - 1)] = excelHeightToPx(height)
  }
  // Células: conteúdo + estilo. `includeEmpty` visita também as células
  // vazias que só têm formatação (os quadros cinzas de entrada).
  let contentCount = 0
  ws.eachRow({ includeEmpty: true }, (row, rowNumber) => {
    if (rowNumber > SHEET_MAX_LAYOUT_ROWS) return
    row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
      if (colNumber > SHEET_MAX_LAYOUT_COLS) return
      const ref = cell.address
      const style = styleFromExcel(cell.style)
      if (style && Object.keys(styles).length < SHEET_MAX_STYLES) styles[ref] = style
      if (contentCount >= SHEET_MAX_CELLS) return
      const formula = typeof cell.formula === 'string' && cell.formula !== '' ? cell.formula : null
      if (formula) {
        const translated = translateExcelFormulaToAtlas(`=${formula}`, { sheetName, definedNames })
        if (translated) {
          cells[ref] = translated
          contentCount++
        } else {
          const cached = excelValueToText(cell.result as ExcelJS.CellValue)
          if (cached !== null) {
            cells[ref] = cached
            contentCount++
          }
          warnings.push({ ref, reason: `a fórmula ${formula} não tem tradução no motor do Atlas — ficou o valor calculado` })
        }
      } else {
        const text = excelValueToText(cell.value)
        if (text !== null) {
          cells[ref] = text
          contentCount++
        }
      }
    })
  })
  if (contentCount >= SHEET_MAX_CELLS) {
    warnings.push({ ref: 'A1', reason: `a planilha tem mais de ${SHEET_MAX_CELLS} células — só as primeiras foram importadas` })
  }
  const data = normalizeSpreadsheetData({ cells, merges, colWidths, rowHeights, styles })
  return { sheetName, sheetCount, data, warnings }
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
 * Monta um .xlsx (buffer) a partir dos dados da planilha do Atlas
 * (células + layout). As fórmulas voltam em inglês; as que não têm
 * tradução viram o valor calculado. Devolve o buffer e os avisos (refs
 * que perderam a fórmula).
 */
export async function exportXlsxBuffer(data: SpreadsheetSheetData, locale: Locale = 'pt-BR'): Promise<{ buffer: Buffer; warnings: XlsxImportWarning[] }> {
  const clean = normalizeSpreadsheetData(data)
  const results = evaluateSheet(clean.cells)
  const warnings: XlsxImportWarning[] = []
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet(translate(locale, 'sheets.xlsx.tabName'))
  for (const [idx, px] of Object.entries(clean.colWidths ?? {})) {
    ws.getColumn(Number(idx) + 1).width = pxToExcelWidth(px)
  }
  for (const [idx, px] of Object.entries(clean.rowHeights ?? {})) {
    ws.getRow(Number(idx) + 1).height = (px * 72) / 96
  }
  for (const merge of clean.merges ?? []) {
    try {
      ws.mergeCells(merge)
    } catch {
      // Mescla inválida — ignora, sem quebrar a exportação.
    }
  }
  const mergeMap = spreadsheetMergeMap(clean)
  for (const [ref, raw] of Object.entries(clean.cells)) {
    const merged = mergeMap.get(ref)
    if (merged && 'covered' in merged) continue // valor fica na célula mestra da mescla
    const cell = ws.getCell(ref)
    if (raw.trim().startsWith('=')) {
      const translated = translateAtlasFormulaToExcel(raw)
      const cached = atlasResultToXlsxValue(results[ref], raw)
      if (translated) {
        cell.value = { formula: translated.slice(1), result: cached ?? undefined }
      } else {
        if (cached !== null) cell.value = cached
        warnings.push({ ref, reason: `a fórmula ${raw} não tem tradução para o Excel — ficou o valor calculado` })
      }
    } else {
      const value = atlasResultToXlsxValue(results[ref], raw)
      if (value !== null) cell.value = value
    }
  }
  // Estilos — inclusive de células vazias (os quadros de entrada).
  for (const [ref, style] of Object.entries(clean.styles ?? {})) {
    applyCellStyle(ws.getCell(ref), style)
  }
  const out = await wb.xlsx.writeBuffer()
  return { buffer: Buffer.from(out), warnings }
}
