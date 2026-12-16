import { describe, expect, it } from 'vitest'
import { translate } from '@atlas/core/locales'

/**
 * 0.6.22 — PDF grande (livro de RPG de 26 MB) abre nos Documentos.
 * A correção é no visualizador do desktop (renderização só das
 * páginas perto da tela, em vez de desenhar o livro inteiro antes de
 * mostrar a primeira página); aqui ficam os textos novos da tela de
 * erro com saída — nunca mais "Abrindo o PDF…" eterno.
 */
describe('0.6.22 — erro do PDF com saída, pt/en', () => {
  it('textos de tentar de novo, abrir no sistema e demora existem nos dois idiomas', () => {
    expect(translate('pt-BR', 'sheets.pdf.retry')).toBe('Tentar de novo')
    expect(translate('en', 'sheets.pdf.retry')).toBe('Try again')
    expect(translate('pt-BR', 'sheets.pdf.openExternal')).toBe('Abrir no programa do sistema')
    expect(translate('en', 'sheets.pdf.openExternal')).toBe('Open in the system program')
    expect(translate('pt-BR', 'sheets.pdf.timeout')).toBe('demorou demais para abrir')
    expect(translate('en', 'sheets.pdf.timeout')).toBe('took too long to open')
  })
})
