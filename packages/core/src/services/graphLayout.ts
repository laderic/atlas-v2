/**
 * Grafo de relações (0.6.30) — a parte pura: filtro por tipo, corte
 * honesto em mundo grande e o layout que se organiza sozinho
 * (forças: nós se repelem, ligações puxam como elástico, centro
 * segura o conjunto). Sem biblioteca nova: é matemática simples,
 * testável no núcleo e reutilizável na tela (desktop hoje, celular
 * amanhã). A montagem dos nós/ligações a partir do banco fica em
 * `graph.ts`; aqui só entra o grafo já montado.
 */
import type { GraphEdge, GraphNode, WorldGraph } from '../types'

/**
 * Teto de nós desenhados de uma vez. Acima disso a tela mostra os
 * mais ligados e avisa — filtrar por tipo reduz e traz o resto.
 * 250 nós com repulsão par a par continua leve (31 mil pares).
 */
export const MAX_GRAPH_NODES = 250

/** Raio do nó na tela: quem tem mais ligações aparece maior. */
export function graphNodeRadius(degree: number): number {
  return 15 + Math.min(13, Math.sqrt(Math.max(0, degree)) * 4.5)
}

/** Vizinhos diretos de um nó (para destacar no passar do mouse). */
export function graphNeighbors(edges: GraphEdge[], nodeId: string): Set<string> {
  const out = new Set<string>()
  for (const e of edges) {
    if (e.sourceId === nodeId) out.add(e.targetId)
    else if (e.targetId === nodeId) out.add(e.sourceId)
  }
  return out
}

/**
 * Filtra o grafo pelos tipos escolhidos (`null` = todos; a chave
 * `null` dentro do conjunto é "sem tipo"). Ligação só fica se os
 * dois lados continuam no grafo.
 */
export function filterGraphByTypes(
  graph: WorldGraph,
  typeIds: ReadonlySet<string | null> | null,
): WorldGraph {
  if (!typeIds) return graph
  const nodes = graph.nodes.filter((n) => typeIds.has(n.typeId))
  const kept = new Set(nodes.map((n) => n.id))
  return {
    nodes,
    edges: graph.edges.filter((e) => kept.has(e.sourceId) && kept.has(e.targetId)),
  }
}

export interface LimitedGraph {
  graph: WorldGraph
  /** `true` quando o corte escondeu nós (a tela avisa). */
  truncated: boolean
  totalNodes: number
  shownNodes: number
}

/**
 * Corte em mundo grande: ficam os nós mais ligados (empate pelo
 * título, para o resultado ser estável) e as ligações entre eles.
 */
export function limitGraph(graph: WorldGraph, max: number = MAX_GRAPH_NODES): LimitedGraph {
  if (graph.nodes.length <= max) {
    return { graph, truncated: false, totalNodes: graph.nodes.length, shownNodes: graph.nodes.length }
  }
  const sorted = [...graph.nodes].sort(
    (a, b) => b.degree - a.degree || a.title.localeCompare(b.title),
  )
  const nodes = sorted.slice(0, max)
  const kept = new Set(nodes.map((n) => n.id))
  return {
    graph: {
      nodes,
      edges: graph.edges.filter((e) => kept.has(e.sourceId) && kept.has(e.targetId)),
    },
    truncated: true,
    totalNodes: graph.nodes.length,
    shownNodes: nodes.length,
  }
}

/** Normaliza para a busca do grafo: minúsculas, sem acentos. */
export function normalizeGraphSearch(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

export interface GraphLayoutNode {
  id: string
  x: number
  y: number
  vx: number
  vy: number
  /** Nó segurado pelo usuário (arrastando): a força não move ele. */
  fixed: boolean
}

/**
 * Layout por forças, determinístico: os nós nascem numa espiral
 * (ângulo de ouro) e cada `step()` aplica repulsão entre todos,
 * elástico nas ligações e uma gravidade fraca para o centro, com a
 * "temperatura" (`alpha`) esfriando até parar. Arrastar um nó
 * esquenta de novo (`reheat`) para a rede se ajeitar em volta.
 * Coordenadas centradas em (0,0); a tela cuida de zoom/arrastar.
 */
export class GraphLayout {
  readonly nodes: GraphLayoutNode[]
  private readonly byId = new Map<string, GraphLayoutNode>()
  private readonly springs: { a: GraphLayoutNode; b: GraphLayoutNode }[] = []
  private alpha = 1

  constructor(nodes: GraphNode[], edges: GraphEdge[]) {
    const golden = Math.PI * (3 - Math.sqrt(5))
    this.nodes = nodes.map((node, i) => {
      const radius = 26 * Math.sqrt(i + 0.5)
      const angle = i * golden
      const placed: GraphLayoutNode = {
        id: node.id,
        x: Math.cos(angle) * radius,
        y: Math.sin(angle) * radius,
        vx: 0,
        vy: 0,
        fixed: false,
      }
      this.byId.set(node.id, placed)
      return placed
    })
    for (const edge of edges) {
      const a = this.byId.get(edge.sourceId)
      const b = this.byId.get(edge.targetId)
      if (a && b && a !== b) this.springs.push({ a, b })
    }
  }

  get(id: string): GraphLayoutNode | undefined {
    return this.byId.get(id)
  }

  /** Temperatura atual: perto de 0, a rede assentou. */
  get temperature(): number {
    return this.alpha
  }

  /** Esquenta a simulação (arrastar nó, filtrar) para reorganizar. */
  reheat(alpha = 0.55): void {
    this.alpha = Math.max(this.alpha, alpha)
  }

  /** Segura/solta um nó numa posição (arrastar na tela). */
  setFixed(id: string, pos: { x: number; y: number } | null): void {
    const node = this.byId.get(id)
    if (!node) return
    if (pos) {
      node.x = pos.x
      node.y = pos.y
      node.vx = 0
      node.vy = 0
      node.fixed = true
    } else {
      node.fixed = false
    }
  }

  /**
   * Um passo da simulação. Devolve `true` enquanto ainda vale a
   * pena animar (temperatura acima do mínimo ou nó segurado).
   */
  step(): boolean {
    const nodes = this.nodes
    const alpha = this.alpha
    if (alpha < 0.004 && !nodes.some((n) => n.fixed)) return false

    // Repulsão par a par (com teto de alcance para não custar caro
    // nem empurrar quem já está longe).
    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i]
      for (let j = i + 1; j < nodes.length; j++) {
        const b = nodes[j]
        let dx = a.x - b.x
        let dy = a.y - b.y
        let distSq = dx * dx + dy * dy
        if (distSq > 420 * 420) continue
        if (distSq < 1) {
          // Nós sobrepostos: separa numa direção estável qualquer.
          dx = (i % 7) - 3 || 1
          dy = (j % 5) - 2 || 1
          distSq = dx * dx + dy * dy
        }
        const dist = Math.sqrt(distSq)
        const force = Math.min(9000 / distSq, 2.2) * alpha
        const fx = (dx / dist) * force
        const fy = (dy / dist) * force
        if (!a.fixed) {
          a.vx += fx
          a.vy += fy
        }
        if (!b.fixed) {
          b.vx -= fx
          b.vy -= fy
        }
      }
    }

    // Elástico das ligações: comprimento de descanso ~120.
    for (const { a, b } of this.springs) {
      const dx = b.x - a.x
      const dy = b.y - a.y
      const dist = Math.max(1, Math.hypot(dx, dy))
      const force = ((dist - 120) / dist) * 0.045 * alpha
      const fx = dx * force
      const fy = dy * force
      if (!a.fixed) {
        a.vx += fx
        a.vy += fy
      }
      if (!b.fixed) {
        b.vx -= fx
        b.vy -= fy
      }
    }

    // Gravidade fraca para o centro + atrito + movimento.
    for (const node of nodes) {
      if (node.fixed) continue
      node.vx += -node.x * 0.0016 * alpha
      node.vy += -node.y * 0.0016 * alpha
      node.vx *= 0.82
      node.vy *= 0.82
      node.x += node.vx
      node.y += node.vy
    }

    this.alpha *= 0.985
    return true
  }
}
