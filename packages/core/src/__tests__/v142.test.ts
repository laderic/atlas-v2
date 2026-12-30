import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { enFeatures, ptFeatures } from '@atlas/core/locales/features'
import { enTutorial, ptTutorial } from '@atlas/core/locales/tutorial'
import { DEFAULT_CARD_TYPES } from '@atlas/core/services/store'
import { builderDateFromAnswer, planBuilder, worldBuilders } from '@atlas/core/services/worldBuilders'

/**
 * 1.0.42 — construtores refeitos abrangendo tudo (pedido do
 * laderic: "tem coisas da ficha que ele n abrange como propriedades
 * e tudo mais como historia e tals, tem como refazer mas dessa vez
 * abranger tudo"): cada guia cobre TODAS as propriedades do tipo e
 * as seções de texto dele, em etapas — básico, detalhes, história
 * e ligações — podendo pular pergunta ou etapa inteira.
 */

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const read = (rel: string) => readFileSync(join(root, rel), 'utf8').replace(/\r\n/g, '\n')

const STAGES = ['basico', 'detalhes', 'historia', 'ligacoes']

describe('1.0.42 — cobertura total de cada tipo', () => {
  it('cada tipo cobre todas as propriedades da ficha, sem sobrar nem inventar', () => {
    const byKey = new Map(DEFAULT_CARD_TYPES.map((t) => [t.key, t]))
    for (const builder of worldBuilders('pt-BR').filter((b) => b.group === 'tipo')) {
      const schema = byKey.get(builder.id)?.schema ?? []
      const covered = new Set<string>([
        ...Object.values(builder.propertyMap ?? {}),
        ...builder.related.flatMap((r) => (r.propertyKey ? [r.propertyKey] : [])),
      ])
      expect([...covered].sort(), builder.id).toEqual(schema.map((f) => f.key).sort())
    }
  })

  it('personagem cobre título, idade, nascimento, morte, pai, mãe, cônjuge, arco, passado, hábitos e comportamento', () => {
    const builder = worldBuilders('pt-BR').find((b) => b.id === 'personagem')
    const ids = builder?.questions.map((item) => item.id) ?? []
    for (const id of [
      'titulo', 'idade', 'nascimento', 'morte', 'pai', 'mae', 'conjuge',
      'arco', 'passado', 'habitos', 'comportamento',
    ]) {
      expect(ids, id).toContain(id)
    }
    expect(builder?.questions.find((item) => item.id === 'nascimento')?.date).toBe(true)
    expect(builder?.questions.find((item) => item.id === 'idade')?.numeric).toBe(true)
  })

  it('todo guia tem as quatro etapas, na ordem, e seção de história', () => {
    for (const builder of worldBuilders('pt-BR')) {
      const stages = builder.questions.map((item) => item.stage)
      expect(new Set(stages), builder.id).toEqual(new Set(STAGES))
      // Etapas agrupadas (nenhuma volta depois de sair), começando no
      // básico e terminando nas ligações — a ordem do meio pode
      // seguir a lógica do guia (nas Lendas, a história vem antes
      // dos detalhes).
      const groups = stages.filter((stage, index) => index === 0 || stage !== stages[index - 1])
      expect(new Set(groups).size, builder.id).toBe(groups.length)
      expect(groups[0], builder.id).toBe('basico')
      expect(groups[groups.length - 1], builder.id).toBe('ligacoes')
      expect(
        builder.questions.some((item) => item.stage === 'historia' && item.section),
        builder.id,
      ).toBe(true)
      expect(builder.questions.length, builder.id).toBeGreaterThanOrEqual(10)
    }
  })

  it('pt/en com as mesmas perguntas, etapas e ligações', () => {
    const pt = worldBuilders('pt-BR')
    const en = worldBuilders('en')
    expect(en.map((b) => b.id)).toEqual(pt.map((b) => b.id))
    for (let i = 0; i < pt.length; i++) {
      expect(en[i].questions.map((item) => [item.id, item.stage])).toEqual(
        pt[i].questions.map((item) => [item.id, item.stage]),
      )
      expect(en[i].related.map((r) => r.questionId)).toEqual(pt[i].related.map((r) => r.questionId))
      for (const item of pt[i].questions) expect(item.label.length).toBeGreaterThan(0)
      for (const item of en[i].questions) expect(item.label.length).toBeGreaterThan(0)
    }
  })
})

describe('1.0.42 — plano completo', () => {
  it('personagem nasce com a ficha cheia, história em seção e família ligada', () => {
    const plan = planBuilder('pt-BR', 'personagem', {
      nome: 'Vera Sino',
      titulo: 'Capitã do Porto',
      idade: '34',
      nascimento: JSON.stringify({ day: 15, month: 2, year: 320 }),
      ocupacao: 'Capitã do porto',
      aparencia: 'Cabelo grisalho preso, cicatriz no queixo.',
      comportamento: 'Direta, ri alto, não tolera atraso.',
      habitos: 'Acorda antes do sino, chá amargo toda manhã.',
      motivacao: 'Proteger a torre',
      medo: 'O mar aberto',
      segredo: 'Esconde o irmão foragido.',
      passado: 'Nasceu no porto, perdeu a mãe na febre das lanternas e subiu de grumete a capitã.',
      arco: 'Aprender a confiar de novo.',
      pai: 'Tomás Sino',
      mae: 'Lúcia Sino',
      conjuge: 'Rui Maré',
      onde: 'Torre dos Sinos',
    })
    expect(plan.main.properties).toEqual({
      titulo: 'Capitã do Porto',
      idade: 34,
      nascimento: { day: 15, month: 2, year: 320 },
      ocupacao: 'Capitã do porto',
      aparencia: 'Cabelo grisalho preso, cicatriz no queixo.',
      comportamento: 'Direta, ri alto, não tolera atraso.',
      habitos: 'Acorda antes do sino, chá amargo toda manhã.',
      motivacao: 'Proteger a torre',
      medo: 'O mar aberto',
      segredo: 'Esconde o irmão foragido.',
      passado: 'Nasceu no porto, perdeu a mãe na febre das lanternas e subiu de grumete a capitã.',
      arco: 'Aprender a confiar de novo.',
    })
    expect(plan.related.map((r) => [r.title, r.propertyKey, r.propertyKind])).toEqual([
      ['Tomás Sino', 'pai', 'card'],
      ['Lúcia Sino', 'mae', 'card'],
      ['Rui Maré', 'conjuge', 'card'],
      ['Torre dos Sinos', undefined, undefined],
    ])
    // Propriedade vai só para a ficha, sem despejar no textão
    // (1.0.44): no texto só a lista de cards ligados.
    expect(plan.main.contentText).not.toContain('# História')
    expect(plan.main.contentText).not.toContain('# Aparência')
    expect(plan.main.contentText).not.toContain('# Segredo')
    expect(plan.main.contentText).not.toContain('Nasceu no porto, perdeu')
    expect(plan.main.contentText).toContain('# Cards ligados\nPai: Tomás Sino')
    expect(plan.main.contentText).not.toContain('Capitã do Porto\n')
    expect(plan.main.contentText).not.toContain('# Título')
  })

  it('data inválida não entra na propriedade; data sem ano entra', () => {
    expect(builderDateFromAnswer('15 de março')).toBeNull()
    expect(builderDateFromAnswer(JSON.stringify({ day: 0, month: 2, year: 320 }))).toBeNull()
    expect(builderDateFromAnswer(JSON.stringify({ day: 15, month: 2, year: null }))).toEqual({
      day: 15,
      month: 2,
      year: null,
    })
    const plan = planBuilder('pt-BR', 'personagem', {
      nome: 'Vera',
      nascimento: 'não sei',
      morte: JSON.stringify({ day: 1, month: 0, year: null }),
    })
    expect(plan.main.properties.nascimento).toBeUndefined()
    expect(plan.main.properties.morte).toEqual({ day: 1, month: 0, year: null })
  })

  it('lugar e magia nascem com seções de história e propriedades', () => {
    const lugar = planBuilder('pt-BR', 'lugar', {
      nome: 'Porto das Marés',
      descricao: 'Casas de pedra descendo para o cais.',
      populacao: '12000',
      historia: 'Fundado por náufragos, queimou duas vezes.',
      regiao: 'Costa do Sal',
      governante: 'Casa do Sal',
    })
    expect(lugar.main.properties).toEqual({ populacao: 12000, regiao: 'Costa do Sal' })
    expect(lugar.main.contentText).toContain('# Descrição\nCasas de pedra')
    expect(lugar.main.contentText).toContain('# História\nFundado por náufragos')

    const magia = planBuilder('en', 'magia', {
      nome: 'Flame',
      tipo: 'Protection',
      origem: 'Taught by the tide itself.',
      escola: 'Order of Cartographers',
    })
    expect(magia.main.properties.tipo).toBe('Protection')
    expect(magia.main.contentText).toContain('# Origin and history\nTaught by the tide')
    expect(magia.related.map((r) => r.typeIcon)).toEqual(['flag'])
  })

  it('pular tudo continua nascendo só o principal, em qualquer guia', () => {
    for (const builder of worldBuilders('pt-BR')) {
      const plan = planBuilder('pt-BR', builder.id, {})
      expect(plan.related).toEqual([])
      expect(plan.main.properties).toEqual({})
      expect(plan.main.title.length).toBeGreaterThan(0)
    }
  })
})

describe('1.0.42 — tela, textos e versão', () => {
  it('etapa visível, pular etapa e campo de data na tela', () => {
    const modal = read('apps/desktop/src/renderer/src/components/GuidedBuilders.tsx')
    expect(modal).toContain('data-builder-stage')
    expect(modal).toContain('data-builder-skip-stage')
    expect(modal).toContain('data-builder-date')
    expect(modal).toContain('DateFieldInput')
    expect(modal).toContain('builderDateFromAnswer')
    expect(modal).toContain('if (readOnly) return null')
  })

  it('textos pt/en das etapas e tutorial', () => {
    for (const stage of STAGES) {
      expect(ptFeatures[`builder.stage.${stage}` as never]).toBeTruthy()
      expect(enFeatures[`builder.stage.${stage}` as never]).toBeTruthy()
    }
    expect(ptFeatures['builder.skipStage']).toBeTruthy()
    expect(enFeatures['builder.skipStage']).toBeTruthy()
    expect(ptTutorial['tutorial.step.3.text']).toContain('abrangendo todas as propriedades')
    expect(enTutorial['tutorial.step.3.text']).toContain('covering every property')
  })

  it('versão 1.0.42 no pacote, no lock (só campos do app) e no README', () => {
    const pkg = JSON.parse(read('package.json'))
    const lock = JSON.parse(read('package-lock.json'))
    expect(pkg.version).toBe('1.0.44')
    expect(lock.version).toBe('1.0.44')
    expect(lock.packages[''].version).toBe('1.0.44')
    expect(read('README.md')).toContain('Versão atual: **1.0.44**')
    expect(read('README.md')).toContain('Current version: **1.0.44**')
  })
})
