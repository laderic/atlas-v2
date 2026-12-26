import Database from 'better-sqlite3'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { initializeDatabase } from '@atlas/core/db/initialize'
import { LATEST_VERSION, currentVersion, ensure0624, runMigrations } from '@atlas/core/db/migrations'
import { translate } from '@atlas/core/locales'
import { exportWorldZip, importSaveZip } from '@atlas/core/services/backup'
import {
  DICE_KINDS,
  DICE_SIDES,
  SPECIAL_DICE_FACES,
  clearDiceRolls,
  listDiceRolls,
  normalizeDiceSelection,
  recordDiceRoll,
  rollDice,
  rollDie,
} from '@atlas/core/services/dice'
import { createWorld } from '@atlas/core/services/store'
import { buildWorldManifest } from '@atlas/core/services/worldTransfer'
// A física mora na tela (renderer), mas é só número — o teste prova a
// colisão/ricochete e o repouso sem sobreposição aqui mesmo.
import { allSettled, launchDice, separateDice, stepDice } from '../../../../apps/desktop/src/renderer/src/lib/dicePhysics'

/**
 * 0.6.24 — sistema de dados (pedido do laderic): bolinha flutuante com
 * menu radial, dados convencionais + especial (sucesso/fracasso/
 * mudança), quantidade com +/−, animação com física (dados colidem e
 * ricocheteiam) e histórico na aba Dados. Aqui fica a regra: sorteio
 * dentro do intervalo, especial só nos três resultados, histórico no
 * banco do mundo viajando no save, e a física parando sem sobrepor.
 */

function openTestDb(): Database.Database {
  const db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  initializeDatabase(db)
  return db
}

/** Aleatoriedade determinística para o teste (mulberry32). */
function seeded(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

describe('0.6.24 — sistema de dados', () => {
  it('migração v20 cria a tabela dice_rolls e o ensure é idempotente', () => {
    const db = new Database(':memory:')
    db.pragma('foreign_keys = ON')
    runMigrations(db)
    expect(LATEST_VERSION).toBe(31)
    expect(currentVersion(db)).toBe(31)
    ensure0624(db)
    ensure0624(db)
    const cols = (db.pragma('table_info(dice_rolls)') as { name: string }[]).map((c) => c.name)
    expect(cols).toContain('world_id')
    expect(cols).toContain('items')
    expect(cols).toContain('total')
  })

  it('cada dado convencional sorteia dentro do intervalo, com as pontas alcançáveis', () => {
    for (const kind of DICE_KINDS.filter((k) => k !== 'especial')) {
      const sides = DICE_SIDES[kind as keyof typeof DICE_SIDES]
      expect(rollDie(kind, () => 0).value).toBe(1)
      expect(rollDie(kind, () => 0.999999).value).toBe(sides)
      const random = seeded(42)
      const seen = new Set<number>()
      for (let i = 0; i < 4000; i++) {
        const item = rollDie(kind, random)
        expect(item.value).toBeGreaterThanOrEqual(1)
        expect(item.value).toBeLessThanOrEqual(sides)
        seen.add(item.value!)
      }
      // Com 4000 jogadas, todas as faces aparecem (inclusive o d100).
      expect(seen.size).toBe(sides)
    }
  })

  it('dado especial só cai em sucesso, fracasso ou mudança', () => {
    expect(rollDie('especial', () => 0).special).toBe('sucesso')
    expect(rollDie('especial', () => 0.5).special).toBe('fracasso')
    expect(rollDie('especial', () => 0.999999).special).toBe('mudanca')
    const random = seeded(7)
    const seen = new Set<string>()
    for (let i = 0; i < 900; i++) {
      const item = rollDie('especial', random)
      expect(SPECIAL_DICE_FACES).toContain(item.special)
      expect(item.value).toBeNull()
      seen.add(item.special!)
    }
    expect(seen.size).toBe(3)
  })

  it('jogada montada soma os convencionais com o modificador; só especial não tem total', () => {
    const roll = rollDice(
      [
        { kind: 'd20', count: 2 },
        { kind: 'd6', count: 1 },
        { kind: 'especial-d6', count: 1 },
      ],
      3,
      () => 0.5,
    )
    // 0.5 fixo: d20 cai 11, d6 cai 4, especial d6 cai face 4 (fracasso).
    expect(roll.items.map((i) => i.value)).toEqual([11, 11, 4, 4])
    expect(roll.items[3].symbols).toEqual(['fracasso'])
    expect(roll.total).toBe(11 + 11 + 4 + 3)

    const onlySpecial = rollDice([{ kind: 'especial-d12', count: 2 }], 5, () => 0)
    expect(onlySpecial.total).toBeNull()
  })

  it('seleção limpa quantidade, junta repetidos e recusa jogada vazia/exagerada', () => {
    expect(
      normalizeDiceSelection([
        { kind: 'd6', count: 2 },
        { kind: 'd20', count: 1 },
        { kind: 'd6', count: 3 },
        { kind: 'd4', count: 0 },
      ]),
    ).toEqual([
      { kind: 'd20', count: 1 },
      { kind: 'd6', count: 5 },
    ])
    expect(() => rollDice([])).toThrow(/dados-vazio/)
    expect(() => rollDice([{ kind: 'd6', count: 20 }, { kind: 'd8', count: 20 }, { kind: 'd10', count: 20 }])).toThrow(
      /dados-demais/,
    )
    expect(() => rollDice([{ kind: 'd20', count: 1 }], 500)).toThrow(/dados-modificador/)
  })

  it('histórico grava data, dados e resultado; limpar apaga só o mundo', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo Teste' })
    const other = createWorld(db, { name: 'Outro Mundo' })
    const first = recordDiceRoll(db, { worldId: world.id, selection: [{ kind: 'd20', count: 1 }], modifier: 2 }, () => 0.9)
    const second = recordDiceRoll(db, { worldId: world.id, selection: [{ kind: 'especial-d6', count: 1 }] }, () => 0.99)
    recordDiceRoll(db, { worldId: other.id, selection: [{ kind: 'd6', count: 3 }] }, () => 0.5)

    expect(first.items[0].value).toBe(19)
    expect(first.total).toBe(21)
    expect(second.items[0].symbols).toEqual(['sucesso'])
    expect(second.total).toBeNull()

    const history = listDiceRolls(db, world.id)
    expect(history).toHaveLength(2)
    // Mais recente primeiro, com data/horário gravados.
    expect(history[0].id).toBe(second.id)
    expect(history[0].createdAt).toBeGreaterThan(0)
    expect(history[1].items).toEqual(first.items)

    expect(clearDiceRolls(db, world.id)).toBe(2)
    expect(listDiceRolls(db, world.id)).toHaveLength(0)
    expect(listDiceRolls(db, other.id)).toHaveLength(1)
  })

  it('save do mundo leva o histórico de dados e a importação traz de volta', async () => {
    const db = openTestDb()
    const dataDir = mkdtempSync(join(tmpdir(), 'atlas-dice-save-'))
    const mediaDir = join(dataDir, 'media')
    const world = createWorld(db, { name: 'Mundo Teste' })
    recordDiceRoll(
      db,
      { worldId: world.id, selection: [{ kind: 'd20', count: 2 }, { kind: 'especial-d10', count: 1 }], modifier: -1 },
      seeded(3),
    )

    const { manifest } = buildWorldManifest(db, world.id)
    expect(manifest.tables.dice_rolls).toHaveLength(1)

    const zipPath = join(dataDir, 'mundo.zip')
    exportWorldZip(db, mediaDir, world.id, zipPath)

    const db2 = openTestDb()
    const dataDir2 = mkdtempSync(join(tmpdir(), 'atlas-dice-save2-'))
    await importSaveZip(db2, dataDir2, zipPath)
    const history = listDiceRolls(db2, world.id)
    expect(history).toHaveLength(1)
    expect(history[0].items).toHaveLength(3)
    expect(history[0].modifier).toBe(-1)
  })

  it('física: 12 dados colidem, ricocheteiam e param sem se sobrepor', () => {
    const arena = { width: 1100, height: 720 }
    const radius = 29
    const bodies = launchDice(12, radius, arena, { x: 120, y: 600 }, seeded(11))
    expect(bodies).toHaveLength(12)
    // Anda a simulação como a tela (quadros de ~16ms, subpassos).
    let collided = false
    const speedsBefore = bodies.map((b) => Math.hypot(b.vx, b.vy))
    for (let frame = 0; frame < 60 * 6 && !allSettled(bodies); frame++) {
      for (let step = 0; step < 3; step++) stepDice(bodies, arena, 1 / 180, frame > 90 ? 2.4 : 1)
      // Colisão de verdade: algum dado mudou de direção bruscamente
      // (ricochete), não só freou em linha reta.
      bodies.forEach((b, i) => {
        if (Math.hypot(b.vx, b.vy) > speedsBefore[i] * 0.98 && frame > 5) collided = true
      })
    }
    expect(allSettled(bodies)).toBe(true)
    separateDice(bodies, arena)
    for (let i = 0; i < bodies.length; i++) {
      const a = bodies[i]
      expect(a.x).toBeGreaterThanOrEqual(a.r - 0.5)
      expect(a.x).toBeLessThanOrEqual(arena.width - a.r + 0.5)
      expect(a.y).toBeGreaterThanOrEqual(a.r - 0.5)
      expect(a.y).toBeLessThanOrEqual(arena.height - a.r + 0.5)
      for (let j = i + 1; j < bodies.length; j++) {
        const b = bodies[j]
        expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeGreaterThanOrEqual(a.r + b.r - 0.5)
      }
    }
    // Espalharam pela mesa: não pararam todos no canto do lançamento.
    const spreadX = Math.max(...bodies.map((b) => b.x)) - Math.min(...bodies.map((b) => b.x))
    expect(spreadX).toBeGreaterThan(300)
    expect(collided).toBe(true)
  })

  it('textos da tela existem em português e inglês', () => {
    expect(translate('pt-BR', 'nav.dados')).toBe('Dados')
    expect(translate('en', 'nav.dados')).toBe('Dice')
    expect(translate('pt-BR', 'dice.face.sucesso')).toBe('Sucesso')
    expect(translate('pt-BR', 'dice.face.mudanca')).toBe('Mudança')
    expect(translate('en', 'dice.face.fracasso')).toBe('Failure')
    expect(translate('en', 'dice.roll')).toBe('Roll')
  })
})
