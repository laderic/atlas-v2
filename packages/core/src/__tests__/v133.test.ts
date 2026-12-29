import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { enFeatures, ptFeatures } from '@atlas/core/locales/features'
import { enTutorial, ptTutorial } from '@atlas/core/locales/tutorial'
import { builderTitleFromAnswer, planBuilder, worldBuilders } from '@atlas/core/services/worldBuilders'

/**
 * 1.0.33 — construtores guiados (ideia da análise de concorrentes do
 * X): ecossistema, cultura, panteão e facções por perguntas, gerando
 * cards ligados nos tipos fixos que já existem. Pular pode, voltar
 * pode; resposta vazia não vira card.
 */

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const read = (rel: string) => readFileSync(join(root, rel), 'utf8').replace(/\r\n/g, '\n')

describe('1.0.33 — construtores: guias', () => {
  it('quatro guias temáticos pt/en com as mesmas perguntas e tipos existentes', () => {
    const pt = worldBuilders('pt-BR').filter((b) => b.group === 'tema')
    const en = worldBuilders('en').filter((b) => b.group === 'tema')
    expect(pt.map((b) => b.id)).toEqual(['ecossistema', 'cultura', 'panteao', 'faccoes'])
    expect(en.map((b) => b.id)).toEqual(pt.map((b) => b.id))
    for (let i = 0; i < pt.length; i++) {
      expect(en[i].questions.map((q) => q.id)).toEqual(pt[i].questions.map((q) => q.id))
      expect(pt[i].questions.length).toBeGreaterThanOrEqual(6)
    }
    const icons = new Set(pt.flatMap((b) => [b.mainTypeIcon, ...b.related.map((r) => r.typeIcon)]))
    expect([...icons].sort()).toEqual(
      ['book-open', 'briefcase', 'flag', 'languages', 'leaf', 'map-pin', 'paw-print', 'temple', 'user'].sort(),
    )
  })
})

describe('1.0.33 — construtores: plano de cards', () => {
  it('ecossistema gera lugar + flora + criatura ligados, com habitat', () => {
    const plan = planBuilder('pt-BR', 'ecossistema', {
      nome: 'Pântano das Lanternas',
      clima: 'Pântano',
      planta: 'Lírio-lanterna',
      animal: 'Sapo-de-vidro',
      ameaca: 'A seca que vem do norte',
    })
    expect(plan.main.title).toBe('Pântano das Lanternas')
    expect(plan.main.typeIcon).toBe('map-pin')
    expect(plan.main.contentText).toContain('A seca que vem do norte')
    expect(plan.related.map((r) => r.title)).toEqual(['Lírio-lanterna', 'Sapo-de-vidro'])
    expect(plan.related[0].properties.habitat).toBe('Pântano das Lanternas')
  })

  it('facção preenche líder e sede nas propriedades que já existem', () => {
    const plan = planBuilder('pt-BR', 'faccoes', {
      nome: 'Guilda dos Sinos',
      objetivo: 'Controlar os portos',
      lider: 'Vera Sino',
      sede: 'Torre dos Sinos',
      rival: 'Casa do Sal',
    })
    expect(plan.main.properties).toEqual({ lider: 'Vera Sino', sede: 'Torre dos Sinos' })
    expect(plan.related.map((r) => r.typeIcon)).toEqual(['user', 'map-pin', 'flag'])
  })

  it('pular tudo: só o card principal, com título reserva', () => {
    const plan = planBuilder('en', 'panteao', {})
    expect(plan.main.title).toBe('New pantheon')
    expect(plan.related).toEqual([])
    expect(plan.main.contentText).toBe('')
  })

  it('título curto sai do primeiro pedaço da resposta', () => {
    expect(builderTitleFromAnswer('Mãe Maré, a que afoga e devolve. Depois…')).toBe('Mãe Maré, a que afoga e devolve')
    expect(builderTitleFromAnswer('  ')).toBe('')
  })
})

describe('1.0.33 — telas, textos e versão', () => {
  it('botão ao lado do + Card e modal com voltar/pular/revisar', () => {
    expect(read('apps/desktop/src/renderer/src/components/CardViews.tsx')).toContain('GuidedBuildersButton')
    const modal = read('apps/desktop/src/renderer/src/components/GuidedBuilders.tsx')
    expect(modal).toContain('data-builder-open')
    expect(modal).toContain('data-builder-back')
    expect(modal).toContain('data-builder-skip')
    expect(modal).toContain('data-builder-review')
    expect(modal).toContain('addMention')
  })

  it('textos pt/en e tutorial', () => {
    expect(ptFeatures['builder.title']).toBeTruthy()
    expect(enFeatures['builder.title']).toBeTruthy()
    expect(ptTutorial['tutorial.step.3.text']).toContain('Construtores guiados')
    expect(enTutorial['tutorial.step.3.text']).toContain('Guided builders')
  })

  it('versão 1.0.33 no pacote, no lock (só campos do app) e no README', () => {
    const pkg = JSON.parse(read('package.json'))
    const lock = JSON.parse(read('package-lock.json'))
    expect(pkg.version).toBe('1.0.41')
    expect(lock.version).toBe('1.0.41')
    expect(lock.packages[''].version).toBe('1.0.41')
    expect(read('README.md')).toContain('Versão atual: **1.0.41**')
    expect(read('README.md')).toContain('Current version: **1.0.41**')
  })
})
