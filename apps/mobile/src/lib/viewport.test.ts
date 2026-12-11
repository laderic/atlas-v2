import { describe, expect, it } from 'vitest'
import {
  boundsOfNodes,
  clampScale,
  fitBounds,
  pinchTransform,
  screenToWorld,
  worldToScreen,
  zoomAt,
  type ViewTransform,
} from './viewport'

describe('vista de quadros e mapas (0.7.3)', () => {
  it('tela ↔ mundo ida e volta', () => {
    const t: ViewTransform = { scale: 0.5, tx: 40, ty: -20 }
    const world = { x: 300, y: 120 }
    expect(screenToWorld(t, worldToScreen(t, world))).toEqual(world)
  })

  it('zoom mantém o ponto embaixo do dedo parado e respeita os limites', () => {
    const t: ViewTransform = { scale: 1, tx: 0, ty: 0 }
    const center = { x: 200, y: 300 }
    const zoomed = zoomAt(t, center, 2, 0.1, 4)
    expect(worldToScreen(zoomed, screenToWorld(t, center))).toEqual(center)
    expect(zoomAt(t, center, 99, 0.1, 4).scale).toBe(4)
    expect(zoomAt(t, center, 0.001, 0.1, 4).scale).toBe(0.1)
    expect(clampScale(Number.NaN, 0.1, 4)).toBe(0.1)
  })

  it('pinça dobra a distância, dobra a escala e acompanha o meio dos dedos', () => {
    const start: ViewTransform = { scale: 0.5, tx: 10, ty: 20 }
    const startMid = { x: 100, y: 100 }
    const worldUnder = screenToWorld(start, startMid)
    const next = pinchTransform(start, startMid, 80, { x: 130, y: 90 }, 160, 0.1, 4)
    expect(next.scale).toBe(1)
    // O ponto do mundo que estava no meio dos dedos foi parar no meio novo.
    expect(worldToScreen(next, worldUnder)).toEqual({ x: 130, y: 90 })
  })

  it('enquadra o conteúdo no meio da tela sem passar da escala máxima', () => {
    const t = fitBounds({ minX: 0, minY: 0, maxX: 1600, maxY: 1200 }, 400, 600, 20, 2)
    // 360/1600 = 0.225 manda (largura é o gargalo).
    expect(t.scale).toBeCloseTo(0.225)
    expect(worldToScreen(t, { x: 800, y: 600 })).toEqual({ x: 200, y: 300 })
    const small = fitBounds({ minX: 0, minY: 0, maxX: 100, maxY: 100 }, 400, 600, 20, 1)
    expect(small.scale).toBe(1)
  })

  it('limites dos nós abraçam todos; quadro vazio não tem limites', () => {
    expect(boundsOfNodes([])).toBeNull()
    expect(
      boundsOfNodes([
        { x: -50, y: 10, width: 160, height: 116 },
        { x: 300, y: -20, width: 200, height: 80 },
      ]),
    ).toEqual({ minX: -50, minY: -20, maxX: 500, maxY: 126 })
  })
})
