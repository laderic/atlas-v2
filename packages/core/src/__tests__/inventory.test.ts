import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { runMigrations } from '@atlas/core/db/migrations'
import { inventoryCandidates, inventoryOf, isUniqueItem } from '@atlas/core/services/inventory'
import {
  applyQuantityRule,
  createCard,
  createWorld,
  listCardTypes,
  normalizeQuantityField,
  QTY_FIELD,
  updateCard,
} from '@atlas/core/services/store'

function openTestDb(): Database.Database {
  const db = new Database(':memory:')
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  runMigrations(db)
  return db
}

describe('quantidade só no tipo Item (0.2.2)', () => {
  it('mundos novos nascem com quantidade só no Item', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo Qtd' })
    const types = listCardTypes(db, world.id)
    const item = types.find((t) => t.name === 'Item')!
    expect(item.schema.some((f) => f.key === 'quantidade')).toBe(true)
    expect(item.schema.find((f) => f.key === 'quantidade')).toEqual(QTY_FIELD)
    for (const t of types.filter((x) => x.name !== 'Item')) {
      expect(t.schema.some((f) => f.key === 'quantidade')).toBe(false)
    }
    db.close()
  })

  it('normalizeQuantityField tira a quantidade dos outros tipos e põe no Item', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo Antigo' })
    // Simula o banco do Atlas antigo: quantidade em TODOS os tipos, e o
    // Item sem ela.
    const types = listCardTypes(db, world.id)
    for (const t of types) {
      const schema = t.name === 'Item' ? t.schema.filter((f) => f.key !== 'quantidade') : [...t.schema, QTY_FIELD]
      db.prepare(`UPDATE card_types SET schema = ? WHERE id = ?`).run(JSON.stringify(schema), t.id)
    }
    normalizeQuantityField(db)
    const fixed = listCardTypes(db, world.id)
    expect(fixed.find((t) => t.name === 'Item')!.schema.some((f) => f.key === 'quantidade')).toBe(true)
    for (const t of fixed.filter((x) => x.name !== 'Item')) {
      expect(t.schema.some((f) => f.key === 'quantidade')).toBe(false)
    }
    // Idempotente: rodar de novo não muda nada.
    normalizeQuantityField(db)
    db.close()
  })

  it('a regra vale na criação de tipos customizados', () => {
    expect(applyQuantityRule('Espécie', [{ key: 'quantidade', label: 'Quantidade', kind: 'select', options: ['Único', 'Muitos'] }])).toEqual([])
    expect(applyQuantityRule('Item', [])).toEqual([QTY_FIELD])
    expect(applyQuantityRule(' item ', [])).toEqual([QTY_FIELD])
  })

  it('o dado antigo de quantidade continua no banco, sem aparecer no schema', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo Velho' })
    const personagem = listCardTypes(db, world.id).find((t) => t.name === 'Personagem')!
    const card = createCard(db, { worldId: world.id, title: 'Aria', typeId: personagem.id, properties: { quantidade: 'Único' } })
    // O editor não mostra (não está no schema), mas o dado não foi apagado.
    expect(card.properties.quantidade).toBe('Único')
    const updated = updateCard(db, card.id, { title: 'Aria Stark' })
    expect(updated.properties.quantidade).toBe('Único')
    db.close()
  })
})

describe('inventário do card (0.2.2)', () => {
  function seed() {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo Inv' })
    const types = listCardTypes(db, world.id)
    const personagem = types.find((t) => t.name === 'Personagem')!
    const item = types.find((t) => t.name === 'Item')!
    const hero = createCard(db, { worldId: world.id, title: 'Herói', typeId: personagem.id })
    const ally = createCard(db, { worldId: world.id, title: 'Aliada', typeId: personagem.id })
    const espada = createCard(db, { worldId: world.id, title: 'Espada Única', typeId: item.id, properties: { quantidade: 'Único' } })
    const pocao = createCard(db, { worldId: world.id, title: 'Poção', typeId: item.id, properties: { quantidade: 'Muitos' } })
    const lugar = createCard(db, { worldId: world.id, title: 'Taverna', typeId: types.find((t) => t.name === 'Lugar')!.id })
    return { db, world, hero, ally, espada, pocao, lugar }
  }

  it('isUniqueItem reconhece "Único" e 1', () => {
    expect(isUniqueItem({ quantidade: 'Único' })).toBe(true)
    expect(isUniqueItem({ quantidade: 'único' })).toBe(true)
    expect(isUniqueItem({ quantidade: 1 })).toBe(true)
    expect(isUniqueItem({ quantidade: 'Muitos' })).toBe(false)
    expect(isUniqueItem({})).toBe(false)
    expect(isUniqueItem(undefined)).toBe(false)
  })

  it('só Itens aparecem como opção de inventário', () => {
    const { db, hero, espada, pocao, lugar } = seed()
    const options = inventoryCandidates([hero, espada, pocao, lugar], listCardTypes(db, hero.worldId), hero.id)
    expect(options.map((c) => c.id).sort()).toEqual([espada.id, pocao.id].sort())
    db.close()
  })

  it('Item único some da lista quando já está no inventário de outro card', () => {
    const { db, hero, ally, espada, pocao } = seed()
    // A Aliada já pegou a Espada Única.
    updateCard(db, ally.id, { properties: { inventario: [espada.id, pocao.id] } })
    const fromDb = [hero, ally, espada, pocao].map((c) => {
      const row = db.prepare(`SELECT * FROM cards WHERE id = ?`).get(c.id) as Record<string, unknown>
      return { ...c, properties: JSON.parse(String(row.properties)) as Record<string, unknown> }
    })
    const options = inventoryCandidates(fromDb, listCardTypes(db, hero.worldId), hero.id)
    // A Poção (Muitos) continua; a Espada Única não.
    expect(options.map((c) => c.id)).toEqual([pocao.id])
    db.close()
  })

  it('o banco recusa inventário com não-Item e com Item único já usado', () => {
    const { db, hero, ally, espada, pocao, lugar } = seed()
    updateCard(db, ally.id, { properties: { inventario: [espada.id] } })
    // Lugar não é Item: fora. Espada Única já usada pela Aliada: fora.
    // Poção (Muitos): dentro.
    const updated = updateCard(db, hero.id, { properties: { inventario: [lugar.id, espada.id, pocao.id] } })
    expect(inventoryOf(updated)).toEqual([pocao.id])
    db.close()
  })
})
