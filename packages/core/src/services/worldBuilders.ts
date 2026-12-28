/**
 * Construtores guiados de mundo (1.0.33, ideia da análise de
 * concorrentes do X — LoreOS): guias por perguntas para criar
 * ecossistema, cultura, panteão e facções, gerando cards ligados no
 * fim. Sem tipo novo: tudo nasce nos tipos fixos que já existem
 * (Lugar, Flora, Criatura, Facção, Religião, Personagem, Lendas,
 * Profissão, Idioma), casados pelo ícone do tipo.
 *
 * Aqui mora só a regra pura: as perguntas (pt/en) e o plano de cards
 * a partir das respostas. Quem cria de verdade é a tela, com o
 * criar-card de sempre — menções viram ligação real entre os cards.
 * Pular pergunta pode: resposta vazia não vira card nem seção.
 */

export type BuilderId = 'ecossistema' | 'cultura' | 'panteao' | 'faccoes'
export type BuilderLocale = 'pt-BR' | 'en'

export interface BuilderQuestion {
  id: string
  label: string
  hint?: string
  placeholder?: string
  /** Opções rápidas (botões); escrever livre continua valendo. */
  options?: string[]
}

export interface BuilderRelated {
  questionId: string
  /** Ícone do tipo fixo onde o card relacionado nasce. */
  typeIcon: string
  /** Rótulo da ligação no texto do card principal. */
  role: string
  /** Propriedade do card principal que guarda esse nome, se houver. */
  propertyKey?: string
}

export interface BuilderDef {
  id: BuilderId
  title: string
  description: string
  icon: string
  mainTypeIcon: string
  fallbackTitle: string
  questions: BuilderQuestion[]
  related: BuilderRelated[]
}

export interface BuilderCardPlan {
  title: string
  typeIcon: string
  contentText: string
  properties: Record<string, unknown>
  role?: string
}

export interface BuilderPlan {
  main: BuilderCardPlan
  related: BuilderCardPlan[]
}

const PT: BuilderDef[] = [
  {
    id: 'ecossistema',
    title: 'Ecossistema',
    description: 'Um lugar vivo: clima, o que sustenta a vida, planta, animal e perigo — ligados.',
    icon: '🌲',
    mainTypeIcon: 'map-pin',
    fallbackTitle: 'Novo ecossistema',
    questions: [
      { id: 'nome', label: 'Como se chama esse lugar?', placeholder: 'Ex.: Pântano das Lanternas' },
      { id: 'clima', label: 'Como é o clima e o terreno?', options: ['Floresta úmida', 'Deserto quente', 'Montanha fria', 'Pântano', 'Costa ventosa', 'Planície seca'] },
      { id: 'base', label: 'O que sustenta a vida aqui? (água, luz, magia, carcaças…)' },
      { id: 'planta', label: 'Uma planta marcante daqui (nome curto)', placeholder: 'Ex.: Lírio-lanterna' },
      { id: 'animal', label: 'Um animal comum daqui (nome curto)', placeholder: 'Ex.: Sapo-de-vidro' },
      { id: 'predador', label: 'Quem caça quem? Qual é o perigo maior?' },
      { id: 'ameaca', label: 'O que ameaça esse equilíbrio?' },
    ],
    related: [
      { questionId: 'planta', typeIcon: 'leaf', role: 'Planta marcante' },
      { questionId: 'animal', typeIcon: 'paw-print', role: 'Animal comum' },
    ],
  },
  {
    id: 'cultura',
    title: 'Cultura',
    description: 'Um povo: onde vive, do que vive, o que valoriza, tradição, ofício e língua.',
    icon: '🏺',
    mainTypeIcon: 'map-pin',
    fallbackTitle: 'Nova cultura',
    questions: [
      { id: 'nome', label: 'Como esse povo se chama?', placeholder: 'Ex.: Povo do Rio Fundo' },
      { id: 'onde', label: 'Onde eles vivem?' },
      { id: 'sustento', label: 'Do que eles vivem? (comida, comércio, ofício)' },
      { id: 'valor', label: 'O que eles mais valorizam?' },
      { id: 'tradicao', label: 'Uma tradição ou festa deles (nome curto)', placeholder: 'Ex.: Noite das Lanternas' },
      { id: 'oficio', label: 'Um ofício típico deles (nome curto)', placeholder: 'Ex.: Tecelão de junco' },
      { id: 'lingua', label: 'Como se chama a língua deles? (nome curto)', placeholder: 'Ex.: Riofalado' },
      { id: 'tabu', label: 'Um tabu ou conflito interno deles?' },
    ],
    related: [
      { questionId: 'tradicao', typeIcon: 'book-open', role: 'Tradição' },
      { questionId: 'oficio', typeIcon: 'briefcase', role: 'Ofício típico' },
      { questionId: 'lingua', typeIcon: 'languages', role: 'Língua' },
    ],
  },
  {
    id: 'panteao',
    title: 'Panteão',
    description: 'Uma fé: deus maior, domínio, rito, tabu e o mito que explica o mundo.',
    icon: '⛩',
    mainTypeIcon: 'temple',
    fallbackTitle: 'Novo panteão',
    questions: [
      { id: 'nome', label: 'Como se chama essa fé?', placeholder: 'Ex.: Culto da Maré Alta' },
      { id: 'deus', label: 'Quem é a divindade maior? (nome curto)', placeholder: 'Ex.: Mãe Maré' },
      { id: 'dominio', label: 'Ela manda em quê? (mar, morte, colheita…)' },
      { id: 'rito', label: 'Um rito importante dos fiéis' },
      { id: 'tabu', label: 'O que é proibido para quem segue essa fé?' },
      { id: 'mito', label: 'Um mito dessa fé (nome curto)', placeholder: 'Ex.: O Primeiro Afogamento' },
      { id: 'simbolo', label: 'Qual é o símbolo dela?' },
    ],
    related: [
      { questionId: 'deus', typeIcon: 'user', role: 'Divindade maior', propertyKey: 'divindade' },
      { questionId: 'mito', typeIcon: 'book-open', role: 'Mito' },
    ],
  },
  {
    id: 'faccoes',
    title: 'Facções',
    description: 'Um grupo com poder: objetivo, líder, sede, recurso, rival e fraqueza.',
    icon: '🚩',
    mainTypeIcon: 'flag',
    fallbackTitle: 'Nova facção',
    questions: [
      { id: 'nome', label: 'Como se chama esse grupo?', placeholder: 'Ex.: Guilda dos Sinos' },
      { id: 'objetivo', label: 'O que eles querem?' },
      { id: 'lider', label: 'Quem lidera? (nome curto)', placeholder: 'Ex.: Vera Sino' },
      { id: 'sede', label: 'Onde fica a sede deles? (nome curto)', placeholder: 'Ex.: Torre dos Sinos' },
      { id: 'recurso', label: 'De onde vem o poder deles? (dinheiro, medo, segredos…)' },
      { id: 'rival', label: 'Quem é o rival deles? (nome curto)', placeholder: 'Ex.: Casa do Sal' },
      { id: 'fraqueza', label: 'Qual é a fraqueza ou o segredo deles?' },
    ],
    related: [
      { questionId: 'lider', typeIcon: 'user', role: 'Líder', propertyKey: 'lider' },
      { questionId: 'sede', typeIcon: 'map-pin', role: 'Sede', propertyKey: 'sede' },
      { questionId: 'rival', typeIcon: 'flag', role: 'Rival' },
    ],
  },
]

const EN: BuilderDef[] = [
  {
    id: 'ecossistema',
    title: 'Ecosystem',
    description: 'A living place: climate, what sustains life, plant, animal and danger — linked.',
    icon: '🌲',
    mainTypeIcon: 'map-pin',
    fallbackTitle: 'New ecosystem',
    questions: [
      { id: 'nome', label: 'What is this place called?', placeholder: 'E.g.: Lantern Swamp' },
      { id: 'clima', label: 'What are the climate and terrain like?', options: ['Wet forest', 'Hot desert', 'Cold mountain', 'Swamp', 'Windy coast', 'Dry plain'] },
      { id: 'base', label: 'What sustains life here? (water, light, magic, carcasses…)' },
      { id: 'planta', label: 'A signature plant from here (short name)', placeholder: 'E.g.: Lantern lily' },
      { id: 'animal', label: 'A common animal from here (short name)', placeholder: 'E.g.: Glass frog' },
      { id: 'predador', label: 'Who hunts whom? What is the greatest danger?' },
      { id: 'ameaca', label: 'What threatens this balance?' },
    ],
    related: [
      { questionId: 'planta', typeIcon: 'leaf', role: 'Signature plant' },
      { questionId: 'animal', typeIcon: 'paw-print', role: 'Common animal' },
    ],
  },
  {
    id: 'cultura',
    title: 'Culture',
    description: 'A people: where they live, what they live on, what they value, tradition, craft and language.',
    icon: '🏺',
    mainTypeIcon: 'map-pin',
    fallbackTitle: 'New culture',
    questions: [
      { id: 'nome', label: 'What is this people called?', placeholder: 'E.g.: Deep River Folk' },
      { id: 'onde', label: 'Where do they live?' },
      { id: 'sustento', label: 'What do they live on? (food, trade, craft)' },
      { id: 'valor', label: 'What do they value most?' },
      { id: 'tradicao', label: 'A tradition or festival of theirs (short name)', placeholder: 'E.g.: Night of Lanterns' },
      { id: 'oficio', label: 'A typical craft of theirs (short name)', placeholder: 'E.g.: Reed weaver' },
      { id: 'lingua', label: 'What is their language called? (short name)', placeholder: 'E.g.: Riverspeech' },
      { id: 'tabu', label: 'A taboo or internal conflict of theirs?' },
    ],
    related: [
      { questionId: 'tradicao', typeIcon: 'book-open', role: 'Tradition' },
      { questionId: 'oficio', typeIcon: 'briefcase', role: 'Typical craft' },
      { questionId: 'lingua', typeIcon: 'languages', role: 'Language' },
    ],
  },
  {
    id: 'panteao',
    title: 'Pantheon',
    description: 'A faith: chief deity, domain, rite, taboo and the myth that explains the world.',
    icon: '⛩',
    mainTypeIcon: 'temple',
    fallbackTitle: 'New pantheon',
    questions: [
      { id: 'nome', label: 'What is this faith called?', placeholder: 'E.g.: Cult of the High Tide' },
      { id: 'deus', label: 'Who is the chief deity? (short name)', placeholder: 'E.g.: Mother Tide' },
      { id: 'dominio', label: 'What do they rule? (sea, death, harvest…)' },
      { id: 'rito', label: 'An important rite of the faithful' },
      { id: 'tabu', label: 'What is forbidden to followers of this faith?' },
      { id: 'mito', label: 'A myth of this faith (short name)', placeholder: 'E.g.: The First Drowning' },
      { id: 'simbolo', label: 'What is its symbol?' },
    ],
    related: [
      { questionId: 'deus', typeIcon: 'user', role: 'Chief deity', propertyKey: 'divindade' },
      { questionId: 'mito', typeIcon: 'book-open', role: 'Myth' },
    ],
  },
  {
    id: 'faccoes',
    title: 'Factions',
    description: 'A group with power: goal, leader, headquarters, resource, rival and weakness.',
    icon: '🚩',
    mainTypeIcon: 'flag',
    fallbackTitle: 'New faction',
    questions: [
      { id: 'nome', label: 'What is this group called?', placeholder: 'E.g.: Guild of Bells' },
      { id: 'objetivo', label: 'What do they want?' },
      { id: 'lider', label: 'Who leads them? (short name)', placeholder: 'E.g.: Vera Bell' },
      { id: 'sede', label: 'Where is their headquarters? (short name)', placeholder: 'E.g.: Bell Tower' },
      { id: 'recurso', label: 'Where does their power come from? (money, fear, secrets…)' },
      { id: 'rival', label: 'Who is their rival? (short name)', placeholder: 'E.g.: House of Salt' },
      { id: 'fraqueza', label: 'What is their weakness or secret?' },
    ],
    related: [
      { questionId: 'lider', typeIcon: 'user', role: 'Leader', propertyKey: 'lider' },
      { questionId: 'sede', typeIcon: 'map-pin', role: 'Headquarters', propertyKey: 'sede' },
      { questionId: 'rival', typeIcon: 'flag', role: 'Rival' },
    ],
  },
]

export function worldBuilders(locale: BuilderLocale): BuilderDef[] {
  return locale === 'en' ? EN : PT
}

export function worldBuilder(locale: BuilderLocale, id: BuilderId): BuilderDef {
  return worldBuilders(locale).find((b) => b.id === id) ?? worldBuilders(locale)[0]
}

/** Título curto a partir de uma resposta (primeiro pedaço, com teto). */
export function builderTitleFromAnswer(answer: string): string {
  const first = answer.trim().split(/[.;\n]/)[0].trim()
  return first.slice(0, 60).trim()
}

/**
 * Monta o plano de cards das respostas: o principal com as respostas
 * em seções e os relacionados (só os respondidos), cada um com o
 * texto apontando de volta para o principal. A tela cria os cards e
 * troca os nomes por menções reais.
 */
export function planBuilder(
  locale: BuilderLocale,
  id: BuilderId,
  answers: Record<string, string>,
): BuilderPlan {
  const def = worldBuilder(locale, id)
  const clean = (questionId: string) => (answers[questionId] ?? '').trim()
  const mainTitle = builderTitleFromAnswer(clean('nome')) || def.fallbackTitle

  const related: BuilderCardPlan[] = []
  const properties: Record<string, unknown> = {}
  for (const rel of def.related) {
    const answer = clean(rel.questionId)
    if (!answer) continue
    const title = builderTitleFromAnswer(answer)
    if (!title) continue
    if (rel.propertyKey) properties[rel.propertyKey] = title
    related.push({
      title,
      typeIcon: rel.typeIcon,
      role: rel.role,
      properties:
        rel.typeIcon === 'leaf' || rel.typeIcon === 'paw-print'
          ? { habitat: mainTitle }
          : {},
      contentText:
        locale === 'en'
          ? `${rel.role} of ${mainTitle}, created with the ${def.title} builder.`
          : `${rel.role} de ${mainTitle}, criado com o construtor de ${def.title}.`,
    })
  }
  // Propriedades diretas que já existem nos tipos fixos.
  if (id === 'panteao' && clean('simbolo')) properties.simbolo = clean('simbolo')
  if (id === 'panteao' && clean('rito')) properties.rituais = clean('rito')
  if (id === 'cultura' && clean('onde')) properties.regiao = builderTitleFromAnswer(clean('onde'))

  const sections: string[] = []
  for (const question of def.questions) {
    if (question.id === 'nome') continue
    const answer = clean(question.id)
    if (!answer) continue
    sections.push(`# ${question.label.replace(/\?$/, '')}\n${answer}`)
  }
  if (related.length > 0) {
    const heading = locale === 'en' ? '# Linked cards' : '# Cards ligados'
    sections.push(`${heading}\n${related.map((r) => `${r.role}: ${r.title}`).join('\n')}`)
  }

  return {
    main: {
      title: mainTitle,
      typeIcon: def.mainTypeIcon,
      contentText: sections.join('\n\n'),
      properties,
    },
    related,
  }
}
