import type {
  CardLike,
  CardField,
  CardStatus,
  CardType,
  CustomBoardColumn,
  CustomBoardPlacement,
} from '../types'
import { matchesCardQuery } from './autoLink'
import { extractTags } from './content'
import { stripSecretText } from './secrets'

/**
 * Visões dos cards — Lista, Tabela, Quadro e Galeria (0.6.49, item 1
 * escolhido pelo laderic vendo a imagem de referência: tema
 * pergaminho, abas Tabela | Quadro | Galeria, foto circular, colunas
 * de propriedades e selo Canon/Rascunho).
 *
 * Este módulo é puro (sem banco, sem Node, sem DOM): filtrar,
 * ordenar, agrupar e montar a mudança de arrastar um card no Quadro
 * rodam no renderer e são testáveis no núcleo. Quem salva é o
 * `updateCard` de sempre (status/propriedades já existem — sem
 * migração), e no modo jogador a lista já vem filtrada na origem
 * (card secreto fora) e a escrita é recusada no main, como as outras.
 *
 * Regras:
 * - a busca casa nome e apelido (sem acento/caixa, `matchesCardQuery`);
 * - ordenar por número ordena como número (9 antes de 10), texto sem
 *   acento/caixa, data de fantasia pela data, propriedade que aponta
 *   para outro card pelo NOME do card ligado; vazio sempre por último,
 *   nos dois sentidos;
 * - o Quadro agrupa por status (Canon/Rascunho) ou por uma
 *   propriedade de escolha (`select`) do tipo selecionado — card sem
 *   valor cai na coluna "sem valor", que também recebe arrasto
 *   (limpa a propriedade);
 * - mover no Quadro devolve o patch pronto (`{ status }` ou
 *   `{ properties }` com o resto preservado) ou `null` quando nada
 *   muda (soltar na mesma coluna não salva nada).
 */

/** As cinco visões da seção de Cards; a Lista é a de sempre e Tags
 * entrou na 1.0.6 (antes era aba própria da barra lateral). */
export type CardViewMode = 'lista' | 'tabela' | 'quadro' | 'galeria' | 'tags'

export const CARD_VIEW_MODES: readonly CardViewMode[] = ['lista', 'tabela', 'quadro', 'galeria', 'tags']

/** Chave da escolha de visão nas configurações do app (lembrada). */
export const CARD_VIEW_SETTING_KEY = 'cards.view'

/** Valor guardado → visão válida; qualquer outra coisa vira a Lista. */
export function parseCardViewMode(value: string | null | undefined): CardViewMode {
  return CARD_VIEW_MODES.includes(value as CardViewMode) ? (value as CardViewMode) : 'lista'
}

/* ---------------- filtros (Tabela, Quadro e Galeria) ---------------- */

export interface CardViewFilters {
  /** Busca pelo nome ou apelido. */
  query?: string
  /** Tipo escolhido: undefined = todos, null = sem tipo, string = o tipo. */
  typeId?: string | null
  /** Tag (sem `#`), ou null/undefined = todas. */
  tag?: string | null
  /** Canon/Rascunho, ou null/undefined = os dois. */
  status?: CardStatus | null
  /** Pasta: undefined = todas, null = sem pasta, string = a pasta. */
  folderId?: string | null
}

/** Aplica busca + tipo + tag + status + pasta, preservando a ordem recebida. */
export function filterCardsForView<T extends CardLike>(cards: readonly T[], filters: CardViewFilters): T[] {
  const query = (filters.query ?? '').trim()
  return cards.filter((card) => {
    if (filters.typeId !== undefined && card.typeId !== filters.typeId) return false
    if (filters.status && card.status !== filters.status) return false
    if (filters.folderId !== undefined && card.folderId !== filters.folderId) return false
    if (filters.tag && !(card.tags ?? extractTags(card.content)).includes(filters.tag)) return false
    if (query && !matchesCardQuery(card, query)) return false
    return true
  })
}

/* ---------------- colunas e valores da Tabela ---------------- */

/**
 * Colunas da Tabela: com um tipo escolhido, as propriedades dele; sem
 * tipo (todos ou sem tipo), as colunas comuns — tipo, status, tags e
 * atualizado. O nome (com foto) e o selo Canon/Rascunho são fixos.
 */
export type CardTableColumn =
  | { kind: 'property'; field: CardField }
  | { kind: 'type' }
  | { kind: 'status' }
  | { kind: 'tags' }
  | { kind: 'updated' }

export function cardTableColumns(type: CardType | null | undefined): CardTableColumn[] {
  if (type && type.schema.length > 0) {
    // Status logo depois do nome (selo sempre visível, como na
    // referência); as propriedades vêm em seguida e rolam na horizontal.
    return [
      { kind: 'status' },
      ...type.schema.map((field): CardTableColumn => ({ kind: 'property', field })),
    ]
  }
  return [{ kind: 'type' }, { kind: 'status' }, { kind: 'tags' }, { kind: 'updated' }]
}

/** Chave estável da coluna (ordenação e testes). */
export function cardTableColumnKey(column: CardTableColumn): string {
  return column.kind === 'property' ? `prop:${column.field.key}` : column.kind
}

export interface CardViewContext {
  /** Tipos do mundo (nome do tipo na coluna comum). */
  types?: readonly CardType[]
  /** Cards do mundo (nome do card ligado numa propriedade `card`). */
  cardsById?: ReadonlyMap<string, CardLike>
}

/** Data de fantasia `{day, month, year?}` como texto curto e ordenável. */
function fantasyDateText(value: unknown): string | null {
  if (!value || typeof value !== 'object') return null
  const o = value as Record<string, unknown>
  const day = Number(o.day)
  const month = Number(o.month)
  if (!Number.isInteger(day) || !Number.isInteger(month) || day < 1 || month < 1) return null
  const year = o.year === null || o.year === undefined ? null : Number(o.year)
  const dd = String(day).padStart(2, '0')
  const mm = String(month).padStart(2, '0')
  return year !== null && Number.isInteger(year) ? `${dd}/${mm}/${year}` : `${dd}/${mm}`
}

function fantasyDateSortValue(value: unknown): number | null {
  if (!value || typeof value !== 'object') return null
  const o = value as Record<string, unknown>
  const day = Number(o.day)
  const month = Number(o.month)
  if (!Number.isInteger(day) || !Number.isInteger(month)) return null
  const year = o.year === null || o.year === undefined ? 0 : Number(o.year)
  return year * 10000 + month * 100 + day
}

/**
 * Valor de uma propriedade como texto para mostrar (Tabela, cartão do
 * Quadro, Galeria): número como número, escolha/texto como está,
 * `card` pelo nome do card ligado, `chips` separados por vírgula,
 * data de fantasia como dd/mm/aaaa. Vazio devolve '' (a tela mostra
 * o traço). Trecho secreto `||…||` nunca aparece.
 */
export function cardPropertyText(card: CardLike, field: CardField, ctx: CardViewContext = {}): string {
  const value = card.properties?.[field.key]
  if (value === undefined || value === null || value === '') return ''
  switch (field.kind) {
    case 'number':
      return typeof value === 'number' && Number.isFinite(value) ? String(value) : ''
    case 'card': {
      if (typeof value !== 'string') return ''
      const linked = ctx.cardsById?.get(value)
      return linked ? stripSecretText(linked.title) : ''
    }
    case 'chips':
      return Array.isArray(value)
        ? value.map((v) => stripSecretText(String(v))).filter(Boolean).join(', ')
        : stripSecretText(String(value))
    case 'date':
      return fantasyDateText(value) ?? ''
    default:
      return stripSecretText(String(value))
  }
}

/** Texto de uma coluna comum da Tabela (status vira selo na tela). */
export function cardColumnText(card: CardLike, column: CardTableColumn, ctx: CardViewContext = {}): string {
  switch (column.kind) {
    case 'property':
      return cardPropertyText(card, column.field, ctx)
    case 'type':
      return stripSecretText(ctx.types?.find((t) => t.id === card.typeId)?.name ?? '')
    case 'tags':
      return extractTags(card.content).map((tag) => `#${tag}`).join(' ')
    case 'status':
      return card.status
    case 'updated':
      return String(card.updatedAt)
  }
}

/* ---------------- ordenação ---------------- */

export type CardSortDirection = 'asc' | 'desc'

export interface CardSort {
  /** 'title' ou a chave da coluna (`cardTableColumnKey`). */
  key: string
  direction: CardSortDirection
}

/** Clicar no título: mesma coluna inverte; coluna nova começa crescente. */
export function nextCardSort(current: CardSort | null, key: string): CardSort {
  if (current && current.key === key) {
    return { key, direction: current.direction === 'asc' ? 'desc' : 'asc' }
  }
  return { key, direction: 'asc' }
}

interface SortValue {
  empty: boolean
  number: number | null
  text: string
}

function sortValueOf(card: CardLike, key: string, columns: readonly CardTableColumn[], ctx: CardViewContext): SortValue {
  if (key === 'title') return { empty: false, number: null, text: stripSecretText(card.title) }
  const column = columns.find((c) => cardTableColumnKey(c) === key)
  if (!column) return { empty: true, number: null, text: '' }
  if (column.kind === 'updated') return { empty: false, number: card.updatedAt, text: '' }
  if (column.kind === 'property' && column.field.kind === 'number') {
    const value = card.properties?.[column.field.key]
    return typeof value === 'number' && Number.isFinite(value)
      ? { empty: false, number: value, text: '' }
      : { empty: true, number: null, text: '' }
  }
  if (column.kind === 'property' && column.field.kind === 'date') {
    const value = fantasyDateSortValue(card.properties?.[column.field.key])
    return value === null ? { empty: true, number: null, text: '' } : { empty: false, number: value, text: '' }
  }
  const text = cardColumnText(card, column, ctx)
  return { empty: text === '', number: null, text }
}

/**
 * Ordena sem mexer na lista recebida. Número compara como número;
 * texto com `localeCompare` (acento/caixa não quebram a ordem);
 * vazio sempre por último, crescente ou decrescente; empate cai no
 * nome, para a ordem ser estável e previsível.
 */
export function sortCardsForView<T extends CardLike>(
  cards: readonly T[],
  sort: CardSort,
  columns: readonly CardTableColumn[],
  ctx: CardViewContext = {},
  locale = 'pt-BR',
): T[] {
  const sign = sort.direction === 'desc' ? -1 : 1
  return [...cards].sort((a, b) => {
    const va = sortValueOf(a, sort.key, columns, ctx)
    const vb = sortValueOf(b, sort.key, columns, ctx)
    if (va.empty !== vb.empty) return va.empty ? 1 : -1
    if (!va.empty) {
      const cmp =
        va.number !== null && vb.number !== null
          ? va.number - vb.number
          : va.text.localeCompare(vb.text, locale, { numeric: true, sensitivity: 'base' })
      if (cmp !== 0) return cmp * sign
    }
    return a.title.localeCompare(b.title, locale, { sensitivity: 'base' })
  })
}

/* ---------------- Quadro (kanban) ---------------- */

/**
 * Agrupamento do Quadro: por status (Canon/Rascunho) ou por uma
 * propriedade de escolha (`select`) do tipo selecionado.
 */
export type CardBoardGrouping =
  | { kind: 'status' }
  | { kind: 'property'; field: CardField }

export interface CardBoardColumn<T extends CardLike = CardLike> {
  /** Chave da coluna: 'canon'/'rascunho', a opção, ou '' (sem valor). */
  key: string
  /** Rótulo da coluna (status a tela traduz; opção é o texto dela). */
  label: string
  cards: T[]
}

/** Propriedades de escolha do tipo — as que o Quadro pode agrupar. */
export function cardBoardGroupFields(type: CardType | null | undefined): CardField[] {
  return (type?.schema ?? []).filter((f) => f.kind === 'select' && (f.options?.length ?? 0) > 0)
}

/**
 * Colunas do Quadro com os cards já dentro (na ordem recebida).
 * Status: Rascunho e Canon, como na referência. Propriedade: uma
 * coluna por opção, na ordem das opções, e "sem valor" (chave '')
 * por último — sempre presente, para dar onde soltar e limpar.
 */
export function groupCardsForBoard<T extends CardLike>(cards: readonly T[], grouping: CardBoardGrouping): CardBoardColumn<T>[] {
  if (grouping.kind === 'status') {
    const columns: CardBoardColumn<T>[] = [
      { key: 'rascunho', label: 'rascunho', cards: [] },
      { key: 'canon', label: 'canon', cards: [] },
    ]
    for (const card of cards) {
      columns[card.status === 'canon' ? 1 : 0].cards.push(card)
    }
    return columns
  }
  const options = grouping.field.options ?? []
  const columns: CardBoardColumn<T>[] = options.map((option) => ({ key: option, label: option, cards: [] }))
  const noValue: CardBoardColumn<T> = { key: '', label: '', cards: [] }
  for (const card of cards) {
    const value = card.properties?.[grouping.field.key]
    const column = typeof value === 'string' ? columns.find((c) => c.key === value) : undefined
    ;(column ?? noValue).cards.push(card)
  }
  return [...columns, noValue]
}

/**
 * Patch para salvar o arrasto de um card para outra coluna, ou
 * `null` quando nada muda (mesma coluna — soltar onde já estava não
 * salva). Por propriedade, o resto das propriedades é preservado e
 * a coluna "sem valor" limpa a propriedade.
 */
export function cardBoardMovePatch(
  card: CardLike,
  grouping: CardBoardGrouping,
  targetKey: string,
): { status: CardStatus } | { properties: Record<string, unknown> } | null {
  if (grouping.kind === 'status') {
    if (targetKey !== 'canon' && targetKey !== 'rascunho') return null
    if (card.status === targetKey) return null
    return { status: targetKey }
  }
  const options = grouping.field.options ?? []
  if (targetKey !== '' && !options.includes(targetKey)) return null
  const current = card.properties?.[grouping.field.key]
  const currentKey = typeof current === 'string' && options.includes(current) ? current : ''
  if (currentKey === targetKey) return null
  const properties = { ...(card.properties ?? {}) }
  if (targetKey === '') delete properties[grouping.field.key]
  else properties[grouping.field.key] = targetKey
  return { properties }
}

/**
 * Colunas de um quadro livre (0.6.52) com os cards já dentro: a
 * entrada "Sem coluna" (chave '') primeiro — card novo ou ainda sem
 * posição cai nela, pronto para arrastar — e depois as colunas da
 * pessoa, na ordem dela. Dentro da coluna vale a ordem de chegada
 * (`seq` da posição); sem posição, a ordem recebida (a ordenação da
 * tela). Posição apontando para coluna que não existe mais (ou de
 * outro quadro) conta como sem coluna, nunca some com o card.
 */
export function groupCardsForCustomBoard<T extends CardLike>(
  cards: readonly T[],
  columns: readonly CustomBoardColumn[],
  placements: readonly CustomBoardPlacement[],
): CardBoardColumn<T>[] {
  const byCard = new Map<string, CustomBoardPlacement>()
  for (const placement of placements) {
    if (!byCard.has(placement.cardId)) byCard.set(placement.cardId, placement)
  }
  const known = new Set(columns.map((c) => c.id))
  const noColumn: CardBoardColumn<T> = { key: '', label: '', cards: [] }
  const grouped: CardBoardColumn<T>[] = columns.map((c) => ({ key: c.id, label: c.name, cards: [] }))
  const byKey = new Map(grouped.map((c) => [c.key, c]))
  const placed: { card: T; column: CardBoardColumn<T>; seq: number }[] = []
  for (const card of cards) {
    const placement = byCard.get(card.id)
    const column =
      placement && known.has(placement.columnId) ? byKey.get(placement.columnId)! : noColumn
    if (column === noColumn) noColumn.cards.push(card)
    else placed.push({ card, column, seq: placement!.seq })
  }
  placed.sort((a, b) => a.seq - b.seq)
  for (const { card, column } of placed) column.cards.push(card)
  return [noColumn, ...grouped]
}

/**
 * Dado curto do cartão do Quadro/Galeria: a primeira propriedade com
 * valor do tipo do card (ex.: a ocupação do Personagem), ou ''.
 */
export function cardShortDetail(card: CardLike, type: CardType | null | undefined, ctx: CardViewContext = {}): string {
  const fields = type?.schema ?? []
  // Descritivo primeiro (ocupação, posto, facção…); número/data só
  // quando não há nada descritivo preenchido.
  for (const field of fields) {
    if (field.kind === 'number' || field.kind === 'date') continue
    const text = cardPropertyText(card, field, ctx)
    if (text) return text
  }
  for (const field of fields) {
    const text = cardPropertyText(card, field, ctx)
    if (text) return text
  }
  return ''
}

/** Quantos cards a Tabela/Galeria desenham por vez (mundo grande). */
export const CARD_VIEW_PAGE_SIZE = 60
