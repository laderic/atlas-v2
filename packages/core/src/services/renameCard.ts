/**
 * Renomear card atualizando as menções (1.0.32, ideia da análise de
 * concorrentes do X — SAGALITH/FleshNote): trocar o título de um card
 * reescreve onde o nome aparece no mundo, com prévia e confirmação:
 *
 * - nós de menção (`@Nome`, attrs.id = este card) ganham o rótulo novo
 *   em qualquer card do mundo — é ligação por id, nunca ambígua;
 * - o nome escrito como texto comum (palavra/frase inteira, caixa
 *   ignorada, acento respeitado) vira o nome novo nos textos de card,
 *   nos capítulos dos livros do mundo e nos blocos da Wiki;
 * - se outro card tem o mesmo nome/apelido, o texto comum é ambíguo e
 *   NÃO é mexido (só as menções por id) — a prévia avisa;
 * - o nome antigo vira apelido do card (busca e @ continuam achando),
 *   a menos que colida com nome/apelido de outro card;
 * - desfazer: o resultado carrega o retrato anterior de tudo que
 *   mudou e `undoRenameCard` volta exatamente ao que era.
 *
 * Tudo numa transação; índice de busca e links acompanham (updateCard
 * para os cards, SQL direto + revisão para capítulos alterados).
 * Modo jogador: os canais são recusados no main — renomear é do
 * mestre, e a prévia nem mostra contagem de segredo para jogador.
 */
import type { SqliteDatabase } from '../db/database'
import { parseJson } from '../parseJson'
import type { Card, CardContent } from '../types'
import { cleanAliases, foldAutoLinkText } from './autoLink'
import { asDoc, type TiptapNode } from './content'
import { getCard, updateCard } from './store'

export interface RenamePlace {
  kind: 'card' | 'chapter' | 'wiki'
  id: string
  title: string
  count: number
}

export interface RenamePreview {
  cardId: string
  oldTitle: string
  newTitle: string
  /** Menções @Nome (nós por id + @nome em texto de capítulo). */
  mentionCount: number
  /** Nome escrito como texto comum (card + capítulo + Wiki). */
  textCount: number
  /** Quantos lugares (cards/capítulos/blocos) mudam, sem contar o título. */
  placeCount: number
  places: RenamePlace[]
  /** Outro card tem o mesmo nome/apelido: texto comum fica como está. */
  ambiguous: boolean
  /** O nome antigo vai ficar como apelido. */
  keepOldAsAlias: boolean
}

export interface RenameUndo {
  cardId: string
  title: string
  aliases: string[]
  cards: { id: string; content: CardContent }[]
  chapters: { id: string; content: string }[]
  wikiBlocks: { id: string; label: string; text: string }[]
}

export interface RenameResult {
  card: Card
  preview: RenamePreview
  undo: RenameUndo
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * Regex da frase inteira: não casa dentro de outra palavra (letra,
 * número ou _ colados antes/depois bloqueiam). Caixa ignorada, acento
 * respeitado — reescrever "Hildó" ao renomear "Hildo" mudaria o que a
 * pessoa escreveu de propósito; só o nome como ele é acompanha.
 */
function phraseRegex(title: string): RegExp {
  return new RegExp(`(?<![\\p{L}\\p{N}_])${escapeRegExp(title)}(?![\\p{L}\\p{N}_])`, 'giu')
}

/** Troca o nome no texto comum; devolve texto novo e quantas trocas. */
export function renameInText(
  text: string,
  oldTitle: string,
  newTitle: string,
): { text: string; count: number; mentions: number } {
  let mentions = 0
  let count = 0
  const next = text.replace(phraseRegex(oldTitle), (match, ...rest) => {
    const offset = rest[rest.length - 2] as number
    count++
    if (offset > 0 && text[offset - 1] === '@') mentions++
    return newTitle
  })
  return { text: next, count, mentions }
}

interface DocChange {
  content: CardContent
  mentions: number
  textCount: number
}

/** Reescreve um documento de card: rótulo das menções + nome no texto. */
function renameInDoc(
  content: CardContent,
  cardId: string,
  oldTitle: string,
  newTitle: string,
  plainText: boolean,
): DocChange {
  let mentions = 0
  let textCount = 0
  const walk = (node: TiptapNode): TiptapNode => {
    if (node.type === 'mention' && node.attrs?.id === cardId) {
      if (String(node.attrs.label ?? '') !== newTitle) mentions++
      return { ...node, attrs: { ...node.attrs, label: newTitle } }
    }
    if (node.type === 'text' && typeof node.text === 'string' && plainText) {
      const changed = renameInText(node.text, oldTitle, newTitle)
      textCount += changed.count - changed.mentions
      mentions += changed.mentions
      return { ...node, text: changed.text }
    }
    if (node.content) return { ...node, content: node.content.map(walk) }
    return node
  }
  return { content: walk(asDoc(content)) as CardContent, mentions, textCount }
}

interface WorldCardRow {
  id: string
  title: string
  aliases: string
  content: string
}

function loadPlan(db: SqliteDatabase, cardId: string, rawNewTitle: string) {
  const card = getCard(db, cardId)
  if (!card) throw new Error('card-not-found')
  const newTitle = rawNewTitle.trim().replace(/\s+/g, ' ')
  if (!newTitle) throw new Error('card-title-required')
  const oldTitle = card.title
  const rows = db
    .prepare(`SELECT id, title, aliases, content FROM cards WHERE world_id = ?`)
    .all(card.worldId) as WorldCardRow[]
  const foldedOld = foldAutoLinkText(oldTitle)
  const ambiguous = rows.some(
    (row) =>
      row.id !== cardId &&
      (foldAutoLinkText(row.title) === foldedOld ||
        cleanAliases(parseJson<string[]>(row.aliases, [])).some(
          (alias) => foldAutoLinkText(alias) === foldedOld,
        )),
  )
  const keepOldAsAlias =
    foldAutoLinkText(newTitle) !== foldedOld &&
    !rows.some(
      (row) =>
        row.id !== cardId &&
        (foldAutoLinkText(row.title) === foldedOld ||
          cleanAliases(parseJson<string[]>(row.aliases, [])).some(
            (alias) => foldAutoLinkText(alias) === foldedOld,
          )),
    )

  const places: RenamePlace[] = []
  let mentionCount = 0
  let textCount = 0
  const cardChanges: { id: string; title: string; before: CardContent; after: CardContent }[] = []
  for (const row of rows) {
    const before = parseJson<CardContent>(row.content, {})
    const changed = renameInDoc(before, cardId, oldTitle, newTitle, !ambiguous)
    if (changed.mentions + changed.textCount === 0) continue
    mentionCount += changed.mentions
    textCount += changed.textCount
    cardChanges.push({ id: row.id, title: row.title, before, after: changed.content })
    places.push({ kind: 'card', id: row.id, title: row.title, count: changed.mentions + changed.textCount })
  }

  const chapterChanges: { id: string; title: string; before: string; after: string }[] = []
  if (!ambiguous) {
    const chapters = db
      .prepare(
        `SELECT ch.id, ch.title, ch.content FROM chapters ch
         JOIN books b ON b.id = ch.book_id WHERE b.world_id = ?`,
      )
      .all(card.worldId) as { id: string; title: string; content: string }[]
    for (const chapter of chapters) {
      const changed = renameInText(chapter.content, oldTitle, newTitle)
      if (changed.count === 0) continue
      mentionCount += changed.mentions
      textCount += changed.count - changed.mentions
      chapterChanges.push({ id: chapter.id, title: chapter.title, before: chapter.content, after: changed.text })
      places.push({ kind: 'chapter', id: chapter.id, title: chapter.title, count: changed.count })
    }
  }

  const wikiChanges: { id: string; title: string; beforeLabel: string; beforeText: string; afterLabel: string; afterText: string }[] = []
  const hasWiki = db
    .prepare(`SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'wiki_blocks'`)
    .get() as { n: number }
  if (!ambiguous && hasWiki.n > 0) {
    const blocks = db
      .prepare(
        `SELECT wb.id, wb.label, wb.text, c.title AS card_title FROM wiki_blocks wb
         JOIN cards c ON c.id = wb.card_id WHERE c.world_id = ?`,
      )
      .all(card.worldId) as { id: string; label: string; text: string; card_title: string }[]
    for (const block of blocks) {
      const label = renameInText(block.label, oldTitle, newTitle)
      const text = renameInText(block.text, oldTitle, newTitle)
      const count = label.count + text.count
      if (count === 0) continue
      mentionCount += label.mentions + text.mentions
      textCount += count - label.mentions - text.mentions
      wikiChanges.push({
        id: block.id,
        title: block.card_title,
        beforeLabel: block.label,
        beforeText: block.text,
        afterLabel: label.text,
        afterText: text.text,
      })
      places.push({ kind: 'wiki', id: block.id, title: block.card_title, count })
    }
  }

  const preview: RenamePreview = {
    cardId,
    oldTitle,
    newTitle,
    mentionCount,
    textCount,
    placeCount: places.length,
    places,
    ambiguous,
    keepOldAsAlias,
  }
  return { card, preview, cardChanges, chapterChanges, wikiChanges }
}

/** Prévia do renomear: quantos lugares mudam, sem mudar nada. */
export function previewRenameCard(db: SqliteDatabase, cardId: string, newTitle: string): RenamePreview {
  return loadPlan(db, cardId, newTitle).preview
}

/**
 * Aplica o renomear: título, apelido antigo guardado, menções e nome
 * nos textos — tudo junto. Devolve o retrato para desfazer.
 */
export function renameCard(db: SqliteDatabase, cardId: string, rawNewTitle: string): RenameResult {
  const plan = loadPlan(db, cardId, rawNewTitle)
  const { card, preview } = plan
  const undo: RenameUndo = {
    cardId,
    title: card.title,
    aliases: card.aliases,
    cards: plan.cardChanges.map((c) => ({ id: c.id, content: c.before })),
    chapters: plan.chapterChanges.map((c) => ({ id: c.id, content: c.before })),
    wikiBlocks: plan.wikiChanges.map((w) => ({ id: w.id, label: w.beforeLabel, text: w.beforeText })),
  }
  const aliases = preview.keepOldAsAlias
    ? cleanAliases([...card.aliases, preview.oldTitle])
    : cleanAliases(card.aliases.filter((a) => foldAutoLinkText(a) !== foldAutoLinkText(preview.newTitle)))

  let renamed = card
  db.transaction(() => {
    for (const change of plan.cardChanges) {
      if (change.id === cardId) continue
      updateCard(db, change.id, { content: change.after })
    }
    const ownChange = plan.cardChanges.find((c) => c.id === cardId)
    renamed = updateCard(db, cardId, {
      title: preview.newTitle,
      aliases,
      ...(ownChange ? { content: ownChange.after } : {}),
    })
    const updateChapter = db.prepare(`UPDATE chapters SET content = ?, updated_at = ? WHERE id = ?`)
    for (const change of plan.chapterChanges) updateChapter.run(change.after, Date.now(), change.id)
    const updateWiki = db.prepare(`UPDATE wiki_blocks SET label = ?, text = ?, updated_at = ? WHERE id = ?`)
    for (const change of plan.wikiChanges) updateWiki.run(change.afterLabel, change.afterText, Date.now(), change.id)
  })()
  return { card: renamed, preview, undo }
}

/** Desfaz um renomear: volta título, apelidos e cada texto ao retrato. */
export function undoRenameCard(db: SqliteDatabase, undo: RenameUndo): Card {
  const card = getCard(db, undo.cardId)
  if (!card) throw new Error('card-not-found')
  let restored = card
  db.transaction(() => {
    for (const change of undo.cards) {
      if (change.id === undo.cardId) continue
      updateCard(db, change.id, { content: change.content })
    }
    const own = undo.cards.find((c) => c.id === undo.cardId)
    restored = updateCard(db, undo.cardId, {
      title: undo.title,
      aliases: undo.aliases,
      ...(own ? { content: own.content } : {}),
    })
    const updateChapter = db.prepare(`UPDATE chapters SET content = ?, updated_at = ? WHERE id = ?`)
    for (const change of undo.chapters) updateChapter.run(change.content, Date.now(), change.id)
    const hasWiki = db
      .prepare(`SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'wiki_blocks'`)
      .get() as { n: number }
    if (hasWiki.n > 0) {
      const updateWiki = db.prepare(`UPDATE wiki_blocks SET label = ?, text = ?, updated_at = ? WHERE id = ?`)
      for (const change of undo.wikiBlocks) updateWiki.run(change.label, change.text, Date.now(), change.id)
    }
  })()
  // Índice e links já acompanharam via updateCard; nada solto aqui.
  return restored
}
