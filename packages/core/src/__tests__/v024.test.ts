import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { runMigrations } from '@atlas/core/db/migrations'
import {
  DEFAULT_CARD_TYPES,
  createCard,
  createCardType,
  createWorld,
  ensureDefaultCardTypes,
  listCardTypes,
} from '@atlas/core/services/store'

function openTestDb(): Database.Database {
  const db = new Database(':memory:')
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  runMigrations(db)
  return db
}

describe('tipos padrão em mundos antigos (0.2.4)', () => {
  it('mundo antigo com 5 tipos ganha os 14 atuais, sem duplicar e sem apagar nada', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo Velho' })
    // Simula o mundo como era antes da 0.2.3: só os 5 tipos originais,
    // mais um tipo customizado do usuário e um card. O setup usa SQL
    // direto: listCardTypes se autocura e recriaria os tipos apagados.
    const keep = ['Personagem', 'Lugar', 'Facção', 'Item', 'Criatura']
    const rows = db.prepare(`SELECT id, name FROM card_types WHERE world_id = ?`).all(world.id) as { id: string; name: string }[]
    for (const t of rows) {
      if (!keep.includes(t.name)) db.prepare(`DELETE FROM card_types WHERE id = ?`).run(t.id)
    }
    const custom = createCardType(db, { worldId: world.id, name: 'Clã', icon: 'users', color: '#888', schema: [] })
    const personagemId = db.prepare(`SELECT id FROM card_types WHERE world_id = ? AND name = 'Personagem'`).get(world.id) as { id: string }
    const card = createCard(db, { worldId: world.id, title: 'Herói', typeId: personagemId.id })
    expect(db.prepare(`SELECT COUNT(*) AS n FROM card_types WHERE world_id = ?`).get(world.id) as { n: number }).toEqual({ n: 6 }) // 5 antigos + 1 customizado

    ensureDefaultCardTypes(db)

    const names = listCardTypes(db, world.id).map((t) => t.name)
    expect(names).toHaveLength(15) // 14 padrão + 1 customizado
    for (const t of DEFAULT_CARD_TYPES) expect(names).toContain(t.name)
    expect(names).toContain('Clã')
    expect(new Set(names).size).toBe(names.length)
    // O card continua no seu tipo e o tipo customizado continua lá.
    expect(db.prepare(`SELECT type_id FROM cards WHERE id = ?`).get(card.id)).toBeTruthy()
    expect(listCardTypes(db, world.id).find((t) => t.id === custom.id)?.name).toBe('Clã')

    // Idempotente: rodar de novo não duplica nada.
    ensureDefaultCardTypes(db)
    expect(listCardTypes(db, world.id)).toHaveLength(15)
    db.close()
  })

  it('listCardTypes se autocura: mundo antigo já lista os 14 sem chamar ensure', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo Velho' })
    for (const t of listCardTypes(db, world.id)) {
      if (!['Personagem', 'Lugar'].includes(t.name)) db.prepare(`DELETE FROM card_types WHERE id = ?`).run(t.id)
    }
    // listCardTypes chama o ensure por dentro.
    expect(listCardTypes(db, world.id)).toHaveLength(DEFAULT_CARD_TYPES.length)
    db.close()
  })
})
