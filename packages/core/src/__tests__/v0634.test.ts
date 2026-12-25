import Database from 'better-sqlite3'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { initializeDatabase } from '@atlas/core/db/initialize'
import { LATEST_VERSION, currentVersion, ensure0634, runMigrations } from '@atlas/core/db/migrations'
import { translate } from '@atlas/core/locales'
import { defaultCalendar } from '@atlas/core/services/calendar'
import { storeMedia } from '@atlas/core/services/media'
import { mediaUsage } from '@atlas/core/services/mediaLibrary'
import { createCard, createWorld } from '@atlas/core/services/store'
import {
  createTimelineEvent,
  listTimelineEvents,
  updateTimelineEvent,
} from '@atlas/core/services/timeline'
import {
  fantasyDateFromDayNumber,
  formatTimelineDuration,
  layoutTimelineBars,
  timelineEventDurationDays,
  timelineGapLabel,
} from '@atlas/core/services/timelineVisual'
import type { TimelineEvent } from '@atlas/core/types'
import { buildPlayerWorldManifest, buildWorldManifest, importWorldManifest } from '@atlas/core/services/worldTransfer'

/**
 * 0.6.34 — linha do tempo visual (reel do LegendKeeper que o laderic
 * mandou): cards de evento com capa, salto de tempo escrito, evento
 * com duração, vista horizontal de barras/sobreposição e evento
 * ligado a card com cor própria. Aqui fica a regra: duração e salto
 * calculados pelo calendário do mundo, faixas sem esconder
 * sobreposição, migração v24, save levando tudo, save antigo
 * importando e modo jogador sem vazar card/capa secretos.
 */

const PLAYER = { playerMode: true }

function openTestDb(): Database.Database {
  const db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  initializeDatabase(db)
  return db
}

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

describe('0.6.34 — linha do tempo visual', () => {
  it('migração v24 adiciona fim/cor/capa e o ensure é idempotente', () => {
    const db = new Database(':memory:')
    db.pragma('foreign_keys = ON')
    runMigrations(db)
    expect(LATEST_VERSION).toBe(26)
    expect(currentVersion(db)).toBe(26)
    ensure0634(db)
    ensure0634(db)
    const cols = (db.pragma('table_info(timeline_events)') as { name: string }[]).map((c) => c.name)
    expect(cols).toEqual(expect.arrayContaining(['end_day', 'end_month', 'end_year', 'color', 'cover_media_id']))
  })

  it('duração e salto escritos no calendário do mundo (pt e en)', () => {
    const calendar = defaultCalendar() // 12 meses de 30 dias = 360 dias/ano
    expect(formatTimelineDuration(calendar, 160)).toBe('5 meses')
    expect(formatTimelineDuration(calendar, 720)).toBe('2 anos')
    expect(formatTimelineDuration(calendar, 360 * 504)).toBe('504 anos')
    expect(formatTimelineDuration(calendar, 1)).toBe('1 dia')
    expect(formatTimelineDuration(calendar, 360 + 90)).toBe('1 ano e 3 meses')
    expect(formatTimelineDuration(calendar, 720, 'en')).toBe('2 years')

    const war = ev({ id: 'guerra', year: 2560 })
    const conquest = ev({ id: 'conquista', year: 3997 })
    expect(timelineGapLabel(calendar, war, conquest)).toBe('1.437 anos depois')
    expect(timelineGapLabel(calendar, war, war)).toBe('no mesmo dia')
    const later = ev({ id: 'depois', year: 2560, month: 5, day: 11 })
    expect(timelineGapLabel(calendar, war, later)).toBe('5 meses depois')
    expect(fantasyDateFromDayNumber(calendar, 0)).toEqual({ day: 1, month: 0, year: 1 })
    expect(fantasyDateFromDayNumber(calendar, 360 + 30 + 4)).toEqual({ day: 5, month: 1, year: 2 })
  })

  it('barras horizontais: sobreposição em faixas separadas, pontual vira marca, zoom estica', () => {
    const calendar = defaultCalendar()
    const events = [
      ev({ id: 'era', year: 6996, endDay: 1, endMonth: 0, endYear: 7500 }),
      ev({ id: 'queda', year: 6996, month: 9, day: 21 }),
      ev({ id: 'guerra', year: 7000, endDay: 1, endMonth: 0, endYear: 7002 }),
      ev({ id: 'depois', year: 7501 }),
    ]
    const layout = layoutTimelineBars(calendar, events, { widthPx: 1000, zoom: 1 })
    // 0.6.35: o título ao lado da marca também ocupa espaço na faixa,
    // então são 3 faixas (antes 2) — nenhum título sobrepõe o vizinho.
    expect(layout.lanes).toBe(3)
    const byId = new Map(layout.bars.map((b) => [b.eventId, b]))
    expect(byId.get('era')!.lane).not.toBe(byId.get('guerra')!.lane)
    expect(byId.get('era')!.lane).not.toBe(byId.get('queda')!.lane)
    expect(byId.get('queda')!.width).toBeGreaterThanOrEqual(10)
    expect(byId.get('era')!.width).toBeGreaterThan(byId.get('guerra')!.width)
    expect(layout.ticks.length).toBeGreaterThan(2)
    expect(layout.ticks[0].label).toContain('Ano')

    const zoomed = layoutTimelineBars(calendar, events, { widthPx: 1000, zoom: 4 })
    expect(zoomed.widthPx).toBeGreaterThanOrEqual(layout.widthPx * 4)
    expect(zoomed.bars.find((b) => b.eventId === 'era')!.width).toBeCloseTo(byId.get('era')!.width * 4, 0)
    // Milênios comprimidos no zoom 1: cabe na largura dada, com uma
    // folguinha para o título ao lado da última marca (0.6.35).
    expect(layout.widthPx).toBeGreaterThanOrEqual(1000)
    expect(layout.widthPx).toBeLessThan(1150)
  })

  it('criar/editar evento com duração, cor, capa e card ligado; fim antes do começo é recusado', () => {
    const db = openTestDb()
    const dataDir = mkdtempSync(join(tmpdir(), 'atlas-0634-'))
    const world = createWorld(db, { name: 'Mundo' })
    const hero = createCard(db, { worldId: world.id, title: 'Hildo' })
    const cover = storeMedia(db, join(dataDir, 'media'), {
      worldId: world.id,
      buffer: Buffer.from('capa'),
      name: 'guerra.png',
      type: 'image/png',
    })

    const war = createTimelineEvent(db, world.id, {
      title: 'Guerra Continental',
      day: 1,
      month: 0,
      year: 2560,
      endDay: 1,
      endMonth: 0,
      endYear: 2562,
      color: '#B5542D',
      coverMediaId: cover.id,
      cardId: hero.id,
    })
    expect(war.color).toBe('#b5542d')
    expect(war.coverMediaId).toBe(cover.id)
    expect(timelineEventDurationDays(defaultCalendar(), war)).toBe(720)
    expect(mediaUsage(db, cover.id)).toContain('timeline-event')

    expect(() =>
      createTimelineEvent(db, world.id, {
        title: 'Invertido',
        day: 1,
        month: 0,
        year: 3000,
        endDay: 1,
        endMonth: 0,
        endYear: 2999,
      }),
    ).toThrow('evento-fim-antes-inicio')
    expect(() =>
      createTimelineEvent(db, world.id, { title: 'Cor ruim', day: 1, month: 0, year: 1, color: 'vermelho' }),
    ).toThrow('evento-cor-invalida')
    expect(() =>
      createTimelineEvent(db, world.id, { title: 'Capa ruim', day: 1, month: 0, year: 1, coverMediaId: 'nada' }),
    ).toThrow('media-not-found')

    const edited = updateTimelineEvent(db, war.id, { endDay: null, endMonth: null, endYear: null, color: null })
    expect(edited.endYear).toBeNull()
    expect(edited.color).toBeNull()
    expect(edited.coverMediaId).toBe(cover.id)

    const point = createTimelineEvent(db, world.id, { title: 'Coroação', day: 5, month: 2, year: 2561 })
    expect(point.endYear).toBeNull()
    expect(listTimelineEvents(db, world.id).map((e) => e.title)).toEqual(['Guerra Continental', 'Coroação'])
  })

  it('save leva duração/cor/capa, save antigo sem as colunas importa e jogador não vaza segredo', () => {
    const db = openTestDb()
    const dataDir = mkdtempSync(join(tmpdir(), 'atlas-0634-save-'))
    const world = createWorld(db, { name: 'Mundo' })
    const secret = createCard(db, { worldId: world.id, title: 'Covil', secret: true })
    const cover = storeMedia(db, join(dataDir, 'media'), {
      worldId: world.id,
      buffer: Buffer.from('segredo'),
      name: 'covil.png',
      type: 'image/png',
    })
    createTimelineEvent(db, world.id, {
      title: 'Era do Silêncio ||o covil acorda||',
      day: 1,
      month: 0,
      year: 6996,
      endDay: 1,
      endMonth: 0,
      endYear: 7500,
      color: '#8e3b54',
      coverMediaId: cover.id,
      cardId: secret.id,
    })

    // Modo jogador na leitura: sem vínculo, sem capa, sem trecho secreto.
    const playerEvents = listTimelineEvents(db, world.id, PLAYER)
    expect(playerEvents[0].cardId).toBeNull()
    expect(playerEvents[0].coverMediaId).toBeNull()
    expect(playerEvents[0].title).not.toContain('covil acorda')
    expect(playerEvents[0].endYear).toBe(7500)

    // Save normal leva tudo; importar em banco novo preserva.
    const { manifest } = buildWorldManifest(db, world.id)
    const db2 = openTestDb()
    importWorldManifest(db2, manifest)
    const imported = listTimelineEvents(db2, world.id)
    expect(imported[0].endYear).toBe(7500)
    expect(imported[0].color).toBe('#8e3b54')
    expect(imported[0].coverMediaId).toBe(cover.id)
    expect(imported[0].cardId).toBe(secret.id)

    // Cópia do jogador: evento fica, vínculo e capa do segredo saem,
    // e a mídia da capa não viaja no arquivo.
    const { manifest: playerManifest } = buildPlayerWorldManifest(db, world.id)
    const rows = playerManifest.tables.timeline_events as Record<string, unknown>[]
    expect(rows[0].card_id).toBeNull()
    expect(rows[0].cover_media_id).toBeNull()
    expect(String(rows[0].title)).not.toContain('covil acorda')
    const mediaRows = playerManifest.tables.media as Record<string, unknown>[]
    expect(mediaRows.some((r) => r.id === cover.id)).toBe(false)

    // Save antigo: linhas sem as colunas novas importam pontuais.
    const oldManifest = structuredClone(manifest)
    for (const row of oldManifest.tables.timeline_events as Record<string, unknown>[]) {
      delete row.end_day
      delete row.end_month
      delete row.end_year
      delete row.color
      delete row.cover_media_id
    }
    const db3 = openTestDb()
    importWorldManifest(db3, oldManifest)
    const old = listTimelineEvents(db3, world.id)
    expect(old[0].endYear).toBeNull()
    expect(old[0].color).toBeNull()
    expect(old[0].coverMediaId).toBeNull()
  })

  it('textos pt/en da vista visual existem', () => {
    for (const key of [
      'timeline.view.vertical',
      'timeline.view.horizontal',
      'timeline.events.hasEnd',
      'timeline.events.colorLabel',
      'timeline.gap.later',
      'timeline.duration.year.other',
    ]) {
      expect(translate('pt-BR', key)).not.toBe(key)
      expect(translate('en', key)).not.toBe(key)
    }
  })
})
