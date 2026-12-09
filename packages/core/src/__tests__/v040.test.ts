import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ensurePhase3Tables, runMigrations } from '@atlas/core/db/migrations'
import { BACKUP_TABLES, exportWorldZip, importSaveZip } from '@atlas/core/services/backup'
import { createBook, createChapter, listRevisions, restoreRevision, updateChapter } from '@atlas/core/services/books'
import { defaultCalendar, fantasyDayNumber, formatFantasyDate, isValidFantasyDate, moonPhase, parseCalendarConfig } from '@atlas/core/services/calendar'
import { displayCellValue, evaluateSheet } from '@atlas/core/services/formula'
import { createQuest, createSession, listQuests, listSessions, setQuestStatus } from '@atlas/core/services/quests'
import { getSheet, saveSheet } from '@atlas/core/services/sheets'
import { createCard, createWorld } from '@atlas/core/services/store'
import { createTimelineEvent, getCalendar, listTimelineEvents, saveCalendar } from '@atlas/core/services/timeline'

function openTestDb(): Database.Database {
  const db = new Database(':memory:')
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  runMigrations(db)
  return db
}

function seedWorld(db: Database.Database) {
  const world = createWorld(db, { name: 'Mundo Teste' })
  const hero = createCard(db, { worldId: world.id, title: 'Herói' })
  return { world, hero }
}

/** Banco estilo Atlas antigo (v1, user_version = 10): sem as tabelas da Fase 3. */
function openV1StyleDb(): Database.Database {
  const db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  db.exec(`
    CREATE TABLE worlds (id TEXT PRIMARY KEY, name TEXT NOT NULL);
    CREATE TABLE cards (id TEXT PRIMARY KEY, world_id TEXT NOT NULL, title TEXT NOT NULL);
  `)
  db.prepare(`INSERT INTO worlds (id, name) VALUES ('w1', 'Mundo Antigo')`).run()
  db.prepare(`INSERT INTO cards (id, world_id, title) VALUES ('c1', 'w1', 'Herói')`).run()
  db.pragma('user_version = 10')
  return db
}

describe('calendário de fantasia (0.4.0)', () => {
  it('o padrão tem 12 meses de 30 dias, semana de 7 e 1 lua de 28', () => {
    const cal = defaultCalendar()
    expect(cal.months).toHaveLength(12)
    expect(cal.months.every((m) => m.days === 30)).toBe(true)
    expect(cal.weekdays).toHaveLength(7)
    expect(cal.moons).toEqual([{ name: 'Lua', cycleDays: 28 }])
  })

  it('valida dia e mês no calendário', () => {
    const cal = defaultCalendar()
    expect(isValidFantasyDate(cal, { day: 30, month: 0, year: 1 })).toBe(true)
    expect(isValidFantasyDate(cal, { day: 31, month: 0, year: 1 })).toBe(false)
    expect(isValidFantasyDate(cal, { day: 1, month: 12, year: 1 })).toBe(false)
    expect(isValidFantasyDate(cal, { day: 0, month: 0, year: 1 })).toBe(false)
    expect(isValidFantasyDate(cal, { day: 1, month: 0, year: 0 })).toBe(false)
  })

  it('ordena datas pelo número absoluto de dias', () => {
    const cal = defaultCalendar()
    const a = fantasyDayNumber(cal, { day: 1, month: 0, year: 1 })
    const b = fantasyDayNumber(cal, { day: 1, month: 1, year: 1 })
    const c = fantasyDayNumber(cal, { day: 1, month: 0, year: 2 })
    expect(a).toBe(0)
    expect(b).toBe(30)
    expect(c).toBe(360)
    expect(a < b && b < c).toBe(true)
  })

  it('formata a data com o dia da semana', () => {
    const cal = defaultCalendar()
    expect(formatFantasyDate(cal, { day: 15, month: 2, year: 342 })).toBe('Sexta, 15 de Março, ano 342')
  })

  it('a lua tem fases ao longo do ciclo', () => {
    const moon = { name: 'Lua', cycleDays: 28 }
    expect(moonPhase(moon, 0)).toBe('Nova')
    expect(moonPhase(moon, 7)).toBe('Crescente')
    expect(moonPhase(moon, 14)).toBe('Cheia')
    expect(moonPhase(moon, 21)).toBe('Minguante')
  })

  it('parse tolera configuração incompleta ou inválida', () => {
    const parsed = parseCalendarConfig({ months: [{ name: 'Sol', days: 0 }, { name: 'Chuva', days: 40 }], weekdays: [] })
    expect(parsed.months).toEqual([{ name: 'Chuva', days: 40 }])
    expect(parsed.weekdays).toHaveLength(7)
    expect(parseCalendarConfig(null).months).toHaveLength(12)
    expect(parseCalendarConfig('lixo').moons).toEqual([{ name: 'Lua', cycleDays: 28 }])
  })
})

describe('linha do tempo (0.4.0)', () => {
  it('o mundo nasce com o calendário padrão e aceita calendário próprio', () => {
    const db = openTestDb()
    const { world } = seedWorld(db)
    expect(getCalendar(db, world.id).months).toHaveLength(12)
    const custom = { months: [{ name: 'Primavera', days: 90 }, { name: 'Inverno', days: 90 }], weekdays: ['Dia 1', 'Dia 2'], moons: [] }
    const saved = saveCalendar(db, world.id, custom)
    expect(saved.months).toHaveLength(2)
    expect(getCalendar(db, world.id).months[0].name).toBe('Primavera')
    db.close()
  })

  it('cria eventos em ordem cronológica e rejeita data inválida', () => {
    const db = openTestDb()
    const { world, hero } = seedWorld(db)
    createTimelineEvent(db, world.id, { title: 'Coroação', day: 1, month: 5, year: 340 })
    createTimelineEvent(db, world.id, { title: 'Nascimento', day: 10, month: 0, year: 320, cardId: hero.id })
    const events = listTimelineEvents(db, world.id)
    expect(events.map((e) => e.title)).toEqual(['Nascimento', 'Coroação'])
    expect(events[0].cardId).toBe(hero.id)
    expect(() => createTimelineEvent(db, world.id, { title: 'Impossível', day: 31, month: 0, year: 340 })).toThrow('data-invalida')
    expect(() => createTimelineEvent(db, world.id, { title: 'Sem card', day: 1, month: 0, year: 340, cardId: 'inexistente' })).toThrow('card-not-found')
    db.close()
  })
})

describe('quests e sessões (0.4.0)', () => {
  it('quest nasce ativa, troca de status e liga cards', () => {
    const db = openTestDb()
    const { world, hero } = seedWorld(db)
    const quest = createQuest(db, world.id, { title: 'Achar a espada', description: 'Na caverna.' })
    expect(quest.status).toBe('ativa')
    const done = setQuestStatus(db, quest.id, 'concluida')
    expect(done.status).toBe('concluida')
    expect(() => setQuestStatus(db, quest.id, 'inventada' as never)).toThrow('quest-status-invalido')
    const quests = listQuests(db, world.id)
    expect(quests).toHaveLength(1)
    expect(quests[0].title).toBe('Achar a espada')
    db.close()
  })

  it('sessões em ordem da mais recente, com quest ligada', () => {
    const db = openTestDb()
    const { world } = seedWorld(db)
    const quest = createQuest(db, world.id, { title: 'Quest' })
    const s1 = createSession(db, world.id, { title: 'Sessão 1', date: new Date(2026, 0, 10).getTime(), questId: quest.id })
    const s2 = createSession(db, world.id, { title: 'Sessão 2', date: new Date(2026, 0, 17).getTime() })
    const sessions = listSessions(db, world.id)
    expect(sessions.map((s) => s.title)).toEqual(['Sessão 2', 'Sessão 1'])
    expect(sessions[1].questId).toBe(quest.id)
    expect(s1.questId).toBe(quest.id)
    expect(s2.questId).toBe(null)
    expect(() => createSession(db, world.id, { title: 'Ruim', date: -1 })).toThrow('sessao-data-invalida')
    expect(() => createSession(db, world.id, { title: 'Ruim', date: Date.now(), questId: 'inexistente' })).toThrow('quest-not-found')
    db.close()
  })
})

describe('livros, capítulos e revisões (0.4.0)', () => {
  it('capítulo com autosave de texto e revisões pela regra de relevância', () => {
    const db = openTestDb()
    const { world } = seedWorld(db)
    const book = createBook(db, world.id, { title: 'Crônicas' })
    const chapter = createChapter(db, book.id, { title: 'Capítulo 1' })
    // Primeira gravação com texto cria a revisão.
    const longText = Array.from({ length: 30 }, (_, i) => `palavra${i}`).join(' ')
    updateChapter(db, chapter.id, { content: longText })
    let revisions = listRevisions(db, chapter.id)
    expect(revisions).toHaveLength(1)
    expect(revisions[0].wordCount).toBe(30)
    // Mudança pequena e recente não cria revisão.
    updateChapter(db, chapter.id, { content: `${longText} extra` })
    expect(listRevisions(db, chapter.id)).toHaveLength(1)
    // Mudança grande cria revisão nova.
    const muchLonger = `${longText} ${Array.from({ length: 30 }, (_, i) => `nova${i}`).join(' ')}`
    updateChapter(db, chapter.id, { content: muchLonger })
    revisions = listRevisions(db, chapter.id)
    expect(revisions).toHaveLength(2)
    // Restaurar a primeira revisão guarda o texto atual antes.
    const restored = restoreRevision(db, revisions[1].id)
    expect(restored.content).toBe(longText)
    const after = listRevisions(db, chapter.id)
    expect(after.some((r) => r.content === muchLonger)).toBe(true)
    db.close()
  })
})

describe('fórmulas em português (0.4.0)', () => {
  const val = (cells: Record<string, string>, ref: string): string => {
    const results = evaluateSheet(cells)
    return displayCellValue(results[ref], cells[ref])
  }

  it('SOMA com intervalo e referências', () => {
    expect(val({ A1: '10', A2: '20', A3: '30', B1: '=SOMA(A1:A3)' }, 'B1')).toBe('60')
    expect(val({ A1: '5', B1: '=SOMA(A1;10;2)' }, 'B1')).toBe('17')
    expect(val({ A1: '2', B1: '=A1*3+1' }, 'B1')).toBe('7')
    expect(val({ A1: '2', B1: '=(A1+3)*2' }, 'B1')).toBe('10')
  })

  it('MÉDIA, MÁXIMO, MÍNIMO, CONT.NÚM e CONT.VALORES', () => {
    const cells = { A1: '10', A2: '20', A3: '30', B1: '=MÉDIA(A1:A3)', B2: '=MÁXIMO(A1:A3)', B3: '=MÍNIMO(A1:A3)', B4: '=CONT.NÚM(A1:A3)', B5: '=CONT.VALORES(A1:A3)' }
    expect(val(cells, 'B1')).toBe('20')
    expect(val(cells, 'B2')).toBe('30')
    expect(val(cells, 'B3')).toBe('10')
    expect(val(cells, 'B4')).toBe('3')
    expect(val(cells, 'B5')).toBe('3')
  })

  it('SE, E, OU e NÃO com comparações', () => {
    expect(val({ A1: '15', B1: '=SE(A1>10;"Alto";"Baixo")' }, 'B1')).toBe('Alto')
    expect(val({ A1: '5', B1: '=SE(A1>10;"Alto";"Baixo")' }, 'B1')).toBe('Baixo')
    expect(val({ A1: '5', B1: '=E(A1>1;A1<10)' }, 'B1')).toBe('VERDADEIRO')
    expect(val({ A1: '5', B1: '=OU(A1>10;A1=5)' }, 'B1')).toBe('VERDADEIRO')
    expect(val({ A1: '5', B1: '=NÃO(A1=5)' }, 'B1')).toBe('FALSO')
    // O ramo não escolhido do SE não dá erro.
    expect(val({ B1: '=SE(VERDADEIRO;1;1/0)' }, 'B1')).toBe('1')
  })

  it('CONCATENAR, ARRED, ABS e vírgula decimal', () => {
    expect(val({ A1: 'Olá', B1: '=CONCATENAR(A1;" mundo")' }, 'B1')).toBe('Olá mundo')
    expect(val({ B1: '=ARRED(3,567;2)' }, 'B1')).toBe('3,57')
    expect(val({ B1: '=ABS(-7)' }, 'B1')).toBe('7')
    expect(val({ A1: '1,5', B1: '=A1*2' }, 'B1')).toBe('3')
    expect(val({ A1: 'Mago', B1: '=A1&" o Bravo"' }, 'B1')).toBe('Mago o Bravo')
  })

  it('erro vira #ERRO sem quebrar o resto', () => {
    const cells = { A1: '=1/0', A2: '=SOMA(', A3: '=A3+1', B1: '=SOMA(A1:A3)', C1: '42' }
    const results = evaluateSheet(cells)
    expect(displayCellValue(results.A1, cells.A1)).toBe('#ERRO')
    expect(displayCellValue(results.A2, cells.A2)).toBe('#ERRO')
    expect(displayCellValue(results.A3, cells.A3)).toBe('#ERRO')
    expect(displayCellValue(results.B1, cells.B1)).toBe('#ERRO')
    expect(displayCellValue(results.C1, cells.C1)).toBe('42')
    expect(val({ B1: '=FUNCAOQUE NAOEXISTE(1)' }, 'B1')).toBe('#ERRO')
  })
})

describe('planilha do card (0.4.0)', () => {
  it('grava e lê as células do card, normalizando as referências', () => {
    const db = openTestDb()
    const { hero } = seedWorld(db)
    expect(getSheet(db, hero.id).cells).toEqual({})
    const saved = saveSheet(db, hero.id, { a1: '10', B2: '=SOMA(A1:A1)', 'ZZZ1': 'lixo', C3: '' })
    expect(saved.cells).toEqual({ A1: '10', B2: '=SOMA(A1:A1)' })
    expect(getSheet(db, hero.id).cells).toEqual({ A1: '10', B2: '=SOMA(A1:A1)' })
    expect(() => saveSheet(db, 'inexistente', { A1: '1' })).toThrow('card-not-found')
    db.close()
  })
})

describe('Fase 3 no banco do Atlas antigo e no backup (0.4.0)', () => {
  it('ensurePhase3Tables cria as tabelas num banco v1 (user_version = 10)', () => {
    const db = openV1StyleDb()
    ensurePhase3Tables(db)
    const names = (db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table'`).all() as { name: string }[]).map((r) => r.name)
    for (const t of ['world_calendars', 'timeline_events', 'quests', 'quest_cards', 'sessions', 'books', 'chapters', 'chapter_revisions', 'card_sheets']) {
      expect(names).toContain(t)
    }
    // E dá para usar: calendário e evento no mundo antigo.
    saveCalendar(db, 'w1', defaultCalendar())
    const event = createTimelineEvent(db, 'w1', { title: 'Fundação', day: 1, month: 0, year: 1, cardId: 'c1' })
    expect(event.title).toBe('Fundação')
    expect(listTimelineEvents(db, 'w1')).toHaveLength(1)
    db.close()
  })

  it('backup e save de mundo incluem as tabelas da Fase 3', async () => {
    expect(BACKUP_TABLES).toContain('world_calendars')
    expect(BACKUP_TABLES).toContain('timeline_events')
    expect(BACKUP_TABLES).toContain('quests')
    expect(BACKUP_TABLES).toContain('sessions')
    expect(BACKUP_TABLES).toContain('books')
    expect(BACKUP_TABLES).toContain('chapters')
    expect(BACKUP_TABLES).toContain('chapter_revisions')
    expect(BACKUP_TABLES).toContain('card_sheets')
    const db = openTestDb()
    const dataDir = mkdtempSync(join(tmpdir(), 'atlas-data-'))
    const { world, hero } = seedWorld(db)
    saveCalendar(db, world.id, { months: [{ name: 'Sol', days: 100 }], weekdays: ['Dia'], moons: [] })
    createTimelineEvent(db, world.id, { title: 'Evento', day: 5, month: 0, year: 2 })
    const quest = createQuest(db, world.id, { title: 'Quest' })
    createSession(db, world.id, { title: 'Sessão', date: Date.now() })
    const book = createBook(db, world.id, { title: 'Livro' })
    const chapter = createChapter(db, book.id, { title: 'Cap 1' })
    updateChapter(db, chapter.id, { content: 'Era uma vez uma história longa o suficiente para virar revisão de verdade.' })
    saveSheet(db, hero.id, { A1: '10', B1: '=SOMA(A1:A1)' })
    // Exporta o mundo e importa num banco vazio: tudo chega lá.
    const zipPath = join(dataDir, 'save.zip')
    exportWorldZip(db, join(dataDir, 'media'), world.id, zipPath)
    expect(existsSync(zipPath)).toBe(true)
    const db2 = openTestDb()
    const summary = await importSaveZip(db2, join(dataDir, 'media2'), zipPath)
    expect(summary.worldsImported).toBe(1)
    expect(getCalendar(db2, world.id).months[0].name).toBe('Sol')
    expect(listTimelineEvents(db2, world.id)).toHaveLength(1)
    expect(listQuests(db2, world.id)).toHaveLength(1)
    expect(listSessions(db2, world.id)).toHaveLength(1)
    expect(listRevisions(db2, chapter.id).length).toBeGreaterThan(0)
    expect(getSheet(db2, hero.id).cells).toEqual({ A1: '10', B1: '=SOMA(A1:A1)' })
    // A quest importada manteve o vínculo com o mundo (o card ligado via
    // quest_cards não foi testado aqui porque a quest não tinha card).
    expect(quest.id).toBeTruthy()
    db.close()
    db2.close()
  })
})
