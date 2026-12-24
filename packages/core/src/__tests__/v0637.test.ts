import { describe, expect, it } from 'vitest'
import { translate } from '@atlas/core/locales'
import {
  absoluteYearFromEraYear,
  defaultCalendar,
  parseGoToYearInput,
  searchCalendarEntries,
} from '@atlas/core/services/calendar'
import type { CardBirthday, TimelineEvent, WorldCalendar } from '@atlas/core/types'

/**
 * 0.6.37 — forma rápida de ir ao mês certo na grade do calendário
 * (pedido do laderic): digitar o ano (absoluto ou dentro da era) e
 * pular direto, buscar evento/aniversário pelo nome e cair no mês
 * dele, saltos de ±1/±10/±100 anos. Aqui fica a regra pura: ano de
 * era virando ano absoluto, leitura do campo digitado e a busca sem
 * acento nem maiúscula.
 */

const withEras: WorldCalendar = {
  ...defaultCalendar(),
  eras: [
    { abbr: 'AE', name: 'Antes da Era', startYear: 100, backward: true },
    { abbr: '1E', name: 'Primeira Era', startYear: 100 },
    { abbr: '11E', name: 'Décima Primeira Era', startYear: 7001 },
  ],
}

const event = (partial: Partial<TimelineEvent>): TimelineEvent => ({
  id: 'e1',
  worldId: 'w1',
  title: 'Evento',
  description: '',
  day: 1,
  month: 0,
  year: 1,
  endDay: null,
  endMonth: null,
  endYear: null,
  color: null,
  coverMediaId: null,
  cardId: null,
  createdAt: 0,
  updatedAt: 0,
  ...partial,
})

const birthday = (partial: Partial<CardBirthday>): CardBirthday => ({
  cardId: 'c1',
  title: 'Personagem',
  day: 1,
  month: 0,
  year: null,
  dayOfYear: 1,
  daysUntil: null,
  nextAge: null,
  ...partial,
})

describe('0.6.37 — ir para um ano na grade', () => {
  it('ano absoluto sem era escolhida é ele mesmo', () => {
    expect(absoluteYearFromEraYear(withEras, 7501, null)).toBe(7501)
    expect(absoluteYearFromEraYear(defaultCalendar(), 7501, null)).toBe(7501)
  })

  it('ano dentro da era vira o ano absoluto (501 11E = 7501)', () => {
    expect(absoluteYearFromEraYear(withEras, 501, '11E')).toBe(7501)
    expect(absoluteYearFromEraYear(withEras, 1, '11E')).toBe(7001)
    expect(absoluteYearFromEraYear(withEras, 1, '1E')).toBe(100)
  })

  it('era regressiva conta para trás (ano 1 AE = 99)', () => {
    expect(absoluteYearFromEraYear(withEras, 1, 'AE')).toBe(99)
    expect(absoluteYearFromEraYear(withEras, 99, 'AE')).toBe(1)
  })

  it('ano fora da era ou inválido devolve null, sem pular errado', () => {
    // 1E acaba quando a 11E começa: ano 7000 da 1E cairia no ano 7099,
    // que já é 11E — recusado em vez de mostrar outro mês.
    expect(absoluteYearFromEraYear(withEras, 7000, '1E')).toBeNull()
    expect(absoluteYearFromEraYear(withEras, 100, 'AE')).toBeNull()
    expect(absoluteYearFromEraYear(withEras, 0, null)).toBeNull()
    expect(absoluteYearFromEraYear(withEras, 501, 'XX')).toBeNull()
    expect(absoluteYearFromEraYear(defaultCalendar(), 501, '11E')).toBeNull()
  })

  it('campo digitado aceita número, milhar e "501 11E"', () => {
    expect(parseGoToYearInput(withEras, '7501', null)).toBe(7501)
    expect(parseGoToYearInput(withEras, '7.501', null)).toBe(7501)
    expect(parseGoToYearInput(withEras, '501', '11E')).toBe(7501)
    expect(parseGoToYearInput(withEras, '501 11E', null)).toBe(7501)
    expect(parseGoToYearInput(withEras, '501 11e', '1E')).toBe(7501)
    expect(parseGoToYearInput(withEras, '  42  ', null)).toBe(42)
  })

  it('campo digitado recusa texto que não é ano', () => {
    expect(parseGoToYearInput(withEras, '', null)).toBeNull()
    expect(parseGoToYearInput(withEras, 'abc', null)).toBeNull()
    expect(parseGoToYearInput(withEras, '501 XX', null)).toBeNull()
    expect(parseGoToYearInput(withEras, '-5', null)).toBeNull()
    expect(parseGoToYearInput(withEras, '0', null)).toBeNull()
  })
})

describe('0.6.37 — busca de evento/aniversário na grade', () => {
  const events = [
    event({ id: 'e-coroacao', title: 'A coroação de Epitoli', day: 3, month: 2, year: 7501 }),
    event({ id: 'e-guerra', title: 'Guerra Continental', day: 1, month: 0, year: 2560 }),
    event({ id: 'e-coroa', title: 'Coroa perdida', day: 9, month: 4, year: 800 }),
  ]
  const birthdays = [
    birthday({ cardId: 'c-hildo', title: 'Hildo Vulktorin', day: 15, month: 5, year: 7420 }),
    birthday({ cardId: 'c-corona', title: 'Corona, a tecelã', day: 2, month: 1, year: null }),
  ]

  it('acha sem acento nem maiúscula, com a data do achado', () => {
    const hits = searchCalendarEntries(events, birthdays, 'coroacao')
    expect(hits).toEqual([
      { kind: 'event', id: 'e-coroacao', title: 'A coroação de Epitoli', day: 3, month: 2, year: 7501 },
    ])
    expect(searchCalendarEntries(events, birthdays, 'HILDO')[0]).toMatchObject({
      kind: 'birthday',
      id: 'c-hildo',
      year: 7420,
    })
  })

  it('quem começa com o texto vem primeiro; sem ano vai por último', () => {
    const hits = searchCalendarEntries(events, birthdays, 'coro')
    expect(hits.map((h) => h.id)).toEqual(['e-coroa', 'c-corona', 'e-coroacao'])
  })

  it('busca vazia ou sem achado devolve lista vazia, e o limite vale', () => {
    expect(searchCalendarEntries(events, birthdays, '   ')).toEqual([])
    expect(searchCalendarEntries(events, birthdays, 'dragão')).toEqual([])
    expect(searchCalendarEntries(events, birthdays, 'coro', 2)).toHaveLength(2)
  })
})

describe('0.6.37 — textos do ir para/busca', () => {
  it('pt e en têm as chaves novas', () => {
    for (const locale of ['pt-BR', 'en'] as const) {
      expect(translate(locale, 'timeline.grid.goTo')).not.toBe('timeline.grid.goTo')
      expect(translate(locale, 'timeline.grid.goToButton')).not.toBe('timeline.grid.goToButton')
      expect(translate(locale, 'timeline.grid.searchPlaceholder')).not.toBe('timeline.grid.searchPlaceholder')
      expect(translate(locale, 'timeline.grid.jumpYears', { delta: '+100' })).toContain('100')
    }
  })
})
