/**
 * Procurar e substituir no texto aberto (1.0.24, ideia vinda da análise
 * do Cythera): a conta pura — onde estão as ocorrências, qual é a
 * próxima/anterior e como fica o texto trocando uma ou todas — sem
 * tocar na tela. A barra do editor usa isto e aplica a troca como
 * edição nativa do textarea, então um Ctrl+Z desfaz.
 *
 * A trava de trecho: quando há seleção e a trava está ligada, procurar
 * e substituir só enxergam dentro do trecho selecionado — um
 * "substituir todos" nunca mexe no texto inteiro sem querer.
 */

export interface FindRange {
  start: number
  end: number
}

export interface FindOptions {
  /** Diferenciar maiúsculas de minúsculas (padrão: não). */
  caseSensitive?: boolean
  /** Trecho onde procurar (a trava); sem ele, o texto inteiro. */
  range?: FindRange | null
}

/** Todas as ocorrências de `query` no texto (ou só no trecho da trava). */
export function findMatches(text: string, query: string, opts: FindOptions = {}): FindRange[] {
  if (!query) return []
  const from = Math.max(0, Math.min(opts.range?.start ?? 0, text.length))
  const to = Math.max(from, Math.min(opts.range?.end ?? text.length, text.length))
  const haystack = opts.caseSensitive ? text : text.toLowerCase()
  const needle = opts.caseSensitive ? query : query.toLowerCase()
  const out: FindRange[] = []
  let at = haystack.indexOf(needle, from)
  while (at !== -1 && at + needle.length <= to) {
    out.push({ start: at, end: at + needle.length })
    at = haystack.indexOf(needle, at + Math.max(1, needle.length))
  }
  return out
}

/**
 * Índice da próxima ocorrência a partir do cursor (dá a volta no fim).
 * -1 quando não há nenhuma.
 */
export function nextMatchIndex(matches: readonly FindRange[], cursor: number): number {
  if (matches.length === 0) return -1
  const found = matches.findIndex((m) => m.start >= cursor)
  return found === -1 ? 0 : found
}

/** Índice da ocorrência anterior ao cursor (dá a volta no começo). */
export function prevMatchIndex(matches: readonly FindRange[], cursor: number): number {
  if (matches.length === 0) return -1
  for (let i = matches.length - 1; i >= 0; i--) {
    if (matches[i].start < cursor) return i
  }
  return matches.length - 1
}

export interface ReplaceAllResult {
  /** O trecho novo (só a parte procurada — texto inteiro ou seleção). */
  segment: string
  /** Quantas trocas foram feitas. */
  count: number
  /** Onde o trecho novo começa e termina no texto (para selecionar). */
  range: FindRange
}

/**
 * Substituir todos: devolve o trecho já trocado (o editor seleciona o
 * trecho e insere como edição nativa — um Ctrl+Z volta tudo). Com a
 * trava, o trecho é só a seleção e o resto do texto nem é olhado.
 */
export function replaceAllInRange(
  text: string,
  query: string,
  replacement: string,
  opts: FindOptions = {},
): ReplaceAllResult {
  const from = Math.max(0, Math.min(opts.range?.start ?? 0, text.length))
  const to = Math.max(from, Math.min(opts.range?.end ?? text.length, text.length))
  const matches = findMatches(text, query, opts)
  if (matches.length === 0) {
    return { segment: text.slice(from, to), count: 0, range: { start: from, end: to } }
  }
  let segment = ''
  let last = from
  for (const match of matches) {
    segment += text.slice(last, match.start) + replacement
    last = match.end
  }
  segment += text.slice(last, to)
  return { segment, count: matches.length, range: { start: from, end: from + segment.length } }
}
