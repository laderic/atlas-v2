import Database from 'better-sqlite3'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { initializeDatabase } from '@atlas/core/db/initialize'
import { enMaps, ptMaps } from '@atlas/core/locales/maps'
import { enTutorial, ptTutorial } from '@atlas/core/locales/tutorial'
import { resolveMapPointerDownAction, type MapPointerDownState } from '@atlas/core/services/mapPointer'
import { addMapStamp, createMap, listMapStamps, removeMapStamp, updateMapStamp } from '@atlas/core/services/maps'
import {
  SCATTER_BRUSH_ASSETS,
  scatterBrushAnchors,
  scatterBrushSpacingPx,
  scatterStampPlacements,
} from '@atlas/core/services/stampBrush'
import { createWorld } from '@atlas/core/services/store'

/**
 * 1.0.23 — pincéis de floresta e montanha: arrastar espalha os
 * carimbos de pergaminho variando desenho, tamanho, posição, rotação
 * leve e espelho; tamanho do pincel e densidade ajustáveis; a passada
 * inteira é um Ctrl+Z; o que nasce é carimbo normal, sem formato novo.
 */

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const read = (rel: string) => readFileSync(join(root, rel), 'utf8').replace(/\r\n/g, '\n')

/** Sorteio com semente: o teste prova o comportamento sem depender da sorte. */
function seeded(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 4294967296
  }
}

const basePointer = (patch: Partial<MapPointerDownState> = {}): MapPointerDownState => ({
  button: 0,
  hasMap: true,
  mapKind: 'drawn',
  pathStyle: false,
  terrainTool: 'brush',
  terrainKind: false,
  terrainEraser: false,
  selectedStamp: false,
  scatterBrush: false,
  ...patch,
})

describe('1.0.23 — desenhos dos pincéis', () => {
  it('só carimbos de floresta/montanha que já existem, sem lugar especial', () => {
    for (const kind of ['forest', 'mountain'] as const) {
      const unique = [...new Set(SCATTER_BRUSH_ASSETS[kind])]
      expect(unique.length).toBeGreaterThanOrEqual(10)
      for (const asset of unique) {
        const [category, file] = asset.split('/')
        expect(category).toBe(kind === 'forest' ? 'floresta' : 'montanhas')
        expect(
          existsSync(join(root, 'apps/desktop/src/renderer/public/map-stamps', category, `${file}.png`)),
          asset,
        ).toBe(true)
      }
    }
    const all = [...SCATTER_BRUSH_ASSETS.forest, ...SCATTER_BRUSH_ASSETS.mountain].join(' ')
    for (const special of ['arvore-morta', 'arvore-seca', 'palmeira', 'cogumelo', 'monte-caverna']) {
      expect(all).not.toContain(special)
    }
  })
})

describe('1.0.23 — espalhamento variado e dentro do mapa', () => {
  it('floresta varia desenho, tamanho, rotação e espelho, sem empilhar no mesmo centro', () => {
    const placements = scatterStampPlacements({
      kind: 'forest',
      center: { x: 0.5, y: 0.5 },
      mapWidth: 1600,
      mapHeight: 1200,
      brushPx: 130,
      density: 8,
      random: seeded(42),
    })
    expect(placements.length).toBeGreaterThanOrEqual(4)
    expect(new Set(placements.map((p) => p.asset)).size).toBeGreaterThanOrEqual(3)
    expect(new Set(placements.map((p) => p.scale.toFixed(3))).size).toBeGreaterThanOrEqual(3)
    expect(new Set(placements.map((p) => p.rotation.toFixed(2))).size).toBeGreaterThanOrEqual(3)
    for (const p of placements) {
      expect(p.asset.startsWith('floresta/')).toBe(true)
      expect(p.x).toBeGreaterThanOrEqual(0)
      expect(p.x).toBeLessThanOrEqual(1)
      expect(p.y).toBeGreaterThanOrEqual(0)
      expect(p.y).toBeLessThanOrEqual(1)
      expect(Math.abs(p.rotation)).toBeLessThanOrEqual(8)
      expect(p.scale).toBeGreaterThanOrEqual(0.3)
      expect(p.scale).toBeLessThanOrEqual(1.8)
    }
    // Ordenado de cima para baixo: o de baixo desenha por cima.
    const ys = placements.map((p) => p.y)
    expect(ys).toEqual([...ys].sort((a, b) => a - b))
    // Nenhum par colado no mesmo centro.
    for (let i = 0; i < placements.length; i++) {
      for (let j = i + 1; j < placements.length; j++) {
        const dist = Math.hypot(
          (placements[i].x - placements[j].x) * 1600,
          (placements[i].y - placements[j].y) * 1200,
        )
        expect(dist).toBeGreaterThanOrEqual(12)
      }
    }
  })

  it('montanha espalha montanhas maiores e respeita o que já foi planejado na passada', () => {
    const first = scatterStampPlacements({
      kind: 'mountain',
      center: { x: 0.5, y: 0.5 },
      mapWidth: 1600,
      mapHeight: 1200,
      brushPx: 160,
      density: 5,
      random: seeded(7),
    })
    expect(first.length).toBeGreaterThanOrEqual(2)
    expect(first.every((p) => p.asset.startsWith('montanhas/'))).toBe(true)
    expect(first.every((p) => Math.abs(p.rotation) <= 5)).toBe(true)
    const second = scatterStampPlacements({
      kind: 'mountain',
      center: { x: 0.5, y: 0.5 },
      mapWidth: 1600,
      mapHeight: 1200,
      brushPx: 160,
      density: 5,
      random: seeded(99),
      existing: first,
    })
    for (const p of second) {
      for (const q of first) {
        expect(Math.hypot((p.x - q.x) * 1600, (p.y - q.y) * 1200)).toBeGreaterThanOrEqual(24)
      }
    }
  })

  it('na borda não nasce fora do mapa nem grudado nela', () => {
    const placements = scatterStampPlacements({
      kind: 'forest',
      center: { x: 0.005, y: 0.005 },
      mapWidth: 1600,
      mapHeight: 1200,
      brushPx: 240,
      density: 10,
      random: seeded(123),
    })
    expect(placements.length).toBeGreaterThan(0)
    for (const p of placements) {
      expect(p.x).toBeGreaterThanOrEqual(0)
      expect(p.y).toBeGreaterThanOrEqual(0)
    }
    // Sem pilha de centros exatamente na borda.
    expect(placements.filter((p) => p.x === 0 || p.y === 0)).toHaveLength(0)
  })

  it('densidade maior espalha mais e aproxima; pincel maior faz carimbo maior', () => {
    const sparse = scatterStampPlacements({
      kind: 'forest', center: { x: 0.5, y: 0.5 }, mapWidth: 1600, mapHeight: 1200,
      brushPx: 130, density: 1, random: seeded(5),
    })
    const dense = scatterStampPlacements({
      kind: 'forest', center: { x: 0.5, y: 0.5 }, mapWidth: 1600, mapHeight: 1200,
      brushPx: 130, density: 10, random: seeded(5),
    })
    expect(dense.length).toBeGreaterThan(sparse.length)
    expect(scatterBrushSpacingPx('forest', 130, 10)).toBeLessThan(scatterBrushSpacingPx('forest', 130, 1))
    expect(scatterBrushSpacingPx('mountain', 200, 5)).toBeGreaterThan(scatterBrushSpacingPx('mountain', 80, 5))
    const small = scatterStampPlacements({
      kind: 'mountain', center: { x: 0.5, y: 0.5 }, mapWidth: 1600, mapHeight: 1200,
      brushPx: 60, density: 5, random: seeded(11),
    })
    const big = scatterStampPlacements({
      kind: 'mountain', center: { x: 0.5, y: 0.5 }, mapWidth: 1600, mapHeight: 1200,
      brushPx: 240, density: 5, random: seeded(11),
    })
    const avg = (list: typeof small) => list.reduce((sum, p) => sum + p.scale, 0) / list.length
    expect(avg(big)).toBeGreaterThan(avg(small))
  })

  it('arrasto rápido ganha centros intermediários e o resto continua no próximo movimento', () => {
    const spacing = scatterBrushSpacingPx('forest', 130, 5)
    const { anchors, lastAnchor } = scatterBrushAnchors(
      { x: 0.1, y: 0.5 },
      { x: 0.9, y: 0.5 },
      1600,
      1200,
      spacing,
    )
    expect(anchors.length).toBeGreaterThanOrEqual(10)
    let prev = { x: 0.1, y: 0.5 }
    for (const anchor of anchors) {
      const dist = Math.hypot((anchor.x - prev.x) * 1600, (anchor.y - prev.y) * 1200)
      expect(dist).toBeCloseTo(spacing, 5)
      prev = anchor
    }
    expect(lastAnchor).toEqual(anchors[anchors.length - 1])
    // Movimento curto demais não espalha de novo nem perde o resto.
    const short = scatterBrushAnchors(lastAnchor, { x: lastAnchor.x + 0.005, y: 0.5 }, 1600, 1200, spacing)
    expect(short.anchors).toHaveLength(0)
    expect(short.lastAnchor).toEqual(lastAnchor)
  })
})

describe('1.0.23 — ferramenta no mapa', () => {
  it('botão esquerdo espalha só em mapa desenhado; botão do meio continua movendo', () => {
    expect(resolveMapPointerDownAction(basePointer({ scatterBrush: true }))).toBe('scatter')
    expect(resolveMapPointerDownAction(basePointer({ scatterBrush: true, button: 1 }))).toBe('middle-pan')
    expect(resolveMapPointerDownAction(basePointer({ scatterBrush: true, mapKind: 'image' }))).toBe('left-pan')
    expect(resolveMapPointerDownAction(basePointer({ scatterBrush: true, button: 2 }))).toBe('ignore')
  })

  it('painel, arrasto, passada única no Ctrl+Z e modo jogador sem pincel', () => {
    const panels = read('apps/desktop/src/renderer/src/components/maps/MapsToolPanels.tsx')
    expect(panels).toContain('data-scatter-brush={brush.kind}')
    expect(panels).toContain("activeMap?.kind !== 'drawn' || readOnly")
    expect(panels).toContain("t('maps.scatter.sizeAria')")
    expect(panels).toContain("t('maps.scatter.densityAria')")
    const view = read('apps/desktop/src/renderer/src/components/MapsView.tsx')
    expect(view).toContain('<ScatterBrushPanel')
    expect(view).toContain("action === 'scatter' && scatterBrush && !readOnly")
    expect(view).toContain('scatterBrush: !!scatterBrush && !readOnly')
    expect(panels).toContain('data-scatter-preview={scatterBrush}')
    expect(view).toContain('finishScatterStroke()')
    // A passada inteira entra como uma ação só de carimbos adicionados.
    const hook = read('apps/desktop/src/renderer/src/components/maps/useScatterBrush.ts')
    expect(hook).toContain("{ kind: 'stamp-add', stamps: stroke.placed }")
    expect(hook).toContain('if (scatterBrush && (readOnly || otherToolActive))')
  })

  it('o que espalha é carimbo normal: grava, lista, move e apaga como sempre', () => {
    const db = new Database(':memory:')
    db.pragma('foreign_keys = ON')
    initializeDatabase(db)
    const world = createWorld(db, { name: 'Vale' })
    const map = createMap(db, { worldId: world.id, name: 'Mapa', kind: 'drawn', width: 1600, height: 1200 })
    const placements = scatterStampPlacements({
      kind: 'forest', center: { x: 0.5, y: 0.5 }, mapWidth: 1600, mapHeight: 1200,
      brushPx: 130, density: 5, random: seeded(2026),
    })
    const created = placements.map((p) =>
      addMapStamp(db, { mapId: map.id, asset: p.asset, x: p.x, y: p.y, scale: p.scale, rotation: p.rotation, flip: p.flip }),
    )
    expect(listMapStamps(db, map.id)).toHaveLength(created.length)
    const moved = updateMapStamp(db, created[0].id, { x: 0.25, y: 0.25 })
    expect(moved.x).toBe(0.25)
    removeMapStamp(db, created[0].id)
    expect(listMapStamps(db, map.id)).toHaveLength(created.length - 1)
    db.close()
  })

  it('textos pt/en e tutorial contam os pincéis novos', () => {
    expect(ptMaps['maps.scatter.forest']).toBe('Floresta')
    expect(ptMaps['maps.scatter.mountain']).toBe('Montanha')
    expect(enMaps['maps.scatter.forest']).toBe('Forest')
    expect(enMaps['maps.scatter.mountain']).toBe('Mountain')
    expect(ptTutorial['tutorial.step.7.text']).toContain('pincéis de Floresta e Montanha')
    expect(enTutorial['tutorial.step.7.text']).toContain('Forest and Mountain brushes')
  })
})

describe('1.0.23 — versão', () => {
  it('package, lock, README e CHANGELOG na 1.0.23', () => {
    expect(JSON.parse(read('package.json')).version).toBe('1.0.38')
    const lock = JSON.parse(read('package-lock.json'))
    expect(lock.version).toBe('1.0.38')
    expect(lock.packages[''].version).toBe('1.0.38')
    expect(read('README.md')).toContain('Versão atual: **1.0.38**')
    expect(read('README.md')).toContain('Current version: **1.0.38**')
    expect(read('CHANGELOG.md')).toContain('## 1.0.23')
    expect(existsSync(join(root, 'apps/desktop/package.json'))).toBe(false)
  })
})
