import type { MapPath } from '@atlas/core'
import { pathStyleMeta } from '@atlas/core/browser'

/**
 * Desenho dos caminhos no canvas 2D — o mesmo desenho serve para o
 * Exportar PNG (e os mesmos estilos alimentam o SVG da tela).
 *
 * Trilha: linha pontilhada de tinta marrom escura. Estrada: linha grossa
 * de tinta com o meio claro. Rio: linha azul suave. Tudo no traço
 * desenhado à mão dos carimbos — nada de cor chapada.
 */

/** Caminho SVG (`d`) a partir dos pontos relativos do caminho. */
export function pathSvgD(path: MapPath, mapWidth: number, mapHeight: number): string {
  return path.points.map((p, i) => `${i === 0 ? 'M' : 'L'}${(p.x * mapWidth).toFixed(1)} ${(p.y * mapHeight).toFixed(1)}`).join(' ')
}

/** Traça uma polilinha no canvas com um estilo de traço. */
function trace(
  ctx: CanvasRenderingContext2D,
  d: { x: number; y: number }[],
  strokeStyle: string,
  lineWidth: number,
  dash?: [number, number],
  alpha?: number,
): void {
  if (d.length < 2) return
  ctx.save()
  ctx.beginPath()
  ctx.moveTo(d[0].x, d[0].y)
  for (let i = 1; i < d.length; i++) ctx.lineTo(d[i].x, d[i].y)
  ctx.strokeStyle = strokeStyle
  ctx.lineWidth = lineWidth
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  if (dash) ctx.setLineDash(dash)
  if (alpha !== undefined) ctx.globalAlpha = alpha
  ctx.stroke()
  ctx.restore()
}

export function drawMapPath(ctx: CanvasRenderingContext2D, path: MapPath, mapWidth: number, mapHeight: number): void {
  const pts = path.points.map((p) => ({ x: p.x * mapWidth, y: p.y * mapHeight }))
  if (pts.length < 2) return
  const meta = pathStyleMeta(path.style)
  if (meta.id === 'estrada') {
    trace(ctx, pts, meta.color, path.width)
    if (meta.innerColor && meta.innerRatio) trace(ctx, pts, meta.innerColor, path.width * meta.innerRatio)
    return
  }
  const dash: [number, number] | undefined = meta.dash
    ? [path.width * meta.dash[0], path.width * meta.dash[1]]
    : undefined
  trace(ctx, pts, meta.color, path.width, dash, meta.alpha)
}
