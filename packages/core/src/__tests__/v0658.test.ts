import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { translate } from '@atlas/core/locales'

/**
 * 0.6.58 — ligação rápida pelos "+" no quadro (canvas livre), do
 * pedido do laderic com a imagem de referência: passar o mouse sobre
 * um card mostra botõezinhos "+" nos quatro lados; clicar num "+"
 * arma o traçado tracejado seguindo o mouse e clicar em outro item
 * completa a ligação (arrastar do "+" e soltar também liga). Esc ou
 * clique no vazio cancela, ligação que já existe não duplica e no
 * modo jogador não há "+" nem Ligar. A ligação criada é a mesma do
 * modo Ligar (card com card é relação de verdade) — o gesto em si é
 * provado na sonda do app empacotado com mouse de verdade; aqui ficam
 * as amarras de fonte, textos pt/en, tutorial e versão.
 */

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')

function readSource(...parts: string[]): string {
  return readFileSync(join(ROOT, ...parts), 'utf8').replace(/\r\n/g, '\n')
}

const boardView = readSource('apps', 'desktop', 'src', 'renderer', 'src', 'components', 'BoardView.tsx')

describe('0.6.58 — ligação rápida pelos "+" no quadro', () => {
  it('os "+" aparecem nos quatro lados ao passar o mouse', () => {
    expect(boardView).toContain("const QUICK_SIDES: QuickSide[] = ['top', 'bottom', 'left', 'right']")
    expect(boardView).toContain('data-board-quick-link={side}')
    expect(boardView).toContain('onMouseEnter={() => setHoverNodeId(node.id)}')
    expect(boardView).toContain('hoverNodeId === node.id')
  })

  it('clicar no "+" arma o traçado e clicar em outro item completa; arrastar também liga', () => {
    // Clique arma (armed), arrasto solta sobre o alvo.
    expect(boardView).toContain('armed: true')
    expect(boardView).toContain('completeQuickLink(node)')
    expect(boardView).toContain('data-quick-link-trace')
    expect(boardView).toContain('strokeDasharray="7 6"')
    // O tracejado gruda no lado mais perto do item alvo.
    expect(boardView).toContain('nearestSidePoint(target, quickLink.cursor)')
  })

  it('Esc e clique no vazio cancelam o traçado', () => {
    expect(boardView).toContain("if (e.key === 'Escape') cancelQuickLink()")
    expect(boardView).toContain('quickLink?.armed && drag && !drag.moved')
  })

  it('a ligação criada é a mesma do modo Ligar, sem duplicar a que já existe', () => {
    // Um caminho só de criação para os dois gestos.
    expect(boardView).toContain('const createLink = async')
    expect(boardView).toContain('window.atlas.boards.addEdge')
    expect(boardView).toContain('window.atlas.boards.addNodeEdge')
    expect(boardView).toContain('createLink(fromNode, node, false)')
    // Pelos "+", duplicada em qualquer sentido seleciona a existente e avisa.
    expect(boardView).toContain('createLink(fromNode, toNode, true)')
    expect(boardView).toContain("showToast(t('board.quickLink.exists'))")
    // Ctrl+Z continua desfazendo a ligação criada.
    expect(boardView).toContain("pushUndo({ kind: 'addEdge', edgeId: edge.id })")
    expect(boardView).toContain("pushUndo({ kind: 'addNodeEdge', edgeId: edge.id })")
  })

  it('modo jogador é só leitura: sem "+" e sem botão Ligar', () => {
    expect(boardView).toContain('usePlayerMode()')
    expect(boardView).toContain('if (playerMode || linkMode')
    expect(boardView).toContain('{!playerMode && (')
  })

  it('textos da ligação rápida em pt e en', () => {
    expect(translate('pt-BR', 'board.quickLink.fromHere')).toContain('Ligar a partir daqui')
    expect(translate('en', 'board.quickLink.fromHere')).toContain('Link from here')
    expect(translate('pt-BR', 'board.quickLink.hint')).toContain('Esc')
    expect(translate('en', 'board.quickLink.hint')).toContain('Esc')
    expect(translate('pt-BR', 'board.quickLink.exists')).toContain('já estão ligados')
    expect(translate('en', 'board.quickLink.exists')).toContain('already linked')
    expect(translate('pt-BR', 'board.hint')).toContain('"+"')
    expect(translate('en', 'board.hint')).toContain('"+"')
  })

  it('tutorial do quadro explica os "+"', () => {
    expect(translate('pt-BR', 'tutorial.step.11.text')).toContain('"+"')
    expect(translate('pt-BR', 'tutorial.step.11.text')).toContain('Esc cancela')
    expect(translate('en', 'tutorial.step.11.text')).toContain('"+"')
    expect(translate('en', 'tutorial.step.11.text')).toContain('Esc cancels')
  })

  it('versão raiz 1.0.17', () => {
    const pkg = JSON.parse(readSource('package.json'))
    const lock = JSON.parse(readSource('package-lock.json'))
    expect(pkg.version).toBe('1.0.42')
    expect(lock.version).toBe('1.0.42')
    expect(lock.packages[''].version).toBe('1.0.42')
  })
})
