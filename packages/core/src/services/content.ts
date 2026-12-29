/**
 * Conteúdo de card (documento Tiptap JSON) — Fase 1.
 *
 * O modelo é o mesmo do Atlas antigo: o corpo é um `doc` com parágrafos de
 * texto, nós `mention` (attrs.id = id do card mencionado, attrs.label) e
 * nós `tagMention` (attrs.label = a tag). Tudo que o app precisa saber
 * sobre menções e tags sai daqui, por funções puras — sem tocar no banco.
 *
 * Tags vivem num parágrafo final que só contém `tagMention`s; menções vivem
 * EM LINHA nos parágrafos de texto (nó `mention` entre nós de texto, como
 * no Atlas antigo) — o `docText` as mostra como `@Rótulo` no textarea, e o
 * `setBodyText` as reconhece de volta pelo rótulo quando o texto é editado.
 * Tags digitadas com `#` no texto também vivem EM LINHA (nó `tagMention`
 * no parágrafo de texto, 0.2.2): o `setBodyText` as reconhece de volta
 * pelo rótulo, e a tag que passa a viver em linha sai do parágrafo final
 * (fonte única, sem duplicar). Tags criadas pela área de tags do editor
 * continuam só no parágrafo final. O editor de texto simples edita só os
 * parágrafos de texto e preserva os demais nós.
 */
import type { CardContent } from '../types'
import { segmentAutoLinks, type AutoLinkCardRef, type AutoLinkIndex } from './autoLink'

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

/** Só o texto digitado — é o que o textarea edita.
 *
 * Menções e tags aparecem EM LINHA no texto (`@Rótulo`, `#rótulo`): o
 * textarea mostra exatamente o que o usuário digitou e escolheu, como no
 * Atlas antigo. O parágrafo final só de tags não entra no texto editável
 * (as tags têm sua própria área no editor). */
export function docText(content: CardContent | TiptapNode | null | undefined): string {
  const doc = asDoc(content)
  const tags = tagParagraph(doc)
  const lines: string[] = []
  for (const p of doc.content ?? []) {
    if (p.type !== 'paragraph' || p === tags) continue
    const text = (p.content ?? [])
      .map((n) => {
        if (n.type === 'text') return n.text ?? ''
        if (n.type === 'mention') return `@${String(n.attrs?.label ?? '')}`
        if (n.type === 'tagMention') return `#${String(n.attrs?.label ?? '')}`
        return ''
      })
      .join('')
    lines.push(text)
  }
  // Linha vazia final fica (1.0.38): é o Enter no fim do texto —
  // removê-la fazia a quebra sumir e a próxima linha grudar na
  // anterior. Só o doc vazio (um parágrafo vazio) vira texto vazio.
  if (lines.length === 1 && lines[0] === '') return ''
  return lines.join('\n')
}

/** IDs dos cards mencionados no documento. */
export function extractMentions(content: CardContent | TiptapNode | null | undefined, out = new Set<string>()): Set<string> {
  const walk = (node: TiptapNode | undefined): void => {
    if (!node) return
    // Menção dentro de trecho secreto ||…|| (0.6.28) não vira link:
    // senão o backlink no card mencionado denunciaria o segredo.
    const children = node.content ?? []
    for (const c of children) {
      if (c.type === 'mention' && typeof c.attrs?.id === 'string' && !inlineNodeInSecret(children, c)) {
        out.add(c.attrs.id)
      }
      walk(c)
    }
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
    // Tag dentro de trecho secreto ||…|| (0.6.28) não entra na lista
    // de tags do mundo — ela só existe dentro do segredo.
    const children = node.content ?? []
    for (const c of children) {
      if (c.type === 'tagMention' && typeof c.attrs?.label === 'string' && !inlineNodeInSecret(children, c)) {
        const tag = normalizeTag(c.attrs.label)
        if (tag && !seen.has(tag)) {
          seen.add(tag)
          tags.push(tag)
        }
      }
      walk(c)
    }
  }
  walk(asDoc(content))
  return tags
}

/**
 * Tags do mundo com contagem, a partir de cards já lidos (0.6.63,
 * item 15): quem já tem a lista na mão (abrir o mundo, Estatísticas)
 * não relê todos os cards do banco só para contar tag. Ordenado por
 * uso, depois nome — o mesmo jeito de sempre.
 */
export function countCardTags(
  cards: readonly { content?: CardContent | TiptapNode | null; tags?: readonly string[] }[],
): { tag: string; count: number }[] {
  const counts = new Map<string, number>()
  for (const card of cards) {
    // Resumo leve (1.0.18) já traz as tags; card completo extrai.
    for (const tag of card.tags ?? extractTags(card.content)) {
      counts.set(tag, (counts.get(tag) ?? 0) + 1)
    }
  }
  return [...counts.entries()]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag))
}

/**
 * Junta à contagem as tags que existem sozinhas (1.0.7): criadas pelo
 * botão "+ Tag" (ou com descrição guardada) e ainda sem card nenhum
 * entram com 0, na mesma ordem de sempre (uso, depois nome). Quem já
 * está na contagem mantém o número dela.
 */
export function mergeTagCounts(
  counts: readonly { tag: string; count: number }[],
  extraTagNames: readonly string[],
): { tag: string; count: number }[] {
  const byTag = new Map(counts.map((c) => [c.tag, c.count]))
  for (const raw of extraTagNames) {
    const tag = normalizeTag(raw)
    if (tag && !byTag.has(tag)) byTag.set(tag, 0)
  }
  return [...byTag.entries()]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag))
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

/** Devolve o doc com as tags substituídas (parágrafo final gerenciado).
 * Também tira do texto as tags em linha que saíram da lista — ex.: clicar
 * no × do chip de uma tag que foi inserida no texto com `#` a remove do
 * texto junto, senão ela voltaria a aparecer na próxima edição. */
export function setTags(content: CardContent | TiptapNode | null | undefined, tags: string[]): CardContent {
  const doc = asDoc(content)
  const clean = [...new Set(tags.map(normalizeTag).filter(Boolean))]
  const cleanSet = new Set(clean)
  const tagPara = tagParagraph(doc)
  const paragraphs = (doc.content ?? [])
    .filter((p) => p !== tagPara)
    .map((p) => {
      if (p.type !== 'paragraph') return p
      const children = (p.content ?? []).filter(
        (n) => !(n.type === 'tagMention' && !cleanSet.has(normalizeTag(String(n.attrs?.label ?? '')))),
      )
      return { ...p, content: children }
    })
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
 * Normaliza os parágrafos de texto de um doc (0.2.5) — corrige menções
 * grudadas e duplicadas, como as do card "Vicente Viscond":
 * "@Mago@Elkasia@Mago@Magia Runica@Magia Runica…".
 *
 * Como isso acontecia: o `addMention` (botão "+ Mencionar card") anexava
 * a menção no fim do último parágrafo e só punha um espaço antes dela
 * quando o nó anterior era texto — quando o anterior já era uma menção,
 * nada separava as duas, e cada menção nova grudava na anterior. E o
 * `lineToNodes` casava menções com maiúsculas/minúsculas exatas, então
 * "@mago" digitado não reconhecia o nó "Mago": o nó caía na próxima
 * edição e a menção só voltava pelo botão — parar no fim do texto, grudada.
 *
 * A normalização, por parágrafo de texto (o parágrafo final só de tags
 * fica como está — ele é gerenciado pelo `setTags` e não aparece no texto):
 * - menção repetida no parágrafo (mesmo id, ou outro card com o mesmo
 *   rótulo — no texto os dois aparecem iguais) fica só a primeira vez;
 * - tag em linha repetida fica só a primeira vez;
 * - entre dois nós de menção/tag seguidos, e entre menção/tag e texto sem
 *   espaço na borda, entra um espaço — "@Mago@Elkasia" vira "@Mago @Elkasia".
 * Idempotente: rodar de novo não muda nada. Texto digitado não é apagado:
 * só nós duplicados somem (o `addMention` já impede duplicar por id — isto
 * conserta os docs antigos que já nasceram duplicados).
 */
export function normalizeContentDoc(content: CardContent | TiptapNode | null | undefined): CardContent {
  const doc = asDoc(content)
  const tags = tagParagraph(doc)
  const paragraphs = (doc.content ?? []).map((p) => {
    if (p.type !== 'paragraph' || p === tags) return p
    const seenIds = new Set<string>()
    const seenLabels = new Set<string>()
    const seenTags = new Set<string>()
    const children: TiptapNode[] = []
    for (const n of p.content ?? []) {
      if (n.type === 'mention') {
        const id = typeof n.attrs?.id === 'string' ? n.attrs.id : ''
        const label = String(n.attrs?.label ?? '').toLowerCase()
        if ((id && seenIds.has(id)) || (label && seenLabels.has(label))) continue
        if (id) seenIds.add(id)
        if (label) seenLabels.add(label)
      }
      if (n.type === 'tagMention') {
        const label = normalizeTag(String(n.attrs?.label ?? ''))
        if (!label || seenTags.has(label)) continue
        seenTags.add(label)
      }
      // Separa nós grudados: menção/tag ao lado de outra menção/tag, ou de
      // texto sem espaço na borda, ganha um espaço entre eles. Pontuação
      // gruda de propósito ("@Bram!" continua "@Bram!", não "@Bram !"):
      // só separa quando o texto começa/termina com letra, número ou
      // outro @/# (outra menção escrita como texto).
      const prev = children[children.length - 1]
      if (prev) {
        const prevIsRef = prev.type === 'mention' || prev.type === 'tagMention'
        const curIsRef = n.type === 'mention' || n.type === 'tagMention'
        const startsWord = (t: string) => /^[\p{L}\p{N}_@#]/u.test(t)
        const endsWord = (t: string) => /[\p{L}\p{N}_]$/u.test(t)
        if (prevIsRef && curIsRef) {
          children.push({ type: 'text', text: ' ' })
        } else if (prevIsRef && n.type === 'text' && n.text && startsWord(n.text)) {
          children.push({ type: 'text', text: ' ' })
        } else if (prev.type === 'text' && curIsRef && prev.text && endsWord(prev.text)) {
          children.push({ type: 'text', text: ' ' })
        }
      }
      children.push(n)
    }
    // Sem mudança, devolve o parágrafo como estava (não cria `content: []`
    // num parágrafo que não tinha, senão o JSON salvo muda à toa).
    if (JSON.stringify(children) === JSON.stringify(p.content ?? [])) return p
    return { ...p, content: children }
  })
  return { type: 'doc', content: paragraphs }
}

/**
 * Reconstrói os nós de uma linha de texto, devolvendo as menções e as tags
 * conhecidas para dentro do texto como nós em linha.
 *
 * Por quê (0.2.2): o textarea edita texto puro, e o `docText` agora mostra
 * as menções (`@Rótulo`) e as tags (`#rótulo`) em linha. Quando o usuário
 * digita, o `setBodyText` recebe esse texto de volta — e precisa saber que
 * o `@Rótulo`/`#rótulo` ali é a menção/tag de verdade, não texto solto,
 * senão o nó se perderia (ou duplicaria no `plainText`). A regra é simples:
 * `@rótulo`/`#rótulo` no texto, no início ou depois de espaço, casa com o
 * nó de mesmo rótulo (rótulo mais longo primeiro, para não confundir "Aria"
 * com "Ariane"). Se o usuário apagar o `@rótulo`/`#rótulo` do texto, a
 * menção/tag some junto — que é o comportamento certo. Menções e tags que
 * não aparecem no texto novo são descartadas (tags que vivem só no
 * parágrafo final continuam lá, fora do texto).
 */
function lineToNodes(line: string, mentions: TiptapNode[], tagLabels: string[], tagNodes: TiptapNode[]): TiptapNode[] {
  const nodes: TiptapNode[] = []
  const orderedMentions = [...mentions].sort(
    (a, b) => String(b.attrs?.label ?? '').length - String(a.attrs?.label ?? '').length,
  )
  const orderedTags = [...new Set(tagLabels.map(normalizeTag).filter(Boolean))].sort((a, b) => b.length - a.length)
  const usedMentions = new Set<TiptapNode>()
  const usedTagNodes = new Set<TiptapNode>()
  const lowerLine = line.toLowerCase()
  let rest = line
  let restLower = lowerLine
  // Pedaço de texto antes da primeira menção/tag encontrada, depois o nó, e
  // assim por diante, até o resto da linha.
  while (rest.length > 0) {
    let best: { index: number; kind: 'mention' | 'tag'; node?: TiptapNode; label: string; needle: string } | null = null
    for (const node of orderedMentions) {
      if (usedMentions.has(node)) continue
      const label = String(node.attrs?.label ?? '')
      if (!label) continue
      const needle = `@${label}`
      // Casa sem diferenciar maiúscula de minúscula (0.2.5): o usuário
      // digita "@mago" e o nó é "Mago" — antes o `@mago` não casava, o nó
      // caía na próxima edição e a menção só voltava pelo botão, grudada
      // no fim do texto. Tags já casavam assim; menções, não.
      const idx = restLower.indexOf(needle.toLowerCase())
      if (idx === -1) continue
      // O @ precisa estar no início ou depois de espaço/tab…
      if (idx > 0 && rest[idx - 1] !== ' ' && rest[idx - 1] !== '\t') continue
      // …e o rótulo não pode ser prefixo de uma palavra maior.
      const after = rest[idx + needle.length]
      if (after !== undefined && /[\p{L}\p{N}_]/u.test(after)) continue
      if (!best || idx < best.index) best = { index: idx, kind: 'mention', node, label, needle }
    }
    for (const label of orderedTags) {
      const needle = `#${label}`
      const idx = restLower.indexOf(needle)
      if (idx === -1) continue
      // O # precisa estar no início ou depois de espaço/tab, como o @…
      if (idx > 0 && rest[idx - 1] !== ' ' && rest[idx - 1] !== '\t') continue
      // …e o rótulo não pode ser prefixo de uma palavra maior.
      const after = rest[idx + needle.length]
      if (after !== undefined && /[\p{L}\p{N}_]/u.test(after)) continue
      if (!best || idx < best.index || (idx === best.index && needle.length > best.needle.length)) {
        best = { index: idx, kind: 'tag', label, needle }
      }
    }
    if (!best) {
      nodes.push({ type: 'text', text: rest })
      break
    }
    if (best.index > 0) nodes.push({ type: 'text', text: rest.slice(0, best.index) })
    if (best.kind === 'mention') {
      nodes.push(best.node!)
      usedMentions.add(best.node!)
    } else {
      const reused = tagNodes.find(
        (n) => !usedTagNodes.has(n) && normalizeTag(String(n.attrs?.label ?? '')) === best!.label,
      )
      if (reused) {
        nodes.push(reused)
        usedTagNodes.add(reused)
      } else {
        nodes.push({ type: 'tagMention', attrs: { label: best.label } })
      }
    }
    rest = rest.slice(best.index + best.needle.length)
    restLower = restLower.slice(best.index + best.needle.length)
  }
  return nodes
}

/**
 * Substitui os parágrafos de texto do doc, preservando o parágrafo de tags
 * e as menções/tags que continuam escritas no texto (em linha). É o que o
 * editor de texto simples usa a cada tecla.
 *
 * `extraTags` são rótulos que o texto pode conter mas o doc ainda não
 * conhece — ex.: a tag que acabou de ser escolhida na sugestão do `#`
 * (o editor insere `#tag` no texto e chama isso aqui para o `#tag` virar
 * um nó de verdade, em vez de texto solto).
 */
export function setBodyText(
  content: CardContent | TiptapNode | null | undefined,
  text: string,
  extraTags: string[] = [],
): CardContent {
  const doc = asDoc(content)
  const tags = tagParagraph(doc)
  const mentions: TiptapNode[] = []
  const inlineTagNodes: TiptapNode[] = []
  for (const p of doc.content ?? []) {
    if (p === tags) continue
    for (const n of p.content ?? []) {
      if (n.type === 'mention') mentions.push(n)
      if (n.type === 'tagMention') inlineTagNodes.push(n)
    }
  }
  const knownTagLabels = [...new Set([...extractTags(doc), ...extraTags.map(normalizeTag)].filter(Boolean))]
  const paragraphs: TiptapNode[] = text
    .split('\n')
    .map((line) => ({ type: 'paragraph', content: lineToNodes(line, mentions, knownTagLabels, inlineTagNodes) }))
  // Tags que agora vivem em linha saem do parágrafo final (fonte única, sem
  // duplicar); as demais tags — só na área de tags — continuam lá.
  if (tags) {
    const inlineLabels = new Set<string>()
    for (const p of paragraphs) {
      for (const n of p.content ?? []) {
        if (n.type === 'tagMention') inlineLabels.add(normalizeTag(String(n.attrs?.label ?? '')))
      }
    }
    const kept = (tags.content ?? []).filter((n) => !inlineLabels.has(normalizeTag(String(n.attrs?.label ?? ''))))
    if (kept.length > 0) paragraphs.push({ type: 'paragraph', content: kept })
  }
  // Normaliza o resultado (0.2.5): menções grudadas que vieram do texto
  // ("@Mago@Elkasia") ganham espaço, e duplicadas somem.
  return normalizeContentDoc({ type: 'doc', content: paragraphs })
}

/** Adiciona uma menção (sem duplicar o mesmo card). */
export function addMention(content: CardContent | TiptapNode | null | undefined, cardId: string, label: string): CardContent {
  const doc = asDoc(content)
  if (extractMentions(doc).has(cardId)) return doc as unknown as CardContent
  const paragraphs = [...(doc.content ?? [])]
  const mention: TiptapNode = { type: 'mention', attrs: { id: cardId, label } }
  // Anexa ao fim do último parágrafo de texto (a menção aparece em linha,
  // no fim do texto, como `@Rótulo` — e não num parágrafo separado, que o
  // textarea mostraria numa linha solta). Se não houver parágrafo de texto,
  // cria um.
  const tags = tagParagraph(doc)
  let target: TiptapNode | null = null
  for (let i = paragraphs.length - 1; i >= 0; i--) {
    const p = paragraphs[i]
    if (p === tags) continue
    if (p.type === 'paragraph') {
      target = p
      break
    }
  }
  if (!target) {
    target = { type: 'paragraph', content: [] }
    if (tags) paragraphs.splice(paragraphs.length - 1, 0, target)
    else paragraphs.push(target)
  }
  target.content = [...(target.content ?? [])]
  // Separa a menção do que já está no fim do parágrafo com um espaço,
  // senão ela grudaria ("Olá@Nove" — e, pior, "@Mago@Elkasia" quando o
  // último nó já era uma menção, 0.2.5). Parágrafo vazio não precisa.
  const last = target.content[target.content.length - 1]
  if (last) {
    if (last.type === 'text') {
      if (last.text && !/\s$/.test(last.text)) target.content.push({ type: 'text', text: ' ' })
    } else {
      target.content.push({ type: 'text', text: ' ' })
    }
  }
  target.content.push(mention)
  return normalizeContentDoc({ type: 'doc', content: paragraphs })
}

/** Remove a menção a um card (o parágrafo vazio some). */
export function removeMention(content: CardContent | TiptapNode | null | undefined, cardId: string): CardContent {
  const doc = asDoc(content)
  const paragraphs = (doc.content ?? [])
    .map((p) => {
      const hadMention = (p.content ?? []).some((n) => n.type === 'mention' && n.attrs?.id === cardId)
      let children = (p.content ?? []).filter((n) => !(n.type === 'mention' && n.attrs?.id === cardId))
      // O `addMention` põe um espaço antes da menção para separá-la do
      // texto; ao tirar a menção, tira o espaço junto, senão sobra um
      // espaço solto no fim ("Olá " em vez de "Olá").
      if (hadMention) {
        while (children.length > 0) {
          const last = children[children.length - 1]
          if (last?.type === 'text' && /^\s+$/.test(last.text ?? '')) children = children.slice(0, -1)
          else break
        }
      }
      return { ...p, content: children }
    })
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
 *
 * `knownMentions` (títulos e apelidos dos cards, 1.0.39): menção já
 * completa seguida de texto comum NÃO reabre a sugestão. Depois de
 * escolher `@A chama` com Enter/clique/Tab, o texto fica `@A chama ` e
 * continuar escrevendo (`@A chama ssssss`) é frase comum — sem isto, a
 * consulta relia tudo depois do @ e oferecia criar um card novo com a
 * frase inteira. A exceção é título conhecido mais longo que ainda pode
 * estar sendo digitado (`@A chama f` com um card `A chama forte`): aí a
 * sugestão continua aberta para escolher o título maior. Quem chama só
 * passa os nomes quando a sugestão estava fechada; com ela aberta e a
 * pessoa digitando um nome novo com espaços, criar continua possível.
 */
export function findTrigger(
  text: string,
  cursor: number,
  knownMentions?: readonly string[],
): TextTrigger | null {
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
  // Menção completa + texto comum depois do espaço: a sugestão já foi
  // aceita (ou já estava no texto) e o que vem depois é frase, não
  // consulta — não reabre nem oferece criar card com a frase (1.0.39).
  if (kind === 'mention' && knownMentions && knownMentions.length > 0) {
    const completed = knownMentions.some(
      (name) =>
        name !== '' &&
        query.startsWith(name) &&
        // Espaço depois do nome completo: já aceitou (ou desfez até
        // aqui com Ctrl+Z) — com ou sem frase depois, não reabre.
        /^\s/.test(query.slice(name.length)),
    )
    const stillTypingLonger = knownMentions.some(
      (name) => name.length > query.length && name.startsWith(query),
    )
    if (completed && !stillTypingLonger) return null
  }
  return { kind, query, start: lineStart + idx, end: cursor }
}

/** Substitui o trecho [start, end) do texto por `replacement`. */
export function replaceRange(text: string, start: number, end: number, replacement: string): string {
  return text.slice(0, start) + replacement + text.slice(end)
}

/* -------- menções em linha num texto puro (0.6.31) -------- */

/**
 * Um pedaço de texto puro já separado para a tela pintar num texto só:
 * texto comum, menção `@Título` (azul, com o id do card) ou tag
 * `#tag` (laranja). É a mesma regra da leitura antiga do capítulo,
 * agora no núcleo para capítulo, documento de texto e o fundo do
 * editor pintarem igual — e para o modo jogador funcionar sozinho:
 * card secreto não está na lista de cards, então `@Segredo` não casa
 * com título nenhum e fica texto comum, sem link nem cartãozinho.
 */
export type InlineSegment =
  | { kind: 'text'; text: string }
  | { kind: 'mention'; text: string; cardId: string; label: string }
  | { kind: 'tag'; text: string; tag: string }
  /** Ligação automática (0.6.48): nome/apelido no texto, sem `@`. */
  | { kind: 'autolink'; text: string; cardId: string; label: string }

/** Opções da ligação automática nas superfícies de texto (0.6.48). */
export interface InlineAutoLinkOptions {
  /** Índice pré-computado do mundo; sem ele (ou desligado), nada liga sozinho. */
  autoLink?: AutoLinkIndex | null
  /** Card aberto: o nome dele não liga dentro dele mesmo. */
  excludeCardId?: string | null
}

/** Aplica a ligação automática só nos pedaços de texto comum. */
function withAutoLinks(segments: InlineSegment[], opts?: InlineAutoLinkOptions): InlineSegment[] {
  if (!opts?.autoLink || opts.autoLink.size === 0) return segments
  const out: InlineSegment[] = []
  for (const seg of segments) {
    if (seg.kind !== 'text') {
      out.push(seg)
      continue
    }
    out.push(...segmentAutoLinks(seg.text, opts.autoLink, { excludeCardId: opts.excludeCardId }))
  }
  return out
}

export function parseInlineMentions(
  text: string,
  cards: readonly AutoLinkCardRef[],
  opts?: InlineAutoLinkOptions,
): InlineSegment[] {
  if (text === '') return []
  const byTitle = new Map<string, string>()
  for (const c of cards) {
    if (c.title !== '' && !byTitle.has(c.title)) byTitle.set(c.title, c.id)
  }
  // `@apelido` escrito à mão também é menção do card certo (0.6.48):
  // o apelido entra no mapa se não colidir com título de outro card
  // nem com apelido de outro card (ambíguo não liga errado). A
  // sugestão do `@` insere `@Título`, então o caminho normal não muda.
  const aliasOwners = new Map<string, string>()
  const ambiguousAliases = new Set<string>()
  for (const c of cards) {
    for (const alias of c.aliases ?? []) {
      if (!alias || alias.includes('||')) continue
      const owner = aliasOwners.get(alias)
      if (owner && owner !== c.id) ambiguousAliases.add(alias)
      else aliasOwners.set(alias, c.id)
    }
  }
  for (const [alias, cardId] of aliasOwners) {
    if (!ambiguousAliases.has(alias) && !byTitle.has(alias)) byTitle.set(alias, cardId)
  }
  const titles = [...byTitle.keys()].sort((a, b) => b.length - a.length)
  const escaped = titles.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  const pattern =
    escaped.length > 0
      ? new RegExp(`@(${escaped.join('|')})|#([\\p{L}\\p{N}_-]+)`, 'gu')
      : /#([\p{L}\p{N}_-]+)/gu
  const out: InlineSegment[] = []
  let last = 0
  for (const m of text.matchAll(pattern)) {
    const idx = m.index ?? 0
    if (idx > last) out.push({ kind: 'text', text: text.slice(last, idx) })
    if (m[1] !== undefined) {
      out.push({ kind: 'mention', text: m[0], cardId: byTitle.get(m[1])!, label: m[1] })
    } else {
      const tag = normalizeTag(m[2] ?? '')
      out.push(tag ? { kind: 'tag', text: m[0], tag } : { kind: 'text', text: m[0] })
    }
    last = idx + m[0].length
  }
  if (last < text.length) out.push({ kind: 'text', text: text.slice(last) })
  // Ligação automática (0.6.48) só no texto comum que sobrou: dentro
  // de @menção/#tag já reconhecidos ela nunca entra.
  return withAutoLinks(out, opts)
}

/**
 * Os mesmos pedaços, mas a partir do documento do card (0.6.31): o
 * fundo pintado do editor de texto único. Espelha o `docText` linha a
 * linha (mesmo texto, mesmas quebras, parágrafo final só de tags
 * fora), mas a menção carrega o id do nó — título repetido ou rótulo
 * antigo não troca o card do cartãozinho.
 */
export function docInlineSegments(
  content: CardContent | TiptapNode | null | undefined,
  opts?: InlineAutoLinkOptions,
): InlineSegment[] {
  const doc = asDoc(content)
  const tags = tagParagraph(doc)
  const lines: InlineSegment[][] = []
  for (const p of doc.content ?? []) {
    if (p.type !== 'paragraph' || p === tags) continue
    const line: InlineSegment[] = []
    for (const n of p.content ?? []) {
      if (n.type === 'text') {
        if (n.text) line.push({ kind: 'text', text: n.text })
      } else if (n.type === 'mention') {
        const label = String(n.attrs?.label ?? '')
        line.push({ kind: 'mention', text: `@${label}`, cardId: String(n.attrs?.id ?? ''), label })
      } else if (n.type === 'tagMention') {
        const label = String(n.attrs?.label ?? '')
        line.push({ kind: 'tag', text: `#${label}`, tag: normalizeTag(label) })
      }
    }
    lines.push(line)
  }
  // Espelha o docText (1.0.38): linha vazia final é o Enter no fim.
  const out: InlineSegment[] = []
  lines.forEach((line, i) => {
    if (i > 0) out.push({ kind: 'text', text: '\n' })
    out.push(...line)
  })
  // Ligação automática (0.6.48) nos nós de texto; menção/tag de
  // verdade (nós do documento) ficam como estão.
  return withAutoLinks(out, opts)
}

/* ---------------- trechos secretos ||…|| (0.6.28) ---------------- */

/**
 * Achata os filhos em linha de um parágrafo numa string, com nós de
 * menção/tag virando um caractere de controle + índice — assim dá para
 * achar os trechos `||…||` mesmo com uma menção no meio do segredo, e
 * reconstruir os nós depois sem perder as menções de fora.
 */
export const NODE_MARK = '\uE000'
export const NODE_END = '\uE001'

export function flattenInline(children: TiptapNode[]): { text: string; nodes: TiptapNode[] } {
  const nodes: TiptapNode[] = []
  let text = ''
  for (const n of children) {
    if (n.type === 'text') {
      text += n.text ?? ''
    } else {
      text += `${NODE_MARK}${nodes.length}${NODE_END}`
      nodes.push(n)
    }
  }
  return { text, nodes }
}

/** Intervalos [início, fim) dos trechos secretos numa string achatada. */
export function secretRanges(text: string): { start: number; end: number }[] {
  const ranges: { start: number; end: number }[] = []
  let i = 0
  for (;;) {
    const open = text.indexOf('||', i)
    if (open === -1) break
    const close = text.indexOf('||', open + 2)
    if (close === -1) {
      ranges.push({ start: open, end: text.length })
      break
    }
    ranges.push({ start: open, end: close + 2 })
    i = close + 2
  }
  return ranges
}

export function inSecretRanges(index: number, ranges: { start: number; end: number }[]): boolean {
  return ranges.some((r) => index >= r.start && index < r.end)
}

/**
 * Remove os trechos secretos de um documento de card, preservando
 * menções e tags de fora do segredo. Menção a um card secreto
 * (`secretCardIds`) também sai, mesmo fora de trecho secreto — o
 * rótulo da menção é o título do card secreto, e título também é
 * segredo. O parágrafo final só de tags fica como está (as tags dele
 * são filtradas na leitura das tags do mundo).
 */
export function stripSecretContent(
  content: CardContent | TiptapNode | null | undefined,
  secretCardIds: ReadonlySet<string> = new Set(),
): CardContent {
  const doc = asDoc(content)
  const paragraphs = (doc.content ?? []).map((p) => {
    if (p.type !== 'paragraph') return p
    const children = p.content ?? []
    const { text, nodes } = flattenInline(children)
    const ranges = secretRanges(text)
    const hasSecretMention = nodes.some(
      (n) => n.type === 'mention' && typeof n.attrs?.id === 'string' && secretCardIds.has(n.attrs.id),
    )
    if (ranges.length === 0 && !hasSecretMention) return p
    // Reconstrói: texto fora dos trechos + nós fora dos trechos (e que
    // não sejam menção a card secreto).
    const out: TiptapNode[] = []
    let buf = ''
    const flush = () => {
      if (buf) out.push({ type: 'text', text: buf })
      buf = ''
    }
    let i = 0
    while (i < text.length) {
      if (inSecretRanges(i, ranges)) {
        i++
        continue
      }
      if (text[i] === NODE_MARK) {
        const end = text.indexOf(NODE_END, i)
        const node = nodes[Number(text.slice(i + 1, end))]
        const isSecretMention =
          node?.type === 'mention' && typeof node.attrs?.id === 'string' && secretCardIds.has(node.attrs.id)
        if (node && !isSecretMention) {
          flush()
          out.push(node)
        }
        i = end + 1
        continue
      }
      buf += text[i]
      i++
    }
    flush()
    // Limpa espaços duplicados que a remoção deixou nas bordas dos nós
    // de texto (sem tocar no miolo do que o usuário escreveu).
    for (const n of out) {
      if (n.type === 'text' && n.text) n.text = n.text.replace(/[ \t]{2,}/g, ' ')
    }
    if (out.length > 0 && out[0].type === 'text') out[0].text = (out[0].text ?? '').replace(/^[ \t]+/, '')
    const last = out[out.length - 1]
    if (last?.type === 'text') last.text = (last.text ?? '').replace(/[ \t]+$/, '')
    return { ...p, content: out.filter((n) => n.type !== 'text' || (n.text ?? '') !== '') }
  })
  // Parágrafos que ficaram vazios no fim somem (o doc vazio mantém um).
  while (paragraphs.length > 1) {
    const last = paragraphs[paragraphs.length - 1]
    if (last.type === 'paragraph' && (last.content ?? []).length === 0) paragraphs.pop()
    else break
  }
  if (paragraphs.length === 0) paragraphs.push({ type: 'paragraph', content: [] })
  return { type: 'doc', content: paragraphs }
}

/**
 * `true` quando o nó em linha (menção/tag) está dentro de um trecho
 * secreto do parágrafo. Usado para menções e tags dentro de segredo
 * não virarem link nem aparecerem na lista de tags.
 */
export function inlineNodeInSecret(children: TiptapNode[], target: TiptapNode): boolean {
  const { text, nodes } = flattenInline(children)
  const idx = nodes.indexOf(target)
  if (idx === -1) return false
  const marker = `${NODE_MARK}${idx}${NODE_END}`
  const at = text.indexOf(marker)
  return at !== -1 && inSecretRanges(at, secretRanges(text))
}

