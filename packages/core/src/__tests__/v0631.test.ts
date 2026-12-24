import { describe, expect, it } from 'vitest'
import { translate } from '@atlas/core/locales'
import {
  addMention,
  docFromText,
  docInlineSegments,
  docText,
  parseInlineMentions,
  setBodyText,
} from '@atlas/core/services/content'
import { mentionSummaryText, stripSecretMentions } from '@atlas/core/services/secrets'

/**
 * 0.6.31 — Menção em linha com cartãozinho no hover: um texto só
 * (antes o editor em cima e a "Leitura" embaixo repetiam o texto),
 * menção azul e tag laranja no próprio texto, cartãozinho ao passar
 * o mouse. Aqui fica a regra pura: separar o texto em pedaços, o
 * fundo do editor espelhando o texto editável e o resumo do cartão
 * limpo de segredo.
 */

const cards = [
  { id: 'ikarus', title: 'Ikarus Kaice' },
  { id: 'ana', title: 'Ana' },
  { id: 'ana-darc', title: "Ana D'Arc" },
]

describe('0.6.31 — menção em linha com cartãozinho', () => {
  it('separa menção e tag do texto puro, título mais longo primeiro', () => {
    const segs = parseInlineMentions("O @Ikarus Kaice viu a @Ana D'Arc e a @Ana. #vivo #Meio-Sangue", cards)
    expect(segs).toEqual([
      { kind: 'text', text: 'O ' },
      { kind: 'mention', text: '@Ikarus Kaice', cardId: 'ikarus', label: 'Ikarus Kaice' },
      { kind: 'text', text: ' viu a ' },
      { kind: 'mention', text: "@Ana D'Arc", cardId: 'ana-darc', label: "Ana D'Arc" },
      { kind: 'text', text: ' e a ' },
      { kind: 'mention', text: '@Ana', cardId: 'ana', label: 'Ana' },
      { kind: 'text', text: '. ' },
      { kind: 'tag', text: '#vivo', tag: 'vivo' },
      { kind: 'text', text: ' ' },
      { kind: 'tag', text: '#Meio-Sangue', tag: 'meio-sangue' },
    ])
    // Juntando os pedaços, volta o texto exato (fundo alinhado ao editor).
    expect(segs.map((s) => s.text).join('')).toBe("O @Ikarus Kaice viu a @Ana D'Arc e a @Ana. #vivo #Meio-Sangue")
  })

  it('card fora da lista (secreto no modo jogador) não vira menção', () => {
    const segs = parseInlineMentions('O @Vilão Secreto chegou. #oculto', cards)
    expect(segs.some((s) => s.kind === 'mention')).toBe(false)
    expect(segs.map((s) => s.text).join('')).toBe('O @Vilão Secreto chegou. #oculto')
  })

  it('fundo do editor espelha o docText e carrega o id da menção', () => {
    let doc = docFromText('Primeira linha.\nO @Ikarus Kaice chegou #vivo')
    doc = addMention(doc, 'ikarus', 'Ikarus Kaice')
    doc = setBodyText(doc, docText(doc), ['vivo'])
    const segs = docInlineSegments(doc)
    expect(segs.map((s) => s.text).join('')).toBe(docText(doc))
    expect(segs).toContainEqual({ kind: 'mention', text: '@Ikarus Kaice', cardId: 'ikarus', label: 'Ikarus Kaice' })
    expect(segs).toContainEqual({ kind: 'tag', text: '#vivo', tag: 'vivo' })
  })

  it('resumo do cartãozinho sai limpo de segredo e sem @', () => {
    const doc = docFromText('Protagonista. O semideus que enfrenta @Ana. ||Ele é o vilão.|| E continua.')
    expect(mentionSummaryText(doc)).toBe('Protagonista. O semideus que enfrenta Ana. E continua.')
    const open = docFromText('Começo público. ||segredo sem fechar')
    expect(mentionSummaryText(open)).toBe('Começo público.')
    const long = docFromText('palavra '.repeat(80))
    const summary = mentionSummaryText(long)
    expect(summary.length).toBeLessThanOrEqual(221)
    expect(summary.endsWith('…')).toBe(true)
  })

  it('menção a card secreto sai do texto puro no modo jogador', () => {
    expect(stripSecretMentions('Sem saber do @Vilão Oculto, ela sorriu.', ['Vilão Oculto'])).toBe(
      'Sem saber do, ela sorriu.',
    )
    expect(stripSecretMentions('O @Ana viu.', ['Vilão Oculto'])).toBe('O @Ana viu.')
  })

  it('textos do cartãozinho em pt e en', () => {
    expect(translate('pt-BR', 'mention.editHere')).toBe('Editar aqui')
    expect(translate('en', 'mention.editHere')).toBe('Edit here')
    expect(translate('pt-BR', 'mention.tagCount', { count: 3 })).toContain('3')
    expect(translate('en', 'mention.openCard')).toBe('Open card')
  })
})
