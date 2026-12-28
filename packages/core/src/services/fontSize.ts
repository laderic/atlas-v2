/**
 * Tamanho de letra por tela (1.0.26, ideia da análise do Cythera):
 * cada tela de leitura/escrita — card, capítulo e Wiki — guarda o
 * seu tamanho, sem mexer nas outras. A conta pura mora aqui; a tela
 * guarda a escolha nas configurações do app (`fontSize.<tela>`).
 */

export type FontScreen = 'card' | 'chapter' | 'wiki'

export const FONT_SCREENS: readonly FontScreen[] = ['card', 'chapter', 'wiki']

/** Tamanho de sempre de cada tela, em px (o que ela já usava). */
export const FONT_DEFAULTS: Record<FontScreen, number> = {
  card: 16,
  chapter: 16,
  wiki: 17,
}

export const FONT_MIN = 12
export const FONT_MAX = 28
export const FONT_STEP = 1

/** Tamanho válido: inteiro dentro do limite; lixo vira o padrão. */
export function clampFontSize(screen: FontScreen, value: unknown): number {
  const n = typeof value === 'string' ? Number(value) : typeof value === 'number' ? value : NaN
  if (!Number.isFinite(n)) return FONT_DEFAULTS[screen]
  return Math.max(FONT_MIN, Math.min(FONT_MAX, Math.round(n)))
}

export function fontSettingKey(screen: FontScreen): string {
  return `fontSize.${screen}`
}

/** A tela tem ajuste próprio? (o pontinho no botão Aa) */
export function hasCustomFontSize(screen: FontScreen, value: number): boolean {
  return clampFontSize(screen, value) !== FONT_DEFAULTS[screen]
}
