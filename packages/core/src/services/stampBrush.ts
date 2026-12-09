/**
 * Pincel de carimbo (0.3.4) — matemática pura, sem Node nem banco, então
 * pode ser importada pelo renderer (`@atlas/core/browser`).
 *
 * O pincel é DETERMINÍSTICO: cada cópia colocada ao arrastar usa o tamanho
 * e a rotação que o usuário configurou na paleta, sem variação aleatória
 * (na 0.3.3 o pincel sorteava escala, rotação e espelho a cada cópia, e o
 * usuário pediu para deixar como ele colocou). O espelho só existe manual,
 * no carimbo já colocado — o pincel nunca espelha.
 */

/** Tamanho do carimbo no pincel: 0,5× a 2,5× (mesmos limites dos sliders). */
export const STAMP_BRUSH_SCALE_MIN = 0.5
export const STAMP_BRUSH_SCALE_MAX = 2.5
/** Rotação do carimbo no pincel: −180° a 180°. */
export const STAMP_BRUSH_ROTATION_MIN = -180
export const STAMP_BRUSH_ROTATION_MAX = 180

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min
  return Math.min(max, Math.max(min, value))
}

/**
 * Resolve o tamanho e a rotação com que o pincel coloca cada cópia do
 * carimbo: exatamente os valores configurados (limitados aos intervalos
 * dos sliders), sempre sem espelho. Chamar duas vezes com os mesmos
 * valores devolve sempre o mesmo resultado — nada de sorteio.
 */
export function stampBrushPlacement(
  scale: number,
  rotation: number,
): { scale: number; rotation: number; flip: boolean } {
  return {
    scale: clamp(scale, STAMP_BRUSH_SCALE_MIN, STAMP_BRUSH_SCALE_MAX),
    rotation: clamp(rotation, STAMP_BRUSH_ROTATION_MIN, STAMP_BRUSH_ROTATION_MAX),
    flip: false,
  }
}
