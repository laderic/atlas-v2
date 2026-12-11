import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  addBlankNode,
  addBoardNode,
  addImageNode,
  createBoard,
  listBoardEdges,
  listBoardNodeEdges,
  listBoardNodes,
  listBoards,
  listCards,
  listCardTypes,
  moveBoardNode,
  removeBoard,
  removeBoardNode,
  resizeBoardNode,
  searchCards,
  setImageNode,
  setTextNode,
  updateBoard,
  type Board,
  type BoardNode,
  type Card,
} from '@atlas/core'
import { errorMessage, useApp } from '../lib/appContext'
import { getWorldById } from '../lib/queries'
import { boundsOfNodes, fitBounds, screenToWorld, zoomAt, type ViewPoint } from '../lib/viewport'
import { usePanZoom } from '../lib/usePanZoom'
import {
  applyBoardUndo,
  linkBoardNodes,
  nearestBoardLink,
  pushBoardUndo,
  removeBoardLink,
  resizedNodeSize,
  setBoardLinkLabel,
  type BoardLine,
  type BoardLink,
  type BoardUndoAction,
  type ResizeMode,
} from '../lib/boardOps'
import { mediaDataUrl } from '../db/atlasDb'
import { mediaFilePath } from '../lib/queries'
import { Cover, Sheet, SheetAction } from '../components/ui'
import { ImagePickerSheet } from '../components/ImagePicker'

/**
 * Quadros no celular (0.7.3): lista de quadros do mundo e o canvas em
 * tela cheia — arrastar move a vista, pinça dá zoom, arrastar um item
 * move ele (salvando pelo núcleo), tocar num card abre o card, segurar
 * um item abre o menu dele. Criação leve: puxar um card existente,
 * card em branco, texto solto e foto (0.7.5).
 *
 * Gestos desambiguados na 0.7.4 (reporte do laderic: o texto solto
 * parecia tentar abrir a interface e escrever ao mesmo tempo):
 * arrastar move e nunca abre nada ao soltar; só toque parado e curto
 * abre o editor/card; segurar abre o menu. A máquina mora em
 * `usePanZoom.ts` + `gesture.ts`.
 *
 * 0.7.6 — quadro completo, igual ao PC (pedido do laderic: "não tem
 * as ligações do quadro, faça todas as coisas do quadro"): modo Ligar
 * (qualquer nó com qualquer outro, rótulo ao criar), tocar numa
 * ligação para editar o rótulo ou apagar, redimensionar texto/foto/
 * em branco arrastando borda/canto, botão Desfazer (mesma pilha do
 * Ctrl+Z), colocar/trocar foto de um item, minimapa e botões de
 * zoom. A lógica que não é tela mora em `boardOps.ts`.
 */

export function BoardsScreen({ worldId }: { worldId: string }) {
  const { db, t, locale, navigate, rev, changed, showToast } = useApp()
  const world = useMemo(() => getWorldById(db, worldId), [db, worldId, rev])
  const boards = useMemo(() => listBoards(db, worldId), [db, worldId, rev])
  const nodeCounts = useMemo(() => {
    const counts = new Map<string, number>()
    for (const board of boards) counts.set(board.id, listBoardNodes(db, board.id).length)
    return counts
  }, [db, boards, rev])
  const [newOpen, setNewOpen] = useState(false)
  const [newName, setNewName] = useState('')
  const [menuBoard, setMenuBoard] = useState<Board | null>(null)
  const [renameName, setRenameName] = useState('')
  const [confirmDelete, setConfirmDelete] = useState<Board | null>(null)

  const doCreate = () => {
    const name = newName.trim()
    if (!name) return
    try {
      const board = createBoard(db, { worldId, name })
      setNewOpen(false)
      setNewName('')
      changed()
      navigate({ name: 'board', worldId, boardId: board.id })
    } catch (err) {
      showToast(errorMessage(locale, err))
    }
  }

  return (
    <div className="screen">
      <header className="app-header">
        <div>
          <h1 className="app-title">{t('mobile.boards.title')}</h1>
          {world ? <p className="app-subtitle">{world.name}</p> : null}
        </div>
        <button
          type="button"
          className="icon-btn"
          aria-label={t('common.back')}
          onClick={() => navigate({ name: 'world', worldId })}
        >
          ←
        </button>
      </header>

      {boards.length === 0 ? (
        <p className="empty-note">{t('mobile.boards.empty')}</p>
      ) : (
        <div className="card-list">
          {boards.map((board) => (
            <div key={board.id} className="card-row board-row">
              <button
                type="button"
                className="board-row-main"
                onClick={() => navigate({ name: 'board', worldId, boardId: board.id })}
              >
                <span className="thumb" aria-hidden="true">
                  ▦
                </span>
                <span className="card-row-main">
                  <span className="card-row-title">{board.name}</span>
                  <span className="card-row-sub">
                    {t(
                      (nodeCounts.get(board.id) ?? 0) === 1
                        ? 'mobile.boards.nodesCount.one'
                        : 'mobile.boards.nodesCount.other',
                      { count: nodeCounts.get(board.id) ?? 0 },
                    )}
                  </span>
                </span>
                <span className="card-row-chevron" aria-hidden="true">
                  ›
                </span>
              </button>
              <button
                type="button"
                className="icon-btn icon-btn--ghost"
                aria-label={t('mobile.nav.more')}
                onClick={() => {
                  setMenuBoard(board)
                  setRenameName(board.name)
                }}
              >
                ⋯
              </button>
            </div>
          ))}
        </div>
      )}

      <button
        type="button"
        className="fab"
        aria-label={t('mobile.boards.newBoard')}
        onClick={() => setNewOpen(true)}
      >
        +
      </button>

      {newOpen ? (
        <Sheet title={t('mobile.boards.newBoard')} onClose={() => setNewOpen(false)}>
          <label className="field">
            <span className="field-label">{t('mobile.boards.boardName')}</span>
            <input
              className="text-input"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              autoFocus
              enterKeyHint="done"
              onKeyDown={(e) => {
                if (e.key === 'Enter') doCreate()
              }}
            />
          </label>
          <div className="btn-stack">
            <button type="button" className="btn" disabled={!newName.trim()} onClick={doCreate}>
              {t('common.create')}
            </button>
          </div>
        </Sheet>
      ) : null}

      {menuBoard ? (
        <Sheet title={menuBoard.name} onClose={() => setMenuBoard(null)}>
          <label className="field">
            <span className="field-label">{t('mobile.boards.rename')}</span>
            <input
              className="text-input"
              value={renameName}
              onChange={(e) => setRenameName(e.target.value)}
              enterKeyHint="done"
            />
          </label>
          <div className="btn-stack">
            <button
              type="button"
              className="btn"
              disabled={!renameName.trim() || renameName.trim() === menuBoard.name}
              onClick={() => {
                try {
                  updateBoard(db, menuBoard.id, { name: renameName.trim() })
                  setMenuBoard(null)
                  changed()
                } catch (err) {
                  showToast(errorMessage(locale, err))
                }
              }}
            >
              {t('common.save')}
            </button>
            <button
              type="button"
              className="btn btn--danger-soft"
              onClick={() => {
                setConfirmDelete(menuBoard)
                setMenuBoard(null)
              }}
            >
              {t('common.delete')}
            </button>
          </div>
        </Sheet>
      ) : null}

      {confirmDelete ? (
        <Sheet
          title={t('mobile.boards.deleteTitle', { name: confirmDelete.name })}
          onClose={() => setConfirmDelete(null)}
        >
          <p className="sheet-text">{t('mobile.boards.deleteMessage')}</p>
          <div className="btn-stack">
            <button
              type="button"
              className="btn btn--danger"
              onClick={() => {
                removeBoard(db, confirmDelete.id)
                setConfirmDelete(null)
                changed()
              }}
            >
              {t('common.delete')}
            </button>
            <button type="button" className="btn btn--soft" onClick={() => setConfirmDelete(null)}>
              {t('common.cancel')}
            </button>
          </div>
        </Sheet>
      ) : null}
    </div>
  )
}

/** Imagem de um nó de foto do quadro (mídia do mundo). */
function NodeImage({
  mediaId,
  onAspect,
}: {
  mediaId: string | null
  /** Proporção real da foto (largura/altura), para redimensionar sem distorcer. */
  onAspect?: (aspect: number) => void
}) {
  const { db } = useApp()
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    const path = mediaFilePath(db, mediaId)
    if (!path) {
      setUrl(null)
      return
    }
    void mediaDataUrl(path).then((dataUrl) => {
      if (alive) setUrl(dataUrl)
    })
    return () => {
      alive = false
    }
  }, [db, mediaId])
  return url ? (
    <img
      className="board-node-img"
      src={url}
      alt=""
      draggable={false}
      onLoad={(e) => {
        const img = e.currentTarget
        if (img.naturalWidth > 0 && img.naturalHeight > 0) {
          onAspect?.(img.naturalWidth / img.naturalHeight)
        }
      }}
    />
  ) : null
}

export function BoardScreen({ worldId, boardId }: { worldId: string; boardId: string }) {
  const { db, t, locale, navigate, rev, changed, showToast } = useApp()
  const board = useMemo(
    () => listBoards(db, worldId).find((b) => b.id === boardId) ?? null,
    [db, worldId, boardId, rev],
  )
  const nodes = useMemo(() => listBoardNodes(db, boardId), [db, boardId, rev])
  const edges = useMemo(() => listBoardEdges(db, boardId), [db, boardId, rev])
  const nodeEdges = useMemo(() => listBoardNodeEdges(db, boardId), [db, boardId, rev])
  const cards = useMemo(() => listCards(db, worldId), [db, worldId, rev])
  const types = useMemo(() => listCardTypes(db, worldId), [db, worldId, rev])
  const cardById = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards])
  const typeName = useMemo(() => new Map(types.map((ty) => [ty.id, ty.name])), [types])
  const nodeByCardId = useMemo(() => {
    const map = new Map<string, BoardNode>()
    for (const node of nodes) if (node.cardId) map.set(node.cardId, node)
    return map
  }, [nodes])

  const containerRef = useRef<HTMLDivElement>(null)
  const [viewSize, setViewSize] = useState<{ width: number; height: number } | null>(null)
  const fittedRef = useRef(false)
  const [drag, setDragState] = useState<{ nodeId: string; dx: number; dy: number } | null>(null)
  const dragRef = useRef<{ nodeId: string; dx: number; dy: number } | null>(null)
  const setDrag = (next: { nodeId: string; dx: number; dy: number } | null) => {
    dragRef.current = next
    setDragState(next)
  }
  const dragNodeRef = useRef<BoardNode | null>(null)
  const [addOpen, setAddOpen] = useState(false)
  const [addMode, setAddMode] = useState<'menu' | 'card' | 'text'>('menu')
  const [cardQuery, setCardQuery] = useState('')
  const [textDraft, setTextDraft] = useState('')
  const [editNode, setEditNode] = useState<BoardNode | null>(null)
  const [editText, setEditText] = useState('')
  const [menuNode, setMenuNode] = useState<BoardNode | null>(null)
  const [confirmRemove, setConfirmRemove] = useState<BoardNode | null>(null)
  const [photoOpen, setPhotoOpen] = useState(false)
  // Foto nova no quadro ou foto de um item que já está nele (0.7.6).
  const [photoForNodeId, setPhotoForNodeId] = useState<string | null>(null)
  // Modo Ligar (0.7.6): primeiro extremo escolhido + rótulo da próxima.
  const [linkMode, setLinkMode] = useState(false)
  const [linkFromId, setLinkFromId] = useState<string | null>(null)
  const [linkLabel, setLinkLabel] = useState('')
  // Ligação tocada (editar rótulo / apagar).
  const [selectedLink, setSelectedLink] = useState<BoardLink | null>(null)
  const [labelDraft, setLabelDraft] = useState('')
  const [confirmRemoveLink, setConfirmRemoveLink] = useState(false)
  // Redimensionar (0.7.6): item selecionado com alças + prévia do arrasto.
  const [resizeNodeId, setResizeNodeId] = useState<string | null>(null)
  const [resizePreview, setResizePreview] = useState<{
    id: string
    width: number
    height: number
  } | null>(null)
  const resizePreviewRef = useRef<{ id: string; width: number; height: number } | null>(null)
  const resizeDragRef = useRef<{
    node: BoardNode
    mode: ResizeMode
    orig: { width: number; height: number }
  } | null>(null)
  const [imageAspects, setImageAspects] = useState<Record<string, number>>({})
  // Desfazer (0.7.6): mesma pilha de inversos do Ctrl+Z do PC.
  const [undoStack, setUndoStack] = useState<BoardUndoAction[]>([])
  const pushUndo = useCallback((action: BoardUndoAction) => {
    setUndoStack((prev) => pushBoardUndo(prev, action))
  }, [])
  // Linhas atuais para o toque selecionar a ligação (ref porque o
  // gesto lê sem depender de renderização).
  const linesRef = useRef<BoardLine[]>([])

  const nodePosition = useCallback(
    (node: BoardNode): ViewPoint =>
      drag && drag.nodeId === node.id
        ? { x: node.x + drag.dx, y: node.y + drag.dy }
        : { x: node.x, y: node.y },
    [drag],
  )

  /** Tamanho atual do nó (prévia do redimensionar, se houver). */
  const nodeSize = useCallback(
    (node: BoardNode): { width: number; height: number } =>
      resizePreview?.id === node.id
        ? { width: resizePreview.width, height: resizePreview.height }
        : { width: node.width, height: node.height },
    [resizePreview],
  )

  const nodeName = useCallback(
    (node: BoardNode | undefined): string => {
      if (!node) return '?'
      if (node.kind === 'card') {
        return (node.cardId ? cardById.get(node.cardId)?.title : undefined) ?? '?'
      }
      if (node.kind === 'text') return node.text?.slice(0, 40) || t('mobile.board.textNode')
      if (node.kind === 'image') return t('mobile.board.imageNode')
      return t('mobile.board.blankNode')
    },
    [cardById, t],
  )

  const openNode = useCallback(
    (node: BoardNode) => {
      if (node.kind === 'card' && node.cardId) {
        navigate({ name: 'card', worldId, cardId: node.cardId })
      } else if (node.kind === 'blank' || node.kind === 'text') {
        setEditNode(node)
        setEditText(node.text ?? '')
      } else {
        setMenuNode(node)
      }
    },
    [navigate, worldId],
  )

  /** Toque curto num nó: no modo Ligar escolhe os extremos; fora, abre. */
  const tapNode = useCallback(
    (node: BoardNode) => {
      if (resizeNodeId) {
        // Redimensionando: tocar em qualquer item só termina o modo.
        setResizeNodeId(null)
        return
      }
      if (!linkMode) {
        openNode(node)
        return
      }
      if (!linkFromId) {
        setLinkFromId(node.id)
        return
      }
      if (linkFromId === node.id) return
      const from = nodes.find((n) => n.id === linkFromId)
      if (!from) {
        setLinkFromId(null)
        return
      }
      try {
        const link = linkBoardNodes(db, boardId, from, node, linkLabel.trim() || null)
        pushUndo({ kind: 'addLink', link })
        setLinkFromId(null)
        changed()
        showToast(t('mobile.board.linkCreated'))
      } catch (err) {
        // Duplicada no mesmo sentido etc.: o primeiro extremo fica
        // escolhido para tentar outro destino, como no PC.
        showToast(errorMessage(locale, err))
      }
    },
    [resizeNodeId, linkMode, linkFromId, linkLabel, nodes, db, boardId, pushUndo, changed, showToast, t, locale, openNode],
  )

  const { transform, transformRef, setTransform, handlers } = usePanZoom({
    minScale: 0.08,
    maxScale: 2.5,
    onTap: (screen) => {
      // Toque curto no fundo: sai do redimensionar, limpa o primeiro
      // extremo do Ligar ou seleciona a ligação tocada (0.7.6).
      // Arrastar a vista e pinça nunca chegam aqui (máquina 0.7.4).
      if (resizeNodeId) {
        setResizeNodeId(null)
        return
      }
      if (linkMode) {
        setLinkFromId(null)
        return
      }
      const point = screenToWorld(transformRef.current, screen)
      const link = nearestBoardLink(linesRef.current, point, 28 / transformRef.current.scale)
      if (link) {
        setSelectedLink(link)
        setLabelDraft(link.edge.label ?? '')
      }
    },
    onDragStart: (_screen, target) => {
      const el = target as HTMLElement | null
      // Alça de redimensionar tem prioridade sobre arrastar o nó.
      const handle = el?.closest?.('[data-resize-mode]')
      const handleNodeEl = handle?.closest?.('[data-node-id]')
      const handleNodeId = handleNodeEl?.getAttribute('data-node-id')
      const handleNode = handleNodeId ? nodes.find((n) => n.id === handleNodeId) : undefined
      if (handle && handleNode && handleNode.kind !== 'card') {
        resizeDragRef.current = {
          node: handleNode,
          mode: (handle.getAttribute('data-resize-mode') as ResizeMode) ?? 'corner',
          orig: { width: handleNode.width, height: handleNode.height },
        }
        dragNodeRef.current = null
        return true
      }
      resizeDragRef.current = null
      const nodeEl = el?.closest?.('[data-node-id]')
      const nodeId = nodeEl?.getAttribute('data-node-id')
      const node = nodeId ? nodes.find((n) => n.id === nodeId) : undefined
      dragNodeRef.current = node ?? null
      return Boolean(node)
    },
    onDragMove: (delta) => {
      const resize = resizeDragRef.current
      if (resize) {
        const aspect =
          resize.node.kind === 'image'
            ? (imageAspects[resize.node.id] ?? resize.orig.width / resize.orig.height)
            : null
        const size = resizedNodeSize(resize.orig, delta, resize.mode, aspect)
        const preview = { id: resize.node.id, ...size }
        resizePreviewRef.current = preview
        setResizePreview(preview)
        return
      }
      const node = dragNodeRef.current
      if (node) setDrag({ nodeId: node.id, dx: delta.x, dy: delta.y })
    },
    onDragEnd: (moved) => {
      const resize = resizeDragRef.current
      if (resize) {
        const preview = resizePreviewRef.current
        resizeDragRef.current = null
        resizePreviewRef.current = null
        setResizePreview(null)
        if (!moved || !preview) return
        if (preview.width === resize.orig.width && preview.height === resize.orig.height) return
        try {
          resizeBoardNode(db, resize.node.id, preview.width, preview.height)
          pushUndo({ kind: 'resizeNode', nodeId: resize.node.id, from: resize.orig })
          changed()
        } catch (err) {
          showToast(errorMessage(locale, err))
        }
        return
      }
      const node = dragNodeRef.current
      // O deslocamento final vem do último preview (ref, sem depender
      // de renderização entre o último movimento e soltar o dedo).
      // Ler ANTES de limpar: limpar primeiro apagava o deslocamento e
      // o nó voltava para o lugar ao soltar (bug da 0.7.3).
      const current = dragRef.current
      dragNodeRef.current = null
      setDrag(null)
      if (!node) return
      if (!moved) {
        tapNode(node)
        return
      }
      if (current && current.nodeId === node.id) {
        try {
          moveBoardNode(db, node.id, Math.round(node.x + current.dx), Math.round(node.y + current.dy))
          pushUndo({ kind: 'moveNode', nodeId: node.id, from: { x: node.x, y: node.y } })
          changed()
        } catch (err) {
          showToast(errorMessage(locale, err))
        }
      }
    },
    onDragCancel: () => {
      dragNodeRef.current = null
      resizeDragRef.current = null
      resizePreviewRef.current = null
      setResizePreview(null)
      setDrag(null)
    },
    onLongPress: () => {
      if (linkMode || resizeNodeId) return
      const node = dragNodeRef.current
      if (node) setMenuNode(node)
    },
  })

  // Mede a tela e enquadra o quadro na primeira abertura.
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const measure = () => {
      const rect = el.getBoundingClientRect()
      if (rect.width > 0 && rect.height > 0) {
        setViewSize({ width: rect.width, height: rect.height })
      }
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const fitAll = useCallback(
    (padding = 32) => {
      if (!viewSize) return
      const bounds = boundsOfNodes(nodes)
      if (!bounds) {
        setTransform({ scale: 1, tx: viewSize.width / 2, ty: viewSize.height / 2 })
        return
      }
      setTransform(fitBounds(bounds, viewSize.width, viewSize.height, padding, 1))
    },
    [nodes, setTransform, viewSize],
  )

  useEffect(() => {
    if (viewSize && !fittedRef.current) {
      fittedRef.current = true
      fitAll()
    }
  }, [viewSize, fitAll])

  /** Centro da vista em coordenadas do quadro, com cascata para não empilhar. */
  const centerSpot = (width: number, height: number): ViewPoint => {
    const size = viewSize ?? { width: 360, height: 560 }
    const center = screenToWorld(transformRef.current, {
      x: size.width / 2,
      y: size.height / 2,
    })
    const cascade = (nodes.length % 5) * 28
    return {
      x: Math.round(center.x - width / 2 + cascade),
      y: Math.round(center.y - height / 2 + cascade),
    }
  }

  const addCard = (card: Card) => {
    try {
      const spot = centerSpot(160, 116)
      const existing = nodeByCardId.get(card.id)
      const node = addBoardNode(db, { boardId, cardId: card.id, x: spot.x, y: spot.y })
      // Puxar de novo um card que já está no quadro move o nó dele
      // (núcleo); desfazer devolve a posição ou tira o nó novo.
      if (existing) {
        pushUndo({ kind: 'moveNode', nodeId: node.id, from: { x: existing.x, y: existing.y } })
      } else {
        pushUndo({ kind: 'addNode', nodeId: node.id, cardId: card.id })
      }
      setAddOpen(false)
      setCardQuery('')
      changed()
    } catch (err) {
      showToast(errorMessage(locale, err))
    }
  }

  const addBlank = () => {
    try {
      const spot = centerSpot(200, 100)
      const node = addBlankNode(db, { boardId, x: spot.x, y: spot.y })
      pushUndo({ kind: 'addNode', nodeId: node.id, cardId: null })
      setAddOpen(false)
      changed()
    } catch (err) {
      showToast(errorMessage(locale, err))
    }
  }

  const addText = () => {
    const text = textDraft.trim()
    if (!text) return
    try {
      const spot = centerSpot(200, 80)
      const node = addBlankNode(db, { boardId, x: spot.x, y: spot.y })
      setTextNode(db, node.id, text)
      pushUndo({ kind: 'addNode', nodeId: node.id, cardId: null })
      setAddOpen(false)
      setTextDraft('')
      changed()
    } catch (err) {
      showToast(errorMessage(locale, err))
    }
  }

  const saveEditText = () => {
    if (!editNode) return
    try {
      setTextNode(db, editNode.id, editText)
      setEditNode(null)
      changed()
    } catch (err) {
      showToast(errorMessage(locale, err))
    }
  }

  const removeNode = (node: BoardNode) => {
    // Guarda as ligações do nó para o Desfazer recriá-las com os
    // rótulos — as de card (relações) e as do quadro, como no PC.
    const cardEdges = edges.filter(
      (e) => node.cardId && (e.sourceCardId === node.cardId || e.targetCardId === node.cardId),
    )
    const ownNodeEdges = nodeEdges.filter((e) => e.fromNodeId === node.id || e.toNodeId === node.id)
    try {
      removeBoardNode(db, node.id)
      pushUndo({ kind: 'removeNode', node, edges: cardEdges, nodeEdges: ownNodeEdges })
      if (linkFromId === node.id) setLinkFromId(null)
      if (resizeNodeId === node.id) setResizeNodeId(null)
      setConfirmRemove(null)
      setMenuNode(null)
      setEditNode(null)
      changed()
    } catch (err) {
      showToast(errorMessage(locale, err))
    }
  }

  /** Desfaz a última ação do quadro (botão Desfazer, 0.7.6). */
  const undo = () => {
    const action = undoStack[undoStack.length - 1]
    if (!action) return
    setUndoStack((prev) => prev.slice(0, -1))
    try {
      applyBoardUndo(db, boardId, action)
      setSelectedLink(null)
      setResizeNodeId(null)
      changed()
    } catch (err) {
      showToast(errorMessage(locale, err))
    }
  }

  /** Salva o rótulo editado da ligação selecionada (vazio apaga). */
  const saveLinkLabel = () => {
    if (!selectedLink) return
    const label = labelDraft.trim() || null
    if (selectedLink.edge.label === label) {
      setSelectedLink(null)
      return
    }
    try {
      const updated = setBoardLinkLabel(db, selectedLink, label)
      pushUndo({ kind: 'linkLabel', link: selectedLink, from: selectedLink.edge.label })
      // Salvar fecha a folha (senão o próximo toque cai nela).
      setSelectedLink(null)
      setLabelDraft('')
      changed()
    } catch (err) {
      showToast(errorMessage(locale, err))
    }
  }

  const removeLink = () => {
    if (!selectedLink) return
    try {
      removeBoardLink(db, selectedLink)
      pushUndo({ kind: 'removeLink', link: selectedLink })
      setConfirmRemoveLink(false)
      setSelectedLink(null)
      changed()
    } catch (err) {
      showToast(errorMessage(locale, err))
    }
  }

  const addCandidates = useMemo(() => {
    const base = cardQuery.trim() ? searchCards(db, worldId, cardQuery) : cards
    return base.slice(0, 60)
  }, [db, worldId, cardQuery, cards])

  if (!board) {
    return (
      <div className="screen">
        <p className="empty-note">{t('mobile.boards.empty')}</p>
        <button
          type="button"
          className="btn btn--soft"
          onClick={() => navigate({ name: 'boards', worldId })}
        >
          {t('common.back')}
        </button>
      </div>
    )
  }

  const nodeCenter = (node: BoardNode): ViewPoint => {
    const pos = nodePosition(node)
    const size = nodeSize(node)
    return { x: pos.x + size.width / 2, y: pos.y + size.height / 2 }
  }
  const nodeById = new Map(nodes.map((n) => [n.id, n]))
  const lines: (BoardLine & { key: string; label: string | null })[] = []
  for (const edge of edges) {
    const source = nodeByCardId.get(edge.sourceCardId)
    const target = nodeByCardId.get(edge.targetCardId)
    if (source && target) {
      lines.push({
        key: `e-${edge.id}`,
        link: { kind: 'edge', edge },
        a: nodeCenter(source),
        b: nodeCenter(target),
        label: edge.label,
      })
    }
  }
  for (const edge of nodeEdges) {
    const from = nodeById.get(edge.fromNodeId)
    const to = nodeById.get(edge.toNodeId)
    if (from && to) {
      lines.push({
        key: `n-${edge.id}`,
        link: { kind: 'nodeEdge', edge },
        a: nodeCenter(from),
        b: nodeCenter(to),
        label: edge.label,
      })
    }
  }
  linesRef.current = lines

  /** Nomes dos dois extremos da ligação selecionada, para a folha. */
  const selectedLinkNames = ((): { from: string; to: string } | null => {
    if (!selectedLink) return null
    if (selectedLink.kind === 'edge') {
      return {
        from: nodeName(nodeByCardId.get(selectedLink.edge.sourceCardId)),
        to: nodeName(nodeByCardId.get(selectedLink.edge.targetCardId)),
      }
    }
    return {
      from: nodeName(nodeById.get(selectedLink.edge.fromNodeId)),
      to: nodeName(nodeById.get(selectedLink.edge.toNodeId)),
    }
  })()

  const linkFromNode = linkFromId ? nodeById.get(linkFromId) : undefined

  // Minimapa (0.7.6, como no PC): nós e retângulo da vista; tocar
  // centraliza a vista ali.
  const minimap = ((): {
    scale: number
    minX: number
    minY: number
    width: number
    height: number
  } | null => {
    const bounds = boundsOfNodes(nodes)
    if (!bounds || !viewSize) return null
    const viewA = screenToWorld(transform, { x: 0, y: 0 })
    const viewB = screenToWorld(transform, { x: viewSize.width, y: viewSize.height })
    const minX = Math.min(bounds.minX, viewA.x)
    const minY = Math.min(bounds.minY, viewA.y)
    const maxX = Math.max(bounds.maxX, viewB.x)
    const maxY = Math.max(bounds.maxY, viewB.y)
    const width = 104
    const height = 76
    const scale = Math.min(width / Math.max(1, maxX - minX), height / Math.max(1, maxY - minY))
    return { scale, minX, minY, width, height }
  })()

  const centerOnWorld = (point: ViewPoint) => {
    if (!viewSize) return
    const scale = transformRef.current.scale
    setTransform({
      scale,
      tx: viewSize.width / 2 - point.x * scale,
      ty: viewSize.height / 2 - point.y * scale,
    })
  }

  const menuCard = menuNode?.cardId ? cardById.get(menuNode.cardId) : undefined

  return (
    <div className="canvas-screen">
      <div className="canvas-bar">
        <button
          type="button"
          className="icon-btn"
          aria-label={t('common.back')}
          onClick={() => navigate({ name: 'boards', worldId })}
        >
          ←
        </button>
        <h1 className="canvas-title">{board.name}</h1>
        <button
          type="button"
          className="icon-btn"
          aria-label={t('mobile.board.undo')}
          disabled={undoStack.length === 0}
          onClick={undo}
        >
          ↩
        </button>
        <button
          type="button"
          className={`icon-btn${linkMode ? ' icon-btn--accent' : ''}`}
          aria-label={t('mobile.board.link')}
          aria-pressed={linkMode}
          onClick={() => {
            setLinkMode((prev) => !prev)
            setLinkFromId(null)
            setResizeNodeId(null)
          }}
        >
          ⛓
        </button>
        <button
          type="button"
          className="icon-btn"
          aria-label={t('mobile.board.fit')}
          onClick={() => fitAll()}
        >
          ⌖
        </button>
        <button
          type="button"
          className="icon-btn icon-btn--accent"
          aria-label={t('mobile.board.add')}
          onClick={() => {
            setAddMode('menu')
            setAddOpen(true)
          }}
        >
          +
        </button>
      </div>

      {linkMode ? (
        <div className="board-mode-bar">
          <p className="board-mode-text">
            {linkFromNode
              ? t('mobile.board.linkSecond', { name: nodeName(linkFromNode) })
              : t('mobile.board.linkFirst')}
          </p>
          <input
            className="text-input board-mode-input"
            value={linkLabel}
            onChange={(e) => setLinkLabel(e.target.value)}
            placeholder={t('mobile.board.linkLabelPlaceholder')}
            aria-label={t('mobile.board.linkLabel')}
            enterKeyHint="done"
          />
          <button
            type="button"
            className="btn btn--soft btn--small"
            onClick={() => {
              setLinkMode(false)
              setLinkFromId(null)
            }}
          >
            {t('mobile.board.linkCancel')}
          </button>
        </div>
      ) : resizeNodeId ? (
        <div className="board-mode-bar">
          <p className="board-mode-text">{t('mobile.board.resizeHint')}</p>
          <button
            type="button"
            className="btn btn--soft btn--small"
            onClick={() => setResizeNodeId(null)}
          >
            {t('common.cancel')}
          </button>
        </div>
      ) : null}

      <div ref={containerRef} className="canvas-viewport" {...handlers}>
        <div
          className="canvas-world"
          style={{
            transform: `translate(${transform.tx}px, ${transform.ty}px) scale(${transform.scale})`,
          }}
        >
          <svg className="board-edges" aria-hidden="true">
            {lines.map((line) => (
              <line
                key={line.key}
                x1={line.a.x}
                y1={line.a.y}
                x2={line.b.x}
                y2={line.b.y}
                className={
                  selectedLink && selectedLink.edge.id === line.link.edge.id
                    ? 'board-edge--selected'
                    : undefined
                }
              />
            ))}
          </svg>
          {lines
            .filter((line) => line.label)
            .map((line) => (
              <span
                key={`label-${line.key}`}
                className="board-edge-label"
                style={{
                  left: (line.a.x + line.b.x) / 2,
                  top: (line.a.y + line.b.y) / 2,
                  transform: `translate(-50%, -50%) scale(${1 / transform.scale})`,
                }}
              >
                {line.label}
              </span>
            ))}
          {nodes.map((node) => {
            const pos = nodePosition(node)
            const size = nodeSize(node)
            const card = node.cardId ? cardById.get(node.cardId) : undefined
            const isLinkFrom = linkMode && linkFromId === node.id
            const isResizing = resizeNodeId === node.id
            // Alça grande para o dedo, com tamanho de tela constante:
            // em coordenadas do quadro ela cresce quando o zoom afasta.
            const handleSize = 44 / transform.scale
            return (
              <div
                key={node.id}
                data-node-id={node.id}
                className={`board-node board-node--${node.kind}${drag?.nodeId === node.id ? ' board-node--dragging' : ''}${isLinkFrom ? ' board-node--link-from' : ''}${isResizing ? ' board-node--resizing' : ''}`}
                style={{
                  left: pos.x,
                  top: pos.y,
                  width: size.width,
                  minHeight: size.height,
                  ...(node.kind === 'image' ? { height: size.height } : {}),
                }}
                role="button"
                aria-label={
                  node.kind === 'card' && card
                    ? t('mobile.board.openCard', { name: card.title })
                    : node.kind === 'blank'
                      ? t('mobile.board.blankNode')
                      : (node.text ?? undefined)
                }
              >
                {node.kind === 'card' && card ? (
                  <>
                    <Cover db={db} mediaId={card.coverMediaId} title={card.title} variant="thumb" />
                    <span className="board-node-main">
                      <span className="board-node-title">{card.title}</span>
                      {card.typeId && typeName.get(card.typeId) ? (
                        <span className="board-node-sub">{typeName.get(card.typeId)}</span>
                      ) : null}
                    </span>
                  </>
                ) : node.kind === 'text' ? (
                  <span className="board-node-text">{node.text}</span>
                ) : node.kind === 'image' ? (
                  <NodeImage
                    mediaId={node.mediaId}
                    onAspect={(aspect) =>
                      setImageAspects((prev) =>
                        prev[node.id] === aspect ? prev : { ...prev, [node.id]: aspect },
                      )
                    }
                  />
                ) : (
                  <span className="board-node-blank">{t('mobile.board.blankNode')}</span>
                )}
                {isResizing ? (
                  <>
                    <div
                      data-resize-mode="edge"
                      className="board-resize-handle board-resize-handle--edge"
                      style={{
                        width: handleSize,
                        height: handleSize,
                        right: -handleSize / 2,
                        top: `calc(50% - ${handleSize / 2}px)`,
                      }}
                      aria-label={t('mobile.board.resize')}
                    />
                    <div
                      data-resize-mode="corner"
                      className="board-resize-handle board-resize-handle--corner"
                      style={{
                        width: handleSize,
                        height: handleSize,
                        right: -handleSize / 2,
                        bottom: -handleSize / 2,
                      }}
                      aria-label={t('mobile.board.resize')}
                    />
                  </>
                ) : null}
              </div>
            )
          })}
        </div>
        {nodes.length === 0 ? <p className="canvas-empty">{t('mobile.board.emptyHint')}</p> : null}
        {minimap && viewSize ? (
          <div
            className="board-minimap"
            style={{ width: minimap.width, height: minimap.height }}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect()
              centerOnWorld({
                x: (e.clientX - rect.left) / minimap.scale + minimap.minX,
                y: (e.clientY - rect.top) / minimap.scale + minimap.minY,
              })
            }}
          >
            {nodes.map((node) => {
              const pos = nodePosition(node)
              const size = nodeSize(node)
              return (
                <span
                  key={node.id}
                  className="board-minimap-node"
                  style={{
                    left: (pos.x - minimap.minX) * minimap.scale,
                    top: (pos.y - minimap.minY) * minimap.scale,
                    width: Math.max(3, size.width * minimap.scale),
                    height: Math.max(3, size.height * minimap.scale),
                  }}
                />
              )
            })}
            <span
              className="board-minimap-view"
              style={{
                left: (screenToWorld(transform, { x: 0, y: 0 }).x - minimap.minX) * minimap.scale,
                top: (screenToWorld(transform, { x: 0, y: 0 }).y - minimap.minY) * minimap.scale,
                width: (viewSize.width / transform.scale) * minimap.scale,
                height: (viewSize.height / transform.scale) * minimap.scale,
              }}
            />
          </div>
        ) : null}
        <div className="board-zoom" onPointerDown={(e) => e.stopPropagation()}>
          <button
            type="button"
            className="icon-btn"
            aria-label="+"
            onClick={() => {
              if (!viewSize) return
              setTransform(
                zoomAt(
                  transformRef.current,
                  { x: viewSize.width / 2, y: viewSize.height / 2 },
                  transformRef.current.scale * 1.25,
                  0.08,
                  2.5,
                ),
              )
            }}
          >
            +
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label="−"
            onClick={() => {
              if (!viewSize) return
              setTransform(
                zoomAt(
                  transformRef.current,
                  { x: viewSize.width / 2, y: viewSize.height / 2 },
                  transformRef.current.scale / 1.25,
                  0.08,
                  2.5,
                ),
              )
            }}
          >
            −
          </button>
        </div>
      </div>
      <p className="canvas-hint">{t('mobile.board.hint')}</p>

      {addOpen ? (
        <Sheet title={t('mobile.board.add')} onClose={() => setAddOpen(false)}>
          {addMode === 'menu' ? (
            <>
              <SheetAction
                icon="▤"
                label={t('mobile.board.addCard')}
                hint={t('mobile.board.addCardHint')}
                onClick={() => setAddMode('card')}
              />
              <SheetAction
                icon="✎"
                label={t('mobile.board.addText')}
                hint={t('mobile.board.addTextHint')}
                onClick={() => setAddMode('text')}
              />
              <SheetAction
                icon="🖼"
                label={t('mobile.board.addPhoto')}
                hint={t('mobile.board.addPhotoHint')}
                onClick={() => {
                  setAddOpen(false)
                  setPhotoOpen(true)
                }}
              />
              <SheetAction
                icon="▢"
                label={t('mobile.board.addBlank')}
                hint={t('mobile.board.addBlankHint')}
                onClick={addBlank}
              />
            </>
          ) : addMode === 'card' ? (
            <>
              <label className="search-box" style={{ marginTop: 0 }}>
                <span aria-hidden="true">⌕</span>
                <input
                  value={cardQuery}
                  onChange={(e) => setCardQuery(e.target.value)}
                  placeholder={t('mobile.board.searchCard')}
                  type="search"
                  autoFocus
                  enterKeyHint="search"
                />
              </label>
              {addCandidates.length === 0 ? (
                <p className="empty-note">{t('mobile.board.noCardsToAdd')}</p>
              ) : (
                <div className="sheet-card-list">
                  {addCandidates.map((card) => (
                    <button
                      key={card.id}
                      type="button"
                      className="sheet-card-row"
                      onClick={() => addCard(card)}
                    >
                      <Cover db={db} mediaId={card.coverMediaId} title={card.title} variant="thumb" />
                      <span className="card-row-main">
                        <span className="card-row-title">{card.title}</span>
                        <span className="card-row-sub">
                          {card.typeId ? (typeName.get(card.typeId) ?? '') : ''}
                          {nodeByCardId.has(card.id) ? ` · ${t('mobile.board.alreadyHere')}` : ''}
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </>
          ) : (
            <>
              <label className="field">
                <span className="field-label">{t('mobile.board.addText')}</span>
                <textarea
                  className="text-area"
                  value={textDraft}
                  onChange={(e) => setTextDraft(e.target.value)}
                  placeholder={t('mobile.board.textPlaceholder')}
                  autoFocus
                  rows={4}
                />
              </label>
              <div className="btn-stack">
                <button type="button" className="btn" disabled={!textDraft.trim()} onClick={addText}>
                  {t('common.create')}
                </button>
              </div>
            </>
          )}
        </Sheet>
      ) : null}

      {photoOpen ? (
        <ImagePickerSheet
          worldId={worldId}
          title={t('mobile.board.addPhoto')}
          onClose={() => {
            setPhotoOpen(false)
            setPhotoForNodeId(null)
          }}
          onPick={(media) => {
            try {
              if (photoForNodeId) {
                // Colocar/trocar a foto de um card em branco ou de uma
                // foto que já está no quadro, como no PC.
                setImageNode(db, photoForNodeId, media.id)
              } else {
                const spot = centerSpot(240, 180)
                const node = addImageNode(db, {
                  boardId,
                  x: spot.x,
                  y: spot.y,
                  mediaId: media.id,
                })
                pushUndo({ kind: 'addNode', nodeId: node.id, cardId: null })
              }
              setPhotoOpen(false)
              setPhotoForNodeId(null)
              changed()
            } catch (err) {
              showToast(errorMessage(locale, err))
            }
          }}
        />
      ) : null}

      {editNode ? (
        <Sheet title={t('mobile.board.editText')} onClose={() => setEditNode(null)}>
          <label className="field">
            <textarea
              className="text-area"
              value={editText}
              onChange={(e) => setEditText(e.target.value)}
              placeholder={t('mobile.board.textPlaceholder')}
              autoFocus
              rows={5}
            />
          </label>
          <div className="btn-stack">
            <button type="button" className="btn" onClick={saveEditText}>
              {t('common.save')}
            </button>
            <button
              type="button"
              className="btn btn--soft"
              onClick={() => setEditNode(null)}
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              className="btn btn--danger-soft"
              onClick={() => setConfirmRemove(editNode)}
            >
              {t('mobile.board.removeNode')}
            </button>
          </div>
        </Sheet>
      ) : null}

      {menuNode ? (
        <Sheet
          title={
            menuCard?.title ??
            (menuNode.kind === 'blank' ? t('mobile.board.blankNode') : (menuNode.text ?? board.name))
          }
          onClose={() => setMenuNode(null)}
        >
          {menuNode.kind === 'image' ? (
            <div className="sheet-image">
              <NodeImage mediaId={menuNode.mediaId} />
            </div>
          ) : null}
          {menuCard ? (
            <SheetAction
              icon="▤"
              label={t('mobile.board.openCard', { name: menuCard.title })}
              onClick={() => {
                setMenuNode(null)
                navigate({ name: 'card', worldId, cardId: menuCard.id })
              }}
            />
          ) : null}
          {menuNode.kind === 'blank' || menuNode.kind === 'text' ? (
            <SheetAction
              icon="✎"
              label={t('mobile.board.editTextAction')}
              onClick={() => {
                setEditNode(menuNode)
                setEditText(menuNode.text ?? '')
                setMenuNode(null)
              }}
            />
          ) : null}
          {menuNode.kind === 'blank' || menuNode.kind === 'image' ? (
            <SheetAction
              icon="🖼"
              label={
                menuNode.kind === 'image'
                  ? t('mobile.board.changePhoto')
                  : t('mobile.board.putPhoto')
              }
              onClick={() => {
                setPhotoForNodeId(menuNode.id)
                setMenuNode(null)
                setPhotoOpen(true)
              }}
            />
          ) : null}
          <SheetAction
            icon="⛓"
            label={t('mobile.board.linkToOther')}
            onClick={() => {
              setLinkMode(true)
              setLinkFromId(menuNode.id)
              setResizeNodeId(null)
              setMenuNode(null)
            }}
          />
          {menuNode.kind !== 'card' ? (
            <SheetAction
              icon="⤡"
              label={t('mobile.board.resize')}
              hint={t('mobile.board.resizeHint')}
              onClick={() => {
                setResizeNodeId(menuNode.id)
                setLinkMode(false)
                setLinkFromId(null)
                setMenuNode(null)
                // Enquadra para as alças nascerem dentro da tela
                // (item na borda de baixo escondia o canto atrás da dica).
                fitAll(120)
              }}
            />
          ) : null}
          <SheetAction
            icon="🗑"
            label={t('mobile.board.removeNode')}
            hint={t('mobile.board.removeNodeMessage')}
            danger
            onClick={() => setConfirmRemove(menuNode)}
          />
        </Sheet>
      ) : null}

      {selectedLink && selectedLinkNames ? (
        <Sheet title={t('mobile.board.linkTitle')} onClose={() => setSelectedLink(null)}>
          <p className="sheet-text">
            {t('mobile.board.linkBetween', {
              from: selectedLinkNames.from,
              to: selectedLinkNames.to,
            })}
          </p>
          <label className="field">
            <span className="field-label">{t('mobile.board.linkLabel')}</span>
            <input
              className="text-input"
              value={labelDraft}
              onChange={(e) => setLabelDraft(e.target.value)}
              placeholder={t('mobile.board.linkLabelPlaceholder')}
              enterKeyHint="done"
              onKeyDown={(e) => {
                if (e.key === 'Enter') saveLinkLabel()
              }}
            />
          </label>
          <div className="btn-stack">
            <button type="button" className="btn" onClick={saveLinkLabel}>
              {t('mobile.board.saveLabel')}
            </button>
            <button
              type="button"
              className="btn btn--danger-soft"
              onClick={() => setConfirmRemoveLink(true)}
            >
              {t('mobile.board.removeLink')}
            </button>
            <button
              type="button"
              className="btn btn--soft"
              onClick={() => setSelectedLink(null)}
            >
              {t('common.cancel')}
            </button>
          </div>
        </Sheet>
      ) : null}

      {confirmRemoveLink ? (
        <Sheet title={t('mobile.board.removeLink')} onClose={() => setConfirmRemoveLink(false)}>
          <p className="sheet-text">{t('mobile.board.removeLinkMessage')}</p>
          <div className="btn-stack">
            <button type="button" className="btn btn--danger" onClick={removeLink}>
              {t('mobile.board.removeLink')}
            </button>
            <button
              type="button"
              className="btn btn--soft"
              onClick={() => setConfirmRemoveLink(false)}
            >
              {t('common.cancel')}
            </button>
          </div>
        </Sheet>
      ) : null}

      {confirmRemove ? (
        <Sheet title={t('mobile.board.removeNode')} onClose={() => setConfirmRemove(null)}>
          <p className="sheet-text">{t('mobile.board.removeNodeMessage')}</p>
          <div className="btn-stack">
            <button type="button" className="btn btn--danger" onClick={() => removeNode(confirmRemove)}>
              {t('mobile.board.removeNode')}
            </button>
            <button type="button" className="btn btn--soft" onClick={() => setConfirmRemove(null)}>
              {t('common.cancel')}
            </button>
          </div>
        </Sheet>
      ) : null}
    </div>
  )
}
