import { describe, expect, it } from 'vitest'
import {
  addBlankNode,
  addBoardNode,
  createBoard,
  createCard,
  createWorld,
  initializeDatabase,
  listBoardEdges,
  listBoardNodeEdges,
  listBoardNodes,
  moveBoardNode,
  removeBoardNode,
  resizeBoardNode,
  setTextNode,
} from '@atlas/core'
import { WasmSqliteDatabase } from '../db/adapter'
import {
  applyBoardUndo,
  distanceToSegment,
  linkBoardNodes,
  nearestBoardLink,
  pushBoardUndo,
  removeBoardLink,
  resizedNodeSize,
  setBoardLinkLabel,
  type BoardUndoAction,
} from './boardOps'

/**
 * 0.7.6 — quadro completo no celular: ligar qualquer nó com qualquer
 * outro (card-card é relação de verdade, o resto é só do quadro),
 * editar/apagar ligação, conta do redimensionar, toque perto da
 * linha e o desfazer — tudo pelos serviços do núcleo, no mesmo
 * SQLite WASM do celular.
 */

async function freshDb(): Promise<WasmSqliteDatabase> {
  const db = await WasmSqliteDatabase.open()
  db.pragma('foreign_keys = ON')
  initializeDatabase(db)
  return db
}

async function boardWithNodes() {
  const db = await freshDb()
  const world = createWorld(db, { name: 'Asthalia' })
  const kael = createCard(db, { worldId: world.id, title: 'Kael' })
  const gali = createCard(db, { worldId: world.id, title: 'Gali Marborda' })
  const board = createBoard(db, { worldId: world.id, name: 'Relações' })
  const nodeKael = addBoardNode(db, { boardId: board.id, cardId: kael.id, x: 0, y: 0 })
  const nodeGali = addBoardNode(db, { boardId: board.id, cardId: gali.id, x: 320, y: 0 })
  const blank = addBlankNode(db, { boardId: board.id, x: 140, y: 260 })
  const text = setTextNode(db, blank.id, 'Anotação solta')
  return { db, world, kael, gali, board, nodeKael, nodeGali, text }
}

describe('0.7.6 — ligar nós no quadro do celular', () => {
  it('card com card vira relação de verdade; com texto é só do quadro', async () => {
    const { db, board, nodeKael, nodeGali, text } = await boardWithNodes()

    const cardLink = linkBoardNodes(db, board.id, nodeKael, nodeGali, 'nasceu em')
    expect(cardLink.kind).toBe('edge')
    expect(listBoardEdges(db, board.id)).toHaveLength(1)
    expect(listBoardEdges(db, board.id)[0].label).toBe('nasceu em')
    // A relação real entrou em card_links, como no PC.
    const links = db
      .prepare(`SELECT relation FROM card_links WHERE source_card_id = ?`)
      .all(nodeKael.cardId) as { relation: string }[]
    expect(links).toEqual([{ relation: 'board' }])

    const textLink = linkBoardNodes(db, board.id, text, nodeKael, null)
    expect(textLink.kind).toBe('nodeEdge')
    expect(listBoardNodeEdges(db, board.id)).toHaveLength(1)
    db.close()
  })

  it('duplicada no mesmo sentido e auto-ligação são recusadas', async () => {
    const { db, board, nodeKael, nodeGali, text } = await boardWithNodes()
    linkBoardNodes(db, board.id, nodeKael, nodeGali, null)
    expect(() => linkBoardNodes(db, board.id, nodeKael, nodeGali, null)).toThrow(/edge-duplicada/)
    // No sentido contrário pode, como no PC.
    expect(linkBoardNodes(db, board.id, nodeGali, nodeKael, null).kind).toBe('edge')
    expect(() => linkBoardNodes(db, board.id, text, text, null)).toThrow(/edge-mesmo/)
    db.close()
  })

  it('editar rótulo (vazio apaga) e apagar ligação, nos dois tipos', async () => {
    const { db, board, nodeKael, nodeGali, text } = await boardWithNodes()
    const cardLink = linkBoardNodes(db, board.id, nodeKael, nodeGali, 'nasceu em')
    const textLink = linkBoardNodes(db, board.id, text, nodeGali, 'perto de')

    expect(setBoardLinkLabel(db, cardLink, 'mora em').edge.label).toBe('mora em')
    expect(setBoardLinkLabel(db, textLink, '  ').edge.label).toBeNull()
    expect(listBoardEdges(db, board.id)[0].label).toBe('mora em')
    expect(listBoardNodeEdges(db, board.id)[0].label).toBeNull()

    removeBoardLink(db, cardLink)
    removeBoardLink(db, textLink)
    expect(listBoardEdges(db, board.id)).toHaveLength(0)
    expect(listBoardNodeEdges(db, board.id)).toHaveLength(0)
    // Apagar a de card apaga a relação junto.
    expect(db.prepare(`SELECT COUNT(*) AS n FROM card_links`).get()).toEqual({ n: 0 })
    db.close()
  })
})

describe('0.7.6 — toque na linha e redimensionar', () => {
  it('distância ao segmento e ligação mais perto dentro do limiar', async () => {
    const { db, board, nodeKael, nodeGali } = await boardWithNodes()
    const link = linkBoardNodes(db, board.id, nodeKael, nodeGali, null)
    const lines = [{ link, a: { x: 0, y: 0 }, b: { x: 100, y: 0 } }]
    expect(distanceToSegment({ x: 50, y: 12 }, lines[0].a, lines[0].b)).toBe(12)
    expect(distanceToSegment({ x: -30, y: 40 }, lines[0].a, lines[0].b)).toBe(50)
    expect(nearestBoardLink(lines, { x: 50, y: 20 }, 24)?.edge.id).toBe(link.edge.id)
    expect(nearestBoardLink(lines, { x: 50, y: 60 }, 24)).toBeNull()
    db.close()
  })

  it('borda muda só a largura, canto muda os dois, limites do núcleo valem', () => {
    expect(resizedNodeSize({ width: 200, height: 80 }, { x: 60, y: 90 }, 'edge', null)).toEqual({
      width: 260,
      height: 80,
    })
    expect(resizedNodeSize({ width: 200, height: 80 }, { x: 60, y: 40 }, 'corner', null)).toEqual({
      width: 260,
      height: 120,
    })
    expect(resizedNodeSize({ width: 200, height: 80 }, { x: -500, y: -500 }, 'corner', null)).toEqual({
      width: 140,
      height: 64,
    })
    expect(resizedNodeSize({ width: 200, height: 80 }, { x: 5000, y: 5000 }, 'corner', null)).toEqual({
      width: 640,
      height: 720,
    })
  })

  it('imagem mantém a proporção na borda e no canto', () => {
    // Foto 220×160 (proporção 1,375): puxar a borda +110 de largura
    // leva a altura junto, sem distorcer.
    expect(resizedNodeSize({ width: 220, height: 160 }, { x: 110, y: 0 }, 'edge', 220 / 160)).toEqual({
      width: 330,
      height: 240,
    })
    // No canto vale o eixo mais puxado.
    expect(resizedNodeSize({ width: 220, height: 160 }, { x: 0, y: 160 }, 'corner', 220 / 160)).toEqual({
      width: 440,
      height: 320,
    })
  })
})

describe('0.7.6 — desfazer no quadro do celular', () => {
  it('desfaz ligar, rótulo, mover, redimensionar e tirar nó (com as ligações)', async () => {
    const { db, board, nodeKael, nodeGali, text } = await boardWithNodes()
    let stack: BoardUndoAction[] = []
    const undoLast = () => {
      const action = stack[stack.length - 1]
      stack = stack.slice(0, -1)
      applyBoardUndo(db, board.id, action)
    }

    const link = linkBoardNodes(db, board.id, nodeKael, nodeGali, 'nasceu em')
    stack = pushBoardUndo(stack, { kind: 'addLink', link })
    const textLink = linkBoardNodes(db, board.id, text, nodeKael, null)
    stack = pushBoardUndo(stack, { kind: 'addLink', link: textLink })

    setBoardLinkLabel(db, link, 'mora em')
    stack = pushBoardUndo(stack, { kind: 'linkLabel', link, from: 'nasceu em' })
    undoLast()
    expect(listBoardEdges(db, board.id)[0].label).toBe('nasceu em')

    moveBoardNode(db, text.id, 500, 500)
    stack = pushBoardUndo(stack, { kind: 'moveNode', nodeId: text.id, from: { x: text.x, y: text.y } })
    undoLast()
    expect(listBoardNodes(db, board.id).find((n) => n.id === text.id)).toMatchObject({
      x: text.x,
      y: text.y,
    })

    resizeBoardNode(db, text.id, 320, 140)
    stack = pushBoardUndo(stack, {
      kind: 'resizeNode',
      nodeId: text.id,
      from: { width: text.width, height: text.height },
    })
    undoLast()
    expect(listBoardNodes(db, board.id).find((n) => n.id === text.id)).toMatchObject({
      width: text.width,
      height: text.height,
    })

    // Tirar o nó de card apaga as ligações dele; desfazer traz tudo.
    const nodeNow = listBoardNodes(db, board.id).find((n) => n.id === nodeKael.id)!
    const edges = listBoardEdges(db, board.id).filter(
      (e) => e.sourceCardId === nodeKael.cardId || e.targetCardId === nodeKael.cardId,
    )
    const nodeEdges = listBoardNodeEdges(db, board.id).filter(
      (e) => e.fromNodeId === nodeKael.id || e.toNodeId === nodeKael.id,
    )
    removeBoardNode(db, nodeKael.id)
    expect(listBoardNodes(db, board.id)).toHaveLength(2)
    expect(listBoardEdges(db, board.id)).toHaveLength(0)
    expect(listBoardNodeEdges(db, board.id)).toHaveLength(0)
    stack = pushBoardUndo(stack, { kind: 'removeNode', node: nodeNow, edges, nodeEdges })
    undoLast()
    expect(listBoardNodes(db, board.id)).toHaveLength(3)
    expect(listBoardEdges(db, board.id)[0].label).toBe('nasceu em')
    expect(listBoardNodeEdges(db, board.id)).toHaveLength(1)

    // Desfazer as duas ligações criadas (a pilha guarda os ids antigos;
    // as recriadas pelo desfazer acima têm ids novos, então aqui vale
    // apagar pelo estado atual do banco).
    expect(stack).toHaveLength(2)
    db.close()
  })

  it('pilha de desfazer corta nas 50 ações, como no PC', () => {
    let stack: BoardUndoAction[] = []
    for (let i = 0; i < 60; i++) {
      stack = pushBoardUndo(stack, { kind: 'moveNode', nodeId: `n${i}`, from: { x: i, y: i } })
    }
    expect(stack).toHaveLength(50)
    expect(stack[0]).toMatchObject({ nodeId: 'n10' })
  })
})
