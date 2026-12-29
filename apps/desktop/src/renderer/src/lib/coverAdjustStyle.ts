import type { CSSProperties } from 'react'
import { coverAdjustOf, hasCoverAdjust, type CoverAdjust } from '@atlas/core/browser'

/**
 * Estilo do enquadramento da capa (1.0.41): o foco vira
 * `object-position` e o zoom amplia a partir do foco, sem deformar
 * a foto. Quem usa precisa de um pai com `overflow-hidden` (a
 * moldura da capa) para o zoom não vazar. Sem ajuste, nenhum
 * estilo — a capa fica como sempre foi.
 */
export function coverAdjustStyle(adjust: CoverAdjust): CSSProperties | undefined {
  if (!hasCoverAdjust(adjust)) return undefined
  return {
    objectPosition: `${adjust.x}% ${adjust.y}%`,
    transform: adjust.zoom !== 1 ? `scale(${adjust.zoom})` : undefined,
    transformOrigin: `${adjust.x}% ${adjust.y}%`,
  }
}

/** Atalho: estilo direto das propriedades do card. */
export function coverStyleOf(properties: Record<string, unknown> | null | undefined): CSSProperties | undefined {
  return coverAdjustStyle(coverAdjustOf(properties))
}
