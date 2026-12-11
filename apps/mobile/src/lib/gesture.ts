import type { ViewPoint } from './viewport'

/**
 * Desambiguação de gestos do quadro/mapa no celular (0.7.4).
 *
 * Reporte do laderic na 0.7.3: o texto solto do quadro estava
 * "bugado" — parecia tentar entrar numa interface e escrever ao mesmo
 * tempo. O modelo certo no toque, e o que este módulo garante:
 *
 * - **arrastar move** (o nó ou a vista, conforme onde o dedo pegou);
 * - **toque parado e curto** abre (editor do texto, card, pin);
 * - **segurar parado** abre o menu do nó;
 * - nunca dois desses no mesmo gesto. Segurar "mais ou menos"
 *   (passou do toque curto, não chegou no segurar) não faz nada —
 *   é a faixa morta que impede abrir o editor sem querer ao tentar
 *   arrastar devagar.
 *
 * E o clique fantasma: ao soltar o dedo, o navegador ainda dispara
 * um `click` sintético nas mesmas coordenadas. Se o toque abriu uma
 * folha de baixo (editor/menu), esse clique pode cair nela — no
 * fundo (fechando o editor na hora), no campo ou até num botão.
 * Por isso, ao terminar um gesto no canvas, o primeiro clique que
 * chegar logo em seguida no mesmo lugar é engolido.
 */

/** Movimento (px da tela) a partir do qual o toque vira arrasto. */
export const DRAG_THRESHOLD_PX = 12
/** Toque curto: no máximo este tempo, sem passar do limiar. */
export const TAP_MAX_MS = 450
/** Segurar: a partir deste tempo parado, abre o menu. */
export const LONG_PRESS_MS = 550
/** Janela em que o clique fantasma pós-toque é engolido. */
export const GHOST_CLICK_WINDOW_MS = 700
/** Raio (px) em volta do ponto onde o dedo soltou para ser fantasma. */
export const GHOST_CLICK_RADIUS_PX = 40

export function exceedsDragThreshold(start: ViewPoint, point: ViewPoint): boolean {
  return Math.hypot(point.x - start.x, point.y - start.y) > DRAG_THRESHOLD_PX
}

/**
 * Âncora do arrasto: o ponto a exatamente um limiar de distância do
 * início, na direção do movimento. Usar o primeiro ponto amostrado
 * além do limiar como âncora comeria o excesso — num arrasto rápido
 * (poucas amostras do dedo), o nó ficaria para trás ou nem sairia
 * do lugar. Com a âncora interpolada, o deslocamento nasce pequeno
 * ao cruzar o limiar e acompanha o dedo sem salto nem atraso.
 */
export function dragAnchor(start: ViewPoint, point: ViewPoint): ViewPoint {
  const dx = point.x - start.x
  const dy = point.y - start.y
  const dist = Math.hypot(dx, dy)
  if (dist === 0) return { ...start }
  const ratio = DRAG_THRESHOLD_PX / dist
  return { x: start.x + dx * ratio, y: start.y + dy * ratio }
}

export type ReleaseKind = 'tap' | 'drag' | 'long-press' | 'none'

/**
 * O que o gesto foi, ao soltar o dedo. Um gesto, um desfecho:
 * arrastou = drag (nunca abre nada); parado e curto = tap; segurado
 * até o menu abrir = long-press; o resto = nada.
 */
export function classifyRelease(input: {
  moved: boolean
  longPressed: boolean
  durationMs: number
  cancelled?: boolean
}): ReleaseKind {
  if (input.cancelled) return 'none'
  if (input.longPressed) return 'long-press'
  if (input.moved) return 'drag'
  if (input.durationMs <= TAP_MAX_MS) return 'tap'
  return 'none'
}

/**
 * Deslocamento do arrasto em px do mundo, contado a partir do ponto
 * em que o limiar foi cruzado (`anchor`) — não do ponto inicial.
 * Sem isso, o nó pula de uma vez o limiar inteiro (dividido pela
 * escala: com zoom afastado, um salto enorme) no primeiro movimento.
 */
export function dragDeltaFromAnchor(
  anchor: ViewPoint,
  point: ViewPoint,
  scale: number,
): ViewPoint {
  const safeScale = scale > 0 ? scale : 1
  return { x: (point.x - anchor.x) / safeScale, y: (point.y - anchor.y) / safeScale }
}

export interface GhostClickGuard {
  /** Coordenadas do clique (clientX/clientY) onde o dedo soltou. */
  x: number
  y: number
  /** Até quando (Date.now) o clique fantasma pode chegar. */
  until: number
}

export function armGhostClickGuard(
  clientPoint: ViewPoint,
  now: number,
): GhostClickGuard {
  return { x: clientPoint.x, y: clientPoint.y, until: now + GHOST_CLICK_WINDOW_MS }
}

/**
 * Este clique é o fantasma do toque que acabou de terminar? Só se
 * chegou dentro da janela e no mesmo lugar onde o dedo soltou —
 * um toque de verdade em outro lugar (ex.: botão +) passa.
 */
export function isGhostClick(
  guard: GhostClickGuard | null,
  clickPoint: ViewPoint,
  now: number,
): boolean {
  if (!guard || now > guard.until) return false
  return Math.hypot(clickPoint.x - guard.x, clickPoint.y - guard.y) <= GHOST_CLICK_RADIUS_PX
}
