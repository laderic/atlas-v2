import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import Database from 'better-sqlite3'
import { initializeDatabase } from '@atlas/core/db/initialize'
import { enCards, ptCards } from '@atlas/core/locales/cards'
import { enTutorial, ptTutorial } from '@atlas/core/locales/tutorial'
import {
  cleanCoverAdjust,
  coverAdjustOf,
  coverOverflow,
  DEFAULT_COVER_ADJUST,
  dragCoverAdjust,
  hasCoverAdjust,
} from '@atlas/core/services/coverAdjust'
import { createCard, createWorld, listCardTypes, updateCard } from '@atlas/core/services/store'
import { playerCard } from '@atlas/core/services/secrets'
import { buildWorldGraph } from '@atlas/core/services/graph'
import { buildFamilyTree } from '@atlas/core/services/review'

/**
 * 1.0.41 — ajustar a capa do card (pedido do laderic: "a foto da
 * capa dos card poder ser redimensionada para ficar mais correta"):
 * arrastar o foco e dar zoom no card aberto, valendo onde a capa
 * aparece. O ajuste mora em properties.coverAdjust, validado ao
 * salvar; save antigo sem ajuste abre igual; modo jogador só vê.
 */

function openTestDb(): Database.Database {
  const db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  initializeDatabase(db)
  return db
}

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const read = (rel: string) => readFileSync(join(root, rel), 'utf8').replace(/\r\n/g, '\n')

describe('1.0.41 — enquadramento: valores', () => {
  it('padrão é centro sem zoom; lixo volta ao padrão; faixa é respeitada', () => {
    expect(cleanCoverAdjust(undefined)).toEqual(DEFAULT_COVER_ADJUST)
    expect(cleanCoverAdjust({ x: 'esquerda', y: null, zoom: 'muito' })).toEqual(DEFAULT_COVER_ADJUST)
    expect(cleanCoverAdjust({ x: -20, y: 140, zoom: 9 })).toEqual({ x: 0, y: 100, zoom: 3 })
    expect(cleanCoverAdjust({ x: 12.34, y: 87.65, zoom: 0.5 })).toEqual({ x: 12.3, y: 87.7, zoom: 1 })
    expect(hasCoverAdjust(DEFAULT_COVER_ADJUST)).toBe(false)
    expect(hasCoverAdjust({ x: 50, y: 50, zoom: 1.5 })).toBe(true)
    expect(coverAdjustOf({})).toEqual(DEFAULT_COVER_ADJUST)
    expect(coverAdjustOf(null)).toEqual(DEFAULT_COVER_ADJUST)
  })

  it('arrastar segue o dedo: direita revela a esquerda; eixo sem sobra não mexe', () => {
    // Sobra de 200px: arrastar 50px para a direita anda o foco 25%.
    expect(dragCoverAdjust({ x: 50, y: 50, zoom: 1 }, 50, 0, 200, 0)).toEqual({ x: 25, y: 50, zoom: 1 })
    expect(dragCoverAdjust({ x: 50, y: 50, zoom: 2 }, -100, 30, 400, 100)).toEqual({ x: 75, y: 20, zoom: 2 })
    // Sem sobra no eixo, o foco fica (foto cabe inteira nele).
    expect(dragCoverAdjust({ x: 10, y: 90, zoom: 1 }, 80, 80, 0, 0)).toEqual({ x: 10, y: 90, zoom: 1 })
    // Não passa das bordas.
    expect(dragCoverAdjust({ x: 50, y: 50, zoom: 1 }, 9999, -9999, 200, 200)).toEqual({ x: 0, y: 100, zoom: 1 })
  })

  it('sobra da foto além da moldura, com e sem zoom', () => {
    // Foto larga (1200x600) em moldura 400x300: cobre pela altura.
    expect(coverOverflow(400, 300, 1200, 600, 1)).toEqual({ x: 200, y: 0 })
    expect(coverOverflow(400, 300, 1200, 600, 2)).toEqual({ x: 800, y: 300 })
    // Foto alta em moldura larga: sobra embaixo.
    expect(coverOverflow(400, 300, 600, 1200, 1)).toEqual({ x: 0, y: 500 })
    expect(coverOverflow(0, 300, 1200, 600, 1)).toEqual({ x: 0, y: 0 })
  })
})

describe('1.0.41 — enquadramento: salvar e jogador', () => {
  it('ajuste sobrevive ao salvar card com tipo e sem tipo; padrão não ocupa', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo' })
    const type = listCardTypes(db, world.id).find((t) => t.icon === 'user')!
    const card = createCard(db, { worldId: world.id, title: 'Vera', typeId: type.id })
    const adjusted = updateCard(db, card.id, {
      properties: { titulo: 'Capitã', coverAdjust: { x: 15, y: 30, zoom: 1.8 } },
    })
    expect(adjusted.properties.coverAdjust).toEqual({ x: 15, y: 30, zoom: 1.8 })
    expect(adjusted.properties.titulo).toBe('Capitã')
    const centered = updateCard(db, card.id, {
      properties: { titulo: 'Capitã', coverAdjust: { x: 50, y: 50, zoom: 1 } },
    })
    expect(centered.properties.coverAdjust).toBeUndefined()

    const loose = createCard(db, { worldId: world.id, title: 'Solto' })
    const looseAdjusted = updateCard(db, loose.id, { properties: { coverAdjust: { x: 0, y: 100, zoom: 3 } } })
    expect(looseAdjusted.properties.coverAdjust).toEqual({ x: 0, y: 100, zoom: 3 })
    // Valor cru fora da faixa nunca entra como veio.
    const dirty = updateCard(db, loose.id, { properties: { coverAdjust: { x: -500, y: 'x', zoom: 99 } } })
    expect(dirty.properties.coverAdjust).toEqual({ x: 0, y: 50, zoom: 3 })
  })

  it('jogador vê a capa enquadrada; card secreto continua fora', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo' })
    const open = createCard(db, { worldId: world.id, title: 'Aberto' })
    const adjusted = updateCard(db, open.id, { properties: { coverAdjust: { x: 20, y: 40, zoom: 2 } } })
    expect(playerCard(adjusted, new Set())?.properties.coverAdjust).toEqual({ x: 20, y: 40, zoom: 2 })
    const secret = createCard(db, { worldId: world.id, title: 'Segredo' })
    const secretAdjusted = updateCard(db, secret.id, {
      secret: true,
      properties: { coverAdjust: { x: 20, y: 40, zoom: 2 } },
    })
    expect(playerCard(secretAdjusted, new Set([secret.id]))).toBeNull()
  })

  it('grafo e família carregam o enquadramento do nó', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo' })
    const type = listCardTypes(db, world.id).find((t) => t.icon === 'user')!
    const mae = createCard(db, { worldId: world.id, title: 'Mãe', typeId: type.id })
    updateCard(db, mae.id, { properties: { coverAdjust: { x: 10, y: 20, zoom: 1.5 } } })
    const filha = createCard(db, { worldId: world.id, title: 'Filha', typeId: type.id })
    updateCard(db, filha.id, { properties: { mae: mae.id } })
    const graph = buildWorldGraph(db, world.id)
    expect(graph.nodes.find((n) => n.id === mae.id)?.coverAdjust).toEqual({ x: 10, y: 20, zoom: 1.5 })
    expect(graph.nodes.find((n) => n.id === filha.id)?.coverAdjust).toEqual(DEFAULT_COVER_ADJUST)
    const tree = buildFamilyTree(db, world.id)
    expect(tree.nodes.find((n) => n.cardId === mae.id)?.coverAdjust).toEqual({ x: 10, y: 20, zoom: 1.5 })
  })
})

describe('1.0.41 — telas, textos e versão', () => {
  it('janela de ajuste: arrastar, zoom, centralizar, cancelar e Esc', () => {
    const modal = read('apps/desktop/src/renderer/src/components/CoverAdjustModal.tsx')
    expect(modal).toContain('data-cover-adjust-frame')
    expect(modal).toContain('data-cover-adjust-zoom')
    expect(modal).toContain('data-cover-adjust-center')
    expect(modal).toContain('data-cover-adjust-cancel')
    expect(modal).toContain('data-cover-adjust-save')
    expect(modal).toContain('onPointerDown')
    expect(modal).toContain('onWheel')
    expect(modal).toContain("'Escape'")
    const editor = read('apps/desktop/src/renderer/src/components/CardEditor.tsx')
    expect(editor).toContain('data-adjust-cover')
    // Só foto (vídeo não) e dentro do bloco que o modo jogador não vê.
    expect(editor).toContain('coverItem && !isVideoMedia(coverItem)')
    expect(editor).toContain('CoverAdjustModal')
    // Trocar a foto limpa o enquadramento antigo.
    expect(editor).toContain('delete props.coverAdjust')
  })

  it('o enquadramento vale onde a capa aparece', () => {
    const places = [
      'CardEditor.tsx', // card aberto
      'CardObject.tsx', // lista e home
      'CardViews.tsx', // galeria e foto circular
      'WikiView.tsx', // banner e caixa da Wiki
      'BoardView.tsx',
      'MentionHover.tsx',
      'CardPicker.tsx',
      'TimelineView.tsx',
      'MapsView.tsx',
      'ReviewView.tsx',
      'PrintSheet.tsx',
    ]
    for (const file of places) {
      const source = read(`apps/desktop/src/renderer/src/components/${file}`)
      expect(source.includes('coverStyleOf') || source.includes('coverAdjustStyle'), file).toBe(true)
      expect(source, file).toContain('data-card-cover')
    }
    const graph = read('apps/desktop/src/renderer/src/components/GraphView.tsx')
    expect(graph).toContain('node.coverAdjust')
  })

  it('textos pt/en e tutorial', () => {
    for (const key of [
      'cardeditor.adjustCover',
      'cardeditor.adjustCover.title',
      'cardeditor.adjustCover.hint',
      'cardeditor.adjustCover.zoom',
      'cardeditor.adjustCover.center',
      'cardeditor.adjustCover.frameAria',
    ] as const) {
      expect(ptCards[key], key).toBeTruthy()
      expect(enCards[key], key).toBeTruthy()
    }
    expect(ptTutorial['tutorial.step.3.text']).toContain('Ajustar capa')
    expect(enTutorial['tutorial.step.3.text']).toContain('Adjust cover')
  })

  it('versão 1.0.41 no pacote, no lock (só campos do app) e no README', () => {
    const pkg = JSON.parse(read('package.json'))
    const lock = JSON.parse(read('package-lock.json'))
    expect(pkg.version).toBe('1.0.41')
    expect(lock.version).toBe('1.0.41')
    expect(lock.packages[''].version).toBe('1.0.41')
    expect(read('README.md')).toContain('Versão atual: **1.0.41**')
    expect(read('README.md')).toContain('Current version: **1.0.41**')
  })
})
