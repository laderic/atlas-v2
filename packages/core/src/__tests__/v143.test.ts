import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { enFeatures, ptFeatures } from '@atlas/core/locales/features'
import { enTutorial, ptTutorial } from '@atlas/core/locales/tutorial'
import {
  applyBuilderUpdate,
  builderForTypeIcon,
  builderPrefillFromCard,
  planBuilder,
  planBuilderUpdate,
  worldBuilders,
  type BuilderCardSnapshot,
} from '@atlas/core/services/worldBuilders'

/**
 * 1.0.43 — card já criado passando pelo construtor de novo (pedido
 * do laderic: "os construtores criam novos cards e eles ja criados
 * n da para passar os construtorres denovo" + "coloca para poder
 * escolher ta, n ser direto"): guia do tipo abre preenchido com o
 * que o card tem hoje e cada mudança proposta é marcável por si na
 * revisão — só o marcado entra, no mesmo card, sem apagar texto
 * próprio nem duplicar ligação.
 */

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const read = (rel: string) => readFileSync(join(root, rel), 'utf8').replace(/\r\n/g, '\n')

const vera: BuilderCardSnapshot = {
  title: 'Vera Sino',
  properties: {
    titulo: 'Capitã do Porto',
    idade: 34,
    nascimento: { day: 15, month: 2, year: 320 },
    ocupacao: 'Capitã do porto',
    aparencia: 'Cabelo grisalho preso.',
    passado: 'Nasceu no porto e subiu de grumete a capitã.',
    pai: 'tomas-id',
  },
  contentText: [
    'Anotação minha que não é do construtor: ela odeia chá frio.',
    '',
    '# Aparência',
    'Cabelo grisalho preso.',
    '',
    '# História',
    'Nasceu no porto e subiu de grumete a capitã.',
    '',
    '# Cards ligados',
    'Pai: Tomás Sino',
    'Onde vive: Torre dos Sinos',
    '',
    'Outra anotação própria no fim, fora de seção.',
  ].join('\n'),
}

const existing = [
  { id: 'tomas-id', title: 'Tomás Sino', typeIcon: 'user' },
  { id: 'torre-id', title: 'Torre dos Sinos', typeIcon: 'map-pin' },
]

describe('1.0.43 — guia abre preenchido com o que o card tem', () => {
  it('cada tipo fixo tem construtor pelo ícone; tema e sem tipo, não', () => {
    for (const builder of worldBuilders('pt-BR').filter((b) => b.group === 'tipo')) {
      expect(builderForTypeIcon('pt-BR', builder.mainTypeIcon)?.id).toBe(builder.id)
    }
    expect(builderForTypeIcon('pt-BR', null)).toBeNull()
    expect(builderForTypeIcon('pt-BR', 'icone-inventado')).toBeNull()
  })

  it('propriedades, data, seções e ligações atuais voltam nas respostas', () => {
    const prefill = builderPrefillFromCard('pt-BR', 'personagem', vera, existing)
    expect(prefill.answers.nome).toBe('Vera Sino')
    expect(prefill.answers.titulo).toBe('Capitã do Porto')
    expect(prefill.answers.idade).toBe('34')
    expect(JSON.parse(prefill.answers.nascimento)).toEqual({ day: 15, month: 2, year: 320 })
    expect(prefill.answers.passado).toContain('grumete a capitã')
    // Pai guarda id na propriedade: volta marcado no card de verdade.
    expect(prefill.answers.pai).toBe('Tomás Sino')
    expect(prefill.picked.pai).toEqual({ id: 'tomas-id', title: 'Tomás Sino' })
    // Onde vive só está na seção de ligados: volta e marca o existente.
    expect(prefill.answers.onde).toBe('Torre dos Sinos')
    expect(prefill.picked.onde).toEqual({ id: 'torre-id', title: 'Torre dos Sinos' })
  })

  it('linha de ligados com menções grudadas volta com o título limpo', () => {
    const polluted: BuilderCardSnapshot = {
      ...vera,
      contentText: vera.contentText.replace(
        'Onde vive: Torre dos Sinos',
        'Onde vive: Torre dos Sinos @Tomás Sino @Torre dos Sinos',
      ),
    }
    const prefill = builderPrefillFromCard('pt-BR', 'personagem', polluted, existing)
    expect(prefill.answers.onde).toBe('Torre dos Sinos')
    expect(prefill.picked.onde).toEqual({ id: 'torre-id', title: 'Torre dos Sinos' })
  })

  it('seção em inglês também é reconhecida no guia em português', () => {
    const enCard: BuilderCardSnapshot = {
      title: 'Flame',
      properties: { tipo: 'Protection' },
      contentText: '# Limits and failures\nIt goes out in strong wind.\n\n# Linked cards\nWho uses it: Vera Bell\n',
    }
    const prefill = builderPrefillFromCard('pt-BR', 'magia', enCard, [
      { id: 'vera-id', title: 'Vera Bell', typeIcon: 'user' },
    ])
    expect(prefill.answers.limite).toContain('strong wind')
    expect(prefill.picked.quem).toEqual({ id: 'vera-id', title: 'Vera Bell' })
  })

  it('card nascido do construtor volta com as mesmas respostas (ida e volta)', () => {
    const plan = planBuilder('pt-BR', 'magia', {
      nome: 'Chama que Não Queima',
      tipo: 'Proteção',
      elemento: 'Fogo',
      efeito: 'Ilumina sem queimar',
      limite: 'Apaga em vento forte.',
      origem: 'Ensinada pela própria maré.',
      escola: 'Ordem dos Sineiros',
    })
    const snapshot: BuilderCardSnapshot = {
      title: plan.main.title,
      properties: plan.main.properties,
      contentText: plan.main.contentText,
    }
    const prefill = builderPrefillFromCard('pt-BR', 'magia', snapshot, [])
    expect(prefill.answers.tipo).toBe('Proteção')
    expect(prefill.answers.limite).toBe('Apaga em vento forte.')
    expect(prefill.answers.origem).toBe('Ensinada pela própria maré.')
    expect(prefill.answers.escola).toBe('Ordem dos Sineiros')
    // Sem mexer em nada, nenhuma mudança é proposta.
    const changes = planBuilderUpdate('pt-BR', 'magia', {
      current: snapshot,
      baseline: prefill,
      answers: prefill.answers,
      picked: prefill.picked,
    })
    expect(changes).toEqual([])
  })
})

describe('1.0.43 — escolher mudança por mudança, nada direto', () => {
  const baseline = builderPrefillFromCard('pt-BR', 'personagem', vera, existing)

  it('só pergunta que mudou propõe item; propriedade vai só para a ficha', () => {
    const answers = {
      ...baseline.answers,
      idade: '35',
      passado: 'Nasceu no porto, perdeu a mãe na febre e virou capitã.',
      segredo: 'Esconde o irmão foragido.',
    }
    const changes = planBuilderUpdate('pt-BR', 'personagem', {
      current: vera,
      baseline,
      answers,
      picked: baseline.picked,
    })
    const ids = changes.map((change) => change.id).sort()
    // segredo é propriedade: nada de seção nova no textão (1.0.44).
    // secao:passado/secao:aparencia são a limpeza marcável das
    // seções duplicadas antigas, não resposta nova no texto.
    expect(ids).toEqual([
      'prop:idade',
      'prop:passado',
      'prop:segredo',
      'secao:aparencia',
      'secao:passado',
    ])
    expect(changes.find((change) => change.id === 'secao:passado')?.after).toBe('')
    const idade = changes.find((change) => change.id === 'prop:idade')
    expect(idade?.before).toBe('34')
    expect(idade?.after).toBe('35')
    expect(idade?.propertyValue).toBe(35)
  })

  it('pular (resposta igual à de hoje) não propõe mudança de resposta', () => {
    const changes = planBuilderUpdate('pt-BR', 'personagem', {
      current: vera,
      baseline,
      answers: baseline.answers,
      picked: baseline.picked,
    })
    // Só a limpeza marcável das seções duplicadas antigas
    // (Aparência e História repetem a ficha) — nada entra direto.
    expect(changes.map((change) => change.id).sort()).toEqual([
      'secao:aparencia',
      'secao:passado',
    ])
    expect(changes.every((change) => change.after === '')).toBe(true)
    const applied = applyBuilderUpdate('pt-BR', 'personagem', vera, changes, [])
    expect(applied).toEqual(vera)
  })

  it('só o marcado entra: desmarcado fica como estava, texto próprio intacto', () => {
    const answers = {
      ...baseline.answers,
      idade: '35',
      passado: 'História nova contada pelo construtor.',
      segredo: 'Esconde o irmão foragido.',
    }
    const changes = planBuilderUpdate('pt-BR', 'personagem', {
      current: vera,
      baseline,
      answers,
      picked: baseline.picked,
    })
    // Marca só a idade e a propriedade de segredo; passado e a
    // limpeza das seções duplicadas ficam desmarcados.
    const applied = applyBuilderUpdate('pt-BR', 'personagem', vera, changes, [
      'prop:idade',
      'prop:segredo',
    ])
    expect(applied.properties.idade).toBe(35)
    expect(applied.properties.passado).toBe(vera.properties.passado)
    expect(applied.properties.segredo).toBe('Esconde o irmão foragido.')
    // Propriedade não despeja no textão: nada de seção de segredo.
    expect(applied.contentText).not.toContain('# Segredo')
    expect(applied.contentText).toContain('# História\nNasceu no porto e subiu de grumete a capitã.')
    expect(applied.contentText).not.toContain('História nova')
    // Texto próprio fora das seções, no começo e no fim, intacto.
    expect(applied.contentText).toContain('Anotação minha que não é do construtor: ela odeia chá frio.')
    expect(applied.contentText).toContain('Outra anotação própria no fim, fora de seção.')
    expect(applied.contentText.match(/Pai: Tomás Sino/g)).toHaveLength(1)
  })

  it('nada marcado, nada muda', () => {
    const answers = { ...baseline.answers, idade: '99', nome: 'Outro Nome' }
    const changes = planBuilderUpdate('pt-BR', 'personagem', {
      current: vera,
      baseline,
      answers,
      picked: baseline.picked,
    })
    expect(changes.length).toBeGreaterThan(0)
    const applied = applyBuilderUpdate('pt-BR', 'personagem', vera, changes, [])
    expect(applied).toEqual(vera)
  })

  it('apagar resposta propõe remoção marcável de propriedade e seção', () => {
    const answers = { ...baseline.answers, aparencia: '' }
    const changes = planBuilderUpdate('pt-BR', 'personagem', {
      current: vera,
      baseline,
      answers,
      picked: baseline.picked,
    })
    expect(changes.map((change) => change.id).sort()).toEqual([
      'prop:aparencia',
      'secao:aparencia',
      'secao:passado',
    ])
    // Marca só a remoção da aparência; a limpeza da História fica
    // desmarcada e a seção continua lá.
    const applied = applyBuilderUpdate('pt-BR', 'personagem', vera, changes, [
      'prop:aparencia',
      'secao:aparencia',
    ])
    expect(applied.properties.aparencia).toBeUndefined()
    expect(applied.contentText).not.toContain('# Aparência')
    expect(applied.contentText).toContain('# História')
    expect(applied.contentText).toContain('Anotação minha')
  })

  it('ligação nova marcada entra sem duplicar; desmarcada não cria nem liga', () => {
    const answers = { ...baseline.answers, aliado: 'Casa do Sal', mae: 'Lúcia Sino' }
    const changes = planBuilderUpdate('pt-BR', 'personagem', {
      current: vera,
      baseline,
      answers,
      picked: baseline.picked,
    })
    const links = changes.filter((change) => change.kind === 'link')
    expect(links.map((change) => change.questionId).sort()).toEqual(['aliado', 'mae'])
    expect(links.find((change) => change.questionId === 'mae')?.related?.typeIcon).toBe('user')

    // Marca só a mãe (card novo resolvido pela tela): aliado fora.
    const applied = applyBuilderUpdate('pt-BR', 'personagem', vera, changes, ['ligacao:mae'], {
      mae: { id: 'lucia-id', title: 'Lúcia Sino' },
    })
    expect(applied.properties.mae).toBe('lucia-id')
    expect(applied.properties.pai).toBe('tomas-id')
    expect(applied.contentText).toContain('Mãe: Lúcia Sino')
    expect(applied.contentText).not.toContain('Casa do Sal')
    expect(applied.contentText.match(/Pai: Tomás Sino/g)).toHaveLength(1)
    expect(applied.contentText.match(/Onde vive: Torre dos Sinos/g)).toHaveLength(1)
  })

  it('trocar ligação existente marcada atualiza propriedade e linha, sem duplicar', () => {
    const answers = { ...baseline.answers, onde: 'Porto das Marés' }
    const picked = { ...baseline.picked, onde: { id: 'porto-id', title: 'Porto das Marés' } }
    const changes = planBuilderUpdate('pt-BR', 'personagem', {
      current: vera,
      baseline,
      answers,
      picked,
    })
    const link = changes.find((change) => change.kind === 'link')
    expect(link?.before).toBe('Torre dos Sinos')
    expect(link?.after).toBe('Porto das Marés')
    expect(link?.pickedId).toBe('porto-id')
    const applied = applyBuilderUpdate('pt-BR', 'personagem', vera, changes, ['ligacao:onde'], {
      onde: { id: 'porto-id', title: 'Porto das Marés' },
    })
    expect(applied.contentText).toContain('Onde vive: Porto das Marés')
    expect(applied.contentText).not.toContain('Onde vive: Torre dos Sinos')
  })

  it('nome novo é mudança marcável; desmarcado mantém o nome', () => {
    const answers = { ...baseline.answers, nome: 'Vera do Sino' }
    const changes = planBuilderUpdate('pt-BR', 'personagem', {
      current: vera,
      baseline,
      answers,
      picked: baseline.picked,
    })
    expect(changes.find((change) => change.id === 'nome')?.kind).toBe('title')
    expect(applyBuilderUpdate('pt-BR', 'personagem', vera, changes, []).title).toBe('Vera Sino')
    expect(applyBuilderUpdate('pt-BR', 'personagem', vera, changes, ['nome']).title).toBe(
      'Vera do Sino',
    )
  })
})

describe('1.0.43 — tela, textos e versão', () => {
  it('botão no card aberto, revisão marcável e aplicar só as marcadas', () => {
    const modal = read('apps/desktop/src/renderer/src/components/GuidedBuilders.tsx')
    expect(modal).toContain('data-builder-rerun-open')
    expect(modal).toContain('data-builder-rerun-review')
    expect(modal).toContain('data-builder-change-check')
    expect(modal).toContain('data-builder-mark-all')
    expect(modal).toContain('data-builder-unmark-all')
    expect(modal).toContain('data-builder-apply')
    expect(modal).toContain('builderPrefillFromCard')
    expect(modal).toContain('planBuilderUpdate')
    expect(modal).toContain('applyBuilderUpdate')
    // Nada marcado de saída e aplicar travado sem marcação.
    expect(modal).toContain('useState<string[]>([])')
    expect(modal).toContain('accepted.length === 0')
    // Pular no card existente não apaga resposta.
    expect(modal).toContain('pular mantém o que ele já tem')
    const editor = read('apps/desktop/src/renderer/src/components/CardEditor.tsx')
    expect(editor).toContain('GuidedBuilderForCardButton')
    expect(editor).toContain('onBeforeOpen={flush}')
  })

  it('textos pt/en da escolha e tutorial', () => {
    for (const key of [
      'builder.rerun.open',
      'builder.rerun.intro',
      'builder.rerun.reviewTitle',
      'builder.rerun.reviewHint',
      'builder.rerun.markAll',
      'builder.rerun.unmarkAll',
      'builder.rerun.apply',
      'builder.rerun.applied',
    ] as const) {
      expect(ptFeatures[key], key).toBeTruthy()
      expect(enFeatures[key], key).toBeTruthy()
    }
    expect(ptFeatures['builder.rerun.open']).toContain('Passar pelo construtor')
    expect(enFeatures['builder.rerun.open']).toContain('Run through the builder')
    expect(ptTutorial['tutorial.step.3.text']).toContain('Passar pelo construtor')
    expect(ptTutorial['tutorial.step.3.text']).toContain('nada é aplicado sem você escolher')
    expect(enTutorial['tutorial.step.3.text']).toContain('Run through the builder')
    expect(enTutorial['tutorial.step.3.text']).toContain('nothing is applied without you choosing')
  })

  it('versão 1.0.43 no pacote, no lock (só campos do app) e no README', () => {
    const pkg = JSON.parse(read('package.json'))
    const lock = JSON.parse(read('package-lock.json'))
    expect(pkg.version).toBe('1.0.44')
    expect(lock.version).toBe('1.0.44')
    expect(lock.packages[''].version).toBe('1.0.44')
    expect(read('README.md')).toContain('Versão atual: **1.0.44**')
    expect(read('README.md')).toContain('Current version: **1.0.44**')
  })
})
