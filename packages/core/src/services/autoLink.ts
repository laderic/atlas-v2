/**
 * Apelidos e ligação automática (0.6.48, item 5 escolhido pelo laderic).
 *
 * Um card pode ter **apelidos** (vários, separados por vírgula no
 * editor): a busca acha pelo apelido, a sugestão do `@` sugere pelo
 * apelido (inserindo a menção certa, com o título) e — a parte nova —
 * o nome ou apelido escrito no texto vira **ligação discreta**
 * (sublinhado pontilhado, diferente do azul da `@menção`), com o
 * cartãozinho no hover e clique abrindo o card, sem precisar do `@`.
 *
 * Este módulo é puro (sem banco, sem Node): a segmentação roda no
 * renderer (fundo pintado do editor, capítulo, Wiki) e é testável no
 * núcleo. Performance: o índice é pré-computado por mundo (frases
 * agrupadas pela primeira palavra) e a segmentação só olha os
 * candidatos da palavra que está no texto — mundo com muitos cards
 * não trava a digitação.
 *
 * Regras da ligação (documentadas e testadas em v0648):
 * - só palavra/frase inteira, nunca dentro de outra palavra;
 * - acento e caixa não impedem (`Hildo` = `hildo` = `Hildó`), e o
 *   texto original nunca muda — o trecho ligado é o que foi escrito;
 * - nome/apelido curto demais não liga (mínimo de 3 letras/números) e
 *   palavra comum demais também não (lista curta de palavras de
 *   ligação do pt/en — um card chamado "Para" não sublinha a língua
 *   inteira);
 * - o nome mais longo vence o apelido curto sobreposto ("Hildo Bravo"
 *   ganha de "Hildo" no mesmo trecho);
 * - ambiguidade não liga errado: se dois cards têm o mesmo
 *   nome/apelido (comparado sem acento/caixa), aquela frase não liga
 *   para nenhum dos dois;
 * - o próprio card não liga dentro dele mesmo (e o trecho do nome
 *   dele bloqueia um apelido curto de outro card sobreposto);
 * - não liga dentro de `@menção`/`#tag` já existentes (o `@`/`#`
 *   colado antes bloqueia) nem dentro de trecho secreto `||…||`;
 * - nome/apelido com marcação `||…||` não entra no índice — no modo
 *   jogador a lista já vem filtrada na origem (card secreto fora,
 *   apelido limpo), e aqui é a segunda trava.
 */

/** Card mínimo para o índice: id, título e apelidos (0.6.48). */
export interface AutoLinkCardRef {
  id: string
  title: string
  aliases?: readonly string[]
}

/** Mínimo de letras/números para um nome/apelido ligar sozinho. */
export const MIN_AUTO_LINK_LENGTH = 3

/**
 * Palavras comuns demais para ligar (pt/en, já sem acento/caixa):
 * são as palavras de ligação da língua — sublinhar cada "para" ou
 * "the" do texto seria ruído, mesmo que exista um card com esse nome.
 * Nome composto que contém uma delas ("Casa para Todos") continua
 * ligando pela frase inteira; só a palavra sozinha é que não liga.
 */
const COMMON_WORDS = new Set([
  // português
  'que', 'para', 'com', 'uma', 'uns', 'umas', 'dos', 'das', 'nos', 'nas',
  'por', 'pelo', 'pela', 'pelos', 'pelas', 'isso', 'esse', 'essa', 'este',
  'esta', 'mais', 'como', 'quando', 'onde', 'tambem', 'muito', 'sobre',
  'entre', 'depois', 'antes', 'agora', 'aqui', 'ali', 'era', 'foi', 'sao',
  'ser', 'tem', 'seu', 'sua', 'seus', 'suas', 'meu', 'minha', 'ele', 'ela',
  'eles', 'elas', 'voce', 'voces', 'mas', 'sem', 'sob', 'ate', 'desde',
  'contra', 'perante', 'durante', 'mediante', 'segundo', 'conforme',
  // inglês
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'these', 'those',
  'was', 'were', 'are', 'has', 'have', 'had', 'but', 'not', 'all', 'any',
  'can', 'her', 'his', 'its', 'our', 'their', 'they', 'them', 'then',
  'than', 'into', 'upon', 'over', 'under', 'after', 'before', 'when',
  'where', 'which', 'while', 'about', 'there', 'here',
])

/** Dobra para comparar: minúsculas e sem acentos (`Hildó` → `hildo`). */
export function foldAutoLinkText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
}

/**
 * Limpa a lista de apelidos: aceita o texto do campo (separado por
 * vírgula) ou a lista já pronta. Tira espaços das bordas, junta
 * espaços repetidos, descarta vazio e duplicado (sem acento/caixa) e
 * limita tamanho/quantidade para um campo colado errado não virar
 * um índice gigante. A marcação `||…||` fica como foi escrita — quem
 * limpa para o jogador é a filtragem na origem (secrets.ts), e o
 * índice de ligação ignora apelido com marcação.
 */
export function cleanAliases(input: string | readonly string[] | null | undefined): string[] {
  if (!input) return []
  const raw = typeof input === 'string' ? input.split(',') : input
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of raw) {
    if (typeof item !== 'string') continue
    const alias = item.trim().replace(/\s+/g, ' ').slice(0, 80).trim()
    if (!alias) continue
    const key = foldAutoLinkText(alias)
    if (seen.has(key)) continue
    seen.add(key)
    out.push(alias)
    if (out.length >= 20) break
  }
  return out
}

/** Apelidos como texto do campo do editor (`Hildo, o Bravo`). */
export function formatAliases(aliases: readonly string[] | null | undefined): string {
  return cleanAliases(aliases ?? []).join(', ')
}

/**
 * `true` quando a consulta casa com o título ou com algum apelido
 * (sem acento/caixa) — é a regra da sugestão do `@` e das buscas
 * locais (Wiki, seletor de menção). Consulta vazia casa com tudo.
 */
export function matchesCardQuery(card: AutoLinkCardRef, query: string): boolean {
  const wanted = foldAutoLinkText(query.trim())
  if (!wanted) return true
  if (foldAutoLinkText(card.title).includes(wanted)) return true
  return (card.aliases ?? []).some((alias) => foldAutoLinkText(alias).includes(wanted))
}

/** Apelido que casou com a consulta (para mostrar na sugestão), ou null. */
export function matchingAlias(card: AutoLinkCardRef, query: string): string | null {
  const wanted = foldAutoLinkText(query.trim())
  if (!wanted) return null
  if (foldAutoLinkText(card.title).includes(wanted)) return null
  return (card.aliases ?? []).find((alias) => foldAutoLinkText(alias).includes(wanted)) ?? null
}

interface AutoLinkEntry {
  cardId: string
  /** Nome/apelido como está no card (rótulo da ligação). */
  label: string
  /** Frase dobrada, espaços simples — é o que se compara com o texto. */
  folded: string
}

/**
 * Índice pré-computado do mundo: candidatos agrupados pela primeira
 * palavra dobrada. Construir uma vez por lista de cards (o renderer
 * usa `useMemo`); segmentar depois é barato.
 */
export interface AutoLinkIndex {
  byFirstWord: Map<string, AutoLinkEntry[]>
  /** Quantas frases ligáveis o índice tem (para teste/diagnóstico). */
  size: number
}

function firstWordOf(folded: string): string | null {
  const match = folded.match(/[\p{L}\p{N}_]+/u)
  return match ? match[0] : null
}

function isLinkablePhrase(folded: string): boolean {
  const letters = folded.replace(/[^\p{L}\p{N}]/gu, '')
  if (letters.length < MIN_AUTO_LINK_LENGTH) return false
  if (!folded.includes(' ') && COMMON_WORDS.has(folded)) return false
  return true
}

/**
 * Assinatura barata do que o índice usa (0.6.62, item 14): só id,
 * título e apelidos, na ordem. Digitar no texto de um card troca a
 * lista de cards a cada tecla, mas não muda título nem apelido — a
 * assinatura fica igual e o renderer não reconstrói o índice do
 * mundo inteiro a cada tecla. Mudou nome/apelido, entrou ou saiu
 * card: a assinatura muda e o índice reconstrói uma vez.
 */
export function autoLinkSignature(cards: readonly AutoLinkCardRef[]): string {
  return JSON.stringify(cards.map((c) => [c.id, c.title, c.aliases ?? []]))
}

export function buildAutoLinkIndex(cards: readonly AutoLinkCardRef[]): AutoLinkIndex {
  // Frase dobrada → donos. Dois cards com a mesma frase: ambígua,
  // não liga para nenhum (regra documentada no topo do arquivo).
  const owners = new Map<string, { cardIds: Set<string>; label: string }>()
  for (const card of cards) {
    for (const raw of [card.title, ...(card.aliases ?? [])]) {
      const label = typeof raw === 'string' ? raw.trim().replace(/\s+/g, ' ') : ''
      if (!label || label.includes('||')) continue
      const folded = foldAutoLinkText(label)
      if (!isLinkablePhrase(folded)) continue
      const existing = owners.get(folded)
      if (existing) existing.cardIds.add(card.id)
      else owners.set(folded, { cardIds: new Set([card.id]), label })
    }
  }
  const byFirstWord = new Map<string, AutoLinkEntry[]>()
  let size = 0
  for (const [folded, { cardIds, label }] of owners) {
    if (cardIds.size !== 1) continue
    const first = firstWordOf(folded)
    if (!first) continue
    const entry: AutoLinkEntry = { cardId: [...cardIds][0], label, folded }
    const list = byFirstWord.get(first)
    if (list) list.push(entry)
    else byFirstWord.set(first, [entry])
    size++
  }
  // Mais longo primeiro: no mesmo ponto, a frase maior vence.
  for (const list of byFirstWord.values()) {
    list.sort((a, b) => b.folded.length - a.folded.length)
  }
  return { byFirstWord, size }
}

export type AutoLinkSegment =
  | { kind: 'text'; text: string }
  | { kind: 'autolink'; text: string; cardId: string; label: string }

const WORD_CHAR = /[\p{L}\p{N}_]/u

/** Intervalos [início, fim) dos trechos secretos `||…||` do texto. */
function secretRangesOf(text: string): { start: number; end: number }[] {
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

/**
 * Separa um texto puro em pedaços, ligando nome/apelido de card onde
 * ele aparece como palavra/frase inteira. O texto original é
 * preservado pedaço a pedaço (juntar os `text` devolve o texto).
 *
 * `excludeCardId` é o card aberto: o nome dele não liga dentro dele
 * mesmo — e o trecho dele bloqueia apelido curto de outro card
 * sobreposto, para não ligar errado pela metade.
 */
export function segmentAutoLinks(
  text: string,
  index: AutoLinkIndex,
  opts?: { excludeCardId?: string | null },
): AutoLinkSegment[] {
  if (text === '' || index.size === 0) return text === '' ? [] : [{ kind: 'text', text }]

  // Texto dobrado com mapa de volta para os índices originais: dobrar
  // pode mudar o tamanho (acento some), então cada caractere dobrado
  // sabe de qual trecho original veio.
  let folded = ''
  const startMap: number[] = []
  const endMap: number[] = []
  const origToFolded: number[] = new Array(text.length + 1).fill(-1)
  for (let i = 0; i < text.length; ) {
    const ch = String.fromCodePoint(text.codePointAt(i)!)
    origToFolded[i] = folded.length
    const piece = foldAutoLinkText(ch)
    for (let j = 0; j < piece.length; j++) {
      startMap.push(i)
      endMap.push(i + ch.length)
    }
    folded += piece
    i += ch.length
  }
  origToFolded[text.length] = folded.length

  const secrets = secretRangesOf(text)
  const inSecret = (start: number, end: number) =>
    secrets.some((r) => start < r.end && end > r.start)

  /** Tenta casar a frase a partir do índice original; devolve o fim ou -1. */
  const matchAt = (entry: AutoLinkEntry, origStart: number): number => {
    let t = origToFolded[origStart]
    if (t === -1) return -1
    const phrase = entry.folded
    for (let p = 0; p < phrase.length; p++) {
      if (phrase[p] === ' ') {
        // Espaço da frase casa com qualquer sequência de espaços do
        // texto (inclusive quebra de linha), mas exige pelo menos um.
        if (t >= folded.length || !/\s/.test(folded[t])) return -1
        while (t < folded.length && /\s/.test(folded[t])) t++
      } else {
        if (folded[t] !== phrase[p]) return -1
        t++
      }
    }
    if (t === 0) return -1
    const origEnd = endMap[t - 1]
    // Palavra inteira: o que vem depois não pode continuar a palavra.
    const after = text[origEnd]
    if (after !== undefined && WORD_CHAR.test(after)) return -1
    return origEnd
  }

  const out: AutoLinkSegment[] = []
  let cursor = 0
  const pushText = (until: number) => {
    if (until > cursor) out.push({ kind: 'text', text: text.slice(cursor, until) })
  }

  for (const token of text.matchAll(/[\p{L}\p{N}_]+/gu)) {
    const start = token.index ?? 0
    if (start < cursor) continue
    // Dentro de @menção/#tag já existentes não liga: o @ ou # colado
    // antes da palavra marca que aquilo já é uma referência.
    const before = text[start - 1]
    if (before === '@' || before === '#') continue
    const candidates = index.byFirstWord.get(foldAutoLinkText(token[0]))
    if (!candidates) continue
    let best: { entry: AutoLinkEntry; end: number } | null = null
    for (const entry of candidates) {
      const end = matchAt(entry, start)
      if (end === -1) continue
      if (!best || end > best.end) best = { entry, end }
    }
    if (!best) continue
    if (inSecret(start, best.end)) {
      // Dentro de segredo não liga — e o trecho fica bloqueado para
      // um apelido curto não ligar pela metade do segredo.
      pushText(best.end)
      cursor = best.end
      continue
    }
    if (opts?.excludeCardId && best.entry.cardId === opts.excludeCardId) {
      // O próprio card: não liga, e bloqueia o trecho inteiro.
      pushText(best.end)
      cursor = best.end
      continue
    }
    pushText(start)
    out.push({
      kind: 'autolink',
      text: text.slice(start, best.end),
      cardId: best.entry.cardId,
      label: best.entry.label,
    })
    cursor = best.end
  }
  pushText(text.length)
  return out
}
