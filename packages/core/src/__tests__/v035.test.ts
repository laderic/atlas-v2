import { describe, expect, it } from 'vitest'
import { resolveMapPointerDownAction, type MapPointerDownState } from '@atlas/core/services/mapPointer'

function base(overrides: Partial<MapPointerDownState> = {}): MapPointerDownState {
  return {
    button: 0,
    hasMap: true,
    mapKind: 'drawn',
    pathStyle: false,
    terrainTool: 'brush',
    terrainKind: false,
    terrainEraser: false,
    selectedStamp: false,
    ...overrides,
  }
}

describe('botão do meio move o mapa com qualquer ferramenta (0.3.5)', () => {
  it('botão do meio vence o pincel de terreno', () => {
    expect(resolveMapPointerDownAction(base({ button: 1, terrainKind: true }))).toBe('middle-pan')
  })

  it('botão do meio vence a borracha', () => {
    expect(resolveMapPointerDownAction(base({ button: 1, terrainEraser: true }))).toBe('middle-pan')
  })

  it('botão do meio vence o pincel de carimbo', () => {
    expect(resolveMapPointerDownAction(base({ button: 1, selectedStamp: true }))).toBe('middle-pan')
  })

  it('botão do meio vence o caminho', () => {
    expect(resolveMapPointerDownAction(base({ button: 1, pathStyle: true }))).toBe('middle-pan')
  })

  it('botão do meio vence o balde e a marcação', () => {
    expect(resolveMapPointerDownAction(base({ button: 1, terrainTool: 'bucket' }))).toBe('middle-pan')
    expect(resolveMapPointerDownAction(base({ button: 1, terrainTool: 'mark' }))).toBe('middle-pan')
  })

  it('botão do meio vence tudo junto, em mapa de imagem', () => {
    expect(
      resolveMapPointerDownAction(
        base({ button: 1, mapKind: 'image', pathStyle: true, terrainKind: true, selectedStamp: true }),
      ),
    ).toBe('middle-pan')
  })
})

describe('botão esquerdo continua com a ferramenta (0.3.5)', () => {
  it('caminho vale em mapa desenhado e de imagem', () => {
    expect(resolveMapPointerDownAction(base({ pathStyle: true }))).toBe('path')
    expect(resolveMapPointerDownAction(base({ mapKind: 'image', pathStyle: true }))).toBe('path')
  })

  it('balde e marcação só em mapa desenhado', () => {
    expect(resolveMapPointerDownAction(base({ terrainTool: 'bucket' }))).toBe('bucket')
    expect(resolveMapPointerDownAction(base({ terrainTool: 'mark' }))).toBe('mark')
    expect(resolveMapPointerDownAction(base({ mapKind: 'image', terrainTool: 'bucket' }))).toBe('left-pan')
    expect(resolveMapPointerDownAction(base({ mapKind: 'image', terrainTool: 'mark' }))).toBe('left-pan')
  })

  it('pincel de terreno e borracha pintam', () => {
    expect(resolveMapPointerDownAction(base({ terrainKind: true }))).toBe('paint')
    expect(resolveMapPointerDownAction(base({ terrainEraser: true }))).toBe('paint')
  })

  it('carimbo só depois do terreno (sem terreno escolhido)', () => {
    expect(resolveMapPointerDownAction(base({ selectedStamp: true }))).toBe('stamp')
    expect(resolveMapPointerDownAction(base({ terrainKind: true, selectedStamp: true }))).toBe('paint')
  })

  it('sem ferramenta, o botão esquerdo move o mapa', () => {
    expect(resolveMapPointerDownAction(base())).toBe('left-pan')
    expect(resolveMapPointerDownAction(base({ mapKind: 'image' }))).toBe('left-pan')
  })

  it('botão direito não faz nada e sem mapa não faz nada', () => {
    expect(resolveMapPointerDownAction(base({ button: 2 }))).toBe('ignore')
    expect(resolveMapPointerDownAction(base({ button: 1, hasMap: false }))).toBe('middle-pan')
    expect(resolveMapPointerDownAction(base({ button: 0, hasMap: false }))).toBe('ignore')
  })
})
