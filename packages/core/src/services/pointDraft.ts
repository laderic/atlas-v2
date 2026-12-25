/**
 * Desenho por pontos no mapa (0.6.41) — parte pura, sem banco.
 *
 * Região e marcação de terreno são desenhadas um clique por canto.
 * Enquanto o desenho está aberto, Ctrl+Z volta o último ponto (um por
 * vez, até o começo) e Ctrl+Y / Ctrl+Shift+Z refaz o ponto desfeito,
 * sem sair do modo de desenhar. Colocar um ponto novo limpa o refazer,
 * como em qualquer editor. A tela guarda `points` e `undone` e chama
 * estas funções; o desenho só vira dado quando a pessoa fecha.
 */

export interface PointDraft<P> {
  /** Pontos já colocados, na ordem dos cliques. */
  points: P[]
  /** Pontos desfeitos pelo Ctrl+Z, prontos para refazer (o último é o próximo). */
  undone: P[]
}

export function emptyPointDraft<P>(): PointDraft<P> {
  return { points: [], undone: [] }
}

/** Clique novo no mapa: entra no fim e limpa o refazer. */
export function addDraftPoint<P>(draft: PointDraft<P>, point: P): PointDraft<P> {
  return { points: [...draft.points, point], undone: [] }
}

/** Ctrl+Z: tira o último ponto e guarda para refazer. Sem ponto, nada muda. */
export function undoDraftPoint<P>(draft: PointDraft<P>): PointDraft<P> {
  if (draft.points.length === 0) return draft
  const last = draft.points[draft.points.length - 1]
  return { points: draft.points.slice(0, -1), undone: [...draft.undone, last] }
}

/** Ctrl+Y / Ctrl+Shift+Z: devolve o último ponto desfeito. Sem desfeito, nada muda. */
export function redoDraftPoint<P>(draft: PointDraft<P>): PointDraft<P> {
  if (draft.undone.length === 0) return draft
  const next = draft.undone[draft.undone.length - 1]
  return { points: [...draft.points, next], undone: draft.undone.slice(0, -1) }
}

/**
 * Editar zona já criada (0.6.44, pedido do laderic) — parte pura.
 *
 * A zona pronta ganha alças nos vértices: arrastar um ponto diminui ou
 * aumenta a forma, clicar numa aresta coloca um ponto novo ali, apagar
 * ponto nunca deixa a zona com menos de 3, e arrastar a zona inteira
 * realoca sem deformar (o deslocamento é preso nas bordas do mapa).
 * Cada ajuste fechado entra num histórico próprio: Ctrl+Z volta ajuste
 * por ajuste enquanto edita, Ctrl+Y refaz.
 */

export interface RegionPoint {
  x: number
  y: number
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n))

/** Arrasta um vértice para o ponto novo (preso dentro do mapa). */
export function moveRegionPoint(points: RegionPoint[], index: number, point: RegionPoint): RegionPoint[] {
  if (index < 0 || index >= points.length) return points
  return points.map((p, i) => (i === index ? { x: clamp01(point.x), y: clamp01(point.y) } : p))
}

/**
 * Ponto novo na aresta que sai do vértice `edgeIndex` (a última aresta
 * volta para o primeiro ponto): entra logo depois dele.
 */
export function insertRegionPoint(points: RegionPoint[], edgeIndex: number, point: RegionPoint): RegionPoint[] {
  if (points.length === 0 || edgeIndex < 0 || edgeIndex >= points.length) return points
  const next = [...points]
  next.splice(edgeIndex + 1, 0, { x: clamp01(point.x), y: clamp01(point.y) })
  return next
}

/** Apaga um vértice — nunca abaixo de 3 pontos (a zona precisa fechar). */
export function removeRegionPoint(points: RegionPoint[], index: number): RegionPoint[] {
  if (points.length <= 3 || index < 0 || index >= points.length) return points
  return points.filter((_, i) => i !== index)
}

/**
 * Move a zona inteira de (dx, dy) sem deformar: o deslocamento é
 * preso para nenhum ponto sair do mapa — encostou na borda, para.
 */
export function translateRegionPoints(points: RegionPoint[], dx: number, dy: number): RegionPoint[] {
  if (points.length === 0) return points
  const xs = points.map((p) => p.x)
  const ys = points.map((p) => p.y)
  const realDx = Math.min(1 - Math.max(...xs), Math.max(-Math.min(...xs), dx))
  const realDy = Math.min(1 - Math.max(...ys), Math.max(-Math.min(...ys), dy))
  return points.map((p) => ({ x: p.x + realDx, y: p.y + realDy }))
}

/** Histórico da edição: cada ajuste fechado vira um passo de Ctrl+Z. */
export interface RegionEditHistory {
  past: RegionPoint[][]
  present: RegionPoint[]
  future: RegionPoint[][]
}

export function startRegionEdit(points: RegionPoint[]): RegionEditHistory {
  return { past: [], present: points.map((p) => ({ ...p })), future: [] }
}

/** Ajuste fechado (soltou a alça, colocou/apagou ponto): entra no histórico. */
export function applyRegionEdit(history: RegionEditHistory, points: RegionPoint[]): RegionEditHistory {
  const same =
    points.length === history.present.length &&
    points.every((p, i) => p.x === history.present[i].x && p.y === history.present[i].y)
  if (same) return history
  return { past: [...history.past.slice(-49), history.present], present: points, future: [] }
}

export function undoRegionEdit(history: RegionEditHistory): RegionEditHistory {
  if (history.past.length === 0) return history
  return {
    past: history.past.slice(0, -1),
    present: history.past[history.past.length - 1],
    future: [history.present, ...history.future],
  }
}

export function redoRegionEdit(history: RegionEditHistory): RegionEditHistory {
  if (history.future.length === 0) return history
  return {
    past: [...history.past, history.present],
    present: history.future[0],
    future: history.future.slice(1),
  }
}
