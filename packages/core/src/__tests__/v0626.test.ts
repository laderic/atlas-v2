import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { translate } from '@atlas/core/locales'

/**
 * 0.6.26 — tutorial guiado atualizado com as coisas novas (pedido do
 * laderic: "atualiza o tutorial com as coisas novas"). O passeio foi de
 * 16 para 20 passos: Cards ganhou a imagem base, Mapas ganhou o pincel
 * de terreno com costa automática e um passo de carimbos (seleção
 * múltipla + Ctrl+Z), e entraram Documentos e Dados (bola flutuante,
 * radial, Dados Assimilação e histórico). Aqui fica a garantia de que
 * os passos existem nos dois idiomas, que as novidades estão nos
 * textos e que a tela do tutorial abre as seções novas. (0.6.35:
 * o passeio foi para 25 passos, na 0.6.36 para 27 e na 0.6.46 para
 * 32, com a Mesa de RPG — os números abaixo acompanharam.)
 */

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const stepText = (locale: 'pt-BR' | 'en', n: number) => translate(locale, `tutorial.step.${n}.text`)

describe('0.6.26 — tutorial com as coisas novas, pt/en', () => {
  it('os 32 passos têm título e texto nos dois idiomas', () => {
    for (let n = 1; n <= 32; n += 1) {
      for (const locale of ['pt-BR', 'en'] as const) {
        expect(translate(locale, `tutorial.step.${n}.title`)).not.toBe(`tutorial.step.${n}.title`)
        expect(stepText(locale, n)).not.toBe(`tutorial.step.${n}.text`)
        expect(stepText(locale, n).length).toBeGreaterThan(30)
      }
    }
  })

  it('Cards fala da imagem base; Mapas, do terreno e dos carimbos', () => {
    expect(stepText('pt-BR', 3)).toContain('imagem base')
    expect(stepText('en', 3)).toContain('base image')
    expect(stepText('pt-BR', 6)).toContain('costa automática')
    expect(stepText('en', 6)).toContain('automatic coastline')
    for (const locale of ['pt-BR', 'en'] as const) {
      expect(stepText(locale, 7)).toContain('Shift+clique'.replace('clique', locale === 'en' ? 'click' : 'clique'))
      expect(stepText(locale, 7)).toContain('Delete')
      expect(stepText(locale, 7)).toContain('Ctrl+Z')
    }
  })

  it('Documentos e Dados entraram, com Assimilação e histórico', () => {
    expect(translate('pt-BR', 'tutorial.step.20.title')).toBe('Arquivos')
    expect(translate('en', 'tutorial.step.20.title')).toBe('Files')
    expect(stepText('pt-BR', 20)).toContain('Ctrl+C')
    expect(stepText('en', 20)).toContain('Ctrl+C')
    expect(stepText('pt-BR', 21)).toContain('bolinha flutuante')
    expect(stepText('pt-BR', 21)).toContain('menu radial')
    expect(stepText('en', 21)).toContain('floating ball')
    expect(stepText('en', 21)).toContain('radial menu')
    for (const locale of ['pt-BR', 'en'] as const) {
      expect(stepText(locale, 22)).toContain('Assimilação')
      expect(stepText(locale, 22)).toContain('d6')
      expect(stepText(locale, 22)).toContain('d12')
    }
    expect(stepText('pt-BR', 22)).toContain('sucesso, fracasso e mudança')
    expect(stepText('en', 22)).toContain('success, failure and change')
  })

  it('a tela do tutorial abre as seções novas e mantém o pular', () => {
    const src = readFileSync(
      join(ROOT, 'apps/desktop/src/renderer/src/components/Tutorial.tsx'),
      'utf8',
    )
    expect(src).toContain("step(20, 'arquivos:documentos', 'arquivos')")
    expect(src).toContain("step(21, 'mesa:dados', 'mesa')")
    expect(src).toContain("step(22, 'mesa:dados', 'mesa')")
    expect(src).toContain('step(32)')
    expect(src).toContain("e.key === 'Escape'")
    expect(src).toContain("'tutorial.seen'")
  })
})
