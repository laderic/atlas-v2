import type { GeneratedResult, GeneratorKind } from '../types'
import type { DiceRandom } from './dice'

/**
 * Geradores prontos (0.6.27, pedido do laderic depois da pesquisa de
 * concorrentes): nomes, NPC rápido, loot, clima, rumor e gancho de
 * aventura, sorteados na hora, offline, em português ou inglês
 * conforme o idioma da interface. O conteúdo é original, escrito
 * para o Atlas — listas de pedaços que combinam, não catálogo copiado.
 *
 * Aqui mora só a regra, sem tela e sem banco: `generate` devolve o
 * resultado com título, texto pronto para copiar e, quando faz
 * sentido, o tipo de card que ele pode virar (NPC vira Personagem,
 * loot vira Item…). A fonte de aleatoriedade é injetável para o
 * teste provar o resultado sem depender de sorte.
 */

export const GENERATOR_KINDS: GeneratorKind[] = [
  'nome-pessoa',
  'nome-lugar',
  'nome-taverna',
  'npc',
  'loot',
  'clima',
  'rumor',
  'gancho',
]

type Locale = 'pt-BR' | 'en'

function pick<T>(list: readonly T[], random: DiceRandom): T {
  const r = Math.min(Math.max(random(), 0), 0.9999999999)
  return list[Math.floor(r * list.length)]
}

/* ---------------- conteúdo em português ---------------- */

const PT = {
  firstNames: [
    'Alzira', 'Bento', 'Cacilda', 'Dario', 'Elisa', 'Fabiano', 'Guiomar', 'Heitor',
    'Iara', 'Jonas', 'Katia', 'Lourenço', 'Marta', 'Nilo', 'Odete', 'Pilar',
    'Quitéria', 'Ramiro', 'Selma', 'Tadeu', 'Ubaldo', 'Vera', 'Waldemar', 'Ximena',
    'Yara', 'Zeca', 'Anselmo', 'Beatriz', 'Cipriano', 'Doralice', 'Elias', 'Felícia',
    'Gaspar', 'Hortência', 'Inácio', 'Josefa', 'Leôncio', 'Marina', 'Otávio', 'Rosa',
  ],
  surnames: [
    'das Brumas', 'do Rio Fundo', 'Pedra Alta', 'Ferreira', 'do Carvalho', 'Montanha',
    'das Cinzas', 'Vieira', 'do Porto', 'Salgueiro', 'da Torre', 'Barros',
    'do Vale', 'Cardoso', 'das Palmas', 'Ribeiro', 'do Farol', 'Teixeira',
    'da Serra', 'Moreira', 'do Brejo', 'Almeida', 'das Pedras', 'Correia',
  ],
  placeHeads: [
    'Porto', 'Vila', 'Aldeia', 'Castelo', 'Torre', 'Ponte', 'Vale', 'Serra',
    'Ilha', 'Baía', 'Fortaleza', 'Mosteiro', 'Feira', 'Mina', 'Bosque', 'Lago',
  ],
  placeTails: [
    'das Brumas', 'do Corvo', 'das Sete Pedras', 'do Rio Torto', 'da Lua Baixa',
    'dos Sinos', 'do Vento Sul', 'das Águas Paradas', 'do Carvalho Velho',
    'da Névoa', 'dos Faróis', 'do Sal', 'das Cinzas', 'do Último Rei',
    'das Palmeiras', 'do Eco', 'da Pedra Rachada', 'dos Viajantes',
  ],
  tavernHeads: ['Taverna', 'Estalagem', 'Casa', 'Adega', 'Pousada', 'Boteco'],
  tavernTails: [
    'do Javali Dourado', 'da Caneca Cheia', 'do Galo Cego', 'da Lua Torta',
    'do Barril Furado', 'da Sereia Rouca', 'do Chapéu Perdido', 'da Panela de Ferro',
    'do Gato Preto', 'da Ponte Velha', 'do Pão Quente', 'da Vela Acesa',
    'do Burro Teimoso', 'da Chave Enferrujada', 'do Peixe Voador', 'da Rede Balançando',
  ],
  occupations: [
    'ferreiro aposentado', 'vendedora de ervas', 'guarda da ponte', 'copista do templo',
    'pescador de rio', 'mensageira a cavalo', 'moleiro', 'curandeira',
    'escrivão da feira', 'caçadora de recompensas', 'taverneiro', 'cartógrafo',
    'pastora de cabras', 'ladrão de galinhas reformado', 'sineiro da torre', 'parteira',
    'mercador de sal', 'guia de caravanas', 'coveiro', 'cantora de rua',
  ],
  traits: [
    'fala sempre sussurrando, mesmo sem motivo',
    'coleciona chaves que não abrem nada',
    'nunca olha nos olhos de quem usa chapéu',
    'anota tudo num caderninho gasto',
    'ri antes de terminar as próprias piadas',
    'tem uma cicatriz em forma de meia-lua',
    'oferece chá para qualquer visita, queira ou não',
    'conhece o nome de todos os cachorros da vila',
    'dorme com uma vela acesa, por costume antigo',
    'troca os nomes das pessoas sem perceber',
    'carrega um dado de osso no bolso e o gira quando pensa',
    'só come depois que todo mundo à mesa já comeu',
  ],
  wants: [
    'juntar moedas para comprar um barco',
    'reencontrar o irmão que partiu há dez anos',
    'ser reconhecido como o melhor da profissão na região',
    'pagar uma dívida antiga sem que a família saiba',
    'ver o mar uma vez na vida',
    'aprender a ler antes do inverno',
    'recuperar a casa que perdeu num jogo de cartas',
    'provar que a história da avó era verdade',
    'arrumar um aprendiz que não desista na primeira semana',
    'sumir da vila sem deixar rastro',
  ],
  secrets: [
    'guarda uma carta lacrada que nunca teve coragem de abrir',
    'viu algo estranho no rio na noite da lua nova',
    'deve favores a gente perigosa da cidade grande',
    'é quem deixa comida na porta da viúva, sem assinar',
    'sabe onde fica a entrada velha das minas',
    'trocou de nome quando chegou à região',
    'esconde um mapa desenhado à mão dentro do colchão',
    'ouve sinos onde não há torre nenhuma',
  ],
  lootItems: [
    'adaga de cabo de osso', 'anel de cobre com pedra verde', 'frasco de vidro azul',
    'chave pesada de ferro', 'mapa dobrado em couro', 'moeda antiga de prata',
    'colher de prata torta', 'pedra de amolar fina', 'botão de osso entalhado',
    'sino pequeno de bronze', 'lenço bordado com um brasão', 'faca de caça bem cuidada',
    'caixinha de madeira com fechadura', 'dente grande polido', 'vela que não derrete',
    'espelho de bolso rachado', 'corda de seda curta', 'sinete com inicial desconhecida',
  ],
  lootDetails: [
    'ainda cheira a fumaça de fogueira',
    'tem uma inscrição quase apagada na lateral',
    'estava embrulhado num pano com manchas de vinho',
    'pesa mais do que deveria pelo tamanho',
    'faz um som oco quando batido de leve',
    'traz marcas de dentes antigos',
    'foi remendado com fio de outra cor',
    'brilha fraco quando a luz cai de lado',
  ],
  lootValues: [
    'vale algumas moedas para o comprador certo',
    'um colecionador pagaria bem por ele',
    'não vale quase nada, mas é bonito',
    'vale o jantar de uma semana numa boa taverna',
    'o valor está em quem procura, não no material',
  ],
  weather: [
    'Céu limpo e vento leve', 'Chuva fina o dia todo', 'Névoa baixa até o meio-dia',
    'Tempestade chegando do sul', 'Sol forte sem uma nuvem', 'Garoa fria e céu cinzento',
    'Vento forte levantando poeira', 'Neve fraca fora de época', 'Calor abafado, ar parado',
    'Chuva de granizo rápida', 'Noite clara de lua cheia', 'Geada ao amanhecer',
  ],
  weatherEffects: [
    'a estrada vira lama e a viagem rende metade',
    'quem acampa fora acorda encharcado',
    'os animais ficam inquietos e barulhentos',
    'é um bom dia para navegar ou cruzar o rio',
    'a visibilidade cai e sons chegam de longe, confusos',
    'a feira esvazia cedo e as tavernas enchem',
    'pegadas e rastros somem rápido no chão',
    'o povo da vila fica em casa e as ruas esvaziam',
  ],
  rumorSubjects: [
    'o sino da torre', 'a viúva do moinho', 'o prefeito', 'a ponte velha',
    'o poço da praça', 'a caravana que não chegou', 'o farol apagado',
    'a casa fechada da esquina', 'o sino da capela', 'a mina abandonada',
  ],
  rumorClaims: [
    'toca sozinho nas noites sem lua',
    'esconde ouro embaixo do assoalho',
    'fez um acordo com gente da cidade grande',
    'não aguenta mais uma cheia',
    'tem água que cura febre',
    'foi vista acampada onde não devia',
    'apagou de propósito, não por acidente',
    'ainda tem luz acesa de madrugada',
    'guarda um túnel que sai do outro lado da serra',
  ],
  rumorTwists: [
    'mas ninguém confirma, e quem conta sempre ouviu de outro',
    'e o padre finge que não sabe de nada',
    'mas a história muda um pouco a cada taverna',
    'e há quem pague para saber a verdade',
    'embora os mais velhos riam quando ouvem isso',
  ],
  hookPatrons: [
    'Uma mercadora', 'O sineiro da torre', 'Um guarda aposentado', 'A curandeira da vila',
    'Um menino de recados', 'A dona da estalagem', 'Um cartógrafo sem mapa',
    'O moleiro', 'Uma peregrina', 'O escrivão da feira',
  ],
  hookProblems: [
    'precisa que alguém recupere um objeto perdido na estrada',
    'quer escolta até a próxima vila antes do anoitecer',
    'desconfia que alguém anda entrando no depósito à noite',
    'perdeu contato com um parente que mora além da serra',
    'precisa de uma erva rara que só cresce perto das ruínas',
    'recebeu uma carta ameaçadora sem assinatura',
    'quer provar que o poço da praça não está envenenado',
    'precisa de ajuda para consertar a ponte antes da feira',
  ],
  hookRewards: [
    'paga em moedas e uma refeição quente',
    'oferece um mapa antigo como pagamento',
    'promete um favor que vale mais que ouro na região',
    'paga pouco, mas a gratidão da vila inteira vem junto',
    'tem uma relíquia de família para trocar',
  ],
  labels: {
    occupation: 'Ocupação',
    trait: 'Traço marcante',
    want: 'O que quer',
    secret: 'Segredo leve',
    detail: 'Detalhe',
    value: 'Valor',
    effect: 'Na prática',
    patron: 'Quem pede',
    problem: 'O problema',
    reward: 'Recompensa',
    rumorIntro: 'Dizem que',
  },
}

/* ---------------- English content ---------------- */

const EN: typeof PT = {
  firstNames: [
    'Alzira', 'Bento', 'Cacilda', 'Dario', 'Elisa', 'Fabian', 'Guiomar', 'Hector',
    'Iara', 'Jonas', 'Katia', 'Laurence', 'Marta', 'Nilo', 'Odette', 'Pilar',
    'Quiteria', 'Ramiro', 'Selma', 'Thaddeus', 'Ubaldo', 'Vera', 'Waldemar', 'Ximena',
    'Yara', 'Zeke', 'Anselm', 'Beatrice', 'Cyprian', 'Dora', 'Elias', 'Felicia',
    'Gaspar', 'Hortense', 'Ignatius', 'Josefa', 'Leoncio', 'Marina', 'Octavio', 'Rosa',
  ],
  surnames: [
    'of the Mists', 'Deepwater', 'Highstone', 'Smith', 'of the Oak', 'Mount',
    'of the Ashes', 'Vieira', 'of the Port', 'Willow', 'of the Tower', 'Barros',
    'of the Vale', 'Cardoso', 'of the Palms', 'Rivers', 'of the Lighthouse', 'Teixeira',
    'of the Ridge', 'Moreira', 'of the Marsh', 'Almeida', 'of the Stones', 'Correia',
  ],
  placeHeads: [
    'Port', 'Village', 'Hamlet', 'Castle', 'Tower', 'Bridge', 'Vale', 'Ridge',
    'Isle', 'Bay', 'Fortress', 'Monastery', 'Fair', 'Mine', 'Wood', 'Lake',
  ],
  placeTails: [
    'of Mists', 'of the Crow', 'of Seven Stones', 'of the Crooked River', 'of the Low Moon',
    'of Bells', 'of the South Wind', 'of Still Waters', 'of the Old Oak',
    'of Fog', 'of Lighthouses', 'of Salt', 'of Ashes', 'of the Last King',
    'of Palms', 'of Echoes', 'of the Split Stone', 'of Travellers',
  ],
  tavernHeads: ['Tavern', 'Inn', 'House', 'Cellar', 'Lodge', 'Alehouse'],
  tavernTails: [
    'of the Golden Boar', 'of the Full Mug', 'of the Blind Rooster', 'of the Crooked Moon',
    'of the Leaky Barrel', 'of the Hoarse Mermaid', 'of the Lost Hat', 'of the Iron Pot',
    'of the Black Cat', 'of the Old Bridge', 'of Warm Bread', 'of the Lit Candle',
    'of the Stubborn Donkey', 'of the Rusty Key', 'of the Flying Fish', 'of the Swinging Net',
  ],
  occupations: [
    'retired blacksmith', 'herb seller', 'bridge guard', 'temple copyist',
    'river fisher', 'horseback messenger', 'miller', 'healer',
    'fair scribe', 'bounty hunter', 'innkeeper', 'cartographer',
    'goat herder', 'reformed chicken thief', 'tower bell-ringer', 'midwife',
    'salt merchant', 'caravan guide', 'gravedigger', 'street singer',
  ],
  traits: [
    'always whispers, even for no reason',
    'collects keys that open nothing',
    'never meets the eyes of anyone wearing a hat',
    'writes everything in a worn little notebook',
    'laughs before finishing their own jokes',
    'has a crescent-shaped scar',
    'offers tea to every visitor, wanted or not',
    'knows the name of every dog in the village',
    'sleeps with a candle lit, out of old habit',
    'mixes up people’s names without noticing',
    'carries a bone die in a pocket and rolls it while thinking',
    'only eats after everyone at the table has eaten',
  ],
  wants: [
    'to save enough coin to buy a boat',
    'to find the brother who left ten years ago',
    'to be known as the best at the trade in the region',
    'to pay an old debt without the family knowing',
    'to see the sea once in a lifetime',
    'to learn to read before winter',
    'to win back the house lost in a card game',
    'to prove grandmother’s story was true',
    'to find an apprentice who lasts past the first week',
    'to vanish from the village without a trace',
  ],
  secrets: [
    'keeps a sealed letter they never dared to open',
    'saw something strange in the river on the new moon',
    'owes favours to dangerous people in the big city',
    'is the one who leaves food at the widow’s door, unsigned',
    'knows where the old mine entrance is',
    'changed their name when arriving in the region',
    'hides a hand-drawn map inside the mattress',
    'hears bells where there is no tower',
  ],
  lootItems: [
    'bone-handled dagger', 'copper ring with a green stone', 'blue glass flask',
    'heavy iron key', 'map folded in leather', 'old silver coin',
    'bent silver spoon', 'fine whetstone', 'carved bone button',
    'small bronze bell', 'handkerchief embroidered with a crest', 'well-kept hunting knife',
    'small locked wooden box', 'large polished tooth', 'candle that does not melt',
    'cracked pocket mirror', 'short silk rope', 'signet with an unknown initial',
  ],
  lootDetails: [
    'still smells of campfire smoke',
    'has a nearly worn-away inscription on the side',
    'was wrapped in a wine-stained cloth',
    'weighs more than it should for its size',
    'sounds hollow when tapped lightly',
    'bears old tooth marks',
    'was mended with thread of another colour',
    'shines faintly when light falls sideways',
  ],
  lootValues: [
    'worth a few coins to the right buyer',
    'a collector would pay well for it',
    'worth almost nothing, but it is pretty',
    'worth a week of dinners at a good tavern',
    'the value is in who is looking, not the material',
  ],
  weather: [
    'Clear sky and light wind', 'Fine rain all day', 'Low fog until midday',
    'Storm coming from the south', 'Strong sun, not a cloud', 'Cold drizzle and grey sky',
    'Strong wind raising dust', 'Light snow out of season', 'Muggy heat, still air',
    'Quick hail shower', 'Clear full-moon night', 'Frost at dawn',
  ],
  weatherEffects: [
    'the road turns to mud and travel takes twice as long',
    'anyone camping outside wakes soaked',
    'animals grow restless and noisy',
    'it is a good day to sail or cross the river',
    'visibility drops and sounds arrive confused from afar',
    'the fair empties early and the taverns fill',
    'footprints and tracks vanish quickly',
    'villagers stay home and the streets empty',
  ],
  rumorSubjects: [
    'the tower bell', 'the miller’s widow', 'the mayor', 'the old bridge',
    'the square well', 'the caravan that never arrived', 'the dark lighthouse',
    'the closed house on the corner', 'the chapel bell', 'the abandoned mine',
  ],
  rumorClaims: [
    'rings by itself on moonless nights',
    'hides gold under the floorboards',
    'made a deal with people from the big city',
    'will not survive another flood',
    'has water that cures fever',
    'was seen camped where it should not be',
    'went dark on purpose, not by accident',
    'still has a light burning at dawn',
    'hides a tunnel that comes out beyond the ridge',
  ],
  rumorTwists: [
    'but nobody confirms it, and whoever tells it heard it from someone else',
    'and the priest pretends to know nothing',
    'but the story changes a little in every tavern',
    'and some people would pay to know the truth',
    'though the elders laugh when they hear it',
  ],
  hookPatrons: [
    'A merchant', 'The tower bell-ringer', 'A retired guard', 'The village healer',
    'A message boy', 'The innkeeper', 'A cartographer without a map',
    'The miller', 'A pilgrim', 'The fair scribe',
  ],
  hookProblems: [
    'needs someone to recover an object lost on the road',
    'wants an escort to the next village before nightfall',
    'suspects someone has been entering the storehouse at night',
    'lost contact with a relative who lives beyond the ridge',
    'needs a rare herb that only grows near the ruins',
    'received a threatening unsigned letter',
    'wants to prove the square well is not poisoned',
    'needs help fixing the bridge before the fair',
  ],
  hookRewards: [
    'pays in coin and a hot meal',
    'offers an old map as payment',
    'promises a favour worth more than gold in the region',
    'pays little, but the whole village’s gratitude comes with it',
    'has a family relic to trade',
  ],
  labels: {
    occupation: 'Occupation',
    trait: 'Striking trait',
    want: 'What they want',
    secret: 'Small secret',
    detail: 'Detail',
    value: 'Value',
    effect: 'In practice',
    patron: 'Who asks',
    problem: 'The problem',
    reward: 'Reward',
    rumorIntro: 'They say',
  },
}

function personName(c: typeof PT, random: DiceRandom): string {
  return `${pick(c.firstNames, random)} ${pick(c.surnames, random)}`
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/**
 * Gera um resultado do gerador pedido, no idioma dado. Título curto
 * (vira título do card quando dá para criar), texto completo pronto
 * para copiar e o tipo de card sugerido (`cardTypeKey`, a mesma chave
 * das imagens base) ou `null` quando criar card não faz sentido.
 */
export function generate(
  kind: GeneratorKind,
  locale: Locale = 'pt-BR',
  random: DiceRandom = Math.random,
): GeneratedResult {
  const c = locale === 'en' ? EN : PT
  const L = c.labels
  switch (kind) {
    case 'nome-pessoa': {
      const name = personName(c, random)
      return { kind, title: name, text: name, cardTypeKey: 'personagem' }
    }
    case 'nome-lugar': {
      const name = `${pick(c.placeHeads, random)} ${pick(c.placeTails, random)}`
      return { kind, title: name, text: name, cardTypeKey: 'lugar' }
    }
    case 'nome-taverna': {
      const name = `${pick(c.tavernHeads, random)} ${pick(c.tavernTails, random)}`
      return { kind, title: name, text: name, cardTypeKey: 'lugar' }
    }
    case 'npc': {
      const name = personName(c, random)
      const lines = [
        `${L.occupation}: ${pick(c.occupations, random)}`,
        `${L.trait}: ${pick(c.traits, random)}`,
        `${L.want}: ${pick(c.wants, random)}`,
        `${L.secret}: ${pick(c.secrets, random)}`,
      ]
      return { kind, title: name, text: `${name}\n${lines.join('\n')}`, cardTypeKey: 'personagem' }
    }
    case 'loot': {
      const item = capitalize(pick(c.lootItems, random))
      const lines = [
        `${L.detail}: ${pick(c.lootDetails, random)}`,
        `${L.value}: ${pick(c.lootValues, random)}`,
      ]
      return { kind, title: item, text: `${item}\n${lines.join('\n')}`, cardTypeKey: 'item' }
    }
    case 'clima': {
      const sky = pick(c.weather, random)
      const effect = pick(c.weatherEffects, random)
      return {
        kind,
        title: sky,
        text: `${sky}\n${L.effect}: ${effect}`,
        cardTypeKey: null,
      }
    }
    case 'rumor': {
      const subject = pick(c.rumorSubjects, random)
      const claim = pick(c.rumorClaims, random)
      const twist = pick(c.rumorTwists, random)
      const text = `${L.rumorIntro} ${subject} ${claim} — ${twist}.`
      return { kind, title: capitalize(subject), text, cardTypeKey: 'lendas' }
    }
    case 'gancho': {
      const patron = pick(c.hookPatrons, random)
      const problem = pick(c.hookProblems, random)
      const reward = pick(c.hookRewards, random)
      const lines = [
        `${L.patron}: ${patron}`,
        `${L.problem}: ${problem}`,
        `${L.reward}: ${reward}`,
      ]
      return {
        kind,
        title: capitalize(problem),
        text: lines.join('\n'),
        cardTypeKey: null,
      }
    }
  }
}
