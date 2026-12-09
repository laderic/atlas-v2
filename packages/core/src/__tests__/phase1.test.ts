import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { runMigrations } from '@atlas/core/db/migrations'
import { setTags } from '@atlas/core/services/content'
import {
  createCard,
  createCardType,
  createFolder,
  createWorld,
  getWorld,
  getWorldStats,
  listCards,
  listCardTypes,
  listFolders,
  removeCardType,
  removeFolder,
  updateCard,
  updateCardType,
  updateFolder,
  updateWorld,
} from '@atlas/core/services/store'

function openTestDb(): Database.Database {
  const db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  runMigrations(db)
  return db
}

describe('mundos — Fase 1', () => {
  it('mundo novo nasce com os 14 tipos padrão e capa vazia', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Brinefall' })
    expect(world.coverMediaId).toBeNull()
    expect(listCardTypes(db, world.id).map((t) => t.name)).toEqual([
      'Artefatos',
      'Conhecimentos',
      'Criatura',
      'Doença',
      'Facção',
      'Flora',
      'Idioma',
      'Item',
      'Lendas',
      'Lugar',
      'Magia',
      'Personagem',
      'Profissão',
      'Religião',
    ])
    db.close()
  })

  it('cada tipo padrão tem ícone próprio, incluindo os 7 novos da 0.2.3', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Brinefall' })
    const types = listCardTypes(db, world.id)
    expect(types.every((t) => t.icon && t.icon.length > 0)).toBe(true)
    const byName = new Map(types.map((t) => [t.name, t.icon]))
    expect(byName.get('Magia')).toBe('sparkles')
    expect(byName.get('Doença')).toBe('pill')
    expect(byName.get('Idioma')).toBe('languages')
    expect(byName.get('Flora')).toBe('leaf')
    expect(byName.get('Artefatos')).toBe('shield')
    expect(byName.get('Profissão')).toBe('briefcase')
    expect(byName.get('Religião')).toBe('temple')
    expect(byName.has('Desconhecido')).toBe(false)
    expect(byName.has('Lendas/Conhecimentos')).toBe(false)
    expect(byName.has('Planta')).toBe(false)
    db.close()
  })

  it('atualiza nome, descrição, tema e capa; nome vazio é recusado', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Velho' })
    // A capa precisa ser uma mídia real (FK): insere uma linha mínima.
    db.prepare(`INSERT INTO media (id, world_id, file_path, type, name) VALUES ('midia-1', ?, 'ab/abc.png', 'image', 'capa.png')`).run(world.id)
    const updated = updateWorld(db, world.id, { name: ' Novo ', description: 'Um reino', theme: 'parchment', coverMediaId: 'midia-1' })
    expect(updated.name).toBe('Novo')
    expect(updated.description).toBe('Um reino')
    expect(updated.theme).toBe('parchment')
    expect(updated.coverMediaId).toBe('midia-1')
    expect(getWorld(db, world.id)?.coverMediaId).toBe('midia-1')
    expect(() => updateWorld(db, world.id, { coverMediaId: 'inexistente' })).toThrow('cover-media-not-found')
    expect(() => updateWorld(db, world.id, { name: '   ' })).toThrow('world-name-required')
    db.close()
  })

  it('estatísticas: totais, contagem por tipo e recentes', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo' })
    const types = listCardTypes(db, world.id)
    const personagem = types.find((t) => t.name === 'Personagem')!
    createCard(db, { worldId: world.id, title: 'Aria', typeId: personagem.id })
    createCard(db, { worldId: world.id, title: 'Bram', typeId: personagem.id })
    createCard(db, { worldId: world.id, title: 'Nota solta' })
    const stats = getWorldStats(db, world.id)
    expect(stats.totalCards).toBe(3)
    expect(stats.totalTypes).toBe(14)
    expect(stats.byType.find((t) => t.name === 'Personagem')?.count).toBe(2)
    expect(stats.byType.find((t) => t.name === 'Sem tipo')?.count).toBe(1)
    expect(stats.recent.map((c) => c.title)).toEqual(['Nota solta', 'Bram', 'Aria'])
    expect(() => getWorldStats(db, 'inexistente')).toThrow('world-not-found')
    db.close()
  })
})

describe('tipos de card customizados', () => {
  it('cria, edita e exclui; excluir deixa os cards "Sem tipo"', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo' })
    const type = createCardType(db, {
      worldId: world.id,
      name: 'Feitiço',
      icon: 'sparkles',
      color: '#7fb7a4',
      schema: [
        { key: 'nivel', label: 'Nível', kind: 'number' },
        { key: 'escola', label: 'Escola', kind: 'select', options: ['Fogo', 'Água'] },
        { key: 'invalido', label: 'X', kind: 'banana' as never },
        { key: 'nivel', label: 'Duplicado', kind: 'text' },
      ],
    })
    // Schema sujo é limpo: kind inválido e chave duplicada somem.
    expect(type.schema.map((f) => f.key)).toEqual(['nivel', 'escola'])
    const card = createCard(db, { worldId: world.id, title: 'Bola de Fogo', typeId: type.id, properties: { nivel: 3, escola: 'Fogo', fora: 'x' } })
    expect(card.properties).toEqual({ nivel: 3, escola: 'Fogo' })
    const renamed = updateCardType(db, type.id, { name: 'Magia' })
    expect(renamed.name).toBe('Magia')
    expect(() => createCardType(db, { worldId: world.id, name: '  ' })).toThrow('card-type-name-required')
    removeCardType(db, type.id)
    expect(listCards(db, world.id)[0].typeId).toBeNull()
    db.close()
  })

  it('trocar o tipo e as properties no mesmo patch valida contra o tipo novo', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo' })
    const a = createCardType(db, { worldId: world.id, name: 'A', schema: [{ key: 'a', label: 'A', kind: 'text' }] })
    const b = createCardType(db, { worldId: world.id, name: 'B', schema: [{ key: 'b', label: 'B', kind: 'number' }] })
    const card = createCard(db, { worldId: world.id, title: 'C', typeId: a.id, properties: { a: 'x' } })
    const updated = updateCard(db, card.id, { typeId: b.id, properties: { b: 7, a: 'descartado' } })
    expect(updated.typeId).toBe(b.id)
    expect(updated.properties).toEqual({ b: 7 })
    db.close()
  })
})

describe('pastas', () => {
  it('cria, edita e exclui; cards da pasta excluída ficam sem pasta', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo' })
    const folder = createFolder(db, { worldId: world.id, name: 'Personagens', color: '#e0a96d' })
    expect(listFolders(db, world.id).map((f) => f.name)).toEqual(['Personagens'])
    const sub = createFolder(db, { worldId: world.id, name: 'Heróis', parentId: folder.id })
    expect(sub.parentId).toBe(folder.id)
    expect(() => createFolder(db, { worldId: world.id, name: 'X', parentId: 'inexistente' })).toThrow('folder-parent-not-found')
    const card = createCard(db, { worldId: world.id, title: 'Aria', folderId: folder.id })
    expect(updateFolder(db, folder.id, { name: 'Povo' }).name).toBe('Povo')
    removeFolder(db, folder.id)
    expect(listCards(db, world.id)[0].folderId).toBeNull()
    expect(card.id).toBeTruthy()
    db.close()
  })
})

describe('lista de cards com filtros', () => {
  it('filtra por tipo, pasta e tag', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo' })
    const types = listCardTypes(db, world.id)
    const personagem = types.find((t) => t.name === 'Personagem')!
    const folder = createFolder(db, { worldId: world.id, name: 'Povo' })
    createCard(db, { worldId: world.id, title: 'Aria', typeId: personagem.id, folderId: folder.id, content: setTags({ type: 'doc', content: [{ type: 'paragraph' }] }, ['magia']) })
    createCard(db, { worldId: world.id, title: 'Bram', typeId: personagem.id })
    createCard(db, { worldId: world.id, title: 'Espada' })
    expect(listCards(db, world.id, { typeId: personagem.id })).toHaveLength(2)
    expect(listCards(db, world.id, { typeId: null }).map((c) => c.title)).toEqual(['Espada'])
    expect(listCards(db, world.id, { folderId: folder.id }).map((c) => c.title)).toEqual(['Aria'])
    expect(listCards(db, world.id, { tag: 'MAGIA' }).map((c) => c.title)).toEqual(['Aria'])
    expect(listCards(db, world.id, { tag: 'inexistente' })).toEqual([])
    db.close()
  })
})
