import { describe, expect, it } from 'vitest'
import { translate } from '@atlas/core/locales'
import {
  addDraftPoint,
  emptyPointDraft,
  redoDraftPoint,
  undoDraftPoint,
  type PointDraft,
} from '@atlas/core/services/pointDraft'

/**
 * 0.6.41 — Ctrl+Z enquanto desenha a região (pedido do laderic
 * testando as regiões): desfaz o último ponto, um por vez, sem sair
 * do desenho; Ctrl+Y refaz; ponto novo limpa o refazer. A mesma
 * lógica pura serve a marcação de terreno.
 */
describe('0.6.41 — desfazer/refazer ponto do desenho', () => {
  const p = (x: number) => ({ x, y: x / 10 })

  it('Ctrl+Z volta um ponto por vez até o começo', () => {
    let draft: PointDraft<{ x: number; y: number }> = emptyPointDraft()
    draft = addDraftPoint(draft, p(1))
    draft = addDraftPoint(draft, p(2))
    draft = addDraftPoint(draft, p(3))
    draft = addDraftPoint(draft, p(4))
    expect(draft.points.map((q) => q.x)).toEqual([1, 2, 3, 4])

    draft = undoDraftPoint(draft)
    expect(draft.points.map((q) => q.x)).toEqual([1, 2, 3])
    draft = undoDraftPoint(draft)
    expect(draft.points.map((q) => q.x)).toEqual([1, 2])
    draft = undoDraftPoint(draft)
    draft = undoDraftPoint(draft)
    expect(draft.points).toEqual([])
    // Sem ponto, desfazer não quebra nem inventa ponto.
    draft = undoDraftPoint(draft)
    expect(draft.points).toEqual([])
  })

  it('Ctrl+Y refaz o ponto desfeito, na ordem', () => {
    let draft = emptyPointDraft<{ x: number; y: number }>()
    draft = addDraftPoint(draft, p(1))
    draft = addDraftPoint(draft, p(2))
    draft = addDraftPoint(draft, p(3))
    draft = undoDraftPoint(undoDraftPoint(draft))
    expect(draft.points.map((q) => q.x)).toEqual([1])
    draft = redoDraftPoint(draft)
    expect(draft.points.map((q) => q.x)).toEqual([1, 2])
    draft = redoDraftPoint(draft)
    expect(draft.points.map((q) => q.x)).toEqual([1, 2, 3])
    // Sem desfeito, refazer não muda nada.
    draft = redoDraftPoint(draft)
    expect(draft.points.map((q) => q.x)).toEqual([1, 2, 3])
  })

  it('ponto novo depois de desfazer limpa o refazer', () => {
    let draft = emptyPointDraft<{ x: number; y: number }>()
    draft = addDraftPoint(draft, p(1))
    draft = addDraftPoint(draft, p(2))
    draft = undoDraftPoint(draft)
    draft = addDraftPoint(draft, p(9))
    expect(draft.points.map((q) => q.x)).toEqual([1, 9])
    draft = redoDraftPoint(draft)
    expect(draft.points.map((q) => q.x)).toEqual([1, 9])
  })

  it('textos pt/en dos botões e da dica existem', () => {
    for (const locale of ['pt-BR', 'en'] as const) {
      for (const key of [
        'maps.regions.undoPoint',
        'maps.regions.redoPoint',
        'maps.mark.undoPoint',
        'maps.mark.redoPoint',
      ] as const) {
        const text = translate(locale, key)
        expect(text.length).toBeGreaterThan(0)
        expect(text).not.toBe(key)
      }
      expect(translate(locale, 'maps.regions.drawing', { count: 2 })).toContain('Ctrl+Z')
      expect(translate(locale, 'tutorial.step.15.text')).toContain('Ctrl+Z')
      // Grafo na home (0.6.41): expandir/fechar e tutorial apontando para a home.
      for (const key of ['graph.expand', 'graph.collapse', 'graph.hintEmbedded'] as const) {
        expect(translate(locale, key)).not.toBe(key)
      }
      expect(translate(locale, 'tutorial.step.12.text')).toContain('home')
    }
  })
})
