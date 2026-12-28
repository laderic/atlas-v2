/**
 * Segredos e modo jogador (0.6.28).
 *
 * Dois níveis de segredo, como nos concorrentes (LegendKeeper, Kanka,
 * World Anvil):
 *
 * - **Card secreto** (`cards.secret = 1`): o card inteiro some no modo
 *   jogador e na cópia exportada para os jogadores.
 * - **Trecho secreto** dentro do texto: o que está entre `||` e `||`
 *   (ex.: `O ferreiro é gentil. ||Ele é o vilão.||`) some no modo
 *   jogador, e o resto do card continua aparecendo. A marcação é
 *   aplicada por um botão no editor (envolve a seleção) e fica visível
 *   editando — nada de sintaxe escondida para decorar. Vale também em
 *   propriedades de texto e, por segurança, em qualquer texto do mundo
 *   (evento, quest, capítulo…): onde houver `||…||`, o modo jogador e
 *   a exportação filtrada removem o trecho.
 *
 * Este módulo é puro (sem banco, sem Node): as leituras do núcleo e a
 * exportação filtrada usam estas funções para NUNCA devolver segredo
 * quando o modo jogador está ligado. A regra de ouro: filtrar na
 * origem (núcleo/main), não só esconder na tela — busca, menções,
 * quadro, pins e exportações passam pelo mesmo filtro.
 */
import type { Card, CardContent } from '../types'
import { docText, stripSecretContent } from './content'
import { stripTextFormat } from './textFormat'

export { stripSecretContent }

/** Opções de leitura: com `playerMode`, segredos não saem daqui. */
export interface PlayerViewOptions {
  playerMode?: boolean
}

/** `true` quando o texto tem algum trecho secreto marcado. */
export function hasSecretText(text: string): boolean {
  return text.includes('||')
}

/**
 * Remove os trechos secretos de um texto puro: `a ||b|| c` vira `a  c`
 * (espaços duplicados e linhas que ficaram vazias são limpos nas
 * bordas, sem reescrever o resto). Um `||` sem fechamento remove até o
 * fim do texto — na dúvida, esconde (o mestre vê a marcação aberta no
 * editor e fecha; o jogador nunca vê o que ficou aberto).
 */
export function stripSecretText(text: string): string {
  if (!text.includes('||')) return text
  let out = ''
  let rest = text
  for (;;) {
    const open = rest.indexOf('||')
    if (open === -1) {
      out += rest
      break
    }
    out += rest.slice(0, open)
    const close = rest.indexOf('||', open + 2)
    if (close === -1) break // aberto até o fim: some tudo daqui em diante
    rest = rest.slice(close + 2)
  }
  return out
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/**
 * Resumo curto do card para o cartãozinho da menção (0.6.31): as
 * primeiras linhas do texto, SEM trecho secreto em nenhum modo — o
 * cartão é uma espiada rápida ao passar o mouse, e segredo não vaza
 * numa espiada (no modo jogador o texto já chega limpo do main, e
 * aqui a limpeza é a segunda trava). Menções viram o nome puro, sem
 * o `@`, para ler como frase.
 */
export function mentionSummaryText(
  content: CardContent | null | undefined,
  maxLength = 220,
): string {
  const clean = stripTextFormat(stripSecretText(docText(content)))
    .replace(/@(?=\S)/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (clean.length <= maxLength) return clean
  const cut = clean.slice(0, maxLength)
  const lastSpace = cut.lastIndexOf(' ')
  return `${(lastSpace > maxLength * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`
}

/** Remove trechos secretos de qualquer valor (strings, listas, objetos). */export function stripSecretValue<T>(value: T): T {
  if (typeof value === 'string') return stripSecretText(value) as T
  if (Array.isArray(value)) return value.map((v) => stripSecretValue(v)) as T
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = stripSecretValue(v)
    }
    return out as T
  }
  return value
}

/**
 * A versão do card que o jogador pode ver: `null` se o card é secreto;
 * senão uma cópia sem trechos secretos, sem menção a card secreto e
 * sem propriedade apontando para card secreto (inventário, campo de
 * card). O card original não é tocado.
 */
export function playerCard(card: Card, secretCardIds: ReadonlySet<string>): Card | null {
  if (card.secret) return null
  const properties: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(card.properties)) {
    if (typeof value === 'string' && secretCardIds.has(value)) continue
    if (Array.isArray(value)) {
      properties[key] = stripSecretValue(value.filter((v) => !(typeof v === 'string' && secretCardIds.has(v))))
    } else {
      properties[key] = stripSecretValue(value)
    }
  }
  return {
    ...card,
    title: stripSecretText(card.title),
    // Apelidos (0.6.48): card secreto já saiu inteiro acima; apelido
    // com trecho secreto `||…||` é limpo aqui, na origem — o que
    // sobra vazio some da lista. É esta lista limpa que alimenta a
    // busca, a sugestão do `@` e a ligação automática do jogador.
    aliases: (card.aliases ?? [])
      .map((alias) => stripSecretText(alias).trim())
      .filter(Boolean),
    content: stripSecretContent(card.content, secretCardIds),
    properties,
  }
}

/** Filtra e limpa uma lista de cards para o modo jogador. */
export function playerCards(cards: Card[], secretCardIds: ReadonlySet<string>): Card[] {
  const out: Card[] = []
  for (const card of cards) {
    const clean = playerCard(card, secretCardIds)
    if (clean) out.push(clean)
  }
  return out
}

/**
 * Remove menções `@Título` a cards secretos de um texto puro
 * (capítulo, 0.6.31): no documento do card a menção é um nó e sai
 * inteira; no capítulo ela é texto, e o nome do segredo não pode
 * ficar aparecendo no modo jogador nem na cópia exportada. Texto
 * livre citando o nome sem o `@` continua sendo responsabilidade de
 * quem escreve (marcar com `||…||`), como desde a 0.6.28.
 */
export function stripSecretMentions(text: string, secretTitles: readonly string[]): string {
  let out = text
  for (const title of [...secretTitles].filter(Boolean).sort((a, b) => b.length - a.length)) {
    out = out.split(`@${title}`).join('')
  }
  return out.replace(/[ \t]{2,}/g, ' ').replace(/[ \t]+([.,;:!?])/g, '$1')
}

import type { SqliteDatabase } from '../db/database'

/** Ids dos cards secretos de um mundo (ou de todos, sem `worldId`). */
export function secretCardIds(db: SqliteDatabase, worldId?: string): Set<string> {
  // Banco aberto por fora da abertura normal pode não ter a coluna
  // ainda (antes da v22): sem coluna, nenhum card é secreto.
  const cols = db.pragma('table_info(cards)') as { name: string }[]
  if (!cols.some((c) => c.name === 'secret')) return new Set()
  const rows = (
    worldId
      ? db.prepare(`SELECT id FROM cards WHERE world_id = ? AND secret = 1`).all(worldId)
      : db.prepare(`SELECT id FROM cards WHERE secret = 1`).all()
  ) as { id: string }[]
  return new Set(rows.map((r) => String(r.id)))
}

/**
 * Títulos E apelidos dos cards secretos de um mundo (para limpar
 * `@Título`/`@apelido` de texto puro — apelido de card secreto é
 * segredo igual ao título, 0.6.48).
 */
export function secretCardTitles(db: SqliteDatabase, worldId: string): string[] {
  const cols = db.pragma('table_info(cards)') as { name: string }[]
  if (!cols.some((c) => c.name === 'secret')) return []
  const hasAliases = cols.some((c) => c.name === 'aliases')
  const rows = db
    .prepare(`SELECT title${hasAliases ? ', aliases' : ''} FROM cards WHERE world_id = ? AND secret = 1`)
    .all(worldId) as { title: string; aliases?: string }[]
  const out: string[] = []
  for (const r of rows) {
    if (r.title) out.push(String(r.title))
    if (hasAliases && typeof r.aliases === 'string') {
      try {
        const parsed = JSON.parse(r.aliases) as unknown
        if (Array.isArray(parsed)) {
          for (const alias of parsed) if (typeof alias === 'string' && alias) out.push(alias)
        }
      } catch {
        // JSON quebrado: o título já entrou; apelido ilegível não vaza.
      }
    }
  }
  return out
}

/**
 * Ids de mídia que o jogador pode ver num mundo: só as referenciadas
 * por algo público (capa do mundo, capa de card não-secreto, fundo de
 * mapa, imagem no quadro, capa/imagem de livro, PDF de ficha não
 * ligada a card secreto, documento). Mídia solta na biblioteca ou só
 * usada por card secreto fica fora — a arte do vilão secreto não pode
 * aparecer na Biblioteca no modo jogador nem ir na cópia exportada.
 */
export function playerMediaIds(db: SqliteDatabase, worldId: string): Set<string> {
  const ids = new Set<string>()
  const tableExists = (name: string) =>
    (db.prepare(`SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = ?`).get(name) as { n: number }).n > 0
  const add = (sql: string, ...params: unknown[]) => {
    for (const row of db.prepare(sql).all(...params) as Record<string, unknown>[]) {
      const value = Object.values(row)[0]
      if (typeof value === 'string' && value) ids.add(value)
    }
  }
  const secretIds = secretCardIds(db, worldId)
  add(`SELECT cover_media_id FROM worlds WHERE id = ?`, worldId)
  const cardCols = (db.pragma('table_info(cards)') as { name: string }[]).map((c) => c.name)
  add(
    `SELECT cover_media_id FROM cards WHERE world_id = ?${cardCols.includes('secret') ? ' AND secret = 0' : ''}`,
    worldId,
  )
  if (tableExists('maps')) add(`SELECT background_media_id FROM maps WHERE world_id = ?`, worldId)
  if (tableExists('boards') && tableExists('board_nodes')) {
    add(
      `SELECT n.media_id FROM board_nodes n JOIN boards b ON b.id = n.board_id
       WHERE b.world_id = ? AND n.kind = 'image'`,
      worldId,
    )
  }
  if (tableExists('books')) {
    const cols = (db.pragma('table_info(books)') as { name: string }[]).map((c) => c.name)
    if (cols.includes('cover_media_id')) add(`SELECT cover_media_id FROM books WHERE world_id = ?`, worldId)
    if (cols.includes('back_media_id')) add(`SELECT back_media_id FROM books WHERE world_id = ?`, worldId)
    if (tableExists('chapter_images') && tableExists('chapters')) {
      add(
        `SELECT ci.media_id FROM chapter_images ci
         JOIN chapters ch ON ch.id = ci.chapter_id
         JOIN books b ON b.id = ch.book_id
         WHERE b.world_id = ?`,
        worldId,
      )
    }
  }
  if (tableExists('character_sheets')) {
    const rows = db
      .prepare(`SELECT file_media_id, card_id FROM character_sheets WHERE world_id = ?`)
      .all(worldId) as { file_media_id: string | null; card_id: string | null }[]
    for (const row of rows) {
      if (row.file_media_id && !(row.card_id && secretIds.has(row.card_id))) ids.add(row.file_media_id)
    }
  }
  if (tableExists('documents')) add(`SELECT media_id FROM documents WHERE world_id = ?`, worldId)
  // Bloco de imagem da caixa da Wiki (0.6.29): só o de card público —
  // a imagem do bloco de um card secreto continua escondida.
  if (tableExists('wiki_blocks')) {
    add(
      `SELECT b.media_id FROM wiki_blocks b JOIN cards c ON c.id = b.card_id
       WHERE c.world_id = ?${cardCols.includes('secret') ? ' AND c.secret = 0' : ''} AND b.media_id IS NOT NULL`,
      worldId,
    )
  }
  // Símbolo de palavra do dicionário (0.6.42): só o de Idioma público.
  if (tableExists('language_words')) {
    const wordCols = (db.pragma('table_info(language_words)') as { name: string }[]).map((c) => c.name)
    if (wordCols.includes('symbol_media_id')) {
      add(
        `SELECT w.symbol_media_id FROM language_words w
         WHERE w.world_id = ? AND w.symbol_media_id IS NOT NULL
           AND (w.card_id IS NULL OR w.card_id NOT IN (SELECT id FROM cards WHERE world_id = ?${cardCols.includes('secret') ? ' AND secret = 1' : ' AND 0'}))`,
        worldId,
        worldId,
      )
    }
  }
  // Capa de evento da linha do tempo (0.6.65, item 20): a de evento
  // público aparece no modo jogador — igual à cópia exportada, que
  // já levava a capa. Evento ligado a card secreto continua sem capa.
  if (tableExists('timeline_events')) {
    const eventCols = (db.pragma('table_info(timeline_events)') as { name: string }[]).map((c) => c.name)
    if (eventCols.includes('cover_media_id')) {
      add(
        `SELECT cover_media_id FROM timeline_events
         WHERE world_id = ? AND cover_media_id IS NOT NULL
           AND (card_id IS NULL OR card_id NOT IN (SELECT id FROM cards WHERE world_id = ?${cardCols.includes('secret') ? ' AND secret = 1' : ' AND 0'}))`,
        worldId,
        worldId,
      )
    }
  }
  // Símbolo de letra do alfabeto próprio (0.6.39): só o de Idioma público.
  if (tableExists('language_letters')) {
    add(
      `SELECT l.media_id FROM language_letters l
       WHERE l.world_id = ? AND l.media_id IS NOT NULL
         AND (l.card_id IS NULL OR l.card_id NOT IN (SELECT id FROM cards WHERE world_id = ?${cardCols.includes('secret') ? ' AND secret = 1' : ' AND 0'}))`,
      worldId,
      worldId,
    )
  }
  return ids
}
