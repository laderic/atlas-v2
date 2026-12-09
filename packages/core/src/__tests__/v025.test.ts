import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { runMigrations } from '@atlas/core/db/migrations'
import { docText } from '@atlas/core/services/content'
import { createCard, createWorld, normalizeMentionContent } from '@atlas/core/services/store'

function openTestDb(): Database.Database {
  const db = new Database(':memory:')
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  runMigrations(db)
  return db
}

describe('menções grudadas já salvas são normalizadas na abertura (0.2.5)', () => {
  it('separa as menções grudadas, tira as duplicadas e resincroniza os links', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Starm' })
    const mago = createCard(db, { worldId: world.id, title: 'Mago' })
    const elkasia = createCard(db, { worldId: world.id, title: 'Elkasia' })
    const runica = createCard(db, { worldId: world.id, title: 'Magia Runica' })
    const blanka = createCard(db, { worldId: world.id, title: 'Blanka glavo' })
    // Simula o card "Vicente Viscond" como estava no banco do laderic:
    // menções grudadas e repetidas num parágrafo só no fim do texto.
    const vicente = createCard(db, { worldId: world.id, title: 'Vicente Viscond' })
    const glued = {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'O ' }] },
        {
          type: 'paragraph',
          content: [
            { type: 'mention', attrs: { id: mago.id, label: 'Mago' } },
            { type: 'mention', attrs: { id: elkasia.id, label: 'Elkasia' } },
            { type: 'mention', attrs: { id: mago.id, label: 'Mago' } },
            { type: 'mention', attrs: { id: runica.id, label: 'Magia Runica' } },
            { type: 'mention', attrs: { id: runica.id, label: 'Magia Runica' } },
            { type: 'mention', attrs: { id: blanka.id, label: 'Blanka glavo' } },
          ],
        },
      ],
    }
    db.prepare(`UPDATE cards SET content = ? WHERE id = ?`).run(JSON.stringify(glued), vicente.id)

    normalizeMentionContent(db)

    const row = db.prepare(`SELECT content FROM cards WHERE id = ?`).get(vicente.id) as { content: string }
    const content = JSON.parse(row.content) as Parameters<typeof docText>[0]
    expect(docText(content)).toBe('O \n@Mago @Elkasia @Magia Runica @Blanka glavo')
    // Os links foram resincronizados: um por card mencionado, sem duplicar.
    const links = db.prepare(`SELECT target_card_id AS id FROM card_links WHERE source_card_id = ? AND relation = 'mention'`).all(vicente.id) as { id: string }[]
    expect(links.map((l) => l.id).sort()).toEqual([blanka.id, elkasia.id, mago.id, runica.id].sort())
    // Idempotente: rodar de novo não muda nada.
    const before = db.prepare(`SELECT content FROM cards WHERE id = ?`).get(vicente.id) as { content: string }
    normalizeMentionContent(db)
    const after = db.prepare(`SELECT content FROM cards WHERE id = ?`).get(vicente.id) as { content: string }
    expect(after.content).toBe(before.content)
  })

  it('não mexe em cards que já estão certos', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Starm' })
    const card = createCard(db, { worldId: world.id, title: 'Herói' })
    const before = db.prepare(`SELECT content FROM cards WHERE id = ?`).get(card.id) as { content: string }
    normalizeMentionContent(db)
    const after = db.prepare(`SELECT content FROM cards WHERE id = ?`).get(card.id) as { content: string }
    expect(after.content).toBe(before.content)
  })
})
