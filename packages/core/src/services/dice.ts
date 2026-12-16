import type { SqliteDatabase } from '../db/database'
import { ensure0624 } from '../db/migrations'
import type { DiceKind, DiceRoll, DiceRollItem, DiceSelectionEntry, SpecialDiceFace } from '../types'
import { newId } from './store'

/**
 * Sistema de dados (0.6.24, pedido do laderic): uma bola flutuante que
 * abre um menu radial com os dados convencionais de RPG — d20, d12,
 * d10, d8, d6, d4 e d100 — e uma parte de dados especiais, por agora
 * um dado que cai em sucesso, fracasso ou mudança. A pessoa escolhe
 * quantos dados jogar (e pode tirar), rola com animação na tela e a
 * jogada fica no histórico da aba Dados, com data, horário, quais
 * dados foram jogados e o resultado.
 *
 * Aqui mora a regra, sem tela: o sorteio honesto de cada dado (cada um
 * no seu intervalo; o especial só nos três resultados) e o histórico
 * no banco do mundo (tabela `dice_rolls`, migração v20), que viaja no
 * save .zip e no backup como o resto. O sorteio aceita uma fonte de
 * aleatoriedade injetável para o teste provar os intervalos sem
 * depender de sorte; no app, é o `Math.random` de sempre.
 */

/** Ordem dos dados no menu radial: convencionais primeiro, especial por último. */
export const DICE_KINDS: DiceKind[] = ['d20', 'd12', 'd10', 'd8', 'd6', 'd4', 'd100', 'especial']

/** Lados de cada dado convencional; o especial não tem lados. */
export const DICE_SIDES: Record<Exclude<DiceKind, 'especial'>, number> = {
  d4: 4,
  d6: 6,
  d8: 8,
  d10: 10,
  d12: 12,
  d20: 20,
  d100: 100,
}

/** As três faces do dado especial. */
export const SPECIAL_DICE_FACES: SpecialDiceFace[] = ['sucesso', 'fracasso', 'mudanca']

/** Teto de dados de um mesmo tipo numa jogada (mestrando, ninguém rola 100 d6). */
export const MAX_DICE_PER_KIND = 20
/** Teto de dados no total de uma jogada — a animação mostra todos na tela. */
export const MAX_DICE_PER_ROLL = 50
/** Modificador aceito na jogada (para mais ou para menos). */
export const MAX_DICE_MODIFIER = 100

/** Fonte de aleatoriedade: devolve um número em [0, 1), como o Math.random. */
export type DiceRandom = () => number

function isDiceKind(value: unknown): value is DiceKind {
  return typeof value === 'string' && (DICE_KINDS as string[]).includes(value)
}

/**
 * Sorteia UM dado. Convencional: inteiro de 1 até o número de lados,
 * todos com a mesma chance. Especial: uma das três faces, idem.
 */
export function rollDie(kind: DiceKind, random: DiceRandom = Math.random): DiceRollItem {
  const r = Math.min(Math.max(random(), 0), 0.9999999999)
  if (kind === 'especial') {
    return { kind, sides: null, value: null, special: SPECIAL_DICE_FACES[Math.floor(r * SPECIAL_DICE_FACES.length)] }
  }
  const sides = DICE_SIDES[kind]
  return { kind, sides, value: 1 + Math.floor(r * sides), special: null }
}

/**
 * Limpa a seleção montada na tela: só tipos conhecidos, quantidade
 * inteira entre 0 e o teto por tipo, sem repetir tipo (soma). Devolve
 * na ordem do menu radial, sem os zerados.
 */
export function normalizeDiceSelection(selection: DiceSelectionEntry[]): DiceSelectionEntry[] {
  const counts = new Map<DiceKind, number>()
  for (const entry of selection ?? []) {
    if (!entry || !isDiceKind(entry.kind)) continue
    const count = Math.floor(Number(entry.count))
    if (!Number.isFinite(count) || count <= 0) continue
    counts.set(entry.kind, Math.min(MAX_DICE_PER_KIND, (counts.get(entry.kind) ?? 0) + count))
  }
  return DICE_KINDS.filter((kind) => counts.has(kind)).map((kind) => ({ kind, count: counts.get(kind)! }))
}

/** Total de dados da seleção (para a tela avisar e o serviço recusar exagero). */
export function diceSelectionCount(selection: DiceSelectionEntry[]): number {
  return normalizeDiceSelection(selection).reduce((sum, e) => sum + e.count, 0)
}

/**
 * Rola a jogada montada: cada dado sorteado de verdade, na ordem do
 * menu. O total soma os convencionais e o modificador; jogada só de
 * dado especial não tem total numérico (`null`).
 */
export function rollDice(
  selection: DiceSelectionEntry[],
  modifier = 0,
  random: DiceRandom = Math.random,
): { items: DiceRollItem[]; modifier: number; total: number | null } {
  const clean = normalizeDiceSelection(selection)
  const totalDice = clean.reduce((sum, e) => sum + e.count, 0)
  if (totalDice === 0) throw new Error('dados-vazio: escolha pelo menos um dado para jogar')
  if (totalDice > MAX_DICE_PER_ROLL) {
    throw new Error(`dados-demais: no máximo ${MAX_DICE_PER_ROLL} dados por jogada`)
  }
  const mod = Math.floor(Number(modifier))
  if (!Number.isFinite(mod) || Math.abs(mod) > MAX_DICE_MODIFIER) {
    throw new Error(`dados-modificador: o modificador vai de -${MAX_DICE_MODIFIER} a +${MAX_DICE_MODIFIER}`)
  }
  const items: DiceRollItem[] = []
  for (const entry of clean) {
    for (let i = 0; i < entry.count; i++) items.push(rollDie(entry.kind, random))
  }
  const numeric = items.filter((item) => item.value !== null)
  const total = numeric.length > 0 ? numeric.reduce((sum, item) => sum + (item.value ?? 0), 0) + mod : null
  return { items, modifier: mod, total }
}

/* ---------------- histórico no banco do mundo ---------------- */

function parseItems(raw: unknown): DiceRollItem[] {
  try {
    const parsed = JSON.parse(String(raw ?? '[]')) as unknown
    if (!Array.isArray(parsed)) return []
    const items: DiceRollItem[] = []
    for (const entry of parsed) {
      if (!entry || typeof entry !== 'object') continue
      const item = entry as Record<string, unknown>
      if (!isDiceKind(item.kind)) continue
      if (item.kind === 'especial') {
        const special = SPECIAL_DICE_FACES.includes(item.special as SpecialDiceFace)
          ? (item.special as SpecialDiceFace)
          : null
        if (special) items.push({ kind: 'especial', sides: null, value: null, special })
      } else {
        const sides = DICE_SIDES[item.kind]
        const value = Math.floor(Number(item.value))
        if (value >= 1 && value <= sides) items.push({ kind: item.kind, sides, value, special: null })
      }
    }
    return items
  } catch {
    return []
  }
}

function rowToRoll(row: Record<string, unknown>): DiceRoll {
  return {
    id: String(row.id),
    worldId: String(row.world_id),
    modifier: Number(row.modifier ?? 0),
    total: row.total === null || row.total === undefined ? null : Number(row.total),
    items: parseItems(row.items),
    createdAt: Number(row.created_at),
  }
}

/**
 * Rola e registra no histórico do mundo, numa tacada só: o resultado
 * que a animação mostra é exatamente o que fica gravado.
 */
export function recordDiceRoll(
  db: SqliteDatabase,
  input: { worldId: string; selection: DiceSelectionEntry[]; modifier?: number },
  random: DiceRandom = Math.random,
): DiceRoll {
  ensure0624(db)
  const world = db.prepare(`SELECT id FROM worlds WHERE id = ?`).get(input.worldId)
  if (!world) throw new Error('world-not-found')
  const { items, modifier, total } = rollDice(input.selection, input.modifier ?? 0, random)
  const roll: DiceRoll = {
    id: newId(),
    worldId: input.worldId,
    modifier,
    total,
    items,
    createdAt: Date.now(),
  }
  db.prepare(
    `INSERT INTO dice_rolls (id, world_id, modifier, total, items, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(roll.id, roll.worldId, roll.modifier, roll.total, JSON.stringify(roll.items), roll.createdAt)
  return roll
}

/** Histórico do mundo, a jogada mais recente primeiro. */
export function listDiceRolls(db: SqliteDatabase, worldId: string, limit = 100): DiceRoll[] {
  ensure0624(db)
  const rows = db
    .prepare(`SELECT * FROM dice_rolls WHERE world_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ?`)
    .all(worldId, Math.max(1, Math.min(500, Math.floor(limit) || 100))) as Record<string, unknown>[]
  return rows.map(rowToRoll)
}

/** Apaga o histórico inteiro do mundo. Devolve quantas jogadas saíram. */
export function clearDiceRolls(db: SqliteDatabase, worldId: string): number {
  ensure0624(db)
  const result = db.prepare(`DELETE FROM dice_rolls WHERE world_id = ?`).run(worldId) as { changes: number }
  return result.changes
}
