import type { SqliteDatabase } from '../db/database'
import { ensure0646 } from '../db/migrations'
import type { CombatState, Combatant, GmNotes, QuickMonster } from '../types'
import { recordDiceRoll, type DiceRandom } from './dice'
import { newId } from './store'

/**
 * Mesa de RPG (0.6.46, pedido do laderic: ferramentas de mesa numa aba
 * só, porque há abas demais). A seção lateral única **Mesa** reúne, em
 * subabas internas: Combate/Iniciativa e Tela do mestre (novos) e
 * Dados e geradores, Missões e sessões e Fichas (movidos das seções
 * próprias Dados/Eventos/Fichas, que saíram da barra lateral).
 *
 * Aqui mora a regra sem tela do que é novo:
 * - **Iniciativa de combate** por mundo: combatentes (nome, card
 *   opcional, iniciativa, bônus, vida atual/máxima, condição), ordem
 *   automática decrescente com empate estável (ordem de entrada),
 *   rolar iniciativa de um ou de todos pelo serviço de dados do app
 *   (d20 + bônus, registrado no histórico), próximo turno com rodada
 *   contando, dano/cura rápidos, editar, remover e limpar. O estado
 *   (combatentes, rodada, vez) fica salvo no mundo e recarrega igual.
 * - **Notas rápidas da sessão** e **fichas rápidas de monstro/NPC**
 *   (nome, vida, defesa/CA, ataque/dano, notas) da Tela do mestre,
 *   com mandar a ficha rápida para a iniciativa.
 *
 * É tudo ferramenta do mestre: no modo jogador o main recusa leitura
 * e escrita destes canais, e a cópia do jogador não leva combate,
 * notas nem fichas rápidas (ver `filterTablesForPlayer`).
 */

export { GAME_TABLE_TABS, gameTableSection, gameTableTabForSection, isGameTableTab } from './gameTableNav'

/* ---------------- utilidades ---------------- */

function assertWorld(db: SqliteDatabase, worldId: string): void {
  const world = db.prepare(`SELECT id FROM worlds WHERE id = ?`).get(worldId) as { id: string } | undefined
  if (!world) throw new Error('world-not-found')
}

function cleanInt(value: unknown, fallback: number, min: number, max: number): number {
  const n = Math.floor(Number(value))
  if (!Number.isFinite(n)) return fallback
  return Math.max(min, Math.min(max, n))
}

function cleanText(value: unknown, max = 500): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

/* ---------------- combate / iniciativa ---------------- */

function rowToCombatant(row: Record<string, unknown>): Combatant {
  return {
    id: String(row.id),
    worldId: String(row.world_id),
    cardId: row.card_id === null || row.card_id === undefined || row.card_id === '' ? null : String(row.card_id),
    name: String(row.name ?? ''),
    initiative: row.initiative === null || row.initiative === undefined ? null : Number(row.initiative),
    initiativeBonus: Number(row.initiative_bonus ?? 0),
    hpCurrent: Number(row.hp_current ?? 0),
    hpMax: Number(row.hp_max ?? 0),
    condition: String(row.condition ?? ''),
    seq: Number(row.seq ?? 0),
    createdAt: Number(row.created_at ?? 0),
    updatedAt: Number(row.updated_at ?? 0),
  }
}

/**
 * Ordem do combate: iniciativa maior primeiro; quem ainda não rolou
 * (null) fica no fim; empate mantém a ordem de entrada (`seq`) —
 * estável, nunca embaralha sozinho ao recarregar.
 */
export function sortCombatants(combatants: Combatant[]): Combatant[] {
  return [...combatants].sort((a, b) => {
    const ai = a.initiative ?? Number.NEGATIVE_INFINITY
    const bi = b.initiative ?? Number.NEGATIVE_INFINITY
    if (bi !== ai) return bi - ai
    if (a.seq !== b.seq) return a.seq - b.seq
    return a.createdAt - b.createdAt
  })
}

function listCombatantsRaw(db: SqliteDatabase, worldId: string): Combatant[] {
  const rows = db
    .prepare(`SELECT * FROM combatants WHERE world_id = ? ORDER BY seq, created_at`)
    .all(worldId) as Record<string, unknown>[]
  return rows.map(rowToCombatant)
}

function saveCombatStateRow(
  db: SqliteDatabase,
  worldId: string,
  round: number,
  currentCombatantId: string | null,
): void {
  db.prepare(
    `INSERT INTO combat_state (world_id, round, current_combatant_id, updated_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(world_id) DO UPDATE SET round = excluded.round,
       current_combatant_id = excluded.current_combatant_id, updated_at = excluded.updated_at`,
  ).run(worldId, Math.max(1, Math.floor(round) || 1), currentCombatantId, Date.now())
}

/** O combate do mundo, já ordenado, com rodada e vez. Mundo sem combate = vazio, rodada 1. */
export function getCombatState(db: SqliteDatabase, worldId: string): CombatState {
  ensure0646(db)
  const combatants = sortCombatants(listCombatantsRaw(db, worldId))
  const row = db.prepare(`SELECT * FROM combat_state WHERE world_id = ?`).get(worldId) as
    | Record<string, unknown>
    | undefined
  const currentId =
    row && typeof row.current_combatant_id === 'string' && combatants.some((c) => c.id === row.current_combatant_id)
      ? row.current_combatant_id
      : null
  return {
    worldId,
    combatants,
    round: row ? Math.max(1, Math.floor(Number(row.round)) || 1) : 1,
    currentCombatantId: currentId,
    updatedAt: row ? Number(row.updated_at ?? 0) : 0,
  }
}

export interface CombatantInput {
  name: string
  cardId?: string | null
  initiative?: number | null
  initiativeBonus?: number
  hpCurrent?: number
  hpMax?: number
  condition?: string
}

function insertCombatant(db: SqliteDatabase, worldId: string, input: CombatantInput): Combatant {
  const name = cleanText(input.name, 200)
  if (!name) throw new Error('combatente-sem-nome: dê um nome ao combatente')
  let cardId: string | null = null
  if (input.cardId) {
    const card = db.prepare(`SELECT id FROM cards WHERE id = ? AND world_id = ?`).get(input.cardId, worldId) as
      | { id: string }
      | undefined
    if (!card) throw new Error('card-not-found')
    cardId = card.id
  }
  const hpMax = cleanInt(input.hpMax ?? input.hpCurrent ?? 10, 10, 0, 999999)
  const hpCurrent = cleanInt(input.hpCurrent ?? hpMax, hpMax, 0, 999999)
  const seqRow = db
    .prepare(`SELECT COALESCE(MAX(seq), 0) + 1 AS next FROM combatants WHERE world_id = ?`)
    .get(worldId) as { next: number }
  const now = Date.now()
  const combatant: Combatant = {
    id: newId(),
    worldId,
    cardId,
    name,
    initiative:
      input.initiative === null || input.initiative === undefined
        ? null
        : cleanInt(input.initiative, 0, -999, 999),
    initiativeBonus: cleanInt(input.initiativeBonus ?? 0, 0, -100, 100),
    hpCurrent,
    hpMax,
    condition: cleanText(input.condition, 200),
    seq: Number(seqRow.next),
    createdAt: now,
    updatedAt: now,
  }
  db.prepare(
    `INSERT INTO combatants (id, world_id, card_id, name, initiative, initiative_bonus, hp_current, hp_max, condition, seq, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    combatant.id,
    combatant.worldId,
    combatant.cardId,
    combatant.name,
    combatant.initiative,
    combatant.initiativeBonus,
    combatant.hpCurrent,
    combatant.hpMax,
    combatant.condition,
    combatant.seq,
    combatant.createdAt,
    combatant.updatedAt,
  )
  return combatant
}

/** Adiciona um combatente manual ao combate do mundo. Devolve o estado inteiro já ordenado. */
export function addCombatant(db: SqliteDatabase, worldId: string, input: CombatantInput): CombatState {
  ensure0646(db)
  assertWorld(db, worldId)
  insertCombatant(db, worldId, input)
  return getCombatState(db, worldId)
}

/** Número reconhecível numa propriedade do card ("12", "12/20", "+3", 12). */
function numberFromProperty(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.floor(value)
  if (typeof value !== 'string') return null
  const m = /-?\d+/.exec(value.replace(',', '.'))
  if (!m) return null
  const n = Number(m[0])
  return Number.isFinite(n) ? Math.floor(n) : null
}

function normalizeKey(key: string): string {
  return key
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

const HP_KEYS = ['vida maxima', 'vida max', 'hp maximo', 'hp max', 'pv maximo', 'pontos de vida', 'vida', 'hp', 'pv', 'health', 'hit points', 'saude']
const HP_CURRENT_KEYS = ['vida atual', 'hp atual', 'pv atual', 'vida restante']
const BONUS_KEYS = ['bonus de iniciativa', 'iniciativa bonus', 'bonus iniciativa', 'iniciativa', 'initiative bonus', 'initiative']

function propertyNumber(properties: Record<string, unknown>, wanted: string[]): number | null {
  const byKey = new Map(Object.entries(properties).map(([k, v]) => [normalizeKey(k), v]))
  for (const key of wanted) {
    if (byKey.has(key)) {
      const n = numberFromProperty(byKey.get(key))
      if (n !== null) return n
    }
  }
  return null
}

/**
 * Vida/bônus reconhecíveis nas propriedades de um card (chaves como
 * "Vida", "HP", "Pontos de vida", "Iniciativa"…). Sem propriedade
 * reconhecível, devolve o padrão editável (vida 10, bônus 0).
 */
export function combatantDefaultsFromProperties(properties: Record<string, unknown>): {
  hpCurrent: number
  hpMax: number
  initiativeBonus: number
} {
  const hpMax = propertyNumber(properties ?? {}, HP_KEYS)
  const hpCurrent = propertyNumber(properties ?? {}, HP_CURRENT_KEYS)
  const bonus = propertyNumber(properties ?? {}, BONUS_KEYS)
  const max = hpMax !== null && hpMax > 0 ? hpMax : 10
  return {
    hpMax: max,
    hpCurrent: hpCurrent !== null ? Math.max(0, Math.min(max, hpCurrent)) : max,
    initiativeBonus: bonus ?? 0,
  }
}

/**
 * Adiciona um combatente a partir de um card: nome do card e, se
 * houver propriedade reconhecível de vida/iniciativa, ela entra;
 * senão, padrão editável na tela.
 */
export function addCombatantFromCard(db: SqliteDatabase, worldId: string, cardId: string): CombatState {
  ensure0646(db)
  assertWorld(db, worldId)
  const card = db.prepare(`SELECT id, title, properties FROM cards WHERE id = ? AND world_id = ?`).get(cardId, worldId) as
    | { id: string; title: string; properties: string }
    | undefined
  if (!card) throw new Error('card-not-found')
  let properties: Record<string, unknown> = {}
  try {
    const parsed = JSON.parse(String(card.properties ?? '{}')) as unknown
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) properties = parsed as Record<string, unknown>
  } catch {
    properties = {}
  }
  const defaults = combatantDefaultsFromProperties(properties)
  insertCombatant(db, worldId, { name: card.title, cardId: card.id, ...defaults })
  return getCombatState(db, worldId)
}

function getCombatant(db: SqliteDatabase, id: string): Combatant {
  const row = db.prepare(`SELECT * FROM combatants WHERE id = ?`).get(id) as Record<string, unknown> | undefined
  if (!row) throw new Error('combatente-not-found')
  return rowToCombatant(row)
}

/** Edita nome, iniciativa, bônus, vida e condição de um combatente. */
export function updateCombatant(
  db: SqliteDatabase,
  id: string,
  patch: Partial<Pick<Combatant, 'name' | 'initiative' | 'initiativeBonus' | 'hpCurrent' | 'hpMax' | 'condition'>>,
): CombatState {
  ensure0646(db)
  const existing = getCombatant(db, id)
  const next: Combatant = {
    ...existing,
    name: patch.name !== undefined ? cleanText(patch.name, 200) : existing.name,
    initiative:
      patch.initiative !== undefined
        ? patch.initiative === null
          ? null
          : cleanInt(patch.initiative, existing.initiative ?? 0, -999, 999)
        : existing.initiative,
    initiativeBonus:
      patch.initiativeBonus !== undefined
        ? cleanInt(patch.initiativeBonus, existing.initiativeBonus, -100, 100)
        : existing.initiativeBonus,
    hpMax: patch.hpMax !== undefined ? cleanInt(patch.hpMax, existing.hpMax, 0, 999999) : existing.hpMax,
    hpCurrent:
      patch.hpCurrent !== undefined ? cleanInt(patch.hpCurrent, existing.hpCurrent, 0, 999999) : existing.hpCurrent,
    condition: patch.condition !== undefined ? cleanText(patch.condition, 200) : existing.condition,
    updatedAt: Date.now(),
  }
  if (!next.name) throw new Error('combatente-sem-nome: dê um nome ao combatente')
  db.prepare(
    `UPDATE combatants SET name = ?, initiative = ?, initiative_bonus = ?, hp_current = ?, hp_max = ?, condition = ?, updated_at = ? WHERE id = ?`,
  ).run(next.name, next.initiative, next.initiativeBonus, next.hpCurrent, next.hpMax, next.condition, next.updatedAt, next.id)
  return getCombatState(db, existing.worldId)
}

/** Dano (amount positivo tira vida, sem passar de 0) ou cura (sobe, sem passar do máximo — se houver máximo). */
export function applyCombatantHp(db: SqliteDatabase, id: string, delta: number): CombatState {
  ensure0646(db)
  const existing = getCombatant(db, id)
  const change = cleanInt(delta, 0, -999999, 999999)
  let hpCurrent = existing.hpCurrent + change
  if (hpCurrent < 0) hpCurrent = 0
  if (existing.hpMax > 0 && hpCurrent > existing.hpMax) hpCurrent = existing.hpMax
  db.prepare(`UPDATE combatants SET hp_current = ?, updated_at = ? WHERE id = ?`).run(hpCurrent, Date.now(), id)
  return getCombatState(db, existing.worldId)
}

/** Remove um combatente; se era a vez dele, a vez passa para o próximo da ordem. */
export function removeCombatant(db: SqliteDatabase, id: string): CombatState {
  ensure0646(db)
  const existing = getCombatant(db, id)
  const before = getCombatState(db, existing.worldId)
  db.prepare(`DELETE FROM combatants WHERE id = ?`).run(id)
  if (before.currentCombatantId === id) {
    const ordered = before.combatants.filter((c) => c.id !== id)
    const idx = before.combatants.findIndex((c) => c.id === id)
    const next = ordered.length > 0 ? ordered[Math.min(idx, ordered.length - 1)] : null
    // Tirar o último da ordem não vira a rodada sozinho: a vez fica
    // com quem sobrou por último e o próximo turno é que avança.
    saveCombatStateRow(db, existing.worldId, before.round, next ? next.id : null)
  }
  return getCombatState(db, existing.worldId)
}

/** Limpa o combate do mundo: sem combatentes, rodada 1, sem vez. */
export function clearCombat(db: SqliteDatabase, worldId: string): CombatState {
  ensure0646(db)
  assertWorld(db, worldId)
  db.prepare(`DELETE FROM combatants WHERE world_id = ?`).run(worldId)
  saveCombatStateRow(db, worldId, 1, null)
  return getCombatState(db, worldId)
}

/**
 * Próximo turno: avança na ordem; ao passar do último, volta para o
 * primeiro e a rodada conta +1. Sem vez ainda, começa no primeiro.
 * Combate vazio não muda nada.
 */
export function nextCombatTurn(db: SqliteDatabase, worldId: string): CombatState {
  ensure0646(db)
  assertWorld(db, worldId)
  const state = getCombatState(db, worldId)
  if (state.combatants.length === 0) return state
  const idx = state.combatants.findIndex((c) => c.id === state.currentCombatantId)
  if (idx < 0) {
    saveCombatStateRow(db, worldId, state.round, state.combatants[0].id)
  } else if (idx + 1 < state.combatants.length) {
    saveCombatStateRow(db, worldId, state.round, state.combatants[idx + 1].id)
  } else {
    saveCombatStateRow(db, worldId, state.round + 1, state.combatants[0].id)
  }
  return getCombatState(db, worldId)
}

/**
 * Rola iniciativa (d20 + bônus) de um combatente ou de todos, pelo
 * serviço de dados do app — cada rolagem entra no histórico de dados
 * com o rótulo "Iniciativa: Nome". Depois de rolar todos, a vez vai
 * para o primeiro da ordem nova e a rodada volta para 1 (combate novo).
 */
export function rollInitiative(
  db: SqliteDatabase,
  worldId: string,
  combatantId?: string | null,
  random: DiceRandom = Math.random,
  labelFor: (name: string) => string = (name) => `Iniciativa: ${name}`,
): CombatState {
  ensure0646(db)
  assertWorld(db, worldId)
  const targets = combatantId
    ? [getCombatant(db, combatantId)].filter((c) => c.worldId === worldId)
    : listCombatantsRaw(db, worldId)
  if (combatantId && targets.length === 0) throw new Error('combatente-not-found')
  for (const target of targets) {
    const roll = recordDiceRoll(
      db,
      {
        worldId,
        selection: [{ kind: 'd20', count: 1 }],
        modifier: target.initiativeBonus,
        label: labelFor(target.name),
      },
      random,
    )
    db.prepare(`UPDATE combatants SET initiative = ?, updated_at = ? WHERE id = ?`).run(
      roll.total ?? target.initiativeBonus,
      Date.now(),
      target.id,
    )
  }
  const state = getCombatState(db, worldId)
  if (!combatantId && state.combatants.length > 0) {
    saveCombatStateRow(db, worldId, 1, state.combatants[0].id)
    return getCombatState(db, worldId)
  }
  return state
}

/* ---------------- notas rápidas da sessão ---------------- */

export function getGmNotes(db: SqliteDatabase, worldId: string): GmNotes {
  ensure0646(db)
  const row = db.prepare(`SELECT * FROM gm_notes WHERE world_id = ?`).get(worldId) as
    | Record<string, unknown>
    | undefined
  return {
    worldId,
    text: row ? String(row.text ?? '') : '',
    updatedAt: row ? Number(row.updated_at ?? 0) : 0,
  }
}

export function saveGmNotes(db: SqliteDatabase, worldId: string, text: string): GmNotes {
  ensure0646(db)
  assertWorld(db, worldId)
  const clean = typeof text === 'string' ? text.slice(0, 100000) : ''
  const now = Date.now()
  db.prepare(
    `INSERT INTO gm_notes (world_id, text, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(world_id) DO UPDATE SET text = excluded.text, updated_at = excluded.updated_at`,
  ).run(worldId, clean, now)
  return { worldId, text: clean, updatedAt: now }
}

/* ---------------- fichas rápidas de monstro/NPC ---------------- */

function rowToQuickMonster(row: Record<string, unknown>): QuickMonster {
  return {
    id: String(row.id),
    worldId: String(row.world_id),
    name: String(row.name ?? ''),
    hp: Number(row.hp ?? 0),
    defense: String(row.defense ?? ''),
    attack: String(row.attack ?? ''),
    notes: String(row.notes ?? ''),
    createdAt: Number(row.created_at ?? 0),
    updatedAt: Number(row.updated_at ?? 0),
  }
}

export function listQuickMonsters(db: SqliteDatabase, worldId: string): QuickMonster[] {
  ensure0646(db)
  const rows = db
    .prepare(`SELECT * FROM quick_monsters WHERE world_id = ? ORDER BY name COLLATE NOCASE, created_at`)
    .all(worldId) as Record<string, unknown>[]
  return rows.map(rowToQuickMonster)
}

export interface QuickMonsterInput {
  name: string
  hp?: number
  defense?: string
  attack?: string
  notes?: string
}

export function createQuickMonster(db: SqliteDatabase, worldId: string, input: QuickMonsterInput): QuickMonster {
  ensure0646(db)
  assertWorld(db, worldId)
  const name = cleanText(input.name, 200)
  if (!name) throw new Error('ficha-rapida-sem-nome: dê um nome à ficha rápida')
  const now = Date.now()
  const monster: QuickMonster = {
    id: newId(),
    worldId,
    name,
    hp: cleanInt(input.hp ?? 10, 10, 0, 999999),
    defense: cleanText(input.defense, 200),
    attack: cleanText(input.attack, 500),
    notes: typeof input.notes === 'string' ? input.notes.trim().slice(0, 5000) : '',
    createdAt: now,
    updatedAt: now,
  }
  db.prepare(
    `INSERT INTO quick_monsters (id, world_id, name, hp, defense, attack, notes, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(monster.id, monster.worldId, monster.name, monster.hp, monster.defense, monster.attack, monster.notes, monster.createdAt, monster.updatedAt)
  return monster
}

function getQuickMonster(db: SqliteDatabase, id: string): QuickMonster {
  const row = db.prepare(`SELECT * FROM quick_monsters WHERE id = ?`).get(id) as Record<string, unknown> | undefined
  if (!row) throw new Error('ficha-rapida-not-found')
  return rowToQuickMonster(row)
}

export function updateQuickMonster(db: SqliteDatabase, id: string, patch: Partial<QuickMonsterInput>): QuickMonster {
  ensure0646(db)
  const existing = getQuickMonster(db, id)
  const next: QuickMonster = {
    ...existing,
    name: patch.name !== undefined ? cleanText(patch.name, 200) : existing.name,
    hp: patch.hp !== undefined ? cleanInt(patch.hp, existing.hp, 0, 999999) : existing.hp,
    defense: patch.defense !== undefined ? cleanText(patch.defense, 200) : existing.defense,
    attack: patch.attack !== undefined ? cleanText(patch.attack, 500) : existing.attack,
    notes: patch.notes !== undefined ? patch.notes.trim().slice(0, 5000) : existing.notes,
    updatedAt: Date.now(),
  }
  if (!next.name) throw new Error('ficha-rapida-sem-nome: dê um nome à ficha rápida')
  db.prepare(
    `UPDATE quick_monsters SET name = ?, hp = ?, defense = ?, attack = ?, notes = ?, updated_at = ? WHERE id = ?`,
  ).run(next.name, next.hp, next.defense, next.attack, next.notes, next.updatedAt, next.id)
  return next
}

export function removeQuickMonster(db: SqliteDatabase, id: string): void {
  ensure0646(db)
  db.prepare(`DELETE FROM quick_monsters WHERE id = ?`).run(id)
}

/** Manda a ficha rápida para a iniciativa: entra no combate com a vida dela. */
export function sendQuickMonsterToCombat(db: SqliteDatabase, id: string): CombatState {
  ensure0646(db)
  const monster = getQuickMonster(db, id)
  const conditionParts = [
    monster.defense ? `Defesa ${monster.defense}` : '',
    monster.attack,
  ].filter(Boolean)
  insertCombatant(db, monster.worldId, {
    name: monster.name,
    hpCurrent: monster.hp,
    hpMax: monster.hp,
    condition: conditionParts.join(' · '),
  })
  return getCombatState(db, monster.worldId)
}
