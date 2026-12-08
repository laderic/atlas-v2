import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { runMigrations } from '@atlas/core/db/migrations'
import { addMention, setTags } from '@atlas/core/services/content'
import { listBacklinks, listMentions, listWorldTags, searchCards } from '@atlas/core/services/links'
import { createCard, createWorld, removeCard, updateCard } from '@atlas/core/services/store'
import { restoreCardDelete, snapshotCardDelete } from '@atlas/core/services/undo'

function openTestDb(): Database.Database {
  const db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db)
  return db
}

describe('menções, backlinks e tags', () => {
  it('sincroniza card_links ao criar/editar e lista backlinks', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo' })
    const aria = createCard(db, { worldId: world.id, title: 'Aria' })
    const bram = createCard(db, { worldId: world.id, title: 'Bram' })
    const quest = createCard(db, {
      worldId: world.id,
      title: 'A missão',
      content: addMention({ type: 'doc', content: [{ type: 'paragraph' }] }, aria.id, 'Aria'),
    })
    expect(listMentions(db, quest.id).map((c) => c.id)).toEqual([aria.id])
    expect(listBacklinks(db, aria.id).map((c) => c.id)).toEqual([quest.id])
    expect(listBacklinks(db, bram.id)).toEqual([])

    // Editar para mencionar outro card troca os links (nunca acumula).
    const updated = updateCard(db, quest.id, {
      content: addMention({ type: 'doc', content: [{ type: 'paragraph' }] }, bram.id, 'Bram'),
    })
    expect(listMentions(db, updated.id).map((c) => c.id)).toEqual([bram.id])
    expect(listBacklinks(db, aria.id)).toEqual([])

    // Menção a card inexistente é ignorada; auto-menção também.
    const ghost = updateCard(db, quest.id, {
      content: addMention(addMention({ type: 'doc', content: [{ type: 'paragraph' }] }, 'nao-existe', 'Fantasma'), quest.id, 'A missão'),
    })
    expect(listMentions(db, ghost.id)).toEqual([])
    db.close()
  })

  it('excluir o card mencionado apaga o link (CASCADE) e o backlink some', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo' })
    const aria = createCard(db, { worldId: world.id, title: 'Aria' })
    createCard(db, {
      worldId: world.id,
      title: 'Missão',
      content: addMention({ type: 'doc', content: [{ type: 'paragraph' }] }, aria.id, 'Aria'),
    })
    removeCard(db, aria.id)
    const links = db.prepare(`SELECT * FROM card_links`).all()
    expect(links).toEqual([])
    db.close()
  })

  it('tags do mundo com contagem, sem duplicar por card', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo' })
    createCard(db, {
      worldId: world.id,
      title: 'Um',
      content: setTags({ type: 'doc', content: [{ type: 'paragraph' }] }, ['Magia', 'Reino']),
    })
    createCard(db, {
      worldId: world.id,
      title: 'Dois',
      content: setTags({ type: 'doc', content: [{ type: 'paragraph' }] }, ['magia']),
    })
    expect(listWorldTags(db, world.id)).toEqual([
      { tag: 'magia', count: 2 },
      { tag: 'reino', count: 1 },
    ])
    db.close()
  })
})

describe('busca FTS5 na interface', () => {
  it('acha por título, corpo e tag; ignora acento e entrada inválida', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo' })
    const a = createCard(db, { worldId: world.id, title: 'Aria da Floresta', content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'guardiã do bosque antigo' }] }] } })
    const b = createCard(db, { worldId: world.id, title: 'Bram', content: setTags({ type: 'doc', content: [{ type: 'paragraph' }] }, ['magia']) })
    expect(searchCards(db, world.id, 'aria').map((c) => c.id)).toEqual([a.id])
    expect(searchCards(db, world.id, 'bosque').map((c) => c.id)).toEqual([a.id])
    expect(searchCards(db, world.id, 'guardia').map((c) => c.id)).toEqual([a.id])
    expect(searchCards(db, world.id, 'magia').map((c) => c.id)).toEqual([b.id])
    expect(searchCards(db, world.id, 'zzz').map((c) => c.id)).toEqual([])
    expect(searchCards(db, world.id, '"; DROP TABLE cards; --')).toEqual([])
    expect(searchCards(db, world.id, '')).toEqual([])
    db.close()
  })
})

describe('undo com reindexação', () => {
  it('o card restaurado volta a aparecer na busca', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo' })
    const card = createCard(db, { worldId: world.id, title: 'Tesouro Perdido' })
    const snapshot = snapshotCardDelete(db, card.id)
    expect(snapshot).not.toBeNull()
    removeCard(db, card.id)
    expect(searchCards(db, world.id, 'tesouro')).toEqual([])
    restoreCardDelete(db, snapshot!)
    expect(searchCards(db, world.id, 'tesouro').map((c) => c.id)).toEqual([card.id])
    db.close()
  })
})
