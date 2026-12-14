import { describe, expect, it } from 'vitest'
import { translate } from '@atlas/core/locales'

/**
 * 0.6.18 — modo foco da escrita: esconde tudo e deixa só o texto do
 * capítulo (e o mini Pomodoro no canto); Esc volta ao normal. A
 * interface em si é do desktop; aqui ficam os textos pt/en do recurso.
 */

describe('0.6.18 — textos do modo foco', () => {
  it('botão, dica e sair existem em português e inglês', () => {
    expect(translate('pt-BR', 'writing.focus.enter')).toBe('Foco')
    expect(translate('en', 'writing.focus.enter')).toBe('Focus')
    expect(translate('pt-BR', 'writing.focus.hint')).toContain('Esc')
    expect(translate('en', 'writing.focus.hint')).toContain('Esc')
    expect(translate('pt-BR', 'writing.focus.exit')).not.toBe('writing.focus.exit')
    expect(translate('en', 'writing.focus.exit')).not.toBe('writing.focus.exit')
  })

  it('a explicação do botão ensina o atalho e a saída', () => {
    for (const locale of ['pt-BR', 'en'] as const) {
      const title = translate(locale, 'writing.focus.enterTitle')
      expect(title).toContain('Ctrl+Shift+F')
      expect(title).toContain('Esc')
    }
  })
})
