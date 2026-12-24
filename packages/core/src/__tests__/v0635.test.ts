import { describe, expect, it } from 'vitest'
import { translate } from '@atlas/core/locales'
import { defaultCalendar } from '@atlas/core/services/calendar'
import { layoutBirthdayTimeline, layoutTimelineBars } from '@atlas/core/services/timelineVisual'
import type { TimelineEvent } from '@atlas/core/types'

/**
 * 0.6.35 — correções do teste do laderic: capa escolhida pela grade de
 * miniaturas da biblioteca (tela, provada na sonda) e título do evento
 * sempre visível na vista horizontal — dentro da barra quando cabe,
 * ao lado da marca quando ela é curta, sem sobrepor o vizinho.
 */

function ev(partial: Partial<TimelineEvent> & { id: string; year: number }): TimelineEvent {
  return {
    worldId: 'w',
    title: partial.id,
    description: '',
    day: 1,
    month: 0,
    endDay: null,
    endMonth: null,
    endYear: null,
    color: null,
    coverMediaId: null,
    cardId: null,
    createdAt: 0,
    updatedAt: 0,
    ...partial,
  }
}

describe('0.6.35 — título sempre visível na horizontal', () => {
  it('evento longo leva o título dentro; pontual leva ao lado da marca', () => {
    const calendar = defaultCalendar()
    const events = [
      ev({ id: 'longo', title: 'A coroação de Epitoli', year: 1, endDay: 1, endMonth: 6, endYear: 3 }),
      ev({ id: 'pontual', title: 'A queda da torre', year: 1, month: 2 }),
    ]
    const layout = layoutTimelineBars(calendar, events, { widthPx: 1000, zoom: 1 })
    const longo = layout.bars.find((b) => b.eventId === 'longo')!
    const pontual = layout.bars.find((b) => b.eventId === 'pontual')!
    expect(longo.labelSide).toBe('inside')
    expect(longo.label).toContain('A coroação de Epitoli')
    expect(longo.label).toContain('anos')
    expect(pontual.width).toBeLessThan(56)
    expect(pontual.labelSide).toBe('right')
    expect(pontual.label).toBe('A queda da torre')
    expect(pontual.labelWidth).toBeGreaterThan(50)
  })

  it('título de fora não sobrepõe o vizinho: desce de faixa', () => {
    const calendar = defaultCalendar()
    // Dois pontuais perto um do outro numa história longa: as marcas
    // caberiam na mesma faixa, mas os títulos ao lado se cruzariam.
    const events = [
      ev({ id: 'a', title: 'Primeiro acontecimento importante', year: 100 }),
      ev({ id: 'b', title: 'Segundo acontecimento importante', year: 101 }),
      ev({ id: 'fim', title: 'Era distante', year: 5000 }),
    ]
    const layout = layoutTimelineBars(calendar, events, { widthPx: 1000, zoom: 1 })
    const a = layout.bars.find((b) => b.eventId === 'a')!
    const b = layout.bars.find((b) => b.eventId === 'b')!
    expect(a.labelSide).toBe('right')
    expect(b.labelSide).toBe('right')
    expect(a.lane).not.toBe(b.lane)
  })

  it('evento no fim do desenho mostra o título à esquerda da marca', () => {
    const calendar = defaultCalendar()
    const events = [
      ev({ id: 'comeco', title: 'Começo', year: 1 }),
      ev({ id: 'ultimo', title: 'O último grande acontecimento do mundo', year: 100 }),
    ]
    const layout = layoutTimelineBars(calendar, events, { widthPx: 700, zoom: 1 })
    const ultimo = layout.bars.find((b) => b.eventId === 'ultimo')!
    expect(ultimo.labelSide).toBe('left')
    expect(ultimo.x - 6 - ultimo.labelWidth).toBeGreaterThanOrEqual(0)
  })

  it('zoom aproximando, o título volta para dentro da barra', () => {
    const calendar = defaultCalendar()
    const events = [
      ev({ id: 'guerra', title: 'Guerra curta', year: 10, endDay: 1, endMonth: 0, endYear: 12 }),
      ev({ id: 'era', title: 'Era longa', year: 1, endDay: 1, endMonth: 0, endYear: 500 }),
    ]
    const longe = layoutTimelineBars(calendar, events, { widthPx: 1000, zoom: 1 })
    const perto = layoutTimelineBars(calendar, events, { widthPx: 1000, zoom: 60 })
    expect(longe.bars.find((b) => b.eventId === 'guerra')!.labelSide).not.toBe('inside')
    expect(perto.bars.find((b) => b.eventId === 'guerra')!.labelSide).toBe('inside')
  })

  it('textos novos do seletor de capa em pt e en', () => {
    for (const key of [
      'timeline.events.coverChoose',
      'timeline.events.coverRemove',
      'timeline.events.coverPickerTitle',
      'home.banner.chooseFromLibrary',
      'home.banner.libraryTitle',
      'timeline.tabs.birthdays',
      'timeline.birthdays.moreAria',
    ]) {
      expect(translate('pt-BR', key)).not.toBe(key)
      expect(translate('en', key)).not.toBe(key)
    }
  })
})


describe('0.6.35 — linha separada de aniversários', () => {
  const b = (cardId: string, title: string, year: number | null, month = 0, day = 1) => ({
    cardId,
    title,
    day,
    month,
    year,
  })

  it('ponto por personagem, etiqueta empilhada sem sobrepor a vizinha', () => {
    const calendar = defaultCalendar()
    const layout = layoutBirthdayTimeline(
      calendar,
      [b('a', 'Galandriel Elagon', 700), b('b', 'Larika Platon', 1250), b('c', 'Jirika Fraton', 1252), b('d', 'Madeline Fulkir', 1254)],
      { widthPx: 1200 },
    )
    expect(layout.points).toHaveLength(4)
    expect(layout.badges).toHaveLength(0)
    // Datas próximas empilham em alturas diferentes.
    const rows = layout.points.slice(1).map((p) => p.row)
    expect(new Set(rows).size).toBe(3)
    // Nenhuma etiqueta cruza outra na mesma altura.
    for (const p of layout.points) {
      for (const q of layout.points) {
        if (p === q || p.row !== q.row) continue
        expect(p.labelLeft + p.labelWidth <= q.labelLeft || q.labelLeft + q.labelWidth <= p.labelLeft).toBe(true)
      }
    }
    expect(layout.ticks.length).toBeGreaterThan(2)
  })

  it('juntando gente demais vira selo +N; expandindo, todos aparecem', () => {
    const calendar = defaultCalendar()
    const crowd = Array.from({ length: 10 }, (_, i) => b(`c${i}`, `Personagem ${i}`, 1300, 0, 1 + i))
    const layout = layoutBirthdayTimeline(calendar, [...crowd, b('velho', 'Ancião', 100)], { widthPx: 1200 })
    expect(layout.badges.length).toBeGreaterThan(0)
    const hidden = layout.points.filter((p) => p.hidden)
    expect(hidden.length).toBeGreaterThan(0)
    expect(layout.badges.reduce((sum, bd) => sum + bd.count, 0)).toBe(hidden.length)
    const expanded = layoutBirthdayTimeline(calendar, [...crowd, b('velho', 'Ancião', 100)], {
      widthPx: 1200,
      maxRows: Number.POSITIVE_INFINITY,
    })
    expect(expanded.badges).toHaveLength(0)
    expect(expanded.points.every((p) => !p.hidden)).toBe(true)
    expect(expanded.rows).toBeGreaterThan(layout.rows)
  })

  it('sem ano de nascimento não entra no eixo', () => {
    const calendar = defaultCalendar()
    const layout = layoutBirthdayTimeline(calendar, [b('a', 'Com ano', 900), b('b', 'Sem ano', null)], { widthPx: 900 })
    expect(layout.points.map((p) => p.cardId)).toEqual(['a'])
  })
})


describe('0.6.35 — tutorial com as funções novas', () => {
  it('passos novos existem em pt/en: geradores, segredos, Wiki, grafo, menção, tempo visual, aniversários, miniaturas', () => {
    const checks: [number, string, string][] = [
      [4, 'cartãozinho', 'small card'],
      [5, 'Modo jogador', 'Player mode'],
      [8, 'vista horizontal', 'horizontal view'],
      [9, 'Aniversários', 'Birthdays'],
      [12, 'Grafo de relações', 'Relation graph'],
      [18, 'Geradores e tabelas', 'Generators and tables'],
      [21, 'Adicionar bloco', 'Add block'],
    ]
    for (const [n, pt, en] of checks) {
      const ptAll = translate('pt-BR', `tutorial.step.${n}.title`) + ' ' + translate('pt-BR', `tutorial.step.${n}.text`)
      const enAll = translate('en', `tutorial.step.${n}.title`) + ' ' + translate('en', `tutorial.step.${n}.text`)
      expect(ptAll).toContain(pt)
      expect(enAll).toContain(en)
    }
    expect(translate('pt-BR', 'tutorial.step.3.text')).toContain('miniaturas')
    expect(translate('en', 'tutorial.step.3.text')).toContain('thumbnail')
    expect(translate('pt-BR', 'tutorial.step.27.title')).toBe('Pronto!')
  })
})
