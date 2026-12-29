/**
 * Tipos compartilhados do Atlas (núcleo).
 * O app é só de PC (Electron, Windows/Linux) desde a 0.6.59 — o
 * celular saiu do projeto. Nada aqui importa Electron, Node ou DOM.
 */
import type { Locale } from './locales'
import type { CoverAdjust } from './services/coverAdjust'

export type WorldTheme = 'dark' | 'light' | 'parchment'

export interface World {
  id: string
  name: string
  description: string | null
  /** Capa da home do mundo (id de mídia) — null usa o banner em gradiente. */
  coverMediaId: string | null
  theme: WorldTheme
  settings: Record<string, unknown>
  createdAt: number
  updatedAt: number
}

/** Painel da home do mundo: contagens por tipo e cards recentes. */
export interface WorldStats {
  worldId: string
  totalCards: number
  totalTypes: number
  totalFolders: number
  byType: { typeId: string | null; name: string; color: string | null; count: number }[]
  recent: CardSummary[]
  /** Cards fixados pelo usuário (0.6.0) — aparecem primeiro na home. */
  pinned: CardSummary[]
  /** Cards com capa (0.6.0) — os destaques visuais da home. */
  featured: CardSummary[]
}

export type CardFieldKind = 'text' | 'number' | 'select' | 'card' | 'chips' | 'date'

export interface CardField {
  key: string
  label: string
  kind: CardFieldKind
  options?: string[]
}

export interface CardType {
  id: string
  worldId: string
  name: string
  icon: string | null
  color: string | null
  schema: CardField[]
}

export interface CardTypeInput {
  name: string
  icon?: string | null
  color?: string | null
  schema?: CardField[]
}

/** Filtros da lista de cards (aplicados em `listCards`). */
export interface CardFilters {
  typeId?: string | null
  folderId?: string | null
  /** Tag (sem `#`), comparada após normalização. */
  tag?: string | null
}

export interface FolderInput {
  name: string
  parentId?: string | null
  color?: string | null
}

/** Documento de conteúdo no formato Tiptap JSON (o editor é o mesmo nos dois). */
export type CardContent = Record<string, unknown>

/** O que já é oficial no mundo (Canon) e o que ainda é ideia (Rascunho) — 0.6.1. */
export type CardStatus = 'canon' | 'rascunho'

export interface Card {
  id: string
  worldId: string
  typeId: string | null
  folderId: string | null
  title: string
  content: CardContent
  properties: Record<string, unknown>
  /** Imagem/vídeo de capa do card (id de mídia) — null usa a letra inicial. */
  coverMediaId: string | null
  /** Fixado na home do mundo (0.6.0, migração v10). */
  pinned: boolean
  /** Canon (oficial no mundo) ou Rascunho (ainda é ideia) — 0.6.1, migração v13. */
  status: CardStatus
  /**
   * Card secreto (0.6.28, migração v22): some inteiro no modo jogador
   * e na cópia exportada para os jogadores. Trechos secretos dentro
   * do texto são marcados com `||…||` (services/secrets.ts).
   */
  secret: boolean
  /**
   * Apelidos do card (0.6.48, migração v30): outros nomes pelos quais
   * ele é conhecido — a busca acha, a sugestão do `@` sugere e o nome
   * escrito no texto liga sozinho (services/autoLink.ts). Card antigo
   * nasce sem apelido.
   */
  aliases: string[]
  createdAt: number
  updatedAt: number
}

export type CardPatch = Partial<Pick<Card, 'title' | 'content' | 'properties' | 'typeId' | 'folderId' | 'coverMediaId' | 'pinned' | 'status' | 'secret' | 'aliases'>>

/**
 * Resumo leve do card (1.0.18, Fase 4 item 19): o card sem o texto
 * inteiro, com o trecho inicial e as tags já derivados. É o que
 * lista, home, busca e grafo recebem; o `Card` completo só vem ao
 * abrir o card.
 */
/** Card completo OU resumo — para quem só lê título/tipo/propriedades. */
export type CardLike = Omit<Card, 'content'> & {
  content?: CardContent
  excerpt?: string
  tags?: string[]
}

export interface CardSummary extends Omit<Card, 'content'> {
  /** Começo do texto, sem trecho secreto — para a lista/galeria. */
  excerpt: string
  /** Tags do card, já extraídas do conteúdo. */
  tags: string[]
}

/**
 * Uma versão (snapshot) do conteúdo e das propriedades de um card, com
 * data (0.6.1): igual às revisões de capítulos, mas guardando a versão
 * ANTERIOR a cada edição — título, texto, propriedades e tipo. Pasta,
 * capa e fixado não entram: restaurar uma versão não move o card de
 * pasta nem muda a capa.
 */
export interface CardVersion {
  id: string
  cardId: string
  title: string
  content: CardContent
  properties: Record<string, unknown>
  typeId: string | null
  createdAt: number
}

export interface Folder {
  id: string
  worldId: string
  parentId: string | null
  scope: string
  name: string
  color: string | null
  position: number
}

export interface MediaItem {
  id: string
  worldId: string | null
  /** Caminho por conteúdo: `<2 primeiros do hash>/<hash><ext>` — dedup global. */
  filePath: string
  type: string
  name: string
  hash: string | null
  size: number | null
  /** Pasta da biblioteca de mídia (folders, scope 'media') — null = sem pasta. */
  folderId: string | null
}

/**
 * Documentos do mundo (0.6.21): arquivos para consultar dentro do Atlas
 * — PDF, Word (.docx), texto (.txt/.md) e imagens. O arquivo físico
 * mora na mesma pasta de mídia, endereçado por conteúdo (dedup por
 * hash, como o resto), numa linha de `media` com `type = 'document'`
 * que não aparece na Biblioteca de mídia; esta tabela guarda o que é
 * do documento (nome exibido, tipo, datas).
 */
export type DocumentKind = 'pdf' | 'word' | 'text' | 'image'

export interface WorldDocument {
  id: string
  worldId: string
  /** Linha de `media` onde o arquivo mora (type 'document'). */
  mediaId: string
  /** Nome exibido (renomeável; o arquivo por hash não muda). */
  name: string
  kind: DocumentKind
  /** Extensão do arquivo original, com ponto (ex.: '.pdf'). */
  ext: string
  size: number
  /** Caminho por conteúdo na pasta de mídia (para exibir via atlas-media://). */
  filePath: string
  createdAt: number
  updatedAt: number
}

/**
 * Sistema de dados (0.6.24): os dados convencionais de RPG mais o dado
 * especial do laderic, que cai em sucesso, fracasso ou mudança. Cada
 * jogada fica no histórico do mundo (tabela `dice_rolls`), com data e
 * horário, os dados jogados e o resultado de cada um.
 */
export type DiceKind =
  | 'd4'
  | 'd6'
  | 'd8'
  | 'd10'
  | 'd12'
  | 'd20'
  | 'd100'
  | 'especial-d6'
  | 'especial-d10'
  | 'especial-d12'
  /** Dado especial único da 0.6.24 — só aparece no histórico antigo. */
  | 'especial'

/** Símbolo dos dados especiais do sistema Assimilação (0.6.25). */
export type SpecialDiceFace = 'sucesso' | 'fracasso' | 'mudanca'

/** Um dado jogado: número (convencional) ou face com símbolos (especial). */
export interface DiceRollItem {
  kind: DiceKind
  /** Lados do dado; `null` só no especial antigo da 0.6.24. */
  sides: number | null
  /** Face sorteada (1..lados); `null` só no especial antigo. */
  value: number | null
  /** Símbolo do especial antigo da 0.6.24; `null` nos demais. */
  special: SpecialDiceFace | null
  /**
   * Símbolos da face sorteada dos especiais d6/d10/d12 (0.6.25), na
   * ordem da tabela do Assimilação — pode vir vazio (face em branco =
   * nada) ou com vários juntos. Convencionais: sempre vazio. No
   * histórico antigo, traz o símbolo único da 0.6.24.
   */
  symbols: SpecialDiceFace[]
}

/** Quantos dados de um tipo entram na jogada. */
export interface DiceSelectionEntry {
  kind: DiceKind
  count: number
}

/** Uma jogada registrada no histórico do mundo. */
export interface DiceRoll {
  id: string
  worldId: string
  /** Modificador somado ao total (pode ser negativo). */
  modifier: number
  /**
   * Soma dos dados convencionais + modificador. `null` quando a jogada
   * foi só de dados especiais (não há número para somar).
   */
  total: number | null
  items: DiceRollItem[]
  /**
   * Rótulo da jogada quando ela não é de dados (0.6.27): a rolagem de
   * uma tabela própria grava aqui "nome da tabela: item sorteado" e
   * entra no mesmo histórico, sem dados. `null` nas jogadas de dados.
   */
  label: string | null
  createdAt: number
}

/**
 * Geradores prontos (0.6.27): nomes, NPC rápido, loot, clima, rumor e
 * gancho de aventura, sorteados offline na aba Dados. As tabelas
 * próprias do usuário moram na tabela `roll_tables` do mundo.
 */
export type GeneratorKind =
  | 'nome-pessoa'
  | 'nome-lugar'
  | 'nome-taverna'
  | 'npc'
  | 'loot'
  | 'clima'
  | 'rumor'
  | 'gancho'

/** Um resultado gerado: título curto, texto para copiar e tipo de card sugerido. */
export interface GeneratedResult {
  kind: GeneratorKind
  /** Título curto — vira o título do card quando dá para criar um. */
  title: string
  /** Texto completo, pronto para copiar ou virar o corpo do card. */
  text: string
  /**
   * Chave do tipo de card que o resultado pode virar (a mesma chave
   * das imagens base: 'personagem', 'lugar', 'item', 'lendas'…), ou
   * `null` quando criar card não faz sentido (clima, gancho).
   */
  cardTypeKey: string | null
}

/** Uma tabela própria do usuário: nome e itens, um sorteado por rolagem. */
export interface RollTable {
  id: string
  worldId: string
  name: string
  /** Itens da tabela (um por linha na tela), na ordem escrita. */
  items: string[]
  createdAt: number
  updatedAt: number
}

/** O resultado de rolar numa tabela própria (já gravado no histórico). */
export interface RollTableResult {
  tableId: string
  tableName: string
  /** Item sorteado. */
  item: string
  /** Posição do item na tabela (0 = primeiro). */
  index: number
  /** A linha do histórico de dados que registrou a rolagem. */
  roll: DiceRoll
}

/**
 * Mesa de RPG (0.6.46): as ferramentas de mesa reunidas numa seção só
 * da barra lateral — Combate/Iniciativa, Tela do mestre, Dados e
 * geradores, Missões e sessões e Fichas, em subabas internas. As
 * subabas antigas (Fichas, Dados, Eventos) saíram da barra; atalhos
 * internos abrem a Mesa já na subaba certa (`mesa:dados` etc.).
 */
export type GameTableTab = 'combate' | 'mestre' | 'dados' | 'missoes' | 'fichas'

/** Um combatente do rastreador de iniciativa do mundo (0.6.46). */
export interface Combatant {
  id: string
  worldId: string
  /** Card ligado (opcional) — apagar o card só desliga, não apaga o combatente. */
  cardId: string | null
  name: string
  /** Iniciativa já rolada/digitada; null = ainda não rolou. */
  initiative: number | null
  /** Bônus somado ao d20 ao rolar iniciativa (pode ser negativo). */
  initiativeBonus: number
  hpCurrent: number
  hpMax: number
  /** Condição/texto livre (envenenado, caído, concentrando…). */
  condition: string
  /** Ordem de entrada — desempata iniciativas iguais de forma estável. */
  seq: number
  createdAt: number
  updatedAt: number
}

/** O combate do mundo: combatentes já ordenados, rodada e de quem é a vez. */
export interface CombatState {
  worldId: string
  /** Combatentes em ordem de iniciativa (maior primeiro, empate estável). */
  combatants: Combatant[]
  /** Rodada atual (1 = primeira). */
  round: number
  /** Combatente da vez; null = combate não começou ou vazio. */
  currentCombatantId: string | null
  updatedAt: number
}

/** Notas rápidas da sessão na Tela do mestre, por mundo (0.6.46). */
export interface GmNotes {
  worldId: string
  text: string
  updatedAt: number
}

/** Ficha rápida de monstro/NPC da Tela do mestre (0.6.46). */
export interface QuickMonster {
  id: string
  worldId: string
  name: string
  /** Vida (máxima) — entra na iniciativa com essa vida. */
  hp: number
  /** Defesa/CA em texto livre ("15", "14 + escudo"…). */
  defense: string
  /** Ataque/dano em texto livre ("Garra +5, 1d8+3"). */
  attack: string
  notes: string
  createdAt: number
  updatedAt: number
}

/**
 * Quadros livres dos cards (0.6.52, pedido do laderic): além dos
 * quadros automáticos da visão Quadro (Canon/Rascunho e propriedade
 * de escolha), a pessoa cria os quadros dela — "Arcos da história",
 * "Mortos e vivos", "Facções em guerra" — com as colunas que ela
 * quiser, e arrasta os cards entre elas. O mesmo card pode estar em
 * quadros diferentes, em colunas diferentes; card sem coluna num
 * quadro aparece na entrada "Sem coluna". Apagar quadro ou coluna
 * nunca apaga card nenhum.
 */
export interface CustomBoard {
  id: string
  worldId: string
  name: string
  /** Ordem de criação na lista de quadros do mundo. */
  seq: number
  createdAt: number
  updatedAt: number
}

/** Uma coluna criada pela pessoa dentro de um quadro livre. */
export interface CustomBoardColumn {
  id: string
  boardId: string
  name: string
  /** Ordem da coluna dentro do quadro (reordenável). */
  seq: number
  createdAt: number
  updatedAt: number
}

/** Em qual coluna de um quadro livre um card está. */
export interface CustomBoardPlacement {
  boardId: string
  cardId: string
  columnId: string
  /** Ordem de chegada na coluna. */
  seq: number
  updatedAt: number
}

/** Todos os quadros livres de um mundo, com colunas e posições. */
export interface CustomBoardsData {
  worldId: string
  boards: CustomBoard[]
  columns: CustomBoardColumn[]
  placements: CustomBoardPlacement[]
}

/**
 * Blocos da caixa de informações da Wiki (0.6.29, referência do
 * LegendKeeper que o laderic mandou): além das propriedades do tipo
 * (que aparecem sozinhas), o usuário monta a caixa lateral da página
 * com blocos próprios — texto livre com rótulo ("Frase de efeito",
 * "Descrição física"), imagem da biblioteca do mundo e link para
 * outro card. Moram na tabela `wiki_blocks`, ligados ao card, na
 * ordem que o usuário deixar; viajam no save .zip e no backup.
 */
export type WikiBlockKind = 'text' | 'image' | 'link'

export interface WikiBlock {
  id: string
  cardId: string
  kind: WikiBlockKind
  /** Rótulo do bloco, exibido em caixa-alta na caixa (ex.: "Classe"). */
  label: string
  /** Texto do bloco (kind 'text'); vazio nos outros. */
  text: string
  /** Mídia da biblioteca (kind 'image'); null nos outros. */
  mediaId: string | null
  /** Card de destino (kind 'link'); null nos outros. */
  targetCardId: string | null
  /** Posição na caixa (0 = primeiro bloco próprio). */
  position: number
  createdAt: number
  updatedAt: number
}

/** O que a tela manda para criar um bloco da Wiki. */
export interface WikiBlockInput {
  cardId: string
  kind: WikiBlockKind
  label: string
  text?: string
  mediaId?: string | null
  targetCardId?: string | null
}

/** Edição de um bloco da Wiki (o tipo do bloco não muda). */
export interface WikiBlockPatch {
  label?: string
  text?: string
  mediaId?: string | null
  targetCardId?: string | null
}

/**
 * Grafo de relações (0.6.30): os cards do mundo como uma rede — cada
 * card é um nó e cada ligação REAL entre dois cards é uma linha.
 * Ligação real é só o que já existe no mundo: menção no texto
 * (`card_links` relation 'mention'), ligação card-card do quadro
 * (relation 'board'), propriedade que aponta para outro card (campo
 * de tipo 'card' e o inventário) e bloco de link da caixa da Wiki.
 * Nada é inventado: sem vínculo gravado, sem linha.
 */
export type GraphEdgeKind = 'mention' | 'board' | 'property' | 'wiki'

/** Um card como nó do grafo (só o que a tela precisa desenhar). */
export interface GraphNode {
  id: string
  title: string
  typeId: string | null
  /** Capa do card (mídia) — null usa a imagem base do tipo/ponto colorido. */
  coverMediaId: string | null
  /** Enquadramento da capa (1.0.41): foco e zoom escolhidos no card. */
  coverAdjust: CoverAdjust
  /** Card secreto (selo 🔒 no modo do mestre; fora no modo jogador). */
  secret: boolean
  /** Quantas ligações o nó tem (tamanho do nó e corte em mundo grande). */
  degree: number
}

/** Uma ligação entre dois cards, com os tipos de vínculo que a formam. */
export interface GraphEdge {
  sourceId: string
  targetId: string
  kinds: GraphEdgeKind[]
}

/** O grafo inteiro de um mundo, pronto para a tela organizar. */
export interface WorldGraph {
  nodes: GraphNode[]
  edges: GraphEdge[]
}

/* ---------------- estatísticas do mundo (0.6.38) ---------------- */

/** Um card em destaque nas estatísticas (clicável na tela). */
export interface StatisticsCardHighlight {
  cardId: string
  title: string
  typeId: string | null
  coverMediaId: string | null
  /** O número do destaque (ligações, menções ou palavras, conforme o campo). */
  value: number
}

/** Um evento em destaque nas estatísticas (o mais antigo / o mais recente). */
export interface StatisticsEventHighlight {
  eventId: string
  title: string
  date: FantasyDate
  cardId: string | null
}

/**
 * Estatísticas do mundo (0.6.38): o retrato do que a pessoa já fez —
 * totais, cards por tipo, destaques e atividade recente. Tudo lido do
 * banco existente, sem tabela nova; no modo jogador vem filtrado na
 * origem (card secreto fora de toda contagem e de todo destaque).
 */
export interface WorldStatistics {
  worldId: string
  totals: {
    cards: number
    canon: number
    draft: number
    /** Cards secretos — só no modo do mestre; no jogador é sempre 0. */
    secret: number
    types: number
    folders: number
    wordsCards: number
    wordsChapters: number
    wordsTotal: number
    maps: number
    pins: number
    boards: number
    events: number
    birthdays: number
    documents: number
    images: number
    videos: number
    media: number
    tags: number
    /** Ligações reais entre cards (as linhas do grafo). */
    links: number
    /** Menções no texto (card_links relation 'mention'). */
    mentions: number
    sheets: number
    books: number
    chapters: number
    quests: number
    sessions: number
    rollTables: number
    diceRolls: number
  }
  byType: {
    typeId: string | null
    name: string
    color: string | null
    icon: string | null
    count: number
    words: number
  }[]
  highlights: {
    mostConnected: StatisticsCardHighlight | null
    mostMentioned: StatisticsCardHighlight | null
    longestCard: StatisticsCardHighlight | null
    biggestType: { typeId: string | null; name: string; color: string | null; count: number } | null
    mostUsedTag: { tag: string; count: number } | null
    oldestCharacter: {
      cardId: string
      title: string
      birth: FantasyDate
      /** Idade na data atual do mundo — null sem data atual ou nascimento no futuro. */
      ageYears: number | null
    } | null
    oldestEvent: StatisticsEventHighlight | null
    newestEvent: StatisticsEventHighlight | null
    /** Data atual do calendário do mundo, quando definida. */
    currentDate: FantasyDate | null
    /** Quantos anos a linha do tempo cobre (ano do evento mais recente − ano do mais antigo). */
    historySpanYears: number | null
    worldCreatedAt: number
    /** Dias desde que o mundo foi criado no Atlas. */
    worldAgeDays: number
  }
  activity: {
    last7Days: { created: number; edited: number }
    last30Days: { created: number; edited: number }
    /** Últimos 12 meses (do mais antigo ao atual), mês no formato 'AAAA-MM'. */
    byMonth: { month: string; created: number; edited: number }[]
    recentCards: { cardId: string; title: string; createdAt: number; updatedAt: number }[]
  }
}

/** Descrição de uma tag do mundo (tabela `tags`, v3) — o que a tag significa. */
export interface TagMeta {
  tag: string
  description: string | null
  color: string | null
}

/* ---------------- mapas e quadros (Fase 2, 0.3.0) ---------------- */

/** Um mapa do mundo: imagem importada ou desenho em pergaminho com carimbos. */
/** Lixeira do mundo (1.0.25): card, pasta ou mapa apagado, restaurável. */
export type TrashKind = 'card' | 'folder' | 'map'

export interface TrashItem {
  id: string
  worldId: string
  kind: TrashKind
  /** Nome/título na hora de apagar (só para mostrar na lista). */
  name: string
  deletedAt: number
}

export interface WorldMap {
  id: string
  worldId: string
  name: string
  /** 'image' = imagem importada de fundo; 'drawn' = pergaminho com carimbos. */
  kind: 'image' | 'drawn'
  /** Imagem de fundo (id de mídia) — só para kind 'image'. */
  backgroundMediaId: string | null
  /** Tamanho do desenho, em px (mapas desenhados). */
  width: number
  height: number
  createdAt: number
  updatedAt: number
}

/** Resumo de um mapa para a home do mundo (0.6.0): o mapa e o que tem nele. */
export interface MapSummary {
  map: WorldMap
  pinCount: number
  stampCount: number
  pathCount: number
}

/** Tudo que a home do mundo precisa numa só chamada (0.6.0). */
export interface WorldHomeData {
  stats: WorldStats
  maps: MapSummary[]
}

/** Pin sobre um mapa, ligado a um card — clicar no pin abre o card. */
export interface MapPin {
  id: string
  mapId: string
  cardId: string
  /** Posição relativa ao mapa (0..1). */
  x: number
  y: number
  /** Mapa aninhado que este pin abre (0.6.39) — null = só o card. */
  targetMapId: string | null
}

/** Região nomeada desenhada sobre o mapa (0.6.39): polígono livre. */
export interface MapRegion {
  id: string
  mapId: string
  name: string
  color: string
  /** Pontos do polígono, relativos ao mapa (0..1). */
  points: { x: number; y: number }[]
  cardId: string | null
}

/** Névoa do mapa (fog of war, 0.6.39): grade de células escondidas. */
export interface MapFog {
  mapId: string
  cols: number
  rows: number
  /** Uma string por linha, '1' = escondido, '0' = visível. */
  data: string
}

/** Unidade de distância do mapa (0.6.47): pronta ou própria do mundo. */
export type MapScaleUnit = 'km' | 'leagues' | 'miles' | 'custom'

/**
 * Escala customizável do mapa (0.6.47, pedido do laderic: "a régua
 * deixe para poder customizar o tamanho do mapa para assim a régua
 * mudar também"): `widthValue` é quanto a LARGURA inteira do mapa mede
 * na unidade escolhida — nada de escala fixa escondida. As velocidades
 * de viagem são na mesma unidade, POR DIA, e editáveis. Guardado por
 * mapa (tabela `map_scales`); mapa sem linha usa o padrão.
 */
export interface MapScale {
  mapId: string
  /** Quanto a largura inteira do mapa mede, na unidade abaixo. */
  widthValue: number
  unit: MapScaleUnit
  /** Nome livre da unidade própria (ex.: "passos de gigante"). */
  unitName: string
  /** Velocidades de viagem, em unidade por dia. */
  walkPerDay: number
  horsePerDay: number
  boatCartPerDay: number
}

/* ---------------- revisão do mundo (0.6.39) ---------------- */

/** Um aviso de contradição provável, sem IA: regra + onde está. */
export interface Contradiction {
  /** Chave estável do aviso (para dispensar: "foi de propósito"). */
  key: string
  kind:
    | 'death-before-birth'
    | 'age-mismatch'
    | 'event-before-birth'
    | 'event-after-death'
    | 'parent-too-young'
    | 'parent-died-before-child'
    | 'appearance-mismatch'
  cardId: string
  cardTitle: string
  /** Valores para montar a frase na tela (datas já formatadas pelo núcleo? não: crus). */
  detail: Record<string, string | number>
  /** Para onde o clique leva: outro card, capítulo ou evento. */
  targetCardId?: string
  targetChapterId?: string
  targetBookId?: string
}

/** Um personagem na árvore de família (0.6.39). */
export interface FamilyNode {
  cardId: string
  title: string
  coverMediaId: string | null
  /** Enquadramento da capa (1.0.41). */
  coverAdjust: CoverAdjust
  typeId: string | null
  birthYear: number | null
  deathYear: number | null
  fatherId: string | null
  motherId: string | null
  spouseId: string | null
  /** Geração (0 = mais antiga conhecida). */
  generation: number
  /** Posição na linha da geração (ordem de desenho). */
  order: number
}

export interface FamilyTree {
  nodes: FamilyNode[]
}

/** Palavra repetida demais num texto (0.6.39), com sinônimos próprios. */
export interface RepeatedWord {
  word: string
  count: number
  synonyms: string[]
  /** Trechos onde aparece (para mostrar as ocorrências). */
  snippets: string[]
}

/* ---------------- língua inventada (0.6.39) ---------------- */

/** Palavra do dicionário de uma língua inventada, ligada ao card de Idioma. */
export interface LanguageWord {
  id: string
  worldId: string
  cardId: string | null
  word: string
  meaning: string
  pronunciation: string
  wordClass: string
  /** Símbolo próprio da palavra (0.6.42): imagem da biblioteca. */
  symbolMediaId: string | null
}

/** Letra do alfabeto próprio: símbolo digitado ou imagem da biblioteca. */
export interface LanguageLetter {
  id: string
  worldId: string
  cardId: string | null
  letter: string
  symbol: string
  mediaId: string | null
}

/** Carimbo de pergaminho colocado num mapa desenhado. */
export interface MapStamp {
  id: string
  mapId: string
  /** "categoria/arquivo", ex.: "montanhas/montanha-rochosa". */
  asset: string
  /** Posição relativa ao mapa (0..1) — centro do carimbo. */
  x: number
  y: number
  /** Escala (1 = tamanho natural) e rotação em graus. */
  scale: number
  rotation: number
  /** Espelhado horizontalmente (0.3.3, pincel de carimbo). */
  flip: boolean
}

/** Tipos de terreno do pincel de mapa desenhado (0.3.2). */
export type TerrainKind = 'terra' | 'mar' | 'floresta' | 'deserto' | 'neve'

/** Um ponto de um traço de terreno, relativo ao mapa (0..1). */
export interface TerrainPoint {
  x: number
  y: number
}

/**
 * Um traço de pincel de terreno num mapa desenhado: uma polilinha de
 * pontos relativos, com a espessura como fração da largura do mapa.
 * (Formato da 0.3.2 — mantido para migrar os traços antigos para a grade
 * da 0.3.3; a tabela `map_terrain` não recebe mais traços novos.)
 */
export interface MapTerrain {
  id: string
  mapId: string
  kind: TerrainKind
  points: TerrainPoint[]
  /** Espessura do traço, como fração da largura do mapa (0..1). */
  size: number
}

/**
 * Grade de terreno de um mapa desenhado (0.3.3): cada célula tem um
 * código — 0 nenhum (pergaminho), 1 Terra, 2 Mar, 3 Floresta, 4 Deserto,
 * 5 Neve. Pintar define o terreno das células; pintar água por cima de
 * terra SUBSTITUI as células, e a divisão (costa/borda) aparece sozinha
 * nas fronteiras entre terrenos diferentes.
 */
export interface TerrainGrid {
  cols: number
  rows: number
  /** `rows * cols` códigos, linha por linha (`cells[row * cols + col]`). */
  cells: Uint8Array
}

/** Grade serializada para o banco/IPC: uma string por linha, chars '0'..'5'. */
export interface TerrainGridData {
  cols: number
  rows: number
  data: string
}

/** Estilos de caminho no mapa (0.3.4): traçado à mão livre sobre o mapa. */
export type PathStyle = 'trilha' | 'estrada' | 'rio'

/**
 * Um caminho desenhado à mão livre num mapa (0.3.4): uma polilinha de
 * pontos relativos (0..1), com o estilo (trilha, estrada ou rio) e a
 * largura em px de mapa. Desenhado no mesmo traço de tinta dos carimbos.
 */
export interface MapPath {
  id: string
  mapId: string
  style: PathStyle
  /** Largura do traço, em px de mapa. */
  width: number
  points: TerrainPoint[]
}

/* ---------------- linha do tempo, quests, escrita (Fase 3, 0.4.0) ---------------- */

/** Um mês do calendário de fantasia: nome e quantos dias ele tem. */
export interface FantasyMonth {
  name: string
  days: number
}

/** Uma lua do calendário: nome e o ciclo em dias (de lua nova a lua nova). */
export interface FantasyMoon {
  name: string
  cycleDays: number
}

/**
 * Uma era do calendário (0.6.36): sigla e nome (ex.: "1E", "Primeira
 * Era") a partir de um ano absoluto do mundo. A data passa a mostrar o
 * ano dentro da era: ano absoluto 7501 com era começando em 7001 vira
 * "ano 501 11E". Era `backward` é a de antes: cobre os anos ANTES do
 * `startYear` contando para trás (ano 99 com começo em 100 = "ano 1 AE",
 * ano 1 = "ano 99 AE") — estilo "antes da era".
 */
export interface FantasyEra {
  /** Sigla curta mostrada na data (ex.: "1E", "AE"). */
  abbr: string
  name: string
  /** Ano absoluto em que a era começa (na regressiva, o ano em que ela acaba). */
  startYear: number
  /** Contagem regressiva para os anos antes do começo. */
  backward?: boolean
}

/** Calendário de fantasia de um mundo (configuração editável). */
export interface WorldCalendar {
  months: FantasyMonth[]
  weekdays: string[]
  moons: FantasyMoon[]
  /** Eras do mundo (0.6.36) — sem eras, as datas ficam como sempre foram. */
  eras?: FantasyEra[]
  /** Data atual do mundo (0.4.4): o "hoje" do calendário — serve para
   * calcular quantos dias faltam para cada aniversário. Sem ela, a seção
   * de aniversários mostra só a data, sem a contagem. */
  currentDate?: FantasyDate | null
}

/** Uma data no calendário de fantasia (`month` é o índice do mês, 0..n-1). */
export interface FantasyDate {
  day: number
  month: number
  year: number
}

/** Um evento da linha do tempo, datado no calendário do mundo. */
export interface TimelineEvent {
  id: string
  worldId: string
  title: string
  description: string
  day: number
  month: number
  year: number
  /**
   * Fim do evento (0.6.34, migração v24): guerra, era, viagem — evento
   * com duração. Os três juntos ou nenhum (evento pontual).
   */
  endDay: number | null
  endMonth: number | null
  endYear: number | null
  /** Cor própria do evento (0.6.34), `#rrggbb` ou null (cor do tema). */
  color: string | null
  /** Capa própria do evento (0.6.34); sem ela, vale a capa do card ligado. */
  coverMediaId: string | null
  /** Card ligado ao evento (opcional) — clicar no evento abre o card. */
  cardId: string | null
  createdAt: number
  updatedAt: number
}

export type TimelineEventInput = {
  title: string
  description?: string
  day: number
  month: number
  year: number
  endDay?: number | null
  endMonth?: number | null
  endYear?: number | null
  color?: string | null
  coverMediaId?: string | null
  cardId?: string | null
}

/**
 * Data de nascimento de um card, no calendário de fantasia do mundo
 * (0.4.4) — vive na propriedade `nascimento` do card (campo `date` do
 * tipo Personagem). O ano é opcional: nem todo personagem sabe em que ano
 * nasceu — sem ano, o aniversário continua valendo todo ano, só não dá
 * para calcular a idade.
 */
export interface CardBirthdayValue {
  day: number
  month: number
  year: number | null
}

/** Um aniversário na linha do tempo: o card, a data e a distância até o próximo. */
export interface CardBirthday {
  cardId: string
  title: string
  day: number
  month: number
  year: number | null
  /** Posição no ano (dia 1 = 1º dia do 1º mês) — ordena os aniversários. */
  dayOfYear: number
  /** Dias até o próximo aniversário (null sem data atual no mundo). */
  daysUntil: number | null
  /** Idade que fará no próximo aniversário (null sem ano de nascimento ou sem data atual). */
  nextAge: number | null
}

/** Status de uma quest de campanha. */
export type QuestStatus = 'ativa' | 'concluida' | 'falhada'

/** Uma quest (missão) da campanha. */
export interface Quest {
  id: string
  worldId: string
  title: string
  description: string
  status: QuestStatus
  createdAt: number
  updatedAt: number
}

/** Registro de uma sessão de campanha (data real, notas, quest ligada). */
export interface Session {
  id: string
  worldId: string
  title: string
  /** Data real da sessão, em ms desde a época (meia-noite local). */
  date: number
  notes: string
  /** Quest ligada à sessão (opcional). */
  questId: string | null
  createdAt: number
  updatedAt: number
}

/** Formatos de página do livro diagramado (0.6.17). */
export type BookPageSize = '14x21' | '16x23' | 'a5' | 'a4' | '6x9'

/** Família de fonte do livro (fontes padrão do PDF, sem embutir arquivo). */
export type BookFontFamily = 'serif' | 'sans' | 'mono'

/** Tamanhos de miolo do Amazon KDP (0.6.50) — os mais usados, em polegadas no serviço editorial. */
export type KdpTrimId = '5x8' | '5.25x8' | '5.5x8.5' | '6x9' | '6.69x9.61' | '7x10' | '7.5x9.25' | '8x10' | '8.5x11'

/** Papel do miolo no KDP — muda a fórmula da lombada (0.6.50). */
export type KdpPaper = 'white' | 'cream'

/**
 * Ficha catalográfica do livro (0.6.50) — guardada como JSON na coluna
 * `books.catalog`. Campos vazios caem para os dados do livro na hora de
 * montar (autor/título) ou simplesmente não aparecem na ficha.
 * `pages` 0 = automático (o nº de páginas da diagramação).
 */
export interface BookCatalog {
  /** Incluir a ficha como página do livro (após a página de título). */
  includeInBook: boolean
  author: string
  title: string
  subtitle: string
  city: string
  publisher: string
  /** Ano de publicação como texto (ex.: "2026"); vazio = não mostra. */
  year: string
  /** Nº de páginas; 0 = automático pela diagramação. */
  pages: number
  /** Assuntos/palavras-chave separados por vírgula ou ponto e vírgula. */
  subjects: string
  /** Classificação CDD (opcional), ex.: "869.3". */
  cdd: string
  /** Classificação CDU (opcional). */
  cdu: string
}

/**
 * Diagramação e capa de um livro (0.6.17) — guardado como JSON na
 * coluna `books.design`. Tudo em milímetros/pontos, do jeito que a
 * gráfica mede. `normalizeBookDesign` (services/bookDesign.ts) completa
 * o que faltar com os padrões, então livros antigos abrem diagramados
 * sem migração de dados.
 */
export interface BookDesign {
  pageSize: BookPageSize
  marginsMm: { top: number; bottom: number; inner: number; outer: number }
  fontFamily: BookFontFamily
  fontSizePt: number
  /** Altura da linha como múltiplo do tamanho da fonte (1,4 = 140%). */
  lineHeight: number
  paragraphSpacingMm: number
  firstLineIndentMm: number
  align: 'justify' | 'left'
  chapterStart: 'page' | 'continuous'
  chapterTitleSizePt: number
  /** Mostra "Capítulo N" acima do título do capítulo. */
  chapterNumber: boolean
  /** Ornamento (· · ·) sob o título do capítulo. */
  ornament: boolean
  pageNumbers: boolean
  /** Cabeçalho corrido: título do livro / do capítulo, alternando. */
  header: boolean
  titlePage: boolean
  toc: boolean
  /**
   * Molde Amazon KDP (0.6.50): ligado, o tamanho da página é o `trim`
   * do KDP (não o `pageSize`), a capa usa a lombada pela fórmula do
   * KDP conforme o papel e a sangria de 3,2 mm — sem orelhas.
   */
  kdp: {
    enabled: boolean
    trim: KdpTrimId
    /** Sangria no miolo (3,2 mm nas bordas de fora/cima/baixo). */
    bleed: boolean
    paper: KdpPaper
  }
  cover: {
    bgColor: string
    textColor: string
    showTitle: boolean
    showAuthor: boolean
    /** Largura de cada orelha em mm (0 = sem orelhas). */
    flapMm: number
    /** Lombada em mm; null = calcular pelo nº de páginas do miolo. */
    spineMm: number | null
    /** Sangria em mm para a gráfica (padrão 3). */
    bleedMm: number
    /** Caixinha branca de ISBN/código de barras na contracapa. */
    barcodeBox: boolean
  }
}

/** Um livro do mundo (escrita). */
export interface Book {
  id: string
  worldId: string
  title: string
  /** Autor (capa, página de título, EPUB) — 0.6.17. */
  author: string
  /** Sinopse — vai para a contracapa (0.6.17). */
  synopsis: string
  /** Arte da capa (id de mídia) — 0.6.17. */
  coverMediaId: string | null
  /** Arte da contracapa (id de mídia) — 0.6.17. */
  backMediaId: string | null
  /** Diagramação e capa (0.6.17). */
  design: BookDesign
  /** ISBN-13 só com dígitos ('' = sem ISBN) — 0.6.50. */
  isbn: string
  /** Ficha catalográfica (0.6.50). */
  catalog: BookCatalog
  createdAt: number
  updatedAt: number
}

/**
 * Imagem dentro de um capítulo (0.6.17): livre na página — posição e
 * tamanho em mm a partir do canto superior esquerdo da página, na
 * página `pageIndex` do capítulo (0 = primeira). O texto contorna a
 * imagem na prévia diagramada e no PDF.
 */
export interface ChapterImage {
  id: string
  chapterId: string
  mediaId: string
  pageIndex: number
  xMm: number
  yMm: number
  widthMm: number
  heightMm: number
  caption: string
  createdAt: number
  updatedAt: number
}

/** Um capítulo de livro — texto simples, com autosave e revisões. */
export interface Chapter {
  id: string
  bookId: string
  title: string
  /** Texto do capítulo (texto simples). */
  content: string
  position: number
  createdAt: number
  updatedAt: number
}

/** Uma revisão (snapshot) do texto de um capítulo, com data. */
export interface ChapterRevision {
  id: string
  chapterId: string
  content: string
  wordCount: number
  createdAt: number
}

/* ---------------- fichas de personagem (0.4.1) ---------------- */

/** Tipo de ficha: simples (campos), planilha (grade) ou PDF importado. */
export type CharacterSheetKind = 'simples' | 'planilha' | 'pdf'

/**
 * Tipo de campo da ficha simples (0.4.2) — escolhido na interface de
 * "+ Campo": texto de 1 linha, bloco de notas (texto longo), bolinhas
 * clicáveis (ex.: "Carisma ○○○○○"), número, data, caixa de seleção
 * (sim/não) e lista de opções (seleção única).
 */
export type SheetFieldKind =
  | 'text'
  | 'notes'
  | 'dots'
  | 'number'
  | 'date'
  | 'checkbox'
  | 'select'
  | 'resource'
  | 'uses'
  | 'table'
  | 'calculated'

/** Tipo de coluna do campo de tabela da ficha (0.6.55). */
export type SheetTableColumnKind = 'text' | 'number' | 'checkbox'

/** Uma coluna do campo de tabela: nome e tipo que a pessoa escolhe. */
export interface SheetTableColumn {
  id: string
  label: string
  kind: SheetTableColumnKind
}

/** Uma linha do campo de tabela: valor por id de coluna. */
export interface SheetTableRow {
  id: string
  cells: Record<string, string>
}

/** Um campo da ficha simples: rótulo + valor, como as propriedades de um card. */
export interface SheetField {
  id: string
  label: string
  kind: SheetFieldKind
  value: string
  /** Nº de bolinhas (kind 'dots', 1..10, padrão 5). */
  dots?: number
  /** Opções (kind 'select'). */
  options?: string[]
  /** Máximo do recurso (kind 'resource', 0.6.54): PV, PM, Sanidade… O atual fica em `value`. */
  max?: number
  /** Valor temporário do recurso (kind 'resource'): some por cima do atual e gasta primeiro. */
  temp?: number
  /** Quantidade de caixinhas (kind 'uses', 0.6.54, 1..60). As marcadas (usadas) ficam em `value`. */
  uses?: number
  /** Colunas do campo de tabela (kind 'table', 0.6.55) — perícias, ataques, magias, inventário. */
  columns?: SheetTableColumn[]
  /** Linhas do campo de tabela (kind 'table'), na ordem que a pessoa deixou. */
  rows?: SheetTableRow[]
  /** Conta do campo calculado (kind 'calculated', 0.6.56): "10 + Destreza + Armadura". */
  formula?: string
  /** Dado do botão de rolar (0.6.56): número/calculado rola com o valor de bônus; tabela, por linha. */
  rollDie?: Exclude<DiceKind, 'especial'>
  /** Coluna de bônus da rolagem da tabela (kind 'table'): o número dela soma no dado. */
  rollBonusColumnId?: string
}

/** Uma seção da ficha simples: título + campos. */
export interface SheetSection {
  id: string
  title: string
  fields: SheetField[]
}

/** Dados da ficha simples: seções com campos. */
export interface SimpleSheetData {
  sections: SheetSection[]
}

/**
 * Estilo visual de uma célula da planilha (0.4.2): o que o .xlsx traz e a
 * grade do app mostra — negrito, cor do texto, cor de fundo, alinhamento
 * e bordas finas. Só o que difere do padrão é guardado.
 */
export interface SpreadsheetCellStyle {
  bold?: boolean
  italic?: boolean
  /** Cor do texto, '#RRGGBB'. */
  fontColor?: string
  fontSize?: number
  /** Cor de fundo, '#RRGGBB'. */
  fill?: string
  align?: 'left' | 'center' | 'right'
  valign?: 'top' | 'middle' | 'bottom'
  border?: { top?: boolean; right?: boolean; bottom?: boolean; left?: boolean }
}

/**
 * Dados da ficha em planilha: mapa ref ("A1") -> texto digitado, mais o
 * layout que o .xlsx traz (0.4.2) — mesclagens, larguras de coluna,
 * alturas de linha e estilos por célula. Sem layout, a grade é a de
 * sempre (planilha do card, 0.4.0).
 */
export interface SpreadsheetSheetData {
  cells: Record<string, string>
  /** Mesclagens, ex.: ['B1:D1', 'A2:A3']. */
  merges?: string[]
  /** Larguras de coluna em px (chave = índice 0-based: '0' = coluna A). */
  colWidths?: Record<string, number>
  /** Alturas de linha em px (chave = índice 0-based: '0' = linha 1). */
  rowHeights?: Record<string, number>
  /** Estilos por célula (chave = ref, ex.: 'B1'). */
  styles?: Record<string, SpreadsheetCellStyle>
}

/** Dados da ficha em PDF: valores preenchidos nos campos do formulário. */
export interface PdfSheetData {
  /** Nome do campo no PDF -> valor preenchido (texto ou marcado). */
  fields: Record<string, string | boolean>
}

/** Conteúdo da ficha, conforme o `kind`. */
export type CharacterSheetData = SimpleSheetData | SpreadsheetSheetData | PdfSheetData

/** Uma ficha de personagem do mundo. */
export interface CharacterSheet {
  id: string
  worldId: string
  name: string
  kind: CharacterSheetKind
  /** Modelo usado para criar a ficha (null = ficha livre/importada). */
  templateId: string | null
  /** Card ligado à ficha (opcional) — ex.: o card do personagem. */
  cardId: string | null
  /** Mídia do PDF importado (só kind 'pdf'). */
  fileMediaId: string | null
  data: CharacterSheetData
  createdAt: number
  updatedAt: number
}

export type CharacterSheetInput = {
  name: string
  kind?: CharacterSheetKind
  /** Id de um modelo pré-feito — a ficha já nasce com os campos dele. */
  templateId?: string | null
  cardId?: string | null
  /** Dados iniciais (ex.: células de um .xlsx importado) — sem ele, a ficha nasce vazia ou com o modelo. */
  data?: CharacterSheetData
  /** Idioma da interface na criação (0.6.7): a ficha a partir de modelo já nasce com os rótulos traduzidos. */
  locale?: Locale
}

/** Um modelo pré-feito de ficha (constantes do núcleo, não vão ao banco). */
export interface SheetTemplate {
  id: string
  name: string
  description: string
  kind: 'simples' | 'planilha'
  /** Nomes dos tipos de card que este modelo serve (0.4.2) — ex.: a ficha
   * de Criatura serve para card de Criatura; Personagem e NPC servem para
   * card de Personagem. Sem isso, o modelo serve para qualquer card. */
  cardTypes?: string[]
  data: SimpleSheetData | SpreadsheetSheetData
}

/** Um campo de formulário de um PDF preenchível. */
export interface PdfFormField {
  /** Nome completo do campo no PDF (chave para salvar o valor). */
  name: string
  /** Rótulo curto para mostrar na tela (último pedaço do nome). */
  label: string
  type: 'text' | 'checkbox' | 'dropdown' | 'radio'
  /** Valor atual (texto, ou marcado no checkbox). */
  value: string | boolean
  /** Opções (dropdown e radio). */
  options?: string[]
}

/** Planilha da ficha de um card: mapa ref ("A1") -> texto digitado (valor ou fórmula). */
export interface CardSheet {
  cardId: string
  cells: Record<string, string>
}

/** Um quadro (canvas livre) do mundo. */
export interface Board {
  id: string
  worldId: string
  name: string
  createdAt: number
  updatedAt: number
}

/**
 * Um nó solto no quadro, numa posição livre (0.6.8): um card do mundo, um
 * card em branco (vira texto com dois cliques ou foto ao receber uma
 * imagem), um texto livre ou uma imagem da biblioteca. Só o nó de card
 * tem `cardId`. Desde a 0.6.10 todos os tipos de nó entram nas ligações:
 * card com card é relação de verdade (`BoardEdge`); as demais são
 * ligações do quadro (`BoardNodeEdge`).
 */
export type BoardNodeKind = 'card' | 'blank' | 'text' | 'image'

/** Tamanho inicial de cada nó do quadro, em px do canvas. */
export const BOARD_NODE_DEFAULT_SIZES: Record<BoardNodeKind, { width: number; height: number }> = {
  card: { width: 160, height: 116 },
  blank: { width: 200, height: 100 },
  text: { width: 200, height: 80 },
  image: { width: 220, height: 160 },
}

/** Limites do redimensionar de texto, imagem e card em branco (0.6.11). */
export const BOARD_NODE_SIZE_LIMITS = {
  minWidth: 140,
  maxWidth: 640,
  minHeight: 64,
  maxHeight: 720,
} as const

export interface BoardNode {
  id: string
  boardId: string
  cardId: string | null
  kind: BoardNodeKind
  /** Texto do nó (só `kind: 'text'`). */
  text: string | null
  /** Imagem da biblioteca (só `kind: 'image'`). */
  mediaId: string | null
  /** Posição em px no canvas (infinito, pode ser negativa). */
  x: number
  y: number
  /**
   * Tamanho em px do canvas (0.6.11). Texto, imagem e card em branco
   * podem ser redimensionados arrastando a borda/canto; o card normal
   * mantém o tamanho padrão. No texto, `height` é a altura mínima — o
   * conteúdo pode crescer além dela sem ser cortado.
   */
  width: number
  height: number
}

/**
 * Ligação entre dois cards no quadro — é uma relação DE VERDADE no banco:
 * criar a aresta insere também uma linha em `card_links` (relation
 * 'board'); apagar a aresta remove o link.
 */
export interface BoardEdge {
  id: string
  boardId: string
  sourceCardId: string
  targetCardId: string
  label: string | null
}

/**
 * Ligação do quadro envolvendo um nó que não é card (0.6.10): card em
 * branco, texto ou imagem ligado a qualquer outro nó. Diferente da
 * `BoardEdge` (card com card), ela vive só no quadro — não vira relação
 * em `card_links` nem aparece nos backlinks.
 */
export interface BoardNodeEdge {
  id: string
  boardId: string
  fromNodeId: string
  toNodeId: string
  label: string | null
}

export interface CardLink {
  sourceCardId: string
  targetCardId: string
  relation: string
}

/** Status de salvamento visível na tela — o autosave nunca mente. */
export type SaveStatus = 'idle' | 'dirty' | 'saving' | 'saved' | 'error'

export interface IpcError {
  code: string
  message: string
}

export type IpcResult<T> = { ok: true; data: T } | { ok: false; error: IpcError }

export function isIpcError(value: unknown): value is IpcError {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as IpcError).code === 'string' &&
    typeof (value as IpcError).message === 'string'
  )
}

/* ---------------- metas diárias (0.6.1) ---------------- */

/** Chave de contagem do app — cada meta mede o crescimento de uma delas. */
export type DailyGoalMetric =
  | 'cards'
  | 'personagem'
  | 'lugar'
  | 'magia'
  | 'criatura'
  | 'words'
  | 'pins'
  | 'stamps'
  | 'events'
  | 'quests'
  | 'questsDone'
  | 'sessions'
  | 'pinned'
  | 'maps'
  | 'tagsInUse'
  | 'sheets'
  | 'books'
  | 'chapters'
  | 'boards'
  | 'boardNodes'
  | 'boardEdges'
  | 'media'
  | 'worlds'
  | 'covers'
  | 'paths'

export type DailyGoalCounts = Record<DailyGoalMetric, number>

/** Um dos 30 tipos de meta diária (0.6.1). */
export interface DailyGoalDef {
  id: string
  /** Chaves do dicionário (0.6.7): o texto vem de `goalText(locale, def)`. */
  titleKey: string
  descriptionKey: string
  /** Texto em português (o de sempre) — fica como reserva e para os testes. */
  title: string
  description: string
  metric: DailyGoalMetric
  target: number
  /** Seção do app onde a meta se cumpre — o "Ir para lá" da tela de Metas. */
  section: string
}

/** A meta de hoje, com o progresso medido contra o baseline do dia. */
export interface DailyGoalToday {
  /** Data local (AAAA-MM-DD) — a meta vale até as 00:00. */
  date: string
  goal: DailyGoalDef
  /** Quanto já foi feito hoje (diferença entre agora e o baseline). */
  progress: number
  done: boolean
  completedAt: number | null
  history: DailyGoalHistoryEntry[]
}

/** Um dia do histórico (meta e se foi cumprida) — sem progresso, que só vale no dia. */
export interface DailyGoalHistoryEntry {
  date: string
  goal: DailyGoalDef
  done: boolean
}

/* ---------------- rádio (0.6.1) ---------------- */

/** Uma música do PC guardada no Rádio (só o caminho — o arquivo fica no computador). */
export interface RadioTrack {
  id: string
  name: string
  path: string
  addedAt: number
}

/** Link do YouTube entendido pelo Rádio: playlist inteira ou um vídeo só. */
export type YouTubeParsed = { kind: 'playlist'; listId: string } | { kind: 'video'; videoId: string }

/** Uma playlist (ou vídeo) do YouTube guardada no Rádio. */
export interface YouTubePlaylist {
  id: string
  /** O link colado pelo usuário, como ele colou. */
  url: string
  /** Nome da playlist/vídeo (buscado na página do YouTube quando dá; null = mostra o id). */
  name: string | null
  parsed: YouTubeParsed
}

/** Modo de repetir do Rádio (0.6.12): desligado, a fila toda ou uma faixa. */
export type RadioRepeatMode = 'off' | 'all' | 'one'

/** Tudo que a tela do Rádio precisa numa só chamada. */
export interface RadioState {
  tracks: RadioTrack[]
  /** Playlists/vídeos do YouTube guardados (0.6.2: lista, antes era um só). */
  youtubePlaylists: YouTubePlaylist[]
  /** Volume 0..1 — vale para as músicas do PC e para o YouTube. */
  volume: number
  /** Aleatório ligado (0.6.12) — vale para o PC e para o YouTube. */
  shuffle: boolean
  /** Repetir (0.6.12): desligado, tudo ou uma faixa. */
  repeat: RadioRepeatMode
  lastSource: 'local' | 'youtube' | null
  lastTrackId: string | null
}
