import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { initializeDatabase } from '@atlas/core/db/initialize'
import { translate } from '@atlas/core/locales'
import { createMap, createMapRegion, listMapRegions, updateMapRegion } from '@atlas/core/services/maps'
import {
  applyRegionEdit,
  insertRegionPoint,
  moveRegionPoint,
  redoRegionEdit,
  removeRegionPoint,
  startRegionEdit,
  translateRegionPoints,
  undoRegionEdit,
} from '@atlas/core/services/pointDraft'
import { createCard, createWorld, listCardTypes } from '@atlas/core/services/store'

/**
 * 0.6.44 — editar zona já criada (pedido do laderic): arrastar ponto
 * diminui/aumenta, clique na borda coloca ponto novo, apagar ponto
 * nunca abaixo de 3, arrastar a zona realoca sem deformar e sem sair
 * do mapa, Ctrl+Z volta ajuste por ajuste. Nome/cor/card editáveis.
 */

const square = [
  { x: 0.1, y: 0.1 },
  { x: 0.5, y: 0.1 },
  { x: 0.5, y: 0.5 },
  { x: 0.1, y: 0.5 },
]

describe('0.6.44 — lógica pura de editar a zona', () => {
  it('arrastar vértice muda a forma e fica preso no mapa', () => {
    const moved = moveRegionPoint(square, 1, { x: 0.7, y: 0.05 })
    expect(moved[1]).toEqual({ x: 0.7, y: 0.05 })
    expect(moved[0]).toEqual(square[0])
    expect(moveRegionPoint(square, 0, { x: -1, y: 2 })[0]).toEqual({ x: 0, y: 1 })
    expect(moveRegionPoint(square, 9, { x: 0, y: 0 })).toBe(square)
  })

  it('ponto novo entra na aresta, inclusive na que fecha a zona', () => {
    const withMid = insertRegionPoint(square, 0, { x: 0.3, y: 0.08 })
    expect(withMid).toHaveLength(5)
    expect(withMid[1]).toEqual({ x: 0.3, y: 0.08 })
    const closing = insertRegionPoint(square, 3, { x: 0.05, y: 0.3 })
    expect(closing).toHaveLength(5)
    expect(closing[4]).toEqual({ x: 0.05, y: 0.3 })
  })

  it('apagar ponto nunca deixa a zona com menos de 3', () => {
    expect(removeRegionPoint(square, 2)).toHaveLength(3)
    const triangle = square.slice(0, 3)
    expect(removeRegionPoint(triangle, 0)).toBe(triangle)
  })

  it('mover a zona inteira realoca sem deformar e para na borda', () => {
    const moved = translateRegionPoints(square, 0.2, 0.1)
    expect(moved[0].x).toBeCloseTo(0.3)
    expect(moved[0].y).toBeCloseTo(0.2)
    expect(moved[2].x - moved[0].x).toBeCloseTo(0.4)
    const clamped = translateRegionPoints(square, 5, -5)
    expect(Math.max(...clamped.map((p) => p.x))).toBeCloseTo(1)
    expect(Math.min(...clamped.map((p) => p.y))).toBeCloseTo(0)
    expect(clamped[2].x - clamped[0].x).toBeCloseTo(0.4)
  })

  it('Ctrl+Z volta ajuste por ajuste e Ctrl+Y refaz', () => {
    let history = startRegionEdit(square)
    history = applyRegionEdit(history, moveRegionPoint(history.present, 1, { x: 0.7, y: 0.1 }))
    history = applyRegionEdit(history, insertRegionPoint(history.present, 0, { x: 0.3, y: 0.08 }))
    expect(history.present).toHaveLength(5)
    history = undoRegionEdit(history)
    expect(history.present).toHaveLength(4)
    expect(history.present[1].x).toBeCloseTo(0.7)
    history = undoRegionEdit(history)
    expect(history.present).toEqual(square)
    history = undoRegionEdit(history)
    expect(history.present).toEqual(square)
    history = redoRegionEdit(history)
    expect(history.present[1].x).toBeCloseTo(0.7)
    // Ajuste novo depois de desfazer limpa o refazer.
    history = applyRegionEdit(history, translateRegionPoints(history.present, 0.1, 0))
    expect(history.future).toEqual([])
    // Ajuste igual ao atual não entra no histórico.
    const same = applyRegionEdit(history, history.present.map((p) => ({ ...p })))
    expect(same).toBe(history)
  })
})

describe('0.6.44 — salvar a zona editada no banco', () => {
  it('forma, nome, cor e card ligado editam; regras da criação valem', () => {
    const db = new Database(':memory:')
    db.pragma('foreign_keys = ON')
    initializeDatabase(db)
    const world = createWorld(db, { name: 'Mundo' })
    const tipo = listCardTypes(db, world.id).find((t) => t.icon === 'map-pin')!
    const place = createCard(db, { worldId: world.id, title: 'Reino do Norte', typeId: tipo.id })
    const map = createMap(db, { worldId: world.id, name: 'Mapa', kind: 'drawn' })
    const region = createMapRegion(db, { mapId: map.id, name: 'Zona', color: '#3366aa', points: square })

    const bigger = moveRegionPoint(region.points, 2, { x: 0.8, y: 0.7 })
    const updated = updateMapRegion(db, region.id, {
      points: bigger,
      name: 'Reino do Norte',
      color: '#aa6633',
      cardId: place.id,
    })
    expect(updated.points[2]).toEqual({ x: 0.8, y: 0.7 })
    expect(updated.name).toBe('Reino do Norte')
    expect(updated.color).toBe('#aa6633')
    expect(updated.cardId).toBe(place.id)
    expect(listMapRegions(db, map.id)[0]).toEqual(updated)

    // Patch parcial não mexe no resto; desligar o card também dá.
    const unlinked = updateMapRegion(db, region.id, { cardId: null })
    expect(unlinked.cardId).toBeNull()
    expect(unlinked.name).toBe('Reino do Norte')
    expect(unlinked.points).toEqual(bigger)

    expect(() => updateMapRegion(db, region.id, { points: square.slice(0, 2) })).toThrow()
    expect(() => updateMapRegion(db, region.id, { name: '   ' })).toThrow()
    expect(() => updateMapRegion(db, 'nao-existe', { name: 'X' })).toThrow()
    // Cor inválida mantém a atual, como na criação.
    expect(updateMapRegion(db, region.id, { color: 'vermelho' }).color).toBe('#aa6633')
  })

  it('textos pt/en da edição existem', () => {
    for (const locale of ['pt-BR', 'en'] as const) {
      for (const key of [
        'maps.regions.edit',
        'maps.regions.editing',
        'maps.regions.editDone',
        'maps.regions.editCancel',
        'maps.regions.deletePoint',
        'maps.regions.undoEdit',
        'maps.regions.redoEdit',
        'maps.regions.pointHint',
      ] as const) {
        const text = translate(locale, key)
        expect(text.length).toBeGreaterThan(0)
        expect(text).not.toBe(key)
      }
      expect(translate(locale, 'maps.regions.editing')).toContain('Ctrl+Z')
    }
  })
})
