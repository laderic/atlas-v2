import type { SheetField } from '../types'
import { calcError, evaluateCalc, normalizeCalcName, parseCalc, type CalcResult } from './calcEngine'

/**
 * Campo calculado da ficha simples (0.6.56) — adaptador de sintaxe do
 * motor de conta único (calcEngine.ts, Fase 5 item 34). A conta em
 * português simples referencia outros campos pelo nome — "10 + Destreza +
 * Armadura", "[Bônus de ataque] + Força", "MÍNIMO(PV; 20)". O resultado
 * muda sozinho quando um campo da conta muda.
 *
 * Nome com espaço vai entre colchetes; nome de uma palavra só pode ir
 * solto. A comparação ignora acento e maiúscula. Operadores + − × ÷
 * (ou * e /), parênteses e as funções MÍNIMO, MÁXIMO, MÉDIA e SOMA com
 * argumentos separados por ; — como na planilha. Aqui fica só o que é da
 * ficha: achar o campo pelo nome, o valor numérico de cada tipo de campo
 * e traduzir o erro do motor para os códigos de sempre.
 */

export interface SheetFormulaResult {
  value: number | null
  /** Código do erro ('formula-campo', 'formula-sintaxe', 'formula-ciclo', 'formula-divisao'), ou null. */
  error: string | null
}

/** Nome comparável: sem acento, minúsculo, espaços colapsados. */
export const normalizeSheetFieldName = normalizeCalcName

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

/** Avalia a conta do campo calculado contra os campos da ficha inteira. */
export function evaluateSheetFormula(formula: string, allFields: SheetField[], seen: Set<string> = new Set()): SheetFormulaResult {
  const text = formula.trim()
  if (text === '') return { value: null, error: null }
  const body = text.startsWith('=') ? text.slice(1) : text
  const parsed = parseCalc(body, 'field')
  if (!parsed) return { value: null, error: 'formula-sintaxe' }

  const byName = new Map<string, SheetField>()
  for (const field of allFields) {
    const key = normalizeSheetFieldName(field.label)
    if (!byName.has(key)) byName.set(key, field)
    const compact = key.replace(/\s+/g, '')
    if (!byName.has(compact)) byName.set(compact, field)
  }

  const resolveName = (name: string): CalcResult => {
    const key = normalizeSheetFieldName(name)
    const field = byName.get(key) ?? byName.get(key.replace(/\s+/g, ''))
    if (!field) return calcError('formula-campo', 'não achei um campo da conta (confira o nome)')
    if (field.kind === 'calculated' && seen.has(field.id)) {
      return calcError('formula-ciclo', 'a conta depende dela mesma')
    }
    const value = sheetFieldNumericValue(field, allFields, seen)
    if (value === null) {
      return field.kind === 'calculated'
        ? calcError('formula-ciclo', 'a conta depende dela mesma')
        : calcError('formula-campo', 'não achei um campo da conta (confira o nome)')
    }
    return { ok: true, value }
  }

  const result = evaluateCalc(parsed.expr, { dialect: 'field', resolveName })
  if (!result.ok) return { value: null, error: result.error.split(':')[0] }
  // Sobra depois da conta ("10 20"): sintaxe — salvo quando a conta em
  // si já tinha um erro para explicar, que é o que volta acima.
  if (parsed.trailing) return { value: null, error: 'formula-sintaxe' }
  const value = typeof result.value === 'number' ? result.value : 0
  return { value: Math.round(value * 10000) / 10000, error: null }
}

/** Resultado para mostrar: inteiro sem casa, senão até 2 casas com vírgula. */
export function formatSheetNumber(value: number): string {
  const rounded = Math.round(value * 100) / 100
  return String(rounded).replace('.', ',')
}
