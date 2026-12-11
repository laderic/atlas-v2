import { describe, expect, it } from 'vitest'
import {
  armGhostClickGuard,
  classifyRelease,
  dragAnchor,
  dragDeltaFromAnchor,
  exceedsDragThreshold,
  isGhostClick,
  DRAG_THRESHOLD_PX,
  LONG_PRESS_MS,
  TAP_MAX_MS,
} from './gesture'

describe('gestos do quadro (0.7.4): arrastar move, toque curto abre, segurar é menu', () => {
  it('limiar: tremida de dedo não vira arrasto, movimento de verdade vira', () => {
    const start = { x: 100, y: 200 }
    expect(exceedsDragThreshold(start, { x: 100 + DRAG_THRESHOLD_PX, y: 200 })).toBe(false)
    expect(exceedsDragThreshold(start, { x: 104, y: 207 })).toBe(false)
    expect(exceedsDragThreshold(start, { x: 100 + DRAG_THRESHOLD_PX + 1, y: 200 })).toBe(true)
    expect(exceedsDragThreshold(start, { x: 100, y: 200 - 30 })).toBe(true)
  })

  it('toque parado e curto abre o editor (tap), uma vez só', () => {
    expect(classifyRelease({ moved: false, longPressed: false, durationMs: 120 })).toBe('tap')
    expect(classifyRelease({ moved: false, longPressed: false, durationMs: TAP_MAX_MS })).toBe(
      'tap',
    )
  })

  it('arrastou: move o nó e NUNCA abre editor/card ao soltar', () => {
    expect(classifyRelease({ moved: true, longPressed: false, durationMs: 120 })).toBe('drag')
    expect(classifyRelease({ moved: true, longPressed: false, durationMs: 3000 })).toBe('drag')
  })

  it('segurou até o menu abrir: soltar não abre mais nada', () => {
    expect(
      classifyRelease({ moved: false, longPressed: true, durationMs: LONG_PRESS_MS + 200 }),
    ).toBe('long-press')
    // Mesmo se o dedo escorregar depois do menu aberto.
    expect(classifyRelease({ moved: true, longPressed: true, durationMs: 900 })).toBe(
      'long-press',
    )
  })

  it('faixa morta: segurou mais que toque curto e menos que segurar = nada', () => {
    expect(classifyRelease({ moved: false, longPressed: false, durationMs: TAP_MAX_MS + 1 })).toBe(
      'none',
    )
    expect(classifyRelease({ moved: false, longPressed: false, durationMs: LONG_PRESS_MS - 1 })).toBe(
      'none',
    )
  })

  it('gesto cancelado não faz nada', () => {
    expect(
      classifyRelease({ moved: false, longPressed: false, durationMs: 100, cancelled: true }),
    ).toBe('none')
    expect(
      classifyRelease({ moved: true, longPressed: false, durationMs: 100, cancelled: true }),
    ).toBe('none')
  })

  it('arrasto conta do ponto em que cruzou o limiar, sem pulo inicial', () => {
    const anchor = { x: 112, y: 200 }
    // No instante em que cruza o limiar, o deslocamento é zero.
    expect(dragDeltaFromAnchor(anchor, anchor, 1)).toEqual({ x: 0, y: 0 })
    expect(dragDeltaFromAnchor(anchor, { x: 162, y: 180 }, 1)).toEqual({ x: 50, y: -20 })
    // Com zoom afastado, o mesmo movimento de tela anda mais no mundo,
    // mas continua sem salto: parte do zero na âncora.
    expect(dragDeltaFromAnchor(anchor, { x: 122, y: 200 }, 0.25)).toEqual({ x: 40, y: 0 })
  })

  it('âncora interpolada: arrasto rápido com poucas amostras não fica para trás', () => {
    const start = { x: 100, y: 200 }
    // Primeira amostra já longe (dedo rápido): a âncora fica a um
    // limiar do início, na direção do movimento — o excesso conta.
    const anchor = dragAnchor(start, { x: 190, y: 200 })
    expect(anchor).toEqual({ x: 100 + DRAG_THRESHOLD_PX, y: 200 })
    expect(dragDeltaFromAnchor(anchor, { x: 190, y: 200 }, 1)).toEqual({
      x: 90 - DRAG_THRESHOLD_PX,
      y: 0,
    })
    // Na diagonal, a âncora fica sobre a linha início→ponto.
    const diag = dragAnchor(start, { x: 130, y: 240 })
    expect(Math.hypot(diag.x - start.x, diag.y - start.y)).toBeCloseTo(DRAG_THRESHOLD_PX)
    expect(dragAnchor(start, start)).toEqual(start)
  })

  it('clique fantasma: o clique logo após soltar, no mesmo lugar, é engolido', () => {
    const guard = armGhostClickGuard({ x: 180, y: 640 }, 1000)
    // O clique sintético que o navegador dispara ao soltar o dedo —
    // é ele que caía na folha do editor recém-aberta.
    expect(isGhostClick(guard, { x: 180, y: 640 }, 1010)).toBe(true)
    expect(isGhostClick(guard, { x: 186, y: 633 }, 1100)).toBe(true)
  })

  it('toque de verdade depois do gesto passa: outro lugar ou depois da janela', () => {
    const guard = armGhostClickGuard({ x: 180, y: 640 }, 1000)
    // Botão + no topo da tela, longe de onde o dedo soltou.
    expect(isGhostClick(guard, { x: 350, y: 60 }, 1100)).toBe(false)
    // Mesmo lugar, mas tempo depois (a pessoa leu a folha e tocou).
    expect(isGhostClick(guard, { x: 180, y: 640 }, 1000 + 5000)).toBe(false)
    expect(isGhostClick(null, { x: 180, y: 640 }, 1010)).toBe(false)
  })
})
