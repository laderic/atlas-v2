import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Board, BoardEdge, BoardNode, BoardNodeEdge, Card, CardSummary, MediaItem } from '@atlas/core'
import { BOARD_NODE_SIZE_LIMITS, cardBaseImagePath, matchesCardQuery } from '@atlas/core/browser'
import { isPdfMedia, isVideoMedia, mediaUrl, thumbUrl } from '../lib/media'
import { safeCall } from '../lib/safeApi'
import { coverStyleOf } from '../lib/coverAdjustStyle'
import { useLocale, useT } from '../store/locale'
import { usePlayerMode } from '../store/player'
import { useUi } from '../store/ui'
import { useWorkspace } from '../store/workspace'
import { LoadingState } from './LoadingState'
import { useConfirm } from './ConfirmDialog'
import { MediaPickerModal, isStillImage } from './MediaPickerModal'
import { CardPickerRow } from './CardPicker'

/**
 * Quadro (canvas livre, Fase 2, 0.3.0): mini-cards soltos num canvas
 * infinito em pergaminho, ligados por arestas que são relações de verdade
 * no banco (card_links, relation 'board'). Com minimapa.
 *
 * 0.3.1: vários quadros por mundo, Ctrl+Z para desfazer e menu ao clicar
 * num nó (abrir / ligar / apagar).
 *
 * 0.6.8: além dos cards, o card em branco — um nó vazio que vira texto
 * (dois cliques) ou foto (arrastar uma imagem da biblioteca para cima
 * dele, ou "Colocar foto").
 *
 * 0.6.10: o card em branco (e o texto e a imagem) também tem ligações —
 * no modo Ligar, qualquer nó liga com qualquer outro. Card com card
 * continua relação de verdade (`edges`); as demais são ligações do
 * quadro (`nodeEdges`, tabela board_node_edges).
 *
 * 0.6.11: texto, imagem e card em branco redimensionam arrastando a
 * borda direita ou o canto inferior direito (tamanho salvo no nó), e o
 * rótulo de uma ligação já criada pode ser editado na faixa da ligação
 * selecionada. Ctrl+Z desfaz os dois.
 *
 * 0.6.58: ligação rápida pelos botõezinhos "+" — ao passar o mouse
 * sobre um item, aparecem "+" nos quatro lados (como na imagem de
 * referência do laderic). Clicar num "+" arma o traçado tracejado
 * seguindo o mouse e clicar em outro item completa a ligação; também
 * dá para arrastar do "+" até o outro item e soltar. Esc ou clique no
 * vazio cancela. É o mesmo tipo de ligação do modo Ligar (card com
 * card é relação de verdade, com o rótulo do campo se houver); o modo
 * Ligar continua existindo. No modo jogador não há "+" nem Ligar.
 */
const NODE_W = 160
const NODE_H = 116
const MAX_UNDO = 50
/**
 * Elementos dentro do canvas que têm clique próprio (0.6.9): botões e
 * caixa de texto dos nós e a linha clicável das arestas. O pointerdown
 * neles NÃO pode virar pan do fundo — se o container capturar o ponteiro
 * (setPointerCapture), o click seguinte é redirecionado para o container
 * e o onClick do botão nunca dispara (era o bug do "Colocar foto" do
 * card em branco na 0.6.8).
 */
const INTERACTIVE_SELECTOR = 'button, textarea, input, select, a, [data-board-edge], [data-board-resize]'

const clampSize = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

/** Lado do item onde fica o "+" da ligação rápida (0.6.58). */
type QuickSide = 'top' | 'bottom' | 'left' | 'right'
const QUICK_SIDES: QuickSide[] = ['top', 'bottom', 'left', 'right']

/** Uma ação desfeita pelo Ctrl+Z — guarda o inverso, não o estado. */
type UndoAction =
  | { kind: 'addNode'; nodeId: string; cardId: string | null }
  | { kind: 'removeNode'; node: BoardNode; edges: BoardEdge[]; nodeEdges: BoardNodeEdge[] }
  | { kind: 'moveNode'; nodeId: string; from: { x: number; y: number } }
  | { kind: 'addEdge'; edgeId: string }
  | { kind: 'removeEdge'; edge: BoardEdge }
  | { kind: 'addNodeEdge'; edgeId: string }
  | { kind: 'removeNodeEdge'; edge: BoardNodeEdge }
  | { kind: 'resizeNode'; nodeId: string; from: { width: number; height: number } }
  | { kind: 'edgeLabel'; edgeId: string; from: string | null }
  | { kind: 'nodeEdgeLabel'; edgeId: string; from: string | null }

export function BoardView({ worldId, onOpenCard }: { worldId: string; onOpenCard: (id: string) => void }) {
  const [askConfirm, confirmDialog] = useConfirm()
  const t = useT()
  const playerMode = usePlayerMode()
  const showToast = useUi((s) => s.showToast)
  const locale = useLocale((s) => s.locale)
  const { cards, cardTypes, tags } = useWorkspace()
  const [boards, setBoards] = useState<Board[]>([])
  const [activeBoardId, setActiveBoardId] = useState<string | null>(null)
  const [nodes, setNodes] = useState<BoardNode[]>([])
  const [edges, setEdges] = useState<BoardEdge[]>([])
  const [nodeEdges, setNodeEdges] = useState<BoardNodeEdge[]>([])
  const [media, setMedia] = useState<MediaItem[]>([])
  const [loading, setLoading] = useState(true)
  const [newBoardName, setNewBoardName] = useState('')

  const board = boards.find((b) => b.id === activeBoardId) ?? null

  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [zoom, setZoom] = useState(1)
  const containerRef = useRef<HTMLDivElement>(null)

  const [linkMode, setLinkMode] = useState(false)
  // Primeiro extremo da ligação em andamento: id do NÓ (0.6.10 —
  // qualquer tipo de nó liga, não só card).
  const [linkFrom, setLinkFrom] = useState<string | null>(null)
  const [linkLabel, setLinkLabel] = useState('')
  // Ligação rápida pelos "+" (0.6.58): item sob o mouse (mostra os
  // "+") e o traçado em andamento. `armed` = clicou no "+" e soltou —
  // o tracejado segue o mouse até clicar em outro item (ou cancelar);
  // sem `armed`, é o arrasto do "+" com o botão apertado.
  const [hoverNodeId, setHoverNodeId] = useState<string | null>(null)
  const [quickLink, setQuickLink] = useState<{
    fromId: string
    side: QuickSide
    cursor: { x: number; y: number }
    targetId: string | null
    armed: boolean
  } | null>(null)
  const quickDrag = useRef<{ fromId: string; side: QuickSide; startX: number; startY: number; moved: boolean } | null>(null)
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null)
  // Posição otimista enquanto um nó é arrastado.
  const [dragPos, setDragPos] = useState<{ id: string; x: number; y: number } | null>(null)
  // Tamanho otimista enquanto a borda/canto de um nó é arrastado (0.6.11).
  const [resizePreview, setResizePreview] = useState<{ id: string; width: number; height: number } | null>(null)
  // Proporção real (largura/altura) de cada foto já carregada, para a
  // imagem acompanhar o redimensionar sem distorcer nem cortar.
  const [imageAspects, setImageAspects] = useState<Record<string, number>>({})
  // Rascunho do rótulo da ligação selecionada (0.6.11).
  const [edgeLabelDraft, setEdgeLabelDraft] = useState('')
  // Menu do nó (abrir / ligar / apagar), na posição do clique na tela.
  const [nodeMenu, setNodeMenu] = useState<{ nodeId: string; x: number; y: number } | null>(null)
  // O menu abre 250 ms depois do clique simples: se um segundo clique
  // chegar nesse meio-tempo, é duplo clique (abrir/editar) e o menu nem
  // aparece — sem o atraso, o fundo do menu cobriria o nó e o segundo
  // clique cairia nele, então o duplo clique nunca chegaria ao nó.
  const menuTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const clearMenuTimer = () => {
    if (menuTimer.current) {
      clearTimeout(menuTimer.current)
      menuTimer.current = null
    }
  }
  const scheduleNodeMenu = (nodeId: string, x: number, y: number) => {
    clearMenuTimer()
    menuTimer.current = setTimeout(() => {
      menuTimer.current = null
      setNodeMenu({ nodeId, x, y })
    }, 250)
  }
  const [undoStack, setUndoStack] = useState<UndoAction[]>([])
  // Edição do texto de um nó (0.6.8): qual nó está com a caixa aberta e
  // o rascunho do texto.
  const [editingNodeId, setEditingNodeId] = useState<string | null>(null)
  const [editDraft, setEditDraft] = useState('')
  // Seletor de foto da biblioteca (0.6.8): para qual nó a foto vai.
  const [imagePickerNodeId, setImagePickerNodeId] = useState<string | null>(null)
  // Nó em branco sob a foto arrastada (destaque visual do alvo).
  const [dragOverNodeId, setDragOverNodeId] = useState<string | null>(null)
  // Imagens da biblioteca (só imagens, sem vídeo nem PDF) para arrastar.
  const boardImages = useMemo(() => media.filter((m) => !isVideoMedia(m) && !isPdfMedia(m)), [media])

  const cardById = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards])
  const mediaById = useMemo(() => new Map(media.map((m) => [m.id, m])), [media])
  const typeOf = (card: CardSummary) => cardTypes.find((t) => t.id === card.typeId)

  /** Largura atual do nó (prévia do redimensionar, se houver). */
  const nodeWidth = (node: BoardNode): number =>
    resizePreview?.id === node.id ? resizePreview.width : node.width
  /**
   * Altura atual do nó. Na imagem, a proporção real da foto manda (a
   * altura salva é a do último redimensionar); no texto é a altura
   * mínima salva — o conteúdo pode crescer além dela.
   */
  const nodeHeight = (node: BoardNode): number => {
    if (resizePreview?.id === node.id) return resizePreview.height
    if (node.kind === 'image') {
      const aspect = imageAspects[node.id]
      if (aspect) {
        return clampSize(node.width / aspect, BOARD_NODE_SIZE_LIMITS.minHeight, BOARD_NODE_SIZE_LIMITS.maxHeight)
      }
    }
    return node.height
  }

  // Busca no quadro (0.3.2): texto + tipo + tag, combinados.
  const [boardSearch, setBoardSearch] = useState('')
  const [boardTypeFilter, setBoardTypeFilter] = useState('')
  const [boardTagFilter, setBoardTagFilter] = useState('')
  const filteredCards = useMemo(() => {
    const query = boardSearch.trim().toLowerCase()
    return cards.filter((card) => {
      if (query && !matchesCardQuery(card, query)) return false
      if (boardTypeFilter && card.typeId !== boardTypeFilter) return false
      if (boardTagFilter && !card.tags.includes(boardTagFilter)) return false
      return true
    })
  }, [cards, boardSearch, boardTypeFilter, boardTagFilter])

  const pushUndo = useCallback((action: UndoAction) => {
    setUndoStack((prev) => [...prev.slice(-(MAX_UNDO - 1)), action])
  }, [])

  const loadBoards = useCallback(async () => {
    setLoading(true)
    try {
      let list = await safeCall(t('board.loadError'), () => window.atlas.boards.list(worldId))
      if (list.length === 0) {
        // Mundos antigos sem quadro ganham o "Quadro" padrão (0.3.0).
        await safeCall(t('board.openError'), () => window.atlas.boards.ensure(worldId))
        list = await safeCall(t('board.loadError'), () => window.atlas.boards.list(worldId))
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

  // Cancela o timer do menu ao sair da tela.
  useEffect(() => () => clearMenuTimer(), [])

  // Nós, arestas e mídia do quadro ativo. Trocar de quadro limpa o
  // desfazer (as ações guardadas são do quadro anterior).
  useEffect(() => {
    setUndoStack([])
    clearMenuTimer()
    setNodeMenu(null)
    setLinkMode(false)
    setLinkFrom(null)
    setQuickLink(null)
    quickDrag.current = null
    setHoverNodeId(null)
    setSelectedEdgeId(null)
    setEdgeLabelDraft('')
    setResizePreview(null)
    if (!activeBoardId) {
      setNodes([])
      setEdges([])
      setNodeEdges([])
      setMedia([])
      return
    }
    let cancelled = false
    void (async () => {
      try {
        const [n, e, ne, m] = await Promise.all([
          safeCall(t('board.nodes.loadError'), () => window.atlas.boards.nodes(activeBoardId)),
          safeCall(t('board.edges.loadError'), () => window.atlas.boards.edges(activeBoardId)),
          safeCall(t('board.edges.loadError'), () => window.atlas.boards.nodeEdges(activeBoardId)),
          safeCall(t('board.media.loadError'), () => window.atlas.media.list(worldId)),
        ])
        if (!cancelled) {
          setNodes(n)
          setEdges(e)
          setNodeEdges(ne)
          setMedia(m)
        }
      } catch {
        if (!cancelled) {
          setNodes([])
          setEdges([])
          setNodeEdges([])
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
          await safeCall(t('board.undoError'), () => window.atlas.boards.removeNode(action.nodeId))
          setNodes((prev) => prev.filter((n) => n.id !== action.nodeId))
          setEdges((prev) => prev.filter((e) => e.sourceCardId !== action.cardId && e.targetCardId !== action.cardId))
          setNodeEdges((prev) => prev.filter((e) => e.fromNodeId !== action.nodeId && e.toNodeId !== action.nodeId))
          break
        }
        case 'removeNode': {
          // Nó de card volta pelo addNode (que recria o nó) e as arestas
          // dele são recriadas com os rótulos. Texto, imagem e card em
          // branco voltam pelo restoreNode, com o mesmo id e os dados.
          let restoredNodeId = action.node.id
          if (action.node.kind === 'card' && action.node.cardId) {
            const node = await safeCall(t('board.undoError'), () =>
              window.atlas.boards.addNode({ boardId: board.id, cardId: action.node.cardId!, x: action.node.x, y: action.node.y }),
            )
            // O nó de card volta com id NOVO — as ligações do quadro
            // dele são remapeadas para o id novo mais abaixo.
            restoredNodeId = node.id
            setNodes((prev) => [...prev.filter((n) => n.cardId !== action.node.cardId), node])
            // Recria as arestas que o nó tinha, com os rótulos.
            const restored: BoardEdge[] = []
            for (const edge of action.edges) {
              const again = await safeCall(t('board.undoError'), () =>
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
          } else {
            const node = await safeCall(t('board.undoError'), () => window.atlas.boards.restoreNode(action.node))
            setNodes((prev) => [...prev.filter((n) => n.id !== node.id), node])
          }
          // Recria as ligações do quadro que o nó tinha (0.6.10), com
          // os rótulos e o extremo remapeado se o id mudou.
          const restoredNodeEdges: BoardNodeEdge[] = []
          for (const edge of action.nodeEdges) {
            const again = await safeCall(t('board.undoError'), () =>
              window.atlas.boards.addNodeEdge({
                boardId: board.id,
                fromNodeId: edge.fromNodeId === action.node.id ? restoredNodeId : edge.fromNodeId,
                toNodeId: edge.toNodeId === action.node.id ? restoredNodeId : edge.toNodeId,
                label: edge.label,
              }),
            )
            restoredNodeEdges.push(again)
          }
          if (restoredNodeEdges.length > 0) setNodeEdges((prev) => [...prev, ...restoredNodeEdges])
          break
        }
        case 'moveNode': {
          const updated = await safeCall(t('board.undoError'), () =>
            window.atlas.boards.moveNode(action.nodeId, action.from.x, action.from.y),
          )
          setNodes((prev) => prev.map((n) => (n.id === updated.id ? updated : n)))
          break
        }
        case 'addEdge': {
          await safeCall(t('board.undoError'), () => window.atlas.boards.removeEdge(action.edgeId))
          setEdges((prev) => prev.filter((e) => e.id !== action.edgeId))
          break
        }
        case 'removeEdge': {
          const edge = await safeCall(t('board.undoError'), () =>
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
        case 'addNodeEdge': {
          await safeCall(t('board.undoError'), () => window.atlas.boards.removeNodeEdge(action.edgeId))
          setNodeEdges((prev) => prev.filter((e) => e.id !== action.edgeId))
          break
        }
        case 'removeNodeEdge': {
          const edge = await safeCall(t('board.undoError'), () =>
            window.atlas.boards.addNodeEdge({
              boardId: board.id,
              fromNodeId: action.edge.fromNodeId,
              toNodeId: action.edge.toNodeId,
              label: action.edge.label,
            }),
          )
          setNodeEdges((prev) => [...prev, edge])
          break
        }
        case 'resizeNode': {
          const updated = await safeCall(t('board.undoError'), () =>
            window.atlas.boards.resizeNode(action.nodeId, action.from.width, action.from.height),
          )
          setNodes((prev) => prev.map((n) => (n.id === updated.id ? updated : n)))
          break
        }
        case 'edgeLabel': {
          const updated = await safeCall(t('board.undoError'), () =>
            window.atlas.boards.setEdgeLabel(action.edgeId, action.from),
          )
          setEdges((prev) => prev.map((e) => (e.id === updated.id ? updated : e)))
          if (selectedEdgeId === updated.id) setEdgeLabelDraft(updated.label ?? '')
          break
        }
        case 'nodeEdgeLabel': {
          const updated = await safeCall(t('board.undoError'), () =>
            window.atlas.boards.setNodeEdgeLabel(action.edgeId, action.from),
          )
          setNodeEdges((prev) => prev.map((e) => (e.id === updated.id ? updated : e)))
          if (selectedEdgeId === updated.id) setEdgeLabelDraft(updated.label ?? '')
          break
        }
      }
    } catch {
      // O safeCall já mostrou o toast de erro.
    }
  }, [undoStack, board, selectedEdgeId])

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
      const created = await safeCall(t('board.createError'), () =>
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
    if (!(await askConfirm({ title: t('common.delete'), message: t('board.removeConfirm', { name: b.name }), confirmLabel: t('common.delete') }))) return
    try {
      await safeCall(t('board.removeError'), () => window.atlas.boards.remove(b.id))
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
      const node = await safeCall(t('board.node.addError'), () =>
        window.atlas.boards.addNode({ boardId: board.id, cardId, x: Math.round(pos.x), y: Math.round(pos.y) }),
      )
      setNodes((prev) => [...prev, node])
      pushUndo({ kind: 'addNode', nodeId: node.id, cardId })
    } catch {
      // O safeCall já mostrou o toast de erro.
    }
  }

  /** Card em branco (0.6.8): um nó vazio no centro da vista. */
  const addBlank = async (at?: { x: number; y: number }) => {
    if (!board) return
    const pos = at ?? viewCenter()
    try {
      const node = await safeCall(t('board.blank.addError'), () =>
        window.atlas.boards.addBlankNode({ boardId: board.id, x: Math.round(pos.x), y: Math.round(pos.y) }),
      )
      setNodes((prev) => [...prev, node])
      pushUndo({ kind: 'addNode', nodeId: node.id, cardId: null })
    } catch {
      // O safeCall já mostrou o toast de erro.
    }
  }

  /** Nó de imagem direto (soltar uma foto no canvas vazio). */
  const addImageAt = async (mediaId: string, at?: { x: number; y: number }) => {
    if (!board) return
    const pos = at ?? viewCenter()
    try {
      const node = await safeCall(t('board.image.addError'), () =>
        window.atlas.boards.addImageNode({ boardId: board.id, x: Math.round(pos.x), y: Math.round(pos.y), mediaId }),
      )
      setNodes((prev) => [...prev, node])
      pushUndo({ kind: 'addNode', nodeId: node.id, cardId: null })
    } catch {
      // O safeCall já mostrou o toast de erro.
    }
  }

  /** Coloca (ou troca) a foto de um card em branco ou nó de imagem. */
  const setNodeImage = async (node: BoardNode, mediaId: string) => {
    try {
      const updated = await safeCall(t('board.image.setError'), () => window.atlas.boards.setImageNode(node.id, mediaId))
      setNodes((prev) => prev.map((n) => (n.id === updated.id ? updated : n)))
    } catch {
      // O safeCall já mostrou o toast de erro.
    }
  }

  /** Abre a edição do texto de um nó (em branco ou de texto). */
  const startEditing = (node: BoardNode) => {
    if (node.kind !== 'blank' && node.kind !== 'text') return
    setEditingNodeId(node.id)
    setEditDraft(node.text ?? '')
  }

  /** Salva o texto editado (Enter ou sair da caixa). Texto vazio volta a card em branco. */
  const saveEditing = async () => {
    if (!editingNodeId) return
    const nodeId = editingNodeId
    const text = editDraft
    setEditingNodeId(null)
    try {
      const updated = await safeCall(t('board.text.setError'), () => window.atlas.boards.setTextNode(nodeId, text))
      setNodes((prev) => prev.map((n) => (n.id === updated.id ? updated : n)))
    } catch {
      // O safeCall já mostrou o toast de erro.
    }
  }

  const cancelEditing = () => {
    setEditingNodeId(null)
  }

  /** Caixa de texto do nó (0.6.8): mesma nos ramos em branco e texto. */
  const textEditor = (node: BoardNode) => (
    <textarea
      autoFocus
      spellCheck
      lang={locale}
      className="w-full resize-none rounded-xl border border-line bg-panel px-3 py-2 text-sm leading-relaxed shadow outline-none"
      style={{ minHeight: nodeHeight(node) }}
      value={editDraft}
      onChange={(e) => setEditDraft(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault()
          void saveEditing()
        }
        if (e.key === 'Escape') {
          e.preventDefault()
          cancelEditing()
        }
      }}
      onBlur={() => void saveEditing()}
      placeholder={t('board.text.placeholder')}
      aria-label={t('board.text.placeholder')}
    />
  )

  const removeNode = async (node: BoardNode) => {
    if (!board) return
    // Guarda as ligações do nó para o Ctrl+Z recriá-las com os rótulos —
    // as de card (relações) e as do quadro (0.6.10).
    const cardEdges = edges.filter((e) => node.cardId && (e.sourceCardId === node.cardId || e.targetCardId === node.cardId))
    const ownNodeEdges = nodeEdges.filter((e) => e.fromNodeId === node.id || e.toNodeId === node.id)
    try {
      await safeCall(t('board.node.removeError'), () => window.atlas.boards.removeNode(node.id))
      setNodes((prev) => prev.filter((n) => n.id !== node.id))
      setEdges((prev) => prev.filter((e) => e.sourceCardId !== node.cardId && e.targetCardId !== node.cardId))
      setNodeEdges((prev) => prev.filter((e) => e.fromNodeId !== node.id && e.toNodeId !== node.id))
      if (linkFrom === node.id) setLinkFrom(null)
      if (selectedEdgeId && [...cardEdges, ...ownNodeEdges].some((e) => e.id === selectedEdgeId)) setSelectedEdgeId(null)
      pushUndo({ kind: 'removeNode', node, edges: cardEdges, nodeEdges: ownNodeEdges })
    } catch {
      // O safeCall já mostrou o toast de erro.
    }
  }

  /** Nome curto de um nó, para a faixa da ligação selecionada. */
  const nodeDisplayName = (node: BoardNode | undefined): string => {
    if (!node) return '?'
    if (node.kind === 'card') return (node.cardId ? cardById.get(node.cardId)?.title : undefined) ?? '?'
    if (node.kind === 'text') return node.text?.slice(0, 40) || t('board.text.title')
    if (node.kind === 'image') return t('board.image.title')
    return t('board.blank.title')
  }

  const centerOn = (canvasX: number, canvasY: number) => {
    const el = containerRef.current
    if (!el) return
    setPan({ x: el.clientWidth / 2 - canvasX * zoom, y: el.clientHeight / 2 - canvasY * zoom })
  }

  const removeEdge = async (edge: BoardEdge) => {
    if (!(await askConfirm({ title: t('common.delete'), message: t('board.edge.removeConfirm'), confirmLabel: t('common.delete') }))) return
    try {
      await safeCall(t('board.edge.removeError'), () => window.atlas.boards.removeEdge(edge.id))
      setEdges((prev) => prev.filter((e) => e.id !== edge.id))
      setSelectedEdgeId(null)
      pushUndo({ kind: 'removeEdge', edge })
    } catch {
      // O safeCall já mostrou o toast de erro.
    }
  }

  /** Apaga uma ligação do quadro (nós de em branco/texto/imagem, 0.6.10). */
  const removeNodeEdge = async (edge: BoardNodeEdge) => {
    if (!(await askConfirm({ title: t('common.delete'), message: t('board.edge.removeConfirm'), confirmLabel: t('common.delete') }))) return
    try {
      await safeCall(t('board.edge.removeError'), () => window.atlas.boards.removeNodeEdge(edge.id))
      setNodeEdges((prev) => prev.filter((e) => e.id !== edge.id))
      setSelectedEdgeId(null)
      pushUndo({ kind: 'removeNodeEdge', edge })
    } catch {
      // O safeCall já mostrou o toast de erro.
    }
  }

  /**
   * Salva o rótulo editado da ligação selecionada (0.6.11) — vale para
   * card-card e para as ligações do quadro. Rótulo vazio apaga o
   * rótulo. Ctrl+Z desfaz.
   */
  const saveEdgeLabel = async () => {
    if (!selectedEdgeId) return
    const label = edgeLabelDraft.trim() || null
    const edge = edges.find((e) => e.id === selectedEdgeId)
    const nodeEdge = edge ? undefined : nodeEdges.find((e) => e.id === selectedEdgeId)
    const current = edge ?? nodeEdge
    if (!current || current.label === label) return
    try {
      if (edge) {
        const updated = await safeCall(t('board.edge.labelError'), () =>
          window.atlas.boards.setEdgeLabel(edge.id, label),
        )
        setEdges((prev) => prev.map((e) => (e.id === updated.id ? updated : e)))
        setEdgeLabelDraft(updated.label ?? '')
        pushUndo({ kind: 'edgeLabel', edgeId: edge.id, from: edge.label })
      } else if (nodeEdge) {
        const updated = await safeCall(t('board.edge.labelError'), () =>
          window.atlas.boards.setNodeEdgeLabel(nodeEdge.id, label),
        )
        setNodeEdges((prev) => prev.map((e) => (e.id === updated.id ? updated : e)))
        setEdgeLabelDraft(updated.label ?? '')
        pushUndo({ kind: 'nodeEdgeLabel', edgeId: nodeEdge.id, from: nodeEdge.label })
      }
    } catch {
      // O safeCall já mostrou o toast de erro.
    }
  }

  // Tecla Delete apaga a ligação selecionada (de card ou do quadro,
  // 0.6.10) — menos quando o foco está num campo de texto.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Delete' || !selectedEdgeId) return
      const target = e.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)
      ) {
        return
      }
      const cardEdge = edges.find((x) => x.id === selectedEdgeId)
      if (cardEdge) {
        e.preventDefault()
        void removeEdge(cardEdge)
        return
      }
      const nodeEdge = nodeEdges.find((x) => x.id === selectedEdgeId)
      if (nodeEdge) {
        e.preventDefault()
        void removeNodeEdge(nodeEdge)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
    // removeEdge/removeNodeEdge são recriadas a cada render; as
    // dependências reais são a seleção e as listas de ligações.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedEdgeId, edges, nodeEdges])

  // --- Ligação rápida pelos "+" (0.6.58) ---
  // Passar o mouse sobre um item mostra "+" nos quatro lados. Clicar
  // num "+" arma o traçado (tracejado seguindo o mouse) e clicar em
  // outro item completa; arrastar do "+" e soltar sobre outro item
  // também liga. Esc ou clique no vazio cancela. A ligação criada é a
  // mesma do modo Ligar — card com card é relação de verdade
  // (`edges`), o resto é ligação do quadro (`nodeEdges`), com o rótulo
  // do campo se houver e Ctrl+Z desfazendo.

  /** Posição atual do nó (prévia do arrasto, se houver). */
  const posOf = (node: BoardNode) =>
    dragPos?.id === node.id ? { x: dragPos.x, y: dragPos.y } : { x: node.x, y: node.y }

  /** Ponto do meio de um lado do item, em coordenadas do canvas. */
  const sidePoint = (node: BoardNode, side: QuickSide): { x: number; y: number } => {
    const pos = posOf(node)
    const w = nodeWidth(node)
    const h = nodeHeight(node)
    if (side === 'top') return { x: pos.x + w / 2, y: pos.y }
    if (side === 'bottom') return { x: pos.x + w / 2, y: pos.y + h }
    if (side === 'left') return { x: pos.x, y: pos.y + h / 2 }
    return { x: pos.x + w, y: pos.y + h / 2 }
  }

  /** Lado do item alvo mais perto do cursor — o tracejado "gruda" nele. */
  const nearestSidePoint = (node: BoardNode, point: { x: number; y: number }): { x: number; y: number } => {
    let best = sidePoint(node, 'top')
    let bestDist = Infinity
    for (const side of QUICK_SIDES) {
      const p = sidePoint(node, side)
      const dist = (p.x - point.x) ** 2 + (p.y - point.y) ** 2
      if (dist < bestDist) {
        bestDist = dist
        best = p
      }
    }
    return best
  }

  /**
   * Cria a ligação entre dois itens (o caminho do modo Ligar e o dos
   * "+" são o mesmo). Com `blockReverse` (caminho dos "+"), uma
   * ligação que já existe em qualquer sentido não duplica: ela é
   * selecionada e um aviso aparece. Sem ele, vale o comportamento de
   * sempre do modo Ligar (o núcleo recusa a duplicada no mesmo
   * sentido com toast e o primeiro extremo fica escolhido).
   */
  const createLink = async (fromNode: BoardNode, toNode: BoardNode, blockReverse: boolean): Promise<boolean> => {
    if (!board) return false
    const bothCards = fromNode.kind === 'card' && fromNode.cardId && toNode.kind === 'card' && toNode.cardId
    if (blockReverse) {
      const existing = bothCards
        ? edges.find(
            (e) =>
              (e.sourceCardId === fromNode.cardId && e.targetCardId === toNode.cardId) ||
              (e.sourceCardId === toNode.cardId && e.targetCardId === fromNode.cardId),
          )
        : nodeEdges.find(
            (e) =>
              (e.fromNodeId === fromNode.id && e.toNodeId === toNode.id) ||
              (e.fromNodeId === toNode.id && e.toNodeId === fromNode.id),
          )
      if (existing) {
        setSelectedEdgeId(existing.id)
        setEdgeLabelDraft(existing.label ?? '')
        showToast(t('board.quickLink.exists'))
        return true
      }
    }
    try {
      if (bothCards) {
        const edge = await safeCall(t('board.edge.createError'), () =>
          window.atlas.boards.addEdge({
            boardId: board.id,
            sourceCardId: fromNode.cardId!,
            targetCardId: toNode.cardId!,
            label: linkLabel.trim() || null,
          }),
        )
        setEdges((prev) => [...prev, edge])
        pushUndo({ kind: 'addEdge', edgeId: edge.id })
      } else {
        const edge = await safeCall(t('board.edge.createError'), () =>
          window.atlas.boards.addNodeEdge({
            boardId: board.id,
            fromNodeId: fromNode.id,
            toNodeId: toNode.id,
            label: linkLabel.trim() || null,
          }),
        )
        setNodeEdges((prev) => [...prev, edge])
        pushUndo({ kind: 'addNodeEdge', edgeId: edge.id })
      }
      return true
    } catch {
      // O safeCall já mostrou o toast de erro.
      return false
    }
  }

  const cancelQuickLink = useCallback(() => {
    quickDrag.current = null
    setQuickLink(null)
  }, [])

  /** Completa o traçado armado ligando no item clicado. */
  const completeQuickLink = (toNode: BoardNode) => {
    if (!quickLink || toNode.id === quickLink.fromId) return
    const fromNode = nodes.find((n) => n.id === quickLink.fromId)
    setQuickLink(null)
    if (fromNode) void createLink(fromNode, toNode, true)
  }

  /** Atualiza a ponta do tracejado e o item alvo sob o cursor. */
  const updateQuickCursor = (clientX: number, clientY: number) => {
    const pos = toCanvas(clientX, clientY)
    if (!pos) return
    const under = document.elementFromPoint(clientX, clientY)?.closest('[data-board-node-id]')
    const underId = under?.getAttribute('data-board-node-id') ?? null
    setQuickLink((prev) =>
      prev ? { ...prev, cursor: pos, targetId: underId && underId !== prev.fromId ? underId : null } : prev,
    )
  }

  // Traçado armado (clicou no "+" e soltou): o tracejado segue o mouse
  // mesmo fora do canvas, até clicar num item, no vazio ou Esc.
  const quickArmed = quickLink?.armed ?? false
  useEffect(() => {
    if (!quickArmed) return
    const onMove = (e: PointerEvent) => updateQuickCursor(e.clientX, e.clientY)
    window.addEventListener('pointermove', onMove)
    return () => window.removeEventListener('pointermove', onMove)
    // updateQuickCursor lê pan/zoom do render atual; reassina quando mudam.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quickArmed, pan, zoom])

  // Esc cancela o traçado em andamento.
  useEffect(() => {
    if (!quickLink) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') cancelQuickLink()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [quickLink, cancelQuickLink])

  const onQuickPlusPointerDown = (e: React.PointerEvent, node: BoardNode, side: QuickSide) => {
    if (e.button !== 0) return
    e.stopPropagation()
    e.preventDefault()
    clearMenuTimer()
    setNodeMenu(null)
    // Com o traçado armado, apertar o "+" de outro item completa a
    // ligação nele; apertar o do próprio item cancela.
    if (quickLink?.armed) {
      if (node.id === quickLink.fromId) cancelQuickLink()
      else completeQuickLink(node)
      return
    }
    const pos = toCanvas(e.clientX, e.clientY) ?? sidePoint(node, side)
    quickDrag.current = { fromId: node.id, side, startX: e.clientX, startY: e.clientY, moved: false }
    setQuickLink({ fromId: node.id, side, cursor: pos, targetId: null, armed: false })
    // Sem setPointerCapture: quem ouve o arrasto é a janela (efeito
    // abaixo) — a captura no botãozinho nem sempre segura os
    // movimentos seguintes, e sem ela o hover do item alvo continua
    // mostrando os "+" dele durante o arrasto.
  }

  const onQuickPlusPointerMove = (e: React.PointerEvent) => {
    const drag = quickDrag.current
    if (!drag) return
    e.stopPropagation()
    if (Math.abs(e.clientX - drag.startX) + Math.abs(e.clientY - drag.startY) > 4) drag.moved = true
    updateQuickCursor(e.clientX, e.clientY)
  }

  const onQuickPlusPointerUp = (e: React.PointerEvent, node: BoardNode) => {
    if (!quickDrag.current) return
    e.stopPropagation()
    finishQuickDrag(e.clientX, e.clientY, node)
  }

  /**
   * Termina o arrasto do "+": clique parado arma o traçado; arrasto
   * soltando sobre outro item liga; soltando no vazio cancela. Quem
   * chama é o pointerup do botão ou o da janela (o que chegar
   * primeiro — o segundo encontra `quickDrag` vazio e não faz nada).
   */
  const finishQuickDrag = (clientX: number, clientY: number, fromNodeHint?: BoardNode) => {
    const drag = quickDrag.current
    if (!drag) return
    quickDrag.current = null
    if (!drag.moved) {
      // Clique no "+": arma o traçado — agora é só clicar no outro item.
      setQuickLink((prev) => (prev ? { ...prev, armed: true } : prev))
      return
    }
    const fromNode = fromNodeHint ?? nodes.find((n) => n.id === drag.fromId)
    const under = document.elementFromPoint(clientX, clientY)?.closest('[data-board-node-id]')
    const targetId = under?.getAttribute('data-board-node-id') ?? null
    const target = targetId && targetId !== drag.fromId ? nodes.find((n) => n.id === targetId) : undefined
    setQuickLink(null)
    if (fromNode && target) void createLink(fromNode, target, true)
  }

  // Arrasto do "+" com o botão apertado: mover e soltar são ouvidos na
  // janela, não só no botãozinho — o cursor sai de cima dele na hora.
  const quickDragging = !!quickLink && !quickLink.armed
  useEffect(() => {
    if (!quickDragging) return
    const onMove = (e: PointerEvent) => {
      const drag = quickDrag.current
      if (!drag) return
      if (Math.abs(e.clientX - drag.startX) + Math.abs(e.clientY - drag.startY) > 4) drag.moved = true
      updateQuickCursor(e.clientX, e.clientY)
    }
    const onUp = (e: PointerEvent) => finishQuickDrag(e.clientX, e.clientY)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
    // finishQuickDrag/updateQuickCursor leem o estado do render atual;
    // reassina quando o que eles usam muda.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quickDragging, nodes, edges, nodeEdges, board, linkLabel, pan, zoom])

  /** Botõezinhos "+" nos quatro lados do item (0.6.58). */
  const quickPlusButtons = (node: BoardNode) => {
    if (playerMode || linkMode || editingNodeId === node.id || dragPos?.id === node.id) return null
    const visible =
      hoverNodeId === node.id || quickLink?.fromId === node.id || quickLink?.targetId === node.id
    if (!visible) return null
    const place: Record<QuickSide, React.CSSProperties> = {
      top: { left: '50%', top: 0, transform: 'translate(-50%, -50%)' },
      bottom: { left: '50%', bottom: 0, transform: 'translate(-50%, 50%)' },
      left: { left: 0, top: '50%', transform: 'translate(-50%, -50%)' },
      right: { right: 0, top: '50%', transform: 'translate(50%, -50%)' },
    }
    return (
      <>
        {QUICK_SIDES.map((side) => (
          <button
            key={side}
            type="button"
            data-board-quick-link={side}
            title={t('board.quickLink.fromHere')}
            aria-label={t('board.quickLink.fromHere')}
            className="absolute z-30 flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border border-line bg-panel text-base leading-none shadow hover:bg-accent hover:text-accent-ink"
            style={place[side]}
            onPointerDown={(e) => onQuickPlusPointerDown(e, node, side)}
            onPointerMove={onQuickPlusPointerMove}
            onPointerUp={(e) => onQuickPlusPointerUp(e, node)}
            onPointerCancel={cancelQuickLink}
            onClick={(e) => e.stopPropagation()}
            onDoubleClick={(e) => e.stopPropagation()}
          >
            +
          </button>
        ))}
      </>
    )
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
    // Botão/caixa de texto/aresta dentro do canvas tem clique próprio
    // (0.6.9): se o pan capturar o ponteiro aqui, o click do botão é
    // roubado e nunca dispara. Só o esquerdo — o botão do meio continua
    // movendo o quadro mesmo sobre um nó.
    if (e.button === 0 && (e.target as HTMLElement).closest(INTERACTIVE_SELECTOR)) return
    if (e.button === 1) e.preventDefault()
    clearMenuTimer()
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

  const onCanvasPointerUp = (e: React.PointerEvent) => {
    const drag = panDrag.current
    panDrag.current = null
    // Pan do botão do meio: soltar não faz nada — nem liga cards, nem
    // abre o menu do nó, nem troca o modo.
    if (drag?.button === 1) return
    // Clique no vazio com o traçado dos "+" armado cancela (0.6.58).
    // Arrastar o fundo (pan) não cancela — só o clique parado.
    if (quickLink?.armed && drag && !drag.moved) {
      const target = e.target as HTMLElement
      if (!target.closest('[data-board-node-id]') && !target.closest('[data-minimap]')) {
        cancelQuickLink()
      }
    }
  }

  // --- Arrastar nós ---
  const nodeDrag = useRef<{ id: string; offsetX: number; offsetY: number; origX: number; origY: number; moved: boolean } | null>(null)

  const onNodePointerDown = (e: React.PointerEvent, node: BoardNode) => {
    if (e.button !== 0) return
    // Traçado dos "+" armado (0.6.58): apertar outro item completa a
    // ligação nele; apertar o próprio item cancela. Vale mesmo sobre
    // botões dentro do item — o item inteiro é o alvo.
    if (quickLink?.armed) {
      e.stopPropagation()
      e.preventDefault()
      clearMenuTimer()
      setNodeMenu(null)
      if (node.id === quickLink.fromId) cancelQuickLink()
      else completeQuickLink(node)
      return
    }
    // Botões e caixa de texto dentro do nó têm clique próprio — não
    // começam o arrastar do nó (0.6.8: botões do card em branco e a
    // edição de texto). O stopPropagation é essencial (0.6.9): sem ele
    // o evento sobe até o container do canvas, que captura o ponteiro
    // para o pan e rouba o click do botão ("Colocar foto" não abria).
    if ((e.target as HTMLElement).closest(INTERACTIVE_SELECTOR)) {
      e.stopPropagation()
      return
    }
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
    // Clique num botão ou na caixa de texto do nó: a ação do botão já
    // aconteceu, não abre o menu.
    if ((e.target as HTMLElement).closest(INTERACTIVE_SELECTOR)) return
    if (!drag.moved) {
      // Clique (sem arrastar): no modo Ligar, escolhe os dois extremos
      // — qualquer nó liga com qualquer outro (0.6.10). Card com card
      // vira relação de verdade; o resto é ligação do quadro.
      if (linkMode) {
        if (!linkFrom) {
          setLinkFrom(node.id)
        } else if (linkFrom !== node.id) {
          if (!board) return
          const fromNode = nodes.find((n) => n.id === linkFrom)
          if (!fromNode) {
            setLinkFrom(null)
            return
          }
          // Mesmo caminho dos "+" (0.6.58), sem bloquear o sentido
          // contrário — comportamento de sempre do modo Ligar. Se o
          // núcleo recusar (duplicada no mesmo sentido), o primeiro
          // extremo fica escolhido para tentar outro destino.
          if (await createLink(fromNode, node, false)) setLinkFrom(null)
        }
      } else {
        // Fora do modo Ligar, o clique abre o menu do nó (com o atraso
        // do duplo clique — ver scheduleNodeMenu).
        scheduleNodeMenu(node.id, e.clientX, e.clientY)
      }
      return
    }
    const pos = dragPos
    setDragPos(null)
    if (!pos) return
    if (pos.x === drag.origX && pos.y === drag.origY) return
    try {
      const updated = await safeCall(t('board.node.moveError'), () => window.atlas.boards.moveNode(node.id, pos.x, pos.y))
      setNodes((prev) => prev.map((n) => (n.id === updated.id ? updated : n)))
      pushUndo({ kind: 'moveNode', nodeId: node.id, from: { x: drag.origX, y: drag.origY } })
    } catch {
      // O safeCall já mostrou o toast de erro.
    }
  }

  // --- Redimensionar nós (0.6.11) ---
  // Arrastar a borda direita muda a largura; arrastar o canto inferior
  // direito muda largura e altura. Na imagem a proporção da foto é
  // mantida nos dois casos; no texto, a altura é mínima (o conteúdo
  // quebra as linhas na nova largura e pode crescer). As alças têm
  // data-board-resize e param a propagação: o arrasto não move o nó nem
  // vira pan do fundo (mesma lição do bug da 0.6.9).
  const resizeDrag = useRef<{
    id: string
    mode: 'edge' | 'corner'
    startClientX: number
    startClientY: number
    origWidth: number
    origHeight: number
    /** Proporção largura/altura da foto (só imagem). */
    aspect: number | null
    moved: boolean
  } | null>(null)

  const onResizePointerDown = (e: React.PointerEvent, node: BoardNode, mode: 'edge' | 'corner') => {
    if (e.button !== 0) return
    e.stopPropagation()
    e.preventDefault()
    clearMenuTimer()
    setNodeMenu(null)
    resizeDrag.current = {
      id: node.id,
      mode,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origWidth: nodeWidth(node),
      origHeight: nodeHeight(node),
      aspect: node.kind === 'image' ? (imageAspects[node.id] ?? node.width / node.height) : null,
      moved: false,
    }
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  }

  const onResizePointerMove = (e: React.PointerEvent, node: BoardNode) => {
    const drag = resizeDrag.current
    if (!drag || drag.id !== node.id) return
    e.stopPropagation()
    const dx = (e.clientX - drag.startClientX) / zoom
    const dy = (e.clientY - drag.startClientY) / zoom
    if (Math.abs(dx) + Math.abs(dy) > 2) drag.moved = true
    if (!drag.moved) return
    const { minWidth, maxWidth, minHeight, maxHeight } = BOARD_NODE_SIZE_LIMITS
    let width: number
    let height: number
    if (drag.aspect) {
      // Imagem: a proporção manda. Na borda, a largura comanda; no
      // canto, vale o eixo que o usuário puxou mais.
      const aspect = drag.aspect
      const minW = Math.max(minWidth, minHeight * aspect)
      const maxW = Math.min(maxWidth, maxHeight * aspect)
      if (drag.mode === 'edge') {
        width = clampSize(drag.origWidth + dx, minW, maxW)
      } else {
        const scale = Math.max((drag.origWidth + dx) / drag.origWidth, (drag.origHeight + dy) / drag.origHeight)
        width = clampSize(drag.origWidth * scale, minW, maxW)
      }
      height = width / aspect
    } else if (drag.mode === 'edge') {
      width = clampSize(drag.origWidth + dx, minWidth, maxWidth)
      height = drag.origHeight
    } else {
      width = clampSize(drag.origWidth + dx, minWidth, maxWidth)
      height = clampSize(drag.origHeight + dy, minHeight, maxHeight)
    }
    setResizePreview({ id: node.id, width: Math.round(width), height: Math.round(height) })
  }

  const onResizePointerUp = async (e: React.PointerEvent, node: BoardNode) => {
    const drag = resizeDrag.current
    resizeDrag.current = null
    if (!drag || drag.id !== node.id) return
    e.stopPropagation()
    const preview = resizePreview?.id === node.id ? resizePreview : null
    setResizePreview(null)
    if (!drag.moved || !preview) return
    if (preview.width === Math.round(drag.origWidth) && preview.height === Math.round(drag.origHeight)) return
    try {
      const updated = await safeCall(t('board.node.resizeError'), () =>
        window.atlas.boards.resizeNode(node.id, preview.width, preview.height),
      )
      setNodes((prev) => prev.map((n) => (n.id === updated.id ? updated : n)))
      pushUndo({
        kind: 'resizeNode',
        nodeId: node.id,
        from: { width: Math.round(drag.origWidth), height: Math.round(drag.origHeight) },
      })
    } catch {
      // O safeCall já mostrou o toast de erro; a prévia já foi limpa,
      // então o nó volta ao tamanho salvo.
    }
  }

  /** Alças de redimensionar (borda direita + canto) de um nó. */
  const resizeHandles = (node: BoardNode) => {
    if (node.kind === 'card' || linkMode || editingNodeId === node.id) return null
    return (
      <>
        <div
          data-board-resize="edge"
          title={t('board.resizeHandle')}
          aria-label={t('board.resizeHandle')}
          className="absolute -right-[5px] top-0 z-20 h-full w-[10px] cursor-ew-resize touch-none rounded hover:bg-accent/30"
          onPointerDown={(e) => onResizePointerDown(e, node, 'edge')}
          onPointerMove={(e) => onResizePointerMove(e, node)}
          onPointerUp={(e) => void onResizePointerUp(e, node)}
          onPointerCancel={() => {
            resizeDrag.current = null
            setResizePreview(null)
          }}
          onDoubleClick={(e) => e.stopPropagation()}
        />
        <div
          data-board-resize="corner"
          title={t('board.resizeCorner')}
          aria-label={t('board.resizeCorner')}
          className="absolute -bottom-[7px] -right-[7px] z-20 h-4 w-4 cursor-nwse-resize touch-none rounded-full border border-line bg-panel shadow hover:bg-accent/40"
          onPointerDown={(e) => onResizePointerDown(e, node, 'corner')}
          onPointerMove={(e) => onResizePointerMove(e, node)}
          onPointerUp={(e) => void onResizePointerUp(e, node)}
          onPointerCancel={() => {
            resizeDrag.current = null
            setResizePreview(null)
          }}
          onDoubleClick={(e) => e.stopPropagation()}
        />
      </>
    )
  }

  /** Tamanho por botão (1.0.14, item 25): equivalente visível de arrastar a borda/canto. */
  const resizeNodeBy = async (node: BoardNode, factor: number) => {
    const width = Math.round(Math.min(900, Math.max(120, nodeWidth(node) * factor)))
    const height = Math.round(Math.min(900, Math.max(60, nodeHeight(node) * factor)))
    try {
      const updated = await safeCall(t('board.node.resizeError'), () => window.atlas.boards.resizeNode(node.id, width, height))
      setNodes((prev) => prev.map((n) => (n.id === updated.id ? updated : n)))
      pushUndo({ kind: 'resizeNode', nodeId: node.id, from: { width: Math.round(nodeWidth(node)), height: Math.round(nodeHeight(node)) } })
    } catch {
      // O safeCall já mostrou o toast de erro.
    }
  }

  /** Duplo clique no nó (0.6.8): card abre, em branco/texto edita, imagem troca a foto. */
  const onNodeDoubleClick = (node: BoardNode) => {
    clearMenuTimer()
    setNodeMenu(null)
    if (node.kind === 'card') {
      if (node.cardId) onOpenCard(node.cardId)
    } else if (node.kind === 'blank' || node.kind === 'text') {
      startEditing(node)
    } else if (node.kind === 'image') {
      setImagePickerNodeId(node.id)
    }
  }

  const nodePos = (node: BoardNode) =>
    dragPos?.id === node.id ? { x: dragPos.x, y: dragPos.y } : { x: node.x, y: node.y }
  const nodeCenter = (node: BoardNode) => {
    const pos = nodePos(node)
    // Centro pelo tamanho real de cada tipo de nó (0.6.10): a linha da
    // ligação sai do meio do card, do texto, da imagem ou do em branco.
    return { x: pos.x + nodeWidth(node) / 2, y: pos.y + nodeHeight(node) / 2 }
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
      maxX = Math.max(maxX, n.x + nodeWidth(n))
      maxY = Math.max(maxY, n.y + nodeHeight(n))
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
  const menuCard = menuNode?.cardId ? cardById.get(menuNode.cardId) : undefined

  if (loading) {
    return (
      <div className="py-8">
        <LoadingState label={t('board.loading')} lines={3} />
      </div>
    )
  }

  return (
    <div className="flex min-h-0 flex-1 gap-4">
      {confirmDialog}
      {/* Barra lateral: quadros + cards do mundo */}
      <aside className="flex w-64 shrink-0 flex-col gap-3 overflow-y-auto rounded-xl border border-line bg-panel p-4">
        <h2 className="font-serif text-2xl">{t('board.title')}</h2>

        <div className="flex flex-col gap-2 border-b border-line pb-3">
          <h3 className="text-sm font-medium">{t('board.boards')}</h3>
          {boards.length === 0 ? (
            <p className="text-sm text-muted">{t('board.empty')}</p>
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
                    className="rounded px-2 py-1 text-muted opacity-60 hover:bg-raised hover:text-danger focus-visible:opacity-100 group-hover:opacity-100"
                    title={t('board.deleteBoard', { name: b.name })}
                    aria-label={t('board.deleteBoardAria', { name: b.name })}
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
              placeholder={t('board.newNamePlaceholder')}
              aria-label={t('board.newName')}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void createBoard()
              }}
            />
            <button
              className="shrink-0 rounded bg-accent px-3 py-2 text-sm font-medium text-accent-ink disabled:opacity-50"
              disabled={!newBoardName.trim()}
              onClick={() => void createBoard()}
            >
              {t('board.newBoard')}
            </button>
          </div>
        </div>

        <p className="text-xs text-muted">{t('board.hint')}</p>
        {cards.length === 0 ? (
          <p className="text-sm text-muted">{t('board.noCards')}</p>
        ) : (
          <>
            <div className="flex flex-col gap-2">
              <input
                className="rounded bg-raised px-3 py-2 text-sm outline-none"
                value={boardSearch}
                onChange={(e) => setBoardSearch(e.target.value)}
                placeholder={t('board.searchPlaceholder')}
                aria-label={t('board.searchAria')}
              />
              <div className="flex gap-1">
                <select
                  className="min-w-0 flex-1 rounded bg-raised px-2 py-1.5 text-sm outline-none"
                  value={boardTypeFilter}
                  onChange={(e) => setBoardTypeFilter(e.target.value)}
                  aria-label={t('board.typeFilter')}
                >
                  <option value="">{t('board.allTypes')}</option>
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
                  aria-label={t('board.tagFilter')}
                >
                  <option value="">{t('board.allTags')}</option>
                  {tags.map((t) => (
                    <option key={t.tag} value={t.tag}>
                      #{t.tag} ({t.count})
                    </option>
                  ))}
                </select>
              </div>
              <p className="text-xs text-muted" aria-live="polite">
                {t(cards.length === 1 ? 'board.cardsCount.one' : 'board.cardsCount.other', { shown: filteredCards.length, total: cards.length })}
              </p>
            </div>
            {filteredCards.length === 0 ? (
              <p className="text-sm text-muted">{t('board.noMatch')}</p>
            ) : (
              <ul className="flex flex-col gap-1">
                {filteredCards.map((card) => {
                  const inBoard = nodes.some((n) => n.cardId === card.id)
                  return (
                    <li key={card.id}>
                      <CardPickerRow
                        card={card}
                        selected={inBoard}
                        subtitle={`${typeOf(card)?.name ?? t('common.noType')}${inBoard ? ` · ${t('board.inBoard')}` : ''}`}
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.setData('text/atlas-card-id', card.id)
                          e.dataTransfer.effectAllowed = 'copy'
                        }}
                        title={inBoard ? t('board.inBoard') : t('board.addToBoard')}
                        onPick={() => void addNode(card.id)}
                      />
                    </li>
                  )
                })}
              </ul>
            )}
          </>
        )}

        {/* Mídia para arrastar (0.6.8): soltar uma foto num card em branco
            vira imagem; soltar no canvas vazio cria um nó de imagem. */}
        <div className="flex flex-col gap-2 border-t border-line pt-3">
          <h3 className="text-sm font-medium">{t('board.media.title')}</h3>
          {boardImages.length === 0 ? (
            <p className="text-sm text-muted">{t('board.media.empty')}</p>
          ) : (
            <ul className="grid grid-cols-3 gap-1.5">
              {boardImages.map((item) => (
                <li key={item.id}>
                  <img
                    src={mediaUrl(item.filePath)}
                    alt={item.name}
                    title={item.name}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData('text/atlas-media-id', item.id)
                      e.dataTransfer.effectAllowed = 'copy'
                    }}
                    className="h-14 w-full cursor-grab rounded-md object-cover"
                  />
                </li>
              ))}
            </ul>
          )}
        </div>
      </aside>

      {/* Canvas */}
      <section className="flex min-w-0 flex-1 flex-col gap-3" aria-label={t('board.title')}>
        {!board ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 rounded-xl border border-line bg-panel p-6 text-center">
            <h3 className="font-serif text-2xl">{t('board.emptyCanvas.title')}</h3>
            <p className="max-w-md text-sm text-muted">{t('board.emptyCanvas.text')}</p>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-serif text-xl">{board.name}</h3>
              <span className="text-xs text-muted">
                {t(nodes.length === 1 ? 'board.nodes.one' : 'board.nodes.other', { count: nodes.length })} ·{' '}
                {t(edges.length + nodeEdges.length === 1 ? 'board.links.one' : 'board.links.other', { count: edges.length + nodeEdges.length })}
              </span>
              <span className="flex-1" />
              <button
                className="rounded bg-raised px-3 py-1.5 text-sm disabled:opacity-50"
                disabled={undoStack.length === 0}
                onClick={() => void undo()}
                title={t('board.undoTitle')}
              >
                {t('board.undo')}
              </button>
              {/* Card em branco (0.6.8): vira texto com dois cliques ou foto ao receber uma imagem. */}
              <button
                className="rounded bg-raised px-3 py-1.5 text-sm"
                onClick={() => void addBlank()}
                title={t('board.addBlank')}
              >
                + {t('board.addBlank')}
              </button>
              {/* Rótulo + modo Ligar: no modo jogador não há ligar
                  (0.6.58) — nem pelo botão, nem pelos "+". */}
              {!playerMode && (
                <>
                  <input
                    className="w-36 rounded bg-panel px-2 py-1.5 text-sm outline-none"
                    value={linkLabel}
                    onChange={(e) => setLinkLabel(e.target.value)}
                    placeholder={t('board.linkLabelPlaceholder')}
                    aria-label={t('board.linkLabel')}
                    maxLength={200}
                  />
                  <button
                    className={`rounded px-3 py-1.5 text-sm ${linkMode ? 'bg-accent text-accent-ink' : 'bg-raised'}`}
                    onClick={() => {
                      cancelQuickLink()
                      setLinkMode(!linkMode)
                      setLinkFrom(null)
                    }}
                  >
                    {linkMode ? (linkFrom ? t('board.linkingSecond') : t('board.linkingFirst')) : t('board.link')}
                  </button>
                </>
              )}
              <span className="flex items-center gap-1">
                <button className="rounded bg-raised px-2.5 py-1.5 text-sm" onClick={() => zoomAt(1 / 1.2)} aria-label={t('board.zoomOut')}>
                  −
                </button>
                <button
                  className="rounded bg-raised px-2 py-1.5 text-xs"
                  onClick={() => {
                    setPan({ x: 0, y: 0 })
                    setZoom(1)
                  }}
                  title={t('board.resetView')}
                >
                  {Math.round(zoom * 100)}%
                </button>
                <button className="rounded bg-raised px-2.5 py-1.5 text-sm" onClick={() => zoomAt(1.2)} aria-label={t('board.zoomIn')}>
                  +
                </button>
              </span>
            </div>

            {selectedEdgeId && (
              <div className="flex flex-wrap items-center gap-3 rounded-lg border border-line bg-panel px-3 py-2 text-sm">
                <span>
                  {t('board.selectedLink')}
                  {(() => {
                    const edge = edges.find((e) => e.id === selectedEdgeId)
                    if (edge) {
                      const a = cardById.get(edge.sourceCardId)?.title
                      const b = cardById.get(edge.targetCardId)?.title
                      return `: ${a ?? '?'} → ${b ?? '?'}`
                    }
                    const nodeEdge = nodeEdges.find((e) => e.id === selectedEdgeId)
                    if (!nodeEdge) return null
                    const a = nodeDisplayName(nodes.find((n) => n.id === nodeEdge.fromNodeId))
                    const b = nodeDisplayName(nodes.find((n) => n.id === nodeEdge.toNodeId))
                    return `: ${a} → ${b}`
                  })()}
                </span>
                {/* Editar o rótulo da ligação já criada (0.6.11): Enter
                    ou o botão salva; vazio apaga o rótulo; Esc volta. */}
                <input
                  id="board-edge-label-input"
                  className="w-44 rounded bg-raised px-2 py-1.5 text-sm outline-none"
                  value={edgeLabelDraft}
                  onChange={(e) => setEdgeLabelDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      void saveEdgeLabel()
                    }
                    if (e.key === 'Escape') {
                      e.preventDefault()
                      const current =
                        edges.find((x) => x.id === selectedEdgeId) ?? nodeEdges.find((x) => x.id === selectedEdgeId)
                      setEdgeLabelDraft(current?.label ?? '')
                    }
                  }}
                  placeholder={t('board.linkLabelPlaceholder')}
                  aria-label={t('board.editLinkLabel')}
                  maxLength={200}
                />
                <button className="rounded bg-raised px-3 py-1.5 text-sm" onClick={() => void saveEdgeLabel()}>
                  {t('board.saveLinkLabel')}
                </button>
                <button
                  className="rounded bg-raised px-3 py-1.5 text-sm text-danger"
                  onClick={() => {
                    const edge = edges.find((e) => e.id === selectedEdgeId)
                    if (edge) {
                      void removeEdge(edge)
                      return
                    }
                    const nodeEdge = nodeEdges.find((e) => e.id === selectedEdgeId)
                    if (nodeEdge) void removeNodeEdge(nodeEdge)
                  }}
                >
                  {t('board.removeLink')}
                </button>
                <button
                  className="text-sm text-muted hover:text-ink"
                  onClick={() => {
                    setSelectedEdgeId(null)
                    setEdgeLabelDraft('')
                  }}
                >
                  {t('common.close')}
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
              onContextMenu={(e) => {
                // Clique direito cancela o traçado dos "+" (0.6.58).
                if (quickLink) {
                  e.preventDefault()
                  cancelQuickLink()
                }
              }}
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
                const pos = toCanvas(e.clientX, e.clientY)
                if (!pos) return
                const cardId = e.dataTransfer.getData('text/atlas-card-id')
                if (cardId) {
                  void addNode(cardId, { x: pos.x - NODE_W / 2, y: pos.y - NODE_H / 2 })
                  return
                }
                // Soltar uma foto no canvas vazio cria um nó de imagem (0.6.8).
                // Soltar em cima de um card em branco é tratado no próprio nó
                // (e não chega aqui, porque o nó para a propagação).
                const mediaId = e.dataTransfer.getData('text/atlas-media-id')
                if (mediaId) {
                  void addImageAt(mediaId, { x: pos.x - 110, y: pos.y - 80 })
                }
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
                  {[
                    // Ligações de card (relação de verdade) e ligações do
                    // quadro (0.6.10) desenham igual: linha entre os
                    // centros dos nós, rótulo no meio, clique seleciona.
                    ...edges.map((edge) => ({
                      id: edge.id,
                      label: edge.label,
                      a: nodes.find((n) => n.cardId === edge.sourceCardId),
                      b: nodes.find((n) => n.cardId === edge.targetCardId),
                    })),
                    ...nodeEdges.map((edge) => ({
                      id: edge.id,
                      label: edge.label,
                      a: nodes.find((n) => n.id === edge.fromNodeId),
                      b: nodes.find((n) => n.id === edge.toNodeId),
                    })),
                  ].map((edge) => {
                    const a = edge.a
                    const b = edge.b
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
                          data-board-edge="true"
                          className="pointer-events-auto"
                          style={{ cursor: 'pointer' }}
                          onClick={(e) => {
                            e.stopPropagation()
                            setSelectedEdgeId(edge.id)
                            setEdgeLabelDraft(edge.label ?? '')
                          }}
                          onDoubleClick={(e) => {
                            e.stopPropagation()
                            setSelectedEdgeId(edge.id)
                            setEdgeLabelDraft(edge.label ?? '')
                            // A faixa com o campo aparece no próximo
                            // render; foca e seleciona o texto dela.
                            setTimeout(() => {
                              const input = document.getElementById('board-edge-label-input') as HTMLInputElement | null
                              input?.focus()
                              input?.select()
                            }, 0)
                          }}
                        >
                          <title>{edge.label ?? t('board.linkFallback')}</title>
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
                  {/* Traçado da ligação rápida (0.6.58): tracejado do
                      "+" apertado até o cursor — ou grudado no lado
                      mais perto do item alvo sob o mouse. */}
                  {quickLink &&
                    (() => {
                      const from = nodes.find((n) => n.id === quickLink.fromId)
                      if (!from) return null
                      const a = sidePoint(from, quickLink.side)
                      const target = quickLink.targetId
                        ? nodes.find((n) => n.id === quickLink.targetId)
                        : undefined
                      const b = target ? nearestSidePoint(target, quickLink.cursor) : quickLink.cursor
                      return (
                        <g data-quick-link-trace="true" className="pointer-events-none">
                          <line
                            x1={a.x}
                            y1={a.y}
                            x2={b.x}
                            y2={b.y}
                            stroke="#b3541e"
                            strokeWidth={2.5}
                            strokeDasharray="7 6"
                            strokeLinecap="round"
                          />
                          <circle cx={b.x} cy={b.y} r={5} fill="none" stroke="#b3541e" strokeWidth={2} />
                        </g>
                      )
                    })()}
                </svg>

                {/* Nós (0.6.8: card, card em branco, texto e imagem) */}
                {nodes.map((node) => {
                  const pos = nodePos(node)
                  const isLinkFrom = linkFrom === node.id || quickLink?.fromId === node.id
                  const isQuickTarget = quickLink?.targetId === node.id
                  const isDragOver = dragOverNodeId === node.id
                  return (
                    <div
                      key={node.id}
                      data-board-node-id={node.id}
                      data-board-node-kind={node.kind}
                      className={`absolute touch-none ${
                        hoverNodeId === node.id || isLinkFrom || isQuickTarget ? 'z-30' : 'z-10'
                      } ${isLinkFrom || isQuickTarget ? 'outline-2 outline-accent' : ''}`}
                      style={{
                        left: pos.x,
                        top: pos.y,
                        width: nodeWidth(node),
                        cursor: linkMode || quickLink ? 'pointer' : 'grab',
                      }}
                      onMouseEnter={() => setHoverNodeId(node.id)}
                      onMouseLeave={() => setHoverNodeId((prev) => (prev === node.id ? null : prev))}
                      onPointerDown={(e) => onNodePointerDown(e, node)}
                      onPointerMove={(e) => onNodePointerMove(e, node)}
                      onPointerUp={(e) => void onNodePointerUp(e, node)}
                      onDoubleClick={() => onNodeDoubleClick(node)}
                      onDragOver={(e) => {
                        // Só o card em branco aceita foto arrastada (0.6.8).
                        if (node.kind !== 'blank') return
                        if (!e.dataTransfer.types.includes('text/atlas-media-id')) return
                        e.preventDefault()
                        e.dataTransfer.dropEffect = 'copy'
                        setDragOverNodeId(node.id)
                      }}
                      onDragLeave={() => {
                        if (dragOverNodeId === node.id) setDragOverNodeId(null)
                      }}
                      onDrop={(e) => {
                        if (node.kind !== 'blank') return
                        const mediaId = e.dataTransfer.getData('text/atlas-media-id')
                        if (!mediaId) return
                        e.preventDefault()
                        e.stopPropagation()
                        setDragOverNodeId(null)
                        void setNodeImage(node, mediaId)
                      }}
                    >
                      {node.kind === 'card' ? (
                        (() => {
                          const card = node.cardId ? cardById.get(node.cardId) : undefined
                          if (!card) return null
                          const cover = card.coverMediaId ? mediaById.get(card.coverMediaId) : undefined
                          return (
                            <div className="overflow-hidden rounded-xl border border-line bg-panel shadow">
                              <div className="relative h-14 w-full overflow-hidden bg-raised">
                                {cover ? (
                                  <img src={thumbUrl(cover.filePath, 384)} alt="" className="absolute inset-0 h-full w-full object-cover" style={coverStyleOf(card.properties)} draggable={false} loading="lazy" data-card-cover />
                                ) : cardBaseImagePath(typeOf(card)) ? (
                                  <img src={cardBaseImagePath(typeOf(card))!} alt="" data-card-base-image className="absolute inset-0 h-full w-full object-cover" draggable={false} loading="lazy" />
                                ) : (
                                  <span className="flex h-full w-full items-center justify-center font-serif text-3xl text-muted" aria-hidden>
                                    {card.title.trim().charAt(0).toUpperCase() || '?'}
                                  </span>
                                )}
                              </div>
                              <div className="px-2.5 py-2">
                                <span className="block text-[10px] uppercase tracking-wide text-muted">{typeOf(card)?.name ?? t('common.noType')}</span>
                                <span className="block truncate font-serif text-base leading-tight">{card.title}</span>
                              </div>
                            </div>
                          )
                        })()
                      ) : node.kind === 'blank' ? (
                        editingNodeId === node.id ? (
                          textEditor(node)
                        ) : (
                          <div
                            className={`flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed p-3 text-center shadow ${
                              isDragOver ? 'border-accent bg-raised' : 'border-line bg-panel'
                            }`}
                            style={{ minHeight: nodeHeight(node) }}
                          >
                            <p className="text-xs text-muted">{t('board.blank.hint')}</p>
                            {/* No modo Ligar os botões não roubam o clique: o nó inteiro é o alvo da ligação (0.6.10). */}
                            <div className={`flex gap-1.5 ${linkMode ? 'pointer-events-none opacity-60' : ''}`}>
                              <button
                                className="rounded bg-raised px-2.5 py-1.5 text-xs font-medium"
                                onClick={() => startEditing(node)}
                              >
                                {t('board.blank.write')}
                              </button>
                              <button
                                className="rounded bg-raised px-2.5 py-1.5 text-xs font-medium"
                                onClick={() => setImagePickerNodeId(node.id)}
                              >
                                {t('board.blank.addPhoto')}
                              </button>
                            </div>
                          </div>
                        )
                      ) : node.kind === 'text' ? (
                        editingNodeId === node.id ? (
                          textEditor(node)
                        ) : (
                          <div
                            className="whitespace-pre-wrap break-words rounded-xl border border-line bg-panel px-3 py-2 text-sm leading-relaxed shadow"
                            style={{ minHeight: nodeHeight(node) }}
                          >
                            {node.text}
                          </div>
                        )
                      ) : (
                        <div
                          className="overflow-hidden rounded-xl border border-line bg-panel shadow"
                          style={{ height: nodeHeight(node) }}
                        >
                          {(() => {
                            const image = node.mediaId ? mediaById.get(node.mediaId) : undefined
                            return image ? (
                              <img
                                src={mediaUrl(image.filePath)}
                                alt={image.name}
                                className="h-full w-full object-contain"
                                draggable={false}
                                loading="lazy"
                                onLoad={(e) => {
                                  const img = e.currentTarget
                                  if (!img.naturalWidth || !img.naturalHeight) return
                                  const aspect = img.naturalWidth / img.naturalHeight
                                  setImageAspects((prev) =>
                                    Math.abs((prev[node.id] ?? 0) - aspect) < 0.001
                                      ? prev
                                      : { ...prev, [node.id]: aspect },
                                  )
                                }}
                              />
                            ) : (
                              <div className="flex h-full items-center justify-center px-3 text-center text-xs text-muted">
                                {t('board.image.missing')}
                              </div>
                            )
                          })()}
                        </div>
                      )}
                      {resizeHandles(node)}
                      {quickPlusButtons(node)}
                    </div>
                  )
                })}
              </div>

              {/* Minimapa */}
              {minimap && (
                <div
                  data-minimap="true"
                  className="absolute bottom-3 right-3 z-20 h-[120px] w-[180px] cursor-pointer overflow-hidden rounded-lg border border-line bg-panel/90 shadow"
                  title={t('board.minimap')}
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

              <p className="pointer-events-none absolute bottom-2 left-3 z-10 text-xs text-muted">{t('board.footer')}</p>
              {/* Aviso do traçado dos "+" em andamento (0.6.58). */}
              {quickLink && (
                <p className="pointer-events-none absolute left-1/2 top-3 z-20 -translate-x-1/2 whitespace-nowrap rounded-full border border-line bg-panel px-3 py-1 text-xs shadow">
                  {t('board.quickLink.hint')}
                </p>
              )}
            </div>
          </>
        )}
      </section>

      {/* Menu do nó (abre ao clicar num nó do quadro) */}
      {nodeMenu && menuNode && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setNodeMenu(null)} onContextMenu={(e) => e.preventDefault()} />
          <div
            className="fixed z-50 w-56 overflow-hidden rounded-xl border border-line bg-panel shadow-lg"
            style={{
              left: Math.min(nodeMenu.x, window.innerWidth - 232),
              top: Math.min(nodeMenu.y, window.innerHeight - 170),
            }}
            role="menu"
            aria-label={t('board.nodeMenu', {
              title:
                menuNode.kind === 'card'
                  ? menuCard?.title ?? ''
                  : menuNode.kind === 'text'
                    ? menuNode.text?.slice(0, 40) || t('board.text.title')
                    : menuNode.kind === 'image'
                      ? t('board.image.title')
                      : t('board.blank.title'),
            })}
          >
            <p className="truncate border-b border-line px-3 py-2 font-serif text-base">
              {menuNode.kind === 'card'
                ? menuCard?.title ?? ''
                : menuNode.kind === 'text'
                  ? menuNode.text?.slice(0, 40) || t('board.text.title')
                  : menuNode.kind === 'image'
                    ? t('board.image.title')
                    : t('board.blank.title')}
            </p>
            {menuNode.kind === 'card' && menuCard && (
              <button
                className="block w-full px-3 py-2 text-left text-sm hover:bg-raised"
                onClick={() => {
                  setNodeMenu(null)
                  onOpenCard(menuCard.id)
                }}
              >
                {t('board.openCard')}
              </button>
            )}
            {/* Ligar vale para qualquer nó (0.6.10): card, em branco, texto e imagem.
                No modo jogador não há ligar (0.6.58). */}
            {!playerMode && (
              <button
                className="block w-full px-3 py-2 text-left text-sm hover:bg-raised"
                onClick={() => {
                  setNodeMenu(null)
                  cancelQuickLink()
                  setLinkMode(true)
                  setLinkFrom(menuNode.id)
                }}
              >
                {t('board.linkToOther')}
              </button>
            )}
            {(menuNode.kind === 'blank' || menuNode.kind === 'text') && (
              <button
                className="block w-full px-3 py-2 text-left text-sm hover:bg-raised"
                onClick={() => {
                  setNodeMenu(null)
                  startEditing(menuNode)
                }}
              >
                {t('board.text.edit')}
              </button>
            )}
            {(menuNode.kind === 'blank' || menuNode.kind === 'image') && (
              <button
                className="block w-full px-3 py-2 text-left text-sm hover:bg-raised"
                onClick={() => {
                  setNodeMenu(null)
                  setImagePickerNodeId(menuNode.id)
                }}
              >
                {menuNode.kind === 'blank' ? t('board.blank.addPhoto') : t('board.image.changePhoto')}
              </button>
            )}
            {menuNode.kind !== 'card' && !playerMode && (
              <>
                <button className="block w-full px-3 py-2 text-left text-sm hover:bg-raised" data-board-node-bigger onClick={() => { setNodeMenu(null); void resizeNodeBy(menuNode, 1.25) }}>
                  {t('board.nodeBigger')}
                </button>
                <button className="block w-full px-3 py-2 text-left text-sm hover:bg-raised" data-board-node-smaller onClick={() => { setNodeMenu(null); void resizeNodeBy(menuNode, 0.8) }}>
                  {t('board.nodeSmaller')}
                </button>
              </>
            )}
            <button
              className="block w-full px-3 py-2 text-left text-sm text-danger hover:bg-raised"
              onClick={() => {
                setNodeMenu(null)
                void removeNode(menuNode)
              }}
            >
              {t('board.removeFromBoard')}
            </button>
          </div>
        </>
      )}
      {/* Seletor de foto (1.0.8): o mesmo modal de miniaturas de todo o app. */}
      {imagePickerNodeId && (
        <MediaPickerModal
          title={t('board.media.pickTitle')}
          pickable={isStillImage}
          onPick={(item) => {
            const nodeId = imagePickerNodeId
            setImagePickerNodeId(null)
            const node = nodes.find((n) => n.id === nodeId)
            if (node && item) void setNodeImage(node, item.id)
          }}
          onClose={() => setImagePickerNodeId(null)}
        />
      )}
    </div>
  )
}
