import AdmZip from 'adm-zip'
import { describe, expect, it } from 'vitest'
import { buildBookEpub, buildBookPdf, buildWikiPdf, formatPropertyValue, wikiArticleInput } from '@atlas/core/services/bookExport'
import { defaultCalendar, formatFantasyDate, formatFantasyDateShort } from '@atlas/core/services/calendar'
import { displayCellValue, evaluateFormula, evaluateSheet } from '@atlas/core/services/formula'
import { stampCategoryLabel } from '@atlas/core/services/mapStamps'
import { localizedSheetTemplates, localizeSheetTemplate, SHEET_TEMPLATES } from '@atlas/core/services/sheetTemplates'
import { terrainLabel } from '@atlas/core/services/terrainMeta'
import { enErrors, ptErrors, translateError } from '@atlas/core/locales/errors'
import type { Book, Chapter, World } from '@atlas/core'

/**
 * Localização dos dados do núcleo (0.6.7): modelos de ficha, calendário,
 * erros de fórmula, carimbos, terrenos e exportações de leitura.
 */

describe('modelos de ficha localizados (0.6.7)', () => {
  it('localizedSheetTemplates traduz nome, seções, campos e opções em inglês', () => {
    const en = localizedSheetTemplates('en')
    const rpg = en.find((t) => t.id === 'personagem-rpg')!
    expect(rpg.name).toBe('RPG Character Sheet')
    expect(rpg.description).toContain('campaign hero')
    const data = rpg.data as { sections: { id: string; title: string; fields: { label: string; options?: string[] }[] }[] }
    expect(data.sections[0].title).toBe('Identity')
    expect(data.sections[0].fields.map((f) => f.label)).toEqual(['Name', 'Race', 'Class', 'Level', 'Background'])
    expect(data.sections[2].title).toBe('Resources')
    expect(data.sections[2].fields.map((f) => f.label)).toEqual(['Health', 'Mana', 'Armor', 'Gold'])
    const npc = en.find((t) => t.id === 'npc-simples')!
    const npcData = npc.data as { sections: { fields: { label: string; options?: string[] }[] }[] }
    expect(npcData.sections[0].fields[2].options).toEqual(['Alive', 'Dead', 'Unknown'])
    const criatura = en.find((t) => t.id === 'criatura')!
    expect(criatura.name).toBe('Creature Sheet')
  })

  it('em português fica igual ao original e o SHEET_TEMPLATES não muda', () => {
    const pt = localizedSheetTemplates('pt-BR')
    expect(pt[0].name).toBe(SHEET_TEMPLATES[0].name)
    expect(SHEET_TEMPLATES[0].name).toBe('Ficha de Personagem RPG')
    expect(pt).not.toBe(SHEET_TEMPLATES)
    expect(pt[0]).not.toBe(SHEET_TEMPLATES[0])
  })

  it('modelo sem chave no dicionário fica com o texto original', () => {
    const unknown = {
      id: 'modelo-novo',
      name: 'Modelo Novo',
      description: 'Descrição nova',
      kind: 'simples' as const,
      data: { sections: [{ id: 'secao-1', title: 'Seção Nova', fields: [{ id: 'campo-1-1', label: 'Campo Novo', kind: 'text' as const, value: '' }] }] },
    }
    const out = localizeSheetTemplate('en', unknown)
    expect(out.name).toBe('Modelo Novo')
    expect((out.data as { sections: { title: string }[] }).sections[0].title).toBe('Seção Nova')
  })
})

describe('calendário localizado (0.6.7)', () => {
  it('defaultCalendar em inglês usa meses e dias da semana em inglês', () => {
    const en = defaultCalendar('en')
    expect(en.months.map((m) => m.name)).toEqual([
      'January', 'February', 'March', 'April', 'May', 'June',
      'July', 'August', 'September', 'October', 'November', 'December',
    ])
    expect(en.months.every((m) => m.days === 30)).toBe(true)
    expect(en.weekdays).toEqual(['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'])
    expect(en.moons[0].name).toBe('Moon')
  })

  it('defaultCalendar sem locale continua em português', () => {
    const pt = defaultCalendar()
    expect(pt.months[0].name).toBe('Janeiro')
    expect(pt.months[2].name).toBe('Março')
    expect(pt.weekdays[0]).toBe('Domingo')
    expect(pt.moons[0].name).toBe('Lua')
  })

  it('formatFantasyDate em inglês usa "Weekday, Month day, year year"', () => {
    const cal = defaultCalendar('en')
    // Dia 1 do ano 1 cai no 1º dia da semana (Sunday); 15 de março do ano 342 cai numa sexta.
    expect(formatFantasyDate(cal, { day: 15, month: 2, year: 342 }, 'en')).toBe('Friday, March 15, year 342')
    expect(formatFantasyDateShort(cal, { day: 15, month: 2 }, 'en')).toBe('March 15')
    expect(formatFantasyDateShort(cal, { day: 15, month: 2, year: 320 }, 'en')).toBe('March 15, year 320')
  })

  it('formatFantasyDate sem locale fica exatamente como antes', () => {
    const cal = defaultCalendar()
    expect(formatFantasyDate(cal, { day: 15, month: 2, year: 342 })).toBe('Sexta, 15 de Março, ano 342')
    expect(formatFantasyDateShort(cal, { day: 15, month: 2 })).toBe('15 de Março')
    expect(formatFantasyDateShort(cal, { day: 15, month: 2, year: 320 })).toBe('15 de Março, ano 320')
  })

  it('o formato em inglês não traduz os nomes do calendário do mundo', () => {
    const cal = defaultCalendar() // nomes em português, conteúdo do mundo
    expect(formatFantasyDate(cal, { day: 15, month: 2, year: 342 }, 'en')).toBe('Sexta, Março 15, year 342')
  })
})

describe('erros de fórmula com código (0.6.7)', () => {
  const getCell = () => ({ ok: true as const, value: '' })

  it('cada erro vem no formato codigo: mensagem e o código existe nos dois idiomas', () => {
    const cases: [string, string][] = [
      ['=1/0', 'formula-div-zero'],
      ['=SOMA(', 'formula-syntax'],
      ['=FUNCAOQUE(1)', 'formula-unknown-function'],
      ['=SE(1)', 'formula-args'],
      ['=SOMA("texto")', 'formula-type'],
      ['=MÉDIA()', 'formula-empty'],
      ['=A1:A5', 'formula-ref'],
    ]
    for (const [formula, code] of cases) {
      const r = evaluateFormula(formula, getCell)
      expect(r.ok).toBe(false)
      if (!r.ok) {
        expect(r.error.startsWith(`${code}: `)).toBe(true)
        expect(`errors.${code}` in ptErrors).toBe(true)
        expect(`errors.${code}` in enErrors).toBe(true)
        expect(translateError('en', r.error)).toBe(enErrors[`errors.${code}` as keyof typeof enErrors])
      }
    }
  })

  it('referência circular usa formula-circular', () => {
    const results = evaluateSheet({ A1: '=B1', B1: '=A1' })
    expect(results.A1.ok).toBe(false)
    if (!results.A1.ok) expect(results.A1.error.startsWith('formula-circular: ')).toBe(true)
  })

  it('o erro de um argumento propaga o código (não vira erro genérico)', () => {
    const r = evaluateFormula('=SOMA(1/0; 2)', getCell)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error.startsWith('formula-div-zero: ')).toBe(true)
  })

  it('a célula continua mostrando #ERRO', () => {
    const r = evaluateFormula('=1/0', getCell)
    expect(displayCellValue(r, '=1/0')).toBe('#ERRO')
  })
})

describe('carimbos e terrenos localizados (0.6.7)', () => {
  it('stampCategoryLabel traduz as 10 categorias e devolve o id quando desconhecida', () => {
    expect(stampCategoryLabel('en', 'montanhas')).toBe('Mountains')
    expect(stampCategoryLabel('en', 'cidades')).toBe('Towns')
    expect(stampCategoryLabel('en', 'agua')).toBe('Water')
    expect(stampCategoryLabel('pt-BR', 'montanhas')).toBe('Montanhas')
    expect(stampCategoryLabel('en', 'categoria-nova')).toBe('categoria-nova')
  })

  it('terrainLabel(locale, kind) traduz e a chamada antiga continua em português', () => {
    expect(terrainLabel('en', 'mar')).toBe('Sea')
    expect(terrainLabel('en', 'neve')).toBe('Snow')
    expect(terrainLabel('en', 'terra')).toBe('Land')
    expect(terrainLabel('pt-BR', 'deserto')).toBe('Deserto')
    expect(terrainLabel('mar')).toBe('Mar')
    expect(terrainLabel('floresta')).toBe('Floresta')
  })
})

describe('exportações localizadas (0.6.7)', () => {
  const book = { id: 'livro-1', title: 'Crônicas' } as unknown as Book
  const chapter = { title: 'O começo', content: 'Era uma vez.', position: 0, createdAt: 0 } as unknown as Chapter

  it('EPUB em inglês usa lang="en", Contents e "No chapters yet"', () => {
    const buf = buildBookEpub(book, [chapter], { worldName: 'Aethoria', locale: 'en' })
    const zip = new AdmZip(buf)
    const nav = zip.getEntry('OEBPS/nav.xhtml')!.getData().toString('utf-8')
    expect(nav).toContain('lang="en"')
    expect(nav).toContain('<h1>Contents</h1>')
    expect(nav).toContain('Contents — Crônicas')
    const opf = zip.getEntry('OEBPS/content.opf')!.getData().toString('utf-8')
    expect(opf).toContain('<dc:language>en</dc:language>')
    const empty = buildBookEpub(book, [], { worldName: 'Aethoria', locale: 'en' })
    const zipEmpty = new AdmZip(empty)
    expect(zipEmpty.getEntry('OEBPS/chapter-1.xhtml')!.getData().toString('utf-8')).toContain('No chapters yet')
  })

  it('EPUB sem locale continua em português', () => {
    const buf = buildBookEpub(book, [], { worldName: 'Aethoria' })
    const zip = new AdmZip(buf)
    expect(zip.getEntry('OEBPS/chapter-1.xhtml')!.getData().toString('utf-8')).toContain('Sem capítulos ainda')
    expect(zip.getEntry('OEBPS/nav.xhtml')!.getData().toString('utf-8')).toContain('<h1>Sumário</h1>')
  })

  it('PDF do livro e da wiki geram com locale em inglês', async () => {
    const pdf = await buildBookPdf(book, [chapter], { worldName: 'Aethoria', locale: 'en' })
    expect(pdf.length).toBeGreaterThan(0)
    const world = { name: 'Aethoria' } as unknown as World
    const wiki = await buildWikiPdf(world, [], { locale: 'en' })
    expect(wiki.length).toBeGreaterThan(0)
  })

  it('formatPropertyValue e wikiArticleInput traduzem a data de fantasia', () => {
    expect(formatPropertyValue({ day: 15, month: 2, year: 320 })).toBe('dia 15 do mês 3, ano 320')
    expect(formatPropertyValue({ day: 15, month: 2, year: 320 }, 'en')).toBe('day 15 of month 3, year 320')
    expect(formatPropertyValue({ day: 5, month: 0 }, 'en')).toBe('day 5 of month 1')
    const article = wikiArticleInput(
      { title: 'Aria', content: { type: 'doc', content: [] }, properties: { nascimento: { day: 5, month: 0 } } },
      'Personagem',
      [{ key: 'nascimento', label: 'Nascimento' }],
      'en',
    )
    expect(article.properties[0].value).toBe('day 5 of month 1')
  })
})
