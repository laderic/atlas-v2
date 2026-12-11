import { describe, expect, it } from 'vitest'
import { translate } from '@atlas/core/locales'
import * as portable from '@atlas/core/portable'

/**
 * 0.7.6 — quadro completo no celular: as ligações do quadro (criar,
 * rótulo, apagar), o redimensionar e o restaurar nó para o desfazer
 * já moravam no núcleo (0.6.10/0.6.11) — aqui fica a garantia de que
 * estão no entry portátil que o celular usa, e de que os textos
 * novos do modo Ligar existem em pt e en.
 */

describe('0.7.6 — quadro completo no entry portátil e textos', () => {
  it('serviços de ligação/redimensionar/desfazer estão no portable (sem Node)', () => {
    for (const name of [
      'addBoardEdge',
      'setBoardEdgeLabel',
      'removeBoardEdge',
      'addBoardNodeEdge',
      'setBoardNodeEdgeLabel',
      'removeBoardNodeEdge',
      'resizeBoardNode',
      'restoreBoardNode',
      'setImageNode',
    ]) {
      expect(typeof (portable as Record<string, unknown>)[name]).toBe('function')
    }
    expect(portable.BOARD_NODE_SIZE_LIMITS).toMatchObject({
      minWidth: 140,
      maxWidth: 640,
      minHeight: 64,
      maxHeight: 720,
    })
  })

  it('textos do quadro completo existem em pt e en', () => {
    const keys = [
      'mobile.board.link',
      'mobile.board.linkFirst',
      'mobile.board.linkSecond',
      'mobile.board.linkLabel',
      'mobile.board.linkCancel',
      'mobile.board.linkToOther',
      'mobile.board.linkCreated',
      'mobile.board.linkTitle',
      'mobile.board.linkBetween',
      'mobile.board.saveLabel',
      'mobile.board.removeLink',
      'mobile.board.removeLinkMessage',
      'mobile.board.undo',
      'mobile.board.resize',
      'mobile.board.resizeHint',
      'mobile.board.changePhoto',
      'mobile.board.putPhoto',
    ] as const
    for (const key of keys) {
      expect(translate('pt-BR', key)).not.toBe(key)
      expect(translate('en', key)).not.toBe(key)
    }
    expect(translate('pt-BR', 'mobile.board.linkSecond', { name: 'Kael' })).toContain('Kael')
    expect(translate('en', 'mobile.board.linkBetween', { from: 'Kael', to: 'Gali' })).toBe(
      'Kael → Gali',
    )
  })
})
