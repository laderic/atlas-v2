import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import ExcelJS from 'exceljs'
import { PDFDocument, PDFName, PDFString } from 'pdf-lib'
import { ensureCharacterSheetsTable, runMigrations } from '@atlas/core/db/migrations'
import { copyCharacterSheet, createCharacterSheet, getCharacterSheet, listCharacterSheets, normalizeSimpleSheetData, updateCharacterSheet, SIMPLE_SHEET_MAX_NOTES_LENGTH, SIMPLE_SHEET_MAX_VALUE_LENGTH } from '@atlas/core/services/characterSheets'
import { exportXlsxBuffer, importXlsxBuffer, translateAtlasFormulaToExcel, translateExcelFormulaToAtlas } from '@atlas/core/services/excelSheet'
import { evaluateSheet } from '@atlas/core/services/formula'
import { storeMedia } from '@atlas/core/services/media'
import { inspectPdfBytes } from '@atlas/core/services/pdfSheet'
import { getSheetTemplate, SHEET_TEMPLATES, templatesForCardType } from '@atlas/core/services/sheetTemplates'
import { normalizeSpreadsheetData, spreadsheetBounds } from '@atlas/core/services/sheets'
import { createCard, createWorld } from '@atlas/core/services/store'
import type { SimpleSheetData } from '@atlas/core'

function openTestDb(): Database.Database {
  const db = new Database(':memory:')
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  runMigrations(db)
  return db
}

function seedWorld(db: Database.Database) {
  const world = createWorld(db, { name: 'Mundo Teste' })
  const hero = createCard(db, { worldId: world.id, title: 'Vicente Viscond' })
  const creatureCard = createCard(db, { worldId: world.id, title: 'Dragão' })
  return { world, hero, creatureCard }
}

/** Valor calculado de uma célula, ou undefined quando deu erro. */
function cellValue(results: Record<string, { ok: boolean; value?: unknown; error?: string }>, ref: string): unknown {
  const r = results[ref]
  return r && r.ok ? r.value : undefined
}

describe('fórmulas em português com célula vazia (0.4.2)', () => {
  it('INT, ARRED.PARA.BAIXO e ARRED.PARA.CIMA funcionam como no Excel', () => {
    const results = evaluateSheet({
      A1: '=INT(5,7)',
      A2: '=INT(-5,7)',
      A3: '=ARRED.PARA.BAIXO(5,7)',
      A4: '=ARRED.PARA.BAIXO(-5,7)',
      A5: '=ARRED.PARA.CIMA(5,2)',
      A6: '=ARRED.PARA.CIMA(-5,2)',
      A7: '=ARRED.PARA.BAIXO(5,678;1)',
      A8: '=ARRED.PARA.CIMA(5,671;1)',
    })
    expect(cellValue(results, 'A1')).toBe(5)
    expect(cellValue(results, 'A2')).toBe(-6)
    expect(cellValue(results, 'A3')).toBe(5)
    expect(cellValue(results, 'A4')).toBe(-5)
    expect(cellValue(results, 'A5')).toBe(6)
    expect(cellValue(results, 'A6')).toBe(-6)
    expect(cellValue(results, 'A7')).toBe(5.6)
    expect(cellValue(results, 'A8')).toBe(5.7)
  })

  it('célula vazia propaga em branco — o modificador não vira -5', () => {
    // A fórmula real da ficha do usuário: K12 = SE(G12>=10;ARRED.PARA.BAIXO((G12-10)/2);ARRED.PARA.CIMA((G12-10)/2)).
    const formula = '=SE(G12>=10;ARRED.PARA.BAIXO((G12-10)/2);ARRED.PARA.CIMA((G12-10)/2))'
    const empty = evaluateSheet({ G12: '', K12: formula })
    expect(empty['K12']?.ok).toBe(true)
    expect(cellValue(empty, 'K12')).toBe('')
    // Com atributo preenchido, o modificador calcula certo.
    const withAttr = evaluateSheet({ G12: '14', K12: formula })
    expect(cellValue(withAttr, 'K12')).toBe(2)
    const lowAttr = evaluateSheet({ G12: '7', K12: formula })
    expect(cellValue(lowAttr, 'K12')).toBe(-2)
    // Conta direta com vazio também fica em branco.
    const direct = evaluateSheet({ H22: '', L22: '=H22+1', M22: '=H22>5', N22: '=ABS(H22)', O22: '=SE(H22;"x";"y")' })
    expect(cellValue(direct, 'L22')).toBe('')
    expect(cellValue(direct, 'M22')).toBe('')
    expect(cellValue(direct, 'N22')).toBe('')
    expect(cellValue(direct, 'O22')).toBe('')
  })

  it('SOMA e MÉDIA ignoram células vazias no intervalo', () => {
    const results = evaluateSheet({ A1: '2', A2: '', A3: '4', B1: '=SOMA(A1:A3)', B2: '=MÉDIA(A1:A3)', B3: '=CONT.NÚM(A1:A3)', B4: '=CONT.VALORES(A1:A3)' })
    expect(cellValue(results, 'B1')).toBe(6)
    expect(cellValue(results, 'B2')).toBe(3)
    expect(cellValue(results, 'B3')).toBe(2)
    expect(cellValue(results, 'B4')).toBe(2)
  })

  it('a fórmula do Nível do usuário calcula certo: Int(SUM(1+ROUNDUP(V3/4)))', () => {
    const translated = translateExcelFormulaToAtlas('=Int(SUM(1+ROUNDUP(V3/4)))')
    expect(translated).toBe('=INT(SOMA(1+ARRED.PARA.CIMA(V3/4)))')
    const results = evaluateSheet({ V3: '1', V4: translated! })
    expect(cellValue(results, 'V4')).toBe(2)
    const back = translateAtlasFormulaToExcel(translated!)
    expect(back).toBe('=INT(SUM(1+ROUNDUP(V3/4)))')
  })

  it('nome definido ganha da função quando não vem `(` depois: `Int` é a célula, `Int(` é a função', () => {
    const definedNames = new Map([
      ['INT', 'X12'],
      ['PROF', 'V4'],
    ])
    // `Int+Prof*1.5` — Int é o modificador de Inteligência (X12).
    expect(translateExcelFormulaToAtlas('=Int+Prof*1.5', { definedNames })).toBe('=X12+V4*1,5')
    // `Int(...)` continua sendo a função.
    expect(translateExcelFormulaToAtlas('=Int(5.7)', { definedNames })).toBe('=INT(5,7)')
    // Sem o nome definido, `Int` solto não traduz.
    expect(translateExcelFormulaToAtlas('=Int+1')).toBeNull()
  })
})

describe('importar e exportar Excel com layout (0.4.2)', () => {
  async function sampleRichXlsx(): Promise<Buffer> {
    const wb = new ExcelJS.Workbook()
    const ws = wb.addWorksheet('Ficha')
    ws.getCell('A1').value = 'Ficha de Teste'
    ws.mergeCells('A1:D1')
    ws.getCell('A1').font = { bold: true, size: 14 }
    ws.getCell('A1').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF434343' } }
    ws.getCell('A1').font = { bold: true, size: 14, color: { argb: 'FFFFFFFF' } }
    ws.getCell('A2').value = 'Força'
    ws.getCell('B2').value = 14
    ws.getCell('B2').font = { bold: true }
    ws.getCell('B2').border = { top: { style: 'thin' }, right: { style: 'thin' }, bottom: { style: 'thin' }, left: { style: 'thin' } }
    ws.getCell('A3').value = 'Modificador'
    ws.getCell('B3').value = { formula: 'IF(B2>=10,ROUNDDOWN((B2-10)/2),ROUNDUP((B2-10)/2))', result: 2 }
    ws.getCell('A4').value = 'Vazio'
    ws.getCell('B4').value = { formula: 'IF(B5>=10,ROUNDDOWN((B5-10)/2),ROUNDUP((B5-10)/2))', result: -5 }
    ws.getCell('C2').value = 'extra'
    ws.getColumn(1).width = 20
    ws.getColumn(2).width = 10
    ws.getRow(1).height = 30
    wb.definedNames.add('Ficha!$B$2', 'For')
    ws.getCell('D2').value = { formula: 'For+1', result: 15 }
    const other = wb.addWorksheet('Registro')
    other.getCell('A1').value = 'não importar'
    return Buffer.from(await wb.xlsx.writeBuffer())
  }

  it('preserva mesclas, larguras, alturas e formatação', async () => {
    const imported = await importXlsxBuffer(await sampleRichXlsx())
    expect(imported.sheetName).toBe('Ficha')
    expect(imported.sheetCount).toBe(2)
    expect(imported.warnings.some((w) => w.reason.includes('2 planilhas'))).toBe(true)
    expect(imported.data.merges).toContain('A1:D1')
    expect(imported.data.colWidths?.['0']).toBeGreaterThan(100)
    expect(imported.data.colWidths?.['1']).toBeGreaterThan(50)
    expect(imported.data.rowHeights?.['0']).toBe(40)
    expect(imported.data.styles?.['A1']?.bold).toBe(true)
    expect(imported.data.styles?.['A1']?.fill).toBe('#434343')
    expect(imported.data.styles?.['A1']?.fontColor).toBe('#FFFFFF')
    expect(imported.data.styles?.['B2']?.bold).toBe(true)
    expect(imported.data.styles?.['B2']?.border?.top).toBe(true)
    expect(imported.data.styles?.['B2']?.border?.left).toBe(true)
    // O modificador com atributo vazio fica em branco, não -5.
    const results = evaluateSheet(imported.data.cells)
    expect(imported.data.cells['B3']).toBe('=SE(B2>=10;ARRED.PARA.BAIXO((B2-10)/2);ARRED.PARA.CIMA((B2-10)/2))')
    expect(cellValue(results, 'B3')).toBe(2)
    expect(cellValue(results, 'B4')).toBe('')
    // Nome definido virou a referência.
    expect(imported.data.cells['D2']).toBe('=B2+1')
    expect(cellValue(results, 'D2')).toBe(15)
  })

  it('referência qualificada pela planilha traduz quando é a própria', () => {
    expect(translateExcelFormulaToAtlas("='Ficha'!B2+1", { sheetName: 'Ficha' })).toBe('=B2+1')
    expect(translateExcelFormulaToAtlas('=Ficha!B2+1', { sheetName: 'Ficha' })).toBe('=B2+1')
    expect(translateExcelFormulaToAtlas("='Outra'!B2+1", { sheetName: 'Ficha' })).toBeNull()
    expect(translateExcelFormulaToAtlas('=Outra!B2+1', { sheetName: 'Ficha' })).toBeNull()
  })

  it('exporta e relê preservando mescla, largura e formatação', async () => {
    const imported = await importXlsxBuffer(await sampleRichXlsx())
    const { buffer, warnings } = await exportXlsxBuffer(imported.data)
    expect(warnings).toHaveLength(0)
    const reloaded = await importXlsxBuffer(buffer)
    expect(reloaded.data.merges).toContain('A1:D1')
    expect(reloaded.data.styles?.['A1']?.bold).toBe(true)
    expect(reloaded.data.styles?.['A1']?.fill).toBe('#434343')
    expect(reloaded.data.cells['B3']).toBe('=SE(B2>=10;ARRED.PARA.BAIXO((B2-10)/2);ARRED.PARA.CIMA((B2-10)/2))')
    expect(reloaded.data.cells['D2']).toBe('=B2+1')
    const results = evaluateSheet(reloaded.data.cells)
    expect(cellValue(results, 'B3')).toBe(2)
    expect(cellValue(results, 'B4')).toBe('')
    // A segunda planilha não volta (só a primeira é importada/exportada).
    expect(reloaded.sheetCount).toBe(1)
  })

  it('limites da grade crescem com o layout', () => {
    const bounds = spreadsheetBounds({ cells: { A1: 'x' }, merges: ['A1:BO44'], colWidths: { '66': 30 } })
    expect(bounds.cols).toBe(67)
    expect(bounds.rows).toBe(44)
  })
})

describe('modelos de ficha (0.4.2)', () => {
  it('todos os modelos são fichas simples editáveis — sem planilha em branco', () => {
    expect(SHEET_TEMPLATES.length).toBeGreaterThanOrEqual(3)
    for (const t of SHEET_TEMPLATES) {
      expect(t.kind).toBe('simples')
    }
    expect(getSheetTemplate('planilha-branco')).toBeNull()
  })

  it('NPC refeito: Identidade com Nome, Local e Status, mais bloco de notas', () => {
    const npc = getSheetTemplate('npc-simples')!
    const { sections } = npc.data as { sections: { title: string; fields: { label: string; kind: string; options?: string[] }[] }[] }
    expect(sections.map((s) => s.title)).toEqual(['Identidade', 'Detalhes', 'Anotações'])
    const identity = sections[0].fields
    expect(identity.map((f) => f.label)).toEqual(['Nome', 'Local', 'Status'])
    const status = identity.find((f) => f.label === 'Status')!
    expect(status.kind).toBe('select')
    expect(status.options).toEqual(['Vivo', 'Morto', 'Desconhecido'])
    const notes = sections.find((s) => s.title === 'Anotações')!.fields[0]
    expect(notes.kind).toBe('notes')
  })

  it('Personagem usa número nos recursos; Atributos e Perícias nascem vazias para o campo de bolinhas genérico', () => {
    const rpg = getSheetTemplate('personagem-rpg')!
    const { sections } = rpg.data as { sections: { title: string; fields: { label: string; kind: string; dots?: number }[] }[] }
    const resources = sections.find((s) => s.title === 'Recursos')!.fields
    expect(resources.every((f) => f.kind === 'number')).toBe(true)
    // Adendo 0.4.2: o campo de bolinhas NÃO vem com lista fixa de nomes
    // — Atributos e Perícias nascem vazias; quem usa cria o campo em
    // "+ Campo → Bolinhas", escreve o nome e escolhe quantas bolinhas.
    expect(sections.find((s) => s.title === 'Atributos')!.fields).toHaveLength(0)
    expect(sections.find((s) => s.title === 'Perícias')!.fields).toHaveLength(0)
    const allDots = sections.flatMap((s) => s.fields).filter((f) => f.kind === 'dots')
    expect(allDots).toHaveLength(0)
  })

  it('cada modelo diz para qual tipo de card ele serve', () => {
    expect(templatesForCardType('Personagem').map((t) => t.id).sort()).toEqual([
      'exploracao-simples',
      'heroi-classico',
      'investigador-horror',
      'npc-simples',
      'personagem-narrativo',
      'personagem-rpg',
    ])
    expect(templatesForCardType('Criatura').map((t) => t.id)).toEqual(['criatura'])
    expect(templatesForCardType('Item')).toEqual([])
    expect(templatesForCardType(null)).toEqual([])
  })
})

describe('tipos de campo da ficha simples (0.4.2)', () => {
  it('normaliza kind, bolinhas e opções; kind inválido vira texto', () => {
    const data = normalizeSimpleSheetData({
      sections: [
        {
          id: 's1',
          title: 'Teste',
          fields: [
            { id: 'f1', label: 'Carisma', kind: 'dots', dots: 7, value: '3' },
            { id: 'f2', label: 'Status', kind: 'select', options: ['Vivo', 'Morto', 'Desconhecido'], value: 'Vivo' },
            { id: 'f3', label: 'Anotações', kind: 'notes', value: 'texto longo' },
            { id: 'f4', label: 'Estranho', kind: 'invalido', value: 'x' },
            { id: 'f5', label: 'Muitas', kind: 'dots', dots: 99, value: '1' },
            { id: 'f6', label: 'Sem kind', value: 'y' },
          ],
        },
      ],
    })
    const fields = data.sections[0].fields
    expect(fields[0].kind).toBe('dots')
    expect(fields[0].dots).toBe(7)
    expect(fields[1].kind).toBe('select')
    expect(fields[1].options).toEqual(['Vivo', 'Morto', 'Desconhecido'])
    expect(fields[2].kind).toBe('notes')
    expect(fields[3].kind).toBe('text')
    expect(fields[4].dots).toBe(10)
    expect(fields[5].kind).toBe('text')
  })

  it('bloco de notas aceita texto longo; campo comum é cortado em 2000', () => {
    const long = 'x'.repeat(15000)
    const data = normalizeSimpleSheetData({
      sections: [{ id: 's1', title: 'T', fields: [{ id: 'f1', label: 'Notas', kind: 'notes', value: long }, { id: 'f2', label: 'Texto', kind: 'text', value: long }] }],
    })
    expect(data.sections[0].fields[0].value).toHaveLength(SIMPLE_SHEET_MAX_NOTES_LENGTH)
    expect(data.sections[0].fields[1].value).toHaveLength(SIMPLE_SHEET_MAX_VALUE_LENGTH)
  })
})

describe('normalizar planilha com layout (0.4.2)', () => {
  it('descarta mescla inválida e corta largura/estilo fora do limite', () => {
    const data = normalizeSpreadsheetData({
      cells: { A1: 'x' },
      merges: ['A1:B2', 'Z9:A1', 'invalida'],
      colWidths: { '0': 3, '1': 9999 },
      rowHeights: { '0': 5 },
      styles: { A1: { bold: true, fill: '#FF434343', fontColor: 'red' }, B9: { italic: true } },
    })
    expect(data.merges).toEqual(['A1:B2'])
    expect(data.colWidths?.['0']).toBe(8)
    expect(data.colWidths?.['1']).toBe(400)
    expect(data.rowHeights?.['0']).toBe(12)
    expect(data.styles?.['A1']).toEqual({ bold: true, fill: '#434343' })
    expect(data.styles?.['B9']).toEqual({ italic: true })
  })
})

describe('copiar ficha para o card (0.4.2)', () => {
  it('a cópia nasce com o nome do card e a base fica intacta', () => {
    const db = openTestDb()
    ensureCharacterSheetsTable(db)
    const { world, hero } = seedWorld(db)
    const base = createCharacterSheet(db, world.id, { name: 'Ficha de Personagem RPG', templateId: 'personagem-rpg' })
    const copy = copyCharacterSheet(db, base.id, { name: `Ficha de ${hero.title}`, cardId: hero.id })
    expect(copy.name).toBe('Ficha de Vicente Viscond')
    expect(copy.cardId).toBe(hero.id)
    expect(copy.templateId).toBeNull()
    expect(copy.id).not.toBe(base.id)
    // Editar a cópia não mexe na base.
    const sections = (copy.data as SimpleSheetData).sections
    const edited = sections.map((s) => ({ ...s, fields: s.fields.map((f) => (f.label === 'Nome' ? { ...f, value: 'Vicente' } : f)) }))
    updateCharacterSheet(db, copy.id, { data: { sections: edited } })
    const baseAfter = getCharacterSheet(db, base.id)!
    const baseSections = (baseAfter.data as { sections: { fields: { label: string; value: string }[] }[] }).sections
    expect(baseSections.flatMap((s) => s.fields).find((f) => f.label === 'Nome')!.value).toBe('')
    const copyAfter = getCharacterSheet(db, copy.id)!
    expect(copyAfter.cardId).toBe(hero.id)
    db.close()
  })

  it('a cópia da planilha leva o layout junto, sem ligar à base', () => {
    const db = openTestDb()
    ensureCharacterSheetsTable(db)
    const { world, hero } = seedWorld(db)
    const base = createCharacterSheet(db, world.id, {
      name: 'Planilha importada',
      kind: 'planilha',
      data: { cells: { A1: 'x', B2: '=SOMA(A1:A1)' }, merges: ['A1:B1'], colWidths: { '0': 120 }, styles: { A1: { bold: true } } },
    })
    const copy = copyCharacterSheet(db, base.id, { name: `Ficha de ${hero.title}`, cardId: hero.id })
    expect(copy.kind).toBe('planilha')
    expect((copy.data as { merges?: string[] }).merges).toEqual(['A1:B1'])
    expect((copy.data as { styles?: Record<string, unknown> }).styles?.['A1']).toEqual({ bold: true })
    updateCharacterSheet(db, copy.id, { data: { cells: { A1: 'mudou' }, merges: ['A1:B1'] } })
    const baseAfter = getCharacterSheet(db, base.id)!
    expect((baseAfter.data as { cells: Record<string, string> }).cells['A1']).toBe('x')
    db.close()
  })

  it('a cópia do PDF aponta para o mesmo arquivo e os valores são independentes', () => {
    const db = openTestDb()
    ensureCharacterSheetsTable(db)
    const { world, hero } = seedWorld(db)
    const base = createCharacterSheet(db, world.id, { name: 'Ficha PDF', kind: 'pdf', data: { fields: { nome: 'Aria' } } })
    const mediaDir = mkdtempSync(join(tmpdir(), 'atlas-media-'))
    const media = storeMedia(db, mediaDir, { worldId: world.id, buffer: Buffer.from('%PDF-fake'), name: 'ficha.pdf', type: 'pdf' })
    updateCharacterSheet(db, base.id, { fileMediaId: media.id })
    const copy = copyCharacterSheet(db, base.id, { name: `Ficha de ${hero.title}`, cardId: hero.id })
    expect(copy.fileMediaId).toBe(media.id)
    updateCharacterSheet(db, copy.id, { data: { fields: { nome: 'Vicente' } } })
    const baseAfter = getCharacterSheet(db, base.id)!
    expect((baseAfter.data as { fields: Record<string, string> }).fields['nome']).toBe('Aria')
    db.close()
  })

  it('copiar ficha inexistente ou sem nome avisa', () => {
    const db = openTestDb()
    ensureCharacterSheetsTable(db)
    const { world, hero } = seedWorld(db)
    const base = createCharacterSheet(db, world.id, { name: 'Base', templateId: 'npc-simples' })
    expect(() => copyCharacterSheet(db, 'nao-existe', { name: 'X', cardId: hero.id })).toThrow('ficha-not-found')
    expect(() => copyCharacterSheet(db, base.id, { name: '   ', cardId: hero.id })).toThrow('ficha-sem-nome')
    db.close()
  })

  it('a ficha aparece dos dois lados: no card e na lista do mundo', () => {
    const db = openTestDb()
    ensureCharacterSheetsTable(db)
    const { world, hero } = seedWorld(db)
    const base = createCharacterSheet(db, world.id, { name: 'Base NPC', templateId: 'npc-simples' })
    const copy = copyCharacterSheet(db, base.id, { name: `Ficha de ${hero.title}`, cardId: hero.id })
    const linked = listCharacterSheets(db, world.id).filter((s) => s.cardId === hero.id)
    expect(linked).toHaveLength(1)
    expect(linked[0].id).toBe(copy.id)
    expect(listCharacterSheets(db, world.id).filter((s) => s.cardId === null)).toHaveLength(1)
    db.close()
  })
})

describe('rótulo legível do campo de PDF (0.4.2)', () => {
  it('usa o nome alternativo (/TU) quando existe', async () => {
    const doc = await PDFDocument.create()
    const page = doc.addPage([600, 800])
    const form = doc.getForm()
    const withTu = form.createTextField('Text-CxYHzaCh5w')
    withTu.addToPage(page, { x: 50, y: 700, width: 200, height: 20 })
    withTu.acroField.dict.set(PDFName.of('TU'), PDFString.of('Nome do personagem'))
    const withoutTu = form.createTextField('Text-DfNOGJBc8E')
    withoutTu.addToPage(page, { x: 50, y: 650, width: 200, height: 20 })
    const bytes = Buffer.from(await doc.save())
    const info = await inspectPdfBytes(bytes)
    expect(info.fields.find((f) => f.name === 'Text-CxYHzaCh5w')!.label).toBe('Nome do personagem')
    expect(info.fields.find((f) => f.name === 'Text-DfNOGJBc8E')!.label).toBe('Text-DfNOGJBc8E')
  })
})
