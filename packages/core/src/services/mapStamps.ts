import type { Locale } from '../locales'
import { enStamps, ptStamps } from '../locales/stamps'

/**
 * Rótulo da categoria de carimbo no idioma (0.6.7).
 *
 * Os ids são os de `MAP_STAMP_CATEGORIES` (renderer, gerado por
 * `scripts/copy-map-stamps.mjs`): água, cidades, construções, costa,
 * estradas, floresta, marcadores, montanhas, ornamentos e terreno.
 * Categoria desconhecida devolve o próprio id — nunca quebra a tela.
 */
export function stampCategoryLabel(locale: Locale, categoryId: string): string {
  const key = `stamps.category.${categoryId}`
  const dict: Record<string, string> = locale === 'en' ? enStamps : ptStamps
  return dict[key] ?? (ptStamps as Record<string, string>)[key] ?? categoryId
}
