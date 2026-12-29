import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { initializeDatabase } from '@atlas/core/db/initialize'
import { ATLAS_INDEXES, LATEST_VERSION, currentVersion, ensure0664 } from '@atlas/core/db/migrations'
import { createCard, createWorld, listCards, removeWorld } from '@atlas/core/services/store'

/**
 * 0.6.64 — item 16 da análise: índices de leitura. Listar pins,
 * carimbos, nós e apagar mundo/mapa varria tabela inteira. Os
 * índices nascem na abertura (migração v33 + ensure0664), conferindo
 * tabela/coluna — banco antigo hostil não quebra, e índice não
 * viaja no save (recria ao abrir).
 */

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')

function readSource(...parts: string[]): string {
  return readFileSync(join(ROOT, ...parts), 'utf8').replace(/\r\n/g, '\n')
}

function indexNames(db: Database.Database): Set<string> {
  return new Set(
    (db.prepare(`SELECT name FROM sqlite_master WHERE type = 'index'`).all() as { name: string }[]).map((r) => r.name),
  )
}

describe('0.6.64 — índices de leitura', () => {
  it('banco novo nasce com todos os índices e na v33', () => {
    const db = new Database(':memory:')
    db.pragma('foreign_keys = ON')
    initializeDatabase(db)
    expect(LATEST_VERSION).toBe(34)
    expect(currentVersion(db)).toBe(34)
    const names = indexNames(db)
    for (const index of ATLAS_INDEXES) {
      expect(names.has(index.name), index.name).toBe(true)
    }
    expect(ATLAS_INDEXES.length).toBeGreaterThanOrEqual(30)
  })

  it('idempotente e seguro em banco hostil sem as tabelas', () => {
    const db = new Database(':memory:')
    // Banco estranho: só uma tabela com nome conhecido, sem colunas.
    db.exec(`CREATE TABLE map_pins (id TEXT PRIMARY KEY)`)
    expect(() => ensure0664(db)).not.toThrow()
    expect(indexNames(db).has('idx_map_pins_map')).toBe(false)
    // Rodar de novo no banco normal não quebra nem duplica.
    const db2 = new Database(':memory:')
    db2.pragma('foreign_keys = ON')
    initializeDatabase(db2)
    expect(() => {
      ensure0664(db2)
      initializeDatabase(db2)
    }).not.toThrow()
  })

  it('uso real continua igual: criar, listar e apagar mundo', () => {
    const db = new Database(':memory:')
    db.pragma('foreign_keys = ON')
    initializeDatabase(db)
    const world = createWorld(db, { name: 'Mundo' })
    createCard(db, { worldId: world.id, title: 'Ana' })
    expect(listCards(db, world.id)).toHaveLength(1)
    removeWorld(db, world.id)
    expect(listCards(db, world.id)).toHaveLength(0)
  })

  it('índice nasce na abertura, depois das tabelas', () => {
    const initialize = readSource('packages', 'core', 'src', 'db', 'initialize.ts')
    expect(initialize).toContain('ensure0664(db)')
    expect(initialize.indexOf('ensure0652(db)')).toBeLessThan(initialize.indexOf('ensure0664(db)'))
  })

  it('versão raiz 1.0.17', () => {
    const pkg = JSON.parse(readSource('package.json')) as { version: string }
    const lock = JSON.parse(readSource('package-lock.json')) as {
      version: string
      packages: Record<string, { version: string }>
    }
    expect(pkg.version).toBe('1.0.37')
    expect(lock.version).toBe('1.0.37')
    expect(lock.packages[''].version).toBe('1.0.37')
  })
})
