/**
 * Ajustar a capa do card (1.0.41, pedido do laderic): escolher o
 * enquadramento da foto de capa — arrastar o foco e dar zoom — em
 * vez de o corte automático no meio esconder a parte importante.
 *
 * O ajuste mora em `properties.coverAdjust` (como a decoração):
 * `x`/`y` são o foco em porcentagem (0 = esquerda/topo, 100 =
 * direita/base, 50 = centro, que é o comportamento de sempre) e
 * `zoom` vai de 1 (foto inteira no corte) a 3. Save antigo sem
 * ajuste abre igual; ajuste no padrão não ocupa o save; no modo
 * jogador ele só é lido (a capa aparece enquadrada, sem botão).
 */

export interface CoverAdjust {
  x: number
  y: number
  zoom: number
}

export const DEFAULT_COVER_ADJUST: CoverAdjust = { x: 50, y: 50, zoom: 1 }
export const COVER_ZOOM_MIN = 1
export const COVER_ZOOM_MAX = 3

function clamp(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN
  if (!Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, Math.round(n * 10) / 10))
}

/** Só números dentro da faixa sobrevivem; o resto volta ao padrão. */
export function cleanCoverAdjust(raw: unknown): CoverAdjust {
  const value = (raw ?? {}) as Partial<CoverAdjust>
  return {
    x: clamp(value.x, 0, 100, DEFAULT_COVER_ADJUST.x),
    y: clamp(value.y, 0, 100, DEFAULT_COVER_ADJUST.y),
    zoom: clamp(value.zoom, COVER_ZOOM_MIN, COVER_ZOOM_MAX, DEFAULT_COVER_ADJUST.zoom),
  }
}

export function coverAdjustOf(properties: Record<string, unknown> | null | undefined): CoverAdjust {
  return cleanCoverAdjust(properties?.coverAdjust)
}

export function hasCoverAdjust(adjust: CoverAdjust): boolean {
  return adjust.x !== DEFAULT_COVER_ADJUST.x || adjust.y !== DEFAULT_COVER_ADJUST.y || adjust.zoom !== DEFAULT_COVER_ADJUST.zoom
}

/**
 * Arrastar a foto dentro da moldura: `dx`/`dy` são o quanto o mouse
 * andou (px) e `overflowX`/`overflowY` o quanto a foto exibida passa
 * da moldura em cada eixo. Arrastar para a direita revela o lado
 * esquerdo da foto (foco anda para a esquerda), e o movimento segue
 * o dedo: a foto anda exatamente o que o mouse andou. Eixo sem
 * sobra (foto cabe inteira nele) não se mexe.
 */
export function dragCoverAdjust(
  start: CoverAdjust,
  dx: number,
  dy: number,
  overflowX: number,
  overflowY: number,
): CoverAdjust {
  return cleanCoverAdjust({
    x: overflowX > 0 ? start.x - (dx * 100) / overflowX : start.x,
    y: overflowY > 0 ? start.y - (dy * 100) / overflowY : start.y,
    zoom: start.zoom,
  })
}

/**
 * Sobra da foto exibida além da moldura, por eixo: a foto cobre a
 * moldura (`object-fit: cover`) e depois amplia pelo zoom. É a
 * conta que o arrastar usa para seguir o dedo.
 */
export function coverOverflow(
  frameWidth: number,
  frameHeight: number,
  imageWidth: number,
  imageHeight: number,
  zoom: number,
): { x: number; y: number } {
  if (frameWidth <= 0 || frameHeight <= 0 || imageWidth <= 0 || imageHeight <= 0) return { x: 0, y: 0 }
  const scale = Math.max(frameWidth / imageWidth, frameHeight / imageHeight) * zoom
  return {
    x: Math.max(0, imageWidth * scale - frameWidth),
    y: Math.max(0, imageHeight * scale - frameHeight),
  }
}
