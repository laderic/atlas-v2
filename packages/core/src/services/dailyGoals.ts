import type { SqliteDatabase } from '../db/database'
import type { DailyGoalCounts, DailyGoalDef, DailyGoalHistoryEntry, DailyGoalMetric, DailyGoalToday } from '../types'
import { translate, type Locale } from '../locales'
import { countWords } from './calendar'
import { extractTags } from './content'

/**
 * Metas diárias (0.6.1): todo dia uma meta aleatória diferente para fazer
 * no app, que vale até as 00:00 (meia-noite local) e então vira outra.
 *
 * Como funciona:
 * - A meta do dia é sorteada de forma determinística pela data (hash da
 *   data): a mesma meta o dia todo, mesmo fechando e abrindo o app, e
 *   nunca igual à de ontem. Não há aleatoriedade guardada em lugar nenhum
 *   — a data decide.
 * - O progresso é real: na primeira abertura do dia, o serviço grava um
 *   baseline das contagens do app (cards, palavras escritas, pins...).
 *   O progresso é a diferença entre agora e o baseline — o que já existia
 *   antes do dia começar não conta.
 * - O estado do dia (data, meta, baseline, concluída ou não) vive na
 *   tabela `daily_goals` (migração v11), que entra no backup e no save.
 */

export const DAILY_GOALS: DailyGoalDef[] = [
  { id: 'criar-card-1', titleKey: 'goals.daily.criar-card-1.title', descriptionKey: 'goals.daily.criar-card-1.description', title: 'Crie 1 card', description: 'Dê vida a uma ideia nova: um personagem, um lugar, um objeto — qualquer card vale.', metric: 'cards', target: 1, section: 'cards' },
  { id: 'criar-3-cards', titleKey: 'goals.daily.criar-3-cards.title', descriptionKey: 'goals.daily.criar-3-cards.description', title: 'Crie 3 cards', description: 'Três ideias novas no mundo hoje. Vale qualquer tipo de card.', metric: 'cards', target: 3, section: 'cards' },
  { id: 'criar-personagem', titleKey: 'goals.daily.criar-personagem.title', descriptionKey: 'goals.daily.criar-personagem.description', title: 'Crie 1 card de Personagem', description: 'Um rosto novo para o mundo: crie um card do tipo Personagem.', metric: 'personagem', target: 1, section: 'cards' },
  { id: 'criar-lugar', titleKey: 'goals.daily.criar-lugar.title', descriptionKey: 'goals.daily.criar-lugar.description', title: 'Crie 1 card de Lugar', description: 'Um canto novo no mapa: crie um card do tipo Lugar.', metric: 'lugar', target: 1, section: 'cards' },
  { id: 'criar-magia', titleKey: 'goals.daily.criar-magia.title', descriptionKey: 'goals.daily.criar-magia.description', title: 'Crie 1 card de Magia', description: 'Uma magia, um feitiço ou um poder novo: crie um card do tipo Magia.', metric: 'magia', target: 1, section: 'cards' },
  { id: 'criar-criatura', titleKey: 'goals.daily.criar-criatura.title', descriptionKey: 'goals.daily.criar-criatura.description', title: 'Crie 1 card de Criatura', description: 'Um bicho, um monstro ou uma fera nova: crie um card do tipo Criatura.', metric: 'criatura', target: 1, section: 'cards' },
  { id: 'escrever-100', titleKey: 'goals.daily.escrever-100.title', descriptionKey: 'goals.daily.escrever-100.description', title: 'Escreva 100 palavras num capítulo', description: 'Só 100 palavras — um parágrafo já basta. Abra um capítulo e escreva.', metric: 'words', target: 100, section: 'escrita' },
  { id: 'escrever-300', titleKey: 'goals.daily.escrever-300.title', descriptionKey: 'goals.daily.escrever-300.description', title: 'Escreva 300 palavras num capítulo', description: 'Trezentas palavras de história hoje. Vale em qualquer livro ou capítulo.', metric: 'words', target: 300, section: 'escrita' },
  { id: 'escrever-500', titleKey: 'goals.daily.escrever-500.title', descriptionKey: 'goals.daily.escrever-500.description', title: 'Escreva 500 palavras num capítulo', description: 'Um bom pedaço de capítulo: 500 palavras novas hoje.', metric: 'words', target: 500, section: 'escrita' },
  { id: 'pins-3', titleKey: 'goals.daily.pins-3.title', descriptionKey: 'goals.daily.pins-3.description', title: 'Adicione 3 pins num mapa', description: 'Marque 3 cards no mapa: escolha um mapa e coloque os pins.', metric: 'pins', target: 3, section: 'mapas' },
  { id: 'carimbos-5', titleKey: 'goals.daily.carimbos-5.title', descriptionKey: 'goals.daily.carimbos-5.description', title: 'Coloque 5 carimbos no mapa desenhado', description: 'Cinco montanhas, árvores, vilas — o que o mapa pedir.', metric: 'stamps', target: 5, section: 'mapas' },
  { id: 'carimbos-10', titleKey: 'goals.daily.carimbos-10.title', descriptionKey: 'goals.daily.carimbos-10.description', title: 'Coloque 10 carimbos no mapa desenhado', description: 'Dez carimbos hoje: o mapa vai ficando com cara de mundo.', metric: 'stamps', target: 10, section: 'mapas' },
  { id: 'evento-1', titleKey: 'goals.daily.evento-1.title', descriptionKey: 'goals.daily.evento-1.description', title: 'Crie 1 evento na linha do tempo', description: 'Um acontecimento na história do mundo, com data no calendário de fantasia.', metric: 'events', target: 1, section: 'timeline' },
  { id: 'eventos-2', titleKey: 'goals.daily.eventos-2.title', descriptionKey: 'goals.daily.eventos-2.description', title: 'Crie 2 eventos na linha do tempo', description: 'Dois momentos da história do mundo, com data no calendário.', metric: 'events', target: 2, section: 'timeline' },
  { id: 'quest-1', titleKey: 'goals.daily.quest-1.title', descriptionKey: 'goals.daily.quest-1.description', title: 'Crie 1 quest', description: 'Uma missão nova para a campanha, com título e descrição.', metric: 'quests', target: 1, section: 'mesa:missoes' },
  { id: 'quest-concluir', titleKey: 'goals.daily.quest-concluir.title', descriptionKey: 'goals.daily.quest-concluir.description', title: 'Conclua 1 quest', description: 'Feche um arco: marque uma quest ativa como concluída.', metric: 'questsDone', target: 1, section: 'mesa:missoes' },
  { id: 'sessao-1', titleKey: 'goals.daily.sessao-1.title', descriptionKey: 'goals.daily.sessao-1.description', title: 'Registre 1 sessão de campanha', description: 'Anote o que aconteceu na mesa: registre uma sessão, com resumo.', metric: 'sessions', target: 1, section: 'mesa:missoes' },
  { id: 'fixar-1', titleKey: 'goals.daily.fixar-1.title', descriptionKey: 'goals.daily.fixar-1.description', title: 'Fixe 1 card na home', description: 'Escolha um card importante e fixe com a estrela — ele aparece na home do mundo.', metric: 'pinned', target: 1, section: 'mundos' },
  { id: 'mapa-1', titleKey: 'goals.daily.mapa-1.title', descriptionKey: 'goals.daily.mapa-1.description', title: 'Crie 1 mapa', description: 'Um mapa novo: de imagem ou desenhado em pergaminho.', metric: 'maps', target: 1, section: 'mapas' },
  { id: 'tag-1', titleKey: 'goals.daily.tag-1.title', descriptionKey: 'goals.daily.tag-1.description', title: 'Use 1 tag nova num card', description: 'Marque um card com uma #tag que ainda não existia no mundo.', metric: 'tagsInUse', target: 1, section: 'cards' },
  { id: 'ficha-1', titleKey: 'goals.daily.ficha-1.title', descriptionKey: 'goals.daily.ficha-1.description', title: 'Crie 1 ficha de personagem', description: 'Uma ficha nova: de modelo, ou importada de PDF ou Excel.', metric: 'sheets', target: 1, section: 'mesa:fichas' },
  { id: 'livro-1', titleKey: 'goals.daily.livro-1.title', descriptionKey: 'goals.daily.livro-1.description', title: 'Crie 1 livro', description: 'Comece um livro novo na seção Escrever.', metric: 'books', target: 1, section: 'escrita' },
  { id: 'capitulo-1', titleKey: 'goals.daily.capitulo-1.title', descriptionKey: 'goals.daily.capitulo-1.description', title: 'Crie 1 capítulo', description: 'Um capítulo novo em qualquer livro do mundo.', metric: 'chapters', target: 1, section: 'escrita' },
  { id: 'quadro-1', titleKey: 'goals.daily.quadro-1.title', descriptionKey: 'goals.daily.quadro-1.description', title: 'Crie 1 quadro', description: 'Um quadro novo no canvas livre — para relações, planos ou o que quiser.', metric: 'boards', target: 1, section: 'quadros' },
  { id: 'quadro-cards-2', titleKey: 'goals.daily.quadro-cards-2.title', descriptionKey: 'goals.daily.quadro-cards-2.description', title: 'Coloque 2 cards no quadro', description: 'Arraste 2 cards para o quadro e veja o mundo se ligando.', metric: 'boardNodes', target: 2, section: 'quadros' },
  { id: 'quadro-ligar', titleKey: 'goals.daily.quadro-ligar.title', descriptionKey: 'goals.daily.quadro-ligar.description', title: 'Ligue 2 cards no quadro', description: 'Uma ligação de verdade entre dois cards no quadro.', metric: 'boardEdges', target: 1, section: 'quadros' },
  { id: 'midia-1', titleKey: 'goals.daily.midia-1.title', descriptionKey: 'goals.daily.midia-1.description', title: 'Adicione 1 imagem à biblioteca', description: 'Uma imagem nova na biblioteca de mídia do mundo.', metric: 'media', target: 1, section: 'biblioteca' },
  { id: 'mundo-1', titleKey: 'goals.daily.mundo-1.title', descriptionKey: 'goals.daily.mundo-1.description', title: 'Crie 1 mundo', description: 'Um mundo novinho em folha — toda saga começa num primeiro mundo.', metric: 'worlds', target: 1, section: 'mundos' },
  { id: 'capa-1', titleKey: 'goals.daily.capa-1.title', descriptionKey: 'goals.daily.capa-1.description', title: 'Coloque capa em 1 card', description: 'Escolha um card sem capa e envie uma imagem para ele.', metric: 'covers', target: 1, section: 'cards' },
  { id: 'caminho-1', titleKey: 'goals.daily.caminho-1.title', descriptionKey: 'goals.daily.caminho-1.description', title: 'Desenhe 1 caminho no mapa', description: 'Uma trilha, uma estrada ou um rio no mapa, com a ferramenta Caminho.', metric: 'paths', target: 1, section: 'mapas' },
]

const METRIC_KEYS: DailyGoalMetric[] = [
  'cards', 'personagem', 'lugar', 'magia', 'criatura', 'words', 'pins', 'stamps', 'events', 'quests', 'questsDone', 'sessions', 'pinned', 'maps', 'tagsInUse', 'sheets', 'books', 'chapters', 'boards', 'boardNodes', 'boardEdges', 'media', 'worlds', 'covers', 'paths',
]

export function goalById(id: string): DailyGoalDef {
  return DAILY_GOALS.find((g) => g.id === id) ?? DAILY_GOALS[0]
}

/**
 * Título e descrição da meta no idioma (0.6.7): o texto vem do
 * dicionário pelas chaves da definição — nunca do `title`/`description`
 * gravados, que ficam em português.
 */
export function goalText(locale: Locale, def: DailyGoalDef): { title: string; description: string } {
  return {
    title: translate(locale, def.titleKey),
    description: translate(locale, def.descriptionKey),
  }
}

/** Data local no formato AAAA-MM-DD (a meta vira à meia-noite local). */
export function localDateString(date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`
}

/**
 * Sorteio determinístico da meta pela data (hash FNV-1a da data, módulo
 * 30): a mesma data sempre sorteia a mesma meta, em qualquer abertura.
 * Nunca repete a meta de ontem — se o hash cair no mesmo índice, anda
 * um (o `prevIndex` é o índice da meta do dia anterior, quando existe).
 */
export function pickGoalIndex(dateStr: string, prevIndex: number | null = null): number {
  let hash = 0x811c9dc5
  for (let i = 0; i < dateStr.length; i++) {
    hash ^= dateStr.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  let index = hash % DAILY_GOALS.length
  if (prevIndex !== null && index === prevIndex) index = (index + 1) % DAILY_GOALS.length
  return index
}

function tableExists(db: SqliteDatabase, name: string): boolean {
  try {
    return (db.prepare(`SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = ?`).get(name) as { n: number }).n > 0
  } catch {
    return false
  }
}

function safeCount(db: SqliteDatabase, sql: string, ...params: unknown[]): number {
  try {
    return (db.prepare(sql).get(...params) as { n: number }).n
  } catch {
    return 0
  }
}

/**
 * As contagens do app agora — o baseline do dia é um retrato disto, e o
 * progresso é a diferença. Tudo é global (todos os mundos): a meta é do
 * app, não de um mundo só.
 */
export function computeCounts(db: SqliteDatabase): DailyGoalCounts {
  const counts = Object.fromEntries(METRIC_KEYS.map((k) => [k, 0])) as DailyGoalCounts
  if (!tableExists(db, 'worlds')) return counts
  counts.worlds = safeCount(db, `SELECT COUNT(*) AS n FROM worlds`)
  counts.cards = safeCount(db, `SELECT COUNT(*) AS n FROM cards`)
  counts.personagem = safeCount(db, `SELECT COUNT(*) AS n FROM cards c JOIN card_types t ON t.id = c.type_id WHERE t.name = 'Personagem'`)
  counts.lugar = safeCount(db, `SELECT COUNT(*) AS n FROM cards c JOIN card_types t ON t.id = c.type_id WHERE t.name = 'Lugar'`)
  counts.magia = safeCount(db, `SELECT COUNT(*) AS n FROM cards c JOIN card_types t ON t.id = c.type_id WHERE t.name = 'Magia'`)
  counts.criatura = safeCount(db, `SELECT COUNT(*) AS n FROM cards c JOIN card_types t ON t.id = c.type_id WHERE t.name = 'Criatura'`)
  counts.pins = safeCount(db, `SELECT COUNT(*) AS n FROM map_pins`)
  counts.stamps = safeCount(db, `SELECT COUNT(*) AS n FROM map_stamps`)
  counts.events = safeCount(db, `SELECT COUNT(*) AS n FROM timeline_events`)
  counts.quests = safeCount(db, `SELECT COUNT(*) AS n FROM quests`)
  counts.questsDone = safeCount(db, `SELECT COUNT(*) AS n FROM quests WHERE status = 'concluída'`)
  counts.sessions = safeCount(db, `SELECT COUNT(*) AS n FROM sessions`)
  counts.pinned = safeCount(db, `SELECT COUNT(*) AS n FROM cards WHERE pinned = 1`)
  counts.maps = safeCount(db, `SELECT COUNT(*) AS n FROM maps`)
  counts.sheets = safeCount(db, `SELECT COUNT(*) AS n FROM character_sheets`)
  counts.books = safeCount(db, `SELECT COUNT(*) AS n FROM books`)
  counts.chapters = safeCount(db, `SELECT COUNT(*) AS n FROM chapters`)
  counts.boards = safeCount(db, `SELECT COUNT(*) AS n FROM boards`)
  // A meta "Coloque 2 cards no quadro" conta só nós de card — texto,
  // imagem e card em branco são anotações, não cards (0.6.8).
  counts.boardNodes = safeCount(db, `SELECT COUNT(*) AS n FROM board_nodes WHERE kind = 'card'`)
  counts.boardEdges = safeCount(db, `SELECT COUNT(*) AS n FROM board_edges`)
  counts.media = safeCount(db, `SELECT COUNT(*) AS n FROM media`)
  counts.covers = safeCount(db, `SELECT COUNT(*) AS n FROM cards WHERE cover_media_id IS NOT NULL`)
  counts.paths = safeCount(db, `SELECT COUNT(*) AS n FROM map_paths`)
  // Palavras escritas: soma das palavras de todos os capítulos.
  try {
    const rows = db.prepare(`SELECT content FROM chapters`).all() as { content: string }[]
    counts.words = rows.reduce((sum, r) => sum + countWords(typeof r.content === 'string' ? r.content : ''), 0)
  } catch {
    counts.words = 0
  }
  // Tags em uso: nomes distintos de #tag nos conteúdos dos cards.
  try {
    const rows = db.prepare(`SELECT content FROM cards`).all() as { content: string }[]
    const tags = new Set<string>()
    for (const row of rows) {
      try {
        const content = JSON.parse(row.content) as Record<string, unknown>
        for (const tag of extractTags(content)) tags.add(tag)
      } catch {
        // Conteúdo que não é JSON válido não tem tag.
      }
    }
    counts.tagsInUse = tags.size
  } catch {
    counts.tagsInUse = 0
  }
  return counts
}

interface DailyGoalRow {
  date: string
  goal_id: string
  baseline: string
  completed: number
  completed_at: number | null
}

function parseBaseline(raw: string): DailyGoalCounts {
  try {
    const parsed = JSON.parse(raw) as Partial<DailyGoalCounts>
    const counts = Object.fromEntries(METRIC_KEYS.map((k) => [k, 0])) as DailyGoalCounts
    for (const k of METRIC_KEYS) {
      const v = parsed[k]
      if (typeof v === 'number' && Number.isFinite(v)) counts[k] = v
    }
    return counts
  } catch {
    return Object.fromEntries(METRIC_KEYS.map((k) => [k, 0])) as DailyGoalCounts
  }
}

function readRow(db: SqliteDatabase, date: string): DailyGoalRow | null {
  if (!tableExists(db, 'daily_goals')) return null
  try {
    return (db.prepare(`SELECT date, goal_id, baseline, completed, completed_at FROM daily_goals WHERE date = ?`).get(date) as DailyGoalRow | undefined) ?? null
  } catch {
    return null
  }
}

/**
 * Garante a linha do dia (cria com o baseline de agora quando é a
 * primeira abertura do dia) e devolve a meta com o progresso medido.
 * Chamar de novo no mesmo dia não recria o baseline — o progresso
 * continua valendo desde o começo do dia.
 */
export function getTodayGoal(db: SqliteDatabase, todayStr = localDateString()): DailyGoalToday {
  let row = readRow(db, todayStr)
  if (!row) {
    // Meta de ontem (para não repetir): a linha do dia anterior, se existir.
    const prev = readRow(db, previousDateString(todayStr))
    const prevIndex = prev ? DAILY_GOALS.findIndex((g) => g.id === prev.goal_id) : null
    const goal = DAILY_GOALS[pickGoalIndex(todayStr, prevIndex !== null && prevIndex >= 0 ? prevIndex : null)]
    const baseline = computeCounts(db)
    try {
      db.prepare(`INSERT INTO daily_goals (date, goal_id, baseline, completed, completed_at) VALUES (?, ?, ?, 0, NULL)`).run(todayStr, goal.id, JSON.stringify(baseline))
    } catch {
      // Concorrência improvável (duas aberturas no mesmo instante): relê.
    }
    row = readRow(db, todayStr) ?? { date: todayStr, goal_id: goal.id, baseline: JSON.stringify(baseline), completed: 0, completed_at: null }
  }
  const goal = goalById(row.goal_id)
  const baseline = parseBaseline(row.baseline)
  const current = computeCounts(db)
  const progress = Math.max(0, current[goal.metric] - baseline[goal.metric])
  const done = progress >= goal.target
  if (done && !row.completed) {
    try {
      db.prepare(`UPDATE daily_goals SET completed = 1, completed_at = ? WHERE date = ?`).run(Date.now(), todayStr)
      row = { ...row, completed: 1, completed_at: Date.now() }
    } catch {
      // Se a gravação falhar, a meta continua valendo como concluída
      // nesta leitura — na próxima abertura o progresso mede de novo.
    }
  }
  return {
    date: todayStr,
    goal,
    progress: Math.min(progress, goal.target),
    done,
    completedAt: row.completed ? row.completed_at : null,
    history: listGoalHistory(db, todayStr),
  }
}

/** O dia anterior a uma data AAAA-MM-DD (calendário local). */
export function previousDateString(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number)
  const date = new Date(y, m - 1, d)
  date.setDate(date.getDate() - 1)
  return localDateString(date)
}

/** Histórico simples dos últimos 7 dias (meta e se foi cumprida). */
export function listGoalHistory(db: SqliteDatabase, todayStr = localDateString()): DailyGoalHistoryEntry[] {
  if (!tableExists(db, 'daily_goals')) return []
  try {
    const rows = db.prepare(`SELECT date, goal_id, completed FROM daily_goals WHERE date <= ? ORDER BY date DESC LIMIT 7`).all(todayStr) as { date: string; goal_id: string; completed: number }[]
    return rows.map((r) => ({ date: r.date, goal: goalById(r.goal_id), done: r.completed === 1 }))
  } catch {
    return []
  }
}
