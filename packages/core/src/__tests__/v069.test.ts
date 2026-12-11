import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

/**
 * 0.6.9 — bug do botão "Colocar foto" do card em branco (reportado pelo
 * laderic testando a 0.6.8): apertar o botão não fazia nada.
 *
 * Causa: o `onNodePointerDown` retornava cedo para cliques em
 * botão/textarea dentro do nó, mas SEM `stopPropagation` — o evento
 * subia até o container do canvas, cujo `onCanvasPointerDown` chamava
 * `setPointerCapture` para o pan do fundo. Com o ponteiro capturado
 * pelo container, o `click` seguinte era redirecionado para ele e o
 * `onClick` do botão nunca disparava. A sonda empacotada da 0.6.8 não
 * pegou porque clicava com `el.click()` sintético, que não passa pela
 * captura de ponteiro — a sonda da 0.6.9 clica com a sequência real de
 * mouse (CDP Input.dispatchMouseEvent nas coordenadas do botão).
 *
 * Estes testes travam a correção na fonte: os dois lados do guarda
 * (nó e canvas) e a linha clicável da aresta, que tinha o mesmo
 * problema.
 */

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const boardView = readFileSync(
  join(ROOT, 'apps/desktop/src/renderer/src/components/BoardView.tsx'),
  'utf8',
)

/** Corpo de um handler, do nome até o próximo handler de mesmo nível. */
function handlerBody(name: string): string {
  const start = boardView.indexOf(`const ${name} =`)
  expect(start, `handler ${name} existe`).toBeGreaterThanOrEqual(0)
  const rest = boardView.slice(start)
  const next = rest.indexOf('\n  const on', 10)
  return next === -1 ? rest : rest.slice(0, next)
}

describe('0.6.9 — clique em botão dentro do nó não é roubado pelo pan', () => {
  it('existe um seletor único de elementos interativos do canvas', () => {
    expect(boardView).toContain(
      "const INTERACTIVE_SELECTOR = 'button, textarea, input, select, a, [data-board-edge], [data-board-resize]'",
    )
  })

  it('onNodePointerDown para a propagação ao clicar num elemento interativo', () => {
    const body = handlerBody('onNodePointerDown')
    const guard = body.indexOf('closest(INTERACTIVE_SELECTOR)')
    expect(guard).toBeGreaterThanOrEqual(0)
    // O stopPropagation vem logo depois do guarda, antes do arrastar.
    const after = body.slice(guard)
    expect(after).toContain('e.stopPropagation()')
    expect(after.indexOf('e.stopPropagation()')).toBeLessThan(after.indexOf('nodeDrag.current ='))
  })

  it('onCanvasPointerDown ignora o botão esquerdo sobre elemento interativo', () => {
    const body = handlerBody('onCanvasPointerDown')
    const guard = body.indexOf("e.button === 0 && (e.target as HTMLElement).closest(INTERACTIVE_SELECTOR)")
    expect(guard).toBeGreaterThanOrEqual(0)
    // O guarda vem antes de capturar o ponteiro para o pan.
    expect(guard).toBeLessThan(body.indexOf('setPointerCapture'))
  })

  it('a linha clicável da aresta está marcada como interativa', () => {
    expect(boardView).toContain('data-board-edge="true"')
  })
})
