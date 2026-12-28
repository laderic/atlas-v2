/**
 * Planilha da ficha do card — adaptador de sintaxe do motor de conta
 * único (calcEngine.ts, Fase 5 item 34). A conta em si (tokenizar,
 * precedência, funções, erros) mora no motor; aqui fica só o que é da
 * planilha: o `=` inicial, avaliar a grade inteira com referência
 * circular e o texto a mostrar na célula.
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
 *   planilha. O `error` do resultado vem no formato
 *   `codigo: mensagem em português` (códigos em locales/errors.ts,
 *   `errors.formula-*`; o renderer exibe com `translateError`).
 */

import {
  calcDisplayValue,
  calcError,
  evaluateCalc,
  parseCalc,
  type CalcResult,
  type CalcValue,
} from './calcEngine'

export {
  cellRefName,
  expandRange,
  isValidCellRef,
  parseCellRef,
  SHEET_MAX_COL,
  SHEET_MAX_ROW,
} from './calcEngine'

export type CellValue = CalcValue

export type CellResult = CalcResult

export const FORMULA_ERROR = '#ERRO'

/**
 * Avalia UMA fórmula (texto com `=` na frente). `getCell` devolve o valor
 * bruto da célula referenciada (o texto digitado nela, sem avaliar).
 */
export function evaluateFormula(formula: string, getCell: (ref: string) => CellResult): CellResult {
  const body = formula.trim().startsWith('=') ? formula.trim().slice(1) : formula.trim()
  if (body === '') return calcError('formula-syntax', 'sintaxe da fórmula inválida')
  const parsed = parseCalc(body, 'spreadsheet')
  if (!parsed || parsed.trailing) return calcError('formula-syntax', 'sintaxe da fórmula inválida')
  return evaluateCalc(parsed.expr, { dialect: 'spreadsheet', resolveName: getCell })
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
    if (evaluating.has(name)) return calcError('formula-circular', 'referência circular entre células')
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
  const parsed = parseCalc(body, 'spreadsheet')
  return parsed !== null && !parsed.trailing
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
  return calcDisplayValue(result.value)
}

/** A célula tem fórmula (começa com `=`)? */
export function isFormula(raw: string | undefined): boolean {
  return typeof raw === 'string' && raw.trim().startsWith('=')
}
