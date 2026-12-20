import Database from 'better-sqlite3'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { initializeDatabase } from '@atlas/core/db/initialize'
import { LATEST_VERSION, currentVersion, ensure0624, ensure0627, runMigrations } from '@atlas/core/db/migrations'
import { translate } from '@atlas/core/locales'
import { exportWorldZip, importSaveZip } from '@atlas/core/services/backup'
import { listDiceRolls } from '@atlas/core/services/dice'
import { GENERATOR_KINDS, generate } from '@atlas/core/services/generators'
import {
  cleanRollTableItems,
  createRollTable,
  deleteRollTable,
  duplicateRollTable,
  listRollTables,
  rollOnTable,
  updateRollTable,
} from '@atlas/core/services/rollTables'
import { createWorld } from '@atlas/core/services/store'
import { buildWorldManifest } from '@atlas/core/services/worldTransfer'

/**
 * 0.6.27 — geradores e tabelas próprias (pedido do laderic depois da
 * pesquisa de concorrentes): geradores prontos em pt/en (nomes, NPC,
 * loot, clima, rumor, gancho) e tabelas do usuário que rolam um item
 * e registram no histórico de dados. Aqui fica a regra: resultado
 * válido em todo gerador, tabela salvando/editando/duplicando/
 * apagando, rolagem no histórico e save levando as tabelas.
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

describe('0.6.27 — geradores e tabelas próprias', () => {
  it('migração v21 cria roll_tables e o ensure é idempotente', () => {
    const db = new Database(':memory:')
    db.pragma('foreign_keys = ON')
    runMigrations(db)
    expect(LATEST_VERSION).toBe(22)
    expect(currentVersion(db)).toBe(22)
    ensure0627(db)
    ensure0627(db)
    ensure0624(db)
    const cols = (db.pragma('table_info(roll_tables)') as { name: string }[]).map((c) => c.name)
    expect(cols).toContain('world_id')
    expect(cols).toContain('name')
    expect(cols).toContain('items')
    // A rolagem de tabela entra no histórico com rótulo (0.6.27).
    const diceCols = (db.pragma('table_info(dice_rolls)') as { name: string }[]).map((c) => c.name)
    expect(diceCols).toContain('label')
  })

  it('todo gerador devolve título e texto válidos em pt e en, com variedade', () => {
    for (const locale of ['pt-BR', 'en'] as const) {
      for (const kind of GENERATOR_KINDS) {
        const random = seeded(123)
        const seen = new Set<string>()
        for (let i = 0; i < 60; i++) {
          const result = generate(kind, locale, random)
          expect(result.kind).toBe(kind)
          expect(result.title.trim().length).toBeGreaterThan(0)
          expect(result.text.trim().length).toBeGreaterThan(0)
          expect(result.text).not.toContain('undefined')
          seen.add(result.text)
        }
        // Combinando pedaços, o gerador não repete sempre o mesmo.
        expect(seen.size).toBeGreaterThan(10)
      }
    }
  })

  it('NPC, loot, nomes e rumor viram card; clima e gancho só copiam', () => {
    expect(generate('npc', 'pt-BR', () => 0).cardTypeKey).toBe('personagem')
    expect(generate('loot', 'pt-BR', () => 0).cardTypeKey).toBe('item')
    expect(generate('nome-pessoa', 'pt-BR', () => 0).cardTypeKey).toBe('personagem')
    expect(generate('nome-lugar', 'pt-BR', () => 0).cardTypeKey).toBe('lugar')
    expect(generate('nome-taverna', 'pt-BR', () => 0).cardTypeKey).toBe('lugar')
    expect(generate('rumor', 'pt-BR', () => 0).cardTypeKey).toBe('lendas')
    expect(generate('clima', 'pt-BR', () => 0).cardTypeKey).toBeNull()
    expect(generate('gancho', 'pt-BR', () => 0).cardTypeKey).toBeNull()
    // O NPC traz ocupação, traço, desejo e segredo no texto.
    const npc = generate('npc', 'pt-BR', seeded(5))
    expect(npc.text).toContain('Ocupação:')
    expect(npc.text).toContain('Traço marcante:')
    expect(npc.text).toContain('Segredo leve:')
    const npcEn = generate('npc', 'en', seeded(5))
    expect(npcEn.text).toContain('Occupation:')
  })

  it('tabela própria cria, lista, edita, duplica e apaga no mundo certo', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo Teste' })
    const other = createWorld(db, { name: 'Outro Mundo' })

    const table = createRollTable(db, {
      worldId: world.id,
      name: 'Encontros na estrada',
      items: 'Lobos famintos\n\n  Mercador perdido  \nChuva de pedras',
    })
    // Linhas vazias somem e os espaços das pontas também.
    expect(table.items).toEqual(['Lobos famintos', 'Mercador perdido', 'Chuva de pedras'])
    expect(listRollTables(db, world.id).map((t) => t.id)).toEqual([table.id])
    expect(listRollTables(db, other.id)).toHaveLength(0)

    const edited = updateRollTable(db, table.id, { name: 'Encontros', items: ['Só um item'] })
    expect(edited.name).toBe('Encontros')
    expect(edited.items).toEqual(['Só um item'])

    const copy = duplicateRollTable(db, table.id, 'Encontros (cópia)')
    expect(copy.id).not.toBe(table.id)
    expect(copy.items).toEqual(['Só um item'])
    expect(listRollTables(db, world.id)).toHaveLength(2)

    const deleted = deleteRollTable(db, copy.id)
    expect(deleted.name).toBe('Encontros (cópia)')
    expect(listRollTables(db, world.id)).toHaveLength(1)
    expect(() => deleteRollTable(db, copy.id)).toThrow(/tabela-nao-encontrada/)
  })

  it('tabela sem nome ou sem itens é recusada', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo Teste' })
    expect(() => createRollTable(db, { worldId: world.id, name: '  ', items: ['a'] })).toThrow(
      /tabela-sem-nome/,
    )
    expect(() => createRollTable(db, { worldId: world.id, name: 'Vazia', items: '\n\n' })).toThrow(
      /tabela-vazia/,
    )
    expect(cleanRollTableItems([' a ', '', 'b'])).toEqual(['a', 'b'])
  })

  it('rolar na tabela sorteia um item e grava no histórico de dados', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo Teste' })
    const table = createRollTable(db, {
      worldId: world.id,
      name: 'Tesouros',
      items: ['Moedas', 'Gema', 'Mapa', 'Chave'],
    })

    const first = rollOnTable(db, table.id, () => 0)
    expect(first.item).toBe('Moedas')
    expect(first.index).toBe(0)
    const last = rollOnTable(db, table.id, () => 0.999999)
    expect(last.item).toBe('Chave')
    expect(last.index).toBe(3)

    // Todas as posições são alcançáveis e o item sempre está na tabela.
    const random = seeded(9)
    const seen = new Set<string>()
    for (let i = 0; i < 200; i++) {
      const outcome = rollOnTable(db, table.id, random)
      expect(table.items).toContain(outcome.item)
      seen.add(outcome.item)
    }
    expect(seen.size).toBe(4)

    const history = listDiceRolls(db, world.id, 500)
    expect(history).toHaveLength(202)
    expect(history[0].label).toMatch(/^Tesouros: /)
    expect(history[0].items).toHaveLength(0)
    expect(history[0].total).toBeNull()
    expect(history[0].createdAt).toBeGreaterThan(0)
  })

  it('save do mundo leva as tabelas e a importação traz de volta', async () => {
    const db = openTestDb()
    const dataDir = mkdtempSync(join(tmpdir(), 'atlas-tables-save-'))
    const world = createWorld(db, { name: 'Mundo Teste' })
    const table = createRollTable(db, {
      worldId: world.id,
      name: 'Rumores da feira',
      items: ['O sino toca sozinho', 'O poço cura febre'],
    })
    rollOnTable(db, table.id, () => 0.5)

    const { manifest } = buildWorldManifest(db, world.id)
    expect(manifest.tables.roll_tables).toHaveLength(1)

    const zipPath = join(dataDir, 'mundo.zip')
    exportWorldZip(db, join(dataDir, 'media'), world.id, zipPath)

    const db2 = openTestDb()
    const dataDir2 = mkdtempSync(join(tmpdir(), 'atlas-tables-save2-'))
    await importSaveZip(db2, dataDir2, zipPath)
    const tables = listRollTables(db2, world.id)
    expect(tables).toHaveLength(1)
    expect(tables[0].name).toBe('Rumores da feira')
    expect(tables[0].items).toEqual(['O sino toca sozinho', 'O poço cura febre'])
    // A rolagem registrada também viajou, com o rótulo.
    const history = listDiceRolls(db2, world.id)
    expect(history).toHaveLength(1)
    expect(history[0].label).toBe('Rumores da feira: O poço cura febre')
  })

  it('textos dos geradores existem em pt e en', () => {
    for (const key of [
      'gen.title',
      'gen.kind.npc',
      'gen.kind.gancho',
      'gen.again',
      'gen.createCard',
      'gen.tables',
      'gen.tableRoll',
      'gen.tableRolled',
    ] as const) {
      expect(translate('pt-BR', key).length).toBeGreaterThan(0)
      expect(translate('en', key).length).toBeGreaterThan(0)
      expect(translate('en', key)).not.toBe(key)
    }
  })
})
