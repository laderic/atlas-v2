/**
 * Conteúdo de card (documento Tiptap JSON) — Fase 1.
 *
 * O modelo é o mesmo do Atlas antigo: o corpo é um `doc` com parágrafos de
 * texto, nós `mention` (attrs.id = id do card mencionado, attrs.label) e
 * nós `tagMention` (attrs.label = a tag). Tudo que o app precisa saber
 * sobre menções e tags sai daqui, por funções puras — sem tocar no banco.
 *
 * Tags vivem num parágrafo final que só contém `tagMention`s; menções vivem
 * nos parágrafos de texto (ou num parágrafo próprio, quando inseridas pelo
 * seletor). O editor de texto simples edita só os parágrafos de texto e
 * preserva os demais nós.
 */
import type { CardContent } from '../types'

export interface TiptapNode {
  type?: string
  text?: string
  attrs?: Record<string, unknown>
  content?: TiptapNode[]
}

function isDoc(value: unknown): value is TiptapNode {
  return typeof value === 'object' && value !== null && (value as TiptapNode).type === 'doc'
}

export function asDoc(content: CardContent | TiptapNode | null | undefined): TiptapNode {
  if (isDoc(content)) return content
  return { type: 'doc', content: [{ type: 'paragraph' }] }
}

/** Texto puro de um nó (menções viram `@Rótulo`, tags `#rótulo`). */
export function plainText(node: TiptapNode | undefined): string {
  if (!node) return ''
  if (node.type === 'text') return node.text ?? ''
  if (node.type === 'mention') return `@${String(node.attrs?.label ?? '')}`
  if (node.type === 'tagMention') return `#${String(node.attrs?.label ?? '')}`
  const blocks = new Set(['paragraph', 'heading', 'listItem', 'blockquote', 'codeBlock'])
  const inner = (node.content ?? []).map(plainText).join('')
  return blocks.has(node.type ?? '') ? inner + '\n' : inner
}

/** Só o texto digitado (sem menções/tags) — é o que o textarea edita. */
export function docText(content: CardContent | TiptapNode | null | undefined): string {
  const doc = asDoc(content)
  const lines: string[] = []
  for (const p of doc.content ?? []) {
    if (p.type !== 'paragraph') continue
    const text = (p.content ?? [])
      .filter((n) => n.type === 'text')
      .map((n) => n.text ?? '')
      .join('')
    lines.push(text)
  }
  // Remove linhas vazias finais (o doc vazio tem um parágrafo vazio).
  while (lines.length > 1 && lines[lines.length - 1] === '') lines.pop()
  return lines.join('\n')
}

/** IDs dos cards mencionados no documento. */
export function extractMentions(content: CardContent | TiptapNode | null | undefined, out = new Set<string>()): Set<string> {
  const walk = (node: TiptapNode | undefined): void => {
    if (!node) return
    if (node.type === 'mention' && typeof node.attrs?.id === 'string') out.add(node.attrs.id)
    for (const c of node.content ?? []) walk(c)
  }
  walk(asDoc(content))
  return out
}

/** Tags do documento (`tagMention`), normalizadas, sem duplicar. */
export function extractTags(content: CardContent | TiptapNode | null | undefined): string[] {
  const seen = new Set<string>()
  const tags: string[] = []
  const walk = (node: TiptapNode | undefined): void => {
    if (!node) return
    if (node.type === 'tagMention' && typeof node.attrs?.label === 'string') {
      const tag = normalizeTag(node.attrs.label)
      if (tag && !seen.has(tag)) {
        seen.add(tag)
        tags.push(tag)
      }
    }
    for (const c of node.content ?? []) walk(c)
  }
  walk(asDoc(content))
  return tags
}

export function normalizeTag(raw: string): string {
  return raw.trim().replace(/^#+/, '').trim().toLowerCase()
}

/** Parágrafo final de tags (só `tagMention`s) ou `null`. */
function tagParagraph(doc: TiptapNode): TiptapNode | null {
  const last = (doc.content ?? [])[(doc.content ?? []).length - 1]
  if (!last || last.type !== 'paragraph') return null
  const children = last.content ?? []
  if (children.length === 0) return null
  if (!children.every((n) => n.type === 'tagMention')) return null
  return last
}

/** Devolve o doc com as tags substituídas (parágrafo final gerenciado). */
export function setTags(content: CardContent | TiptapNode | null | undefined, tags: string[]): CardContent {
  const doc = asDoc(content)
  const clean = [...new Set(tags.map(normalizeTag).filter(Boolean))]
  const paragraphs = (doc.content ?? []).filter((p) => p !== tagParagraph(doc))
  // Parágrafo vazio final de um doc só com tags não faz falta.
  while (paragraphs.length > 1 && isEmptyParagraph(paragraphs[paragraphs.length - 1])) paragraphs.pop()
  if (clean.length === 0) {
    if (paragraphs.length === 0) paragraphs.push({ type: 'paragraph' })
    return { type: 'doc', content: paragraphs }
  }
  paragraphs.push({
    type: 'paragraph',
    content: clean.map((t) => ({ type: 'tagMention', attrs: { label: t } })),
  })
  return { type: 'doc', content: paragraphs }
}

function isEmptyParagraph(p: TiptapNode): boolean {
  return p.type === 'paragraph' && (p.content ?? []).length === 0
}

/** Cria um doc a partir de texto puro (um parágrafo por linha). */
export function docFromText(text: string): CardContent {
  const lines = text.split('\n')
  return {
    type: 'doc',
    content: lines.map((line) => ({
      type: 'paragraph',
      content: line ? [{ type: 'text', text: line }] : [],
    })),
  }
}

/**
 * Substitui os parágrafos de texto do doc, preservando menções e o parágrafo
 * de tags. É o que o editor de texto simples usa a cada tecla.
 */
export function setBodyText(content: CardContent | TiptapNode | null | undefined, text: string): CardContent {
  const doc = asDoc(content)
  const tags = tagParagraph(doc)
  const mentions: TiptapNode[] = []
  for (const p of doc.content ?? []) {
    if (p === tags) continue
    for (const n of p.content ?? []) {
      if (n.type === 'mention') mentions.push(n)
    }
  }
  const next = docFromText(text) as TiptapNode
  const paragraphs = next.content ?? []
  if (mentions.length > 0) {
    paragraphs.push({ type: 'paragraph', content: mentions })
  }
  if (tags) paragraphs.push(tags)
  return { type: 'doc', content: paragraphs }
}

/** Adiciona uma menção (sem duplicar o mesmo card). */
export function addMention(content: CardContent | TiptapNode | null | undefined, cardId: string, label: string): CardContent {
  const doc = asDoc(content)
  if (extractMentions(doc).has(cardId)) return doc as unknown as CardContent
  const paragraphs = [...(doc.content ?? [])]
  const mention: TiptapNode = { type: 'mention', attrs: { id: cardId, label } }
  // Anexa ao último parágrafo de texto que já tenha menções, ou cria um.
  const tags = tagParagraph(doc)
  let target: TiptapNode | null = null
  for (let i = paragraphs.length - 1; i >= 0; i--) {
    const p = paragraphs[i]
    if (p === tags) continue
    if ((p.content ?? []).some((n) => n.type === 'mention')) {
      target = p
      break
    }
  }
  if (!target) {
    target = { type: 'paragraph', content: [] }
    if (tags) paragraphs.splice(paragraphs.length - 1, 0, target)
    else paragraphs.push(target)
  }
  target.content = [...(target.content ?? []), mention]
  return { type: 'doc', content: paragraphs }
}

/** Remove a menção a um card (o parágrafo vazio some). */
export function removeMention(content: CardContent | TiptapNode | null | undefined, cardId: string): CardContent {
  const doc = asDoc(content)
  const paragraphs = (doc.content ?? [])
    .map((p) => ({
      ...p,
      content: (p.content ?? []).filter((n) => !(n.type === 'mention' && n.attrs?.id === cardId)),
    }))
    .filter((p) => !(p.type === 'paragraph' && (p.content ?? []).length === 0))
  if (paragraphs.length === 0) paragraphs.push({ type: 'paragraph', content: [] })
  return { type: 'doc', content: paragraphs }
}

/* ---------------- sugestão ao digitar @ e # (0.2.1) ---------------- */

export interface TextTrigger {
  kind: 'mention' | 'tag'
  /** Texto já digitado depois do @ ou do # (pode ter espaços, no caso de @). */
  query: string
  /** Índice do @ ou do # no texto. */
  start: number
  /** Índice do cursor (fim do que foi digitado). */
  end: number
}

/**
 * Detecta um gatilho de sugestão no texto, na posição do cursor.
 * - `@` abre sugestão de cards: a consulta pode ter espaços (títulos de
 *   card têm espaços), e termina na quebra de linha ou no cursor.
 * - `#` abre sugestão/criação de tag: a consulta não pode ter espaços.
 * O gatilho só vale se o @ ou # estiver no início do texto ou logo depois
 * de um espaço/quebra de linha (evita disparar em e-mail, por exemplo).
 */
export function findTrigger(text: string, cursor: number): TextTrigger | null {
  const before = text.slice(0, Math.max(0, Math.min(cursor, text.length)))
  const lineStart = before.lastIndexOf('\n') + 1
  const line = before.slice(lineStart)
  // Procura o último @ ou # da linha.
  let at = -1
  let hash = -1
  for (let i = line.length - 1; i >= 0; i--) {
    if (line[i] === '@' && at === -1) at = i
    if (line[i] === '#' && hash === -1) hash = i
    if (at !== -1 && hash !== -1) break
  }
  const idx = Math.max(at, hash)
  if (idx === -1) return null
  const kind: TextTrigger['kind'] = idx === at ? 'mention' : 'tag'
  const query = line.slice(idx + 1)
  // O gatilho precisa começar no início da linha ou depois de espaço.
  if (idx > 0 && line[idx - 1] !== ' ' && line[idx - 1] !== '\t') return null
  // Tag não aceita espaço na consulta; menção aceita (título com espaços).
  if (kind === 'tag' && /[\s]/.test(query)) return null
  if (query.length > 80) return null
  return { kind, query, start: lineStart + idx, end: cursor }
}

/** Substitui o trecho [start, end) do texto por `replacement`. */
export function replaceRange(text: string, start: number, end: number, replacement: string): string {
  return text.slice(0, start) + replacement + text.slice(end)
}
