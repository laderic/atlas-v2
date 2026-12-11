import { describe, expect, it } from 'vitest'
import {
  createBook,
  createCard,
  createChapter,
  createTimelineEvent,
  createWorld,
  defaultCalendar,
  docFromText,
  initializeDatabase,
  listBirthdays,
  listCards,
  listChapters,
  listTimelineEvents,
  listWorlds,
  saveCalendar,
  searchCards,
  updateChapter,
} from '@atlas/core'
import { WasmSqliteDatabase } from './adapter'
import { buildWorldZip, importWorldZip } from '../lib/transfer'

/**
 * 0.7.0 — o adaptador WASM do mobile rodando os serviços de verdade do
 * núcleo: mesmo esquema, mesmas migrações, busca FTS5, transações com
 * rollback/aninhamento e o .zip do mundo indo e voltando. É o mesmo
 * código que roda no celular; aqui ele roda no Node para ser provado.
 */

async function freshDb(): Promise<WasmSqliteDatabase> {
  const db = await WasmSqliteDatabase.open()
  db.pragma('foreign_keys = ON')
  initializeDatabase(db)
  return db
}

describe('adaptador SQLite WASM (mobile)', () => {
  it('cria mundo e card pelos serviços do núcleo e busca com FTS5', async () => {
    const db = await freshDb()
    const world = createWorld(db, { name: 'Asthalia' })
    createCard(db, {
      worldId: world.id,
      title: 'Dragão de Gali',
      content: docFromText('Um dragão antigo guarda a baía de Gali Marborda.'),
    })
    expect(listWorlds(db)).toHaveLength(1)
    expect(listCards(db, world.id)).toHaveLength(1)
    expect(searchCards(db, world.id, 'dragao').map((c) => c.title)).toEqual(['Dragão de Gali'])
    expect(searchCards(db, world.id, 'marborda')).toHaveLength(1)
    db.close()
  })

  it('pragma responde como o better-sqlite3 (linhas e simple)', async () => {
    const db = await freshDb()
    const cols = db.pragma('table_info(cards)') as { name: string }[]
    expect(cols.map((c) => c.name)).toContain('title')
    expect(db.pragma('integrity_check', { simple: true })).toBe('ok')
    expect(typeof db.pragma('user_version', { simple: true })).toBe('number')
    db.close()
  })

  it('transação faz rollback no erro e aninha com savepoint', async () => {
    const db = await freshDb()
    const world = createWorld(db, { name: 'Asthalia' })
    expect(() =>
      db.transaction(() => {
        createCard(db, { worldId: world.id, title: 'Some no rollback' })
        throw new Error('boom')
      })(),
    ).toThrow('boom')
    expect(listCards(db, world.id)).toHaveLength(0)

    db.transaction(() => {
      createCard(db, { worldId: world.id, title: 'Fica' })
      expect(() =>
        db.transaction(() => {
          createCard(db, { worldId: world.id, title: 'Some no savepoint' })
          throw new Error('boom interno')
        })(),
      ).toThrow('boom interno')
    })()
    expect(listCards(db, world.id).map((c) => c.title)).toEqual(['Fica'])
    db.close()
  })

  it('serializa e reabre dos bytes com os dados intactos', async () => {
    const db = await freshDb()
    const world = createWorld(db, { name: 'Asthalia' })
    createCard(db, { worldId: world.id, title: 'Porto' })
    const bytes = db.exportBytes()
    expect(bytes.length).toBeGreaterThan(0)
    db.close()

    const reopened = await WasmSqliteDatabase.open(bytes)
    reopened.pragma('foreign_keys = ON')
    initializeDatabase(reopened)
    expect(listWorlds(reopened).map((w) => w.name)).toEqual(['Asthalia'])
    expect(listCards(reopened, world.id).map((c) => c.title)).toEqual(['Porto'])
    reopened.close()
  })

  it('bytes corrompidos não abrem como banco vazio', async () => {
    const garbage = new TextEncoder().encode('isto não é um banco sqlite de verdade, é texto solto')
    const db = await WasmSqliteDatabase.open(garbage).catch(() => null)
    if (db) {
      // Alguns bytes "abrem" preguiçosamente: a preparação tem que falhar.
      expect(() => initializeDatabase(db)).toThrow()
      db.close()
    }
  })
})

describe('transferência de mundo no mobile (.zip)', () => {
  it('exporta um mundo e importa em outro banco, sem duplicar', async () => {
    const pc = await freshDb()
    const world = createWorld(pc, { name: 'Asthalia' })
    createCard(pc, {
      worldId: world.id,
      title: 'Dragão de Gali',
      content: docFromText('Um dragão antigo guarda a baía.'),
    })

    const { fileName, bytes } = await buildWorldZip(pc, world.id)
    expect(fileName).toContain('Asthalia')

    const phone = await freshDb()
    const result = await importWorldZip(phone, bytes)
    expect(result.worldsImported).toBe(1)
    expect(result.cardsImported).toBe(1)
    expect(result.worldName).toBe('Asthalia')
    expect(searchCards(phone, world.id, 'dragao')).toHaveLength(1)

    const again = await importWorldZip(phone, bytes)
    expect(again.worldsSkipped).toBe(1)
    expect(listCards(phone, world.id)).toHaveLength(1)
    pc.close()
    phone.close()
  })

  it('arquivo que não é zip do Atlas é recusado com código', async () => {
    const db = await freshDb()
    await expect(importWorldZip(db, new TextEncoder().encode('oi'))).rejects.toThrow(
      'backup-zip-invalido',
    )
    db.close()
  })
})

describe('0.7.1 — linha do tempo, aniversários e escrita no WASM', () => {
  it('eventos, nascimento e capítulo rodam pelos serviços do núcleo no celular', async () => {
    const db = await freshDb()
    const world = createWorld(db, { name: 'Asthalia' })
    const cal = defaultCalendar()
    cal.currentDate = { day: 20, month: 11, year: 340 }
    saveCalendar(db, world.id, cal)

    createCard(db, {
      worldId: world.id,
      title: 'Kael',
      properties: { nascimento: { day: 5, month: 0, year: 306 } },
    })
    const [birthday] = listBirthdays(db, world.id)
    expect(birthday.daysUntil).toBe(15)
    expect(birthday.nextAge).toBe(35)

    createTimelineEvent(db, world.id, { title: 'Fundação', day: 1, month: 0, year: 300 })
    expect(listTimelineEvents(db, world.id).map((e) => e.title)).toEqual(['Fundação'])

    const book = createBook(db, world.id, { title: 'Crônicas' })
    const chapter = createChapter(db, book.id, { title: 'A chegada' })
    updateChapter(db, chapter.id, { content: 'Era uma vez em Gali.' })
    expect(listChapters(db, book.id)[0].content).toBe('Era uma vez em Gali.')
    db.close()
  })
})
