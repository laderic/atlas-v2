import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { runMigrations } from '@atlas/core/db/migrations'
import { listBirthdays } from '@atlas/core/services/birthdays'
import { daysUntilMonthDay, defaultCalendar, formatFantasyDateShort, parseBirthdayValue, parseCalendarConfig } from '@atlas/core/services/calendar'
import { ensureDefaultCardTypes, createCard, createWorld, listCardTypes, updateCard } from '@atlas/core/services/store'
import { getCalendar, saveCalendar } from '@atlas/core/services/timeline'

function openTestDb(): Database.Database {
  const db = new Database(':memory:')
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  runMigrations(db)
  return db
}

function seedWorld(db: Database.Database) {
  const world = createWorld(db, { name: 'Mundo Teste' })
  const personagem = listCardTypes(db, world.id).find((t) => t.name === 'Personagem')!
  return { world, personagem }
}

function seedBirthday(db: Database.Database, worldId: string, typeId: string, title: string, nascimento: Record<string, unknown>) {
  return createCard(db, { worldId, title, typeId, properties: { nascimento } })
}

describe('data atual do mundo e contagem de dias (0.4.4)', () => {
  it('o calendário padrão não tem data atual', () => {
    expect(defaultCalendar().currentDate).toBeNull()
  })

  it('parseCalendarConfig guarda a data atual válida e descarta a inválida', () => {
    const ok = parseCalendarConfig({ months: [{ name: 'Janeiro', days: 30 }], weekdays: ['Seg'], moons: [], currentDate: { day: 15, month: 0, year: 340 } })
    expect(ok.currentDate).toEqual({ day: 15, month: 0, year: 340 })
    const badDay = parseCalendarConfig({ months: [{ name: 'Janeiro', days: 30 }], weekdays: ['Seg'], moons: [], currentDate: { day: 31, month: 0, year: 340 } })
    expect(badDay.currentDate).toBeNull()
    const badMonth = parseCalendarConfig({ months: [{ name: 'Janeiro', days: 30 }], weekdays: ['Seg'], moons: [], currentDate: { day: 1, month: 5, year: 340 } })
    expect(badMonth.currentDate).toBeNull()
    const badYear = parseCalendarConfig({ months: [{ name: 'Janeiro', days: 30 }], weekdays: ['Seg'], moons: [], currentDate: { day: 1, month: 0, year: 0 } })
    expect(badYear.currentDate).toBeNull()
  })

  it('a data atual persiste no saveCalendar e volta no getCalendar', () => {
    const db = openTestDb()
    const { world } = seedWorld(db)
    const cal = defaultCalendar()
    cal.currentDate = { day: 20, month: 11, year: 340 }
    saveCalendar(db, world.id, cal)
    expect(getCalendar(db, world.id).currentDate).toEqual({ day: 20, month: 11, year: 340 })
    db.close()
  })

  it('formatFantasyDateShort mostra o ano só quando ele existe', () => {
    const cal = defaultCalendar()
    expect(formatFantasyDateShort(cal, { day: 15, month: 2, year: 320 })).toBe('15 de Março, ano 320')
    expect(formatFantasyDateShort(cal, { day: 15, month: 2, year: null })).toBe('15 de Março')
    expect(formatFantasyDateShort(cal, { day: 5, month: 0 })).toBe('5 de Janeiro')
  })

  it('daysUntilMonthDay: hoje é 0, amanhã é 1 e o dia já passado volta no ano que vem', () => {
    const cal = defaultCalendar() // 12 meses de 30 dias = 360 dias/ano
    const today = { day: 20, month: 11, year: 340 }
    expect(daysUntilMonthDay(cal, today, 11, 20)).toBe(0)
    expect(daysUntilMonthDay(cal, today, 11, 21)).toBe(1)
    expect(daysUntilMonthDay(cal, today, 0, 5)).toBe(15) // 5 de Janeiro: 10 dias de Dezembro + 5
    expect(daysUntilMonthDay(cal, today, 11, 19)).toBe(359)
  })
})

describe('parseBirthdayValue (0.4.4)', () => {
  it('aceita data completa e data sem ano', () => {
    expect(parseBirthdayValue({ day: 15, month: 2, year: 320 })).toEqual({ day: 15, month: 2, year: 320 })
    expect(parseBirthdayValue({ day: 15, month: 2, year: null })).toEqual({ day: 15, month: 2, year: null })
    expect(parseBirthdayValue({ day: 15, month: 2 })).toEqual({ day: 15, month: 2, year: null })
  })

  it('rejeita formatos inválidos', () => {
    expect(parseBirthdayValue(null)).toBeNull()
    expect(parseBirthdayValue('15/03')).toBeNull()
    expect(parseBirthdayValue({ month: 2, year: 320 })).toBeNull()
    expect(parseBirthdayValue({ day: '15', month: 2 })).toBeNull()
    expect(parseBirthdayValue({ day: 15, month: 2, year: 0 })).toBeNull()
    expect(parseBirthdayValue({ day: 15, month: 2, year: '320' })).toBeNull()
    expect(parseBirthdayValue([15, 2])).toBeNull()
  })
})

describe('campo Nascimento no Personagem (0.4.4)', () => {
  it('mundos novos já nascem com o campo Nascimento (tipo date)', () => {
    const db = openTestDb()
    const { personagem } = seedWorld(db)
    const field = personagem.schema.find((f) => f.key === 'nascimento')
    expect(field).toEqual({ key: 'nascimento', label: 'Nascimento', kind: 'date' })
    db.close()
  })

  it('mundos antigos ganham o campo no ensure, sem duplicar ao rodar de novo', () => {
    const db = openTestDb()
    const { world, personagem } = seedWorld(db)
    // Simula um mundo antigo: tira o campo do schema na mão.
    const oldSchema = personagem.schema.filter((f) => f.key !== 'nascimento')
    db.prepare(`UPDATE card_types SET schema = ? WHERE id = ?`).run(JSON.stringify(oldSchema), personagem.id)
    // Lê o schema cru do banco (listCardTypes se autocura sozinho).
    const rawBefore = db.prepare(`SELECT schema FROM card_types WHERE id = ?`).get(personagem.id) as { schema: string }
    expect(JSON.parse(rawBefore.schema).some((f: { key: string }) => f.key === 'nascimento')).toBe(false)
    ensureDefaultCardTypes(db)
    const after = listCardTypes(db, world.id).find((t) => t.name === 'Personagem')!
    expect(after.schema.filter((f) => f.key === 'nascimento')).toHaveLength(1)
    expect(after.schema.find((f) => f.key === 'nascimento')).toEqual({ key: 'nascimento', label: 'Nascimento', kind: 'date' })
    // Os campos antigos continuam lá, na mesma ordem, e o novo vai no fim.
    // (1.0.36: os campos profundos também entram pelo ensure, antes do nascimento que faltava.)
    expect(after.schema.map((f) => f.key)).toEqual(['titulo', 'idade', 'morte', 'pai', 'mae', 'conjuge', 'ocupacao', 'aparencia', 'motivacao', 'medo', 'segredo', 'arco', 'passado', 'habitos', 'comportamento', 'nascimento'])
    ensureDefaultCardTypes(db)
    const twice = listCardTypes(db, world.id).find((t) => t.name === 'Personagem')!
    expect(twice.schema.filter((f) => f.key === 'nascimento')).toHaveLength(1)
    db.close()
  })

  it('updateCard guarda a data válida e descarta a malformada', () => {
    const db = openTestDb()
    const { world, personagem } = seedWorld(db)
    const hero = createCard(db, { worldId: world.id, title: 'Herói', typeId: personagem.id })
    const saved = updateCard(db, hero.id, { properties: { nascimento: { day: 15, month: 2, year: 320 } } })
    expect(saved.properties.nascimento).toEqual({ day: 15, month: 2, year: 320 })
    const bad = updateCard(db, hero.id, { properties: { nascimento: { day: 'quinze', month: 2 } } })
    expect(bad.properties.nascimento).toBeUndefined()
    db.close()
  })
})

describe('listBirthdays (0.4.4)', () => {
  it('lista ordenada pelo dia do ano; sem aniversário e data inválida ficam fora', () => {
    const db = openTestDb()
    const { world, personagem } = seedWorld(db)
    seedBirthday(db, world.id, personagem.id, 'Cedo', { day: 5, month: 0, year: 300 })
    seedBirthday(db, world.id, personagem.id, 'Tarde', { day: 10, month: 2, year: 310 })
    seedBirthday(db, world.id, personagem.id, 'Meio', { day: 20, month: 1 })
    createCard(db, { worldId: world.id, title: 'Sem Aniversário', typeId: personagem.id })
    // Dia 31 num mês de 30 dias: data inválida no calendário, fica fora.
    seedBirthday(db, world.id, personagem.id, 'Data Errada', { day: 31, month: 0, year: 300 })
    const list = listBirthdays(db, world.id)
    expect(list.map((b) => b.title)).toEqual(['Cedo', 'Meio', 'Tarde'])
    expect(list[0]).toMatchObject({ day: 5, month: 0, year: 300, dayOfYear: 4, daysUntil: null, nextAge: null })
    expect(list[1]).toMatchObject({ day: 20, month: 1, year: null })
    db.close()
  })

  it('com a data atual: dias até o próximo, hoje, e a idade que fará', () => {
    const db = openTestDb()
    const { world, personagem } = seedWorld(db)
    const cal = defaultCalendar()
    cal.currentDate = { day: 20, month: 11, year: 340 } // 20 de Dezembro, ano 340
    saveCalendar(db, world.id, cal)
    seedBirthday(db, world.id, personagem.id, 'Hoje', { day: 20, month: 11, year: 310 })
    seedBirthday(db, world.id, personagem.id, 'Daqui a 5', { day: 25, month: 11, year: 300 })
    seedBirthday(db, world.id, personagem.id, 'Ano Que Vem', { day: 5, month: 0, year: 300 })
    seedBirthday(db, world.id, personagem.id, 'Sem Ano', { day: 1, month: 0 })
    const list = listBirthdays(db, world.id)
    const byTitle = new Map(list.map((b) => [b.title, b]))
    // Hoje: 0 dias, faz 30 anos (340 - 310).
    expect(byTitle.get('Hoje')).toMatchObject({ daysUntil: 0, nextAge: 30 })
    // 25 de Dezembro: 5 dias, faz 40 anos ainda este ano.
    expect(byTitle.get('Daqui a 5')).toMatchObject({ daysUntil: 5, nextAge: 40 })
    // 5 de Janeiro já passou este ano: 15 dias, faz 41 no ano que vem.
    expect(byTitle.get('Ano Que Vem')).toMatchObject({ daysUntil: 15, nextAge: 41 })
    // Sem ano de nascimento: dias contam, idade não. 1º de Janeiro está a 11 dias (10 de Dezembro + 1).
    expect(byTitle.get('Sem Ano')).toMatchObject({ daysUntil: 11, nextAge: null })
    // Ordenado pelo dia do ano: Janeiro vem primeiro.
    expect(list.map((b) => b.title)).toEqual(['Sem Ano', 'Ano Que Vem', 'Hoje', 'Daqui a 5'])
    db.close()
  })

  it('respeita o calendário configurado do mundo (meses com outros tamanhos)', () => {
    const db = openTestDb()
    const { world, personagem } = seedWorld(db)
    const cal = defaultCalendar()
    cal.months = [{ name: 'Primavera', days: 10 }, { name: 'Verão', days: 10 }]
    cal.currentDate = { day: 8, month: 1, year: 5 }
    saveCalendar(db, world.id, cal)
    seedBirthday(db, world.id, personagem.id, 'Verão', { day: 5, month: 1, year: 2 })
    // Dia 11 num mês de 10 dias: inválido, fica fora.
    seedBirthday(db, world.id, personagem.id, 'Fora', { day: 11, month: 0 })
    const list = listBirthdays(db, world.id)
    expect(list.map((b) => b.title)).toEqual(['Verão'])
    // Dia do ano: 10 (Primavera) + 4 = 14; hoje é o dia 17 do ano (10 + 7) — faltam 17 dias, ano de 20 dias: (14 - 17 + 20) % 20 = 17. Idade: o aniversário já passou este ano, faz 4 no ano 6.
    expect(list[0]).toMatchObject({ dayOfYear: 14, daysUntil: 17, nextAge: 4 })
    db.close()
  })

  it('mundo sem aniversários devolve lista vazia', () => {
    const db = openTestDb()
    const { world } = seedWorld(db)
    expect(listBirthdays(db, world.id)).toEqual([])
    db.close()
  })
})
