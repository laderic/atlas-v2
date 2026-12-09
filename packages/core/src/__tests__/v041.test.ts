import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PDFDocument } from 'pdf-lib'
import ExcelJS from 'exceljs'
import { ensureCharacterSheetsTable, ensurePhase3Tables, runMigrations } from '@atlas/core/db/migrations'
import { BACKUP_TABLES, exportWorldZip, importSaveZip } from '@atlas/core/services/backup'
import { createBook, createChapter, createRevision, listRevisions, removeRevision } from '@atlas/core/services/books'
import { createCharacterSheet, getCharacterSheet, listCharacterSheets, removeCharacterSheet, updateCharacterSheet } from '@atlas/core/services/characterSheets'
import { exportXlsxBuffer, importXlsxBuffer } from '@atlas/core/services/excelSheet'
import { fillPdfBytes, inspectPdfBytes } from '@atlas/core/services/pdfSheet'
import { getSheetTemplate, SHEET_TEMPLATES } from '@atlas/core/services/sheetTemplates'
import { createTimelineEvent, listTimelineEvents, saveCalendar } from '@atlas/core/services/timeline'
import { defaultCalendar } from '@atlas/core/services/calendar'
import { createCard, createWorld } from '@atlas/core/services/store'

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

/**
 * Banco estilo Atlas antigo (v1, user_version = 10) COM a timeline_events
 * real da v1: colunas timeline_id/era_id/version/sort_value/date_label/
 * card_id — sem world_id, dia, mês ou ano. É o formato que quebrava a
 * Linha do tempo na 0.4.0 ("no such column: world_id").
 */
function openV1TimelineDb(): Database.Database {
  const db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  db.exec(`
    CREATE TABLE worlds (id TEXT PRIMARY KEY, name TEXT NOT NULL);
    CREATE TABLE cards (id TEXT PRIMARY KEY, world_id TEXT NOT NULL, title TEXT NOT NULL);
    CREATE TABLE timelines (id TEXT PRIMARY KEY, world_id TEXT NOT NULL REFERENCES worlds(id) ON DELETE CASCADE, name TEXT NOT NULL, calendar TEXT NOT NULL DEFAULT '{}');
    CREATE TABLE eras (id TEXT PRIMARY KEY, timeline_id TEXT NOT NULL REFERENCES timelines(id) ON DELETE CASCADE, name TEXT NOT NULL, color TEXT, start_value REAL, end_value REAL, position INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE timeline_events (id TEXT PRIMARY KEY, timeline_id TEXT NOT NULL REFERENCES timelines(id) ON DELETE CASCADE, era_id TEXT REFERENCES eras(id) ON DELETE SET NULL, version TEXT NOT NULL DEFAULT 'canon', title TEXT NOT NULL, description TEXT, sort_value REAL NOT NULL, date_label TEXT, card_id TEXT REFERENCES cards(id) ON DELETE SET NULL);
  `)
  db.prepare(`INSERT INTO worlds VALUES ('w1', 'Mundo Antigo')`).run()
  db.prepare(`INSERT INTO cards VALUES ('c1', 'w1', 'Herói')`).run()
  db.prepare(`INSERT INTO timelines VALUES ('tl1', 'w1', 'Linha principal', '{}')`).run()
  db.prepare(
    `INSERT INTO timeline_events (id, timeline_id, version, title, description, sort_value, date_label, card_id) VALUES ('e1', 'tl1', 'canon', 'Fundação do reino', 'O reino nasceu.', 0, 'Ano 1', 'c1')`,
  ).run()
  db.pragma('user_version = 10')
  return db
}

describe('linha do tempo em banco v1 (0.4.1)', () => {
  it('abre sem erro num banco com a timeline_events antiga da v1', () => {
    const db = openV1TimelineDb()
    // É a abertura que o app faz: o ensure migra a tabela antiga.
    ensurePhase3Tables(db)
    // A linha do tempo do mundo abre: sem world_id na tabela antiga,
    // a lista nova começa vazia — sem lançar "no such column: world_id".
    expect(() => listTimelineEvents(db, 'w1')).not.toThrow()
    expect(listTimelineEvents(db, 'w1')).toHaveLength(0)
    // O evento antigo não se perdeu: ficou guardado em timeline_events_v1.
    const legacy = db.prepare(`SELECT * FROM timeline_events_v1`).all() as Record<string, unknown>[]
    expect(legacy).toHaveLength(1)
    expect(legacy[0].title).toBe('Fundação do reino')
    expect(legacy[0].date_label).toBe('Ano 1')
    expect(legacy[0].card_id).toBe('c1')
    // E dá para usar a linha do tempo nova no mesmo mundo.
    saveCalendar(db, 'w1', defaultCalendar())
    const event = createTimelineEvent(db, 'w1', { title: 'Coroação', day: 1, month: 0, year: 2, cardId: 'c1' })
    expect(event.title).toBe('Coroação')
    expect(listTimelineEvents(db, 'w1')).toHaveLength(1)
    db.close()
  })

  it('o ensure é idempotente: abrir duas vezes não apaga nada', () => {
    const db = openV1TimelineDb()
    ensurePhase3Tables(db)
    ensurePhase3Tables(db)
    const legacy = db.prepare(`SELECT * FROM timeline_events_v1`).all() as Record<string, unknown>[]
    expect(legacy).toHaveLength(1)
    expect(listTimelineEvents(db, 'w1')).toHaveLength(0)
    db.close()
  })

  it('banco v1 sem eventos de linha do tempo também abre', () => {
    const db = openV1TimelineDb()
    db.prepare(`DELETE FROM timeline_events`).run()
    ensurePhase3Tables(db)
    expect(listTimelineEvents(db, 'w1')).toHaveLength(0)
    expect(db.prepare(`SELECT * FROM timeline_events_v1`).all()).toHaveLength(0)
    db.close()
  })
})

describe('revisões apagáveis (0.4.1)', () => {
  it('apaga uma revisão por vez e some da lista', () => {
    const db = openTestDb()
    const { world } = seedWorld(db)
    const book = createBook(db, world.id, { title: 'Livro' })
    const chapter = createChapter(db, book.id, { title: 'Cap 1' })
    const r1 = createRevision(db, chapter.id, 'Primeira versão do capítulo.')
    const r2 = createRevision(db, chapter.id, 'Segunda versão do capítulo, revisada.')
    expect(listRevisions(db, chapter.id)).toHaveLength(2)
    removeRevision(db, r1.id)
    const rest = listRevisions(db, chapter.id)
    expect(rest).toHaveLength(1)
    expect(rest[0].id).toBe(r2.id)
    db.close()
  })

  it('apagar revisão inexistente avisa', () => {
    const db = openTestDb()
    expect(() => removeRevision(db, 'nao-existe')).toThrow('revisao-not-found')
    db.close()
  })
})

describe('fichas (0.4.1)', () => {
  it('existem pelo menos 3 modelos pré-feitos', () => {
    expect(SHEET_TEMPLATES.length).toBeGreaterThanOrEqual(3)
    for (const t of SHEET_TEMPLATES) {
      expect(t.name).toBeTruthy()
      expect(t.description).toBeTruthy()
    }
    expect(getSheetTemplate('personagem-rpg')).toBeTruthy()
    expect(getSheetTemplate('npc-simples')).toBeTruthy()
    expect(getSheetTemplate('criatura')).toBeTruthy()
    // Sem "Planilha em branco" (0.4.2): planilha só existe importada.
    expect(getSheetTemplate('planilha-branco')).toBeNull()
    expect(getSheetTemplate('nao-existe')).toBeNull()
  })

  it('cria ficha de cada modelo, com os campos do modelo', () => {
    const db = openTestDb()
    ensureCharacterSheetsTable(db)
    const { world, hero } = seedWorld(db)
    const rpg = createCharacterSheet(db, world.id, { name: 'Aria', templateId: 'personagem-rpg', cardId: hero.id })
    expect(rpg.kind).toBe('simples')
    expect(rpg.templateId).toBe('personagem-rpg')
    expect(rpg.cardId).toBe(hero.id)
    const sections = (rpg.data as { sections: { title: string; fields: { label: string }[] }[] }).sections
    expect(sections.map((s) => s.title)).toEqual(['Identidade', 'Atributos', 'Recursos', 'Perícias', 'Anotações'])
    // Atributos e Perícias nascem vazias (0.4.2, adendo): o campo de
    // bolinhas é genérico — quem usa cria e escreve o nome.
    const attributes = sections.find((s) => s.title === 'Atributos')!
    expect(attributes.fields).toHaveLength(0)
    expect(sections.find((s) => s.title === 'Perícias')!.fields).toHaveLength(0)
    const npc = createCharacterSheet(db, world.id, { name: 'Taverneiro', templateId: 'npc-simples' })
    expect((npc.data as { sections: { title: string }[] }).sections.map((s) => s.title)).toEqual(['Identidade', 'Detalhes', 'Anotações'])
    const creature = createCharacterSheet(db, world.id, { name: 'Dragão', templateId: 'criatura' })
    expect(creature.kind).toBe('simples')
    expect(listCharacterSheets(db, world.id)).toHaveLength(3)
    db.close()
  })

  it('ficha simples: adiciona e remove campos e seções', () => {
    const db = openTestDb()
    ensureCharacterSheetsTable(db)
    const { world } = seedWorld(db)
    const sheet = createCharacterSheet(db, world.id, {
      name: 'Teste',
      templateId: 'npc-simples',
      data: { sections: [{ id: 's1', title: 'Identidade', fields: [{ id: 'f1', label: 'Nome', kind: 'text', value: 'Aria' }] }] },
    })
    const updated = updateCharacterSheet(db, sheet.id, {
      data: {
        sections: [
          { id: 's1', title: 'Identidade', fields: [{ id: 'f1', label: 'Nome', kind: 'text', value: 'Aria' }, { id: 'f2', label: 'Idade', kind: 'number', value: '27' }] },
          { id: 's2', title: 'Nova seção', fields: [] },
        ],
      },
    })
    const sections = (updated.data as { sections: { title: string; fields: { label: string; value: string }[] }[] }).sections
    expect(sections).toHaveLength(2)
    expect(sections[0].fields).toHaveLength(2)
    expect(sections[0].fields[1]).toEqual({ id: 'f2', label: 'Idade', kind: 'number', value: '27' })
    // Remover um campo e uma seção.
    const trimmed = updateCharacterSheet(db, sheet.id, {
      data: { sections: [{ id: 's1', title: 'Identidade', fields: [{ id: 'f1', label: 'Nome', kind: 'text', value: 'Aria' }] }] },
    })
    expect((trimmed.data as { sections: unknown[] }).sections).toHaveLength(1)
    // Apagar a ficha.
    expect(removeCharacterSheet(db, sheet.id).filePathToDelete).toBeNull()
    expect(getCharacterSheet(db, sheet.id)).toBeNull()
    expect(listCharacterSheets(db, world.id)).toHaveLength(0)
    db.close()
  })

  it('criar ficha sem nome ou com modelo inválido avisa', () => {
    const db = openTestDb()
    ensureCharacterSheetsTable(db)
    const { world } = seedWorld(db)
    expect(() => createCharacterSheet(db, world.id, { name: '  ', templateId: 'personagem-rpg' })).toThrow('ficha-sem-nome')
    expect(() => createCharacterSheet(db, world.id, { name: 'X', templateId: 'nao-existe' })).toThrow('modelo-not-found')
    expect(() => updateCharacterSheet(db, 'nao-existe', { name: 'Y' })).toThrow('ficha-not-found')
    db.close()
  })

  it('backup e save de mundo incluem as fichas', async () => {
    expect(BACKUP_TABLES).toContain('character_sheets')
    const db = openTestDb()
    ensureCharacterSheetsTable(db)
    const dataDir = mkdtempSync(join(tmpdir(), 'atlas-data-'))
    const { world } = seedWorld(db)
    createCharacterSheet(db, world.id, { name: 'Aria', templateId: 'personagem-rpg' })
    createCharacterSheet(db, world.id, { name: 'Planilha', kind: 'planilha', data: { cells: { A1: 'x' } } })
    const zipPath = join(dataDir, 'save.zip')
    exportWorldZip(db, join(dataDir, 'media'), world.id, zipPath)
    expect(existsSync(zipPath)).toBe(true)
    const db2 = openTestDb()
    ensureCharacterSheetsTable(db2)
    const summary = await importSaveZip(db2, join(dataDir, 'media2'), zipPath)
    expect(summary.worldsImported).toBe(1)
    const sheets = listCharacterSheets(db2, world.id)
    expect(sheets).toHaveLength(2)
    expect(sheets.map((s) => s.name).sort()).toEqual(['Aria', 'Planilha'])
    db.close()
    db2.close()
  })
})

describe('importar e exportar Excel (0.4.1)', () => {
  async function sampleXlsx(): Promise<Buffer> {
    const wb = new ExcelJS.Workbook()
    const ws = wb.addWorksheet('Ficha')
    ws.getCell('A1').value = 'Nome'
    ws.getCell('B1').value = 'Força'
    ws.getCell('A2').value = 'Aria'
    ws.getCell('B2').value = 14
    ws.getCell('A3').value = 'Total'
    ws.getCell('B3').value = { formula: 'SUM(B2:B2)', result: 14 }
    ws.getCell('A4').value = 'Desconhecido'
    ws.getCell('B4').value = { formula: 'SOMEFUNC(B2)', result: 99 }
    return Buffer.from(await wb.xlsx.writeBuffer())
  }

  it('converte valores e fórmulas para o português do motor', async () => {
    const imported = await importXlsxBuffer(await sampleXlsx())
    expect(imported.sheetName).toBe('Ficha')
    expect(imported.sheetCount).toBe(1)
    expect(imported.data.cells['A1']).toBe('Nome')
    expect(imported.data.cells['A2']).toBe('Aria')
    expect(imported.data.cells['B2']).toBe('14')
    expect(imported.data.cells['B3']).toBe('=SOMA(B2:B2)')
    // A fórmula sem tradução vira o valor calculado — e avisa.
    expect(imported.data.cells['B4']).toBe('99')
    expect(imported.warnings).toHaveLength(1)
    expect(imported.warnings[0].ref).toBe('B4')
    expect(imported.warnings[0].reason).toContain('SOMEFUNC')
  })

  it('a fórmula importada funciona no motor de fórmulas do app', async () => {
    const { evaluateSheet } = await import('@atlas/core/services/formula')
    const imported = await importXlsxBuffer(await sampleXlsx())
    const results = evaluateSheet(imported.data.cells)
    const b3 = results['B3']
    expect(b3?.ok).toBe(true)
    if (b3?.ok) expect(b3.value).toBe(14)
  })

  it('exporta de volta para .xlsx com as fórmulas em inglês', async () => {
    const data = { cells: { A1: 'Nome', B2: '14', B3: '=SOMA(B2:B2)', C1: '=SE(B2>10;"forte";"fraco")' } }
    const { buffer, warnings } = await exportXlsxBuffer(data)
    expect(warnings).toHaveLength(0)
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(buffer as unknown as ArrayBuffer)
    const ws = wb.getWorksheet('Ficha')!
    expect(ws.getCell('B3').formula).toBe('SUM(B2:B2)')
    expect(ws.getCell('C1').formula).toBe('IF(B2>10,"forte","fraco")')
    expect(ws.getCell('B2').value).toBe(14)
  })

  it('rejeita arquivo que não é .xlsx', async () => {
    await expect(importXlsxBuffer(Buffer.from('não é planilha'))).rejects.toThrow(/xlsx-/)
  })
})

describe('importar PDF (0.4.1)', () => {
  async function sampleFillablePdf(): Promise<Buffer> {
    const doc = await PDFDocument.create()
    const page = doc.addPage([600, 800])
    const form = doc.getForm()
    const name = form.createTextField('nome')
    name.addToPage(page, { x: 50, y: 700, width: 200, height: 20 })
    const check = form.createCheckBox('maior_de_idade')
    check.addToPage(page, { x: 50, y: 650, width: 15, height: 15 })
    const dropdown = form.createDropdown('classe')
    dropdown.addOptions(['Guerreiro', 'Mago', 'Ladino'])
    dropdown.addToPage(page, { x: 50, y: 600, width: 150, height: 20 })
    return Buffer.from(await doc.save())
  }

  it('lê os campos de um PDF preenchível', async () => {
    const bytes = await sampleFillablePdf()
    const info = await inspectPdfBytes(bytes)
    expect(info.fillable).toBe(true)
    expect(info.error).toBeNull()
    expect(info.fields.map((f) => f.name).sort()).toEqual(['classe', 'maior_de_idade', 'nome'])
    const nome = info.fields.find((f) => f.name === 'nome')!
    expect(nome.type).toBe('text')
    expect(nome.label).toBe('nome')
    const classe = info.fields.find((f) => f.name === 'classe')!
    expect(classe.type).toBe('dropdown')
    expect(classe.options).toEqual(['Guerreiro', 'Mago', 'Ladino'])
    const check = info.fields.find((f) => f.name === 'maior_de_idade')!
    expect(check.type).toBe('checkbox')
    expect(check.value).toBe(false)
  })

  it('preenche os campos e os valores ficam no arquivo', async () => {
    const bytes = await sampleFillablePdf()
    const filled = await fillPdfBytes(bytes, { nome: 'Aria', maior_de_idade: true, classe: 'Mago' })
    const reloaded = await PDFDocument.load(filled)
    const form = reloaded.getForm()
    expect(form.getTextField('nome').getText()).toBe('Aria')
    expect(form.getCheckBox('maior_de_idade').isChecked()).toBe(true)
    expect(form.getDropdown('classe').getSelected()).toEqual(['Mago'])
    // Inspecionar de novo mostra os valores preenchidos.
    const info = await inspectPdfBytes(filled)
    expect(info.fields.find((f) => f.name === 'nome')!.value).toBe('Aria')
  })

  it('PDF sem campos não é preenchível, mas abre', async () => {
    const doc = await PDFDocument.create()
    doc.addPage([600, 800])
    const bytes = Buffer.from(await doc.save())
    const info = await inspectPdfBytes(bytes)
    expect(info.fillable).toBe(false)
    expect(info.fields).toHaveLength(0)
  })

  it('bytes que não são PDF avisam', async () => {
    const info = await inspectPdfBytes(Buffer.from('não é um pdf'))
    expect(info.fillable).toBe(false)
    expect(info.error).not.toBeNull()
  })
})
