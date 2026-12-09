import { describe, expect, it } from 'vitest'
import {
  MARK_CLOSE_RADIUS_PX,
  isNearFirstPoint,
  resolveAreaTerrainCode,
} from '@atlas/core/services/terrainMeta'

describe('marcação e balde nunca ficam mudos sem terreno escolhido (0.3.6)', () => {
  it('sem terreno e sem borracha, o código é o de Terra', () => {
    expect(resolveAreaTerrainCode(null, false)).toBe(1)
  })

  it('terreno escolhido vence o padrão', () => {
    expect(resolveAreaTerrainCode('mar', false)).toBe(2)
    expect(resolveAreaTerrainCode('floresta', false)).toBe(3)
    expect(resolveAreaTerrainCode('neve', false)).toBe(5)
  })

  it('a borracha vence tudo e devolve 0 (pergaminho)', () => {
    expect(resolveAreaTerrainCode(null, true)).toBe(0)
    expect(resolveAreaTerrainCode('neve', true)).toBe(0)
  })
})

describe('fechamento do polígono no primeiro vértice (0.3.6)', () => {
  const first = { x: 0.1, y: 0.1 }
  const W = 1600
  const H = 1200

  it('o raio de fechamento é 32 px de mapa', () => {
    expect(MARK_CLOSE_RADIUS_PX).toBe(32)
  })

  it('o próprio ponto fecha', () => {
    expect(isNearFirstPoint({ x: 0.1, y: 0.1 }, first, W, H)).toBe(true)
  })

  it('32 px de mapa de distância fecha (limite incluído)', () => {
    // 32 px em x num mapa de 1600 de largura = 0.02 em fração.
    expect(isNearFirstPoint({ x: 0.12, y: 0.1 }, first, W, H)).toBe(true)
    // 30 px em y num mapa de 1200 de altura, dentro do raio de 32 px.
    expect(isNearFirstPoint({ x: 0.1, y: 0.1 + 30 / 1200 }, first, W, H)).toBe(true)
  })

  it('33 px de mapa de distância não fecha', () => {
    expect(isNearFirstPoint({ x: 0.1 + 33 / 1600, y: 0.1 }, first, W, H)).toBe(false)
  })

  it('um ponto longe não fecha', () => {
    expect(isNearFirstPoint({ x: 0.5, y: 0.5 }, first, W, H)).toBe(false)
  })

  it('o raio pode ser passado explicitamente (o antigo, 16 px)', () => {
    expect(isNearFirstPoint({ x: 0.11, y: 0.1 }, first, W, H, 16)).toBe(true)
    expect(isNearFirstPoint({ x: 0.12, y: 0.1 }, first, W, H, 16)).toBe(false)
  })
})
