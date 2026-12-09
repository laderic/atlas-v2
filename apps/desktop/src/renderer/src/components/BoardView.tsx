import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Board, BoardEdge, BoardNode, Card, MediaItem } from '@atlas/core'
import { extractTags } from '@atlas/core/browser'
import { mediaUrl } from '../lib/media'
import { safeCall } from '../lib/safeApi'
import { useWorkspace } from '../store/workspace'
import { LoadingState } from './LoadingState'

/**
 * Quadro (canvas livre, Fase 2, 0.3.0): mini-cards soltos num canvas
 * infinito em pergaminho, ligados por arestas que são relações de verdade
 * no banco (card_links, relation 'board'). Com minimapa.
 *
 * 0.3.1: vários quadros por mundo, Ctrl+Z para desfazer e menu ao clicar
 * num nó (abrir / ligar / apagar).
 */
const NODE_W = 160
const NODE_H = 116
const MAX_UNDO = 50

/** Uma ação desfeita pelo Ctrl+Z — guarda o inverso, não o estado. */
type UndoAction =
  | { kind: 'addNode'; nodeId: string; cardId: string }
  | { kind: 'removeNode'; node: BoardNode; edges: BoardEdge[] }
  | { kind: 'moveNode'; nodeId: string; from: { x: number; y: number } }
  | { kind: 'addEdge'; edgeId: string }
  | { kind: 'removeEdge'; edge: BoardEdge }

export function BoardView({ worldId, onOpenCard }: { worldId: string; onOpenCard: (id: string) => void }) {
  const { cards, cardTypes, tags } = useWorkspace()
  const [boards, setBoards] = useState<Board[]>([])
  const [activeBoardId, setActiveBoardId] = useState<string | null>(null)
  const [nodes, setNodes] = useState<BoardNode[]>([])
  const [edges, setEdges] = useState<BoardEdge[]>([])
  const [media, setMedia] = useState<MediaItem[]>([])
  const [loading, setLoading] = useState(true)
  const [newBoardName, setNewBoardName] = useState('')

  const board = boards.find((b) => b.id === activeBoardId) ?? null

  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [zoom, setZoom] = useState(1)
  const containerRef = useRef<HTMLDivElement>(null)

  const [linkMode, setLinkMode] = useState(false)
  const [linkFrom, setLinkFrom] = useState<string | null>(null)
  const [linkLabel, setLinkLabel] = useState('')
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null)
  // Posição otimista enquanto um nó é arrastado.
  const [dragPos, setDragPos] = useState<{ id: string; x: number; y: number } | null>(null)
  // Menu do nó (abrir / ligar / apagar), na posição do clique na tela.
  const [nodeMenu, setNodeMenu] = useState<{ nodeId: string; x: number; y: number } | null>(null)
  const [undoStack, setUndoStack] = useState<UndoAction[]>([])

  const cardById = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards])
  const mediaById = useMemo(() => new Map(media.map((m) => [m.id, m])), [media])
  const typeOf = (card: Card) => cardTypes.find((t) => t.id === card.typeId)

  // Busca no quadro (0.3.2): texto + tipo + tag, combinados.
  const [boardSearch, setBoardSearch] = useState('')
  const [boardTypeFilter, setBoardTypeFilter] = useState('')
  const [boardTagFilter, setBoardTagFilter] = useState('')
  const filteredCards = useMemo(() => {
    const query = boardSearch.trim().toLowerCase()
    return cards.filter((card) => {
      if (query && !card.title.toLowerCase().includes(query)) return false
      if (boardTypeFilter && card.typeId !== boardTypeFilter) return false
      if (boardTagFilter && !extractTags(card.content).includes(boardTagFilter)) return false
      return true
    })
  }, [cards, boardSearch, boardTypeFilter, boardTagFilter])

  const pushUndo = useCallback((action: UndoAction) => {
    setUndoStack((prev) => [...prev.slice(-(MAX_UNDO - 1)), action])
  }, [])

  const loadBoards = useCallback(async () => {
    setLoading(true)
    try {
      let list = await safeCall('Não foi possível carregar os quadros', () => window.atlas.boards.list(worldId))
      if (list.length === 0) {
        // Mundos antigos sem quadro ganham o "Quadro" padrão (0.3.0).
        await safeCall('Não foi possível abrir o quadro', () => window.atlas.boards.ensure(worldId))
        list = await safeCall('Não foi possível carregar os quadros', () => window.atlas.boards.list(worldId))
      }
      setBoards(list)
      setActiveBoardId(list[0]?.id ?? null)
    } catch {
      setBoards([])
      setActiveBoardId(null)
    } finally {
      setLoading(false)
    }
  }, [worldId])

  useEffect(() => {
    void loadBoards()
  }, [loadBoards])

  // Nós, arestas e mídia do quadro ativo. Trocar de quadro limpa o
  // desfazer (as ações guardadas são do quadro anterior).
  useEffect(() => {
    setUndoStack([])
    setNodeMenu(null)
    setLinkMode(false)
    setLinkFrom(null)
    setSelectedEdgeId(null)
    if (!activeBoardId) {
      setNodes([])
      setEdges([])
      setMedia([])
      return
    }
    let cancelled = false
    void (async () => {
      try {
        const [n, e, m] = await Promise.all([
          safeCall('Não foi possível carregar os nós', () => window.atlas.boards.nodes(activeBoardId)),
          safeCall('Não foi possível carregar as ligações', () => window.atlas.boards.edges(activeBoardId)),
          safeCall('Não foi possível carregar a mídia', () => window.atlas.media.list(worldId)),
        ])
        if (!cancelled) {
          setNodes(n)
          setEdges(e)
          setMedia(m)
        }
      } catch {
        if (!cancelled) {
          setNodes([])
          setEdges([])
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [activeBoardId, worldId])

  /** Desfaz a última ação do quadro (Ctrl+Z ou botão Desfazer). */
  const undo = useCallback(async () => {
    const action = undoStack[undoStack.length - 1]
    if (!action || !board) return
    setUndoStack((prev) => prev.slice(0, -1))
    try {
      switch (action.kind) {
        case 'addNode': {
          await safeCall('Não foi possível desfazer', () => window.atlas.boards.removeNode(action.nodeId))
          setNodes((prev) => prev.filter((n) => n.id !== action.nodeId))
          setEdges((prev) => prev.filter((e) => e.sourceCardId !== action.cardId && e.targetCardId !== action.cardId))
          break
        }
        case 'removeNode': {
          const node = await safeCall('Não foi possível desfazer', () =>
            window.atlas.boards.addNode({ boardId: board.id, cardId: action.node.cardId, x: action.node.x, y: action.node.y }),
          )
          setNodes((prev) => [...prev.filter((n) => n.cardId !== action.node.cardId), node])
          // Recria as arestas que o nó tinha, com os rótulos.
          const restored: BoardEdge[] = []
          for (const edge of action.edges) {
            const again = await safeCall('Não foi possível desfazer', () =>
              window.atlas.boards.addEdge({
                boardId: board.id,
                sourceCardId: edge.sourceCardId,
                targetCardId: edge.targetCardId,
                label: edge.label,
              }),
            )
            restored.push(again)
          }
          if (restored.length > 0) setEdges((prev) => [...prev, ...restored])
          break
        }
        case 'moveNode': {
          const updated = await safeCall('Não foi possível desfazer', () =>
            window.atlas.boards.moveNode(action.nodeId, action.from.x, action.from.y),
          )
          setNodes((prev) => prev.map((n) => (n.id === updated.id ? updated : n)))
          break
        }
        case 'addEdge': {
          await safeCall('Não foi possível desfazer', () => window.atlas.boards.removeEdge(action.edgeId))
          setEdges((prev) => prev.filter((e) => e.id !== action.edgeId))
          break
        }
        case 'removeEdge': {
          const edge = await safeCall('Não foi possível desfazer', () =>
            window.atlas.boards.addEdge({
              boardId: board.id,
              sourceCardId: action.edge.sourceCardId,
              targetCardId: action.edge.targetCardId,
              label: action.edge.label,
            }),
          )
          setEdges((prev) => [...prev, edge])
          break
        }
      }
    } catch {
      // O safeCall já mostrou o toast de erro.
    }
  }, [undoStack, board])

  // Ctrl+Z (ou Cmd+Z) desfaz no quadro — menos quando o foco está num
  // campo de texto, onde o Ctrl+Z é do próprio campo.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z') return
      const target = e.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)
      ) {
        return
      }
      e.preventDefault()
      void undo()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [undo])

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

  const createBoard = async () => {
    const name = newBoardName.trim()
    if (!name) return
    try {
      const created = await safeCall('Não foi possível criar o quadro', () =>
        window.atlas.boards.create({ worldId, name }),
      )
      setBoards((prev) => [...prev, created])
      setActiveBoardId(created.id)
      setNewBoardName('')
    } catch {
      // O safeCall já mostrou o toast de erro.
    }
  }

  const removeBoard = async (b: Board) => {
    if (!window.confirm(`Excluir o quadro "${b.name}"? Os cards e as ligações dele serão removidos do quadro (os cards continuam existindo).`)) return
    try {
      await safeCall('Não foi possível excluir o quadro', () => window.atlas.boards.remove(b.id))
      setBoards((prev) => {
        const rest = prev.filter((x) => x.id !== b.id)
        if (b.id === activeBoardId) setActiveBoardId(rest[0]?.id ?? null)
        return rest
      })
    } catch {
      // O safeCall já mostrou o toast de erro.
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
      pushUndo({ kind: 'addNode', nodeId: node.id, cardId })
    } catch {
      // O safeCall já mostrou o toast de erro.
    }
  }

  const removeNode = async (node: BoardNode) => {
    if (!board) return
    // Guarda as arestas do nó para o Ctrl+Z recriá-las com os rótulos.
    const nodeEdges = edges.filter((e) => e.sourceCardId === node.cardId || e.targetCardId === node.cardId)
    try {
      await safeCall('Não foi possível remover o card do quadro', () => window.atlas.boards.removeNode(node.id))
      setNodes((prev) => prev.filter((n) => n.id !== node.id))
      setEdges((prev) => prev.filter((e) => e.sourceCardId !== node.cardId && e.targetCardId !== node.cardId))
      if (linkFrom === node.cardId) setLinkFrom(null)
      pushUndo({ kind: 'removeNode', node, edges: nodeEdges })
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
      pushUndo({ kind: 'removeEdge', edge })
    } catch {
      // O safeCall já mostrou o toast de erro.
    }
  }

  // --- Pan do fundo ---
  // O botão do meio sempre move o quadro, como se não houvesse
  // ferramenta/modo na mão (0.4.0, igual aos mapas na 0.3.5): vale com o
  // modo Ligar ativo e sobre um card. Só o botão esquerdo arrasta o card
  // ou liga. O preventDefault impede o autoscroll do navegador.
  //
  // Os handlers ficam no container externo (o que recebe o clique): a
  // div interna transformada tem tamanho 0×0 (só filhos absolutos) e o
  // clique no fundo caía no container sem handler nenhum — o pan do fundo
  // (esquerdo e meio) não funcionava na área vazia do quadro.
  const panDrag = useRef<{ startX: number; startY: number; panX: number; panY: number; moved: boolean; button: number } | null>(null)

  const onCanvasPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0 && e.button !== 1) return
    // O minimapa tem clique próprio (centralizar a vista) — não é pan.
    if ((e.target as HTMLElement).closest('[data-minimap]')) return
    if (e.button === 1) e.preventDefault()
    setNodeMenu(null)
    panDrag.current = { startX: e.clientX, startY: e.clientY, panX: pan.x, panY: pan.y, moved: false, button: e.button }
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
    const drag = panDrag.current
    panDrag.current = null
    // Pan do botão do meio: soltar não faz nada — nem liga cards, nem
    // abre o menu do nó, nem troca o modo.
    if (drag?.button === 1) return
  }

  // --- Arrastar nós ---
  const nodeDrag = useRef<{ id: string; offsetX: number; offsetY: number; origX: number; origY: number; moved: boolean } | null>(null)

  const onNodePointerDown = (e: React.PointerEvent, node: BoardNode) => {
    if (e.button !== 0) return
    e.stopPropagation()
    setNodeMenu(null)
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
            pushUndo({ kind: 'addEdge', edgeId: edge.id })
          } catch {
            // O safeCall já mostrou o toast de erro.
          }
        }
      } else {
        // Fora do modo Ligar, o clique abre o menu do nó.
        setNodeMenu({ nodeId: node.id, x: e.clientX, y: e.clientY })
      }
      return
    }
    const pos = dragPos
    setDragPos(null)
    if (!pos) return
    if (pos.x === drag.origX && pos.y === drag.origY) return
    try {
      const updated = await safeCall('Não foi possível mover o nó', () => window.atlas.boards.moveNode(node.id, pos.x, pos.y))
      setNodes((prev) => prev.map((n) => (n.id === updated.id ? updated : n)))
      pushUndo({ kind: 'moveNode', nodeId: node.id, from: { x: drag.origX, y: drag.origY } })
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

  const menuNode = nodeMenu ? nodes.find((n) => n.id === nodeMenu.nodeId) ?? null : null
  const menuCard = menuNode ? cardById.get(menuNode.cardId) : undefined

  if (loading) {
    return (
      <div className="py-8">
        <LoadingState label="Carregando quadro…" lines={3} />
      </div>
    )
  }

  return (
    <div className="flex min-h-0 flex-1 gap-4">
      {/* Barra lateral: quadros + cards do mundo */}
      <aside className="flex w-64 shrink-0 flex-col gap-3 overflow-y-auto rounded-xl border border-line bg-panel p-4">
        <h2 className="font-serif text-2xl">Quadro</h2>

        <div className="flex flex-col gap-2 border-b border-line pb-3">
          <h3 className="text-sm font-medium">Quadros</h3>
          {boards.length === 0 ? (
            <p className="text-sm text-muted">Nenhum quadro ainda — crie um abaixo.</p>
          ) : (
            <ul className="flex flex-col gap-1">
              {boards.map((b) => (
                <li key={b.id} className="group flex items-center gap-1">
                  <button
                    className={`min-w-0 flex-1 rounded px-3 py-2 text-left text-sm ${
                      b.id === activeBoardId ? 'bg-raised font-medium' : 'hover:bg-raised'
                    }`}
                    onClick={() => setActiveBoardId(b.id)}
                  >
                    <span className="block truncate">{b.name}</span>
                  </button>
                  <button
                    className="rounded px-2 py-1 text-muted opacity-0 hover:bg-raised hover:text-danger group-hover:opacity-100"
                    title={`Excluir ${b.name}`}
                    aria-label={`Excluir o quadro ${b.name}`}
                    onClick={() => void removeBoard(b)}
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex gap-1">
            <input
              className="min-w-0 flex-1 rounded bg-raised px-3 py-2 text-sm outline-none"
              value={newBoardName}
              onChange={(e) => setNewBoardName(e.target.value)}
              placeholder="Nome do novo quadro…"
              aria-label="Nome do novo quadro"
              onKeyDown={(e) => {
                if (e.key === 'Enter') void createBoard()
              }}
            />
            <button
              className="shrink-0 rounded bg-accent px-3 py-2 text-sm font-medium text-accent-ink disabled:opacity-50"
              disabled={!newBoardName.trim()}
              onClick={() => void createBoard()}
            >
              Novo quadro
            </button>
          </div>
        </div>

        <p className="text-xs text-muted">
          Arraste um card para o canvas ou clique nele para adicioná-lo no centro da vista. Clique num nó para abrir o
          menu dele; duplo clique abre o card.
        </p>
        {cards.length === 0 ? (
          <p className="text-sm text-muted">
            Nenhum card neste mundo ainda. Crie cards primeiro na seção Cards — depois volte aqui para organizá-los no
            quadro.
          </p>
        ) : (
          <>
            <div className="flex flex-col gap-2">
              <input
                className="rounded bg-raised px-3 py-2 text-sm outline-none"
                value={boardSearch}
                onChange={(e) => setBoardSearch(e.target.value)}
                placeholder="Buscar card pelo nome…"
                aria-label="Buscar card pelo nome"
              />
              <div className="flex gap-1">
                <select
                  className="min-w-0 flex-1 rounded bg-raised px-2 py-1.5 text-sm outline-none"
                  value={boardTypeFilter}
                  onChange={(e) => setBoardTypeFilter(e.target.value)}
                  aria-label="Filtrar cards por tipo"
                >
                  <option value="">Todos os tipos</option>
                  {cardTypes.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
                <select
                  className="min-w-0 flex-1 rounded bg-raised px-2 py-1.5 text-sm outline-none"
                  value={boardTagFilter}
                  onChange={(e) => setBoardTagFilter(e.target.value)}
                  aria-label="Filtrar cards por tag"
                >
                  <option value="">Todas as tags</option>
                  {tags.map((t) => (
                    <option key={t.tag} value={t.tag}>
                      #{t.tag} ({t.count})
                    </option>
                  ))}
                </select>
              </div>
              <p className="text-xs text-muted" aria-live="polite">
                {filteredCards.length} de {cards.length} {cards.length === 1 ? 'card' : 'cards'}
              </p>
            </div>
            {filteredCards.length === 0 ? (
              <p className="text-sm text-muted">Nenhum card com esses filtros — limpe a busca ou os filtros.</p>
            ) : (
              <ul className="flex flex-col gap-1">
                {filteredCards.map((card) => {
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
          </>
        )}
      </aside>

      {/* Canvas */}
      <section className="flex min-w-0 flex-1 flex-col gap-3" aria-label="Quadro">
        {!board ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 rounded-xl border border-line bg-panel p-6 text-center">
            <h3 className="font-serif text-2xl">Nenhum quadro ainda</h3>
            <p className="max-w-md text-sm text-muted">
              Crie um quadro na barra ao lado — um para as relações, outro para um plano, outro para o que você quiser.
            </p>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-serif text-xl">{board.name}</h3>
              <span className="text-xs text-muted">
                {nodes.length} {nodes.length === 1 ? 'nó' : 'nós'} · {edges.length} {edges.length === 1 ? 'ligação' : 'ligações'}
              </span>
              <span className="flex-1" />
              <button
                className="rounded bg-raised px-3 py-1.5 text-sm disabled:opacity-50"
                disabled={undoStack.length === 0}
                onClick={() => void undo()}
                title="Desfazer a última ação (Ctrl+Z)"
              >
                Desfazer
              </button>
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
              onPointerDown={onCanvasPointerDown}
              onPointerMove={onCanvasPointerMove}
              onPointerUp={onCanvasPointerUp}
              onMouseDown={(e) => {
                // Cinto e suspensórios contra o autoscroll do clique do
                // meio (0.4.0, igual aos mapas): se o preventDefault do
                // pointerdown não segurar o evento de mouse de
                // compatibilidade, este aqui segura.
                if (e.button === 1) e.preventDefault()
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
                  data-minimap="true"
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
                Arraste o fundo para mover · roda do mouse dá zoom · arraste os cards para mover · clique num card para o menu · duplo clique abre o card
              </p>
            </div>
          </>
        )}
      </section>

      {/* Menu do nó (abre ao clicar num card do quadro) */}
      {nodeMenu && menuNode && menuCard && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setNodeMenu(null)} onContextMenu={(e) => e.preventDefault()} />
          <div
            className="fixed z-50 w-56 overflow-hidden rounded-xl border border-line bg-panel shadow-lg"
            style={{
              left: Math.min(nodeMenu.x, window.innerWidth - 232),
              top: Math.min(nodeMenu.y, window.innerHeight - 170),
            }}
            role="menu"
            aria-label={`Ações de ${menuCard.title}`}
          >
            <p className="truncate border-b border-line px-3 py-2 font-serif text-base">{menuCard.title}</p>
            <button
              className="block w-full px-3 py-2 text-left text-sm hover:bg-raised"
              onClick={() => {
                setNodeMenu(null)
                onOpenCard(menuCard.id)
              }}
            >
              Abrir card
            </button>
            <button
              className="block w-full px-3 py-2 text-left text-sm hover:bg-raised"
              onClick={() => {
                setNodeMenu(null)
                setLinkMode(true)
                setLinkFrom(menuCard.id)
              }}
            >
              Ligar a outro card
            </button>
            <button
              className="block w-full px-3 py-2 text-left text-sm text-danger hover:bg-raised"
              onClick={() => {
                setNodeMenu(null)
                void removeNode(menuNode)
              }}
            >
              Apagar do quadro
            </button>
          </div>
        </>
      )}
    </div>
  )
}
