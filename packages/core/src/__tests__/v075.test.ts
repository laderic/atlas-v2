import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { initializeDatabase } from '@atlas/core/db/initialize'
import { addImageNode, createBoard, listBoardNodes } from '@atlas/core/services/boards'
import {
  deleteWorldMedia,
  insertWorldMedia,
  listWorldMedia,
  mediaContentPath,
  mediaUsage,
  renameWorldMedia,
} from '@atlas/core/services/mediaLibrary'
import { addMapPin, createMap, listMapPins, listMaps, moveMapPin, removeMap, removeMapPin, updateMap } from '@atlas/core/services/maps'
import { createCard, createWorld, updateCard, updateWorld } from '@atlas/core/services/store'
import { getCalendar, saveCalendar } from '@atlas/core/services/timeline'
import { defaultCalendar } from '@atlas/core/services/calendar'
import { translate } from '@atlas/core/locales'
import * as portable from '@atlas/core/portable'

/**
 * 0.7.5 — o mobile funciona sozinho: imagens nascem no celular
 * (biblioteca no mesmo modelo do PC), mapa de imagem nasce no celular
 * com pins colocáveis/movíveis, e o calendário do mundo se configura
 * no celular. Aqui fica a garantia de que o fluxo do celular usa os
 * mesmos serviços e o mesmo formato do desktop.
 */

function freshDb(): Database.Database {
  const db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  initializeDatabase(db)
  return db
}

const HASH_A = 'a'.repeat(64)
const HASH_B = 'b'.repeat(64)

describe('0.7.5 — entry portátil e textos', () => {
  it('biblioteca de mídia está no portable (sem Node)', () => {
    for (const name of [
      'listWorldMedia',
      'getMediaItem',
      'insertWorldMedia',
      'renameWorldMedia',
      'mediaUsage',
      'deleteWorldMedia',
      'mediaContentPath',
      'createMap',
      'addMapPin',
      'moveMapPin',
      'removeMapPin',
      'addImageNode',
      'getCalendar',
      'saveCalendar',
    ]) {
      expect(typeof (portable as Record<string, unknown>)[name]).toBe('function')
    }
  })

  it('textos novos existem em pt e en, sem "nasce no PC"', () => {
    for (const key of [
      'mobile.nav.media',
      'mobile.nav.calendar',
      'mobile.media.title',
      'mobile.media.fromGallery',
      'mobile.media.fromCamera',
      'mobile.maps.newMap',
      'mobile.map.placePin',
      'mobile.calendar.title',
      'mobile.calendar.currentDate',
    ]) {
      expect(translate('pt-BR', key)).not.toBe(key)
      expect(translate('en', key)).not.toBe(key)
    }
    expect(translate('pt-BR', 'mobile.maps.empty')).not.toMatch(/nascem no Atlas de PC/)
    expect(translate('pt-BR', 'mobile.map.noPins')).not.toMatch(/Atlas de PC/)
    expect(translate('pt-BR', 'mobile.timeline.currentDateHint')).not.toMatch(/Atlas de PC/)
  })
})

describe('0.7.5 — imagens nascem no celular', () => {
  it('registra por hash no caminho do PC, dedup no mundo e renomeia', () => {
    const db = freshDb()
    const world = createWorld(db, { name: 'Asthalia' })
    const media = insertWorldMedia(db, {
      worldId: world.id,
      hash: HASH_A,
      ext: '.jpg',
      name: 'porto.jpg',
      size: 1234,
    })
    expect(media.filePath).toBe(mediaContentPath(HASH_A, '.jpg'))
    expect(media.filePath).toBe(`aa/${HASH_A}.jpg`)
    // Mesma foto de novo: mesma linha, sem duplicar na biblioteca.
    const again = insertWorldMedia(db, {
      worldId: world.id,
      hash: HASH_A,
      ext: '.jpg',
      name: 'porto-de-novo.jpg',
      size: 1234,
    })
    expect(again.id).toBe(media.id)
    expect(listWorldMedia(db, world.id)).toHaveLength(1)
    expect(renameWorldMedia(db, media.id, 'Porto de Gali').name).toBe('Porto de Gali')
    expect(() =>
      insertWorldMedia(db, { worldId: world.id, hash: HASH_B, ext: '.txt', name: 'x.txt', size: 1 }),
    ).toThrow(/media-nao-e-imagem/)
  })

  it('imagem em uso não apaga; livre apaga e devolve o arquivo órfão', () => {
    const db = freshDb()
    const world = createWorld(db, { name: 'Asthalia' })
    const other = createWorld(db, { name: 'Eragae' })
    const card = createCard(db, { worldId: world.id, title: 'Kael' })
    const cover = insertWorldMedia(db, { worldId: world.id, hash: HASH_A, ext: '.png', name: 'kael.png', size: 10 })
    const sharedHere = insertWorldMedia(db, { worldId: world.id, hash: HASH_B, ext: '.png', name: 'mar.png', size: 10 })
    const sharedThere = insertWorldMedia(db, { worldId: other.id, hash: HASH_B, ext: '.png', name: 'mar.png', size: 10 })

    updateCard(db, card.id, { coverMediaId: cover.id })
    expect(mediaUsage(db, cover.id)).toContain('card-cover')
    expect(() => deleteWorldMedia(db, cover.id)).toThrow(/media-in-use/)

    updateWorld(db, world.id, { coverMediaId: cover.id })
    expect(mediaUsage(db, cover.id)).toEqual(expect.arrayContaining(['world-cover', 'card-cover']))

    // Arquivo compartilhado com outro mundo: apaga a linha, não o arquivo.
    expect(deleteWorldMedia(db, sharedHere.id).filePathToDelete).toBeNull()
    expect(deleteWorldMedia(db, sharedThere.id).filePathToDelete).toBe(`bb/${HASH_B}.png`)
  })
})

describe('0.7.5 — mapa de imagem nasce no celular, com pins', () => {
  it('cria mapa da imagem, coloca/move/tira pin, renomeia e apaga', () => {
    const db = freshDb()
    const world = createWorld(db, { name: 'Asthalia' })
    const gali = createCard(db, { worldId: world.id, title: 'Gali Marborda' })
    const media = insertWorldMedia(db, { worldId: world.id, hash: HASH_A, ext: '.jpg', name: 'continente.jpg', size: 99 })

    const map = createMap(db, {
      worldId: world.id,
      name: 'O continente',
      kind: 'image',
      backgroundMediaId: media.id,
      width: 2000,
      height: 1400,
    })
    expect(listMaps(db, world.id).map((m) => m.name)).toEqual(['O continente'])
    expect(mediaUsage(db, media.id)).toContain('map-background')
    expect(() => deleteWorldMedia(db, media.id)).toThrow(/media-in-use/)

    const pin = addMapPin(db, { mapId: map.id, cardId: gali.id, x: 0.25, y: 0.6 })
    expect(listMapPins(db, map.id)).toHaveLength(1)
    // Colocar de novo no mesmo card move, não duplica.
    addMapPin(db, { mapId: map.id, cardId: gali.id, x: 0.3, y: 0.65 })
    expect(listMapPins(db, map.id)).toHaveLength(1)
    expect(moveMapPin(db, pin.id, 0.4, 0.5)).toMatchObject({ x: 0.4, y: 0.5 })
    removeMapPin(db, pin.id)
    expect(listMapPins(db, map.id)).toHaveLength(0)

    expect(updateMap(db, map.id, { name: 'Asthalia inteira' }).name).toBe('Asthalia inteira')
    removeMap(db, map.id)
    expect(listMaps(db, world.id)).toHaveLength(0)
    // Apagado o mapa, a imagem volta a poder sair da biblioteca.
    expect(deleteWorldMedia(db, media.id).filePathToDelete).toBe(`aa/${HASH_A}.jpg`)
  })

  it('foto nova entra no quadro e segura a imagem na biblioteca', () => {
    const db = freshDb()
    const world = createWorld(db, { name: 'Asthalia' })
    const media = insertWorldMedia(db, { worldId: world.id, hash: HASH_A, ext: '.webp', name: 'torre.webp', size: 10 })
    const board = createBoard(db, { worldId: world.id, name: 'Lugares' })
    const node = addImageNode(db, { boardId: board.id, x: 10, y: 20, mediaId: media.id })
    expect(node.kind).toBe('image')
    expect(listBoardNodes(db, board.id)).toHaveLength(1)
    expect(mediaUsage(db, media.id)).toContain('board-image')
    expect(() => deleteWorldMedia(db, media.id)).toThrow(/media-in-use/)
  })
})

describe('0.7.5 — calendário se configura no celular', () => {
  it('salva meses, semana, luas e data atual pelo mesmo serviço do PC', () => {
    const db = freshDb()
    const world = createWorld(db, { name: 'Asthalia' })
    const calendar = defaultCalendar('pt-BR')
    calendar.months = [
      { name: 'Degelo', days: 40 },
      { name: 'Colheita', days: 40 },
    ]
    calendar.weekdays = ['Dia do Sol', 'Dia da Lua']
    calendar.moons = [{ name: 'Véu', cycleDays: 20 }]
    calendar.currentDate = { day: 12, month: 1, year: 306 }
    saveCalendar(db, world.id, calendar)
    const read = getCalendar(db, world.id)
    expect(read.months.map((m) => m.name)).toEqual(['Degelo', 'Colheita'])
    expect(read.weekdays).toEqual(['Dia do Sol', 'Dia da Lua'])
    expect(read.moons).toEqual([{ name: 'Véu', cycleDays: 20 }])
    expect(read.currentDate).toEqual({ day: 12, month: 1, year: 306 })
  })
})
