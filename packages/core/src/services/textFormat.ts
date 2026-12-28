/**
 * Tamanho de letra por trecho e títulos (1.0.30/1.0.31, pedido do
 * laderic testando o Aa de tela inteira): selecionar um pedaço do
 * texto e aumentar/diminuir só ele — o resto fica como estava.
 *
 * A marca mora NO PRÓPRIO TEXTO, como o trecho secreto `||…||`
 * (0.6.28): nada de tabela nova nem formato novo de save — texto
 * antigo abre igual, e o save viaja como sempre. No editor os
 * marcadores aparecem discretos (nada de sintaxe escondida para
 * decorar); na leitura, na Wiki e no livro eles somem e só o
 * tamanho fica.
 *
 * - `{-trecho-}` pequeno · `{+trecho+}` grande · `{++trecho++}` maior
 * - Título de verdade é o começo da linha: `# `, `## `, `### `
 *   (o `#` com espaço depois — `#tag` continua sendo tag).
 *
 * Sem aninhar: marcador dentro de trecho é texto comum. Marcador
 * sem fechamento também é texto comum — escrever `{+` solto não
 * quebra nada. Trecho não atravessa linha: aplicar numa seleção de
 * várias linhas marca cada linha por si (o documento do card guarda
 * um parágrafo por linha, e assim cada parágrafo se basta).
 */

export type SpanSize = 'pequeno' | 'grande' | 'maior'

export const SPAN_SIZES: readonly SpanSize[] = ['pequeno', 'grande', 'maior']

/** Quanto o trecho cresce/encolhe em relação à letra da tela. */
export const SPAN_SCALE: Record<SpanSize, number> = {
  pequeno: 0.85,
  grande: 1.25,
  maior: 1.5,
}

const MARKERS: Record<SpanSize, { open: string; close: string }> = {
  pequeno: { open: '{-', close: '-}' },
  grande: { open: '{+', close: '+}' },
  maior: { open: '{++', close: '++}' },
}

/** Um pedaço do texto cru para a tela pintar (marcadores inclusos). */
export interface SpanRun {
  text: string
  /** Tamanho do trecho; `null` = letra normal da tela. */
  size: SpanSize | null
  /** `true` nos marcadores em si (a tela mostra discretos). */
  marker: boolean
}

interface SpanHit {
  size: SpanSize
  /** Início do marcador de abertura. */
  start: number
  /** Início do conteúdo. */
  contentStart: number
  /** Fim do conteúdo (início do marcador de fechamento). */
  contentEnd: number
  /** Fim do marcador de fechamento. */
  end: number
}

/** Todos os trechos marcados de um texto, na ordem, sem sobrepor. */
function spanHits(text: string): SpanHit[] {
  const hits: SpanHit[] = []
  let i = 0
  while (i < text.length) {
    // Abertura mais longa primeiro: `{++` é "maior", não "grande" + `+`.
    let size: SpanSize | null = null
    for (const candidate of ['maior', 'grande', 'pequeno'] as SpanSize[]) {
      if (text.startsWith(MARKERS[candidate].open, i)) {
        size = candidate
        break
      }
    }
    if (!size) {
      i++
      continue
    }
    const { open, close } = MARKERS[size]
    const contentStart = i + open.length
    const closeAt = text.indexOf(close, contentStart)
    const lineEnd = text.indexOf('\n', contentStart)
    // Sem fechamento na mesma linha, ou conteúdo vazio: texto comum.
    if (closeAt === -1 || closeAt === contentStart || (lineEnd !== -1 && closeAt > lineEnd)) {
      i = contentStart
      continue
    }
    hits.push({ size, start: i, contentStart, contentEnd: closeAt, end: closeAt + close.length })
    i = closeAt + close.length
  }
  return hits
}

/**
 * O texto cru separado em pedaços para pintar: trecho marcado com o
 * seu tamanho, marcador discreto e o resto normal. Juntando os
 * `text` de todos os pedaços, volta o texto original, caractere a
 * caractere — é o que o editor usa para o cursor não desalinhar.
 */
export function parseSpanRuns(text: string): SpanRun[] {
  const runs: SpanRun[] = []
  let last = 0
  for (const hit of spanHits(text)) {
    if (hit.start > last) runs.push({ text: text.slice(last, hit.start), size: null, marker: false })
    runs.push({ text: text.slice(hit.start, hit.contentStart), size: hit.size, marker: true })
    runs.push({ text: text.slice(hit.contentStart, hit.contentEnd), size: hit.size, marker: false })
    runs.push({ text: text.slice(hit.contentEnd, hit.end), size: hit.size, marker: true })
    last = hit.end
  }
  if (last < text.length) runs.push({ text: text.slice(last), size: null, marker: false })
  return runs
}

/** O texto sem os marcadores de trecho (leitura, contagem, resumo). */
export function stripSpanMarkers(text: string): string {
  if (!text.includes('{')) return text
  return parseSpanRuns(text)
    .filter((run) => !run.marker)
    .map((run) => run.text)
    .join('')
}

export interface FormatEdit {
  text: string
  /** Seleção depois da edição (o trecho continua selecionado). */
  start: number
  end: number
}

/**
 * Aplica (ou tira, com `size = null`) o tamanho no trecho
 * selecionado. Trecho já marcado que a seleção encosta perde a marca
 * antiga antes — aplicar de novo troca o tamanho, nunca aninha.
 * Espaço nas bordas fica fora da marca. Sem seleção, insere o par de
 * marcadores com o cursor no meio, pronto para digitar.
 */
export function applySpanSize(text: string, start: number, end: number, size: SpanSize | null): FormatEdit {
  const selStart = Math.max(0, Math.min(start, text.length))
  const selEnd = Math.max(selStart, Math.min(end, text.length))

  // 1) Tira as marcas que a seleção encosta (ou que contêm o cursor),
  //    ajustando a seleção para o texto sem marcadores.
  const touched = spanHits(text).filter((hit) =>
    selStart === selEnd
      ? selStart > hit.start && selStart < hit.end
      : hit.start < selEnd && hit.end > selStart,
  )
  let clean = text
  let cleanStart = selStart
  let cleanEnd = selEnd
  for (const hit of [...touched].reverse()) {
    clean = clean.slice(0, hit.start) + clean.slice(hit.contentStart, hit.contentEnd) + clean.slice(hit.end)
    const openLen = hit.contentStart - hit.start
    const closeLen = hit.end - hit.contentEnd
    const shift = (pos: number) => {
      if (pos <= hit.start) return pos
      if (pos < hit.contentStart) return hit.start
      if (pos <= hit.contentEnd) return pos - openLen
      if (pos < hit.end) return hit.contentEnd - openLen
      return pos - openLen - closeLen
    }
    cleanStart = shift(cleanStart)
    cleanEnd = shift(cleanEnd)
  }
  if (size === null) return { text: clean, start: cleanStart, end: cleanEnd }

  const { open, close } = MARKERS[size]
  if (cleanStart === cleanEnd) {
    const next = clean.slice(0, cleanStart) + open + close + clean.slice(cleanStart)
    const cursor = cleanStart + open.length
    return { text: next, start: cursor, end: cursor }
  }

  // 2) Marca cada linha da seleção por si, com o espaço das bordas fora.
  const selected = clean.slice(cleanStart, cleanEnd)
  const lines = selected.split('\n')
  let offset = 0
  let firstContent = -1
  let lastContentEnd = -1
  const marked = lines.map((line) => {
    const lead = line.length - line.trimStart().length
    const trail = line.length - line.trimEnd().length
    if (lead + trail >= line.length) {
      offset += line.length + 1
      return line
    }
    const core = line.slice(lead, line.length - trail)
    if (firstContent === -1) firstContent = offset + lead + open.length
    lastContentEnd = offset + lead + open.length + core.length
    offset += line.length + open.length + close.length + 1
    return line.slice(0, lead) + open + core + close + line.slice(line.length - trail)
  })
  const next = clean.slice(0, cleanStart) + marked.join('\n') + clean.slice(cleanEnd)
  if (firstContent === -1) return { text: clean, start: cleanStart, end: cleanEnd }
  return { text: next, start: cleanStart + firstContent, end: cleanStart + lastContentEnd }
}

/** O tamanho do trecho onde a seleção está, se houver um só. */
export function spanSizeAt(text: string, start: number, end: number): SpanSize | null {
  const hits = spanHits(text).filter((hit) =>
    start === end ? start > hit.start && start < hit.end : hit.start < end && hit.end > start,
  )
  return hits.length === 1 ? hits[0].size : null
}

/* ---------------- títulos de verdade (1.0.31) ---------------- */

/**
 * Título é o começo da linha: `# `, `## `, `### ` (como no Markdown
 * que o Atlas já importa/exporta). O `#` precisa do espaço depois —
 * `#tag` continua sendo tag, e `#` no meio da linha é texto comum.
 * Aplicar vale para a linha do cursor (ou todas as linhas da
 * seleção); "Parágrafo" tira o título e volta ao normal.
 */
export type HeadingLevel = 1 | 2 | 3

export const HEADING_LEVELS: readonly HeadingLevel[] = [1, 2, 3]

/** Quanto o título cresce em relação à letra da tela. */
export const HEADING_SCALE: Record<HeadingLevel, number> = {
  1: 1.7,
  2: 1.45,
  3: 1.25,
}

const HEADING_RE = /^(#{1,3}) (.*)$/

/** O nível de título de uma linha, ou `null` se é parágrafo comum. */
export function headingLevelOfLine(line: string): HeadingLevel | null {
  const match = HEADING_RE.exec(line)
  return match ? (match[1].length as HeadingLevel) : null
}

/** Quantos caracteres o prefixo do título ocupa na linha (0 = sem título). */
export function headingPrefixLength(line: string): number {
  const level = headingLevelOfLine(line)
  return level ? level + 1 : 0
}

/** O nível de título da linha onde a posição está. */
export function headingLevelAt(text: string, pos: number): HeadingLevel | null {
  const lineStart = text.lastIndexOf('\n', Math.max(0, pos - 1)) + 1
  const lineEnd = text.indexOf('\n', lineStart)
  return headingLevelOfLine(text.slice(lineStart, lineEnd === -1 ? text.length : lineEnd))
}

/** O texto sem os prefixos de título (leitura, contagem, resumo). */
export function stripHeadingPrefixes(text: string): string {
  if (!text.includes('#')) return text
  return text
    .split('\n')
    .map((line) => line.slice(headingPrefixLength(line)))
    .join('\n')
}

/** O texto limpo de toda a formatação de tamanho e título. */
export function stripTextFormat(text: string): string {
  return stripSpanMarkers(stripHeadingPrefixes(text))
}

/**
 * Aplica (ou tira, com `level = null`) o título nas linhas que a
 * seleção encosta — sem seleção, na linha do cursor. Linha vazia no
 * meio da seleção fica como está. A seleção acompanha o texto.
 */
export function applyHeading(text: string, start: number, end: number, level: HeadingLevel | null): FormatEdit {
  const selStart = Math.max(0, Math.min(start, text.length))
  const selEnd = Math.max(selStart, Math.min(end, text.length))
  const lines = text.split('\n')
  let lineStart = 0
  let deltaBeforeStart = 0
  let deltaBeforeEnd = 0
  const out = lines.map((line) => {
    const lineEnd = lineStart + line.length
    const touched =
      selStart === selEnd
        ? selStart >= lineStart && selStart <= lineEnd
        : lineStart < selEnd && lineEnd >= selStart && !(selEnd === lineStart)
    let next = line
    if (touched && (line.trim() !== '' || selStart === selEnd)) {
      const content = line.slice(headingPrefixLength(line))
      next = level ? `${'#'.repeat(level)} ${content}` : content
    }
    const delta = next.length - line.length
    if (lineEnd < selStart || (lineStart <= selStart && selStart <= lineEnd)) {
      // A seleção dentro desta linha anda com o prefixo dela; seleção
      // antes do conteúdo cai no começo do conteúdo.
      if (selStart >= lineStart && selStart <= lineEnd) {
        deltaBeforeStart += delta
      } else if (lineEnd < selStart) {
        deltaBeforeStart += delta
      }
    }
    if (lineEnd < selEnd || (lineStart <= selEnd && selEnd <= lineEnd)) {
      deltaBeforeEnd += delta
    }
    lineStart = lineEnd + 1
    return next
  })
  const next = out.join('\n')
  const clampToContent = (pos: number) => {
    const start2 = next.lastIndexOf('\n', Math.max(0, pos - 1)) + 1
    const end2 = next.indexOf('\n', start2)
    const line = next.slice(start2, end2 === -1 ? next.length : end2)
    return Math.max(pos, start2 + headingPrefixLength(line))
  }
  return {
    text: next,
    start: clampToContent(selStart + deltaBeforeStart),
    end: clampToContent(selEnd + deltaBeforeEnd),
  }
}
