/**
 * Matemática da vista de quadros e mapas no celular (0.7.3): pan,
 * pinça para zoom e enquadrar o conteúdo. Puro e testável — quem
 * escuta o dedo é o hook `usePanZoom`; aqui só mora a conta.
 *
 * A vista é uma transformação simples: um ponto do "mundo" (px do
 * canvas do quadro ou do mapa) vira ponto da tela com
 * `tela = mundo * scale + (tx, ty)`. O elemento interno recebe
 * `transform: translate(tx, ty) scale(scale)` com origem no canto.
 */

export interface ViewTransform {
  scale: number
  tx: number
  ty: number
}

export interface ViewPoint {
  x: number
  y: number
}

export interface ViewBounds {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

export function clampScale(scale: number, minScale: number, maxScale: number): number {
  if (!Number.isFinite(scale)) return minScale
  return Math.min(maxScale, Math.max(minScale, scale))
}

export function screenToWorld(t: ViewTransform, p: ViewPoint): ViewPoint {
  return { x: (p.x - t.tx) / t.scale, y: (p.y - t.ty) / t.scale }
}

export function worldToScreen(t: ViewTransform, p: ViewPoint): ViewPoint {
  return { x: p.x * t.scale + t.tx, y: p.y * t.scale + t.ty }
}

/**
 * Zoom mantendo parado o ponto da tela `center` (o meio da pinça ou o
 * cursor): o que estava embaixo do dedo continua embaixo do dedo.
 */
export function zoomAt(
  t: ViewTransform,
  center: ViewPoint,
  nextScale: number,
  minScale: number,
  maxScale: number,
): ViewTransform {
  const scale = clampScale(nextScale, minScale, maxScale)
  const world = screenToWorld(t, center)
  return { scale, tx: center.x - world.x * scale, ty: center.y - world.y * scale }
}

/**
 * Pinça: dois dedos que começaram em `startMid` a `startDist` um do
 * outro e agora estão em `mid` a `dist`. O ponto do mundo que estava
 * no meio dos dedos acompanha o meio novo, com a escala proporcional
 * à distância — arrastar os dois dedos juntos também move a vista.
 */
export function pinchTransform(
  start: ViewTransform,
  startMid: ViewPoint,
  startDist: number,
  mid: ViewPoint,
  dist: number,
  minScale: number,
  maxScale: number,
): ViewTransform {
  const factor = startDist > 0 ? dist / startDist : 1
  const scale = clampScale(start.scale * factor, minScale, maxScale)
  const world = screenToWorld(start, startMid)
  return { scale, tx: mid.x - world.x * scale, ty: mid.y - world.y * scale }
}

/** Enquadra um retângulo do mundo na tela, com respiro em px de tela. */
export function fitBounds(
  bounds: ViewBounds,
  viewWidth: number,
  viewHeight: number,
  padding = 24,
  maxScale = 1,
): ViewTransform {
  const w = Math.max(1, bounds.maxX - bounds.minX)
  const h = Math.max(1, bounds.maxY - bounds.minY)
  const availW = Math.max(1, viewWidth - padding * 2)
  const availH = Math.max(1, viewHeight - padding * 2)
  const scale = Math.min(maxScale, availW / w, availH / h)
  const cx = (bounds.minX + bounds.maxX) / 2
  const cy = (bounds.minY + bounds.maxY) / 2
  return { scale, tx: viewWidth / 2 - cx * scale, ty: viewHeight / 2 - cy * scale }
}

/** Limites que abraçam todos os nós de um quadro (null se vazio). */
export function boundsOfNodes(
  nodes: readonly { x: number; y: number; width: number; height: number }[],
): ViewBounds | null {
  if (nodes.length === 0) return null
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const n of nodes) {
    minX = Math.min(minX, n.x)
    minY = Math.min(minY, n.y)
    maxX = Math.max(maxX, n.x + n.width)
    maxY = Math.max(maxY, n.y + n.height)
  }
  return { minX, minY, maxX, maxY }
}
