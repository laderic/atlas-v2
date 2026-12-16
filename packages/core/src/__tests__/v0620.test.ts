import Database from 'better-sqlite3'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { runMigrations } from '@atlas/core/db/migrations'
import { translate } from '@atlas/core/locales'
import { stampsInSelectionRect, toggleStampSelection } from '@atlas/core/services/mapPointer'
import { addMapStamp, createMap, listMapStamps, removeMapStamp, restoreMapStamp } from '@atlas/core/services/maps'
import { storeMedia } from '@atlas/core/services/media'
import { createWorld } from '@atlas/core/services/store'

/**
 * 0.6.20 — Ctrl+Z nos marcadores/carimbos e selecionar vários para
 * apagar juntos (pedido do laderic depois de aprovar a 0.6.19). Aqui
 * fica o que o editor usa: restaurar carimbo com o mesmo id (desfazer
 * exclusão, de um ou de vários), o retângulo de seleção com Shift e o
 * Shift+clique somando/tirando da seleção.
 */

function openTestDb(): Database.Database {
  const db = new Database(':memory:')
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  runMigrations(db)
  return db
}

function seedDrawnMap(db: Database.Database) {
  const world = createWorld(db, { name: 'Mundo Teste' })
  const map = createMap(db, { worldId: world.id, name: 'Mapa desenhado', kind: 'drawn', width: 1600, height: 1200 })
  return { world, map }
}

describe('0.6.20 — carimbos no Ctrl+Z e seleção múltipla', () => {
  it('restaurar traz o carimbo apagado de volta com o mesmo id e os mesmos valores', () => {
    const db = openTestDb()
    const { map } = seedDrawnMap(db)
    const stamp = addMapStamp(db, {
      mapId: map.id,
      asset: 'montanhas/montanha-media',
      x: 0.3,
      y: 0.4,
      scale: 1.5,
      rotation: 30,
      flip: true,
    })
    removeMapStamp(db, stamp.id)
    expect(listMapStamps(db, map.id)).toHaveLength(0)

    const restored = restoreMapStamp(db, stamp)
    expect(restored).toEqual(stamp)
    expect(listMapStamps(db, map.id)).toEqual([stamp])
  })

  it('apagar vários e restaurar todos de uma vez (um Ctrl+Z) traz todos de volta', () => {
    const db = openTestDb()
    const { map } = seedDrawnMap(db)
    const stamps = [0.2, 0.3, 0.4].map((x) =>
      addMapStamp(db, { mapId: map.id, asset: 'floresta/arvore', x, y: 0.5 }),
    )
    for (const stamp of stamps) removeMapStamp(db, stamp.id)
    expect(listMapStamps(db, map.id)).toHaveLength(0)

    for (const stamp of stamps) restoreMapStamp(db, stamp)
    expect(listMapStamps(db, map.id).map((s) => s.id)).toEqual(stamps.map((s) => s.id))
  })

  it('restaurar recusa mapa inexistente, mapa de imagem e asset inválido', () => {
    const db = openTestDb()
    const { world, map } = seedDrawnMap(db)
    const stamp = addMapStamp(db, { mapId: map.id, asset: 'floresta/arvore', x: 0.5, y: 0.5 })
    expect(() => restoreMapStamp(db, { ...stamp, mapId: 'nao-existe' })).toThrow()
    const dataDir = mkdtempSync(join(tmpdir(), 'atlas-data-'))
    const media = storeMedia(db, join(dataDir, 'media'), { worldId: world.id, buffer: Buffer.from('mapa-falso'), name: 'mapa.png', type: 'image/png' })
    const image = createMap(db, { worldId: world.id, name: 'Foto', kind: 'image', backgroundMediaId: media.id })
    expect(() => restoreMapStamp(db, { ...stamp, mapId: image.id })).toThrow()
    expect(() => restoreMapStamp(db, { ...stamp, asset: '../fora' })).toThrow()
    expect(() => restoreMapStamp(db, { ...stamp, x: 2 })).toThrow()
  })

  it('retângulo de seleção pega só os carimbos com o centro dentro, cantos em qualquer ordem', () => {
    const stamps = [
      { id: 'a', x: 0.2, y: 0.2 },
      { id: 'b', x: 0.4, y: 0.4 },
      { id: 'c', x: 0.8, y: 0.8 },
      { id: 'd', x: 0.4, y: 0.9 },
    ]
    expect(stampsInSelectionRect(stamps, { x: 0.1, y: 0.1 }, { x: 0.5, y: 0.5 })).toEqual(['a', 'b'])
    // Arrastando do canto contrário, a seleção é a mesma.
    expect(stampsInSelectionRect(stamps, { x: 0.5, y: 0.5 }, { x: 0.1, y: 0.1 })).toEqual(['a', 'b'])
    // Retângulo vazio não seleciona nada; o mapa inteiro seleciona todos.
    expect(stampsInSelectionRect(stamps, { x: 0.6, y: 0.1 }, { x: 0.7, y: 0.2 })).toEqual([])
    expect(stampsInSelectionRect(stamps, { x: 0, y: 0 }, { x: 1, y: 1 })).toHaveLength(4)
  })

  it('Shift+clique soma à seleção e clicar de novo tira, sem mexer nos outros', () => {
    expect(toggleStampSelection([], 'a')).toEqual(['a'])
    expect(toggleStampSelection(['a'], 'b')).toEqual(['a', 'b'])
    expect(toggleStampSelection(['a', 'b'], 'a')).toEqual(['b'])
    expect(toggleStampSelection(['a', 'b'], 'b')).toEqual(['a'])
  })

  it('textos novos existem em português e inglês', () => {
    for (const locale of ['pt-BR', 'en'] as const) {
      expect(translate(locale, 'maps.stamp.undoError')).not.toBe('maps.stamp.undoError')
      expect(translate(locale, 'maps.stamps.deleteSelected')).not.toBe('maps.stamps.deleteSelected')
      expect(translate(locale, 'maps.stamps.selectedCount', { count: 3 })).toContain('3')
      expect(translate(locale, 'maps.footer.drawn')).toContain('Shift')
    }
  })
})
