import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { runMigrations } from '@atlas/core/db/migrations'
import { createCard, createWorld } from '@atlas/core/services/store'
import { restoreCardDelete, snapshotCardDelete } from '@atlas/core/services/undo'

function openTestDb(): Database.Database {
  const db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db)
  return db
}

describe('undo por id estável (nunca rowid)', () => {
  it('restaura o link para o card certo mesmo após criar outro card', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo' })
    const cardA = createCard(db, { worldId: world.id, title: 'Personagem A' })
    const cardB = createCard(db, { worldId: world.id, title: 'Personagem B' })
    db.prepare(`INSERT INTO card_links (source_card_id, target_card_id, relation) VALUES (?, ?, 'aliado')`).run(cardB.id, cardA.id)

    const snapshot = snapshotCardDelete(db, cardA.id)
    expect(snapshot).not.toBeNull()
    db.prepare(`DELETE FROM cards WHERE id = ?`).run(cardA.id)
    // Cria um card novo entre a exclusão e o Ctrl+Z (o cenário que quebrava
    // o antigo, que guardava rowid reutilizável).
    const cardC = createCard(db, { worldId: world.id, title: 'Personagem C' })
    expect(cardC.id).not.toBe(cardA.id)

    restoreCardDelete(db, snapshot!)
    const links = db.prepare(`SELECT * FROM card_links WHERE source_card_id = ?`).all(cardB.id) as { target_card_id: string }[]
    expect(links).toHaveLength(1)
    expect(links[0].target_card_id).toBe(cardA.id)
    expect(links[0].target_card_id).not.toBe(cardC.id)
    db.close()
  })
})
