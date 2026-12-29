/**
 * Construtores guiados (1.0.33; um para cada tipo de card na
 * 1.0.40, pedido do laderic): guias por perguntas. Os quatro
 * temáticos de sempre (ecossistema, cultura, panteão, facções) e um
 * construtor para cada um dos 14 tipos fixos de card — Personagem,
 * Lugar, Facção, Item, Criatura, Lendas, Conhecimentos, Magia,
 * Doença, Idioma, Flora, Artefatos, Profissão e Religião. Sem tipo
 * novo: tudo nasce nos tipos fixos que já existem, casados pelo
 * ícone do tipo, e as respostas preenchem as propriedades que o
 * tipo já tem.
 *
 * Aqui mora só a regra pura: as perguntas (pt/en) e o plano de cards
 * a partir das respostas. Quem cria de verdade é a tela, com o
 * criar-card de sempre — menções viram ligação real entre os cards.
 * Pergunta de card ligado pode escolher um card que já existe (a
 * tela mostra o seletor com busca, foto e tipo); nesse caso o plano
 * continua o mesmo e a tela liga no existente em vez de criar outro.
 * Pular pergunta pode: resposta vazia não vira card nem seção.
 */

export type BuilderId =
  | 'ecossistema'
  | 'cultura'
  | 'panteao'
  | 'faccoes'
  | 'personagem'
  | 'lugar'
  | 'faccao'
  | 'item'
  | 'criatura'
  | 'lendas'
  | 'conhecimentos'
  | 'magia'
  | 'doenca'
  | 'idioma'
  | 'flora'
  | 'artefatos'
  | 'profissao'
  | 'religiao'
export type BuilderLocale = 'pt-BR' | 'en'
export type BuilderGroup = 'tipo' | 'tema'

export interface BuilderQuestion {
  id: string
  label: string
  hint?: string
  placeholder?: string
  /** Opções rápidas (botões); escrever livre continua valendo. */
  options?: string[]
  /** Resposta é número (propriedade numérica do tipo). */
  numeric?: boolean
}

export interface BuilderRelated {
  questionId: string
  /** Ícone do tipo fixo onde o card relacionado nasce. */
  typeIcon: string
  /** Rótulo da ligação no texto do card principal. */
  role: string
  /** Propriedade do card principal que guarda esse card, se houver. */
  propertyKey?: string
  /**
   * Como a propriedade guarda: 'text' = nome do card (líder, sede…),
   * 'card' = id do card (pai/mãe/cônjuge do Personagem).
   */
  propertyKind?: 'text' | 'card'
}

export interface BuilderDef {
  id: BuilderId
  group: BuilderGroup
  title: string
  description: string
  icon: string
  mainTypeIcon: string
  fallbackTitle: string
  questions: BuilderQuestion[]
  related: BuilderRelated[]
  /** Pergunta -> propriedade do tipo que a resposta preenche. */
  propertyMap?: Record<string, string>
  /** Perguntas cuja propriedade guarda só o título curto da resposta. */
  shortProperties?: string[]
}

export interface BuilderCardPlan {
  title: string
  typeIcon: string
  contentText: string
  properties: Record<string, unknown>
  role?: string
  questionId?: string
  propertyKey?: string
  propertyKind?: 'text' | 'card'
}

export interface BuilderPlan {
  main: BuilderCardPlan
  related: BuilderCardPlan[]
}

const q = (
  id: string,
  label: string,
  extra?: Partial<Omit<BuilderQuestion, 'id' | 'label'>>,
): BuilderQuestion => ({ id, label, ...extra })

const rel = (
  questionId: string,
  typeIcon: string,
  role: string,
  propertyKey?: string,
  propertyKind?: 'text' | 'card',
): BuilderRelated => ({ questionId, typeIcon, role, propertyKey, propertyKind })

/** Os quatro temáticos da 1.0.33, como sempre foram. */
const PT_TEMA: BuilderDef[] = [
  {
    id: 'ecossistema',
    group: 'tema',
    title: 'Ecossistema',
    description: 'Um lugar vivo: clima, o que sustenta a vida, planta, animal e perigo — ligados.',
    icon: '🌲',
    mainTypeIcon: 'map-pin',
    fallbackTitle: 'Novo ecossistema',
    questions: [
      q('nome', 'Como se chama esse lugar?', { placeholder: 'Ex.: Pântano das Lanternas' }),
      q('clima', 'Como é o clima e o terreno?', { options: ['Floresta úmida', 'Deserto quente', 'Montanha fria', 'Pântano', 'Costa ventosa', 'Planície seca'] }),
      q('base', 'O que sustenta a vida aqui? (água, luz, magia, carcaças…)'),
      q('planta', 'Uma planta marcante daqui (nome curto)', { placeholder: 'Ex.: Lírio-lanterna' }),
      q('animal', 'Um animal comum daqui (nome curto)', { placeholder: 'Ex.: Sapo-de-vidro' }),
      q('predador', 'Quem caça quem? Qual é o perigo maior?'),
      q('ameaca', 'O que ameaça esse equilíbrio?'),
    ],
    related: [rel('planta', 'leaf', 'Planta marcante'), rel('animal', 'paw-print', 'Animal comum')],
  },
  {
    id: 'cultura',
    group: 'tema',
    title: 'Cultura',
    description: 'Um povo: onde vive, do que vive, o que valoriza, tradição, ofício e língua.',
    icon: '🏺',
    mainTypeIcon: 'map-pin',
    fallbackTitle: 'Nova cultura',
    questions: [
      q('nome', 'Como esse povo se chama?', { placeholder: 'Ex.: Povo do Rio Fundo' }),
      q('onde', 'Onde eles vivem?'),
      q('sustento', 'Do que eles vivem? (comida, comércio, ofício)'),
      q('valor', 'O que eles mais valorizam?'),
      q('tradicao', 'Uma tradição ou festa deles (nome curto)', { placeholder: 'Ex.: Noite das Lanternas' }),
      q('oficio', 'Um ofício típico deles (nome curto)', { placeholder: 'Ex.: Tecelão de junco' }),
      q('lingua', 'Como se chama a língua deles? (nome curto)', { placeholder: 'Ex.: Riofalado' }),
      q('tabu', 'Um tabu ou conflito interno deles?'),
    ],
    related: [
      rel('tradicao', 'book-open', 'Tradição'),
      rel('oficio', 'briefcase', 'Ofício típico'),
      rel('lingua', 'languages', 'Língua'),
    ],
    propertyMap: { onde: 'regiao' },
    shortProperties: ['onde'],
  },
  {
    id: 'panteao',
    group: 'tema',
    title: 'Panteão',
    description: 'Uma fé: deus maior, domínio, rito, tabu e o mito que explica o mundo.',
    icon: '⛩',
    mainTypeIcon: 'temple',
    fallbackTitle: 'Novo panteão',
    questions: [
      q('nome', 'Como se chama essa fé?', { placeholder: 'Ex.: Culto da Maré Alta' }),
      q('deus', 'Quem é a divindade maior? (nome curto)', { placeholder: 'Ex.: Mãe Maré' }),
      q('dominio', 'Ela manda em quê? (mar, morte, colheita…)'),
      q('rito', 'Um rito importante dos fiéis'),
      q('tabu', 'O que é proibido para quem segue essa fé?'),
      q('mito', 'Um mito dessa fé (nome curto)', { placeholder: 'Ex.: O Primeiro Afogamento' }),
      q('simbolo', 'Qual é o símbolo dela?'),
    ],
    related: [rel('deus', 'user', 'Divindade maior', 'divindade'), rel('mito', 'book-open', 'Mito')],
    propertyMap: { simbolo: 'simbolo', rito: 'rituais' },
  },
  {
    id: 'faccoes',
    group: 'tema',
    title: 'Facções',
    description: 'Um grupo com poder: objetivo, líder, sede, recurso, rival e fraqueza.',
    icon: '🚩',
    mainTypeIcon: 'flag',
    fallbackTitle: 'Nova facção',
    questions: [
      q('nome', 'Como se chama esse grupo?', { placeholder: 'Ex.: Guilda dos Sinos' }),
      q('objetivo', 'O que eles querem?'),
      q('lider', 'Quem lidera? (nome curto)', { placeholder: 'Ex.: Vera Sino' }),
      q('sede', 'Onde fica a sede deles? (nome curto)', { placeholder: 'Ex.: Torre dos Sinos' }),
      q('recurso', 'De onde vem o poder deles? (dinheiro, medo, segredos…)'),
      q('rival', 'Quem é o rival deles? (nome curto)', { placeholder: 'Ex.: Casa do Sal' }),
      q('fraqueza', 'Qual é a fraqueza ou o segredo deles?'),
    ],
    related: [
      rel('lider', 'user', 'Líder', 'lider'),
      rel('sede', 'map-pin', 'Sede', 'sede'),
      rel('rival', 'flag', 'Rival'),
    ],
  },
]

const EN_TEMA: BuilderDef[] = [
  {
    id: 'ecossistema',
    group: 'tema',
    title: 'Ecosystem',
    description: 'A living place: climate, what sustains life, plant, animal and danger — linked.',
    icon: '🌲',
    mainTypeIcon: 'map-pin',
    fallbackTitle: 'New ecosystem',
    questions: [
      q('nome', 'What is this place called?', { placeholder: 'E.g.: Lantern Swamp' }),
      q('clima', 'What are the climate and terrain like?', { options: ['Wet forest', 'Hot desert', 'Cold mountain', 'Swamp', 'Windy coast', 'Dry plain'] }),
      q('base', 'What sustains life here? (water, light, magic, carcasses…)'),
      q('planta', 'A signature plant from here (short name)', { placeholder: 'E.g.: Lantern lily' }),
      q('animal', 'A common animal from here (short name)', { placeholder: 'E.g.: Glass frog' }),
      q('predador', 'Who hunts whom? What is the greatest danger?'),
      q('ameaca', 'What threatens this balance?'),
    ],
    related: [rel('planta', 'leaf', 'Signature plant'), rel('animal', 'paw-print', 'Common animal')],
  },
  {
    id: 'cultura',
    group: 'tema',
    title: 'Culture',
    description: 'A people: where they live, what they live on, what they value, tradition, craft and language.',
    icon: '🏺',
    mainTypeIcon: 'map-pin',
    fallbackTitle: 'New culture',
    questions: [
      q('nome', 'What is this people called?', { placeholder: 'E.g.: Deep River Folk' }),
      q('onde', 'Where do they live?'),
      q('sustento', 'What do they live on? (food, trade, craft)'),
      q('valor', 'What do they value most?'),
      q('tradicao', 'A tradition or festival of theirs (short name)', { placeholder: 'E.g.: Night of Lanterns' }),
      q('oficio', 'A typical craft of theirs (short name)', { placeholder: 'E.g.: Reed weaver' }),
      q('lingua', 'What is their language called? (short name)', { placeholder: 'E.g.: Riverspeech' }),
      q('tabu', 'A taboo or internal conflict of theirs?'),
    ],
    related: [
      rel('tradicao', 'book-open', 'Tradition'),
      rel('oficio', 'briefcase', 'Typical craft'),
      rel('lingua', 'languages', 'Language'),
    ],
    propertyMap: { onde: 'regiao' },
    shortProperties: ['onde'],
  },
  {
    id: 'panteao',
    group: 'tema',
    title: 'Pantheon',
    description: 'A faith: chief deity, domain, rite, taboo and the myth that explains the world.',
    icon: '⛩',
    mainTypeIcon: 'temple',
    fallbackTitle: 'New pantheon',
    questions: [
      q('nome', 'What is this faith called?', { placeholder: 'E.g.: Cult of the High Tide' }),
      q('deus', 'Who is the chief deity? (short name)', { placeholder: 'E.g.: Mother Tide' }),
      q('dominio', 'What do they rule? (sea, death, harvest…)'),
      q('rito', 'An important rite of the faithful'),
      q('tabu', 'What is forbidden to followers of this faith?'),
      q('mito', 'A myth of this faith (short name)', { placeholder: 'E.g.: The First Drowning' }),
      q('simbolo', 'What is its symbol?'),
    ],
    related: [rel('deus', 'user', 'Chief deity', 'divindade'), rel('mito', 'book-open', 'Myth')],
    propertyMap: { simbolo: 'simbolo', rito: 'rituais' },
  },
  {
    id: 'faccoes',
    group: 'tema',
    title: 'Factions',
    description: 'A group with power: goal, leader, headquarters, resource, rival and weakness.',
    icon: '🚩',
    mainTypeIcon: 'flag',
    fallbackTitle: 'New faction',
    questions: [
      q('nome', 'What is this group called?', { placeholder: 'E.g.: Guild of Bells' }),
      q('objetivo', 'What do they want?'),
      q('lider', 'Who leads them? (short name)', { placeholder: 'E.g.: Vera Bell' }),
      q('sede', 'Where is their headquarters? (short name)', { placeholder: 'E.g.: Bell Tower' }),
      q('recurso', 'Where does their power come from? (money, fear, secrets…)'),
      q('rival', 'Who is their rival? (short name)', { placeholder: 'E.g.: House of Salt' }),
      q('fraqueza', 'What is their weakness or secret?'),
    ],
    related: [
      rel('lider', 'user', 'Leader', 'lider'),
      rel('sede', 'map-pin', 'Headquarters', 'sede'),
      rel('rival', 'flag', 'Rival'),
    ],
  },
]

/** Um construtor para cada tipo fixo de card (1.0.40). */
const PT_TIPO: BuilderDef[] = [
  {
    id: 'personagem', group: 'tipo', title: 'Personagem', icon: '👤', mainTypeIcon: 'user',
    description: 'Uma pessoa: ocupação, aparência, o que quer, o que teme e quem está ligado a ela.',
    fallbackTitle: 'Novo personagem',
    questions: [
      q('nome', 'Como essa pessoa se chama?', { placeholder: 'Ex.: Vera Sino' }),
      q('ocupacao', 'O que ela faz da vida? (ocupação)', { placeholder: 'Ex.: Capitã do porto' }),
      q('aparencia', 'Como ela é por fora? (aparência, marca, jeito de vestir)'),
      q('motivacao', 'O que ela mais quer? (motivação)'),
      q('medo', 'Do que ela tem medo?'),
      q('segredo', 'Qual é o segredo dela?'),
      q('familia', 'Pai ou mãe dela (nome curto)', { placeholder: 'Ex.: Tomás Sino' }),
      q('onde', 'Onde ela vive? (nome curto)', { placeholder: 'Ex.: Torre dos Sinos' }),
    ],
    related: [rel('familia', 'user', 'Família', 'pai', 'card'), rel('onde', 'map-pin', 'Onde vive')],
    propertyMap: { ocupacao: 'ocupacao', aparencia: 'aparencia', motivacao: 'motivacao', medo: 'medo', segredo: 'segredo' },
  },
  {
    id: 'lugar', group: 'tipo', title: 'Lugar', icon: '📍', mainTypeIcon: 'map-pin',
    description: 'Um lugar: região, quanta gente, clima, quem manda e o ponto marcante.',
    fallbackTitle: 'Novo lugar',
    questions: [
      q('nome', 'Como se chama esse lugar?', { placeholder: 'Ex.: Porto das Marés' }),
      q('regiao', 'Em que região ele fica? (nome curto)', { placeholder: 'Ex.: Costa do Sal' }),
      q('populacao', 'Quanta gente vive aqui? (número)', { numeric: true, placeholder: 'Ex.: 12000' }),
      q('clima', 'Como é o clima e o terreno?', { options: ['Cidade portuária', 'Vila de montanha', 'Floresta fechada', 'Deserto', 'Ilha', 'Capital'] }),
      q('governante', 'Quem manda aqui? (nome curto)', { placeholder: 'Ex.: Casa do Sal' }),
      q('ponto', 'Um ponto marcante daqui (nome curto)', { placeholder: 'Ex.: Farol Quebrado' }),
      q('segredo', 'Qual é o segredo ou o perigo desse lugar?'),
    ],
    related: [
      rel('regiao', 'map-pin', 'Região', 'regiao'),
      rel('governante', 'flag', 'Quem manda'),
      rel('ponto', 'map-pin', 'Ponto marcante'),
    ],
    propertyMap: { populacao: 'populacao' },
  },
  {
    id: 'faccao', group: 'tipo', title: 'Facção', icon: '🚩', mainTypeIcon: 'flag',
    description: 'Um grupo: objetivo, líder, sede, de onde vem o poder e o rival.',
    fallbackTitle: 'Nova facção',
    questions: [
      q('nome', 'Como se chama esse grupo?', { placeholder: 'Ex.: Guilda dos Sinos' }),
      q('objetivo', 'O que eles querem?'),
      q('lider', 'Quem lidera? (nome curto)', { placeholder: 'Ex.: Vera Sino' }),
      q('sede', 'Onde fica a sede deles? (nome curto)', { placeholder: 'Ex.: Torre dos Sinos' }),
      q('recurso', 'De onde vem o poder deles? (dinheiro, medo, segredos…)'),
      q('rival', 'Quem é o rival deles? (nome curto)', { placeholder: 'Ex.: Casa do Sal' }),
      q('simbolo', 'Qual é o símbolo ou o lema deles?'),
    ],
    related: [
      rel('lider', 'user', 'Líder', 'lider'),
      rel('sede', 'map-pin', 'Sede', 'sede'),
      rel('rival', 'flag', 'Rival'),
    ],
  },
  {
    id: 'item', group: 'tipo', title: 'Item', icon: '💎', mainTypeIcon: 'gem',
    description: 'Um objeto: raridade, valor, dono, onde está e a história dele.',
    fallbackTitle: 'Novo item',
    questions: [
      q('nome', 'Como se chama esse item?', { placeholder: 'Ex.: Chave de Maré' }),
      q('raridade', 'Quão raro ele é?', { options: ['Comum', 'Incomum', 'Raro', 'Lendário'] }),
      q('valor', 'Quanto ele vale? (número)', { numeric: true, placeholder: 'Ex.: 500' }),
      q('quantidade', 'É único ou tem muitos?', { options: ['Único', 'Muitos'] }),
      q('dono', 'Quem é o dono dele? (nome curto)', { placeholder: 'Ex.: Vera Sino' }),
      q('onde', 'Onde ele está guardado? (nome curto)', { placeholder: 'Ex.: Torre dos Sinos' }),
      q('historia', 'Qual é a história ou o defeito dele?'),
    ],
    related: [rel('dono', 'user', 'Dono'), rel('onde', 'map-pin', 'Onde está')],
    propertyMap: { raridade: 'raridade', valor: 'valor', quantidade: 'quantidade' },
  },
  {
    id: 'criatura', group: 'tipo', title: 'Criatura', icon: '🐾', mainTypeIcon: 'paw-print',
    description: 'Um bicho: onde vive, quão perigoso, aparência, comportamento e fraqueza.',
    fallbackTitle: 'Nova criatura',
    questions: [
      q('nome', 'Como se chama essa criatura?', { placeholder: 'Ex.: Sapo-de-vidro' }),
      q('habitat', 'Onde ela vive? (nome curto)', { placeholder: 'Ex.: Pântano das Lanternas' }),
      q('perigo', 'Nível de perigo (número)', { numeric: true, placeholder: 'Ex.: 3' }),
      q('aparencia', 'Como ela é por fora? (tamanho, cor, marca)'),
      q('comportamento', 'Como ela se comporta? (caça, foge, protege…)'),
      q('fraqueza', 'Qual é a fraqueza dela?'),
      q('uso', 'Para que ela serve? (montaria, caça, remédio, guarda…)'),
    ],
    related: [rel('habitat', 'map-pin', 'Habitat', 'habitat')],
    propertyMap: { perigo: 'perigo' },
  },
  {
    id: 'lendas', group: 'tipo', title: 'Lendas', icon: '📖', mainTypeIcon: 'book-open',
    description: 'Uma história contada: origem, quem conta, onde aconteceu e se é verdade.',
    fallbackTitle: 'Nova lenda',
    questions: [
      q('nome', 'Como se chama essa lenda?', { placeholder: 'Ex.: O Primeiro Afogamento' }),
      q('origem', 'De onde ela veio? (origem)'),
      q('contador', 'Quem conta essa história? (nome curto)', { placeholder: 'Ex.: Velho Tomás' }),
      q('onde', 'Onde ela aconteceu? (nome curto)', { placeholder: 'Ex.: Porto das Marés' }),
      q('verdade', 'Ela é verdade?', { options: ['Verdade', 'Meio verdade', 'Mentira', 'Ninguém sabe'] }),
      q('moral', 'Qual é a lição ou o aviso dela?'),
      q('sinal', 'Que sinal prova ou desmente a lenda?'),
    ],
    related: [rel('contador', 'user', 'Quem conta'), rel('onde', 'map-pin', 'Onde aconteceu')],
    propertyMap: { origem: 'origem' },
  },
  {
    id: 'conhecimentos', group: 'tipo', title: 'Conhecimentos', icon: '📜', mainTypeIcon: 'scroll',
    description: 'Um saber: fonte, quem guarda, onde está e quem pode aprender.',
    fallbackTitle: 'Novo conhecimento',
    questions: [
      q('nome', 'Como se chama esse saber?', { placeholder: 'Ex.: A Carta das Correntes' }),
      q('fonte', 'De onde ele veio? (fonte: livro, mestre, ruína…)'),
      q('guardiao', 'Quem guarda esse saber? (nome curto)', { placeholder: 'Ex.: Ordem dos Cartógrafos' }),
      q('onde', 'Onde ele está guardado? (nome curto)', { placeholder: 'Ex.: Biblioteca Afundada' }),
      q('acesso', 'Quem pode aprender?', { options: ['Qualquer um', 'Só iniciados', 'Proibido', 'Perdido'] }),
      q('uso', 'Para que esse saber serve?'),
      q('preco', 'Qual é o preço de aprender?'),
    ],
    related: [rel('guardiao', 'flag', 'Quem guarda'), rel('onde', 'map-pin', 'Onde está guardado')],
    propertyMap: { fonte: 'fonte' },
  },
  {
    id: 'magia', group: 'tipo', title: 'Magia', icon: '✨', mainTypeIcon: 'sparkles',
    description: 'Uma magia: tipo, elemento, efeito, custo, dificuldade e quem usa.',
    fallbackTitle: 'Nova magia',
    questions: [
      q('nome', 'Como se chama essa magia?', { placeholder: 'Ex.: Chama que Não Queima' }),
      q('tipo', 'Que tipo de magia é?', { options: ['Ataque', 'Cura', 'Ilusão', 'Proteção', 'Invocação', 'Adivinhação'] }),
      q('elemento', 'Qual é o elemento dela?', { options: ['Fogo', 'Água', 'Terra', 'Ar', 'Luz', 'Sombra', 'Mente'] }),
      q('efeito', 'O que ela faz? (efeito)'),
      q('custo', 'O que ela custa para quem usa? (custo)'),
      q('dificuldade', 'Quão difícil é aprender?', { options: ['Fácil', 'Média', 'Difícil', 'Quase impossível'] }),
      q('quem', 'Quem usa essa magia? (nome curto)', { placeholder: 'Ex.: Vera Sino' }),
      q('onde', 'Onde ela é ensinada? (nome curto)', { placeholder: 'Ex.: Torre dos Sinos' }),
    ],
    related: [rel('quem', 'user', 'Quem usa'), rel('onde', 'map-pin', 'Onde é ensinada')],
    propertyMap: { tipo: 'tipo', elemento: 'elemento', efeito: 'efeito', custo: 'custo', dificuldade: 'dificuldade' },
  },
  {
    id: 'doenca', group: 'tipo', title: 'Doença', icon: '🤒', mainTypeIcon: 'pill',
    description: 'Uma doença: sintomas, como passa, cura, letalidade e onde surgiu.',
    fallbackTitle: 'Nova doença',
    questions: [
      q('nome', 'Como se chama essa doença?', { placeholder: 'Ex.: Febre das Lanternas' }),
      q('sintomas', 'Quais são os sintomas?'),
      q('transmissao', 'Como ela passa de um para outro?', { options: ['Ar', 'Água', 'Toque', 'Sangue', 'Inseto', 'Maldição'] }),
      q('cura', 'Qual é a cura?'),
      q('letalidade', 'Quão mortal ela é?', { options: ['Leve', 'Grave', 'Mortal', 'Quase sempre fatal'] }),
      q('onde', 'Onde ela surgiu? (nome curto)', { placeholder: 'Ex.: Pântano das Lanternas' }),
      q('quem', 'Quem sabe tratar? (nome curto)', { placeholder: 'Ex.: Curandeira do Rio' }),
    ],
    related: [rel('onde', 'map-pin', 'Onde surgiu'), rel('quem', 'briefcase', 'Quem trata')],
    propertyMap: { sintomas: 'sintomas', transmissao: 'transmissao', cura: 'cura', letalidade: 'letalidade' },
  },
  {
    id: 'idioma', group: 'tipo', title: 'Idioma', icon: '🗣', mainTypeIcon: 'languages',
    description: 'Uma língua: alfabeto, quem fala, origem e como ela soa.',
    fallbackTitle: 'Novo idioma',
    questions: [
      q('nome', 'Como se chama essa língua?', { placeholder: 'Ex.: Riofalado' }),
      q('alfabeto', 'Como é o alfabeto ou a escrita dela?'),
      q('falado', 'Quem fala essa língua? (nome curto)', { placeholder: 'Ex.: Povo do Rio Fundo' }),
      q('origem', 'De onde ela veio? (origem)'),
      q('som', 'Como ela soa? (áspera, cantada, sussurrada…)'),
      q('palavra', 'Uma palavra marcante e o que ela quer dizer'),
      q('escrita', 'Quem sabe escrever nela?', { options: ['Todo mundo', 'Só escribas', 'Só sacerdotes', 'Ninguém mais'] }),
    ],
    related: [rel('falado', 'map-pin', 'Quem fala', 'falado_por')],
    propertyMap: { alfabeto: 'alfabeto', origem: 'origem' },
  },
  {
    id: 'flora', group: 'tipo', title: 'Flora', icon: '🌿', mainTypeIcon: 'leaf',
    description: 'Uma planta: onde nasce, para que serve, efeito, raridade e estação.',
    fallbackTitle: 'Nova flora',
    questions: [
      q('nome', 'Como se chama essa planta?', { placeholder: 'Ex.: Lírio-lanterna' }),
      q('habitat', 'Onde ela nasce? (nome curto)', { placeholder: 'Ex.: Pântano das Lanternas' }),
      q('uso', 'Para que ela serve? (uso)'),
      q('efeito', 'Qual é o efeito dela? (cura, veneno, brilho…)'),
      q('raridade', 'Quão rara ela é?', { options: ['Comum', 'Incomum', 'Rara', 'Lendária'] }),
      q('estacao', 'Em que estação ela aparece?', { options: ['Primavera', 'Verão', 'Outono', 'Inverno', 'O ano todo'] }),
      q('perigo', 'Qual é o perigo dela?'),
    ],
    related: [rel('habitat', 'map-pin', 'Habitat', 'habitat')],
    propertyMap: { uso: 'uso', efeito: 'efeito', raridade: 'raridade' },
  },
  {
    id: 'artefatos', group: 'tipo', title: 'Artefatos', icon: '🛡', mainTypeIcon: 'shield',
    description: 'Um artefato: poder, origem, dono atual, estado e onde está.',
    fallbackTitle: 'Novo artefato',
    questions: [
      q('nome', 'Como se chama esse artefato?', { placeholder: 'Ex.: Espada da Maré Alta' }),
      q('poder', 'Qual é o poder dele?'),
      q('origem', 'De onde ele veio? (origem)'),
      q('dono', 'Quem é o dono atual? (nome curto)', { placeholder: 'Ex.: Vera Sino' }),
      q('estado', 'Como ele está hoje?', { options: ['Inteiro', 'Gasto', 'Quebrado', 'Perdido', 'Selado'] }),
      q('onde', 'Onde ele está? (nome curto)', { placeholder: 'Ex.: Torre dos Sinos' }),
      q('preco', 'Qual é o preço ou a maldição dele?'),
    ],
    related: [rel('dono', 'user', 'Dono atual', 'dono_atual'), rel('onde', 'map-pin', 'Onde está')],
    propertyMap: { poder: 'poder', origem: 'origem', estado: 'estado' },
  },
  {
    id: 'profissao', group: 'tipo', title: 'Profissão', icon: '🧰', mainTypeIcon: 'briefcase',
    description: 'Um ofício: função, ferramentas, requisitos, onde trabalha e quem ensina.',
    fallbackTitle: 'Nova profissão',
    questions: [
      q('nome', 'Como se chama esse ofício?', { placeholder: 'Ex.: Tecelão de junco' }),
      q('funcao', 'O que essa pessoa faz? (função)'),
      q('ferramentas', 'Quais são as ferramentas dela?'),
      q('requisitos', 'O que precisa para entrar? (requisitos)'),
      q('onde', 'Onde ela trabalha? (nome curto)', { placeholder: 'Ex.: Porto das Marés' }),
      q('mestre', 'Um mestre conhecido desse ofício (nome curto)', { placeholder: 'Ex.: Velho Tomás' }),
      q('ganho', 'Quanto ela ganha?', { options: ['Pouco', 'O bastante', 'Bem', 'Muito bem'] }),
    ],
    related: [rel('onde', 'map-pin', 'Onde trabalha'), rel('mestre', 'user', 'Mestre conhecido')],
    propertyMap: { funcao: 'funcao', ferramentas: 'ferramentas', requisitos: 'requisitos' },
  },
  {
    id: 'religiao', group: 'tipo', title: 'Religião', icon: '⛩', mainTypeIcon: 'temple',
    description: 'Uma fé: divindade, crença, rituais, símbolo e templo principal.',
    fallbackTitle: 'Nova religião',
    questions: [
      q('nome', 'Como se chama essa fé?', { placeholder: 'Ex.: Culto da Maré Alta' }),
      q('deus', 'Quem é a divindade? (nome curto)', { placeholder: 'Ex.: Mãe Maré' }),
      q('crenca', 'No que os fiéis acreditam? (crença)'),
      q('rito', 'Um ritual importante deles'),
      q('simbolo', 'Qual é o símbolo dela?'),
      q('templo', 'Onde fica o templo principal? (nome curto)', { placeholder: 'Ex.: Templo da Maré' }),
      q('tabu', 'O que é proibido para quem segue essa fé?'),
    ],
    related: [rel('deus', 'user', 'Divindade', 'divindade'), rel('templo', 'map-pin', 'Templo principal')],
    propertyMap: { crenca: 'crenca', rito: 'rituais', simbolo: 'simbolo' },
  },
]

const EN_TIPO: BuilderDef[] = [
  {
    id: 'personagem', group: 'tipo', title: 'Character', icon: '👤', mainTypeIcon: 'user',
    description: 'A person: occupation, appearance, what they want, what they fear and who is tied to them.',
    fallbackTitle: 'New character',
    questions: [
      q('nome', 'What is this person called?', { placeholder: 'E.g.: Vera Bell' }),
      q('ocupacao', 'What do they do for a living? (occupation)', { placeholder: 'E.g.: Harbor captain' }),
      q('aparencia', 'What do they look like? (appearance, mark, way of dressing)'),
      q('motivacao', 'What do they want most? (motivation)'),
      q('medo', 'What are they afraid of?'),
      q('segredo', 'What is their secret?'),
      q('familia', 'Their father or mother (short name)', { placeholder: 'E.g.: Tomas Bell' }),
      q('onde', 'Where do they live? (short name)', { placeholder: 'E.g.: Bell Tower' }),
    ],
    related: [rel('familia', 'user', 'Family', 'pai', 'card'), rel('onde', 'map-pin', 'Where they live')],
    propertyMap: { ocupacao: 'ocupacao', aparencia: 'aparencia', motivacao: 'motivacao', medo: 'medo', segredo: 'segredo' },
  },
  {
    id: 'lugar', group: 'tipo', title: 'Place', icon: '📍', mainTypeIcon: 'map-pin',
    description: 'A place: region, how many people, climate, who rules and the landmark.',
    fallbackTitle: 'New place',
    questions: [
      q('nome', 'What is this place called?', { placeholder: 'E.g.: Tide Harbor' }),
      q('regiao', 'In which region is it? (short name)', { placeholder: 'E.g.: Salt Coast' }),
      q('populacao', 'How many people live here? (number)', { numeric: true, placeholder: 'E.g.: 12000' }),
      q('clima', 'What are the climate and terrain like?', { options: ['Harbor city', 'Mountain village', 'Deep forest', 'Desert', 'Island', 'Capital'] }),
      q('governante', 'Who rules here? (short name)', { placeholder: 'E.g.: House of Salt' }),
      q('ponto', 'A landmark here (short name)', { placeholder: 'E.g.: Broken Lighthouse' }),
      q('segredo', 'What is the secret or danger of this place?'),
    ],
    related: [
      rel('regiao', 'map-pin', 'Region', 'regiao'),
      rel('governante', 'flag', 'Who rules'),
      rel('ponto', 'map-pin', 'Landmark'),
    ],
    propertyMap: { populacao: 'populacao' },
  },
  {
    id: 'faccao', group: 'tipo', title: 'Faction', icon: '🚩', mainTypeIcon: 'flag',
    description: 'A group: goal, leader, headquarters, where its power comes from and the rival.',
    fallbackTitle: 'New faction',
    questions: [
      q('nome', 'What is this group called?', { placeholder: 'E.g.: Guild of Bells' }),
      q('objetivo', 'What do they want?'),
      q('lider', 'Who leads them? (short name)', { placeholder: 'E.g.: Vera Bell' }),
      q('sede', 'Where is their headquarters? (short name)', { placeholder: 'E.g.: Bell Tower' }),
      q('recurso', 'Where does their power come from? (money, fear, secrets…)'),
      q('rival', 'Who is their rival? (short name)', { placeholder: 'E.g.: House of Salt' }),
      q('simbolo', 'What is their symbol or motto?'),
    ],
    related: [
      rel('lider', 'user', 'Leader', 'lider'),
      rel('sede', 'map-pin', 'Headquarters', 'sede'),
      rel('rival', 'flag', 'Rival'),
    ],
  },
  {
    id: 'item', group: 'tipo', title: 'Item', icon: '💎', mainTypeIcon: 'gem',
    description: 'An object: rarity, value, owner, where it is and its history.',
    fallbackTitle: 'New item',
    questions: [
      q('nome', 'What is this item called?', { placeholder: 'E.g.: Tide Key' }),
      q('raridade', 'How rare is it?', { options: ['Common', 'Uncommon', 'Rare', 'Legendary'] }),
      q('valor', 'How much is it worth? (number)', { numeric: true, placeholder: 'E.g.: 500' }),
      q('quantidade', 'Is it unique or are there many?', { options: ['Single', 'Many'] }),
      q('dono', 'Who owns it? (short name)', { placeholder: 'E.g.: Vera Bell' }),
      q('onde', 'Where is it kept? (short name)', { placeholder: 'E.g.: Bell Tower' }),
      q('historia', 'What is its history or flaw?'),
    ],
    related: [rel('dono', 'user', 'Owner'), rel('onde', 'map-pin', 'Where it is')],
    propertyMap: { raridade: 'raridade', valor: 'valor', quantidade: 'quantidade' },
  },
  {
    id: 'criatura', group: 'tipo', title: 'Creature', icon: '🐾', mainTypeIcon: 'paw-print',
    description: 'A beast: where it lives, how dangerous, appearance, behavior and weakness.',
    fallbackTitle: 'New creature',
    questions: [
      q('nome', 'What is this creature called?', { placeholder: 'E.g.: Glass frog' }),
      q('habitat', 'Where does it live? (short name)', { placeholder: 'E.g.: Lantern Swamp' }),
      q('perigo', 'Danger level (number)', { numeric: true, placeholder: 'E.g.: 3' }),
      q('aparencia', 'What does it look like? (size, color, mark)'),
      q('comportamento', 'How does it behave? (hunts, flees, guards…)'),
      q('fraqueza', 'What is its weakness?'),
      q('uso', 'What is it good for? (mount, hunting, medicine, guard…)'),
    ],
    related: [rel('habitat', 'map-pin', 'Habitat', 'habitat')],
    propertyMap: { perigo: 'perigo' },
  },
  {
    id: 'lendas', group: 'tipo', title: 'Legends', icon: '📖', mainTypeIcon: 'book-open',
    description: 'A told story: origin, who tells it, where it happened and whether it is true.',
    fallbackTitle: 'New legend',
    questions: [
      q('nome', 'What is this legend called?', { placeholder: 'E.g.: The First Drowning' }),
      q('origem', 'Where did it come from? (origin)'),
      q('contador', 'Who tells this story? (short name)', { placeholder: 'E.g.: Old Tomas' }),
      q('onde', 'Where did it happen? (short name)', { placeholder: 'E.g.: Tide Harbor' }),
      q('verdade', 'Is it true?', { options: ['True', 'Half true', 'A lie', 'Nobody knows'] }),
      q('moral', 'What is its lesson or warning?'),
      q('sinal', 'What sign proves or disproves the legend?'),
    ],
    related: [rel('contador', 'user', 'Who tells it'), rel('onde', 'map-pin', 'Where it happened')],
    propertyMap: { origem: 'origem' },
  },
  {
    id: 'conhecimentos', group: 'tipo', title: 'Lore', icon: '📜', mainTypeIcon: 'scroll',
    description: 'A piece of knowledge: source, who guards it, where it is and who may learn it.',
    fallbackTitle: 'New lore',
    questions: [
      q('nome', 'What is this knowledge called?', { placeholder: 'E.g.: The Chart of Currents' }),
      q('fonte', 'Where did it come from? (source: book, master, ruin…)'),
      q('guardiao', 'Who guards this knowledge? (short name)', { placeholder: 'E.g.: Order of Cartographers' }),
      q('onde', 'Where is it kept? (short name)', { placeholder: 'E.g.: Sunken Library' }),
      q('acesso', 'Who may learn it?', { options: ['Anyone', 'Only initiates', 'Forbidden', 'Lost'] }),
      q('uso', 'What is this knowledge good for?'),
      q('preco', 'What is the price of learning it?'),
    ],
    related: [rel('guardiao', 'flag', 'Who guards it'), rel('onde', 'map-pin', 'Where it is kept')],
    propertyMap: { fonte: 'fonte' },
  },
  {
    id: 'magia', group: 'tipo', title: 'Magic', icon: '✨', mainTypeIcon: 'sparkles',
    description: 'A magic: type, element, effect, cost, difficulty and who uses it.',
    fallbackTitle: 'New magic',
    questions: [
      q('nome', 'What is this magic called?', { placeholder: 'E.g.: Flame That Does Not Burn' }),
      q('tipo', 'What type of magic is it?', { options: ['Attack', 'Healing', 'Illusion', 'Protection', 'Summoning', 'Divination'] }),
      q('elemento', 'What is its element?', { options: ['Fire', 'Water', 'Earth', 'Air', 'Light', 'Shadow', 'Mind'] }),
      q('efeito', 'What does it do? (effect)'),
      q('custo', 'What does it cost the user? (cost)'),
      q('dificuldade', 'How hard is it to learn?', { options: ['Easy', 'Medium', 'Hard', 'Nearly impossible'] }),
      q('quem', 'Who uses this magic? (short name)', { placeholder: 'E.g.: Vera Bell' }),
      q('onde', 'Where is it taught? (short name)', { placeholder: 'E.g.: Bell Tower' }),
    ],
    related: [rel('quem', 'user', 'Who uses it'), rel('onde', 'map-pin', 'Where it is taught')],
    propertyMap: { tipo: 'tipo', elemento: 'elemento', efeito: 'efeito', custo: 'custo', dificuldade: 'dificuldade' },
  },
  {
    id: 'doenca', group: 'tipo', title: 'Disease', icon: '🤒', mainTypeIcon: 'pill',
    description: 'A disease: symptoms, how it spreads, cure, lethality and where it began.',
    fallbackTitle: 'New disease',
    questions: [
      q('nome', 'What is this disease called?', { placeholder: 'E.g.: Lantern Fever' }),
      q('sintomas', 'What are the symptoms?'),
      q('transmissao', 'How does it spread?', { options: ['Air', 'Water', 'Touch', 'Blood', 'Insect', 'Curse'] }),
      q('cura', 'What is the cure?'),
      q('letalidade', 'How deadly is it?', { options: ['Mild', 'Severe', 'Deadly', 'Almost always fatal'] }),
      q('onde', 'Where did it begin? (short name)', { placeholder: 'E.g.: Lantern Swamp' }),
      q('quem', 'Who knows how to treat it? (short name)', { placeholder: 'E.g.: River Healer' }),
    ],
    related: [rel('onde', 'map-pin', 'Where it began'), rel('quem', 'briefcase', 'Who treats it')],
    propertyMap: { sintomas: 'sintomas', transmissao: 'transmissao', cura: 'cura', letalidade: 'letalidade' },
  },
  {
    id: 'idioma', group: 'tipo', title: 'Language', icon: '🗣', mainTypeIcon: 'languages',
    description: 'A language: alphabet, who speaks it, origin and how it sounds.',
    fallbackTitle: 'New language',
    questions: [
      q('nome', 'What is this language called?', { placeholder: 'E.g.: Riverspeech' }),
      q('alfabeto', 'What is its alphabet or writing like?'),
      q('falado', 'Who speaks this language? (short name)', { placeholder: 'E.g.: Deep River Folk' }),
      q('origem', 'Where did it come from? (origin)'),
      q('som', 'How does it sound? (harsh, sung, whispered…)'),
      q('palavra', 'A signature word and what it means'),
      q('escrita', 'Who can write in it?', { options: ['Everyone', 'Only scribes', 'Only priests', 'No one anymore'] }),
    ],
    related: [rel('falado', 'map-pin', 'Who speaks it', 'falado_por')],
    propertyMap: { alfabeto: 'alfabeto', origem: 'origem' },
  },
  {
    id: 'flora', group: 'tipo', title: 'Flora', icon: '🌿', mainTypeIcon: 'leaf',
    description: 'A plant: where it grows, what it is for, effect, rarity and season.',
    fallbackTitle: 'New flora',
    questions: [
      q('nome', 'What is this plant called?', { placeholder: 'E.g.: Lantern lily' }),
      q('habitat', 'Where does it grow? (short name)', { placeholder: 'E.g.: Lantern Swamp' }),
      q('uso', 'What is it for? (use)'),
      q('efeito', 'What is its effect? (healing, poison, glow…)'),
      q('raridade', 'How rare is it?', { options: ['Common', 'Uncommon', 'Rare', 'Legendary'] }),
      q('estacao', 'In which season does it appear?', { options: ['Spring', 'Summer', 'Autumn', 'Winter', 'All year'] }),
      q('perigo', 'What is its danger?'),
    ],
    related: [rel('habitat', 'map-pin', 'Habitat', 'habitat')],
    propertyMap: { uso: 'uso', efeito: 'efeito', raridade: 'raridade' },
  },
  {
    id: 'artefatos', group: 'tipo', title: 'Artifacts', icon: '🛡', mainTypeIcon: 'shield',
    description: 'An artifact: power, origin, current owner, condition and where it is.',
    fallbackTitle: 'New artifact',
    questions: [
      q('nome', 'What is this artifact called?', { placeholder: 'E.g.: Sword of the High Tide' }),
      q('poder', 'What is its power?'),
      q('origem', 'Where did it come from? (origin)'),
      q('dono', 'Who is the current owner? (short name)', { placeholder: 'E.g.: Vera Bell' }),
      q('estado', 'What condition is it in?', { options: ['Whole', 'Worn', 'Broken', 'Lost', 'Sealed'] }),
      q('onde', 'Where is it? (short name)', { placeholder: 'E.g.: Bell Tower' }),
      q('preco', 'What is its price or curse?'),
    ],
    related: [rel('dono', 'user', 'Current owner', 'dono_atual'), rel('onde', 'map-pin', 'Where it is')],
    propertyMap: { poder: 'poder', origem: 'origem', estado: 'estado' },
  },
  {
    id: 'profissao', group: 'tipo', title: 'Profession', icon: '🧰', mainTypeIcon: 'briefcase',
    description: 'A craft: role, tools, requirements, where they work and who teaches it.',
    fallbackTitle: 'New profession',
    questions: [
      q('nome', 'What is this craft called?', { placeholder: 'E.g.: Reed weaver' }),
      q('funcao', 'What does this person do? (role)'),
      q('ferramentas', 'What are their tools?'),
      q('requisitos', 'What does it take to join? (requirements)'),
      q('onde', 'Where do they work? (short name)', { placeholder: 'E.g.: Tide Harbor' }),
      q('mestre', 'A known master of this craft (short name)', { placeholder: 'E.g.: Old Tomas' }),
      q('ganho', 'How much do they earn?', { options: ['Little', 'Enough', 'Well', 'Very well'] }),
    ],
    related: [rel('onde', 'map-pin', 'Where they work'), rel('mestre', 'user', 'Known master')],
    propertyMap: { funcao: 'funcao', ferramentas: 'ferramentas', requisitos: 'requisitos' },
  },
  {
    id: 'religiao', group: 'tipo', title: 'Religion', icon: '⛩', mainTypeIcon: 'temple',
    description: 'A faith: deity, belief, rituals, symbol and main temple.',
    fallbackTitle: 'New religion',
    questions: [
      q('nome', 'What is this faith called?', { placeholder: 'E.g.: Cult of the High Tide' }),
      q('deus', 'Who is the deity? (short name)', { placeholder: 'E.g.: Mother Tide' }),
      q('crenca', 'What do the faithful believe? (belief)'),
      q('rito', 'An important ritual of theirs'),
      q('simbolo', 'What is its symbol?'),
      q('templo', 'Where is the main temple? (short name)', { placeholder: 'E.g.: Temple of the Tide' }),
      q('tabu', 'What is forbidden to followers of this faith?'),
    ],
    related: [rel('deus', 'user', 'Deity', 'divindade'), rel('templo', 'map-pin', 'Main temple')],
    propertyMap: { crenca: 'crenca', rito: 'rituais', simbolo: 'simbolo' },
  },
]

export function worldBuilders(locale: BuilderLocale): BuilderDef[] {
  return locale === 'en' ? [...EN_TIPO, ...EN_TEMA] : [...PT_TIPO, ...PT_TEMA]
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
 * em seções e as propriedades do tipo preenchidas, e os relacionados
 * (só os respondidos), cada um com o texto apontando de volta para o
 * principal. A tela cria os cards (ou liga num existente escolhido)
 * e troca os nomes por menções reais.
 */
export function planBuilder(
  locale: BuilderLocale,
  id: BuilderId,
  answers: Record<string, string>,
): BuilderPlan {
  const def = worldBuilder(locale, id)
  const clean = (questionId: string) => (answers[questionId] ?? '').trim()
  const mainTitle = builderTitleFromAnswer(clean('nome')) || def.fallbackTitle

  const properties: Record<string, unknown> = {}
  for (const [questionId, propertyKey] of Object.entries(def.propertyMap ?? {})) {
    const answer = clean(questionId)
    if (!answer) continue
    const question = def.questions.find((item) => item.id === questionId)
    if (question?.numeric) {
      const value = Number(answer.replace(',', '.'))
      if (Number.isFinite(value)) properties[propertyKey] = value
    } else if (def.shortProperties?.includes(questionId)) {
      properties[propertyKey] = builderTitleFromAnswer(answer)
    } else {
      properties[propertyKey] = answer
    }
  }

  const related: BuilderCardPlan[] = []
  for (const relDef of def.related) {
    const answer = clean(relDef.questionId)
    if (!answer) continue
    const title = builderTitleFromAnswer(answer)
    if (!title) continue
    // Propriedade de texto guarda o nome; a de card (pai/mãe) a tela
    // preenche com o id depois de criar ou escolher o card.
    if (relDef.propertyKey && relDef.propertyKind !== 'card') {
      properties[relDef.propertyKey] = title
    }
    related.push({
      title,
      typeIcon: relDef.typeIcon,
      role: relDef.role,
      questionId: relDef.questionId,
      propertyKey: relDef.propertyKey,
      propertyKind: relDef.propertyKind,
      properties:
        relDef.typeIcon === 'leaf' || relDef.typeIcon === 'paw-print'
          ? { habitat: mainTitle }
          : {},
      contentText:
        locale === 'en'
          ? `${relDef.role} of ${mainTitle}, created with the ${def.title} builder.`
          : `${relDef.role} de ${mainTitle}, criado com o construtor de ${def.title}.`,
    })
  }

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
