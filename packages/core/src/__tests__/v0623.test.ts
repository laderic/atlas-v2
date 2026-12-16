import { describe, expect, it } from 'vitest'
import { translate } from '@atlas/core/locales'

/**
 * 0.6.23 — copiar texto do PDF nos Documentos (pedido do laderic:
 * pegar um documento com história de personagem e copiar). A camada
 * de texto selecionável é do visualizador do desktop (pdf.js por cima
 * do desenho da página); aqui fica o texto novo da dica na barra do
 * visualizador, nos dois idiomas.
 */
describe('0.6.23 — dica de selecionar texto do PDF, pt/en', () => {
  it('texto da dica existe nos dois idiomas', () => {
    expect(translate('pt-BR', 'sheets.pdf.selectHint')).toBe('selecione o texto com o mouse para copiar')
    expect(translate('en', 'sheets.pdf.selectHint')).toBe('select text with the mouse to copy it')
  })
})
