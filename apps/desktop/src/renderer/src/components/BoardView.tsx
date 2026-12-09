import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Board, BoardEdge, BoardNode, Card, MediaItem } from '@atlas/core'
import { mediaUrl } from '../lib/media'
import { safeCall } from '../lib/safeApi'
import { useWorkspace } from '../store/workspace'

/**
 * Quadro (canvas livre, Fase 2, 0.3.0): mini-cards soltos num canvas
 * infinito em pergaminho, ligados por arestas que são relações de verdade
 * no banco (card_links, relation 'board'). Com minimapa.
 */
const NODE_W = 160
const NODE_H = 116

export function BoardView({ worldId, onOpenCard }: { worldId: string; onOpenCard: (id: string) => void }) {
  const { cards, cardTypes } = useWorkspace()
  const [board, setBoard] = useState<Board | null>(null)
  const [nodes, setNodes] = useState<BoardNode[]>([])
  const [edges, setEdges] = useState<BoardEdge[]>([])
  const [media, setMedia] = useState<MediaItem[]>([])
  const [loading, setLoading] = useState(true)

  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [zoom, setZoom] = useState(1)
  const containerRef = useRef<HTMLDivElement>(null)

  const [linkMode, setLinkMode] = useState(false)
  const [linkFrom, setLinkFrom] = useState<string | null>(null)
  const [linkLabel, setLinkLabel] = useState('')
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null)
  // Posição otimista enquanto um nó é arrastado.
  const [dragPos, setDragPos] = useState<{ id: string; x: number; y: number } | null>(null)

  const cardById = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards])
  const mediaById = useMemo(() => new Map(media.map((m) => [m.id, m])), [media])
  const typeOf = (card: Card) => cardTypes.find((t) => t.id === card.typeId)

  const loadBoard = useCallback(async () => {
    setLoading(true)
    try {
      const b = await safeCall('Não foi possível abrir o quadro', () => window.atlas.boards.ensure(worldId))
      setBoard(b)
      const [n, e, m] = await Promise.all([
        safeCall('Não foi possível carregar os nós', () => window.atlas.boards.nodes(b.id)),
        safeCall('Não foi possível carregar as ligações', () => window.atlas.boards.edges(b.id)),
        safeCall('Não foi possível carregar a mídia', () => window.atlas.media.list(worldId)),
      ])
      setNodes(n)
      setEdges(e)
      setMedia(m)
    } catch {
      setBoard(null)
    } finally {
      setLoading(false)
    }
  }, [worldId])

  useEffect(() => {
    void loadBoard()
  }, [loadBoard])

  /** Converte coordenada de tela (cliente) para coordenada do canvas. */
  const toCanvas = (clientX: number, clientY: number): { x: number; y: number } | null => {
    const el = containerRef.current
    if (!el) return null
    const rect = el.getBoundingClientRect()
    return { x: (clientX - rect.left - pan.x) / zoom, y: (clientY - rect.top - pan.y) / zoom }
  }

  /** Centro da vista atual, em coordenadas do canvas. */
  const viewCenter = (): { x: number; y: number } => {
    const el = containerRef.current
    if (!el) return { x: 0, y: 0 }
    return {
      x: (el.clientWidth / 2 - pan.x) / zoom - NODE_W / 2,
      y: (el.clientHeight / 2 - pan.y) / zoom - NODE_H / 2,
    }
  }

  const addNode = async (cardId: string, at?: { x: number; y: number }) => {
    if (!board) return
    if (nodes.some((n) => n.cardId === cardId)) {
      // O card já está no quadro — centraliza a vista nele.
      const node = nodes.find((n) => n.cardId === cardId)!
      centerOn(node.x + NODE_W / 2, node.y + NODE_H / 2)
      return
    }
    const pos = at ?? viewCenter()
    try {
      const node = await safeCall('Não foi possível adicionar o card ao quadro', () =>
        window.atlas.boards.addNode({ boardId: board.id, cardId, x: Math.round(pos.x), y: Math.round(pos.y) }),
      )
      setNodes((prev) => [...prev, node])
    } catch {
      // O safeCall já mostrou o toast de erro.
    }
  }

  const centerOn = (canvasX: number, canvasY: number) => {
    const el = containerRef.current
    if (!el) return
    setPan({ x: el.clientWidth / 2 - canvasX * zoom, y: el.clientHeight / 2 - canvasY * zoom })
  }

  const removeEdge = async (edge: BoardEdge) => {
    if (!window.confirm('Remover esta ligação?')) return
    try {
      await safeCall('Não foi possível remover a ligação', () => window.atlas.boards.removeEdge(edge.id))
      setEdges((prev) => prev.filter((e) => e.id !== edge.id))
      setSelectedEdgeId(null)
    } catch {
      // O safeCall já mostrou o toast de erro.
    }
  }

  // --- Pan do fundo ---
  const panDrag = useRef<{ startX: number; startY: number; panX: number; panY: number; moved: boolean } | null>(null)

  const onCanvasPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return
    panDrag.current = { startX: e.clientX, startY: e.clientY, panX: pan.x, panY: pan.y, moved: false }
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  }

  const onCanvasPointerMove = (e: React.PointerEvent) => {
    const drag = panDrag.current
    if (!drag) return
    const dx = e.clientX - drag.startX
    const dy = e.clientY - drag.startY
    if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true
    if (drag.moved) setPan({ x: drag.panX + dx, y: drag.panY + dy })
  }

  const onCanvasPointerUp = () => {
    panDrag.current = null
  }

  // --- Arrastar nós ---
  const nodeDrag = useRef<{ id: string; offsetX: number; offsetY: number; origX: number; origY: number; moved: boolean } | null>(null)

  const onNodePointerDown = (e: React.PointerEvent, node: BoardNode) => {
    if (e.button !== 0) return
    e.stopPropagation()
    const pos = toCanvas(e.clientX, e.clientY)
    if (!pos) return
    nodeDrag.current = {
      id: node.id,
      offsetX: pos.x - node.x,
      offsetY: pos.y - node.y,
      origX: node.x,
      origY: node.y,
      moved: false,
    }
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  }

  const onNodePointerMove = (e: React.PointerEvent, node: BoardNode) => {
    const drag = nodeDrag.current
    if (!drag || drag.id !== node.id) return
    const pos = toCanvas(e.clientX, e.clientY)
    if (!pos) return
    if (Math.abs(pos.x - drag.origX - drag.offsetX) + Math.abs(pos.y - drag.origY - drag.offsetY) > 2) drag.moved = true
    if (drag.moved) {
      setDragPos({ id: node.id, x: Math.round(pos.x - drag.offsetX), y: Math.round(pos.y - drag.offsetY) })
    }
  }

  const onNodePointerUp = async (e: React.PointerEvent, node: BoardNode) => {
    const drag = nodeDrag.current
    nodeDrag.current = null
    if (!drag || drag.id !== node.id) return
    if (!drag.moved) {
      // Clique (sem arrastar): no modo Ligar, escolhe os dois extremos.
      if (linkMode) {
        if (!linkFrom) {
          setLinkFrom(node.cardId)
        } else if (linkFrom !== node.cardId) {
          if (!board) return
          try {
            const edge = await safeCall('Não foi possível criar a ligação', () =>
              window.atlas.boards.addEdge({
                boardId: board.id,
                sourceCardId: linkFrom,
                targetCardId: node.cardId,
                label: linkLabel.trim() || null,
              }),
            )
            setEdges((prev) => [...prev, edge])
            setLinkFrom(null)
          } catch {
            // O safeCall já mostrou o toast de erro.
          }
        }
      }
      return
    }
    const pos = dragPos
    setDragPos(null)
    if (!pos) return
    try {
      const updated = await safeCall('Não foi possível mover o nó', () => window.atlas.boards.moveNode(node.id, pos.x, pos.y))
      setNodes((prev) => prev.map((n) => (n.id === updated.id ? updated : n)))
    } catch {
      // O safeCall já mostrou o toast de erro.
    }
  }

  const nodePos = (node: BoardNode) =>
    dragPos?.id === node.id ? { x: dragPos.x, y: dragPos.y } : { x: node.x, y: node.y }
  const nodeCenter = (node: BoardNode) => {
    const pos = nodePos(node)
    return { x: pos.x + NODE_W / 2, y: pos.y + NODE_H / 2 }
  }

  // --- Minimapa ---
  const minimap = useMemo(() => {
    if (nodes.length === 0) return null
    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity
    for (const n of nodes) {
      minX = Math.min(minX, n.x)
      minY = Math.min(minY, n.y)
      maxX = Math.max(maxX, n.x + NODE_W)
      maxY = Math.max(maxY, n.y + NODE_H)
    }
    const pad = 80
    minX -= pad
    minY -= pad
    maxX += pad
    maxY += pad
    const w = maxX - minX
    const h = maxY - minY
    const scale = Math.min(180 / w, 120 / h)
    return { minX, minY, w, h, scale }
  }, [nodes])

  const onMinimapClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!minimap) return
    const rect = e.currentTarget.getBoundingClientRect()
    const mx = (e.clientX - rect.left) / minimap.scale + minimap.minX
    const my = (e.clientY - rect.top) / minimap.scale + minimap.minY
    centerOn(mx, my)
  }

  const zoomAt = (factor: number) => {
    setZoom((z) => Math.min(3, Math.max(0.2, z * factor)))
  }

  if (loading) {
    return <p className="py-8 text-center text-sm text-muted">Carregando quadro…</p>
  }

  return (
    <div className="flex min-h-0 flex-1 gap-4">
      {/* Barra lateral: cards do mundo */}
      <aside className="flex w-64 shrink-0 flex-col gap-3 overflow-y-auto rounded-xl border border-line bg-panel p-4">
        <h2 className="font-serif text-2xl">Quadro</h2>
        <p className="text-xs text-muted">
          Arraste um card para o canvas ou clique nele para adicioná-lo no centro da vista. Duplo clique num nó abre o
          card.
        </p>
        {cards.length === 0 ? (
          <p className="text-sm text-muted">
            Nenhum card neste mundo ainda. Crie cards primeiro na seção Cards — depois volte aqui para organizá-los no
            quadro.
          </p>
        ) : (
          <ul className="flex flex-col gap-1">
            {cards.map((card) => {
              const inBoard = nodes.some((n) => n.cardId === card.id)
              return (
                <li key={card.id}>
                  <button
                    className={`w-full rounded px-3 py-2 text-left text-sm ${inBoard ? 'bg-raised text-muted' : 'hover:bg-raised'}`}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData('text/atlas-card-id', card.id)
                      e.dataTransfer.effectAllowed = 'copy'
                    }}
                    onClick={() => void addNode(card.id)}
                    title={inBoard ? 'Já está no quadro — clique para centralizar' : 'Clique para adicionar ao quadro'}
                  >
                    <span className="block truncate">{card.title}</span>
                    <span className="block text-xs text-muted">{typeOf(card)?.name ?? 'Sem tipo'}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </aside>

      {/* Canvas */}
      <section className="flex min-w-0 flex-1 flex-col gap-3" aria-label="Quadro">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-serif text-xl">{board?.name ?? 'Quadro'}</h3>
          <span className="text-xs text-muted">
            {nodes.length} {nodes.length === 1 ? 'nó' : 'nós'} · {edges.length} {edges.length === 1 ? 'ligação' : 'ligações'}
          </span>
          <span className="flex-1" />
          <input
            className="w-36 rounded bg-panel px-2 py-1.5 text-sm outline-none"
            value={linkLabel}
            onChange={(e) => setLinkLabel(e.target.value)}
            placeholder="Rótulo da ligação…"
            aria-label="Rótulo da ligação"
          />
          <button
            className={`rounded px-3 py-1.5 text-sm ${linkMode ? 'bg-accent text-accent-ink' : 'bg-raised'}`}
            onClick={() => {
              setLinkMode(!linkMode)
              setLinkFrom(null)
            }}
          >
            {linkMode ? (linkFrom ? 'Ligando… clique no segundo card (cancelar)' : 'Ligar: clique no primeiro card (cancelar)') : 'Ligar'}
          </button>
          <span className="flex items-center gap-1">
            <button className="rounded bg-raised px-2.5 py-1.5 text-sm" onClick={() => zoomAt(1 / 1.2)} aria-label="Diminuir zoom">
              −
            </button>
            <button
              className="rounded bg-raised px-2 py-1.5 text-xs"
              onClick={() => {
                setPan({ x: 0, y: 0 })
                setZoom(1)
              }}
              title="Centralizar e resetar o zoom"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button className="rounded bg-raised px-2.5 py-1.5 text-sm" onClick={() => zoomAt(1.2)} aria-label="Aumentar zoom">
              +
            </button>
          </span>
        </div>

        {selectedEdgeId && (
          <div className="flex items-center gap-3 rounded-lg border border-line bg-panel px-3 py-2 text-sm">
            <span>
              Ligação selecionada
              {(() => {
                const edge = edges.find((e) => e.id === selectedEdgeId)
                if (!edge) return null
                const a = cardById.get(edge.sourceCardId)?.title
                const b = cardById.get(edge.targetCardId)?.title
                return `: ${a ?? '?'} → ${b ?? '?'}${edge.label ? ` (${edge.label})` : ''}`
              })()}
            </span>
            <button
              className="rounded bg-raised px-3 py-1.5 text-sm text-danger"
              onClick={() => {
                const edge = edges.find((e) => e.id === selectedEdgeId)
                if (edge) void removeEdge(edge)
              }}
            >
              Remover ligação
            </button>
            <button className="text-sm text-muted hover:text-ink" onClick={() => setSelectedEdgeId(null)}>
              Fechar
            </button>
          </div>
        )}

        <div
          ref={containerRef}
          className="relative min-h-0 flex-1 overflow-hidden rounded-xl border border-line"
          style={{
            backgroundColor: '#e9dcbd',
            backgroundImage: 'radial-gradient(ellipse at 50% 40%, #f0e4c4 0%, #e9dcbd 55%, #dcc99a 100%)',
          }}
          onWheel={(e) => {
            setZoom((z) => Math.min(3, Math.max(0.2, z * (e.deltaY < 0 ? 1.1 : 1 / 1.1))))
          }}
          onDragOver={(e) => {
            e.preventDefault()
            e.dataTransfer.dropEffect = 'copy'
          }}
          onDrop={(e) => {
            e.preventDefault()
            const cardId = e.dataTransfer.getData('text/atlas-card-id')
            if (!cardId) return
            const pos = toCanvas(e.clientX, e.clientY)
            if (!pos) return
            void addNode(cardId, { x: pos.x - NODE_W / 2, y: pos.y - NODE_H / 2 })
          }}
        >
          <div
            className="absolute left-0 top-0 touch-none select-none"
            style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`, transformOrigin: '0 0', cursor: 'grab' }}
            onPointerDown={onCanvasPointerDown}
            onPointerMove={onCanvasPointerMove}
            onPointerUp={onCanvasPointerUp}
          >
            {/* Arestas (linhas SVG dentro do container transformado) */}
            <svg
              className="pointer-events-none absolute left-0 top-0 overflow-visible"
              width={1}
              height={1}
              aria-hidden
            >
              {edges.map((edge) => {
                const a = nodes.find((n) => n.cardId === edge.sourceCardId)
                const b = nodes.find((n) => n.cardId === edge.targetCardId)
                if (!a || !b) return null
                const pa = nodeCenter(a)
                const pb = nodeCenter(b)
                const midX = (pa.x + pb.x) / 2
                const midY = (pa.y + pb.y) / 2
                return (
                  <g key={edge.id}>
                    <line
                      x1={pa.x}
                      y1={pa.y}
                      x2={pb.x}
                      y2={pb.y}
                      stroke="transparent"
                      strokeWidth={14}
                      className="pointer-events-auto"
                      style={{ cursor: 'pointer' }}
                      onClick={(e) => {
                        e.stopPropagation()
                        setSelectedEdgeId(edge.id)
                      }}
                    >
                      <title>{edge.label ?? 'Ligação'}</title>
                    </line>
                    <line
                      x1={pa.x}
                      y1={pa.y}
                      x2={pb.x}
                      y2={pb.y}
                      stroke={selectedEdgeId === edge.id ? '#b3541e' : '#8a6d3b'}
                      strokeWidth={selectedEdgeId === edge.id ? 3 : 2}
                      className="pointer-events-none"
                    />
                    {edge.label && (
                      <text
                        x={midX}
                        y={midY - 6}
                        textAnchor="middle"
                        fontSize={13}
                        fill="#5b4630"
                        className="pointer-events-none"
                      >
                        {edge.label}
                      </text>
                    )}
                  </g>
                )
              })}
            </svg>

            {/* Nós */}
            {nodes.map((node) => {
              const card = cardById.get(node.cardId)
              if (!card) return null
              const pos = nodePos(node)
              const cover = card.coverMediaId ? mediaById.get(card.coverMediaId) : undefined
              const isLinkFrom = linkFrom === card.id
              return (
                <div
                  key={node.id}
                  className={`absolute z-10 touch-none ${isLinkFrom ? 'outline-2 outline-accent' : ''}`}
                  style={{ left: pos.x, top: pos.y, width: NODE_W, cursor: linkMode ? 'pointer' : 'grab' }}
                  onPointerDown={(e) => onNodePointerDown(e, node)}
                  onPointerMove={(e) => onNodePointerMove(e, node)}
                  onPointerUp={(e) => void onNodePointerUp(e, node)}
                  onDoubleClick={() => onOpenCard(card.id)}
                >
                  <div className="overflow-hidden rounded-xl border border-line bg-panel shadow">
                    <div className="relative h-14 w-full overflow-hidden bg-raised">
                      {cover ? (
                        <img src={mediaUrl(cover.filePath)} alt="" className="absolute inset-0 h-full w-full object-cover" draggable={false} loading="lazy" />
                      ) : (
                        <span className="flex h-full w-full items-center justify-center font-serif text-3xl text-muted" aria-hidden>
                          {card.title.trim().charAt(0).toUpperCase() || '?'}
                        </span>
                      )}
                    </div>
                    <div className="px-2.5 py-2">
                      <span className="block text-[10px] uppercase tracking-wide text-muted">{typeOf(card)?.name ?? 'Sem tipo'}</span>
                      <span className="block truncate font-serif text-base leading-tight">{card.title}</span>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>

          {/* Minimapa */}
          {minimap && (
            <div
              className="absolute bottom-3 right-3 z-20 h-[120px] w-[180px] cursor-pointer overflow-hidden rounded-lg border border-line bg-panel/90 shadow"
              title="Clique para centralizar a vista"
              onClick={onMinimapClick}
            >
              {nodes.map((node) => {
                const pos = nodePos(node)
                return (
                  <span
                    key={node.id}
                    className="absolute block h-2 w-2 rounded-full bg-accent"
                    style={{
                      left: (pos.x - minimap.minX) * minimap.scale,
                      top: (pos.y - minimap.minY) * minimap.scale,
                    }}
                  />
                )
              })}
            </div>
          )}

          <p className="pointer-events-none absolute bottom-2 left-3 z-10 text-xs text-muted">
            Arraste o fundo para mover · roda do mouse dá zoom · arraste os cards para mover · duplo clique abre o card
          </p>
        </div>
      </section>
    </div>
  )
}
