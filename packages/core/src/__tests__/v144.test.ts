import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  applyBuilderUpdate,
  builderPrefillFromCard,
  planBuilder,
  planBuilderUpdate,
  worldBuilders,
  type BuilderCardSnapshot,
} from '@atlas/core/services/worldBuilders'

/**
 * 1.0.44 — propriedade não despeja no textão (achado do laderic
 * testando o Passar pelo construtor: "ao refazer ele manda para
 * parte de historia tudo ate oq era para ir para as propriedades"
 * + "nos que ja começam tambem manda as coisas da propriedades
 * para a parte do textao"). Criando card novo e passando card
 * existente: resposta de propriedade vai só para a ficha, seção
 * de texto é só para pergunta de seção. Card antigo com a seção
 * duplicada da propriedade ganha a remoção dela como item
 * marcável no refazer; resposta que só estava na seção migra
 * para a ficha; seção com texto diferente é da pessoa e fica.
 */

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const read = (rel: string) => readFileSync(join(root, rel), 'utf8').replace(/\r\n/g, '\n')

describe('1.0.44 — criar novo: propriedade na ficha, seção na seção', () => {
  it('personagem nasce sem propriedade despejada no texto', () => {
    const plan = planBuilder('pt-BR', 'personagem', {
      nome: 'Silká',
      titulo: 'A Chama',
      idade: '27',
      ocupacao: 'Ferreira',
      aparencia: 'Cabelo preto.',
      comportamento: 'Calada.',
      habitos: 'Acorda cedo.',
      motivacao: 'Vingar o pai.',
      medo: 'Água funda.',
      segredo: 'É meio dragão.',
      passado: 'Nasceu na forja.',
      arco: 'Vai perdoar.',
      pai: 'Tomás Sino',
    })
    expect(plan.main.properties).toMatchObject({
      titulo: 'A Chama',
      idade: 27,
      ocupacao: 'Ferreira',
      aparencia: 'Cabelo preto.',
      passado: 'Nasceu na forja.',
      segredo: 'É meio dragão.',
    })
    // No textão só a lista de cards ligados.
    expect(plan.main.contentText).toBe('# Cards ligados\nPai: Tomás Sino')
  })

  it('nenhum guia despeja resposta de propriedade em seção', () => {
    for (const builder of worldBuilders('pt-BR')) {
      const answers: Record<string, string> = { nome: 'Teste' }
      for (const question of builder.questions) {
        if (question.id === 'nome' || question.date) continue
        answers[question.id] = question.numeric ? '7' : `RESP-${question.id}`
      }
      const plan = planBuilder('pt-BR', builder.id, answers)
      for (const [questionId] of Object.entries(builder.propertyMap ?? {})) {
        if (builder.shortProperties?.includes(questionId)) continue
        const question = builder.questions.find((item) => item.id === questionId)
        if (!question?.section) continue
        expect(
          plan.main.contentText,
          `${builder.id}/${questionId} não pode virar seção`,
        ).not.toContain(`# ${question.section}`)
      }
    }
  })

  it('pergunta de seção continua virando seção (lugar, magia)', () => {
    const lugar = planBuilder('pt-BR', 'lugar', {
      nome: 'Porto',
      descricao: 'Casas de pedra.',
      populacao: '12000',
      historia: 'Fundado por náufragos.',
    })
    expect(lugar.main.properties.populacao).toBe(12000)
    expect(lugar.main.contentText).toContain('# Descrição\nCasas de pedra.')
    expect(lugar.main.contentText).toContain('# História\nFundado por náufragos.')

    const magia = planBuilder('pt-BR', 'magia', {
      nome: 'Chama',
      tipo: 'Proteção',
      elemento: 'Fogo',
      efeito: 'Ilumina sem queimar.',
      custo: 'Cansa quem usa.',
      limite: 'Apaga em vento forte.',
      origem: 'Ensinada pela maré.',
    })
    expect(magia.main.properties).toMatchObject({
      tipo: 'Proteção',
      elemento: 'Fogo',
      efeito: 'Ilumina sem queimar.',
      custo: 'Cansa quem usa.',
    })
    expect(magia.main.contentText).not.toContain('# Efeito')
    expect(magia.main.contentText).not.toContain('# Custo')
    expect(magia.main.contentText).toContain('# Limites e falhas\nApaga em vento forte.')
    expect(magia.main.contentText).toContain('# Origem e história\nEnsinada pela maré.')
  })

  it('propriedade curta guarda o nome e a seção guarda o texto inteiro (cultura)', () => {
    const plan = planBuilder('pt-BR', 'cultura', {
      nome: 'Povo do Rio',
      onde: 'Costa do Sal. Nas margens do rio fundo, onde a maré manda.',
    })
    expect(plan.main.properties.regiao).toBe('Costa do Sal')
    expect(plan.main.contentText).toContain(
      '# Onde vivem\nCosta do Sal. Nas margens do rio fundo, onde a maré manda.',
    )
  })
})

describe('1.0.44 — refazer: propriedade na ficha, sem seção nova', () => {
  const manual: BuilderCardSnapshot = {
    title: 'Silká',
    properties: { titulo: 'A Chama', idade: 20 },
    contentText: 'Texto livre meu.\n\n# História\nHistória antiga da Silká.',
  }

  it('mudar propriedade propõe só a ficha; seção antiga vira limpeza marcável', () => {
    const baseline = builderPrefillFromCard('pt-BR', 'personagem', manual, [])
    const answers = {
      ...baseline.answers,
      titulo: 'A Chama Nova',
      idade: '27',
      aparencia: 'Cabelo preto.',
      segredo: 'É meio dragão.',
      passado: 'Nasceu na forja.',
    }
    const changes = planBuilderUpdate('pt-BR', 'personagem', {
      current: manual,
      baseline,
      answers,
      picked: {},
    })
    const ids = changes.map((change) => change.id).sort()
    expect(ids).toEqual([
      'prop:aparencia',
      'prop:idade',
      'prop:passado',
      'prop:segredo',
      'prop:titulo',
      'secao:passado',
    ])
    // A única seção proposta é a remoção da História antiga.
    const section = changes.find((change) => change.kind === 'section')
    expect(section?.after).toBe('')

    const applied = applyBuilderUpdate(
      'pt-BR',
      'personagem',
      manual,
      changes,
      changes.map((change) => change.id),
    )
    expect(applied.properties).toMatchObject({
      titulo: 'A Chama Nova',
      idade: 27,
      aparencia: 'Cabelo preto.',
      segredo: 'É meio dragão.',
      passado: 'Nasceu na forja.',
    })
    expect(applied.contentText).toBe('Texto livre meu.')
  })

  it('desmarcar a limpeza mantém a seção antiga; nada entra direto', () => {
    const baseline = builderPrefillFromCard('pt-BR', 'personagem', manual, [])
    const answers = { ...baseline.answers, passado: 'Nasceu na forja.' }
    const changes = planBuilderUpdate('pt-BR', 'personagem', {
      current: manual,
      baseline,
      answers,
      picked: {},
    })
    const applied = applyBuilderUpdate('pt-BR', 'personagem', manual, changes, ['prop:passado'])
    expect(applied.properties.passado).toBe('Nasceu na forja.')
    expect(applied.contentText).toContain('# História\nHistória antiga da Silká.')
  })

  it('card antigo duplicado: sem mudar nada, só a limpeza é proposta', () => {
    const old: BuilderCardSnapshot = {
      title: 'Vera',
      properties: { aparencia: 'Grisalha.', passado: 'Nasceu no porto.' },
      contentText:
        'Anotação minha.\n\n# Aparência\nGrisalha.\n\n# História\nNasceu no porto.\n\n# Cards ligados\nPai: Tomás',
    }
    const baseline = builderPrefillFromCard('pt-BR', 'personagem', old, [])
    const changes = planBuilderUpdate('pt-BR', 'personagem', {
      current: old,
      baseline,
      answers: baseline.answers,
      picked: {},
    })
    expect(changes.map((change) => change.id).sort()).toEqual([
      'secao:aparencia',
      'secao:passado',
    ])
    const applied = applyBuilderUpdate(
      'pt-BR',
      'personagem',
      old,
      changes,
      changes.map((change) => change.id),
    )
    expect(applied.contentText).toBe('Anotação minha.\n\n# Cards ligados\nPai: Tomás')
    expect(applied.properties).toEqual(old.properties)
  })

  it('resposta só na seção migra para a ficha, marcável', () => {
    const only: BuilderCardSnapshot = {
      title: 'Silká',
      properties: {},
      contentText: 'Livre.\n\n# História\nSó estava aqui.',
    }
    const baseline = builderPrefillFromCard('pt-BR', 'personagem', only, [])
    expect(baseline.answers.passado).toBe('Só estava aqui.')
    const changes = planBuilderUpdate('pt-BR', 'personagem', {
      current: only,
      baseline,
      answers: baseline.answers,
      picked: {},
    })
    expect(changes.map((change) => change.id).sort()).toEqual([
      'prop:passado',
      'secao:passado',
    ])
    const applied = applyBuilderUpdate(
      'pt-BR',
      'personagem',
      only,
      changes,
      changes.map((change) => change.id),
    )
    expect(applied.properties.passado).toBe('Só estava aqui.')
    expect(applied.contentText).toBe('Livre.')
  })

  it('seção com texto diferente da ficha é da pessoa e fica intacta', () => {
    const diff: BuilderCardSnapshot = {
      title: 'Vera',
      properties: { passado: 'Na ficha.' },
      contentText: '# História\nTexto meu diferente, escrito à mão.',
    }
    const baseline = builderPrefillFromCard('pt-BR', 'personagem', diff, [])
    const changes = planBuilderUpdate('pt-BR', 'personagem', {
      current: diff,
      baseline,
      answers: { ...baseline.answers, passado: 'Novo passado.' },
      picked: {},
    })
    expect(changes.map((change) => change.id)).toEqual(['prop:passado'])
    const applied = applyBuilderUpdate(
      'pt-BR',
      'personagem',
      diff,
      changes,
      changes.map((change) => change.id),
    )
    expect(applied.properties.passado).toBe('Novo passado.')
    expect(applied.contentText).toBe('# História\nTexto meu diferente, escrito à mão.')
  })

  it('pergunta de seção no refazer continua indo para a seção certa', () => {
    const lugar: BuilderCardSnapshot = {
      title: 'Porto',
      properties: { populacao: 9000 },
      contentText: '# História\nHistória antiga do porto.',
    }
    const baseline = builderPrefillFromCard('pt-BR', 'lugar', lugar, [])
    const answers = {
      ...baseline.answers,
      populacao: '12000',
      descricao: 'Casas de pedra.',
      historia: 'Fundado por náufragos.',
    }
    const changes = planBuilderUpdate('pt-BR', 'lugar', {
      current: lugar,
      baseline,
      answers,
      picked: {},
    })
    expect(changes.map((change) => change.id).sort()).toEqual([
      'prop:populacao',
      'secao:descricao',
      'secao:historia',
    ])
    const applied = applyBuilderUpdate(
      'pt-BR',
      'lugar',
      lugar,
      changes,
      changes.map((change) => change.id),
    )
    expect(applied.properties.populacao).toBe(12000)
    expect(applied.contentText).toContain('# História\nFundado por náufragos.')
    expect(applied.contentText).toContain('# Descrição\nCasas de pedra.')
    expect(applied.contentText).not.toContain('12000')
  })
})

describe('1.0.44 — versão', () => {
  it('versão 1.0.44 no pacote, no lock (só campos do app) e no README', () => {
    const pkg = JSON.parse(read('package.json'))
    const lock = JSON.parse(read('package-lock.json'))
    expect(pkg.version).toBe('1.0.44')
    expect(lock.version).toBe('1.0.44')
    expect(lock.packages[''].version).toBe('1.0.44')
    expect(read('README.md')).toContain('Versão atual: **1.0.44**')
    expect(read('README.md')).toContain('Current version: **1.0.44**')
  })
})
