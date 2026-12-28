import type { SqliteDatabase } from '../db/database'
import { ensure0624, ensure0627 } from '../db/migrations'
import type { DiceRoll, RollTable, RollTableResult } from '../types'
import type { DiceRandom } from './dice'
import { newId } from './store'
import { stripSecretText, type PlayerViewOptions } from './secrets'

/**
 * Tabelas próprias do usuário (0.6.27, pedido do laderic depois da
 * pesquisa de concorrentes): a pessoa cria uma tabela com nome e
 * itens (um por linha), rola nela e sai um item sorteado — tabela de
 * encontros, de tesouros, de nomes da campanha, do que quiser. As
 * tabelas moram no mundo (tabela `roll_tables`, migração v21) e
 * viajam no save .zip e no backup como o resto.
 *
 * Rolar numa tabela entra no **mesmo histórico da aba Dados**: a
 * linha gravada em `dice_rolls` não tem dados, tem o rótulo
 * "nome da tabela: item sorteado" — data, horário e resultado no
 * mesmo lugar das jogadas. O sorteio aceita aleatoriedade injetável
 * para o teste provar sem depender de sorte.
 */

/** Teto de itens por tabela (uma linha por item na tela). */
export const MAX_ROLL_TABLE_ITEMS = 500
/** Teto do tamanho de cada item e do nome da tabela. */
export const MAX_ROLL_TABLE_ITEM_LENGTH = 500
export const MAX_ROLL_TABLE_NAME_LENGTH = 120

function cleanName(name: unknown): string {
  const clean = String(name ?? '').trim().slice(0, MAX_ROLL_TABLE_NAME_LENGTH)
  if (!clean) throw new Error('tabela-sem-nome: dê um nome à tabela')
  return clean
}

/**
 * Limpa os itens vindos da tela: tira linhas vazias e espaços das
 * pontas, corta item gigante e respeita o teto. Tabela sem nenhum
 * item não existe — rolar nela não sortearia nada.
 */
export function cleanRollTableItems(items: unknown): string[] {
  const list = Array.isArray(items) ? items : String(items ?? '').split('\n')
  const clean = list
    .map((item) => String(item ?? '').trim().slice(0, MAX_ROLL_TABLE_ITEM_LENGTH))
    .filter(Boolean)
    .slice(0, MAX_ROLL_TABLE_ITEMS)
  if (clean.length === 0) {
    throw new Error('tabela-vazia: escreva pelo menos um item, um por linha')
  }
  return clean
}

function parseItems(raw: unknown): string[] {
  try {
    const parsed = JSON.parse(String(raw ?? '[]')) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed.map((item) => String(item)).filter(Boolean)
  } catch {
    return []
  }
}

function rowToTable(row: Record<string, unknown>): RollTable {
  return {
    id: String(row.id),
    worldId: String(row.world_id),
    name: String(row.name),
    items: parseItems(row.items),
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  }
}

function requireWorld(db: SqliteDatabase, worldId: string): void {
  const world = db.prepare(`SELECT id FROM worlds WHERE id = ?`).get(worldId)
  if (!world) throw new Error('world-not-found')
}

function requireTable(db: SqliteDatabase, id: string): RollTable {
  ensure0627(db)
  const row = db.prepare(`SELECT * FROM roll_tables WHERE id = ?`).get(id) as
    | Record<string, unknown>
    | undefined
  if (!row) throw new Error('tabela-nao-encontrada')
  return rowToTable(row)
}

/** Tabelas do mundo, em ordem alfabética pelo nome. */
export function listRollTables(db: SqliteDatabase, worldId: string, opts?: PlayerViewOptions): RollTable[] {
  ensure0627(db)
  const rows = db
    .prepare(`SELECT * FROM roll_tables WHERE world_id = ? ORDER BY name COLLATE NOCASE, created_at`)
    .all(worldId) as Record<string, unknown>[]
  const tables = rows.map(rowToTable)
  if (!opts?.playerMode) return tables
  return tables.map((t) => ({ ...t, name: stripSecretText(t.name), items: t.items.map(stripSecretText) }))
}

/** Cria uma tabela própria no mundo. */
export function createRollTable(
  db: SqliteDatabase,
  input: { worldId: string; name: string; items: string[] | string },
): RollTable {
  ensure0627(db)
  requireWorld(db, input.worldId)
  const now = Date.now()
  const table: RollTable = {
    id: newId(),
    worldId: input.worldId,
    name: cleanName(input.name),
    items: cleanRollTableItems(input.items),
    createdAt: now,
    updatedAt: now,
  }
  db.prepare(
    `INSERT INTO roll_tables (id, world_id, name, items, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(table.id, table.worldId, table.name, JSON.stringify(table.items), table.createdAt, table.updatedAt)
  return table
}

/** Edita nome e/ou itens de uma tabela. */
export function updateRollTable(
  db: SqliteDatabase,
  id: string,
  patch: { name?: string; items?: string[] | string },
): RollTable {
  const current = requireTable(db, id)
  const next: RollTable = {
    ...current,
    name: patch.name === undefined ? current.name : cleanName(patch.name),
    items: patch.items === undefined ? current.items : cleanRollTableItems(patch.items),
    updatedAt: Date.now(),
  }
  db.prepare(`UPDATE roll_tables SET name = ?, items = ?, updated_at = ? WHERE id = ?`).run(
    next.name,
    JSON.stringify(next.items),
    next.updatedAt,
    id,
  )
  return next
}

/** Apaga uma tabela. Devolve a tabela apagada (para a tela avisar). */
export function deleteRollTable(db: SqliteDatabase, id: string): RollTable {
  const table = requireTable(db, id)
  db.prepare(`DELETE FROM roll_tables WHERE id = ?`).run(id)
  return table
}

/** Duplica uma tabela com o nome dado (a tela sugere "nome (cópia)"). */
export function duplicateRollTable(db: SqliteDatabase, id: string, name: string): RollTable {
  const source = requireTable(db, id)
  return createRollTable(db, { worldId: source.worldId, name, items: source.items })
}

/**
 * Rola numa tabela: sorteia um item (todos com a mesma chance) e
 * grava a rolagem no histórico de dados do mundo, com o rótulo
 * "nome da tabela: item". Devolve o item e a linha do histórico.
 */
export function rollOnTable(
  db: SqliteDatabase,
  id: string,
  random: DiceRandom = Math.random,
  opts?: PlayerViewOptions,
): RollTableResult {
  ensure0624(db)
  const table = requireTable(db, id)
  if (table.items.length === 0) {
    throw new Error('tabela-vazia: escreva pelo menos um item, um por linha')
  }
  const r = Math.min(Math.max(random(), 0), 0.9999999999)
  const index = Math.floor(r * table.items.length)
  const item = table.items[index]
  const roll: DiceRoll = {
    id: newId(),
    worldId: table.worldId,
    modifier: 0,
    total: null,
    items: [],
    label: `${table.name}: ${item}`,
    createdAt: Date.now(),
  }
  db.prepare(
    `INSERT INTO dice_rolls (id, world_id, modifier, total, items, label, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(roll.id, roll.worldId, roll.modifier, roll.total, JSON.stringify(roll.items), roll.label, roll.createdAt)
  // Modo jogador (1.0.22): a rolagem continua, mas nome/item/rótulo
  // saem limpos de trecho secreto, igual à lista de tabelas — antes
  // o item sorteado voltava cru e vazava o segredo na tela.
  if (opts?.playerMode) {
    return {
      tableId: table.id,
      tableName: stripSecretText(table.name),
      item: stripSecretText(item),
      index,
      roll: { ...roll, label: roll.label ? stripSecretText(roll.label) : roll.label },
    }
  }
  return { tableId: table.id, tableName: table.name, item, index, roll }
}
