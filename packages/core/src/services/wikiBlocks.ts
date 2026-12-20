import type { SqliteDatabase } from '../db/database'
import { ensure0629 } from '../db/migrations'
import type { WikiBlock, WikiBlockInput, WikiBlockKind, WikiBlockPatch } from '../types'
import { newId } from './store'
import { secretCardIds, stripSecretText, type PlayerViewOptions } from './secrets'

/**
 * Blocos da caixa de informações da Wiki (0.6.29, referência do
 * LegendKeeper que o laderic mandou): a página do card na Wiki ganha
 * banner, texto principal e uma caixa lateral com blocos rotulados —
 * as propriedades do tipo entram sozinhas e, com o "+ Adicionar
 * bloco", o usuário monta o resto: texto livre com rótulo próprio
 * ("Frase de efeito", "Descrição física"), imagem da biblioteca do
 * mundo e link para outro card. Os blocos moram no card (tabela
 * `wiki_blocks`, migração v23), na ordem que o usuário deixar, e
 * viajam no save .zip e no backup como o resto.
 *
 * Modo jogador (0.6.28) vale aqui também, filtrando na origem: card
 * secreto não devolve bloco nenhum, trecho `||…||` some do rótulo e
 * do texto, e bloco de link para card secreto sai da lista — o
 * jogador não descobre nem que o bloco existe.
 */

/** Teto de blocos por card (a caixa é uma ficha, não um segundo texto). */
export const MAX_WIKI_BLOCKS_PER_CARD = 60
/** Teto do rótulo e do texto de um bloco. */
export const MAX_WIKI_BLOCK_LABEL_LENGTH = 80
export const MAX_WIKI_BLOCK_TEXT_LENGTH = 4000

const KINDS: WikiBlockKind[] = ['text', 'image', 'link']

function cleanLabel(label: unknown): string {
  const clean = String(label ?? '').trim().slice(0, MAX_WIKI_BLOCK_LABEL_LENGTH)
  if (!clean) throw new Error('bloco-sem-rotulo: dê um rótulo ao bloco')
  return clean
}

function cleanText(text: unknown): string {
  return String(text ?? '').trim().slice(0, MAX_WIKI_BLOCK_TEXT_LENGTH)
}

function rowToBlock(row: Record<string, unknown>): WikiBlock {
  return {
    id: String(row.id),
    cardId: String(row.card_id),
    kind: (KINDS.includes(row.kind as WikiBlockKind) ? row.kind : 'text') as WikiBlockKind,
    label: String(row.label ?? ''),
    text: String(row.text ?? ''),
    mediaId: typeof row.media_id === 'string' && row.media_id ? row.media_id : null,
    targetCardId:
      typeof row.target_card_id === 'string' && row.target_card_id ? row.target_card_id : null,
    position: Number(row.position ?? 0),
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  }
}

interface CardRow {
  id: string
  world_id: string
  secret?: number
}

function requireCard(db: SqliteDatabase, cardId: string): CardRow {
  const cols = (db.pragma('table_info(cards)') as { name: string }[]).map((c) => c.name)
  const row = db
    .prepare(`SELECT id, world_id${cols.includes('secret') ? ', secret' : ''} FROM cards WHERE id = ?`)
    .get(cardId) as CardRow | undefined
  if (!row) throw new Error('card-not-found')
  return row
}

function requireBlock(db: SqliteDatabase, id: string): WikiBlock {
  ensure0629(db)
  const row = db.prepare(`SELECT * FROM wiki_blocks WHERE id = ?`).get(id) as
    | Record<string, unknown>
    | undefined
  if (!row) throw new Error('bloco-nao-encontrado')
  return rowToBlock(row)
}

/**
 * Valida o conteúdo conforme o tipo: texto precisa de texto, imagem
 * precisa de mídia do mesmo mundo, link precisa de card do mesmo
 * mundo (e não o próprio card). Devolve os campos já limpos, com os
 * que não pertencem ao tipo zerados.
 */
function cleanContent(
  db: SqliteDatabase,
  card: CardRow,
  kind: WikiBlockKind,
  input: { text?: string; mediaId?: string | null; targetCardId?: string | null },
): { text: string; mediaId: string | null; targetCardId: string | null } {
  if (kind === 'text') {
    const text = cleanText(input.text)
    if (!text) throw new Error('bloco-sem-texto: escreva o texto do bloco')
    return { text, mediaId: null, targetCardId: null }
  }
  if (kind === 'image') {
    const mediaId = typeof input.mediaId === 'string' && input.mediaId ? input.mediaId : null
    if (!mediaId) throw new Error('bloco-sem-imagem: escolha uma imagem da biblioteca')
    const media = db.prepare(`SELECT id, world_id, type FROM media WHERE id = ?`).get(mediaId) as
      | { id: string; world_id: string | null; type: string }
      | undefined
    if (!media || media.world_id !== card.world_id || media.type === 'document') {
      throw new Error('bloco-sem-imagem: escolha uma imagem da biblioteca')
    }
    return { text: '', mediaId, targetCardId: null }
  }
  const targetCardId =
    typeof input.targetCardId === 'string' && input.targetCardId ? input.targetCardId : null
  if (!targetCardId || targetCardId === card.id) {
    throw new Error('bloco-sem-destino: escolha o card do link')
  }
  const target = requireCard(db, targetCardId)
  if (target.world_id !== card.world_id) {
    throw new Error('bloco-sem-destino: escolha o card do link')
  }
  return { text: '', mediaId: null, targetCardId }
}

/** Blocos próprios de um card, na ordem da caixa. */
export function listWikiBlocks(
  db: SqliteDatabase,
  cardId: string,
  opts?: PlayerViewOptions,
): WikiBlock[] {
  ensure0629(db)
  const card = requireCard(db, cardId)
  if (opts?.playerMode && Number(card.secret ?? 0) === 1) return []
  const rows = db
    .prepare(`SELECT * FROM wiki_blocks WHERE card_id = ? ORDER BY position, created_at`)
    .all(cardId) as Record<string, unknown>[]
  const blocks = rows.map(rowToBlock)
  if (!opts?.playerMode) return blocks
  const secretIds = secretCardIds(db, card.world_id)
  return blocks
    .filter((b) => !(b.targetCardId && secretIds.has(b.targetCardId)))
    .map((b) => ({ ...b, label: stripSecretText(b.label), text: stripSecretText(b.text) }))
}

/** Todos os blocos de um mundo (a Wiki em PDF monta as páginas com isto). */
export function listWorldWikiBlocks(
  db: SqliteDatabase,
  worldId: string,
  opts?: PlayerViewOptions,
): WikiBlock[] {
  ensure0629(db)
  const rows = db
    .prepare(
      `SELECT b.* FROM wiki_blocks b JOIN cards c ON c.id = b.card_id
       WHERE c.world_id = ? ORDER BY b.card_id, b.position, b.created_at`,
    )
    .all(worldId) as Record<string, unknown>[]
  const blocks = rows.map(rowToBlock)
  if (!opts?.playerMode) return blocks
  const secretIds = secretCardIds(db, worldId)
  return blocks
    .filter((b) => !secretIds.has(b.cardId) && !(b.targetCardId && secretIds.has(b.targetCardId)))
    .map((b) => ({ ...b, label: stripSecretText(b.label), text: stripSecretText(b.text) }))
}

/** Cria um bloco no fim da caixa do card. */
export function createWikiBlock(db: SqliteDatabase, input: WikiBlockInput): WikiBlock {
  ensure0629(db)
  const card = requireCard(db, input.cardId)
  if (!KINDS.includes(input.kind)) throw new Error('bloco-tipo-invalido')
  const count = (
    db.prepare(`SELECT COUNT(*) AS n FROM wiki_blocks WHERE card_id = ?`).get(card.id) as {
      n: number
    }
  ).n
  if (count >= MAX_WIKI_BLOCKS_PER_CARD) {
    throw new Error('blocos-demais: a caixa já tem blocos demais')
  }
  const content = cleanContent(db, card, input.kind, input)
  const now = Date.now()
  const block: WikiBlock = {
    id: newId(),
    cardId: card.id,
    kind: input.kind,
    label: cleanLabel(input.label),
    ...content,
    position: count,
    createdAt: now,
    updatedAt: now,
  }
  db.prepare(
    `INSERT INTO wiki_blocks (id, card_id, kind, label, text, media_id, target_card_id, position, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    block.id,
    block.cardId,
    block.kind,
    block.label,
    block.text,
    block.mediaId,
    block.targetCardId,
    block.position,
    block.createdAt,
    block.updatedAt,
  )
  return block
}

/** Edita rótulo e conteúdo de um bloco (o tipo não muda). */
export function updateWikiBlock(db: SqliteDatabase, id: string, patch: WikiBlockPatch): WikiBlock {
  const current = requireBlock(db, id)
  const card = requireCard(db, current.cardId)
  const content = cleanContent(db, card, current.kind, {
    text: patch.text === undefined ? current.text : patch.text,
    mediaId: patch.mediaId === undefined ? current.mediaId : patch.mediaId,
    targetCardId: patch.targetCardId === undefined ? current.targetCardId : patch.targetCardId,
  })
  const next: WikiBlock = {
    ...current,
    label: patch.label === undefined ? current.label : cleanLabel(patch.label),
    ...content,
    updatedAt: Date.now(),
  }
  db.prepare(
    `UPDATE wiki_blocks SET label = ?, text = ?, media_id = ?, target_card_id = ?, updated_at = ? WHERE id = ?`,
  ).run(next.label, next.text, next.mediaId, next.targetCardId, next.updatedAt, id)
  return next
}

/** Apaga um bloco e fecha o buraco na ordem. Devolve o apagado. */
export function deleteWikiBlock(db: SqliteDatabase, id: string): WikiBlock {
  const block = requireBlock(db, id)
  db.transaction(() => {
    db.prepare(`DELETE FROM wiki_blocks WHERE id = ?`).run(id)
    renumber(db, block.cardId)
  })()
  return block
}

/** Reordena os blocos do card pela lista de ids (ids de fora são ignorados). */
export function reorderWikiBlocks(db: SqliteDatabase, cardId: string, orderedIds: string[]): WikiBlock[] {
  ensure0629(db)
  requireCard(db, cardId)
  const current = listWikiBlocks(db, cardId)
  const byId = new Map(current.map((b) => [b.id, b]))
  const ordered: WikiBlock[] = []
  for (const id of orderedIds) {
    const block = byId.get(id)
    if (block && !ordered.includes(block)) ordered.push(block)
  }
  for (const block of current) {
    if (!ordered.includes(block)) ordered.push(block)
  }
  db.transaction(() => {
    const update = db.prepare(`UPDATE wiki_blocks SET position = ?, updated_at = ? WHERE id = ?`)
    const now = Date.now()
    ordered.forEach((block, index) => update.run(index, now, block.id))
  })()
  return listWikiBlocks(db, cardId)
}

function renumber(db: SqliteDatabase, cardId: string): void {
  const rows = db
    .prepare(`SELECT id FROM wiki_blocks WHERE card_id = ? ORDER BY position, created_at`)
    .all(cardId) as { id: string }[]
  const update = db.prepare(`UPDATE wiki_blocks SET position = ? WHERE id = ?`)
  rows.forEach((row, index) => update.run(index, row.id))
}
