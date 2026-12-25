import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { initializeDatabase } from '@atlas/core/db/initialize'
import { translate } from '@atlas/core/locales'
import { createBook, createChapter, updateChapter } from '@atlas/core/services/books'
import { defaultCalendar } from '@atlas/core/services/calendar'
import { docFromText } from '@atlas/core/services/content'
import { fogHiddenCount, paintFog } from '@atlas/core/services/fogTools'
import { generateLanguageNames, translatePhrase } from '@atlas/core/services/languageTools'
import {
  createLanguageWord,
  listLanguageLetters,
  listLanguageWords,
  removeLanguageWord,
  setLanguageLetter,
  updateLanguageWord,
} from '@atlas/core/services/language'
import {
  addMapPin,
  createMap,
  createMapRegion,
  getMapFog,
  listMapPins,
  listMapRegions,
  removeMapRegion,
  saveMapFog,
  setMapPinTarget,
} from '@atlas/core/services/maps'
import { repeatedWords } from '@atlas/core/services/repeatedWords'
import {
  buildFamilyTree,
  dismissContradiction,
  listContradictions,
  restoreContradiction,
} from '@atlas/core/services/review'
import { createCard, createWorld, listCardTypes, updateCard } from '@atlas/core/services/store'
import { createTimelineEvent, saveCalendar } from '@atlas/core/services/timeline'
import {
  buildPlayerWorldManifest,
  buildWorldManifest,
  importWorldManifest,
} from '@atlas/core/services/worldTransfer'

/**
 * 0.6.39 — itens 1, 3 e 6 da comparação com concorrentes:
 * contradições + árvore de família + palavra repetida; mapas
 * aninhados + regiões + névoa; língua inventada. Regras honestas
 * sem IA, modo jogador filtrado na origem, migração idempotente e
 * save/backup/cópia do jogador levando as tabelas novas.
 */

const PLAYER = { playerMode: true }

function openTestDb(): Database.Database {
  const db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  initializeDatabase(db)
  return db
}

function personagemType(db: Database.Database, worldId: string) {
  return listCardTypes(db, worldId).find((t) => t.icon === 'user')!
}

describe('0.6.39 — contradições', () => {
  it('acha os furos, dispensa e restaura; modo jogador sem segredo', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo' })
    const tipo = personagemType(db, world.id)
    saveCalendar(db, world.id, { ...defaultCalendar(), currentDate: { day: 1, month: 0, year: 501 } })

    const pai = createCard(db, {
      worldId: world.id, title: 'Pai Jovem', typeId: tipo.id,
      properties: { nascimento: { day: 1, month: 0, year: 480 } },
    })
    const mae = createCard(db, {
      worldId: world.id, title: 'Mãe Falecida', typeId: tipo.id,
      properties: {
        nascimento: { day: 1, month: 0, year: 460 },
        morte: { day: 1, month: 0, year: 490 },
      },
    })
    const hero = createCard(db, {
      worldId: world.id, title: 'Amryn', typeId: tipo.id,
      properties: {
        nascimento: { day: 10, month: 0, year: 491 },
        idade: 30, // real: 10
        pai: pai.id, // pai tinha 11
        mae: mae.id, // mãe morreu 1 ano antes
        aparencia: 'olhos verdes, cabelo preto',
      },
    })
    const morto = createCard(db, {
      worldId: world.id, title: 'Rei Morto', typeId: tipo.id,
      properties: {
        nascimento: { day: 1, month: 0, year: 500 },
        morte: { day: 1, month: 0, year: 499 },
      },
    })
    createTimelineEvent(db, world.id, {
      title: 'Batalha antiga', day: 1, month: 0, year: 450, cardId: hero.id,
    })
    const book = createBook(db, world.id, { title: 'Crônicas' })
    const chapter = createChapter(db, book.id, { title: 'Capítulo 1' })
    updateChapter(db, chapter.id, {
      content: 'Amryn chegou à cidade. Os olhos azuis dela brilhavam na luz.',
    })

    const found = listContradictions(db, world.id)
    const kinds = found.map((c) => c.kind)
    expect(kinds).toContain('age-mismatch')
    expect(kinds).toContain('parent-too-young')
    expect(kinds).toContain('parent-died-before-child')
    expect(kinds).toContain('death-before-birth')
    expect(kinds).toContain('event-before-birth')
    expect(kinds).toContain('appearance-mismatch')
    const appearance = found.find((c) => c.kind === 'appearance-mismatch')!
    expect(appearance.detail.expected).toBe('verde')
    expect(appearance.detail.found).toBe('azul')
    expect(appearance.targetChapterId).toBe(chapter.id)
    expect(morto.id).toBeTruthy()

    // Dispensar some; restaurar volta.
    const age = found.find((c) => c.kind === 'age-mismatch')!
    dismissContradiction(db, world.id, age.key)
    expect(listContradictions(db, world.id).some((c) => c.key === age.key)).toBe(false)
    restoreContradiction(db, world.id, age.key)
    expect(listContradictions(db, world.id).some((c) => c.key === age.key)).toBe(true)

    // Card secreto com furo não gera aviso no modo jogador.
    const secret = createCard(db, {
      worldId: world.id, title: 'Vilão Secreto', typeId: tipo.id,
      properties: {
        nascimento: { day: 1, month: 0, year: 500 },
        morte: { day: 1, month: 0, year: 400 },
      },
    })
    updateCard(db, secret.id, { secret: true })
    const player = listContradictions(db, world.id, PLAYER)
    expect(JSON.stringify(player)).not.toContain('Vilão Secreto')
    expect(listContradictions(db, world.id).some((c) => c.cardId === secret.id)).toBe(true)
  })

  it('mundo coerente não gera aviso', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo' })
    const tipo = personagemType(db, world.id)
    createCard(db, {
      worldId: world.id, title: 'Amryn', typeId: tipo.id,
      properties: { nascimento: { day: 1, month: 0, year: 480 }, idade: 21 },
    })
    saveCalendar(db, world.id, { ...defaultCalendar(), currentDate: { day: 1, month: 0, year: 501 } })
    expect(listContradictions(db, world.id)).toEqual([])
  })
})

describe('0.6.39 — árvore de família e palavra repetida', () => {
  it('gerações empilhadas com cônjuge ao lado; sem família não quebra', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo' })
    const tipo = personagemType(db, world.id)
    const avo = createCard(db, { worldId: world.id, title: 'Avô', typeId: tipo.id, properties: { nascimento: { day: 1, month: 0, year: 420 } } })
    const pai = createCard(db, { worldId: world.id, title: 'Pai', typeId: tipo.id, properties: { nascimento: { day: 1, month: 0, year: 450 }, pai: avo.id } })
    const mae = createCard(db, { worldId: world.id, title: 'Mãe', typeId: tipo.id, properties: { nascimento: { day: 1, month: 0, year: 452 }, conjuge: pai.id } })
    const filho = createCard(db, { worldId: world.id, title: 'Filho', typeId: tipo.id, properties: { nascimento: { day: 1, month: 0, year: 480 }, pai: pai.id, mae: mae.id } })
    createCard(db, { worldId: world.id, title: 'Sozinho', typeId: tipo.id })

    const tree = buildFamilyTree(db, world.id)
    const byTitle = new Map(tree.nodes.map((n) => [n.title, n]))
    expect(tree.nodes).toHaveLength(4)
    expect(byTitle.get('Avô')!.generation).toBe(0)
    expect(byTitle.get('Pai')!.generation).toBe(1)
    expect(byTitle.get('Mãe')!.generation).toBe(1)
    expect(byTitle.get('Filho')!.generation).toBe(2)
    expect(byTitle.get('Filho')!.fatherId).toBe(pai.id)
    expect(byTitle.get('Filho')!.birthYear).toBe(480)
    expect(filho.id).toBeTruthy()

    // Modo jogador: pai secreto sai da árvore.
    updateCard(db, pai.id, { secret: true })
    const playerTree = buildFamilyTree(db, world.id, PLAYER)
    expect(playerTree.nodes.some((n) => n.title === 'Pai')).toBe(false)
  })

  it('palavra repetida com contagem, sinônimos e trechos', () => {
    const text = Array.from({ length: 6 }, () => 'A casa era grande e a casa tinha uma porta.').join(' ')
    const words = repeatedWords(text)
    const casa = words.find((w) => w.word === 'casa')
    expect(casa).toBeTruthy()
    expect(casa!.count).toBe(12)
    expect(casa!.synonyms).toContain('lar')
    expect(casa!.snippets.length).toBeGreaterThan(0)
    expect(repeatedWords('Texto curto sem repetição alguma aqui.')).toEqual([])
  })
})

describe('0.6.39 — mapas aninhados, regiões e névoa', () => {
  it('pin abre outro mapa, com validação', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo' })
    const other = createWorld(db, { name: 'Outro' })
    const tipo = listCardTypes(db, world.id).find((t) => t.icon === 'map-pin')!
    const city = createCard(db, { worldId: world.id, title: 'Bramhall', typeId: tipo.id })
    const worldMap = createMap(db, { worldId: world.id, name: 'Mundo', kind: 'drawn' })
    const cityMap = createMap(db, { worldId: world.id, name: 'Bramhall', kind: 'drawn' })
    const otherMap = createMap(db, { worldId: other.id, name: 'Longe', kind: 'drawn' })
    const pin = addMapPin(db, { mapId: worldMap.id, cardId: city.id, x: 0.5, y: 0.5 })
    expect(pin.targetMapId).toBeNull()
    const linked = setMapPinTarget(db, pin.id, cityMap.id)
    expect(linked.targetMapId).toBe(cityMap.id)
    expect(listMapPins(db, worldMap.id)[0].targetMapId).toBe(cityMap.id)
    expect(() => setMapPinTarget(db, pin.id, worldMap.id)).toThrow()
    expect(() => setMapPinTarget(db, pin.id, otherMap.id)).toThrow()
    expect(setMapPinTarget(db, pin.id, null).targetMapId).toBeNull()
  })

  it('região CRUD e filtro do jogador; névoa pinta, apaga e salva', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo' })
    const tipo = listCardTypes(db, world.id).find((t) => t.icon === 'map-pin')!
    const secretPlace = createCard(db, { worldId: world.id, title: 'Covil', typeId: tipo.id })
    updateCard(db, secretPlace.id, { secret: true })
    const map = createMap(db, { worldId: world.id, name: 'Mundo', kind: 'drawn' })
    const region = createMapRegion(db, {
      mapId: map.id, name: 'Reino do Norte', color: '#3366aa',
      points: [{ x: 0.1, y: 0.1 }, { x: 0.5, y: 0.1 }, { x: 0.3, y: 0.4 }],
    })
    createMapRegion(db, {
      mapId: map.id, name: 'Covil', cardId: secretPlace.id,
      points: [{ x: 0.6, y: 0.6 }, { x: 0.9, y: 0.6 }, { x: 0.7, y: 0.9 }],
    })
    expect(listMapRegions(db, map.id)).toHaveLength(2)
    const playerRegions = listMapRegions(db, map.id, PLAYER)
    expect(playerRegions).toHaveLength(1)
    expect(playerRegions[0].name).toBe('Reino do Norte')
    expect(() => createMapRegion(db, { mapId: map.id, name: 'X', points: [{ x: 0, y: 0 }] })).toThrow()
    removeMapRegion(db, region.id)
    expect(listMapRegions(db, map.id)).toHaveLength(1)

    const empty = getMapFog(db, map.id)
    expect(fogHiddenCount(empty)).toBe(0)
    const painted = paintFog(empty, 0.5, 0.5, 0.1, false)
    expect(fogHiddenCount(painted)).toBeGreaterThan(50)
    const erased = paintFog(painted, 0.5, 0.5, 0.1, true)
    expect(fogHiddenCount(erased)).toBe(0)
    saveMapFog(db, painted)
    expect(fogHiddenCount(getMapFog(db, map.id))).toBe(fogHiddenCount(painted))
  })
})

describe('0.6.39 — língua inventada', () => {
  it('dicionário, alfabeto, tradutor e nomes; língua secreta fora do jogador', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo' })
    const tipo = listCardTypes(db, world.id).find((t) => t.icon === 'languages')!
    const lang = createCard(db, { worldId: world.id, title: 'Élfico', typeId: tipo.id })
    const w1 = createLanguageWord(db, { worldId: world.id, cardId: lang.id, word: 'sila', meaning: 'luz', pronunciation: 'sí-la', wordClass: 'substantivo' })
    createLanguageWord(db, { worldId: world.id, cardId: lang.id, word: 'mor', meaning: 'escuridão' })
    createLanguageWord(db, { worldId: world.id, cardId: lang.id, word: 'na', meaning: 'de' })
    expect(listLanguageWords(db, world.id, lang.id)).toHaveLength(3)
    const updated = updateLanguageWord(db, w1.id, { meaning: 'luz do sol' })
    expect(updated.meaning).toBe('luz do sol')
    updateLanguageWord(db, w1.id, { meaning: 'luz' })

    const words = listLanguageWords(db, world.id, lang.id)
    const toInvented = translatePhrase(words, 'luz de escuridão desconhecida', true)
    expect(toInvented.map((t) => t.translated)).toEqual(['sila', 'na', 'mor', null])
    const toPt = translatePhrase(words, 'sila na mor', false)
    expect(toPt.map((t) => t.translated)).toEqual(['luz', 'de', 'escuridão'])

    let seed = 42
    const random = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648
      return seed / 2147483648
    }
    const names = generateLanguageNames(words, 5, random)
    expect(names).toHaveLength(5)
    expect(names.every((n) => /^[A-Z][a-z]+$/.test(n))).toBe(true)

    setLanguageLetter(db, { worldId: world.id, cardId: lang.id, letter: 'a', symbol: 'ᚨ' })
    setLanguageLetter(db, { worldId: world.id, cardId: lang.id, letter: 'A', symbol: 'ᚱ' })
    const letters = listLanguageLetters(db, world.id, lang.id)
    expect(letters).toHaveLength(1)
    expect(letters[0].symbol).toBe('ᚱ')

    removeLanguageWord(db, w1.id)
    expect(listLanguageWords(db, world.id, lang.id)).toHaveLength(2)

    updateCard(db, lang.id, { secret: true })
    expect(listLanguageWords(db, world.id, lang.id, PLAYER)).toEqual([])
    expect(listLanguageLetters(db, world.id, lang.id, PLAYER)).toEqual([])
  })
})

describe('0.6.39 — save, save antigo e cópia do jogador', () => {
  it('tabelas novas viajam no save e voltam; névoa vai, segredo não', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo' })
    const tipo = listCardTypes(db, world.id).find((t) => t.icon === 'languages')!
    const lang = createCard(db, { worldId: world.id, title: 'Élfico', typeId: tipo.id })
    const secretLang = createCard(db, { worldId: world.id, title: 'Língua do Vilão', typeId: tipo.id })
    updateCard(db, secretLang.id, { secret: true })
    createLanguageWord(db, { worldId: world.id, cardId: lang.id, word: 'sila', meaning: 'luz' })
    createLanguageWord(db, { worldId: world.id, cardId: secretLang.id, word: 'gorth', meaning: 'morte' })
    setLanguageLetter(db, { worldId: world.id, cardId: lang.id, letter: 'S', symbol: 'ᛋ' })
    const map = createMap(db, { worldId: world.id, name: 'Mundo', kind: 'drawn' })
    const cityMap = createMap(db, { worldId: world.id, name: 'Cidade', kind: 'drawn' })
    const place = createCard(db, { worldId: world.id, title: 'Bramhall' })
    const pin = addMapPin(db, { mapId: map.id, cardId: place.id, x: 0.4, y: 0.4 })
    setMapPinTarget(db, pin.id, cityMap.id)
    createMapRegion(db, {
      mapId: map.id, name: 'Norte',
      points: [{ x: 0.1, y: 0.1 }, { x: 0.4, y: 0.1 }, { x: 0.2, y: 0.3 }],
    })
    saveMapFog(db, paintFog(getMapFog(db, map.id), 0.8, 0.8, 0.12, false))
    dismissContradiction(db, world.id, 'age-mismatch:x')

    // Save completo -> banco novo.
    const { manifest } = buildWorldManifest(db, world.id)
    const db2 = openTestDb()
    importWorldManifest(db2, manifest)
    expect(listLanguageWords(db2, world.id, lang.id)).toHaveLength(1)
    expect(listLanguageLetters(db2, world.id, lang.id)).toHaveLength(1)
    expect(listMapRegions(db2, map.id)).toHaveLength(1)
    expect(fogHiddenCount(getMapFog(db2, map.id))).toBeGreaterThan(0)
    expect(listMapPins(db2, map.id)[0].targetMapId).toBe(cityMap.id)

    // Cópia do jogador: névoa e região pública vão; língua secreta e
    // dispensas não.
    const player = buildPlayerWorldManifest(db, world.id).manifest
    const playerJson = JSON.stringify(player.tables)
    expect(playerJson).not.toContain('gorth')
    expect(playerJson).not.toContain('Língua do Vilão')
    expect(player.tables.contradiction_dismissals).toEqual([])
    expect(player.tables.map_fog).toHaveLength(1)
    expect(player.tables.map_regions).toHaveLength(1)
    expect(player.tables.language_words).toHaveLength(1)

    // Save antigo (sem as tabelas novas) importa sem quebrar.
    const oldManifest = JSON.parse(JSON.stringify(manifest)) as typeof manifest
    for (const table of ['contradiction_dismissals', 'map_regions', 'map_fog', 'language_words', 'language_letters'] as const) {
      delete (oldManifest.tables as Record<string, unknown>)[table]
    }
    const db3 = openTestDb()
    expect(() => importWorldManifest(db3, oldManifest)).not.toThrow()
    expect(listMapPins(db3, map.id)).toHaveLength(1)
  })

  it('migração idempotente: abrir de novo não quebra nem duplica', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo' })
    initializeDatabase(db)
    initializeDatabase(db)
    const tipo = personagemType(db, world.id)
    const keys = tipo.schema.map((f) => f.key)
    for (const key of ['morte', 'pai', 'mae', 'conjuge', 'aparencia']) {
      expect(keys.filter((k) => k === key)).toHaveLength(1)
    }
  })

  it('textos e passos do tutorial nos dois idiomas', () => {
    for (const locale of ['pt-BR', 'en'] as const) {
      for (const key of [
        'nav.revisao', 'nav.idiomas', 'review.title', 'review.tab.family',
        'language.title', 'language.dictionary', 'maps.regions.title',
        'maps.fog.title', 'maps.nested.open',
        'tutorial.step.14.title', 'tutorial.step.15.title',
        'tutorial.step.16.title', 'tutorial.step.31.title',
      ]) {
        expect(translate(locale, key)).not.toBe(key)
      }
    }
    expect(translate('pt-BR', 'tutorial.step.31.title')).toBe('Pronto!')
  })
})
