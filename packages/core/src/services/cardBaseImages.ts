import { translate } from '../locales'

/**
 * Imagens base por tipo de card (0.6.25, pedido do laderic a partir de
 * um app semelhante): card sem foto não fica vazio — mostra a imagem
 * base do tipo dele (estátua dourada em pergaminho, uma para cada tipo
 * fixo). A imagem é recurso do app (public/card-base/<chave>.webp no
 * desktop e no mobile), nunca arquivo do mundo: não entra no save nem
 * no backup, e some assim que o card ganha foto própria.
 *
 * O tipo é reconhecido pelo ícone (chave estável dos tipos padrão,
 * mesmo se o usuário renomeou o tipo) e, sem ícone conhecido, pelo
 * nome em pt-BR ou en. Tipo criado pelo usuário sem ícone padrão não
 * tem imagem base — continua o desenho/letra de antes.
 */

export const CARD_BASE_IMAGE_KEYS = [
  'personagem',
  'lugar',
  'faccao',
  'item',
  'criatura',
  'lendas',
  'conhecimentos',
  'magia',
  'doenca',
  'idioma',
  'flora',
  'artefatos',
  'profissao',
  'religiao',
] as const

export type CardBaseImageKey = (typeof CARD_BASE_IMAGE_KEYS)[number]

/** Ícone padrão de cada tipo (o mesmo de DEFAULT_CARD_TYPES). */
const ICON_TO_KEY: Record<string, CardBaseImageKey> = {
  user: 'personagem',
  'map-pin': 'lugar',
  flag: 'faccao',
  gem: 'item',
  'paw-print': 'criatura',
  'book-open': 'lendas',
  scroll: 'conhecimentos',
  sparkles: 'magia',
  pill: 'doenca',
  languages: 'idioma',
  leaf: 'flora',
  shield: 'artefatos',
  briefcase: 'profissao',
  temple: 'religiao',
}

/** Chave da imagem base do tipo, ou null quando o tipo não tem uma. */
export function cardBaseImageKey(
  type: { icon?: string | null; name?: string | null } | null | undefined,
): CardBaseImageKey | null {
  if (!type) return null
  if (type.icon && ICON_TO_KEY[type.icon]) return ICON_TO_KEY[type.icon]
  if (type.name) {
    for (const key of CARD_BASE_IMAGE_KEYS) {
      if (translate('pt-BR', `cardtype.${key}.name`) === type.name) return key
      if (translate('en', `cardtype.${key}.name`) === type.name) return key
    }
  }
  return null
}

/**
 * Caminho da imagem base dentro dos recursos do app, relativo (sem
 * barra inicial, como os carimbos: no empacotado o renderer é file://).
 */
export function cardBaseImagePath(
  type: { icon?: string | null; name?: string | null } | null | undefined,
): string | null {
  const key = cardBaseImageKey(type)
  return key ? `card-base/${key}.webp` : null
}
