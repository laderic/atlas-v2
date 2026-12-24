import { describe, expect, it } from 'vitest'
import {
  docFromText,
  docText,
  extractMentions,
  extractTags,
  findTrigger,
  type TimelineEvent,
} from '@atlas/core'
import {
  currentAge,
  groupEventsByYear,
  insertMentionIntoDraft,
  insertTagIntoDraft,
} from './textEdit'

/**
 * 0.7.1 — helpers puros das telas novas do mobile: inserir menção/tag
 * da sugestão no rascunho, agrupar eventos por ano e idade atual a
 * partir do aniversário do núcleo.
 */

describe('insertMentionIntoDraft', () => {
  it('troca o @consulta pela menção de verdade, com espaço e cursor certos', () => {
    const typed = 'Nasceu em @Gal'
    const trigger = findTrigger(typed, typed.length)!
    const insert = insertMentionIntoDraft(docFromText(''), typed, trigger, {
      id: 'card-gali',
      title: 'Gali Marborda',
    })
    expect(insert.text).toBe('Nasceu em @Gali Marborda ')
    expect(insert.cursor).toBe(insert.text.length)
    expect([...extractMentions(insert.content)]).toEqual(['card-gali'])
  })

  it('no meio da frase não duplica o espaço depois da menção', () => {
    const typed = 'Viu @Ka no porto'
    const cursor = 'Viu @Ka'.length
    const trigger = findTrigger(typed, cursor)!
    const insert = insertMentionIntoDraft(docFromText(''), typed, trigger, {
      id: 'card-kael',
      title: 'Kael',
    })
    expect(insert.text).toBe('Viu @Kael no porto')
    expect(insert.text.slice(0, insert.cursor)).toBe('Viu @Kael')
    expect(docText(insert.content)).toBe('Viu @Kael no porto')
  })
})

describe('insertTagIntoDraft', () => {
  it('cria a tag em linha e ela sai no extractTags', () => {
    const typed = 'Um errante #vi'
    const trigger = findTrigger(typed, typed.length)!
    const insert = insertTagIntoDraft(docFromText(''), typed, trigger, 'Vivo')!
    expect(insert.text).toBe('Um errante #vivo ')
    expect(extractTags(insert.content)).toEqual(['vivo'])
  })

  it('tag vazia não insere nada', () => {
    const typed = 'Texto #'
    const trigger = findTrigger(typed, typed.length)!
    expect(insertTagIntoDraft(docFromText(''), typed, trigger, '  ')).toBeNull()
  })
})

describe('groupEventsByYear', () => {
  it('agrupa mantendo a ordem cronológica', () => {
    const ev = (id: string, year: number): TimelineEvent => ({
      id,
      worldId: 'w',
      title: id,
      description: '',
      day: 1,
      month: 0,
      year,
      endDay: null,
      endMonth: null,
      endYear: null,
      color: null,
      coverMediaId: null,
      cardId: null,
      createdAt: 0,
      updatedAt: 0,
    })
    const groups = groupEventsByYear([ev('a', 280), ev('b', 300), ev('c', 300), ev('d', 301)])
    expect(groups.map((g) => [g.year, g.events.map((e) => e.id)])).toEqual([
      [280, ['a']],
      [300, ['b', 'c']],
      [301, ['d']],
    ])
    expect(groupEventsByYear([])).toEqual([])
  })
})

describe('currentAge', () => {
  it('antes do aniversário é a idade do próximo menos um; no dia, já é a nova', () => {
    expect(currentAge({ daysUntil: 15, nextAge: 35 })).toBe(34)
    expect(currentAge({ daysUntil: 0, nextAge: 34 })).toBe(34)
  })

  it('sem data atual ou sem ano de nascimento, não inventa idade', () => {
    expect(currentAge({ daysUntil: null, nextAge: null })).toBeNull()
    expect(currentAge({ daysUntil: 10, nextAge: null })).toBeNull()
  })
})
