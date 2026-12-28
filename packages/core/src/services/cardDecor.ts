/**
 * Decorar o card (1.0.35, ideia da análise de concorrentes do X —
 * LoreBible): moldura, cor de fundo e adesivo decorativo escolhidos
 * por grade de miniaturas. A decoração mora em `properties.decor`
 * (ids de catálogo, nunca texto do usuário): save antigo sem decor
 * abre igual, e no modo jogador ela não carrega nada secreto — card
 * secreto continua fora inteiro, decorado ou não.
 *
 * Os adesivos reaproveitam os carimbos originais do Atlas
 * (public/map-stamps), os mesmos do mapa desenhado.
 */

export interface CardDecor {
  frame: string
  background: string
  sticker: string
}

export const DECOR_FRAMES = ['none', 'pergaminho', 'ouro', 'noite', 'musgo', 'vinho', 'simples'] as const
export const DECOR_BACKGROUNDS = ['none', 'pergaminho', 'areia', 'ceu', 'musgo', 'vinho', 'noite', 'rosa'] as const
export const DECOR_STICKERS = [
  'none',
  'ornamentos/coroa',
  'ornamentos/dragao',
  'ornamentos/rosa-dos-ventos',
  'ornamentos/divisor-ornamental',
  'ornamentos/moldura-canto',
  'ornamentos/monstro-marinho',
  'marcadores/caveira',
  'marcadores/escudo',
  'marcadores/espadas-cruzadas',
  'marcadores/bandeira',
  'marcadores/pergaminho-enrolado',
  'marcadores/marca-x',
] as const

export const EMPTY_DECOR: CardDecor = { frame: 'none', background: 'none', sticker: 'none' }

/** Só ids do catálogo sobrevivem; o resto volta para "nenhum". */
export function cleanCardDecor(raw: unknown): CardDecor {
  const value = (raw ?? {}) as Partial<CardDecor>
  return {
    frame: (DECOR_FRAMES as readonly string[]).includes(value.frame ?? '') ? (value.frame as string) : 'none',
    background: (DECOR_BACKGROUNDS as readonly string[]).includes(value.background ?? '')
      ? (value.background as string)
      : 'none',
    sticker: (DECOR_STICKERS as readonly string[]).includes(value.sticker ?? '') ? (value.sticker as string) : 'none',
  }
}

export function cardDecorOf(properties: Record<string, unknown> | null | undefined): CardDecor {
  return cleanCardDecor(properties?.decor)
}

export function hasDecor(decor: CardDecor): boolean {
  return decor.frame !== 'none' || decor.background !== 'none' || decor.sticker !== 'none'
}

/** Caminho do adesivo nos recursos do app (null = sem adesivo). */
export function decorStickerPath(sticker: string): string | null {
  return sticker === 'none' ? null : `map-stamps/${sticker}.png`
}
