import type { Card, CardSummary } from '../types'
import { asDoc, extractTags, plainText } from './content'
import { stripSecretText } from './secrets'
import { stripTextFormat } from './textFormat'

/**
 * Resumo leve do card (1.0.18, Fase 4 item 19): tudo que lista, home,
 * busca e grafo mostram — título, tipo, pasta, capa, propriedades,
 * apelidos, status — mais o trecho inicial do texto e as tags, SEM o
 * texto inteiro. Abrir o mundo não carrega mais o conteúdo de todos
 * os cards para a tela; o texto completo só vem quando o card abre
 * (`cards.get`), quando a Wiki mostra a página ou no hover da menção.
 *
 * O trecho nunca mostra trecho secreto `||…||` (nem para o mestre na
 * lista, como já era) e as tags de dentro de segredo não entram —
 * no modo jogador o card já chega limpo da origem antes daqui.
 */
export const CARD_EXCERPT_LENGTH = 220

export function cardExcerpt(card: Pick<Card, 'content'>): string {
  // Só os primeiros blocos até passar do tamanho do trecho — card
  // com texto enorme não é varrido inteiro só para mostrar o começo.
  // (Se o começo for quase todo trecho secreto, o resumo pode sair
  // curto; o texto completo continua a um clique, no card.)
  const doc = asDoc(card.content)
  let raw = ''
  for (const block of doc.content ?? []) {
    raw += plainText(block)
    if (raw.length > CARD_EXCERPT_LENGTH * 3) break
  }
  return stripTextFormat(stripSecretText(raw))
    .replace(/@(?=\S)/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, CARD_EXCERPT_LENGTH)
}

export function cardToSummary(card: Card): CardSummary {
  const { content: _content, ...rest } = card
  return {
    ...rest,
    excerpt: cardExcerpt(card),
    tags: extractTags(card.content),
  }
}

export function cardsToSummaries(cards: Card[]): CardSummary[] {
  return cards.map(cardToSummary)
}
