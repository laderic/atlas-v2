import { useEffect, useMemo, useRef, useState } from 'react'
import {
  GraphLayout,
  cardBaseImagePath,
  filterGraphByTypes,
  graphNeighbors,
  graphNodeRadius,
  limitGraph,
  normalizeGraphSearch,
} from '@atlas/core/browser'
import type { GraphEdgeKind, WorldGraph } from '@atlas/core'
import { isVideoMedia, mediaUrl } from '../lib/media'
import { safeCall } from '../lib/safeApi'
import { useT } from '../store/locale'
import { useWorkspace } from '../store/workspace'

/**
 * Grafo de relações (0.6.30): a rede de ligações reais entre os cards
 * do mundo — menção no texto, ligação do quadro, propriedade que
 * aponta para card e bloco de link da Wiki (montagem no núcleo,
 * `services/graph.ts`; aqui só desenho e interação).
 *
 * Sem biblioteca: SVG próprio com layout por forças do núcleo
 * (`GraphLayout`) — nós se repelem, ligações puxam como elástico e a
 * rede assenta sozinha. Arrastar move a vista, roda do mouse dá
 * zoom, arrastar um nó afasta ele (a rede se ajeita em volta),
 * passar o mouse destaca o nó e os vizinhos, clicar seleciona e
 * mostra o botão de abrir o card (duplo clique abre direto).
 * Mundo grande: corte honesto nos mais ligados, com aviso e filtro
 * por tipo para reduzir. Modo jogador: o grafo já vem filtrado do
 * processo principal — card secreto não é nó nem linha.
 *
 * Desde a 0.6.41 ele não tem aba própria (pedido do laderic): vive
 * embutido num bloco da home do mundo (`embedded`, altura própria,
 * zoom na roda só com Ctrl para não prender a rolagem da home) e a
 * home pode expandi-lo em tela cheia sem remontar — o estado e a
 * rede assentada continuam.
 */

const KIND_DASH: Record<GraphEdgeKind, string | undefined> = {
  mention: undefined,
  board: '7 5',
  property: '2 4',
  wiki: '12 4 2 4',
}
const KIND_ORDER: GraphEdgeKind[] = ['mention', 'board', 'property', 'wiki']

interface ViewTransform {
  x: number
  y: number
  k: number
}

export function GraphView({ worldId, onOpenCard, embedded = false }: { worldId: string; onOpenCard: (id: string) => void; embedded?: boolean }) {
  const t = useT()
  const cardTypes = useWorkspace((s) => s.cardTypes)
  const media = useWorkspace((s) => s.media)
  const ensureMediaItems = useWorkspace((s) => s.ensureMediaItems)

  const [graph, setGraph] = useState<WorldGraph | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [hiddenTypes, setHiddenTypes] = useState<Set<string | null>>(new Set())
  const [query, setQuery] = useState('')
  const [hoverId, setHoverId] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [view, setView] = useState<ViewTransform>({ x: 0, y: 0, k: 1 })
  const [, setFrame] = useState(0)

  const containerRef = useRef<HTMLDivElement | null>(null)
  const svgRef = useRef<SVGSVGElement | null>(null)
  const layoutRef = useRef<GraphLayout | null>(null)
  const layoutKeyRef = useRef('')
  const fittedRef = useRef(false)
  const dragRef = useRef<{
    kind: 'pan' | 'node'
    nodeId?: string
    startX: number
    startY: number
    viewX: number
    viewY: number
    moved: boolean
  } | null>(null)

  // Carrega o grafo do mundo (já filtrado no modo jogador).
  useEffect(() => {
    let cancelled = false
    setGraph(null)
    setLoadFailed(false)
    setSelectedId(null)
    setHoverId(null)
    fittedRef.current = false
    safeCall(t('graph.loadError'), () => window.atlas.graph.world(worldId))
      .then((data) => {
        if (cancelled) return
        setGraph(data)
        void ensureMediaItems(data.nodes.map((n) => n.coverMediaId))
      })
      .catch(() => {
        if (!cancelled) setLoadFailed(true)
      })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [worldId])

  const typeById = useMemo(() => new Map(cardTypes.map((type) => [type.id, type])), [cardTypes])
  const mediaById = useMemo(() => new Map(media.map((m) => [m.id, m])), [media])

  /** Tipos presentes no grafo, com contagem, para a legenda/filtro. */
  const legendTypes = useMemo(() => {
    if (!graph) return []
    const counts = new Map<string | null, number>()
    for (const node of graph.nodes) counts.set(node.typeId, (counts.get(node.typeId) ?? 0) + 1)
    const rows = cardTypes
      .filter((type) => counts.has(type.id))
      .map((type) => ({ id: type.id as string | null, name: type.name, color: type.color ?? '#9a9cab', count: counts.get(type.id) ?? 0 }))
    if (counts.has(null)) {
      rows.push({ id: null, name: t('graph.noType'), color: '#9a9cab', count: counts.get(null) ?? 0 })
    }
    return rows
  }, [graph, cardTypes, t])

  const visible = useMemo(() => {
    if (!graph) return null
    const shownTypes = new Set<string | null>(
      legendTypes.map((row) => row.id).filter((id) => !hiddenTypes.has(id)),
    )
    const filtered = hiddenTypes.size === 0 ? graph : filterGraphByTypes(graph, shownTypes)
    return limitGraph(filtered)
  }, [graph, legendTypes, hiddenTypes])

  // Layout por forças: recria quando o conjunto de nós muda,
  // aproveitando a posição de quem já estava na tela.
  const visibleKey = visible ? visible.graph.nodes.map((n) => n.id).join('|') : ''
  if (visible && layoutKeyRef.current !== visibleKey) {
    const previous = new Map((layoutRef.current?.nodes ?? []).map((n) => [n.id, n]))
    const layout = new GraphLayout(visible.graph.nodes, visible.graph.edges)
    for (const node of layout.nodes) {
      const old = previous.get(node.id)
      if (old) {
        node.x = old.x
        node.y = old.y
      }
    }
    if (previous.size > 0) layout.reheat(0.35)
    else {
      // Primeira abertura: assenta a rede antes do primeiro desenho,
      // para o enquadramento já nascer certo e nenhum nó ficar fora
      // da tela enquanto a animação termina.
      for (let i = 0; i < (embedded ? 90 : 160) && layout.step(); i++) {
        // só avança a simulação
      }
      layout.reheat(0.12)
    }
    layoutRef.current = layout
    layoutKeyRef.current = visibleKey
  }

  // Animação: roda enquanto a rede não assentou (ou arrastando nó).
  useEffect(() => {
    let raf = 0
    const tick = () => {
      const layout = layoutRef.current
      if (layout && layout.step()) {
        setFrame((f) => f + 1)
        raf = requestAnimationFrame(tick)
      }
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [visibleKey])

  const wake = () => {
    layoutRef.current?.reheat()
    setFrame((f) => f + 1)
    // Reinicia o laço de animação se ele já tinha parado.
    requestAnimationFrame(() => {
      const layout = layoutRef.current
      if (!layout) return
      const tick = () => {
        if (layout.step()) {
          setFrame((f) => f + 1)
          requestAnimationFrame(tick)
        }
      }
      tick()
    })
  }

  const fitView = () => {
    const container = containerRef.current
    const layout = layoutRef.current
    if (!container || !layout || layout.nodes.length === 0) return
    const { width, height } = container.getBoundingClientRect()
    let minX = Infinity
    let maxX = -Infinity
    let minY = Infinity
    let maxY = -Infinity
    for (const node of layout.nodes) {
      minX = Math.min(minX, node.x)
      maxX = Math.max(maxX, node.x)
      minY = Math.min(minY, node.y)
      maxY = Math.max(maxY, node.y)
    }
    const pad = 70
    const k = Math.min(
      1.6,
      Math.max(0.12, Math.min(width / Math.max(1, maxX - minX + pad * 2), height / Math.max(1, maxY - minY + pad * 2))),
    )
    setView({
      k,
      x: width / 2 - ((minX + maxX) / 2) * k,
      y: height / 2 - ((minY + maxY) / 2) * k,
    })
  }

  // Enquadra na primeira abertura, depois que a rede assentou um pouco.
  useEffect(() => {
    if (!visible || visible.graph.nodes.length === 0 || fittedRef.current) return
    const timer = window.setTimeout(() => {
      fitView()
      fittedRef.current = true
    }, 450)
    return () => window.clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleKey])

  // Expandir/recolher na home muda o tamanho do bloco: reenquadra a
  // rede no novo espaço, sem recarregar nem remontar.
  const embeddedRef = useRef(embedded)
  useEffect(() => {
    if (embeddedRef.current === embedded) return
    embeddedRef.current = embedded
    const timer = window.setTimeout(() => fitView(), 80)
    return () => window.clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [embedded])

  // Zoom na roda do mouse, centrado no cursor (listener não-passivo
  // para a página não rolar junto).
  useEffect(() => {
    const svg = svgRef.current
    if (!svg) return
    const onWheel = (event: WheelEvent) => {
      // Embutido na home, a roda rola a página; zoom só com Ctrl,
      // para o bloco não prender a rolagem de quem passa por ele.
      if (embedded && !event.ctrlKey && !event.metaKey) return
      event.preventDefault()
      const rect = svg.getBoundingClientRect()
      const cx = event.clientX - rect.left
      const cy = event.clientY - rect.top
      setView((v) => {
        const k = Math.min(3.5, Math.max(0.1, v.k * Math.exp(-event.deltaY * 0.0014)))
        const scale = k / v.k
        return { k, x: cx - (cx - v.x) * scale, y: cy - (cy - v.y) * scale }
      })
    }
    svg.addEventListener('wheel', onWheel, { passive: false })
    return () => svg.removeEventListener('wheel', onWheel)
  }, [visibleKey, embedded])

  const toWorld = (clientX: number, clientY: number) => {
    const rect = svgRef.current?.getBoundingClientRect()
    if (!rect) return { x: 0, y: 0 }
    return {
      x: (clientX - rect.left - view.x) / view.k,
      y: (clientY - rect.top - view.y) / view.k,
    }
  }

  const onPointerDown = (event: React.PointerEvent, nodeId?: string) => {
    if (event.button !== 0) return
    ;(event.currentTarget as Element).setPointerCapture?.(event.pointerId)
    dragRef.current = {
      kind: nodeId ? 'node' : 'pan',
      nodeId,
      startX: event.clientX,
      startY: event.clientY,
      viewX: view.x,
      viewY: view.y,
      moved: false,
    }
    if (nodeId) {
      const pos = toWorld(event.clientX, event.clientY)
      layoutRef.current?.setFixed(nodeId, pos)
    }
  }

  const onPointerMove = (event: React.PointerEvent) => {
    const drag = dragRef.current
    if (!drag) return
    const dx = event.clientX - drag.startX
    const dy = event.clientY - drag.startY
    if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true
    if (!drag.moved) return
    if (drag.kind === 'pan') {
      setView((v) => ({ ...v, x: drag.viewX + dx, y: drag.viewY + dy }))
    } else if (drag.nodeId) {
      layoutRef.current?.setFixed(drag.nodeId, toWorld(event.clientX, event.clientY))
      wake()
    }
  }

  const onPointerUp = (event: React.PointerEvent) => {
    const drag = dragRef.current
    dragRef.current = null
    if (!drag) return
    if (drag.kind === 'node' && drag.nodeId) {
      layoutRef.current?.setFixed(drag.nodeId, null)
      wake()
      if (!drag.moved) setSelectedId(drag.nodeId)
    } else if (!drag.moved && event.target === svgRef.current) {
      setSelectedId(null)
    }
  }

  const zoomBy = (factor: number) => {
    const container = containerRef.current
    if (!container) return
    const { width, height } = container.getBoundingClientRect()
    setView((v) => {
      const k = Math.min(3.5, Math.max(0.1, v.k * factor))
      const scale = k / v.k
      return { k, x: width / 2 - (width / 2 - v.x) * scale, y: height / 2 - (height / 2 - v.y) * scale }
    })
  }

  const toggleType = (id: string | null) => {
    setHiddenTypes((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
    fittedRef.current = true
  }

  const focusId = hoverId ?? selectedId
  const focusNeighbors = useMemo(
    () => (visible && focusId ? graphNeighbors(visible.graph.edges, focusId) : null),
    [visible, focusId],
  )
  const search = normalizeGraphSearch(query)
  const searchMatches = useMemo(() => {
    if (!visible || !search) return null
    return new Set(
      visible.graph.nodes.filter((n) => normalizeGraphSearch(n.title).includes(search)).map((n) => n.id),
    )
  }, [visible, search])

  const selectedNode = visible?.graph.nodes.find((n) => n.id === selectedId) ?? null
  const layout = layoutRef.current
  const kindsPresent = useMemo(() => {
    const present = new Set<GraphEdgeKind>()
    for (const edge of visible?.graph.edges ?? []) for (const kind of edge.kinds) present.add(kind)
    return KIND_ORDER.filter((kind) => present.has(kind))
  }, [visible])

  return (
    <div className={embedded ? 'flex flex-col gap-3' : 'flex min-h-0 flex-1 flex-col gap-3'}>
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0">
          <h2 className={embedded ? 'font-serif text-xl' : 'font-serif text-2xl'}>{t('graph.title')}</h2>
          {!embedded && <p className="mt-0.5 max-w-2xl text-sm text-muted">{t('graph.subtitle')}</p>}
        </div>
        <span className="flex-1" />
        <input
          className="w-64 rounded bg-panel px-3 py-2 text-sm outline-none"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('graph.searchPlaceholder')}
          aria-label={t('graph.searchAria')}
        />
      </div>

      {graph && graph.nodes.length > 0 && (
        <div className="flex flex-wrap items-center gap-2" aria-label={t('graph.legend')}>
          <button
            className={`rounded-full px-3 py-1.5 text-sm ${hiddenTypes.size === 0 ? 'bg-accent text-accent-ink' : 'bg-raised'}`}
            onClick={() => setHiddenTypes(new Set())}
          >
            {t('graph.allTypes')}
          </button>
          {legendTypes.map((row) => {
            const hidden = hiddenTypes.has(row.id)
            return (
              <button
                key={row.id ?? 'sem-tipo'}
                className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm ${hidden ? 'bg-panel text-muted opacity-55' : 'bg-raised'}`}
                aria-pressed={!hidden}
                onClick={() => toggleType(row.id)}
              >
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: row.color }} aria-hidden />
                {row.name} · {row.count}
              </button>
            )
          })}
          <span className="flex-1" />
          <span className="text-sm text-muted">
            {visible
              ? t('graph.count', { nodes: visible.graph.nodes.length, edges: visible.graph.edges.length })
              : ''}
          </span>
        </div>
      )}

      {visible?.truncated && (
        <p className="rounded-lg bg-raised px-3 py-2 text-sm" role="status">
          {t('graph.truncated', { shown: visible.shownNodes, total: visible.totalNodes })}
        </p>
      )}
      {search && searchMatches && searchMatches.size === 0 && (
        <p className="text-sm text-muted" role="status">{t('graph.searchNone')}</p>
      )}

      <div
        ref={containerRef}
        className={
          embedded
            ? `relative overflow-hidden rounded-xl border border-line bg-panel ${graph && graph.nodes.length === 0 ? 'h-40' : 'h-[420px]'}`
            : 'relative min-h-0 flex-1 overflow-hidden rounded-xl border border-line bg-panel'
        }
      >
        {!graph && !loadFailed && (
          <p className="flex h-full items-center justify-center text-sm text-muted">{t('home.loading')}</p>
        )}
        {loadFailed && (
          <p className="flex h-full items-center justify-center px-6 text-center text-sm text-danger">
            {t('graph.loadError')}
          </p>
        )}
        {graph && graph.nodes.length === 0 && (
          <p className="flex h-full items-center justify-center px-6 text-center text-sm text-muted">
            {t('graph.empty')}
          </p>
        )}
        {graph && graph.nodes.length > 0 && visible && visible.graph.nodes.length === 0 && (
          <p className="flex h-full items-center justify-center px-6 text-center text-sm text-muted">
            {t('graph.emptyFiltered')}
          </p>
        )}

        {visible && visible.graph.nodes.length > 0 && layout && (
          <svg
            ref={svgRef}
            data-graph
            className="h-full w-full touch-none select-none"
            role="img"
            aria-label={t('graph.title')}
            onPointerDown={(e) => onPointerDown(e)}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            style={{ cursor: dragRef.current?.kind === 'pan' ? 'grabbing' : 'grab' }}
          >
            <defs>
              {visible.graph.nodes.map((node) => (
                <clipPath key={node.id} id={`graph-clip-${node.id}`}>
                  <circle r={graphNodeRadius(node.degree)} />
                </clipPath>
              ))}
            </defs>
            <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
              {visible.graph.edges.map((edge) => {
                const a = layout.get(edge.sourceId)
                const b = layout.get(edge.targetId)
                if (!a || !b) return null
                const highlighted = focusId !== null && (edge.sourceId === focusId || edge.targetId === focusId)
                const dimmed = focusId !== null && !highlighted
                return (
                  <line
                    key={`${edge.sourceId}-${edge.targetId}`}
                    data-graph-edge={`${edge.sourceId}-${edge.targetId}`}
                    x1={a.x}
                    y1={a.y}
                    x2={b.x}
                    y2={b.y}
                    stroke="currentColor"
                    className={highlighted ? 'text-accent' : 'text-muted'}
                    strokeWidth={(highlighted ? 2.4 : edge.kinds.length > 1 ? 1.8 : 1.2) / view.k}
                    strokeDasharray={edge.kinds.length === 1 ? KIND_DASH[edge.kinds[0]] : undefined}
                    opacity={dimmed ? 0.08 : highlighted ? 0.95 : 0.45}
                  >
                    <title>{edge.kinds.map((kind) => t(`graph.kind.${kind}`)).join(' · ')}</title>
                  </line>
                )
              })}
              {visible.graph.nodes.map((node) => {
                const pos = layout.get(node.id)
                if (!pos) return null
                const type = node.typeId ? typeById.get(node.typeId) : undefined
                const color = type?.color ?? '#9a9cab'
                const radius = graphNodeRadius(node.degree)
                const cover = node.coverMediaId ? mediaById.get(node.coverMediaId) : undefined
                const image =
                  cover && !isVideoMedia(cover)
                    ? mediaUrl(cover.filePath)
                    : cardBaseImagePath(type)
                const isFocus = node.id === focusId
                const isNeighbor = focusNeighbors?.has(node.id) ?? false
                const dimmed =
                  (focusId !== null && !isFocus && !isNeighbor) ||
                  (searchMatches !== null && !searchMatches.has(node.id))
                const matched = searchMatches?.has(node.id) ?? false
                const showLabel = view.k >= 0.5 || isFocus || isNeighbor || matched
                return (
                  <g
                    key={node.id}
                    data-graph-node={node.id}
                    data-graph-title={node.title}
                    transform={`translate(${pos.x} ${pos.y})`}
                    opacity={dimmed ? 0.16 : 1}
                    style={{ cursor: 'pointer' }}
                    onPointerDown={(e) => {
                      e.stopPropagation()
                      onPointerDown(e, node.id)
                    }}
                    onPointerEnter={() => {
                      if (!dragRef.current) setHoverId(node.id)
                    }}
                    onPointerLeave={() => setHoverId((prev) => (prev === node.id ? null : prev))}
                    onDoubleClick={() => onOpenCard(node.id)}
                  >
                    <title>{node.title}</title>
                    {(isFocus || matched) && (
                      <circle
                        r={radius + 5 / view.k}
                        fill="none"
                        stroke="currentColor"
                        className="text-accent"
                        strokeWidth={2 / view.k}
                      />
                    )}
                    <circle r={radius} fill={color} stroke="var(--panel)" strokeWidth={2 / view.k} />
                    {image && (
                      /* Enquadramento da capa (1.0.41): no SVG o foco
                         vira o alinhamento mais perto (esquerda/centro/
                         direita) e o zoom amplia a partir do foco. */
                      <image
                        href={image}
                        x={-radius}
                        y={-radius}
                        width={radius * 2}
                        height={radius * 2}
                        preserveAspectRatio={`${cover && !isVideoMedia(cover) ? (node.coverAdjust.x < 34 ? 'xMin' : node.coverAdjust.x > 66 ? 'xMax' : 'xMid') : 'xMid'}${cover && !isVideoMedia(cover) ? (node.coverAdjust.y < 34 ? 'YMin' : node.coverAdjust.y > 66 ? 'YMax' : 'YMid') : 'YMid'} slice`}
                        transform={
                          cover && !isVideoMedia(cover) && node.coverAdjust.zoom !== 1
                            ? `translate(${(node.coverAdjust.x / 50 - 1) * radius} ${(node.coverAdjust.y / 50 - 1) * radius}) scale(${node.coverAdjust.zoom}) translate(${-(node.coverAdjust.x / 50 - 1) * radius} ${-(node.coverAdjust.y / 50 - 1) * radius})`
                            : undefined
                        }
                        clipPath={`url(#graph-clip-${node.id})`}
                        pointerEvents="none"
                      />
                    )}
                    <circle
                      r={radius}
                      fill="none"
                      stroke={color}
                      strokeWidth={(isFocus ? 3.4 : 2.2) / view.k}
                      pointerEvents="none"
                    />
                    {node.secret && (
                      <text
                        x={radius * 0.72}
                        y={-radius * 0.72}
                        fontSize={13 / view.k}
                        textAnchor="middle"
                        pointerEvents="none"
                      >
                        🔒
                      </text>
                    )}
                    {showLabel && (
                      <text
                        y={radius + 14 / view.k}
                        textAnchor="middle"
                        fontSize={12 / view.k}
                        fill="currentColor"
                        className={isFocus || matched ? 'font-semibold text-ink' : 'text-ink'}
                        pointerEvents="none"
                        style={{ paintOrder: 'stroke', stroke: 'var(--panel)', strokeWidth: 3 / view.k }}
                      >
                        {node.title.length > 26 ? `${node.title.slice(0, 25)}…` : node.title}
                      </text>
                    )}
                  </g>
                )
              })}
            </g>
          </svg>
        )}

        {visible && visible.graph.nodes.length > 0 && (
          <div className="absolute right-3 top-3 flex flex-col gap-1">
            <button
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-raised text-lg"
              onClick={() => zoomBy(1.3)}
              title={t('graph.zoomIn')}
              aria-label={t('graph.zoomIn')}
            >
              +
            </button>
            <button
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-raised text-lg"
              onClick={() => zoomBy(1 / 1.3)}
              title={t('graph.zoomOut')}
              aria-label={t('graph.zoomOut')}
            >
              −
            </button>
            <button
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-raised text-sm"
              onClick={fitView}
              title={t('graph.fit')}
              aria-label={t('graph.fit')}
            >
              ⛶
            </button>
          </div>
        )}

        {selectedNode && (
          <div className="absolute bottom-3 left-3 max-w-xs rounded-xl border border-line bg-raised p-3 shadow-md">
            <p className="font-serif text-lg leading-tight">
              {selectedNode.secret ? '🔒 ' : ''}
              {selectedNode.title}
            </p>
            <p className="mt-1 text-sm text-muted">
              {selectedNode.typeId ? (typeById.get(selectedNode.typeId)?.name ?? '') : t('graph.noType')}
              {' · '}
              {selectedNode.degree === 0
                ? t('graph.nodeNoLinks')
                : selectedNode.degree === 1
                  ? t('graph.nodeLinksOne')
                  : t('graph.nodeLinks', { count: selectedNode.degree })}
            </p>
            <button
              className="mt-2 rounded bg-accent px-3 py-1.5 text-sm font-medium text-accent-ink"
              onClick={() => onOpenCard(selectedNode.id)}
            >
              {t('graph.openCard')}
            </button>
          </div>
        )}

        {visible && visible.graph.nodes.length > 0 && visible.graph.edges.length === 0 && (
          <p className="absolute bottom-3 right-3 max-w-sm rounded-lg bg-raised px-3 py-2 text-sm" role="status">
            {t('graph.noLinks')}
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
        <span>{t(embedded ? 'graph.hintEmbedded' : 'graph.hint')}</span>
        {kindsPresent.length > 0 && (
          <span className="flex flex-wrap items-center gap-3" aria-label={t('graph.kinds')}>
            {kindsPresent.map((kind) => (
              <span key={kind} className="flex items-center gap-1.5">
                <svg width="26" height="6" aria-hidden>
                  <line x1="0" y1="3" x2="26" y2="3" stroke="currentColor" strokeWidth="1.6" strokeDasharray={KIND_DASH[kind]} />
                </svg>
                {t(`graph.kind.${kind}`)}
              </span>
            ))}
          </span>
        )}
      </div>
    </div>
  )
}
