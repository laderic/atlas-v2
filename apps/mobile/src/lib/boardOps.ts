import {
  addBoardEdge,
  addBoardNode,
  addBoardNodeEdge,
  BOARD_NODE_SIZE_LIMITS,
  moveBoardNode,
  removeBoardEdge,
  removeBoardNode,
  removeBoardNodeEdge,
  resizeBoardNode,
  restoreBoardNode,
  setBoardEdgeLabel,
  setBoardNodeEdgeLabel,
  type BoardEdge,
  type BoardNode,
  type BoardNodeEdge,
  type SqliteDatabase,
} from '@atlas/core'
import type { ViewPoint } from './viewport'

/**
 * Operações do quadro no celular (0.7.6) — a parte que não é tela:
 * ligar dois nós (card-card vira relação de verdade, o resto é
 * ligação só do quadro), editar/apagar ligação, conta do
 * redimensionar, toque perto de uma linha e o desfazer (mesma pilha
 * de inversos do Ctrl+Z do PC). Tudo pelos serviços do núcleo, sem
 * duplicar regra; aqui mora só a escolha de qual serviço chamar.
 */

export type BoardLink =
  | { kind: 'edge'; edge: BoardEdge }
  | { kind: 'nodeEdge'; edge: BoardNodeEdge }

export function linkId(link: BoardLink): string {
  return link.edge.id
}

export function linkLabel(link: BoardLink): string | null {
  return link.edge.label
}

/**
 * Liga dois nós do quadro, qualquer combinação — igual ao modo Ligar
 * do PC (0.6.10). Card com card chama `addBoardEdge` (relação real
 * em `card_links`); envolvendo em branco/texto/imagem, chama
 * `addBoardNodeEdge` (só do quadro). Duplicada no mesmo sentido e
 * auto-ligação são recusadas pelo núcleo, com a mensagem dele.
 */
export function linkBoardNodes(
  db: SqliteDatabase,
  boardId: string,
  from: BoardNode,
  to: BoardNode,
  label: string | null,
): BoardLink {
  if (from.kind === 'card' && from.cardId && to.kind === 'card' && to.cardId) {
    return {
      kind: 'edge',
      edge: addBoardEdge(db, {
        boardId,
        sourceCardId: from.cardId,
        targetCardId: to.cardId,
        label,
      }),
    }
  }
  return {
    kind: 'nodeEdge',
    edge: addBoardNodeEdge(db, { boardId, fromNodeId: from.id, toNodeId: to.id, label }),
  }
}

/** Edita o rótulo de uma ligação já criada (vazio apaga), nos dois tipos. */
export function setBoardLinkLabel(db: SqliteDatabase, link: BoardLink, label: string | null): BoardLink {
  return link.kind === 'edge'
    ? { kind: 'edge', edge: setBoardEdgeLabel(db, link.edge.id, label) }
    : { kind: 'nodeEdge', edge: setBoardNodeEdgeLabel(db, link.edge.id, label) }
}

/** Apaga uma ligação (a de card apaga também a relação, como no PC). */
export function removeBoardLink(db: SqliteDatabase, link: BoardLink): void {
  if (link.kind === 'edge') removeBoardEdge(db, link.edge.id)
  else removeBoardNodeEdge(db, link.edge.id)
}

/* ---------------- toque numa linha ---------------- */

/** Distância de um ponto ao segmento a–b (coordenadas do quadro). */
export function distanceToSegment(point: ViewPoint, a: ViewPoint, b: ViewPoint): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const lengthSq = dx * dx + dy * dy
  if (lengthSq === 0) return Math.hypot(point.x - a.x, point.y - a.y)
  const t = Math.min(1, Math.max(0, ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSq))
  return Math.hypot(point.x - (a.x + t * dx), point.y - (a.y + t * dy))
}

export interface BoardLine {
  link: BoardLink
  a: ViewPoint
  b: ViewPoint
}

/**
 * A ligação mais perto do toque, se estiver dentro do limiar — é o
 * que faz tocar numa linha fina funcionar com o dedo. Sem nenhuma
 * perto, devolve null (o toque foi no fundo).
 */
export function nearestBoardLink(
  lines: BoardLine[],
  point: ViewPoint,
  threshold: number,
): BoardLink | null {
  let best: BoardLink | null = null
  let bestDistance = threshold
  for (const line of lines) {
    const distance = distanceToSegment(point, line.a, line.b)
    if (distance <= bestDistance) {
      best = line.link
      bestDistance = distance
    }
  }
  return best
}

/* ---------------- redimensionar ---------------- */

export type ResizeMode = 'edge' | 'corner'

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

/**
 * Tamanho novo ao arrastar a borda direita (`edge`, só largura) ou o
 * canto inferior direito (`corner`, largura e altura) — mesma conta
 * do PC (0.6.11): mesmos limites do núcleo e, na imagem, a proporção
 * real da foto manda nos dois casos (no canto vale o eixo mais
 * puxado), para a foto aparecer inteira sem distorcer nem cortar.
 */
export function resizedNodeSize(
  orig: { width: number; height: number },
  delta: ViewPoint,
  mode: ResizeMode,
  aspect: number | null,
): { width: number; height: number } {
  const { minWidth, maxWidth, minHeight, maxHeight } = BOARD_NODE_SIZE_LIMITS
  let width: number
  let height: number
  if (aspect && aspect > 0) {
    const minW = Math.max(minWidth, minHeight * aspect)
    const maxW = Math.min(maxWidth, maxHeight * aspect)
    if (mode === 'edge') {
      width = clamp(orig.width + delta.x, minW, maxW)
    } else {
      const scale = Math.max((orig.width + delta.x) / orig.width, (orig.height + delta.y) / orig.height)
      width = clamp(orig.width * scale, minW, maxW)
    }
    height = width / aspect
  } else if (mode === 'edge') {
    width = clamp(orig.width + delta.x, minWidth, maxWidth)
    height = orig.height
  } else {
    width = clamp(orig.width + delta.x, minWidth, maxWidth)
    height = clamp(orig.height + delta.y, minHeight, maxHeight)
  }
  return { width: Math.round(width), height: Math.round(height) }
}

/* ---------------- desfazer ---------------- */

/**
 * Uma ação desfeita pelo botão Desfazer — guarda o inverso, não o
 * estado. Mesma pilha do Ctrl+Z do quadro do PC (0.3.1–0.6.11).
 */
export type BoardUndoAction =
  | { kind: 'addNode'; nodeId: string; cardId: string | null }
  | { kind: 'removeNode'; node: BoardNode; edges: BoardEdge[]; nodeEdges: BoardNodeEdge[] }
  | { kind: 'moveNode'; nodeId: string; from: { x: number; y: number } }
  | { kind: 'addLink'; link: BoardLink }
  | { kind: 'removeLink'; link: BoardLink }
  | { kind: 'resizeNode'; nodeId: string; from: { width: number; height: number } }
  | { kind: 'linkLabel'; link: BoardLink; from: string | null }

export const MAX_BOARD_UNDO = 50

/** Empilha uma ação de desfazer, cortando as mais antigas (como no PC). */
export function pushBoardUndo(stack: BoardUndoAction[], action: BoardUndoAction): BoardUndoAction[] {
  return [...stack.slice(-(MAX_BOARD_UNDO - 1)), action]
}

/** Recria uma ligação apagada, com o rótulo que ela tinha. */
function recreateLink(db: SqliteDatabase, boardId: string, link: BoardLink): void {
  if (link.kind === 'edge') {
    addBoardEdge(db, {
      boardId,
      sourceCardId: link.edge.sourceCardId,
      targetCardId: link.edge.targetCardId,
      label: link.edge.label,
    })
  } else {
    addBoardNodeEdge(db, {
      boardId,
      fromNodeId: link.edge.fromNodeId,
      toNodeId: link.edge.toNodeId,
      label: link.edge.label,
    })
  }
}

/**
 * Desfaz uma ação do quadro pelos serviços do núcleo. Nó de card
 * removido volta pelo `addBoardNode` (id novo — as ligações do
 * quadro dele são remapeadas); texto/imagem/em branco voltam pelo
 * `restoreBoardNode`, com o mesmo id e os mesmos dados.
 */
export function applyBoardUndo(db: SqliteDatabase, boardId: string, action: BoardUndoAction): void {
  switch (action.kind) {
    case 'addNode':
      removeBoardNode(db, action.nodeId)
      return
    case 'removeNode': {
      let restoredNodeId = action.node.id
      if (action.node.kind === 'card' && action.node.cardId) {
        const node = addBoardNode(db, {
          boardId,
          cardId: action.node.cardId,
          x: action.node.x,
          y: action.node.y,
        })
        restoredNodeId = node.id
        for (const edge of action.edges) {
          addBoardEdge(db, {
            boardId,
            sourceCardId: edge.sourceCardId,
            targetCardId: edge.targetCardId,
            label: edge.label,
          })
        }
      } else {
        restoreBoardNode(db, action.node)
      }
      for (const edge of action.nodeEdges) {
        addBoardNodeEdge(db, {
          boardId,
          fromNodeId: edge.fromNodeId === action.node.id ? restoredNodeId : edge.fromNodeId,
          toNodeId: edge.toNodeId === action.node.id ? restoredNodeId : edge.toNodeId,
          label: edge.label,
        })
      }
      return
    }
    case 'moveNode':
      moveBoardNode(db, action.nodeId, action.from.x, action.from.y)
      return
    case 'addLink':
      removeBoardLink(db, action.link)
      return
    case 'removeLink':
      recreateLink(db, boardId, action.link)
      return
    case 'resizeNode':
      resizeBoardNode(db, action.nodeId, action.from.width, action.from.height)
      return
    case 'linkLabel':
      setBoardLinkLabel(db, action.link, action.from)
      return
  }
}
