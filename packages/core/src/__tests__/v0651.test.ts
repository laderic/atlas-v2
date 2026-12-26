import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { translate } from '@atlas/core/locales'

/**
 * 0.6.51 — organização pedida pelo laderic vendo o print da seção
 * Cards: Cards é só cards (Lista | Tabela | Quadro | Galeria), sem a
 * home do mundo junto (banner, mapa em destaque, Fixados e grafo
 * ficam só na seção Mundos), e a Galeria saiu da barra lateral —
 * ela é a visão Galeria dos cards. Gerenciar mídia continua na
 * Biblioteca, que segue na barra. Sem migração.
 */

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')

function readSource(...parts: string[]): string {
  return readFileSync(join(ROOT, ...parts), 'utf8').replace(/\r\n/g, '\n')
}

describe('0.6.51 — Cards só com cards, Galeria sem aba própria', () => {
  it('a barra lateral não tem mais a aba Galeria, mas mantém a Biblioteca', () => {
    const nav = readSource('apps/desktop/src/renderer/src/components/IconNav.tsx')
    expect(nav).not.toContain("id: 'galeria'")
    expect(nav).not.toContain('nav.galeria')
    expect(nav).toContain("id: 'biblioteca'")
    expect(nav).toContain("id: 'cards'")
    expect(nav).toContain("id: 'mundos'")
  })

  it('a seção Cards não renderiza a home nem o banner; a home fica nos Mundos', () => {
    const app = readSource('apps/desktop/src/renderer/src/App.tsx')
    // Banner fora da seção Cards.
    expect(app).toContain("section !== 'cards' && section !== 'biblioteca'")
    // A home só aparece na seção Mundos, não no painel ao lado da lista.
    expect(app).toContain("section === 'mundos' && !selectedCard")
    expect(app.match(/<WorldHome/g)).toHaveLength(1)
    // Sem card selecionado, o painel convida a escolher um card.
    expect(app).toContain("t('home.noCard.title')")
    // A tela antiga da Galeria não é mais importada nem renderizada.
    expect(app).not.toContain("section === 'galeria'")
    expect(app).not.toContain('components/Gallery')
    expect(existsSync(join(ROOT, 'apps/desktop/src/renderer/src/components/Gallery.tsx'))).toBe(false)
  })

  it('textos pt/en do painel vazio e do tutorial explicam a organização', () => {
    expect(translate('pt-BR', 'home.noCard.title')).toBe('Escolha um card')
    expect(translate('en', 'home.noCard.title')).toBe('Pick a card')
    expect(translate('pt-BR', 'tutorial.step.3.text')).toContain('Nesta seção é só card')
    expect(translate('en', 'tutorial.step.3.text')).toContain('This section is cards only')
    // A visão Galeria dos cards continua existindo nas abas.
    expect(translate('pt-BR', 'cards.view.galeria')).toBe('Galeria')
    expect(translate('en', 'cards.view.galeria')).toBe('Gallery')
  })
})
