import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import * as portable from '@atlas/core/portable'
import { initializeDatabase } from '@atlas/core/db/initialize'
import { listBirthdays } from '@atlas/core/services/birthdays'
import {
  createBook,
  createChapter,
  listBooks,
  listChapters,
  listRevisions,
  updateChapter,
} from '@atlas/core/services/books'
import { defaultCalendar } from '@atlas/core/services/calendar'
import {
  addMention,
  docFromText,
  docText,
  extractMentions,
  extractTags,
  findTrigger,
  replaceRange,
  setBodyText,
} from '@atlas/core/services/content'
import { listMentions, listWorldTags } from '@atlas/core/services/links'
import { createCard, createWorld, listCardTypes, updateCard } from '@atlas/core/services/store'
import {
  createTimelineEvent,
  listTimelineEvents,
  removeTimelineEvent,
  saveCalendar,
  updateTimelineEvent,
} from '@atlas/core/services/timeline'
import { translate } from '@atlas/core/locales'

/**
 * 0.7.1 — mobile: menções e tags de verdade, nascimento nos cards,
 * linha do tempo e escrita no celular. Nenhum serviço novo: o entry
 * portátil passa a exportar timeline/birthdays/books (os mesmos do
 * desktop) e as telas do celular usam o que já existia.
 */

function freshDb(): Database.Database {
  const db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  initializeDatabase(db)
  return db
}

describe('0.7.1 — entry portátil do mobile', () => {
  it('exporta linha do tempo, aniversários e escrita para o celular', () => {
    for (const name of [
      'listTimelineEvents',
      'createTimelineEvent',
      'updateTimelineEvent',
      'removeTimelineEvent',
      'getCalendar',
      'listBirthdays',
      'listBooks',
      'createBook',
      'listChapters',
      'createChapter',
      'updateChapter',
      'countWords',
      'findTrigger',
      'extractTags',
      'listWorldTags',
    ] as const) {
      expect(typeof (portable as Record<string, unknown>)[name]).toBe('function')
    }
  })

  it('textos novos do mobile existem em pt e en', () => {
    for (const key of [
      'mobile.nav.timeline',
      'mobile.nav.writing',
      'mobile.card.tags',
      'mobile.birth.title',
      'mobile.birth.edit',
      'mobile.timeline.newEvent',
      'mobile.writing.newBook',
      'mobile.writing.newChapter',
    ]) {
      expect(translate('pt-BR', key)).not.toBe(key)
      expect(translate('en', key)).not.toBe(key)
    }
  })
})

describe('0.7.1 — menção e tag inseridas pela sugestão (fluxo do celular)', () => {
  it('@ escolhido vira nó de menção em linha e ligação de verdade', () => {
    const db = freshDb()
    const world = createWorld(db, { name: 'Asthalia' })
    const kael = createCard(db, { worldId: world.id, title: 'Kael' })
    const gali = createCard(db, { worldId: world.id, title: 'Gali Marborda' })

    // O que a tela do celular faz: digita "@Gal", toca na sugestão.
    const typed = 'Nasceu em @Gal'
    const trigger = findTrigger(typed, typed.length)!
    expect(trigger).toMatchObject({ kind: 'mention', query: 'Gal' })
    const text = replaceRange(typed, trigger.start, trigger.end, `@${gali.title} `)
    const content = setBodyText(addMention(kael.content, gali.id, gali.title), text)
    updateCard(db, kael.id, { content })

    expect(docText(content)).toBe('Nasceu em @Gali Marborda ')
    expect([...extractMentions(content)]).toEqual([gali.id])
    expect(listMentions(db, kael.id).map((c) => c.id)).toEqual([gali.id])
    db.close()
  })

  it('# escolhido ou criado vira nó de tag e aparece nas tags do mundo', () => {
    const db = freshDb()
    const world = createWorld(db, { name: 'Asthalia' })
    const kael = createCard(db, { worldId: world.id, title: 'Kael' })

    const typed = 'Um errante #vivo'
    const trigger = findTrigger(typed, typed.length)!
    expect(trigger).toMatchObject({ kind: 'tag', query: 'vivo' })
    const text = replaceRange(typed, trigger.start, trigger.end, '#vivo ')
    const content = setBodyText(kael.content, text, ['vivo'])
    updateCard(db, kael.id, { content })

    expect(extractTags(content)).toEqual(['vivo'])
    expect(listWorldTags(db, world.id)).toEqual([{ tag: 'vivo', count: 1 }])
    // Editar o texto depois preserva a tag em linha.
    const edited = setBodyText(content, 'Um errante #vivo e cansado')
    expect(extractTags(edited)).toEqual(['vivo'])
    db.close()
  })
})

describe('0.7.1 — nascimento no card e aniversários', () => {
  it('a data mora na propriedade nascimento e alimenta idade/próximo aniversário', () => {
    const db = freshDb()
    const world = createWorld(db, { name: 'Asthalia' })
    const personagem = listCardTypes(db, world.id).find((t) => t.name === 'Personagem')!
    expect(personagem.schema.some((f) => f.key === 'nascimento' && f.kind === 'date')).toBe(true)

    const cal = defaultCalendar()
    cal.currentDate = { day: 20, month: 11, year: 340 }
    saveCalendar(db, world.id, cal)

    const kael = createCard(db, {
      worldId: world.id,
      title: 'Kael',
      typeId: personagem.id,
      properties: { nascimento: { day: 5, month: 0, year: 306 } },
    })
    const [birthday] = listBirthdays(db, world.id)
    expect(birthday.cardId).toBe(kael.id)
    expect(birthday.daysUntil).toBe(15)
    expect(birthday.nextAge).toBe(35)

    // Editar pelo celular é o mesmo updateCard de propriedades do PC.
    updateCard(db, kael.id, {
      properties: { nascimento: { day: 20, month: 11, year: 306 } },
    })
    const [today] = listBirthdays(db, world.id)
    expect(today.daysUntil).toBe(0)
    expect(today.nextAge).toBe(34)
    db.close()
  })
})

describe('0.7.1 — linha do tempo no celular', () => {
  it('eventos em ordem cronológica, editar, excluir e data inválida recusada', () => {
    const db = freshDb()
    const world = createWorld(db, { name: 'Asthalia' })
    const card = createCard(db, { worldId: world.id, title: 'Gali Marborda' })

    createTimelineEvent(db, world.id, { title: 'Fundação do porto', day: 1, month: 0, year: 300, cardId: card.id })
    const guerra = createTimelineEvent(db, world.id, { title: 'Guerra da Costa', day: 10, month: 5, year: 280 })
    createTimelineEvent(db, world.id, { title: 'Tratado', day: 2, month: 0, year: 300 })

    expect(listTimelineEvents(db, world.id).map((e) => e.title)).toEqual([
      'Guerra da Costa',
      'Fundação do porto',
      'Tratado',
    ])

    updateTimelineEvent(db, guerra.id, { title: 'Guerra da Costa (fim)', year: 301 })
    expect(listTimelineEvents(db, world.id).map((e) => e.title)).toEqual([
      'Fundação do porto',
      'Tratado',
      'Guerra da Costa (fim)',
    ])

    expect(() =>
      createTimelineEvent(db, world.id, { title: 'Impossível', day: 31, month: 0, year: 300 }),
    ).toThrow(/data-invalida/)

    removeTimelineEvent(db, guerra.id)
    expect(listTimelineEvents(db, world.id)).toHaveLength(2)
    db.close()
  })
})

describe('0.7.1 — escrita no celular', () => {
  it('livro, capítulo, autosave com revisão e contagem de palavras', () => {
    const db = freshDb()
    const world = createWorld(db, { name: 'Asthalia' })
    const book = createBook(db, world.id, { title: 'Crônicas de Gali' })
    const chapter = createChapter(db, book.id, { title: 'A chegada' })

    expect(listBooks(db, world.id).map((b) => b.title)).toEqual(['Crônicas de Gali'])
    expect(listChapters(db, book.id)).toHaveLength(1)

    const text = Array.from({ length: 30 }, (_, i) => `palavra${i}`).join(' ')
    updateChapter(db, chapter.id, { content: text })
    expect(portable.countWords(text)).toBe(30)
    expect(listRevisions(db, chapter.id)).toHaveLength(1)
    expect(listChapters(db, book.id)[0].content).toBe(text)
    db.close()
  })

  it('docFromText continua simples (sanidade do conteúdo)', () => {
    expect(docText(docFromText('linha um\nlinha dois'))).toBe('linha um\nlinha dois')
  })
})
