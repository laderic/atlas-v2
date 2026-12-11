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
  searchCards,
  setTextNode,
  updateBoard,
  type Board,
  type BoardNode,
  type Card,
} from '@atlas/core'
import { errorMessage, useApp } from '../lib/appContext'
import { getWorldById } from '../lib/queries'
import { boundsOfNodes, fitBounds, screenToWorld, type ViewPoint } from '../lib/viewport'
import { usePanZoom } from '../lib/usePanZoom'
import { mediaDataUrl } from '../db/atlasDb'
import { mediaFilePath } from '../lib/queries'
import { Cover, Sheet, SheetAction } from '../components/ui'
import { ImagePickerSheet } from '../components/ImagePicker'

/**
 * Quadros no celular (0.7.3): lista de quadros do mundo e o canvas em
 * tela cheia — arrastar move a vista, pinça dá zoom, arrastar um item
 * move ele (salvando pelo núcleo), tocar num card abre o card, segurar
 * um item abre o menu dele (tirar do quadro). Criação leve: puxar um
 * card existente, card em branco e texto solto. Ligar nós e
 * redimensionar continuam no PC nesta fase.
 *
 * Gestos desambiguados na 0.7.4 (reporte do laderic: o texto solto
 * parecia tentar abrir a interface e escrever ao mesmo tempo):
 * arrastar move e nunca abre nada ao soltar; só toque parado e curto
 * abre o editor/card; segurar abre o menu. A máquina mora em
 * `usePanZoom.ts` + `gesture.ts`.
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
function NodeImage({ mediaId }: { mediaId: string | null }) {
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
  return url ? <img className="board-node-img" src={url} alt="" draggable={false} /> : null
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

  const nodePosition = useCallback(
    (node: BoardNode): ViewPoint =>
      drag && drag.nodeId === node.id
        ? { x: node.x + drag.dx, y: node.y + drag.dy }
        : { x: node.x, y: node.y },
    [drag],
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

  const { transform, transformRef, setTransform, handlers } = usePanZoom({
    minScale: 0.08,
    maxScale: 2.5,
    onDragStart: (_screen, target) => {
      const el = (target as HTMLElement | null)?.closest?.('[data-node-id]')
      const nodeId = el?.getAttribute('data-node-id')
      const node = nodeId ? nodes.find((n) => n.id === nodeId) : undefined
      dragNodeRef.current = node ?? null
      return Boolean(node)
    },
    onDragMove: (delta) => {
      const node = dragNodeRef.current
      if (node) setDrag({ nodeId: node.id, dx: delta.x, dy: delta.y })
    },
    onDragEnd: (moved) => {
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
        openNode(node)
        return
      }
      if (current && current.nodeId === node.id) {
        try {
          moveBoardNode(db, node.id, Math.round(node.x + current.dx), Math.round(node.y + current.dy))
          changed()
        } catch (err) {
          showToast(errorMessage(locale, err))
        }
      }
    },
    onDragCancel: () => {
      dragNodeRef.current = null
      setDrag(null)
    },
    onLongPress: () => {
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

  const fitAll = useCallback(() => {
    if (!viewSize) return
    const bounds = boundsOfNodes(nodes)
    if (!bounds) {
      setTransform({ scale: 1, tx: viewSize.width / 2, ty: viewSize.height / 2 })
      return
    }
    setTransform(fitBounds(bounds, viewSize.width, viewSize.height, 32, 1))
  }, [nodes, setTransform, viewSize])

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
      addBoardNode(db, { boardId, cardId: card.id, x: spot.x, y: spot.y })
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
      addBlankNode(db, { boardId, x: spot.x, y: spot.y })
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
    try {
      removeBoardNode(db, node.id)
      setConfirmRemove(null)
      setMenuNode(null)
      setEditNode(null)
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
    return { x: pos.x + node.width / 2, y: pos.y + node.height / 2 }
  }
  const nodeById = new Map(nodes.map((n) => [n.id, n]))
  const lines: { key: string; a: ViewPoint; b: ViewPoint; label: string | null }[] = []
  for (const edge of edges) {
    const source = nodeByCardId.get(edge.sourceCardId)
    const target = nodeByCardId.get(edge.targetCardId)
    if (source && target) {
      lines.push({ key: `e-${edge.id}`, a: nodeCenter(source), b: nodeCenter(target), label: edge.label })
    }
  }
  for (const edge of nodeEdges) {
    const from = nodeById.get(edge.fromNodeId)
    const to = nodeById.get(edge.toNodeId)
    if (from && to) {
      lines.push({ key: `n-${edge.id}`, a: nodeCenter(from), b: nodeCenter(to), label: edge.label })
    }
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
          aria-label={t('mobile.board.fit')}
          onClick={fitAll}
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

      <div ref={containerRef} className="canvas-viewport" {...handlers}>
        <div
          className="canvas-world"
          style={{
            transform: `translate(${transform.tx}px, ${transform.ty}px) scale(${transform.scale})`,
          }}
        >
          <svg className="board-edges" aria-hidden="true">
            {lines.map((line) => (
              <line key={line.key} x1={line.a.x} y1={line.a.y} x2={line.b.x} y2={line.b.y} />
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
            const card = node.cardId ? cardById.get(node.cardId) : undefined
            return (
              <div
                key={node.id}
                data-node-id={node.id}
                className={`board-node board-node--${node.kind}${drag?.nodeId === node.id ? ' board-node--dragging' : ''}`}
                style={{ left: pos.x, top: pos.y, width: node.width, minHeight: node.height }}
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
                  <NodeImage mediaId={node.mediaId} />
                ) : (
                  <span className="board-node-blank">{t('mobile.board.blankNode')}</span>
                )}
              </div>
            )
          })}
        </div>
        {nodes.length === 0 ? <p className="canvas-empty">{t('mobile.board.emptyHint')}</p> : null}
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
          onClose={() => setPhotoOpen(false)}
          onPick={(media) => {
            try {
              const spot = centerSpot(240, 180)
              addImageNode(db, { boardId, x: spot.x, y: spot.y, mediaId: media.id })
              setPhotoOpen(false)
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
          <SheetAction
            icon="🗑"
            label={t('mobile.board.removeNode')}
            hint={t('mobile.board.removeNodeMessage')}
            danger
            onClick={() => setConfirmRemove(menuNode)}
          />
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
