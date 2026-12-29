import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { enFeatures, ptFeatures } from '@atlas/core/locales/features'
import { enTutorial, ptTutorial } from '@atlas/core/locales/tutorial'
import { DEFAULT_CARD_TYPES } from '@atlas/core/services/store'
import { planBuilder, worldBuilders } from '@atlas/core/services/worldBuilders'

/**
 * 1.0.40 — construtor guiado para cada tipo de card (pedido do
 * laderic: "um para cada tipo de card e n só aqueles"): os 14 tipos
 * fixos ganham guia por perguntas, ao lado dos quatro temáticos da
 * 1.0.33, preenchendo as propriedades que o tipo já tem e ligando
 * cards — escolhendo um que já existe ou criando um novo ligado.
 */

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const read = (rel: string) => readFileSync(join(root, rel), 'utf8').replace(/\r\n/g, '\n')

const TYPE_IDS = [
  'personagem', 'lugar', 'faccao', 'item', 'criatura', 'lendas',
  'conhecimentos', 'magia', 'doenca', 'idioma', 'flora', 'artefatos',
  'profissao', 'religiao',
]

describe('1.0.40 — um construtor para cada tipo', () => {
  it('14 tipos + 4 temas, pt/en com as mesmas perguntas', () => {
    const pt = worldBuilders('pt-BR')
    const en = worldBuilders('en')
    expect(pt.filter((b) => b.group === 'tipo').map((b) => b.id)).toEqual(TYPE_IDS)
    expect(pt.filter((b) => b.group === 'tema').map((b) => b.id)).toEqual([
      'ecossistema', 'cultura', 'panteao', 'faccoes',
    ])
    expect(en.map((b) => b.id)).toEqual(pt.map((b) => b.id))
    for (let i = 0; i < pt.length; i++) {
      expect(en[i].questions.map((q) => q.id)).toEqual(pt[i].questions.map((q) => q.id))
      expect(en[i].related.map((r) => r.questionId)).toEqual(pt[i].related.map((r) => r.questionId))
      expect(pt[i].questions.length).toBeGreaterThanOrEqual(6)
      expect(pt[i].questions[0].id).toBe('nome')
    }
  })

  it('cada tipo nasce no tipo fixo certo e só usa ícones que existem', () => {
    const byKey = new Map(DEFAULT_CARD_TYPES.map((t) => [t.key, t]))
    expect(byKey.size).toBe(14)
    const icons = new Set(DEFAULT_CARD_TYPES.map((t) => t.icon))
    for (const builder of worldBuilders('pt-BR')) {
      expect(icons.has(builder.mainTypeIcon)).toBe(true)
      for (const rel of builder.related) expect(icons.has(rel.typeIcon)).toBe(true)
      if (builder.group === 'tipo') {
        expect(builder.mainTypeIcon).toBe(byKey.get(builder.id)?.icon)
      }
    }
  })

  it('propriedades preenchidas são campos que o tipo já tem', () => {
    const schemaKeys = new Map(
      DEFAULT_CARD_TYPES.map((t) => [t.icon, new Set(t.schema.map((f) => f.key))]),
    )
    for (const builder of worldBuilders('pt-BR')) {
      const fields = schemaKeys.get(builder.mainTypeIcon) ?? new Set()
      for (const key of Object.values(builder.propertyMap ?? {})) {
        expect(fields.has(key), `${builder.id}.${key}`).toBe(true)
      }
      for (const rel of builder.related) {
        if (rel.propertyKey) expect(fields.has(rel.propertyKey), `${builder.id}.${rel.propertyKey}`).toBe(true)
        // Pergunta ligada existe nas perguntas do guia.
        expect(builder.questions.some((q) => q.id === rel.questionId)).toBe(true)
      }
    }
  })
})

describe('1.0.40 — plano de cada tipo', () => {
  it('personagem preenche campos profundos e liga família (id) e lugar', () => {
    const plan = planBuilder('pt-BR', 'personagem', {
      nome: 'Vera Sino',
      ocupacao: 'Capitã do porto',
      motivacao: 'Proteger a torre',
      medo: 'O mar aberto',
      familia: 'Tomás Sino',
      onde: 'Torre dos Sinos',
    })
    expect(plan.main.typeIcon).toBe('user')
    expect(plan.main.properties).toEqual({
      ocupacao: 'Capitã do porto',
      motivacao: 'Proteger a torre',
      medo: 'O mar aberto',
    })
    expect(plan.related.map((r) => [r.title, r.typeIcon, r.propertyKey, r.propertyKind])).toEqual([
      ['Tomás Sino', 'user', 'pai', 'card'],
      ['Torre dos Sinos', 'map-pin', undefined, undefined],
    ])
  })

  it('magia preenche tipo/elemento/efeito/custo/dificuldade e liga quem usa', () => {
    const plan = planBuilder('pt-BR', 'magia', {
      nome: 'Chama que Não Queima',
      tipo: 'Proteção',
      elemento: 'Fogo',
      efeito: 'Ilumina sem queimar',
      custo: 'Uma lembrança',
      dificuldade: 'Difícil',
      quem: 'Vera Sino',
      onde: 'Torre dos Sinos',
    })
    expect(plan.main.properties).toEqual({
      tipo: 'Proteção',
      elemento: 'Fogo',
      efeito: 'Ilumina sem queimar',
      custo: 'Uma lembrança',
      dificuldade: 'Difícil',
    })
    expect(plan.related.map((r) => r.typeIcon)).toEqual(['user', 'map-pin'])
  })

  it('número vira número; texto no lugar do número não entra na propriedade', () => {
    const lugar = planBuilder('pt-BR', 'lugar', { nome: 'Porto', populacao: '12000', regiao: 'Costa do Sal' })
    expect(lugar.main.properties.populacao).toBe(12000)
    expect(lugar.main.properties.regiao).toBe('Costa do Sal')
    const item = planBuilder('en', 'item', { nome: 'Key', valor: 'a lot', quantidade: 'Single' })
    expect(item.main.properties.valor).toBeUndefined()
    expect(item.main.properties.quantidade).toBe('Single')
  })

  it('pular tudo em qualquer tipo: só o principal, título reserva', () => {
    for (const id of TYPE_IDS) {
      const plan = planBuilder('pt-BR', id as never, {})
      expect(plan.related).toEqual([])
      expect(plan.main.title.length).toBeGreaterThan(0)
    }
  })

  it('os quatro temáticos continuam iguais', () => {
    const plan = planBuilder('pt-BR', 'faccoes', {
      nome: 'Guilda dos Sinos',
      lider: 'Vera Sino',
      sede: 'Torre dos Sinos',
      rival: 'Casa do Sal',
    })
    expect(plan.main.properties).toEqual({ lider: 'Vera Sino', sede: 'Torre dos Sinos' })
    expect(plan.related.map((r) => r.typeIcon)).toEqual(['user', 'map-pin', 'flag'])
  })
})

describe('1.0.40 — tela, textos e versão', () => {
  it('lista agrupada por tipo e tema, com escolher card existente', () => {
    const modal = read('apps/desktop/src/renderer/src/components/GuidedBuilders.tsx')
    expect(modal).toContain("choiceGrid('tipo'")
    expect(modal).toContain("choiceGrid('tema'")
    expect(modal).toContain('data-builder-choice')
    expect(modal).toContain('CardPickerField')
    expect(modal).toContain('data-builder-pick-existing')
    expect(modal).toContain('picked[rel.questionId]')
    // Modo jogador continua sem o botão.
    expect(modal).toContain('if (readOnly) return null')
  })

  it('textos pt/en e tutorial', () => {
    expect(ptFeatures['builder.byType']).toBeTruthy()
    expect(enFeatures['builder.byType']).toBeTruthy()
    expect(ptFeatures['builder.pickExisting']).toBeTruthy()
    expect(enFeatures['builder.pickExisting']).toBeTruthy()
    expect(ptTutorial['tutorial.step.3.text']).toContain('um para cada tipo de card')
    expect(enTutorial['tutorial.step.3.text']).toContain('one for each card type')
  })

  it('versão 1.0.40 no pacote, no lock (só campos do app) e no README', () => {
    const pkg = JSON.parse(read('package.json'))
    const lock = JSON.parse(read('package-lock.json'))
    expect(pkg.version).toBe('1.0.41')
    expect(lock.version).toBe('1.0.41')
    expect(lock.packages[''].version).toBe('1.0.41')
    expect(read('README.md')).toContain('Versão atual: **1.0.41**')
    expect(read('README.md')).toContain('Current version: **1.0.41**')
  })
})
