import { existsSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import Database from 'better-sqlite3'
import { initializeDatabase } from '@atlas/core/db/initialize'
import { translate } from '@atlas/core/locales'
import {
  SPECIAL_DICE_KINDS,
  listDiceRolls,
  normalizeDiceSelection,
  rollDice,
  specialDiceSymbols,
  summarizeDiceSymbols,
} from '@atlas/core/services/dice'
import { createWorld } from '@atlas/core/services/store'
import {
  CARD_BASE_IMAGE_KEYS,
  cardBaseImageKey,
  cardBaseImagePath,
} from '@atlas/core/services/cardBaseImages'
import { DEFAULT_CARD_TYPES } from '@atlas/core/services/store'
// A física mora na tela (renderer), mas é só número — o teste prova
// aqui que as batidas saem dela para o som acompanhar (0.6.25).
import { launchDice, stepDice } from '../../../../apps/desktop/src/renderer/src/lib/dicePhysics'

/**
 * 0.6.25 — três pedidos do laderic, todos com referência visual dele:
 * imagem base por tipo de card (card sem foto não fica vazio),
 * carimbos visíveis na escolha (fundo claro nas miniaturas) e som dos
 * dados caindo/rolando. Aqui fica a regra: cada tipo fixo tem imagem
 * base no desktop e no mobile, o tipo é reconhecido pelo ícone ou
 * pelo nome pt/en, tipo do usuário sem ícone padrão não ganha imagem,
 * e a física entrega a força das batidas para o som.
 */

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const DESKTOP_BASE = join(ROOT, 'apps/desktop/src/renderer/public/card-base')
const MOBILE_BASE = join(ROOT, 'apps/mobile/public/card-base')

describe('0.6.25 — imagem base por tipo de card', () => {
  it('os 14 tipos fixos têm imagem base, e só eles', () => {
    expect(CARD_BASE_IMAGE_KEYS).toHaveLength(14)
    expect([...CARD_BASE_IMAGE_KEYS].sort()).toEqual(
      DEFAULT_CARD_TYPES.map((t) => t.key).sort(),
    )
  })

  it('cada imagem base existe no desktop e no mobile, leve para embutir', () => {
    let total = 0
    for (const key of CARD_BASE_IMAGE_KEYS) {
      for (const dir of [DESKTOP_BASE, MOBILE_BASE]) {
        const file = join(dir, `${key}.webp`)
        expect(existsSync(file), file).toBe(true)
        const size = statSync(file).size
        expect(size).toBeGreaterThan(10_000)
        expect(size).toBeLessThan(200_000)
        if (dir === DESKTOP_BASE) total += size
      }
    }
    // O conjunto inteiro não infla o instalador: menos de 1,5 MB.
    expect(total).toBeLessThan(1_500_000)
  })

  it('reconhece o tipo pelo ícone, mesmo renomeado', () => {
    for (const t of DEFAULT_CARD_TYPES) {
      expect(cardBaseImageKey({ icon: t.icon, name: 'Nome trocado' })).toBe(t.key)
      expect(cardBaseImagePath({ icon: t.icon })).toBe(`card-base/${t.key}.webp`)
    }
  })

  it('sem ícone conhecido, reconhece pelo nome em pt-BR e em en', () => {
    expect(cardBaseImageKey({ icon: null, name: 'Personagem' })).toBe('personagem')
    expect(cardBaseImageKey({ icon: '🗺', name: 'Place' })).toBe('lugar')
    expect(cardBaseImageKey({ name: 'Religion' })).toBe('religiao')
    expect(cardBaseImageKey({ name: 'Doença' })).toBe('doenca')
  })

  it('tipo do usuário sem ícone padrão não ganha imagem base', () => {
    expect(cardBaseImageKey({ icon: '⭐', name: 'Meu tipo' })).toBeNull()
    expect(cardBaseImageKey({ icon: null, name: null })).toBeNull()
    expect(cardBaseImageKey(null)).toBeNull()
    expect(cardBaseImagePath(undefined)).toBeNull()
  })
})

describe('0.6.25 — som dos dados', () => {
  it('a física entrega a força das batidas para o som acompanhar', () => {
    const arena = { width: 900, height: 600 }
    const bodies = launchDice(8, 32, arena, { x: 120, y: 300 }, () => 0.42)
    const impacts: number[] = []
    for (let i = 0; i < 240; i++) {
      impacts.push(...stepDice(bodies, arena, 1 / 60, i > 90 ? 2.4 : 1))
    }
    // Houve batidas de verdade (dado × dado e/ou borda), com força
    // positiva e dentro do plausível para o volume do clack.
    expect(impacts.length).toBeGreaterThan(0)
    expect(Math.max(...impacts)).toBeGreaterThan(90)
    for (const impact of impacts) {
      expect(impact).toBeGreaterThan(0)
      expect(impact).toBeLessThan(3000)
    }
  })

  it('textos do interruptor de som em pt/en', () => {
    expect(translate('pt-BR', 'dice.sound')).toBe('Som dos dados')
    expect(translate('en', 'dice.sound')).toBe('Dice sound')
    expect(translate('pt-BR', 'dice.soundHint')).not.toBe('dice.soundHint')
    expect(translate('en', 'dice.soundHint')).not.toBe('dice.soundHint')
  })
})

describe('0.6.25 — Dados Assimilação (d6, d10 e d12 com símbolos)', () => {
  // A tabela que o laderic mandou ("Como jogar com dados numéricos"),
  // face a face. S = sucesso, F = fracasso, M = mudança, [] = nada.
  const S = 'sucesso'
  const F = 'fracasso'
  const M = 'mudanca'
  const TABLE: Record<string, string[][]> = {
    'especial-d6': [[], [], [F], [F], [M, F], [S]],
    'especial-d10': [[], [], [F], [F], [M, F], [S], [S, S], [S, M], [S, M, F], [S, S, F]],
    'especial-d12': [
      [],
      [],
      [F],
      [F],
      [M, F],
      [S],
      [S, S],
      [S, M],
      [S, M, F],
      [S, S, F],
      [S, M, M, F],
      [F, F],
    ],
  }

  it('cada face dos 3 especiais bate com a tabela dele', () => {
    for (const kind of SPECIAL_DICE_KINDS) {
      const faces = TABLE[kind]
      expect(faces.length).toBe(kind === 'especial-d6' ? 6 : kind === 'especial-d10' ? 10 : 12)
      faces.forEach((symbols, i) => {
        expect(specialDiceSymbols(kind, i + 1), `${kind} face ${i + 1}`).toEqual(symbols)
      })
    }
  })

  it('face em branco existe onde a tabela manda (1 e 2 nos três)', () => {
    for (const kind of SPECIAL_DICE_KINDS) {
      expect(specialDiceSymbols(kind, 1)).toEqual([])
      expect(specialDiceSymbols(kind, 2)).toEqual([])
    }
    // Jogando com aleatoriedade fixa na face 1: nada, sem total.
    const roll = rollDice([{ kind: 'especial-d12', count: 1 }], 0, () => 0)
    expect(roll.items[0].value).toBe(1)
    expect(roll.items[0].symbols).toEqual([])
    expect(roll.total).toBeNull()
    expect(summarizeDiceSymbols(roll.items)).toEqual({ sucesso: 0, fracasso: 0, mudanca: 0 })
  })

  it('resumo de símbolos soma todos os especiais da jogada', () => {
    // Faces fixas pela aleatoriedade: d12 face 11 (S+M+M+F),
    // d10 face 10 (S+S+F), d6 face 5 (M+F) e um d20 convencional.
    // A jogada sai na ordem do menu: convencional, depois d6, d10, d12.
    const queue = [0.5, 4.5 / 6, 9.5 / 10, 10.5 / 12]
    const roll = rollDice(
      [
        { kind: 'especial-d12', count: 1 },
        { kind: 'especial-d10', count: 1 },
        { kind: 'especial-d6', count: 1 },
        { kind: 'd20', count: 1 },
      ],
      2,
      () => queue.shift() ?? 0,
    )
    expect(summarizeDiceSymbols(roll.items)).toEqual({ sucesso: 3, fracasso: 3, mudanca: 3 })
    // O total numérico é só do convencional + modificador.
    expect(roll.total).toBe(11 + 2)
    // Sem especial na jogada, sem resumo.
    expect(summarizeDiceSymbols(rollDice([{ kind: 'd6', count: 2 }]).items)).toBeNull()
  })

  it('o especial antigo da 0.6.24 não é mais escolhível, mas o histórico dele lê', () => {
    expect(normalizeDiceSelection([{ kind: 'especial', count: 3 }])).toEqual([])
    const db = new Database(':memory:')
    db.pragma('foreign_keys = ON')
    initializeDatabase(db)
    const world = createWorld(db, { name: 'Mundo Teste' })
    db.prepare(
      `INSERT INTO dice_rolls (id, world_id, modifier, total, items, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(
      'roll-antiga',
      world.id,
      0,
      null,
      JSON.stringify([{ kind: 'especial', sides: null, value: null, special: 'mudanca' }]),
      Date.now(),
    )
    const history = listDiceRolls(db, world.id)
    expect(history).toHaveLength(1)
    expect(history[0].items[0].symbols).toEqual(['mudanca'])
    expect(summarizeDiceSymbols(history[0].items)).toEqual({
      sucesso: 0,
      fracasso: 0,
      mudanca: 1,
    })
  })

  it('o grupo se chama Dados Assimilação, em pt/en', () => {
    expect(translate('pt-BR', 'dice.specialSection')).toBe('Dados Assimilação')
    expect(translate('en', 'dice.specialSection')).toBe('Assimilação dice')
    expect(translate('pt-BR', 'dice.nothing')).toBe('Nada')
    expect(translate('en', 'dice.nothing')).toBe('Nothing')
  })
})
