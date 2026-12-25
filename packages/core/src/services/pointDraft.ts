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
