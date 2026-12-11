import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { initializeDatabase } from '@atlas/core/db/initialize'
import { createCard, createWorld, listCards, listWorlds } from '@atlas/core/services/store'
import { searchCards } from '@atlas/core/services/links'
import { docFromText } from '@atlas/core/services/content'
import {
  buildWorldManifest,
  importWorldManifest,
  verifyManifest,
  type BackupManifest,
} from '@atlas/core/services/worldTransfer'
import { translate } from '@atlas/core/locales'

/**
 * 0.7.0 — fundação do mobile: o core passa a falar com o banco pela
 * interface `SqliteDatabase` (desktop: better-sqlite3; celular: SQLite
 * WASM), a abertura lógica vira `initializeDatabase` compartilhada e a
 * transferência de mundo (manifesto do .zip) sai do código de disco para
 * `worldTransfer.ts`, para o celular importar/exportar o mesmo formato
 * que o PC gera.
 */

function freshDb(): Database.Database {
  const db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  initializeDatabase(db)
  return db
}

describe('0.7.0 — initializeDatabase', () => {
  it('prepara um banco novo e é idempotente (rodar de novo não quebra nem apaga)', () => {
    const db = freshDb()
    const world = createWorld(db, { name: 'Asthalia' })
    createCard(db, { worldId: world.id, title: 'Gali Marborda' })
    initializeDatabase(db)
    expect(listWorlds(db).map((w) => w.name)).toEqual(['Asthalia'])
    expect(listCards(db, world.id)).toHaveLength(1)
    db.close()
  })
})

describe('0.7.0 — transferência de mundo sem disco (worldTransfer)', () => {
  it('manifesto de um mundo importa em outro banco e o card fica buscável', () => {
    const pc = freshDb()
    const world = createWorld(pc, { name: 'Asthalia' })
    createCard(pc, {
      worldId: world.id,
      title: 'Dragão de Gali',
      content: docFromText('Um dragão antigo guarda a baía.'),
    })
    createCard(pc, { worldId: world.id, title: 'Porto' })

    const { manifest, mediaFilePaths } = buildWorldManifest(pc, world.id)
    expect(manifest.scope).toBe('world')
    expect(manifest.worldName).toBe('Asthalia')
    expect(mediaFilePaths).toEqual([])
    expect(verifyManifest(manifest)).toEqual([])

    const phone = freshDb()
    const summary = importWorldManifest(phone, manifest)
    expect(summary.worldsImported).toBe(1)
    expect(summary.cardsImported).toBe(2)
    expect(listWorlds(phone).map((w) => w.name)).toEqual(['Asthalia'])
    // O índice FTS5 não viaja no manifesto: a importação reindexa.
    expect(searchCards(phone, world.id, 'dragao').map((c) => c.title)).toEqual(['Dragão de Gali'])

    // Reimportar o mesmo mundo não duplica nada.
    const again = importWorldManifest(phone, manifest)
    expect(again.worldsSkipped).toBe(1)
    expect(again.cardsImported).toBe(0)
    expect(listCards(phone, world.id)).toHaveLength(2)
    pc.close()
    phone.close()
  })

  it('mundo inexistente na exportação é erro claro', () => {
    const db = freshDb()
    expect(() => buildWorldManifest(db, 'nao-existe')).toThrow('world-not-found')
    db.close()
  })

  it('verifyManifest aponta formato, versão e escopo inválidos por código', () => {
    const base = { format: 'atlas-backup', version: 2, createdAt: 0, tables: {} } as unknown as BackupManifest
    expect(verifyManifest({ ...base, format: 'outro' as never })).toContain('backup-formato-invalido')
    expect(verifyManifest({ ...base, version: 99 as never })).toContain('backup-versao-nao-suportada')
    expect(verifyManifest({ ...base, scope: 'world' })).toContain('backup-mundo-sem-id')
    expect(verifyManifest(null as never)).toEqual(['backup-formato-invalido'])
  })
})

describe('0.7.0 — textos do mobile no dicionário tipado', () => {
  it('chaves mobile existem em português e inglês', () => {
    expect(translate('pt-BR', 'mobile.nav.worlds')).toBe('Mundos')
    expect(translate('en', 'mobile.nav.worlds')).toBe('Worlds')
    expect(translate('pt-BR', 'mobile.worlds.cardsCount.other', { count: 3 })).toBe('3 cards')
    expect(translate('en', 'mobile.import.done', { name: 'Asthalia', count: 2 })).toContain('Asthalia')
  })
})
