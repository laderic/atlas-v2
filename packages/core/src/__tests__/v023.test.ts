import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runMigrations } from '@atlas/core/db/migrations'
import { listMedia, moveMediaToFolder, storeMedia } from '@atlas/core/services/media'
import {
  DEFAULT_CARD_TYPES,
  createCard,
  createCardType,
  createFolder,
  createWorld,
  getCard,
  listCardTypes,
  listFolders,
  moveFolder,
  normalizeLegacyTypes,
} from '@atlas/core/services/store'
import { getTagDescription, listTagMeta, setTagDescription } from '@atlas/core/services/tags'

function openTestDb(): Database.Database {
  const db = new Database(':memory:')
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  runMigrations(db)
  return db
}

describe('biblioteca de mídia — pastas (0.2.3)', () => {
  it('move mídia para pasta de mídia e de volta para "sem pasta"', () => {
    const db = openTestDb()
    const mediaDir = mkdtempSync(join(tmpdir(), 'atlas-media-'))
    const world = createWorld(db, { name: 'Mundo' })
    const item = storeMedia(db, mediaDir, { worldId: world.id, buffer: Buffer.from('img'), name: 'a.png', type: 'image/png' })
    const folder = createFolder(db, { worldId: world.id, scope: 'media', name: 'Capas' })
    expect(listFolders(db, world.id, 'media').map((f) => f.name)).toEqual(['Capas'])

    moveMediaToFolder(db, item.id, folder.id)
    expect(listMedia(db, world.id)[0].folderId).toBe(folder.id)
    moveMediaToFolder(db, item.id, null)
    expect(listMedia(db, world.id)[0].folderId).toBeNull()
    expect(() => moveMediaToFolder(db, item.id, 'pasta-inexistente')).toThrow('folder-not-found')
    db.close()
  })
})

describe('pastas — mover para cima/baixo (0.2.3)', () => {
  it('troca a ordem com a vizinha do mesmo nível e não passa das pontas', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo' })
    const a = createFolder(db, { worldId: world.id, name: 'A' })
    const b = createFolder(db, { worldId: world.id, name: 'B' })
    const c = createFolder(db, { worldId: world.id, name: 'C' })
    expect(listFolders(db, world.id).map((f) => f.name)).toEqual(['A', 'B', 'C'])

    moveFolder(db, b.id, 'up')
    expect(listFolders(db, world.id).map((f) => f.name)).toEqual(['B', 'A', 'C'])
    moveFolder(db, b.id, 'down')
    expect(listFolders(db, world.id).map((f) => f.name)).toEqual(['A', 'B', 'C'])
    // Nas pontas não muda nada.
    moveFolder(db, a.id, 'up')
    moveFolder(db, c.id, 'down')
    expect(listFolders(db, world.id).map((f) => f.name)).toEqual(['A', 'B', 'C'])
    expect(() => moveFolder(db, 'inexistente', 'up')).toThrow('folder-not-found')
    db.close()
  })
})

describe('tags — descrição (0.2.3)', () => {
  it('salva, lista e limpa a descrição de uma tag', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo' })
    expect(getTagDescription(db, world.id, 'humano')).toBeNull()
    setTagDescription(db, world.id, 'humano', 'Gente comum do reino')
    expect(getTagDescription(db, world.id, 'humano')).toBe('Gente comum do reino')
    expect(listTagMeta(db, world.id)).toEqual([{ tag: 'humano', description: 'Gente comum do reino', color: '#9a9cab' }])
    setTagDescription(db, world.id, 'humano', '   ')
    expect(getTagDescription(db, world.id, 'humano')).toBeNull()
    db.close()
  })
})

describe('tipos — Desconhecido sai, Lendas/Conhecimentos separam (0.2.3)', () => {
  it('normalizeLegacyTypes: Desconhecido some (cards ficam "Sem tipo") e o tipo junto vira dois', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo' })
    const desc = createCardType(db, { worldId: world.id, name: 'Desconhecido', icon: '', color: '#999' })
    const junto = createCardType(db, { worldId: world.id, name: 'Lendas/Conhecimentos', icon: '', color: '#999' })
    const cardDesc = createCard(db, { worldId: world.id, title: 'Coisa velha', typeId: desc.id })
    const cardLenda = createCard(db, { worldId: world.id, title: 'A lenda do rio', typeId: junto.id })
    const cardConh = createCard(db, {
      worldId: world.id,
      title: 'Mapa antigo',
      typeId: junto.id,
      content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'tagMention', attrs: { label: 'conhecimento' } }] }] },
    })

    normalizeLegacyTypes(db)

    const names = listCardTypes(db, world.id).map((t) => t.name)
    expect(names).not.toContain('Desconhecido')
    expect(names).not.toContain('Lendas/Conhecimentos')
    expect(names).toContain('Lendas')
    expect(names).toContain('Conhecimentos')
    expect(getCard(db, cardDesc.id)?.typeId).toBeNull()
    const lendas = listCardTypes(db, world.id).find((t) => t.name === 'Lendas')!
    const conhecimentos = listCardTypes(db, world.id).find((t) => t.name === 'Conhecimentos')!
    expect(getCard(db, cardLenda.id)?.typeId).toBe(lendas.id)
    expect(getCard(db, cardConh.id)?.typeId).toBe(conhecimentos.id)
    db.close()
  })

  it('os 7 tipos novos da 0.2.3 nascem com as propriedades aprovadas pelo laderic', () => {
    const labels = (name: string) =>
      DEFAULT_CARD_TYPES.find((t) => t.name === name)!.schema.map((f) => f.label)
    expect(labels('Magia')).toEqual(['Tipo', 'Elemento', 'Efeito', 'Custo', 'Dificuldade'])
    expect(labels('Doença')).toEqual(['Sintomas', 'Transmissão', 'Cura', 'Letalidade'])
    expect(labels('Idioma')).toEqual(['Alfabeto', 'Falado por', 'Origem'])
    expect(labels('Flora')).toEqual(['Habitat', 'Uso', 'Efeito', 'Raridade'])
    expect(labels('Artefatos')).toEqual(['Poder', 'Origem', 'Dono atual', 'Estado'])
    expect(labels('Profissão')).toEqual(['Função', 'Ferramentas', 'Requisitos'])
    expect(labels('Religião')).toEqual(['Divindade', 'Crença', 'Rituais', 'Símbolo'])
    // Nenhum dos tipos não aprovados entra nos padrões.
    const names = DEFAULT_CARD_TYPES.map((t) => t.name)
    for (const nao of ['Raça', 'Divindade', 'Evento', 'Animal', 'Reino', 'Planta']) {
      expect(names).not.toContain(nao)
    }
    expect(names).toHaveLength(14)
  })
})
