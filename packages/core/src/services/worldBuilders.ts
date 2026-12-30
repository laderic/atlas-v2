/**
 * Construtores guiados (1.0.33; um para cada tipo de card na
 * 1.0.40; refeitos abrangendo tudo na 1.0.42, pedido do laderic:
 * "tem coisas da ficha que ele n abrange como propriedades e tudo
 * mais como historia e tals"): guias por perguntas em etapas —
 * básico, detalhes, história e ligações — cobrindo TODAS as
 * propriedades do tipo (o Personagem ganhou título, idade,
 * nascimento, morte, pai, mãe, cônjuge, arco, passado, hábitos e
 * comportamento) e as seções de texto que fazem sentido para cada
 * tipo (história, aparência, segredos, relações…). Pular pergunta
 * ou etapa inteira pode, voltar pode; resposta vazia não vira card
 * nem seção. Sem tipo novo: tudo nasce nos 14 tipos fixos, casados
 * pelo ícone.
 *
 * Aqui mora só a regra pura: as perguntas (pt/en, numa spec só para
 * os dois idiomas nunca desencontrarem) e o plano de cards a partir
 * das respostas. Quem cria de verdade é a tela, com o criar-card de
 * sempre — menções viram ligação real entre os cards. Pergunta de
 * card ligado pode escolher um card que já existe (a tela mostra o
 * seletor com busca, foto e tipo); nesse caso o plano continua o
 * mesmo e a tela liga no existente em vez de criar outro. Resposta
 * de propriedade preenche a propriedade de verdade (número vira
 * número, escolha vira escolha, data vira data de fantasia) e o
 * resto vira seção nomeada no texto do card.
 *
 * Na 1.0.43, card já criado também passa pelo construtor de novo:
 * o guia abre preenchido com o que o card tem e cada mudança
 * proposta é marcável por si na revisão — nada entra direto, só o
 * que a pessoa marcar (pedido do laderic).
 *
 * Na 1.0.44, correção achada pelo laderic testando: resposta de
 * propriedade estava indo também para o textão ("manda para parte
 * de historia tudo ate oq era para ir para as propriedades" e "nos
 * que ja começam tambem manda as coisas da propriedades para a
 * parte do textao"). Agora propriedade vai só para a ficha, nos
 * dois caminhos (criar novo e passar existente); seção de texto é
 * só para pergunta de seção. Card antigo com a seção duplicada da
 * propriedade ganha, no refazer, a remoção dela como item marcável
 * — e se a resposta só estava na seção, ela migra para a ficha.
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
/** Etapa do guia: a tela mostra onde a pessoa está e deixa pular a etapa. */
export type BuilderStage = 'basico' | 'detalhes' | 'historia' | 'ligacoes'

export interface BuilderQuestion {
  id: string
  stage: BuilderStage
  label: string
  hint?: string
  placeholder?: string
  /** Opções rápidas (botões); escrever livre continua valendo. */
  options?: string[]
  /** Resposta é número (propriedade numérica do tipo). */
  numeric?: boolean
  /** Resposta é data de fantasia (campo de data do tipo). */
  date?: boolean
  /** Título da seção que a resposta vira no texto do card. */
  section?: string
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

/* ---------------- spec bilíngue dos guias ---------------- */

type Pair = [string, string]

interface QExtra {
  section?: Pair
  hint?: Pair
  placeholder?: Pair
  options?: [string[], string[]]
  numeric?: boolean
  date?: boolean
}

interface QSpec {
  id: string
  stage: BuilderStage
  pt: string
  en: string
  extra?: QExtra
}

const q = (id: string, stage: BuilderStage, pt: string, en: string, extra?: QExtra): QSpec => ({
  id,
  stage,
  pt,
  en,
  extra,
})

interface RelSpec {
  questionId: string
  typeIcon: string
  pt: string
  en: string
  propertyKey?: string
  propertyKind?: 'text' | 'card'
}

const rel = (
  questionId: string,
  typeIcon: string,
  pt: string,
  en: string,
  propertyKey?: string,
  propertyKind?: 'text' | 'card',
): RelSpec => ({ questionId, typeIcon, pt, en, propertyKey, propertyKind })

interface BuilderSpec {
  id: BuilderId
  group: BuilderGroup
  icon: string
  mainTypeIcon: string
  pt: { title: string; description: string; fallbackTitle: string }
  en: { title: string; description: string; fallbackTitle: string }
  questions: QSpec[]
  related: RelSpec[]
  propertyMap?: Record<string, string>
  shortProperties?: string[]
}

/** Os quatro temáticos de mundo, aprofundados junto na 1.0.42. */
const TEMA: BuilderSpec[] = [
  {
    id: 'ecossistema', group: 'tema', icon: '🌲', mainTypeIcon: 'map-pin',
    pt: { title: 'Ecossistema', description: 'Um lugar vivo: clima, o que sustenta a vida, planta, animal, perigo e história — ligados.', fallbackTitle: 'Novo ecossistema' },
    en: { title: 'Ecosystem', description: 'A living place: climate, what sustains life, plant, animal, danger and history — linked.', fallbackTitle: 'New ecosystem' },
    questions: [
      q('nome', 'basico', 'Como se chama esse lugar?', 'What is this place called?', { placeholder: ['Ex.: Pântano das Lanternas', 'E.g.: Lantern Swamp'] }),
      q('clima', 'basico', 'Como é o clima e o terreno?', 'What are the climate and terrain like?', {
        section: ['Clima e terreno', 'Climate and terrain'],
        options: [
          ['Floresta úmida', 'Deserto quente', 'Montanha fria', 'Pântano', 'Costa ventosa', 'Planície seca'],
          ['Wet forest', 'Hot desert', 'Cold mountain', 'Swamp', 'Windy coast', 'Dry plain'],
        ],
      }),
      q('base', 'basico', 'O que sustenta a vida aqui? (água, luz, magia, carcaças…)', 'What sustains life here? (water, light, magic, carcasses…)', { section: ['O que sustenta a vida', 'What sustains life'] }),
      q('estacoes', 'detalhes', 'Como ele muda com as estações?', 'How does it change with the seasons?', { section: ['Estações', 'Seasons'] }),
      q('predador', 'detalhes', 'Quem caça quem? Qual é o perigo maior?', 'Who hunts whom? What is the greatest danger?', { section: ['Cadeia alimentar e perigo', 'Food chain and danger'] }),
      q('ameaca', 'detalhes', 'O que ameaça esse equilíbrio?', 'What threatens this balance?', { section: ['Ameaça ao equilíbrio', 'Threat to the balance'] }),
      q('historia', 'historia', 'Qual é a história desse lugar? (como ele ficou assim)', 'What is the history of this place? (how it came to be this way)', { section: ['História', 'History'] }),
      q('segredo', 'historia', 'Qual é o segredo escondido aqui?', 'What secret is hidden here?', { section: ['Segredo', 'Secret'] }),
      q('regiao', 'ligacoes', 'Em que região ele fica? (nome curto)', 'In which region is it? (short name)', { placeholder: ['Ex.: Costa do Sal', 'E.g.: Salt Coast'] }),
      q('planta', 'ligacoes', 'Uma planta marcante daqui (nome curto)', 'A signature plant from here (short name)', { placeholder: ['Ex.: Lírio-lanterna', 'E.g.: Lantern lily'] }),
      q('animal', 'ligacoes', 'Um animal comum daqui (nome curto)', 'A common animal from here (short name)', { placeholder: ['Ex.: Sapo-de-vidro', 'E.g.: Glass frog'] }),
    ],
    related: [
      rel('regiao', 'map-pin', 'Região', 'Region', 'regiao'),
      rel('planta', 'leaf', 'Planta marcante', 'Signature plant'),
      rel('animal', 'paw-print', 'Animal comum', 'Common animal'),
    ],
  },
  {
    id: 'cultura', group: 'tema', icon: '🏺', mainTypeIcon: 'map-pin',
    pt: { title: 'Cultura', description: 'Um povo: onde vive, do que vive, o que valoriza, tradição, ofício, língua e história.', fallbackTitle: 'Nova cultura' },
    en: { title: 'Culture', description: 'A people: where they live, what they live on, what they value, tradition, craft, language and history.', fallbackTitle: 'New culture' },
    questions: [
      q('nome', 'basico', 'Como esse povo se chama?', 'What is this people called?', { placeholder: ['Ex.: Povo do Rio Fundo', 'E.g.: Deep River Folk'] }),
      q('onde', 'basico', 'Onde eles vivem?', 'Where do they live?', { section: ['Onde vivem', 'Where they live'] }),
      q('populacao', 'basico', 'Quanta gente é esse povo? (número)', 'How many people are they? (number)', { numeric: true, placeholder: ['Ex.: 8000', 'E.g.: 8000'] }),
      q('sustento', 'basico', 'Do que eles vivem? (comida, comércio, ofício)', 'What do they live on? (food, trade, craft)', { section: ['Sustento', 'Livelihood'] }),
      q('valor', 'detalhes', 'O que eles mais valorizam?', 'What do they value most?', { section: ['Valores', 'Values'] }),
      q('costumes', 'detalhes', 'Como é o dia a dia deles? (casa, comida, roupa, família)', 'What is their daily life like? (home, food, clothing, family)', { section: ['Costumes', 'Customs'] }),
      q('tabu', 'detalhes', 'Um tabu ou conflito interno deles?', 'A taboo or internal conflict of theirs?', { section: ['Tabu e conflito', 'Taboo and conflict'] }),
      q('historia', 'historia', 'Qual é a história desse povo? (de onde vieram, o que já sofreram)', 'What is the history of this people? (where they came from, what they endured)', { section: ['História', 'History'] }),
      q('tradicao', 'ligacoes', 'Uma tradição ou festa deles (nome curto)', 'A tradition or festival of theirs (short name)', { placeholder: ['Ex.: Noite das Lanternas', 'E.g.: Night of Lanterns'] }),
      q('oficio', 'ligacoes', 'Um ofício típico deles (nome curto)', 'A typical craft of theirs (short name)', { placeholder: ['Ex.: Tecelão de junco', 'E.g.: Reed weaver'] }),
      q('lingua', 'ligacoes', 'Como se chama a língua deles? (nome curto)', 'What is their language called? (short name)', { placeholder: ['Ex.: Riofalado', 'E.g.: Riverspeech'] }),
      q('lider', 'ligacoes', 'Quem lidera esse povo? (nome curto)', 'Who leads this people? (short name)', { placeholder: ['Ex.: Vera Sino', 'E.g.: Vera Bell'] }),
    ],
    related: [
      rel('tradicao', 'book-open', 'Tradição', 'Tradition'),
      rel('oficio', 'briefcase', 'Ofício típico', 'Typical craft'),
      rel('lingua', 'languages', 'Língua', 'Language'),
      rel('lider', 'user', 'Liderança', 'Leadership'),
    ],
    propertyMap: { onde: 'regiao', populacao: 'populacao' },
    shortProperties: ['onde'],
  },
  {
    id: 'panteao', group: 'tema', icon: '⛩', mainTypeIcon: 'temple',
    pt: { title: 'Panteão', description: 'Uma fé: deus maior, domínio, crença, rito, tabu e o mito que explica o mundo.', fallbackTitle: 'Novo panteão' },
    en: { title: 'Pantheon', description: 'A faith: chief deity, domain, belief, rite, taboo and the myth that explains the world.', fallbackTitle: 'New pantheon' },
    questions: [
      q('nome', 'basico', 'Como se chama essa fé?', 'What is this faith called?', { placeholder: ['Ex.: Culto da Maré Alta', 'E.g.: Cult of the High Tide'] }),
      q('dominio', 'basico', 'A divindade maior manda em quê? (mar, morte, colheita…)', 'What does the chief deity rule? (sea, death, harvest…)', { section: ['Domínio', 'Domain'] }),
      q('crenca', 'basico', 'No que os fiéis acreditam? (crença)', 'What do the faithful believe? (belief)', { section: ['Crença', 'Belief'] }),
      q('simbolo', 'basico', 'Qual é o símbolo dela?', 'What is its symbol?'),
      q('rito', 'detalhes', 'Um rito importante dos fiéis', 'An important rite of the faithful', { section: ['Rituais', 'Rituals'] }),
      q('festa', 'detalhes', 'Qual é a festa principal dessa fé?', 'What is the main festival of this faith?', { section: ['Festa principal', 'Main festival'] }),
      q('tabu', 'detalhes', 'O que é proibido para quem segue essa fé?', 'What is forbidden to followers of this faith?', { section: ['Tabu', 'Taboo'] }),
      q('historia', 'historia', 'Como essa fé nasceu? Qual é a história dela?', 'How was this faith born? What is its history?', { section: ['História', 'History'] }),
      q('deus', 'ligacoes', 'Quem é a divindade maior? (nome curto)', 'Who is the chief deity? (short name)', { placeholder: ['Ex.: Mãe Maré', 'E.g.: Mother Tide'] }),
      q('mito', 'ligacoes', 'Um mito dessa fé (nome curto)', 'A myth of this faith (short name)', { placeholder: ['Ex.: O Primeiro Afogamento', 'E.g.: The First Drowning'] }),
      q('templo', 'ligacoes', 'Onde fica o templo principal? (nome curto)', 'Where is the main temple? (short name)', { placeholder: ['Ex.: Templo da Maré', 'E.g.: Temple of the Tide'] }),
    ],
    related: [
      rel('deus', 'user', 'Divindade maior', 'Chief deity', 'divindade'),
      rel('mito', 'book-open', 'Mito', 'Myth'),
      rel('templo', 'map-pin', 'Templo principal', 'Main temple'),
    ],
    propertyMap: { simbolo: 'simbolo', rito: 'rituais', crenca: 'crenca' },
  },
  {
    id: 'faccoes', group: 'tema', icon: '🚩', mainTypeIcon: 'flag',
    pt: { title: 'Facções', description: 'Um grupo com poder: objetivo, líder, sede, recurso, rival, fraqueza e história.', fallbackTitle: 'Nova facção' },
    en: { title: 'Factions', description: 'A group with power: goal, leader, headquarters, resource, rival, weakness and history.', fallbackTitle: 'New faction' },
    questions: [
      q('nome', 'basico', 'Como se chama esse grupo?', 'What is this group called?', { placeholder: ['Ex.: Guilda dos Sinos', 'E.g.: Guild of Bells'] }),
      q('objetivo', 'basico', 'O que eles querem?', 'What do they want?', { section: ['Objetivo', 'Goal'] }),
      q('simbolo', 'basico', 'Qual é o símbolo ou o lema deles?', 'What is their symbol or motto?', { section: ['Símbolo e lema', 'Symbol and motto'] }),
      q('tamanho', 'basico', 'Quão grande é o grupo?', 'How big is the group?', {
        section: ['Tamanho', 'Size'],
        options: [
          ['Um punhado', 'Dezenas', 'Centenas', 'Milhares', 'Espalhados pelo mundo'],
          ['A handful', 'Dozens', 'Hundreds', 'Thousands', 'Spread across the world'],
        ],
      }),
      q('recurso', 'detalhes', 'De onde vem o poder deles? (dinheiro, medo, segredos…)', 'Where does their power come from? (money, fear, secrets…)', { section: ['Fonte de poder', 'Source of power'] }),
      q('metodos', 'detalhes', 'Como eles agem para conseguir o que querem?', 'How do they act to get what they want?', { section: ['Métodos', 'Methods'] }),
      q('fraqueza', 'detalhes', 'Qual é a fraqueza ou o segredo deles?', 'What is their weakness or secret?', { section: ['Fraqueza e segredo', 'Weakness and secret'] }),
      q('historia', 'historia', 'Como esse grupo nasceu? Qual é a história dele?', 'How was this group born? What is its history?', { section: ['História', 'History'] }),
      q('lider', 'ligacoes', 'Quem lidera? (nome curto)', 'Who leads them? (short name)', { placeholder: ['Ex.: Vera Sino', 'E.g.: Vera Bell'] }),
      q('sede', 'ligacoes', 'Onde fica a sede deles? (nome curto)', 'Where is their headquarters? (short name)', { placeholder: ['Ex.: Torre dos Sinos', 'E.g.: Bell Tower'] }),
      q('rival', 'ligacoes', 'Quem é o rival deles? (nome curto)', 'Who is their rival? (short name)', { placeholder: ['Ex.: Casa do Sal', 'E.g.: House of Salt'] }),
      q('aliado', 'ligacoes', 'Quem é aliado deles? (nome curto)', 'Who is their ally? (short name)', { placeholder: ['Ex.: Ordem dos Cartógrafos', 'E.g.: Order of Cartographers'] }),
    ],
    related: [
      rel('lider', 'user', 'Líder', 'Leader', 'lider'),
      rel('sede', 'map-pin', 'Sede', 'Headquarters', 'sede'),
      rel('rival', 'flag', 'Rival', 'Rival'),
      rel('aliado', 'flag', 'Aliado', 'Ally'),
    ],
  },
]

/**
 * Um construtor para cada tipo fixo de card, abrangendo todas as
 * propriedades do tipo e as seções de texto dele (1.0.42).
 */
const TIPO: BuilderSpec[] = [
  {
    id: 'personagem', group: 'tipo', icon: '👤', mainTypeIcon: 'user',
    pt: { title: 'Personagem', description: 'Uma pessoa inteira: título, idade, aparência, jeito, passado, arco, segredo e família.', fallbackTitle: 'Novo personagem' },
    en: { title: 'Character', description: 'A whole person: title, age, appearance, manner, past, arc, secret and family.', fallbackTitle: 'New character' },
    questions: [
      q('nome', 'basico', 'Como essa pessoa se chama?', 'What is this person called?', { placeholder: ['Ex.: Vera Sino', 'E.g.: Vera Bell'] }),
      q('titulo', 'basico', 'Qual é o título ou apelido dela? (capitã, o Manco, senhora de…)', 'What is their title or nickname? (captain, the Lame, lady of…)', { placeholder: ['Ex.: Capitã do Porto', 'E.g.: Harbor Captain'] }),
      q('idade', 'basico', 'Quantos anos ela tem? (número)', 'How old are they? (number)', { numeric: true, placeholder: ['Ex.: 34', 'E.g.: 34'] }),
      q('nascimento', 'basico', 'Quando ela nasceu?', 'When were they born?', {
        date: true,
        hint: ['Dia, mês e ano do calendário do mundo — pode pular.', 'Day, month and year of the world calendar — you can skip.'],
      }),
      q('ocupacao', 'basico', 'O que ela faz da vida? (ocupação)', 'What do they do for a living? (occupation)', { placeholder: ['Ex.: Capitã do porto', 'E.g.: Harbor captain'] }),
      q('aparencia', 'basico', 'Como ela é por fora? (aparência, marca, jeito de vestir)', 'What do they look like? (appearance, mark, way of dressing)', { section: ['Aparência', 'Appearance'] }),
      q('comportamento', 'detalhes', 'Como ela se comporta com os outros? (jeito, temperamento, mania de falar)', 'How do they behave with others? (manner, temperament, way of speaking)', { section: ['Comportamento', 'Behavior'] }),
      q('habitos', 'detalhes', 'Quais são os hábitos dela? (o que ela faz todo dia, vícios, rituais)', 'What are their habits? (what they do every day, vices, rituals)', { section: ['Hábitos', 'Habits'] }),
      q('motivacao', 'detalhes', 'O que ela mais quer? (motivação)', 'What do they want most? (motivation)', { section: ['Motivação', 'Motivation'] }),
      q('medo', 'detalhes', 'Do que ela tem medo?', 'What are they afraid of?', { section: ['Medo', 'Fear'] }),
      q('segredo', 'detalhes', 'Qual é o segredo dela?', 'What is their secret?', { section: ['Segredo', 'Secret'] }),
      q('passado', 'historia', 'Qual é a história dela até aqui? (passado: de onde veio, o que viveu, o que perdeu)', 'What is their story so far? (past: where they came from, what they lived, what they lost)', { section: ['História', 'History'] }),
      q('arco', 'historia', 'Para onde ela está indo? Como ela pode mudar? (arco)', 'Where are they heading? How might they change? (arc)', { section: ['Arco', 'Arc'] }),
      q('morte', 'historia', 'Se ela já morreu: quando foi?', 'If they already died: when was it?', {
        date: true,
        hint: ['Só para personagem morto — se está vivo, pule.', 'Only for a dead character — if alive, skip.'],
      }),
      q('pai', 'ligacoes', 'Pai dela (nome curto)', 'Their father (short name)', { placeholder: ['Ex.: Tomás Sino', 'E.g.: Tomas Bell'] }),
      q('mae', 'ligacoes', 'Mãe dela (nome curto)', 'Their mother (short name)', { placeholder: ['Ex.: Lúcia Sino', 'E.g.: Lucia Bell'] }),
      q('conjuge', 'ligacoes', 'Cônjuge dela (nome curto)', 'Their spouse (short name)', { placeholder: ['Ex.: Rui Maré', 'E.g.: Rui Tide'] }),
      q('onde', 'ligacoes', 'Onde ela vive? (nome curto)', 'Where do they live? (short name)', { placeholder: ['Ex.: Torre dos Sinos', 'E.g.: Bell Tower'] }),
      q('aliado', 'ligacoes', 'Um aliado ou rival importante dela (nome curto)', 'An important ally or rival of theirs (short name)', { placeholder: ['Ex.: Casa do Sal', 'E.g.: House of Salt'] }),
    ],
    related: [
      rel('pai', 'user', 'Pai', 'Father', 'pai', 'card'),
      rel('mae', 'user', 'Mãe', 'Mother', 'mae', 'card'),
      rel('conjuge', 'user', 'Cônjuge', 'Spouse', 'conjuge', 'card'),
      rel('onde', 'map-pin', 'Onde vive', 'Where they live'),
      rel('aliado', 'user', 'Aliado ou rival', 'Ally or rival'),
    ],
    propertyMap: {
      titulo: 'titulo', idade: 'idade', nascimento: 'nascimento', morte: 'morte',
      ocupacao: 'ocupacao', aparencia: 'aparencia', comportamento: 'comportamento',
      habitos: 'habitos', motivacao: 'motivacao', medo: 'medo', segredo: 'segredo',
      passado: 'passado', arco: 'arco',
    },
  },
  {
    id: 'lugar', group: 'tipo', icon: '📍', mainTypeIcon: 'map-pin',
    pt: { title: 'Lugar', description: 'Um lugar inteiro: como é, clima, gente, costumes, história, segredo e quem manda.', fallbackTitle: 'Novo lugar' },
    en: { title: 'Place', description: 'A whole place: what it is like, climate, people, customs, history, secret and who rules.', fallbackTitle: 'New place' },
    questions: [
      q('nome', 'basico', 'Como se chama esse lugar?', 'What is this place called?', { placeholder: ['Ex.: Porto das Marés', 'E.g.: Tide Harbor'] }),
      q('descricao', 'basico', 'Como é esse lugar? (o que se vê chegando, cheiro, som, tamanho)', 'What is this place like? (what you see arriving, smell, sound, size)', { section: ['Descrição', 'Description'] }),
      q('clima', 'basico', 'Como é o clima e o terreno?', 'What are the climate and terrain like?', {
        section: ['Clima e terreno', 'Climate and terrain'],
        options: [
          ['Cidade portuária', 'Vila de montanha', 'Floresta fechada', 'Deserto', 'Ilha', 'Capital'],
          ['Harbor city', 'Mountain village', 'Deep forest', 'Desert', 'Island', 'Capital'],
        ],
      }),
      q('populacao', 'basico', 'Quanta gente vive aqui? (número)', 'How many people live here? (number)', { numeric: true, placeholder: ['Ex.: 12000', 'E.g.: 12000'] }),
      q('economia', 'detalhes', 'Do que esse lugar vive? (comércio, plantio, mina, porto…)', 'What does this place live on? (trade, farming, mine, harbor…)', { section: ['Economia', 'Economy'] }),
      q('costumes', 'detalhes', 'Como é a vida de quem mora aqui? (costumes, festa, lei estranha)', 'What is life like for those who live here? (customs, festival, strange law)', { section: ['Costumes', 'Customs'] }),
      q('defesa', 'detalhes', 'Como esse lugar se defende? (muralha, guarda, geografia, magia)', 'How does this place defend itself? (wall, guard, geography, magic)', { section: ['Defesa', 'Defense'] }),
      q('historia', 'historia', 'Qual é a história desse lugar? (fundação, guerra, queda, renascimento)', 'What is the history of this place? (founding, war, fall, rebirth)', { section: ['História', 'History'] }),
      q('segredo', 'historia', 'Qual é o segredo ou o perigo desse lugar?', 'What is the secret or danger of this place?', { section: ['Segredo e perigo', 'Secret and danger'] }),
      q('regiao', 'ligacoes', 'Em que região ele fica? (nome curto)', 'In which region is it? (short name)', { placeholder: ['Ex.: Costa do Sal', 'E.g.: Salt Coast'] }),
      q('governante', 'ligacoes', 'Quem manda aqui? (nome curto)', 'Who rules here? (short name)', { placeholder: ['Ex.: Casa do Sal', 'E.g.: House of Salt'] }),
      q('ponto', 'ligacoes', 'Um ponto marcante daqui (nome curto)', 'A landmark here (short name)', { placeholder: ['Ex.: Farol Quebrado', 'E.g.: Broken Lighthouse'] }),
    ],
    related: [
      rel('regiao', 'map-pin', 'Região', 'Region', 'regiao'),
      rel('governante', 'flag', 'Quem manda', 'Who rules'),
      rel('ponto', 'map-pin', 'Ponto marcante', 'Landmark'),
    ],
    propertyMap: { populacao: 'populacao' },
  },
  {
    id: 'faccao', group: 'tipo', icon: '🚩', mainTypeIcon: 'flag',
    pt: { title: 'Facção', description: 'Um grupo inteiro: objetivo, tamanho, poder, métodos, fraqueza, história e rival.', fallbackTitle: 'Nova facção' },
    en: { title: 'Faction', description: 'A whole group: goal, size, power, methods, weakness, history and rival.', fallbackTitle: 'New faction' },
    questions: [
      q('nome', 'basico', 'Como se chama esse grupo?', 'What is this group called?', { placeholder: ['Ex.: Guilda dos Sinos', 'E.g.: Guild of Bells'] }),
      q('objetivo', 'basico', 'O que eles querem?', 'What do they want?', { section: ['Objetivo', 'Goal'] }),
      q('simbolo', 'basico', 'Qual é o símbolo ou o lema deles?', 'What is their symbol or motto?', { section: ['Símbolo e lema', 'Symbol and motto'] }),
      q('tamanho', 'basico', 'Quão grande é o grupo?', 'How big is the group?', {
        section: ['Tamanho', 'Size'],
        options: [
          ['Um punhado', 'Dezenas', 'Centenas', 'Milhares', 'Espalhados pelo mundo'],
          ['A handful', 'Dozens', 'Hundreds', 'Thousands', 'Spread across the world'],
        ],
      }),
      q('recurso', 'detalhes', 'De onde vem o poder deles? (dinheiro, medo, segredos…)', 'Where does their power come from? (money, fear, secrets…)', { section: ['Fonte de poder', 'Source of power'] }),
      q('metodos', 'detalhes', 'Como eles agem para conseguir o que querem?', 'How do they act to get what they want?', { section: ['Métodos', 'Methods'] }),
      q('entrada', 'detalhes', 'Como alguém entra para o grupo? (prova, juramento, preço)', 'How does someone join the group? (trial, oath, price)', { section: ['Como entrar', 'How to join'] }),
      q('fraqueza', 'detalhes', 'Qual é a fraqueza ou o segredo deles?', 'What is their weakness or secret?', { section: ['Fraqueza e segredo', 'Weakness and secret'] }),
      q('historia', 'historia', 'Como esse grupo nasceu? Qual é a história dele?', 'How was this group born? What is its history?', { section: ['História', 'History'] }),
      q('lider', 'ligacoes', 'Quem lidera? (nome curto)', 'Who leads them? (short name)', { placeholder: ['Ex.: Vera Sino', 'E.g.: Vera Bell'] }),
      q('sede', 'ligacoes', 'Onde fica a sede deles? (nome curto)', 'Where is their headquarters? (short name)', { placeholder: ['Ex.: Torre dos Sinos', 'E.g.: Bell Tower'] }),
      q('rival', 'ligacoes', 'Quem é o rival deles? (nome curto)', 'Who is their rival? (short name)', { placeholder: ['Ex.: Casa do Sal', 'E.g.: House of Salt'] }),
      q('aliado', 'ligacoes', 'Quem é aliado deles? (nome curto)', 'Who is their ally? (short name)', { placeholder: ['Ex.: Ordem dos Cartógrafos', 'E.g.: Order of Cartographers'] }),
    ],
    related: [
      rel('lider', 'user', 'Líder', 'Leader', 'lider'),
      rel('sede', 'map-pin', 'Sede', 'Headquarters', 'sede'),
      rel('rival', 'flag', 'Rival', 'Rival'),
      rel('aliado', 'flag', 'Aliado', 'Ally'),
    ],
  },
  {
    id: 'item', group: 'tipo', icon: '💎', mainTypeIcon: 'gem',
    pt: { title: 'Item', description: 'Um objeto inteiro: descrição, raridade, valor, uso, defeito, história e dono.', fallbackTitle: 'Novo item' },
    en: { title: 'Item', description: 'A whole object: description, rarity, value, use, flaw, history and owner.', fallbackTitle: 'New item' },
    questions: [
      q('nome', 'basico', 'Como se chama esse item?', 'What is this item called?', { placeholder: ['Ex.: Chave de Maré', 'E.g.: Tide Key'] }),
      q('descricao', 'basico', 'Como ele é? (descrição: tamanho, material, marca, peso)', 'What is it like? (description: size, material, mark, weight)', { section: ['Descrição', 'Description'] }),
      q('raridade', 'basico', 'Quão raro ele é?', 'How rare is it?', {
        options: [
          ['Comum', 'Incomum', 'Raro', 'Lendário'],
          ['Common', 'Uncommon', 'Rare', 'Legendary'],
        ],
      }),
      q('valor', 'basico', 'Quanto ele vale? (número)', 'How much is it worth? (number)', { numeric: true, placeholder: ['Ex.: 500', 'E.g.: 500'] }),
      q('quantidade', 'basico', 'É único ou tem muitos?', 'Is it unique or are there many?', {
        options: [
          ['Único', 'Muitos'],
          ['Single', 'Many'],
        ],
      }),
      q('uso', 'detalhes', 'Para que ele serve? O que ele faz?', 'What is it for? What does it do?', { section: ['Uso', 'Use'] }),
      q('defeito', 'detalhes', 'Qual é o defeito ou o preço de usar?', 'What is its flaw or the price of using it?', { section: ['Defeito e preço', 'Flaw and price'] }),
      q('historia', 'historia', 'Qual é a história dele? (quem fez, por onde passou, quem já teve)', 'What is its history? (who made it, where it has been, who held it)', { section: ['História', 'History'] }),
      q('dono', 'ligacoes', 'Quem é o dono dele? (nome curto)', 'Who owns it? (short name)', { placeholder: ['Ex.: Vera Sino', 'E.g.: Vera Bell'] }),
      q('onde', 'ligacoes', 'Onde ele está guardado? (nome curto)', 'Where is it kept? (short name)', { placeholder: ['Ex.: Torre dos Sinos', 'E.g.: Bell Tower'] }),
      q('criador', 'ligacoes', 'Quem fez esse item? (nome curto)', 'Who made this item? (short name)', { placeholder: ['Ex.: Ferreiro do Rio', 'E.g.: River Smith'] }),
    ],
    related: [
      rel('dono', 'user', 'Dono', 'Owner'),
      rel('onde', 'map-pin', 'Onde está', 'Where it is'),
      rel('criador', 'user', 'Quem fez', 'Maker'),
    ],
    propertyMap: { raridade: 'raridade', valor: 'valor', quantidade: 'quantidade' },
  },
  {
    id: 'criatura', group: 'tipo', icon: '🐾', mainTypeIcon: 'paw-print',
    pt: { title: 'Criatura', description: 'Um bicho inteiro: aparência, tamanho, comida, comportamento, fraqueza, origem e habitat.', fallbackTitle: 'Nova criatura' },
    en: { title: 'Creature', description: 'A whole beast: appearance, size, food, behavior, weakness, origin and habitat.', fallbackTitle: 'New creature' },
    questions: [
      q('nome', 'basico', 'Como se chama essa criatura?', 'What is this creature called?', { placeholder: ['Ex.: Sapo-de-vidro', 'E.g.: Glass frog'] }),
      q('aparencia', 'basico', 'Como ela é por fora? (tamanho, cor, marca)', 'What does it look like? (size, color, mark)', { section: ['Aparência', 'Appearance'] }),
      q('tamanho', 'basico', 'Qual é o tamanho dela?', 'How big is it?', {
        section: ['Tamanho', 'Size'],
        options: [
          ['Do tamanho de um inseto', 'De um gato', 'De uma pessoa', 'De um cavalo', 'Gigante'],
          ['Insect-sized', 'Cat-sized', 'Person-sized', 'Horse-sized', 'Giant'],
        ],
      }),
      q('perigo', 'basico', 'Nível de perigo (número)', 'Danger level (number)', { numeric: true, placeholder: ['Ex.: 3', 'E.g.: 3'] }),
      q('dieta', 'detalhes', 'O que ela come?', 'What does it eat?', {
        section: ['Alimentação', 'Diet'],
        options: [
          ['Plantas', 'Carne', 'De tudo', 'Insetos', 'Sangue', 'Magia'],
          ['Plants', 'Meat', 'Everything', 'Insects', 'Blood', 'Magic'],
        ],
      }),
      q('comportamento', 'detalhes', 'Como ela se comporta? (caça, foge, protege, vive em bando…)', 'How does it behave? (hunts, flees, guards, lives in packs…)', { section: ['Comportamento', 'Behavior'] }),
      q('fraqueza', 'detalhes', 'Qual é a fraqueza dela?', 'What is its weakness?', { section: ['Fraqueza', 'Weakness'] }),
      q('uso', 'detalhes', 'Para que ela serve? (montaria, caça, remédio, guarda…)', 'What is it good for? (mount, hunting, medicine, guard…)', { section: ['Uso', 'Use'] }),
      q('sinais', 'detalhes', 'Que sinais ela deixa? (pegada, som, cheiro, ninho)', 'What signs does it leave? (tracks, sound, smell, nest)', { section: ['Sinais e rastros', 'Signs and tracks'] }),
      q('origem', 'historia', 'De onde ela veio? Qual é a história ou lenda dela?', 'Where did it come from? What is its history or legend?', { section: ['Origem e lenda', 'Origin and legend'] }),
      q('habitat', 'ligacoes', 'Onde ela vive? (nome curto)', 'Where does it live? (short name)', { placeholder: ['Ex.: Pântano das Lanternas', 'E.g.: Lantern Swamp'] }),
      q('predador', 'ligacoes', 'Quem caça ela — ou quem ela caça? (nome curto)', 'Who hunts it — or who does it hunt? (short name)', { placeholder: ['Ex.: Garça-cinzenta', 'E.g.: Ash heron'] }),
    ],
    related: [
      rel('habitat', 'map-pin', 'Habitat', 'Habitat', 'habitat'),
      rel('predador', 'paw-print', 'Predador ou presa', 'Predator or prey'),
    ],
    propertyMap: { perigo: 'perigo' },
  },
  {
    id: 'lendas', group: 'tipo', icon: '📖', mainTypeIcon: 'book-open',
    pt: { title: 'Lendas', description: 'Uma história contada: o que aconteceu, origem, verdade, lição, sinais e quem aparece.', fallbackTitle: 'Nova lenda' },
    en: { title: 'Legends', description: 'A told story: what happened, origin, truth, lesson, signs and who appears in it.', fallbackTitle: 'New legend' },
    questions: [
      q('nome', 'basico', 'Como se chama essa lenda?', 'What is this legend called?', { placeholder: ['Ex.: O Primeiro Afogamento', 'E.g.: The First Drowning'] }),
      q('origem', 'basico', 'De onde ela veio? (origem: quem começou a contar, quando)', 'Where did it come from? (origin: who started telling it, when)', { section: ['Origem', 'Origin'] }),
      q('verdade', 'basico', 'Ela é verdade?', 'Is it true?', {
        section: ['É verdade?', 'Is it true?'],
        options: [
          ['Verdade', 'Meio verdade', 'Mentira', 'Ninguém sabe'],
          ['True', 'Half true', 'A lie', 'Nobody knows'],
        ],
      }),
      q('resumo', 'historia', 'Conta a história: o que aconteceu?', 'Tell the story: what happened?', { section: ['A história', 'The story'] }),
      q('moral', 'detalhes', 'Qual é a lição ou o aviso dela?', 'What is its lesson or warning?', { section: ['Lição e aviso', 'Lesson and warning'] }),
      q('sinal', 'detalhes', 'Que sinal prova ou desmente a lenda?', 'What sign proves or disproves the legend?', { section: ['Sinais', 'Signs'] }),
      q('variantes', 'detalhes', 'Como contam essa história de outro jeito? (outras versões)', 'How is this story told differently? (other versions)', { section: ['Outras versões', 'Other versions'] }),
      q('contador', 'ligacoes', 'Quem conta essa história? (nome curto)', 'Who tells this story? (short name)', { placeholder: ['Ex.: Velho Tomás', 'E.g.: Old Tomas'] }),
      q('onde', 'ligacoes', 'Onde ela aconteceu? (nome curto)', 'Where did it happen? (short name)', { placeholder: ['Ex.: Porto das Marés', 'E.g.: Tide Harbor'] }),
      q('personagem', 'ligacoes', 'Quem aparece nela? (nome curto)', 'Who appears in it? (short name)', { placeholder: ['Ex.: Mãe Maré', 'E.g.: Mother Tide'] }),
    ],
    related: [
      rel('contador', 'user', 'Quem conta', 'Who tells it'),
      rel('onde', 'map-pin', 'Onde aconteceu', 'Where it happened'),
      rel('personagem', 'user', 'Quem aparece nela', 'Who appears in it'),
    ],
    propertyMap: { origem: 'origem' },
  },
  {
    id: 'conhecimentos', group: 'tipo', icon: '📜', mainTypeIcon: 'scroll',
    pt: { title: 'Conhecimentos', description: 'Um saber inteiro: o que é, fonte, uso, quem pode aprender, preço, história e quem guarda.', fallbackTitle: 'Novo conhecimento' },
    en: { title: 'Lore', description: 'A whole piece of knowledge: what it is, source, use, who may learn it, price, history and who guards it.', fallbackTitle: 'New lore' },
    questions: [
      q('nome', 'basico', 'Como se chama esse saber?', 'What is this knowledge called?', { placeholder: ['Ex.: A Carta das Correntes', 'E.g.: The Chart of Currents'] }),
      q('resumo', 'basico', 'O que é esse saber? (o que ele ensina, em poucas linhas)', 'What is this knowledge? (what it teaches, in a few lines)', { section: ['O que é', 'What it is'] }),
      q('fonte', 'basico', 'De onde ele veio? (fonte: livro, mestre, ruína…)', 'Where did it come from? (source: book, master, ruin…)', { section: ['Fonte', 'Source'] }),
      q('uso', 'detalhes', 'Para que esse saber serve?', 'What is this knowledge good for?', { section: ['Uso', 'Use'] }),
      q('acesso', 'detalhes', 'Quem pode aprender?', 'Who may learn it?', {
        section: ['Quem pode aprender', 'Who may learn it'],
        options: [
          ['Qualquer um', 'Só iniciados', 'Proibido', 'Perdido'],
          ['Anyone', 'Only initiates', 'Forbidden', 'Lost'],
        ],
      }),
      q('preco', 'detalhes', 'Qual é o preço de aprender? (dinheiro, tempo, risco, juramento)', 'What is the price of learning it? (money, time, risk, oath)', { section: ['Preço e risco', 'Price and risk'] }),
      q('segredo', 'detalhes', 'O que escondem sobre esse saber?', 'What is hidden about this knowledge?', { section: ['O que escondem', 'What is hidden'] }),
      q('historia', 'historia', 'Qual é a história desse saber? (quem descobriu, quem tentou apagar)', 'What is the history of this knowledge? (who found it, who tried to erase it)', { section: ['História', 'History'] }),
      q('guardiao', 'ligacoes', 'Quem guarda esse saber? (nome curto)', 'Who guards this knowledge? (short name)', { placeholder: ['Ex.: Ordem dos Cartógrafos', 'E.g.: Order of Cartographers'] }),
      q('onde', 'ligacoes', 'Onde ele está guardado? (nome curto)', 'Where is it kept? (short name)', { placeholder: ['Ex.: Biblioteca Afundada', 'E.g.: Sunken Library'] }),
      q('autor', 'ligacoes', 'Quem escreveu ou descobriu? (nome curto)', 'Who wrote or discovered it? (short name)', { placeholder: ['Ex.: Velho Tomás', 'E.g.: Old Tomas'] }),
    ],
    related: [
      rel('guardiao', 'flag', 'Quem guarda', 'Who guards it'),
      rel('onde', 'map-pin', 'Onde está guardado', 'Where it is kept'),
      rel('autor', 'user', 'Quem escreveu ou descobriu', 'Author or discoverer'),
    ],
    propertyMap: { fonte: 'fonte' },
  },
  {
    id: 'magia', group: 'tipo', icon: '✨', mainTypeIcon: 'sparkles',
    pt: { title: 'Magia', description: 'Uma magia inteira: tipo, elemento, efeito, custo, limites, origem e quem usa.', fallbackTitle: 'Nova magia' },
    en: { title: 'Magic', description: 'A whole magic: type, element, effect, cost, limits, origin and who uses it.', fallbackTitle: 'New magic' },
    questions: [
      q('nome', 'basico', 'Como se chama essa magia?', 'What is this magic called?', { placeholder: ['Ex.: Chama que Não Queima', 'E.g.: Flame That Does Not Burn'] }),
      q('tipo', 'basico', 'Que tipo de magia é?', 'What type of magic is it?', {
        options: [
          ['Ataque', 'Cura', 'Ilusão', 'Proteção', 'Invocação', 'Adivinhação'],
          ['Attack', 'Healing', 'Illusion', 'Protection', 'Summoning', 'Divination'],
        ],
      }),
      q('elemento', 'basico', 'Qual é o elemento dela?', 'What is its element?', {
        options: [
          ['Fogo', 'Água', 'Terra', 'Ar', 'Luz', 'Sombra', 'Mente'],
          ['Fire', 'Water', 'Earth', 'Air', 'Light', 'Shadow', 'Mind'],
        ],
      }),
      q('efeito', 'basico', 'O que ela faz? (efeito)', 'What does it do? (effect)', { section: ['Efeito', 'Effect'] }),
      q('custo', 'detalhes', 'O que ela custa para quem usa? (custo)', 'What does it cost the user? (cost)', { section: ['Custo', 'Cost'] }),
      q('dificuldade', 'detalhes', 'Quão difícil é aprender?', 'How hard is it to learn?', {
        options: [
          ['Fácil', 'Média', 'Difícil', 'Quase impossível'],
          ['Easy', 'Medium', 'Hard', 'Nearly impossible'],
        ],
      }),
      q('sinais', 'detalhes', 'Como ela se manifesta? (luz, som, cheiro, gesto, palavra)', 'How does it manifest? (light, sound, smell, gesture, word)', { section: ['Como se manifesta', 'How it manifests'] }),
      q('limite', 'detalhes', 'Quais são os limites e as falhas dela? (o que ela não faz, o que dá errado)', 'What are its limits and failures? (what it cannot do, what goes wrong)', { section: ['Limites e falhas', 'Limits and failures'] }),
      q('aprendizado', 'detalhes', 'Como se aprende essa magia? (mestre, livro, pacto, dom)', 'How is this magic learned? (master, book, pact, gift)', { section: ['Como se aprende', 'How it is learned'] }),
      q('origem', 'historia', 'De onde ela veio? Qual é a história dela?', 'Where did it come from? What is its history?', { section: ['Origem e história', 'Origin and history'] }),
      q('quem', 'ligacoes', 'Quem usa essa magia? (nome curto)', 'Who uses this magic? (short name)', { placeholder: ['Ex.: Vera Sino', 'E.g.: Vera Bell'] }),
      q('onde', 'ligacoes', 'Onde ela é ensinada? (nome curto)', 'Where is it taught? (short name)', { placeholder: ['Ex.: Torre dos Sinos', 'E.g.: Bell Tower'] }),
      q('escola', 'ligacoes', 'Que escola ou ordem guarda essa magia? (nome curto)', 'Which school or order guards this magic? (short name)', { placeholder: ['Ex.: Ordem dos Cartógrafos', 'E.g.: Order of Cartographers'] }),
    ],
    related: [
      rel('quem', 'user', 'Quem usa', 'Who uses it'),
      rel('onde', 'map-pin', 'Onde é ensinada', 'Where it is taught'),
      rel('escola', 'flag', 'Escola ou ordem', 'School or order'),
    ],
    propertyMap: { tipo: 'tipo', elemento: 'elemento', efeito: 'efeito', custo: 'custo', dificuldade: 'dificuldade' },
  },
  {
    id: 'doenca', group: 'tipo', icon: '🤒', mainTypeIcon: 'pill',
    pt: { title: 'Doença', description: 'Uma doença inteira: sintomas, transmissão, evolução, cura, prevenção, sequelas e origem.', fallbackTitle: 'Nova doença' },
    en: { title: 'Disease', description: 'A whole disease: symptoms, spread, course, cure, prevention, aftereffects and origin.', fallbackTitle: 'New disease' },
    questions: [
      q('nome', 'basico', 'Como se chama essa doença?', 'What is this disease called?', { placeholder: ['Ex.: Febre das Lanternas', 'E.g.: Lantern Fever'] }),
      q('sintomas', 'basico', 'Quais são os sintomas?', 'What are the symptoms?', { section: ['Sintomas', 'Symptoms'] }),
      q('transmissao', 'basico', 'Como ela passa de um para outro?', 'How does it spread?', {
        options: [
          ['Ar', 'Água', 'Toque', 'Sangue', 'Inseto', 'Maldição'],
          ['Air', 'Water', 'Touch', 'Blood', 'Insect', 'Curse'],
        ],
      }),
      q('letalidade', 'basico', 'Quão mortal ela é?', 'How deadly is it?', {
        options: [
          ['Leve', 'Grave', 'Mortal', 'Quase sempre fatal'],
          ['Mild', 'Severe', 'Deadly', 'Almost always fatal'],
        ],
      }),
      q('duracao', 'detalhes', 'Quanto tempo ela dura e como evolui?', 'How long does it last and how does it progress?', { section: ['Duração e evolução', 'Duration and course'] }),
      q('quempega', 'detalhes', 'Quem pega mais fácil? (criança, velho, quem trabalha com…)', 'Who catches it most easily? (children, the old, those who work with…)', { section: ['Quem pega', 'Who catches it'] }),
      q('cura', 'detalhes', 'Qual é a cura?', 'What is the cure?', { section: ['Cura', 'Cure'] }),
      q('prevencao', 'detalhes', 'Como se evita pegar?', 'How is it avoided?', { section: ['Prevenção', 'Prevention'] }),
      q('sequela', 'detalhes', 'Que sequela ela deixa em quem sobrevive?', 'What aftereffects does it leave on survivors?', { section: ['Sequelas', 'Aftereffects'] }),
      q('historia', 'historia', 'Onde e quando ela surgiu? Já houve surto grande?', 'Where and when did it begin? Was there a great outbreak?', { section: ['Origem e surtos', 'Origin and outbreaks'] }),
      q('onde', 'ligacoes', 'Onde ela surgiu? (nome curto)', 'Where did it begin? (short name)', { placeholder: ['Ex.: Pântano das Lanternas', 'E.g.: Lantern Swamp'] }),
      q('quem', 'ligacoes', 'Quem sabe tratar? (nome curto)', 'Who knows how to treat it? (short name)', { placeholder: ['Ex.: Curandeira do Rio', 'E.g.: River Healer'] }),
    ],
    related: [
      rel('onde', 'map-pin', 'Onde surgiu', 'Where it began'),
      rel('quem', 'briefcase', 'Quem trata', 'Who treats it'),
    ],
    propertyMap: { sintomas: 'sintomas', transmissao: 'transmissao', cura: 'cura', letalidade: 'letalidade' },
  },
  {
    id: 'idioma', group: 'tipo', icon: '🗣', mainTypeIcon: 'languages',
    pt: { title: 'Idioma', description: 'Uma língua inteira: alfabeto, som, palavras, frases, dialetos, história e quem fala.', fallbackTitle: 'Novo idioma' },
    en: { title: 'Language', description: 'A whole language: alphabet, sound, words, sentences, dialects, history and who speaks it.', fallbackTitle: 'New language' },
    questions: [
      q('nome', 'basico', 'Como se chama essa língua?', 'What is this language called?', { placeholder: ['Ex.: Riofalado', 'E.g.: Riverspeech'] }),
      q('alfabeto', 'basico', 'Como é o alfabeto ou a escrita dela?', 'What is its alphabet or writing like?', { section: ['Alfabeto e escrita', 'Alphabet and writing'] }),
      q('som', 'basico', 'Como ela soa? (áspera, cantada, sussurrada…)', 'How does it sound? (harsh, sung, whispered…)', { section: ['Como soa', 'How it sounds'] }),
      q('palavra', 'detalhes', 'Uma palavra marcante e o que ela quer dizer', 'A signature word and what it means', { section: ['Palavras marcantes', 'Signature words'] }),
      q('frases', 'detalhes', 'Como ela monta as frases? (ordem das palavras, jeito de cumprimentar, xingamento)', 'How does it build sentences? (word order, greetings, insults)', { section: ['Jeito de falar', 'Way of speaking'] }),
      q('escrita', 'detalhes', 'Quem sabe escrever nela?', 'Who can write in it?', {
        section: ['Quem escreve', 'Who writes it'],
        options: [
          ['Todo mundo', 'Só escribas', 'Só sacerdotes', 'Ninguém mais'],
          ['Everyone', 'Only scribes', 'Only priests', 'No one anymore'],
        ],
      }),
      q('dialetos', 'detalhes', 'Que dialetos ou variantes ela tem?', 'What dialects or variants does it have?', { section: ['Dialetos', 'Dialects'] }),
      q('origem', 'historia', 'De onde ela veio? (origem e história da língua)', 'Where did it come from? (origin and history of the language)', { section: ['Origem e história', 'Origin and history'] }),
      q('falado', 'ligacoes', 'Quem fala essa língua? (nome curto)', 'Who speaks this language? (short name)', { placeholder: ['Ex.: Povo do Rio Fundo', 'E.g.: Deep River Folk'] }),
      q('onde', 'ligacoes', 'Onde ela é falada? (nome curto)', 'Where is it spoken? (short name)', { placeholder: ['Ex.: Costa do Sal', 'E.g.: Salt Coast'] }),
      q('parente', 'ligacoes', 'Uma língua parente dela (nome curto)', 'A language related to it (short name)', { placeholder: ['Ex.: Marfalado', 'E.g.: Seaspeech'] }),
    ],
    related: [
      rel('falado', 'map-pin', 'Quem fala', 'Who speaks it', 'falado_por'),
      rel('onde', 'map-pin', 'Onde é falada', 'Where it is spoken'),
      rel('parente', 'languages', 'Língua parente', 'Related language'),
    ],
    propertyMap: { alfabeto: 'alfabeto', origem: 'origem' },
  },
  {
    id: 'flora', group: 'tipo', icon: '🌿', mainTypeIcon: 'leaf',
    pt: { title: 'Flora', description: 'Uma planta inteira: aparência, estação, uso, efeito, cultivo, perigo, lenda e habitat.', fallbackTitle: 'Nova flora' },
    en: { title: 'Flora', description: 'A whole plant: appearance, season, use, effect, growing, danger, legend and habitat.', fallbackTitle: 'New flora' },
    questions: [
      q('nome', 'basico', 'Como se chama essa planta?', 'What is this plant called?', { placeholder: ['Ex.: Lírio-lanterna', 'E.g.: Lantern lily'] }),
      q('aparencia', 'basico', 'Como ela é? (aparência: folha, flor, cheiro, tamanho)', 'What is it like? (appearance: leaf, flower, smell, size)', { section: ['Aparência', 'Appearance'] }),
      q('raridade', 'basico', 'Quão rara ela é?', 'How rare is it?', {
        options: [
          ['Comum', 'Incomum', 'Rara', 'Lendária'],
          ['Common', 'Uncommon', 'Rare', 'Legendary'],
        ],
      }),
      q('estacao', 'basico', 'Em que estação ela aparece?', 'In which season does it appear?', {
        section: ['Estação', 'Season'],
        options: [
          ['Primavera', 'Verão', 'Outono', 'Inverno', 'O ano todo'],
          ['Spring', 'Summer', 'Autumn', 'Winter', 'All year'],
        ],
      }),
      q('uso', 'detalhes', 'Para que ela serve? (uso)', 'What is it for? (use)', { section: ['Uso', 'Use'] }),
      q('efeito', 'detalhes', 'Qual é o efeito dela? (cura, veneno, brilho…)', 'What is its effect? (healing, poison, glow…)', { section: ['Efeito', 'Effect'] }),
      q('cultivo', 'detalhes', 'Como ela nasce e se cultiva? (semente, solo, água, cuidado)', 'How does it grow and how is it cultivated? (seed, soil, water, care)', { section: ['Cultivo', 'Cultivation'] }),
      q('perigo', 'detalhes', 'Qual é o perigo dela?', 'What is its danger?', { section: ['Perigo', 'Danger'] }),
      q('lenda', 'historia', 'Que história ou lenda contam sobre ela?', 'What story or legend is told about it?', { section: ['História e lendas', 'History and legends'] }),
      q('habitat', 'ligacoes', 'Onde ela nasce? (nome curto)', 'Where does it grow? (short name)', { placeholder: ['Ex.: Pântano das Lanternas', 'E.g.: Lantern Swamp'] }),
      q('animal', 'ligacoes', 'Um animal ligado a ela (nome curto)', 'An animal tied to it (short name)', { placeholder: ['Ex.: Sapo-de-vidro', 'E.g.: Glass frog'] }),
    ],
    related: [
      rel('habitat', 'map-pin', 'Habitat', 'Habitat', 'habitat'),
      rel('animal', 'paw-print', 'Animal ligado a ela', 'Animal tied to it'),
    ],
    propertyMap: { uso: 'uso', efeito: 'efeito', raridade: 'raridade' },
  },
  {
    id: 'artefatos', group: 'tipo', icon: '🛡', mainTypeIcon: 'shield',
    pt: { title: 'Artefatos', description: 'Um artefato inteiro: descrição, poder, limites, maldição, origem, história e dono.', fallbackTitle: 'Novo artefato' },
    en: { title: 'Artifacts', description: 'A whole artifact: description, power, limits, curse, origin, history and owner.', fallbackTitle: 'New artifact' },
    questions: [
      q('nome', 'basico', 'Como se chama esse artefato?', 'What is this artifact called?', { placeholder: ['Ex.: Espada da Maré Alta', 'E.g.: Sword of the High Tide'] }),
      q('descricao', 'basico', 'Como ele é? (descrição: forma, material, marca, peso)', 'What is it like? (description: shape, material, mark, weight)', { section: ['Descrição', 'Description'] }),
      q('poder', 'basico', 'Qual é o poder dele?', 'What is its power?', { section: ['Poder', 'Power'] }),
      q('estado', 'basico', 'Como ele está hoje?', 'What condition is it in?', {
        options: [
          ['Inteiro', 'Gasto', 'Quebrado', 'Perdido', 'Selado'],
          ['Whole', 'Worn', 'Broken', 'Lost', 'Sealed'],
        ],
      }),
      q('limite', 'detalhes', 'Quais são os limites do poder dele? (quando falha, o que não faz)', 'What are the limits of its power? (when it fails, what it cannot do)', { section: ['Limites do poder', 'Limits of the power'] }),
      q('preco', 'detalhes', 'Qual é o preço ou a maldição dele?', 'What is its price or curse?', { section: ['Preço e maldição', 'Price and curse'] }),
      q('origem', 'historia', 'De onde ele veio? (origem: quem forjou, para quê)', 'Where did it come from? (origin: who forged it, for what)', { section: ['Origem', 'Origin'] }),
      q('historia', 'historia', 'Qual é a história dele? (donos antigos, batalhas, como se perdeu)', 'What is its history? (past owners, battles, how it was lost)', { section: ['História', 'History'] }),
      q('dono', 'ligacoes', 'Quem é o dono atual? (nome curto)', 'Who is the current owner? (short name)', { placeholder: ['Ex.: Vera Sino', 'E.g.: Vera Bell'] }),
      q('onde', 'ligacoes', 'Onde ele está? (nome curto)', 'Where is it? (short name)', { placeholder: ['Ex.: Torre dos Sinos', 'E.g.: Bell Tower'] }),
      q('criador', 'ligacoes', 'Quem criou esse artefato? (nome curto)', 'Who created this artifact? (short name)', { placeholder: ['Ex.: Ferreiro do Rio', 'E.g.: River Smith'] }),
      q('cacador', 'ligacoes', 'Quem está procurando ele? (nome curto)', 'Who is looking for it? (short name)', { placeholder: ['Ex.: Casa do Sal', 'E.g.: House of Salt'] }),
    ],
    related: [
      rel('dono', 'user', 'Dono atual', 'Current owner', 'dono_atual'),
      rel('onde', 'map-pin', 'Onde está', 'Where it is'),
      rel('criador', 'user', 'Quem criou', 'Creator'),
      rel('cacador', 'flag', 'Quem procura', 'Who seeks it'),
    ],
    propertyMap: { poder: 'poder', origem: 'origem', estado: 'estado' },
  },
  {
    id: 'profissao', group: 'tipo', icon: '🧰', mainTypeIcon: 'briefcase',
    pt: { title: 'Profissão', description: 'Um ofício inteiro: função, ferramentas, entrada, dia a dia, riscos, segredos e história.', fallbackTitle: 'Nova profissão' },
    en: { title: 'Profession', description: 'A whole craft: role, tools, joining, daily life, risks, secrets and history.', fallbackTitle: 'New profession' },
    questions: [
      q('nome', 'basico', 'Como se chama esse ofício?', 'What is this craft called?', { placeholder: ['Ex.: Tecelão de junco', 'E.g.: Reed weaver'] }),
      q('funcao', 'basico', 'O que essa pessoa faz? (função)', 'What does this person do? (role)', { section: ['Função', 'Role'] }),
      q('ferramentas', 'basico', 'Quais são as ferramentas dela?', 'What are their tools?', { section: ['Ferramentas', 'Tools'] }),
      q('requisitos', 'basico', 'O que precisa para entrar? (requisitos)', 'What does it take to join? (requirements)', { section: ['Requisitos', 'Requirements'] }),
      q('ganho', 'basico', 'Quanto ela ganha?', 'How much do they earn?', {
        section: ['Ganho', 'Earnings'],
        options: [
          ['Pouco', 'O bastante', 'Bem', 'Muito bem'],
          ['Little', 'Enough', 'Well', 'Very well'],
        ],
      }),
      q('rotina', 'detalhes', 'Como é o dia a dia desse ofício?', 'What is the daily life of this craft like?', { section: ['Dia a dia', 'Daily life'] }),
      q('hierarquia', 'detalhes', 'Como se sobe nele? (aprendiz, oficial, mestre…)', 'How does one rise in it? (apprentice, journeyman, master…)', { section: ['Hierarquia', 'Hierarchy'] }),
      q('riscos', 'detalhes', 'Quais são os riscos desse trabalho?', 'What are the risks of this work?', { section: ['Riscos', 'Risks'] }),
      q('segredo', 'detalhes', 'Qual é o segredo desse ofício?', 'What is the secret of this craft?', { section: ['Segredos do ofício', 'Secrets of the craft'] }),
      q('historia', 'historia', 'Qual é a história desse ofício? (quem começou, como mudou)', 'What is the history of this craft? (who began it, how it changed)', { section: ['História', 'History'] }),
      q('onde', 'ligacoes', 'Onde ela trabalha? (nome curto)', 'Where do they work? (short name)', { placeholder: ['Ex.: Porto das Marés', 'E.g.: Tide Harbor'] }),
      q('mestre', 'ligacoes', 'Um mestre conhecido desse ofício (nome curto)', 'A known master of this craft (short name)', { placeholder: ['Ex.: Velho Tomás', 'E.g.: Old Tomas'] }),
      q('guilda', 'ligacoes', 'Que guilda ou grupo organiza esse ofício? (nome curto)', 'Which guild or group organizes this craft? (short name)', { placeholder: ['Ex.: Guilda dos Sinos', 'E.g.: Guild of Bells'] }),
    ],
    related: [
      rel('onde', 'map-pin', 'Onde trabalha', 'Where they work'),
      rel('mestre', 'user', 'Mestre conhecido', 'Known master'),
      rel('guilda', 'flag', 'Guilda', 'Guild'),
    ],
    propertyMap: { funcao: 'funcao', ferramentas: 'ferramentas', requisitos: 'requisitos' },
  },
  {
    id: 'religiao', group: 'tipo', icon: '⛩', mainTypeIcon: 'temple',
    pt: { title: 'Religião', description: 'Uma fé inteira: crença, rituais, festa, tabu, sacerdotes, mito, divindade e templo.', fallbackTitle: 'Nova religião' },
    en: { title: 'Religion', description: 'A whole faith: belief, rituals, festival, taboo, priests, myth, deity and temple.', fallbackTitle: 'New religion' },
    questions: [
      q('nome', 'basico', 'Como se chama essa fé?', 'What is this faith called?', { placeholder: ['Ex.: Culto da Maré Alta', 'E.g.: Cult of the High Tide'] }),
      q('crenca', 'basico', 'No que os fiéis acreditam? (crença)', 'What do the faithful believe? (belief)', { section: ['Crença', 'Belief'] }),
      q('simbolo', 'basico', 'Qual é o símbolo dela?', 'What is its symbol?'),
      q('rito', 'detalhes', 'Um ritual importante deles', 'An important ritual of theirs', { section: ['Rituais', 'Rituals'] }),
      q('festa', 'detalhes', 'Qual é a festa principal dessa fé?', 'What is the main festival of this faith?', { section: ['Festa principal', 'Main festival'] }),
      q('tabu', 'detalhes', 'O que é proibido para quem segue essa fé?', 'What is forbidden to followers of this faith?', { section: ['Tabu', 'Taboo'] }),
      q('sacerdotes', 'detalhes', 'Quem guia os fiéis? (sacerdotes, xamãs, profetas…)', 'Who guides the faithful? (priests, shamans, prophets…)', { section: ['Quem guia os fiéis', 'Who guides the faithful'] }),
      q('mito', 'historia', 'Qual é o mito ou a história dessa fé? (como nasceu, o que a divindade fez)', 'What is the myth or history of this faith? (how it was born, what the deity did)', { section: ['Mito e história', 'Myth and history'] }),
      q('deus', 'ligacoes', 'Quem é a divindade? (nome curto)', 'Who is the deity? (short name)', { placeholder: ['Ex.: Mãe Maré', 'E.g.: Mother Tide'] }),
      q('templo', 'ligacoes', 'Onde fica o templo principal? (nome curto)', 'Where is the main temple? (short name)', { placeholder: ['Ex.: Templo da Maré', 'E.g.: Temple of the Tide'] }),
      q('rival', 'ligacoes', 'Uma fé rival dela (nome curto)', 'A rival faith of theirs (short name)', { placeholder: ['Ex.: Culto da Pedra', 'E.g.: Cult of the Stone'] }),
      q('livro', 'ligacoes', 'O livro sagrado ou mito dela (nome curto)', 'Its holy book or myth (short name)', { placeholder: ['Ex.: O Primeiro Afogamento', 'E.g.: The First Drowning'] }),
    ],
    related: [
      rel('deus', 'user', 'Divindade', 'Deity', 'divindade'),
      rel('templo', 'map-pin', 'Templo principal', 'Main temple'),
      rel('rival', 'temple', 'Fé rival', 'Rival faith'),
      rel('livro', 'book-open', 'Livro sagrado ou mito', 'Holy book or myth'),
    ],
    propertyMap: { crenca: 'crenca', rito: 'rituais', simbolo: 'simbolo' },
  },
]

const SPECS: BuilderSpec[] = [...TIPO, ...TEMA]

export function worldBuilders(locale: BuilderLocale): BuilderDef[] {
  const en = locale === 'en'
  return SPECS.map((spec) => ({
    id: spec.id,
    group: spec.group,
    icon: spec.icon,
    mainTypeIcon: spec.mainTypeIcon,
    title: en ? spec.en.title : spec.pt.title,
    description: en ? spec.en.description : spec.pt.description,
    fallbackTitle: en ? spec.en.fallbackTitle : spec.pt.fallbackTitle,
    questions: spec.questions.map((item) => ({
      id: item.id,
      stage: item.stage,
      label: en ? item.en : item.pt,
      hint: item.extra?.hint ? item.extra.hint[en ? 1 : 0] : undefined,
      placeholder: item.extra?.placeholder ? item.extra.placeholder[en ? 1 : 0] : undefined,
      options: item.extra?.options ? item.extra.options[en ? 1 : 0] : undefined,
      numeric: item.extra?.numeric,
      date: item.extra?.date,
      section: item.extra?.section ? item.extra.section[en ? 1 : 0] : undefined,
    })),
    related: spec.related.map((item) => ({
      questionId: item.questionId,
      typeIcon: item.typeIcon,
      role: en ? item.en : item.pt,
      propertyKey: item.propertyKey,
      propertyKind: item.propertyKind,
    })),
    propertyMap: spec.propertyMap,
    shortProperties: spec.shortProperties,
  }))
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
 * Data de fantasia vinda da resposta do guia: a tela guarda a data
 * escolhida como JSON (`{"day":15,"month":2,"year":320}` — mês a
 * partir do zero, como no campo de data do card). Resposta que não
 * é data válida não entra na propriedade.
 */
export function builderDateFromAnswer(
  answer: string,
): { day: number; month: number; year: number | null } | null {
  try {
    const parsed = JSON.parse(answer) as Record<string, unknown>
    if (!Number.isInteger(parsed.day) || !Number.isInteger(parsed.month)) return null
    const day = parsed.day as number
    const month = parsed.month as number
    if (day < 1 || day > 366 || month < 0 || month > 99) return null
    const year =
      parsed.year === null || parsed.year === undefined
        ? null
        : Number.isInteger(parsed.year) && (parsed.year as number) >= 1
          ? (parsed.year as number)
          : undefined
    if (year === undefined) return null
    return { day, month, year }
  } catch {
    return null
  }
}

/**
 * Monta o plano de cards das respostas: o principal com as
 * propriedades do tipo preenchidas e as respostas em seções
 * nomeadas no texto, e os relacionados (só os respondidos), cada um
 * com o texto apontando de volta para o principal. A tela cria os
 * cards (ou liga num existente escolhido) e troca os nomes por
 * menções reais.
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
    if (question?.date) {
      const date = builderDateFromAnswer(answer)
      if (date) properties[propertyKey] = date
    } else if (question?.numeric) {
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
    // Propriedade de texto guarda o nome; a de card (pai/mãe/cônjuge)
    // a tela preenche com o id depois de criar ou escolher o card.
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

  // Seções nomeadas no texto: só pergunta de seção vira seção.
  // Resposta de propriedade vai só para a ficha, sem despejar no
  // textão (1.0.44, achado do laderic) — exceção é a propriedade
  // curta (cultura: a ficha guarda o nome curto e a seção, o texto
  // inteiro). Card ligado também não duplica: a lista de ligados
  // já mostra.
  const sections: string[] = []
  for (const question of def.questions) {
    if (question.id === 'nome') continue
    const answer = clean(question.id)
    if (!answer) continue
    const isProperty = def.propertyMap?.[question.id] !== undefined
    if (isProperty && !def.shortProperties?.includes(question.id)) continue
    if (!question.section) {
      const isRelated = def.related.some((r) => r.questionId === question.id)
      if (isRelated) continue
      sections.push(`# ${question.label.replace(/\?$/, '')}\n${answer}`)
    } else if (question.date) {
      const date = builderDateFromAnswer(answer)
      if (!date) continue
      const text = date.year ? `${date.day}/${date.month + 1}/${date.year}` : `${date.day}/${date.month + 1}`
      sections.push(`# ${question.section}\n${text}`)
    } else {
      sections.push(`# ${question.section}\n${answer}`)
    }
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

/* ---------------- passar card existente pelo construtor (1.0.43) ---------------- */

/**
 * Card já criado passando pelo construtor de novo (pedido do
 * laderic: "os construtores criam novos cards e eles ja criados n
 * da para passar os construtorres denovo" + "coloca para poder
 * escolher ta, n ser direto"): o guia do tipo abre já preenchido
 * com o que o card tem hoje — propriedades nas perguntas, seções
 * de texto reconhecíveis de volta nas respostas, ligações atuais
 * marcadas — e no fim NADA entra direto: cada mudança proposta
 * (nome, propriedade, seção de texto, ligação) vira um item que a
 * pessoa marca ou desmarca na revisão, e só o marcado é aplicado,
 * no mesmo card. Pergunta pulada (resposta igual à de hoje) não
 * propõe mudança e não apaga nada; texto próprio fora das seções
 * do construtor fica intacto.
 */

export interface BuilderExistingCard {
  id: string
  title: string
  /** Ícone do tipo do card, para casar a ligação pelo tipo certo. */
  typeIcon?: string | null
}

export interface BuilderCardSnapshot {
  title: string
  contentText: string
  properties: Record<string, unknown>
}

export interface BuilderPrefill {
  answers: Record<string, string>
  picked: Record<string, { id: string; title: string }>
}

/** Construtor do tipo de um card existente, pelo ícone do tipo. */
export function builderForTypeIcon(
  locale: BuilderLocale,
  typeIcon: string | null | undefined,
): BuilderDef | null {
  if (!typeIcon) return null
  return (
    worldBuilders(locale).find((b) => b.group === 'tipo' && b.mainTypeIcon === typeIcon) ?? null
  )
}

const normalizeLoose = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
    .toLowerCase()

interface TextSectionRange {
  title: string
  /** Início da linha do título. */
  start: number
  /** Início do corpo (logo depois da linha do título). */
  bodyStart: number
  /** Fim da seção (início da próxima, ou fim do texto). */
  end: number
  body: string
}

/** Seções `# Título` do texto, com os intervalos para trocar só o corpo. */
function parseTextSections(text: string): TextSectionRange[] {
  const sections: TextSectionRange[] = []
  const heading = /^#{1,3}\s+(.+?)\s*$/gm
  let match: RegExpExecArray | null
  const found: { title: string; start: number; bodyStart: number }[] = []
  while ((match = heading.exec(text)) !== null) {
    found.push({ title: match[1], start: match.index, bodyStart: match.index + match[0].length })
  }
  for (let i = 0; i < found.length; i++) {
    const end = i + 1 < found.length ? found[i + 1].start : text.length
    sections.push({
      ...found[i],
      end,
      body: text.slice(found[i].bodyStart, end).trim(),
    })
  }
  return sections
}

/** Títulos de seção de uma pergunta nos dois idiomas. */
function sectionTitlesOf(id: BuilderId, questionId: string): string[] {
  const titles = new Set<string>()
  for (const locale of ['pt-BR', 'en'] as BuilderLocale[]) {
    const question = worldBuilder(locale, id).questions.find((item) => item.id === questionId)
    if (question?.section) titles.add(normalizeLoose(question.section))
  }
  return [...titles]
}

function findSection(
  sections: TextSectionRange[],
  id: BuilderId,
  questionId: string,
): TextSectionRange | null {
  const titles = sectionTitlesOf(id, questionId)
  if (titles.length === 0) return null
  return sections.find((section) => titles.includes(normalizeLoose(section.title))) ?? null
}

const LINKED_HEADINGS = ['cards ligados', 'linked cards']

function linkedSection(sections: TextSectionRange[]): TextSectionRange | null {
  return sections.find((section) => LINKED_HEADINGS.includes(normalizeLoose(section.title))) ?? null
}

/** Linhas `Papel: Título` da seção de cards ligados. */
function linkedLines(body: string): { role: string; title: string }[] {
  const lines: { role: string; title: string }[] = []
  for (const line of body.split('\n')) {
    const match = line.match(/^\s*(.+?):\s*(.+?)\s*$/)
    if (!match) continue
    // As menções reais dos ligados moram grudadas no fim da última
    // linha ("Onde vive: Torre @Tomás @Torre") — título é só o
    // pedaço antes do primeiro @.
    const title = match[2].split(/\s+@/)[0].trim()
    if (title) lines.push({ role: match[1], title })
  }
  return lines
}

function roleNamesOf(id: BuilderId, questionId: string): string[] {
  const roles = new Set<string>()
  for (const locale of ['pt-BR', 'en'] as BuilderLocale[]) {
    const relDef = worldBuilder(locale, id).related.find((item) => item.questionId === questionId)
    if (relDef) roles.add(normalizeLoose(relDef.role))
  }
  return [...roles]
}

function matchExistingCard(
  existing: BuilderExistingCard[],
  title: string,
  typeIcon?: string,
): BuilderExistingCard | null {
  const wanted = normalizeLoose(title)
  if (!wanted) return null
  const byTitle = existing.filter((card) => normalizeLoose(card.title) === wanted)
  if (byTitle.length === 0) return null
  return byTitle.find((card) => card.typeIcon === typeIcon) ?? byTitle[0]
}

/**
 * Respostas de hoje de um card existente, para o guia abrir
 * preenchido: nome, propriedades, seções reconhecíveis (nos dois
 * idiomas) e ligações atuais (propriedade de card/nome ou linha da
 * seção de cards ligados), com o card ligado já marcado quando ele
 * existe no mundo.
 */
export function builderPrefillFromCard(
  locale: BuilderLocale,
  id: BuilderId,
  card: BuilderCardSnapshot,
  existing: BuilderExistingCard[] = [],
): BuilderPrefill {
  const def = worldBuilder(locale, id)
  const sections = parseTextSections(card.contentText)
  const linked = linkedSection(sections)
  const lines = linked ? linkedLines(linked.body) : []
  const answers: Record<string, string> = { nome: card.title }
  const picked: Record<string, { id: string; title: string }> = {}

  for (const question of def.questions) {
    if (question.id === 'nome') continue
    const relDef = def.related.find((item) => item.questionId === question.id)
    if (relDef) {
      if (relDef.propertyKey && relDef.propertyKind === 'card') {
        const savedId = card.properties[relDef.propertyKey]
        const found =
          typeof savedId === 'string' ? existing.find((item) => item.id === savedId) : undefined
        if (found) {
          answers[question.id] = found.title
          picked[question.id] = { id: found.id, title: found.title }
          continue
        }
      }
      if (relDef.propertyKey && relDef.propertyKind !== 'card') {
        const savedName = card.properties[relDef.propertyKey]
        if (typeof savedName === 'string' && savedName.trim()) {
          answers[question.id] = savedName.trim()
          const found = matchExistingCard(existing, savedName, relDef.typeIcon)
          if (found) picked[question.id] = { id: found.id, title: found.title }
          continue
        }
      }
      const roles = roleNamesOf(id, question.id)
      const line = lines.find((item) => roles.includes(normalizeLoose(item.role)))
      if (line) {
        answers[question.id] = line.title
        const found = matchExistingCard(existing, line.title, relDef.typeIcon)
        if (found) picked[question.id] = { id: found.id, title: found.title }
      }
      continue
    }

    const propertyKey = def.propertyMap?.[question.id]
    const saved = propertyKey ? card.properties[propertyKey] : undefined
    if (saved !== undefined && saved !== null && saved !== '') {
      if (question.date && typeof saved === 'object') {
        const date = builderDateFromAnswer(JSON.stringify(saved))
        if (date) {
          answers[question.id] = JSON.stringify(date)
          continue
        }
      } else if (typeof saved === 'string' || typeof saved === 'number') {
        answers[question.id] = String(saved)
        continue
      }
    }
    const section = findSection(sections, id, question.id)
    if (section && section.body) answers[question.id] = section.body
  }
  return { answers, picked }
}

export type BuilderChangeKind = 'title' | 'property' | 'section' | 'link'

export interface BuilderChange {
  /** Estável para a tela marcar/desmarcar: `prop:idade`, `secao:passado`… */
  id: string
  kind: BuilderChangeKind
  questionId: string
  /** Rótulo para a revisão (pergunta, papel da ligação…). */
  label: string
  /** Como está hoje (vazio = ainda não tinha). */
  before: string
  /** Como fica se marcar (vazio = apagar o que tinha). */
  after: string
  propertyKey?: string
  /** Valor já convertido; `undefined` com propertyKey = apagar a propriedade. */
  propertyValue?: unknown
  sectionTitle?: string
  /** Corpo novo da seção; vazio = tirar a seção do texto. */
  sectionText?: string
  /** Ligação: plano do card ligado (criar ou ligar no escolhido). */
  related?: BuilderCardPlan
  /** Ligação já escolhida entre os cards que existem. */
  pickedId?: string
}

export interface BuilderUpdateInput {
  current: BuilderCardSnapshot
  /** Respostas de hoje (o prefill) — pergunta igual a isto não propõe nada. */
  baseline: BuilderPrefill
  answers: Record<string, string>
  picked: Record<string, { id: string; title: string }>
}

const sameAnswer = (a: string, b: string): boolean => a.trim() === b.trim()

function displayValue(question: BuilderQuestion, answer: string): string {
  const clean = answer.trim()
  if (!clean) return ''
  if (question.date) {
    const date = builderDateFromAnswer(clean)
    if (date) return date.year ? `${date.day}/${date.month + 1}/${date.year}` : `${date.day}/${date.month + 1}`
  }
  return clean
}

/**
 * Mudanças propostas ao passar o card pelo construtor de novo: só
 * pergunta cuja resposta mudou em relação a hoje vira item, e cada
 * item é marcável por si na revisão. Resposta de propriedade vai
 * só para a ficha, sem seção no textão (1.0.44); seção de texto é
 * só para pergunta de seção. Card antigo com a seção duplicada da
 * propriedade (construtor de antes despejava nos dois) ganha a
 * remoção dessa seção como item marcável, mesmo sem mudar a
 * resposta — e se a resposta só estava na seção, ela é proposta
 * para a ficha (migração), também marcável. Seção com texto
 * diferente do da ficha é texto da pessoa: fica intacta, sem
 * proposta. Apagar a resposta de propriedade ou seção propõe a
 * remoção (também marcável); apagar a de ligação não propõe nada
 * (desligar continua sendo no card, sem risco de sumir menção do
 * texto próprio).
 */
export function planBuilderUpdate(
  locale: BuilderLocale,
  id: BuilderId,
  input: BuilderUpdateInput,
): BuilderChange[] {
  const def = worldBuilder(locale, id)
  const sections = parseTextSections(input.current.contentText)
  const plan = planBuilder(locale, id, input.answers)
  const changes: BuilderChange[] = []

  for (const question of def.questions) {
    const answer = (input.answers[question.id] ?? '').trim()
    const beforeAnswer = (input.baseline.answers[question.id] ?? '').trim()
    const pickedNow = input.picked[question.id]
    const pickedBefore = input.baseline.picked[question.id]
    const answerChanged = !sameAnswer(answer, beforeAnswer)
    const pickedChanged = (pickedNow?.id ?? null) !== (pickedBefore?.id ?? null)
    // Pergunta de propriedade com seção (passado/História, aparência…)
    // entra mesmo sem mudar a resposta: pode haver seção duplicada
    // antiga para limpar ou resposta só na seção para migrar à ficha.
    const propertyKey = def.propertyMap?.[question.id]
    const propSection =
      !!propertyKey && !!question.section && !def.shortProperties?.includes(question.id)
    if (!answerChanged && !pickedChanged && !propSection) continue

    if (question.id === 'nome') {
      const after = answer.replace(/\s+/g, ' ').slice(0, 120).trim()
      if (after && after !== input.current.title) {
        changes.push({
          id: 'nome',
          kind: 'title',
          questionId: question.id,
          label: question.label,
          before: input.current.title,
          after,
        })
      }
      continue
    }

    const relDef = def.related.find((item) => item.questionId === question.id)
    if (relDef) {
      if (!answer) continue
      const title = pickedNow?.title ?? builderTitleFromAnswer(answer)
      if (!title) continue
      if (pickedNow && pickedBefore && pickedNow.id === pickedBefore.id) continue
      changes.push({
        id: `ligacao:${question.id}`,
        kind: 'link',
        questionId: question.id,
        label: relDef.role,
        before: pickedBefore?.title ?? beforeAnswer,
        after: title,
        related: plan.related.find((item) => item.questionId === question.id),
        pickedId: pickedNow?.id,
      })
      continue
    }

    if (propertyKey) {
      const beforeRaw = input.current.properties[propertyKey]
      const before =
        beforeRaw === undefined || beforeRaw === null
          ? ''
          : question.date && typeof beforeRaw === 'object'
            ? displayValue(question, JSON.stringify(beforeRaw))
            : String(beforeRaw)
      const propertyEmpty = beforeRaw === undefined || beforeRaw === null || beforeRaw === ''
      let value: unknown
      if (!answer) {
        if (before) {
          changes.push({
            id: `prop:${question.id}`,
            kind: 'property',
            questionId: question.id,
            label: question.label,
            before,
            after: '',
            propertyKey,
            propertyValue: undefined,
          })
        }
      } else {
        value = plan.main.properties[propertyKey]
        // Número/data inválido não vira mudança: mantém o que tinha.
        // Resposta igual à de hoje mas só na seção antiga (ficha
        // vazia) também entra: é a migração para a propriedade.
        if (value !== undefined && String(value) !== before) {
          changes.push({
            id: `prop:${question.id}`,
            kind: 'property',
            questionId: question.id,
            label: question.label,
            before,
            after: displayValue(question, answer),
            propertyKey,
            propertyValue: value,
          })
        }
      }
      if (propSection) {
        // Seção duplicada antiga: o corpo é o mesmo texto da ficha
        // de hoje, ou a resposta que só estava nela. Propõe tirar a
        // seção do textão como item marcável — nunca direto. Seção
        // com texto diferente é da pessoa e fica intacta.
        const existing = findSection(sections, id, question.id)
        const body = existing?.body ?? ''
        const duplicate =
          !!existing &&
          !!body &&
          (sameAnswer(body, before) || (propertyEmpty && sameAnswer(body, beforeAnswer)))
        // Sem valor válido para a ficha, não propõe tirar a seção:
        // a resposta não pode sumir do card.
        const stranded = propertyEmpty && !!answer && value === undefined
        if (duplicate && !stranded) {
          changes.push({
            id: `secao:${question.id}`,
            kind: 'section',
            questionId: question.id,
            label: question.section!,
            before: body,
            after: '',
            sectionTitle: question.section,
            sectionText: '',
          })
        }
        continue
      }
    }

    if (question.section) {
      const existing = findSection(sections, id, question.id)
      const beforeBody = existing?.body ?? ''
      if (!sameAnswer(answer, beforeBody)) {
        changes.push({
          id: `secao:${question.id}`,
          kind: 'section',
          questionId: question.id,
          label: question.section,
          before: beforeBody,
          after: answer,
          sectionTitle: question.section,
          sectionText: answer,
        })
      }
    } else if (!propertyKey) {
      // Pergunta sem propriedade nem seção nomeada (não acontece nos
      // guias de hoje): vira seção com o título da pergunta, como no
      // plano de criar.
      const heading = question.label.replace(/\?$/, '')
      const existing = sections.find(
        (section) => normalizeLoose(section.title) === normalizeLoose(heading),
      )
      const beforeBody = existing?.body ?? ''
      if (!sameAnswer(answer, beforeBody)) {
        changes.push({
          id: `secao:${question.id}`,
          kind: 'section',
          questionId: question.id,
          label: heading,
          before: beforeBody,
          after: answer,
          sectionTitle: heading,
          sectionText: answer,
        })
      }
    }
  }
  return changes
}

/**
 * Aplica só as mudanças marcadas no retrato do card: propriedades
 * gravam/apagam, seções são trocadas no lugar (ou nascem no fim,
 * antes da seção de cards ligados), linhas de ligação entram sem
 * duplicar e o texto próprio fora das seções fica intacto.
 * `resolvedLinks` traz o card de verdade de cada ligação marcada
 * (escolhido ou recém-criado pela tela) para a propriedade guardar
 * nome ou id. O título novo volta em `title` — quem grava é a tela,
 * pelo renomear que propaga às menções.
 */
export function applyBuilderUpdate(
  locale: BuilderLocale,
  id: BuilderId,
  current: BuilderCardSnapshot,
  changes: BuilderChange[],
  acceptedIds: Iterable<string>,
  resolvedLinks: Record<string, { id: string; title: string }> = {},
): BuilderCardSnapshot {
  const accepted = new Set(acceptedIds)
  const chosen = changes.filter((change) => accepted.has(change.id))
  const properties: Record<string, unknown> = { ...current.properties }
  let title = current.title
  let text = current.contentText

  for (const change of chosen) {
    if (change.kind === 'title') title = change.after
    if (change.kind === 'property' && change.propertyKey) {
      if (change.propertyValue === undefined) delete properties[change.propertyKey]
      else properties[change.propertyKey] = change.propertyValue
    }
    if (change.kind === 'link') {
      const resolved = resolvedLinks[change.questionId]
      const relDef = worldBuilder(locale, id).related.find(
        (item) => item.questionId === change.questionId,
      )
      if (relDef?.propertyKey) {
        if (relDef.propertyKind === 'card') {
          if (resolved) properties[relDef.propertyKey] = resolved.id
        } else {
          properties[relDef.propertyKey] = resolved?.title ?? change.after
        }
      }
    }
  }

  // Seções: troca/remove de trás para frente para os intervalos
  // continuarem valendo; seção nova entra depois, de uma vez.
  const sectionChanges = chosen.filter((change) => change.kind === 'section')
  const appends: { title: string; body: string }[] = []
  const edits: { start: number; end: number; replacement: string }[] = []
  for (const change of sectionChanges) {
    const sections = parseTextSections(text)
    const existing =
      findSection(sections, id, change.questionId) ??
      sections.find(
        (section) => normalizeLoose(section.title) === normalizeLoose(change.sectionTitle ?? ''),
      )
    if (!existing) {
      if (change.sectionText) {
        appends.push({ title: change.sectionTitle ?? change.label, body: change.sectionText })
      }
      continue
    }
    if (!change.sectionText) {
      // Tira a seção inteira; sendo a última, leva junto a linha em
      // branco que a separava do texto anterior.
      let { start, end } = existing
      if (end >= text.length) {
        end = text.length
        if (start >= 2 && text.slice(start - 2, start) === '\n\n') start -= 2
        else if (start >= 1 && text[start - 1] === '\n') start -= 1
      }
      edits.push({ start, end, replacement: '' })
    } else {
      const headingLine = text.slice(existing.start, existing.bodyStart)
      const rest = text.slice(existing.end)
      const separator = rest.trim() ? '\n\n' : '\n'
      edits.push({
        start: existing.start,
        end: existing.end,
        replacement: `${headingLine}\n${change.sectionText}${separator}`,
      })
    }
  }
  edits.sort((a, b) => b.start - a.start)
  for (const edit of edits) {
    text = text.slice(0, edit.start) + edit.replacement + text.slice(edit.end)
  }
  if (appends.length > 0) {
    const block = appends.map((item) => `# ${item.title}\n${item.body}`).join('\n\n')
    const linked = linkedSection(parseTextSections(text))
    if (linked) {
      const before = text.slice(0, linked.start).replace(/\n+$/, '')
      text = `${before ? `${before}\n\n` : ''}${block}\n\n${text.slice(linked.start)}`
    } else {
      const before = text.replace(/\n+$/, '')
      text = before ? `${before}\n\n${block}\n` : `${block}\n`
    }
  }

  // Linhas de ligação na seção de cards ligados, sem duplicar papel.
  const linkChanges = chosen.filter((change) => change.kind === 'link')
  if (linkChanges.length > 0) {
    const sections = parseTextSections(text)
    const linked = linkedSection(sections)
    const lines = linked ? linkedLines(linked.body) : []
    for (const change of linkChanges) {
      const resolved = resolvedLinks[change.questionId]
      const lineTitle = resolved?.title ?? change.after
      const roles = roleNamesOf(id, change.questionId)
      const at = lines.findIndex((line) => roles.includes(normalizeLoose(line.role)))
      if (at >= 0) lines[at] = { role: lines[at].role, title: lineTitle }
      else lines.push({ role: change.label, title: lineTitle })
    }
    const body = lines.map((line) => `${line.role}: ${line.title}`).join('\n')
    if (linked) {
      const headingLine = text.slice(linked.start, linked.bodyStart)
      const rest = text.slice(linked.end)
      const separator = rest.trim() ? '\n\n' : '\n'
      text =
        text.slice(0, linked.start) +
        `${headingLine}\n${body}${separator}` +
        text.slice(linked.end)
    } else {
      const heading = locale === 'en' ? '# Linked cards' : '# Cards ligados'
      const before = text.replace(/\n+$/, '')
      text = before ? `${before}\n\n${heading}\n${body}\n` : `${heading}\n${body}\n`
    }
  }

  return { title, contentText: text, properties }
}
