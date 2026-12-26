import AdmZip from 'adm-zip'
import Database from 'better-sqlite3'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { initializeDatabase } from '@atlas/core/db/initialize'
import { translate } from '@atlas/core/locales'
import {
  calendarMonthGrid,
  calendarPresets,
  defaultCalendar,
  eraForYear,
  formatFantasyDate,
  formatFantasyDateShort,
  parseCalendarConfig,
  shiftCalendarMonth,
} from '@atlas/core/services/calendar'
import { docFromText, extractMentions, extractTags, setTags } from '@atlas/core/services/content'
import {
  exportMarkdownZip,
  importMarkdownNotes,
  importMarkdownPaths,
  parseMarkdownNote,
} from '@atlas/core/services/markdown'
import { storeMedia } from '@atlas/core/services/media'
import { createCard, createWorld, getCard, listCards } from '@atlas/core/services/store'
import { getCalendar, saveCalendar } from '@atlas/core/services/timeline'
import { buildWorldManifest, importWorldManifest } from '@atlas/core/services/worldTransfer'
import type { WorldCalendar } from '@atlas/core/types'

/**
 * 0.6.36 — itens 1 e 2 juntos: importar/exportar Markdown (ponte com
 * o Obsidian) e a outra metade do reel do LegendKeeper (grade de
 * calendário mensal, eras e calendários prontos). Aqui fica a regra:
 * ida e volta do Markdown com menção/tag, título repetido nos três
 * modos, arquivo ruim sem derrubar o resto, modo jogador sem segredo,
 * grade com o evento no dia certo, era formatando a data e save
 * levando as eras.
 */

function openTestDb(): Database.Database {
  const db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  initializeDatabase(db)
  return db
}

describe('0.6.36 — Markdown: exportar e importar', () => {
  it('exporta um .md por card com frontmatter, [[menção]], #tag e capa em anexos/', () => {
    const db = openTestDb()
    const dir = mkdtempSync(join(tmpdir(), 'atlas-md-'))
    const mediaDir = join(dir, 'media')
    mkdirSync(mediaDir, { recursive: true })
    const world = createWorld(db, { name: 'Mundo' })
    const alvo = createCard(db, { worldId: world.id, title: 'Cavaleiro da Penugem' })
    const cover = storeMedia(db, mediaDir, {
      worldId: world.id,
      name: 'hildo.png',
      type: 'image',
      // PNG 1x1 válido o bastante para o store aceitar os bytes.
      buffer: Buffer.from(
        '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c6360000000020001e221bc330000000049454e44ae426082',
        'hex',
      ),
    })
    const hildo = createCard(db, {
      worldId: world.id,
      title: 'Hildo Vulktorin',
      coverMediaId: cover.id,
      content: setTags(
        docFromText(`Líder dos @Cavaleiro da Penugem e amigo de [[ninguém]].\nSegunda linha #guerreiro`),
        ['elfos'],
      ),
    })
    // A menção de verdade é nó no documento, como o editor grava.
    const doc = docFromText('Líder dos ')
    ;(doc.content as { content: unknown[] }[])[0].content.push(
      { type: 'mention', attrs: { id: alvo.id, label: 'Cavaleiro da Penugem' } },
      { type: 'text', text: ' desde jovem.' },
    )
    db.prepare(`UPDATE cards SET content = ? WHERE id = ?`).run(
      JSON.stringify(setTags(doc as never, ['elfos', 'guerreiro'])),
      hildo.id,
    )

    const dest = join(dir, 'mundo-markdown.zip')
    const summary = exportMarkdownZip(db, mediaDir, world.id, dest)
    expect(summary.cards).toBe(2)
    expect(summary.attachments).toBe(1)
    const zip = new AdmZip(dest)
    const names = zip.getEntries().map((e) => e.entryName)
    expect(names).toContain('Hildo Vulktorin.md')
    expect(names).toContain('Cavaleiro da Penugem.md')
    expect(names.some((n) => n.startsWith('anexos/'))).toBe(true)
    const md = zip.readAsText('Hildo Vulktorin.md')
    expect(md).toContain('title: Hildo Vulktorin')
    expect(md).toContain('tags: [elfos, guerreiro]')
    expect(md).toContain('# Hildo Vulktorin')
    expect(md).toContain('[[Cavaleiro da Penugem]]')
    expect(md).toContain('![[anexos/')
  })

  it('modo jogador exporta sem card secreto nem trecho secreto', () => {
    const db = openTestDb()
    const dir = mkdtempSync(join(tmpdir(), 'atlas-md-'))
    const world = createWorld(db, { name: 'Mundo' })
    createCard(db, { worldId: world.id, title: 'Segredo Total', secret: true })
    createCard(db, {
      worldId: world.id,
      title: 'Público',
      content: docFromText('Texto aberto ||o rei é um dragão|| e fim.'),
    })
    const dest = join(dir, 'jogadores.zip')
    const summary = exportMarkdownZip(db, join(dir, 'media'), world.id, dest, { playerMode: true })
    expect(summary.cards).toBe(1)
    const zip = new AdmZip(dest)
    const all = zip.getEntries().map((e) => zip.readAsText(e.entryName)).join('\n')
    expect(all).not.toContain('Segredo Total')
    expect(all).not.toContain('dragão')
    expect(all).toContain('Texto aberto')
  })

  it('importa notas com [[links]] entre si, #tags, frontmatter e tipo', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo' })
    const summary = importMarkdownNotes(
      db,
      world.id,
      [
        {
          name: 'Hildo.md',
          text: '---\ntipo: Personagem\ntags: [elfos]\n---\n# Hildo Vulktorin\n\nLíder dos [[Cavaleiro da Penugem]] #guerreiro e amigo de [[Desconhecido]].',
        },
        { name: 'Cavaleiro da Penugem.md', text: '# Cavaleiro da Penugem\n\nOrdem antiga.' },
        { name: 'quebrado.md', text: 'texto com \u0000 binário' },
      ],
      'skip',
    )
    expect(summary.created).toBe(2)
    expect(summary.failed).toHaveLength(1)
    expect(summary.mentionsLinked).toBe(1)
    const cards = listCards(db, world.id)
    const hildo = cards.find((c) => c.title === 'Hildo Vulktorin')!
    const cavaleiro = cards.find((c) => c.title === 'Cavaleiro da Penugem')!
    expect(extractMentions(hildo.content).has(cavaleiro.id)).toBe(true)
    expect(extractTags(hildo.content).sort()).toEqual(['elfos', 'guerreiro'])
    const types = db.prepare(`SELECT name FROM card_types WHERE id = ?`).get(hildo.typeId) as { name: string }
    expect(types.name).toBe('Personagem')
    // Link para quem não existe fica como texto, sem inventar card.
    expect(JSON.stringify(hildo.content)).toContain('[[Desconhecido]]')
  })

  it('título repetido: pular, atualizar e criar outro', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo' })
    const original = createCard(db, { worldId: world.id, title: 'Nota', content: docFromText('antes') })
    const note = [{ name: 'Nota.md', text: '# Nota\n\ndepois' }]

    const skipped = importMarkdownNotes(db, world.id, note, 'skip')
    expect(skipped.skipped).toBe(1)
    expect(JSON.stringify(getCard(db, original.id)!.content)).toContain('antes')

    const updated = importMarkdownNotes(db, world.id, note, 'update')
    expect(updated.updated).toBe(1)
    expect(JSON.stringify(getCard(db, original.id)!.content)).toContain('depois')
    expect(listCards(db, world.id)).toHaveLength(1)

    const created = importMarkdownNotes(db, world.id, note, 'create')
    expect(created.created).toBe(1)
    expect(listCards(db, world.id)).toHaveLength(2)
  })

  it('importa de pasta e de .zip de notas, arquivo ruim não derruba', () => {
    const db = openTestDb()
    const dir = mkdtempSync(join(tmpdir(), 'atlas-md-'))
    const folder = join(dir, 'notas')
    mkdirSync(join(folder, 'sub'), { recursive: true })
    writeFileSync(join(folder, 'Uma.md'), '# Uma\n\nTexto.')
    writeFileSync(join(folder, 'sub', 'Outra.md'), 'Sem título no texto, vale o nome do arquivo.')
    writeFileSync(join(folder, 'foto.png'), 'não é nota')
    const world = createWorld(db, { name: 'Mundo' })
    const fromFolder = importMarkdownPaths(db, world.id, [folder], 'skip')
    expect(fromFolder.created).toBe(2)
    expect(listCards(db, world.id).map((c) => c.title).sort()).toEqual(['Outra', 'Uma'])

    const zipPath = join(dir, 'notas.zip')
    const zip = new AdmZip()
    zip.addFile('Terceira.md', Buffer.from('# Terceira\n\nDo zip.'))
    zip.addFile('anexos/foto.png', Buffer.from('png'))
    zip.writeZip(zipPath)
    const fromZip = importMarkdownPaths(db, world.id, [zipPath, join(dir, 'sumiu.md')], 'skip')
    expect(fromZip.created).toBe(1)
    expect(fromZip.failed).toHaveLength(1)
  })

  it('parse da nota: título do arquivo, frontmatter e tags em lista', () => {
    const parsed = parseMarkdownNote('Minha Nota.md', '---\ntags:\n  - um\n  - dois\n---\nCorpo.')
    expect(parsed.title).toBe('Minha Nota')
    expect(parsed.tags.sort()).toEqual(['dois', 'um'])
    expect(parsed.body).toBe('Corpo.')
  })
})

describe('0.6.36 — grade do calendário, eras e presets', () => {
  const withEras = (): WorldCalendar => ({
    ...defaultCalendar(),
    eras: [
      { abbr: 'AE', name: 'Antes da Era', startYear: 100, backward: true },
      { abbr: '1E', name: 'Primeira Era', startYear: 100 },
      { abbr: '11E', name: 'Décima Primeira Era', startYear: 7001 },
    ],
  })

  it('era formata a data com ano dentro da era; sem era, como sempre', () => {
    const calendar = withEras()
    expect(eraForYear(calendar, 7501)).toMatchObject({ yearInEra: 501 })
    expect(formatFantasyDate(calendar, { day: 15, month: 2, year: 7501 })).toContain('ano 501 11E')
    expect(formatFantasyDate(calendar, { day: 15, month: 2, year: 7501 }, 'en')).toContain('year 501 11E')
    expect(formatFantasyDateShort(calendar, { day: 1, month: 0, year: 150 })).toContain('ano 51 1E')
    // Regressiva: ano 99 é o ano 1 de antes; ano 1 é o ano 99 de antes.
    expect(eraForYear(calendar, 99)).toMatchObject({ yearInEra: 1 })
    expect(formatFantasyDateShort(calendar, { day: 1, month: 0, year: 1 })).toContain('ano 99 AE')
    const plain = defaultCalendar()
    expect(formatFantasyDate(plain, { day: 15, month: 2, year: 342 })).toContain('ano 342')
    expect(eraForYear(plain, 342)).toBeNull()
  })

  it('grade do mês põe o dia 1 no dia da semana certo e vira o ano', () => {
    const calendar = defaultCalendar() // 12 meses de 30 dias, semana de 7
    const jan = calendarMonthGrid(calendar, 1, 0)
    expect(jan.monthDays).toBe(30)
    expect(jan.weeks[0][0]).toBe(1)
    // Fevereiro do ano 1: 30 dias depois, cai 2 colunas adiante.
    const feb = calendarMonthGrid(calendar, 1, 1)
    expect(feb.weeks[0].slice(0, 3)).toEqual([null, null, 1])
    const allDays = feb.weeks.flat().filter((d) => d !== null)
    expect(allDays).toHaveLength(30)
    expect(shiftCalendarMonth(calendar, 1, 11, 1)).toEqual({ year: 2, month: 0 })
    expect(shiftCalendarMonth(calendar, 2, 0, -1)).toEqual({ year: 1, month: 11 })
    expect(shiftCalendarMonth(calendar, 1, 0, -1)).toEqual({ year: 1, month: 0 })
  })

  it('presets gregoriano e de fantasia são calendários válidos', () => {
    for (const locale of ['pt-BR', 'en'] as const) {
      const [gregorian, fantasy] = calendarPresets(locale)
      expect(gregorian.months.map((m) => m.days)).toEqual([31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31])
      expect(fantasy.months).toHaveLength(13)
      expect(fantasy.months.every((m) => m.days === 28)).toBe(true)
      expect(fantasy.moons).toHaveLength(2)
      const parsed = parseCalendarConfig({ ...fantasy, eras: withEras().eras })
      expect(parsed.months).toHaveLength(13)
      expect(parsed.eras).toHaveLength(3)
    }
  })

  it('eras sobrevivem ao salvar, ao save .zip e configuração antiga não quebra', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo' })
    saveCalendar(db, world.id, withEras())
    expect(getCalendar(db, world.id).eras).toHaveLength(3)

    const { manifest } = buildWorldManifest(db, world.id)
    const db2 = openTestDb()
    importWorldManifest(db2, manifest)
    expect(getCalendar(db2, world.id).eras).toHaveLength(3)

    // Configuração antiga (sem eras) e era inválida são ignoradas.
    expect(parseCalendarConfig({ months: [{ name: 'M', days: 10 }] }).eras).toBeUndefined()
    expect(
      parseCalendarConfig({ eras: [{ abbr: '', name: 'X', startYear: 1 }, { abbr: '1E', name: 'Um', startYear: 0 }] })
        .eras,
    ).toBeUndefined()
  })

  it('textos novos e passos do tutorial nos dois idiomas', () => {
    for (const locale of ['pt-BR', 'en'] as const) {
      for (const key of [
        'import.markdown.title',
        'import.markdown.export',
        'timeline.tabs.calendar',
        'timeline.grid.today',
        'timeline.calendar.erasLabel',
        'tutorial.step.10.title',
        'tutorial.step.30.title',
        'tutorial.step.32.title',
      ]) {
        expect(translate(locale, key)).not.toBe(key)
      }
    }
    expect(translate('pt-BR', 'tutorial.step.32.title')).toBe('Pronto!')
  })
})
