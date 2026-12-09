import AdmZip from 'adm-zip'
import Database from 'better-sqlite3'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PDFDocument, StandardFonts } from 'pdf-lib'
import { describe, expect, it } from 'vitest'
import { runMigrations } from '@atlas/core/db/migrations'
import { exportWorldZip } from '@atlas/core/services/backup'
import {
  buildBookEpub,
  buildBookPdf,
  buildWikiPdf,
  cardPlainTextResolved,
  formatPropertyValue,
  groupWikiArticles,
  sanitizeWinAnsi,
  splitParagraphs,
  wikiArticleInput,
  wikiTocPageCount,
  wrapText,
} from '@atlas/core/services/bookExport'
import { createChapter, createBook, listChapters, updateChapter } from '@atlas/core/services/books'
import { dataDirHasDatabase, migrateDataDir, readDataDirConfig, validateDataDirTarget, writeDataDirConfig } from '@atlas/core/services/dataDir'
import { createZipBuffer } from '@atlas/core/services/zip'
import { createCard, createWorld, listCardTypes } from '@atlas/core/services/store'

function openTestDb(): Database.Database {
  const db = new Database(':memory:')
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  runMigrations(db)
  return db
}

function seedWorld(db: Database.Database) {
  const world = createWorld(db, { name: 'Aethoria' })
  const personagem = listCardTypes(db, world.id).find((t) => t.name === 'Personagem')!
  return { world, personagem }
}

/** PNG 1×1 vermelho (capa de teste). */
const RED_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==',
  'base64',
)

describe('sanitizeWinAnsi e wrapText (0.5.0)', () => {
  it('mantém acentos e travessão, tira emoji', async () => {
    expect(sanitizeWinAnsi('Ação — café 🐉 fim')).toBe('Ação — café  fim')
    expect(sanitizeWinAnsi('“aspas” e ‘simples’')).toBe('“aspas” e ‘simples’')
  })

  it('wrapText quebra dentro da largura e parte palavra longa', async () => {
    const doc = await PDFDocument.create()
    const font = await doc.embedFont(StandardFonts.TimesRoman)
    const lines = wrapText('um dois três quatro cinco seis sete oito nove dez', font, 12, 60)
    expect(lines.length).toBeGreaterThan(1)
    for (const line of lines) expect(font.widthOfTextAtSize(line, 12)).toBeLessThanOrEqual(60.01)
    const long = wrapText('a'.repeat(100), font, 12, 60)
    expect(long.length).toBeGreaterThan(1)
  })

  it('splitParagraphs separa por linha em branco', () => {
    expect(splitParagraphs('um\n\ndois\n\n\ntrês')).toEqual(['um', 'dois', 'três'])
    expect(splitParagraphs('  só  ')).toEqual(['só'])
  })
})

describe('livro em PDF (0.5.0)', () => {
  it('gera PDF com capa, capítulos e metadados', async () => {
    const db = openTestDb()
    const { world } = seedWorld(db)
    const book = createBook(db, world.id, { title: 'Crônicas de Aethoria' })
    const ch1 = createChapter(db, book.id, { title: 'O começo' })
    updateChapter(db, ch1.id, { content: 'Era uma vez um reino.\n\nE o reino cresceu.' })
    const ch2 = createChapter(db, book.id, { title: 'A jornada' })
    updateChapter(db, ch2.id, { content: 'Aria partiu ao amanhecer, com a espada 🗡️ na cintura.' })
    const bytes = await buildBookPdf(book, listChapters(db, book.id), { worldName: world.name })
    const loaded = await PDFDocument.load(bytes)
    expect(loaded.getTitle()).toBe('Crônicas de Aethoria')
    expect(loaded.getPageCount()).toBeGreaterThanOrEqual(3) // capa + 2 capítulos
    db.close()
  })

  it('livro sem capítulos e capa de imagem não quebram a exportação', async () => {
    const db = openTestDb()
    const { world } = seedWorld(db)
    const book = createBook(db, world.id, { title: 'Livro vazio' })
    const bytes = await buildBookPdf(book, [], { worldName: world.name, coverImage: { bytes: RED_PNG, mime: 'image/png' } })
    const loaded = await PDFDocument.load(bytes)
    expect(loaded.getPageCount()).toBeGreaterThanOrEqual(1)
    // Capa corrompida não pode derrubar a exportação.
    const bad = await buildBookPdf(book, [], { worldName: world.name, coverImage: { bytes: new Uint8Array([1, 2, 3]), mime: 'image/png' } })
    expect((await PDFDocument.load(bad)).getPageCount()).toBeGreaterThanOrEqual(1)
    db.close()
  })
})

describe('livro em EPUB (0.5.0)', () => {
  function seedBook(db: Database.Database) {
    const { world } = seedWorld(db)
    const book = createBook(db, world.id, { title: 'Crônicas <de> Aethoria & Cia' })
    const ch1 = createChapter(db, book.id, { title: 'O começo' })
    updateChapter(db, ch1.id, { content: 'Era uma vez.\n\nTexto com <tag> e & comercial.' })
    const ch2 = createChapter(db, book.id, { title: 'Fim' })
    updateChapter(db, ch2.id, { content: '' })
    return { world, book, chapters: listChapters(db, book.id) }
  }

  it('gera EPUB 3 válido: mimetype primeiro e sem compressão, container, OPF, NCX e nav', () => {
    const db = openTestDb()
    const { world, book, chapters } = seedBook(db)
    const buf = buildBookEpub(book, chapters, { worldName: world.name })
    const zip = new AdmZip(buf)
    const entries = zip.getEntries()
    expect(entries[0].entryName).toBe('mimetype')
    expect(entries[0].header.method).toBe(0) // store, sem compressão
    expect(entries[0].getData().toString('utf-8')).toBe('application/epub+zip')
    const names = entries.map((e) => e.entryName)
    expect(names).toContain('META-INF/container.xml')
    expect(names).toContain('OEBPS/content.opf')
    expect(names).toContain('OEBPS/toc.ncx')
    expect(names).toContain('OEBPS/nav.xhtml')
    expect(names).toContain('OEBPS/chapter-1.xhtml')
    expect(names).toContain('OEBPS/chapter-2.xhtml')
    const container = zip.getEntry('META-INF/container.xml')!.getData().toString('utf-8')
    expect(container).toContain('OEBPS/content.opf')
    const opf = zip.getEntry('OEBPS/content.opf')!.getData().toString('utf-8')
    expect(opf).toContain('Crônicas &lt;de&gt; Aethoria &amp; Cia')
    expect(opf).toContain('chapter-1.xhtml')
    const nav = zip.getEntry('OEBPS/nav.xhtml')!.getData().toString('utf-8')
    expect(nav).toContain('O começo')
    expect(nav).toContain('Fim')
    const ncx = zip.getEntry('OEBPS/toc.ncx')!.getData().toString('utf-8')
    expect(ncx).toContain('O começo')
    const ch1 = zip.getEntry('OEBPS/chapter-1.xhtml')!.getData().toString('utf-8')
    expect(ch1).toContain('<p>Era uma vez.</p>')
    expect(ch1).toContain('&lt;tag&gt;')
    expect(ch1).not.toContain('<tag>')
    db.close()
  })

  it('livro sem capítulos gera um capítulo de reserva', () => {
    const db = openTestDb()
    const { world } = seedWorld(db)
    const book = createBook(db, world.id, { title: 'Vazio' })
    const buf = buildBookEpub(book, [], { worldName: world.name })
    const zip = new AdmZip(buf)
    expect(zip.getEntries().map((e) => e.entryName)).toContain('OEBPS/chapter-1.xhtml')
    expect(zip.getEntry('OEBPS/chapter-1.xhtml')!.getData().toString('utf-8')).toContain('Sem capítulos ainda')
    db.close()
  })
})

describe('createZipBuffer (0.5.0)', () => {
  it('o zip volta a ler com os dados intactos (CRC válido)', () => {
    const buf = createZipBuffer([
      { name: 'a.txt', data: Buffer.from('olá', 'utf-8') },
      { name: 'b/c.txt', data: Buffer.from('mundo', 'utf-8') },
    ])
    const zip = new AdmZip(buf)
    expect(zip.getEntry('a.txt')!.getData().toString('utf-8')).toBe('olá')
    expect(zip.getEntry('b/c.txt')!.getData().toString('utf-8')).toBe('mundo')
  })
})

describe('wiki em PDF (0.5.0)', () => {
  it('cardPlainTextResolved resolve menções e tira o parágrafo só de tags', () => {
    const content = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Filha de ' },
            { type: 'mention', attrs: { id: 'c1', label: 'Aria' } },
            { type: 'text', text: ' da casa.' },
          ],
        },
        { type: 'paragraph', content: [{ type: 'tagMention', attrs: { label: 'heroína' } }] },
      ],
    }
    expect(cardPlainTextResolved(content)).toEqual(['Filha de Aria da casa.'])
  })

  it('formatPropertyValue formata data de fantasia como a wiki mostra', () => {
    expect(formatPropertyValue({ day: 15, month: 2, year: 320 })).toBe('dia 15 do mês 3, ano 320')
    expect(formatPropertyValue({ day: 5, month: 0 })).toBe('dia 5 do mês 1')
    expect(formatPropertyValue(['a', 'b'])).toBe('a, b')
    expect(formatPropertyValue(null)).toBe('—')
  })

  it('groupWikiArticles agrupa por tipo na ordem e wikiTocPageCount conta as páginas', () => {
    const articles = [
      { title: 'A', typeName: 'Personagem', properties: [], paragraphs: [], tags: [] },
      { title: 'B', typeName: 'Personagem', properties: [], paragraphs: [], tags: [] },
      { title: 'C', typeName: 'Lugar', properties: [], paragraphs: [], tags: [] },
    ]
    const sections = groupWikiArticles(articles)
    expect(sections.map((s) => s.typeName)).toEqual(['Personagem', 'Lugar'])
    expect(sections[0].articles.map((a) => a.title)).toEqual(['A', 'B'])
    expect(wikiTocPageCount(0)).toBe(1)
    expect(wikiTocPageCount(43)).toBe(1)
    expect(wikiTocPageCount(44)).toBe(2)
  })

  it('gera a bíblia com capa, sumário e artigos por tipo', async () => {
    const db = openTestDb()
    const { world, personagem } = seedWorld(db)
    const card = createCard(db, {
      worldId: world.id,
      title: 'Aria',
      typeId: personagem.id,
      properties: { nascimento: { day: 15, month: 2, year: 320 } },
      content: {
        type: 'doc',
        content: [
          { type: 'paragraph', content: [{ type: 'text', text: 'Heroína do reino, nascida sob a lua.' }] },
          { type: 'paragraph', content: [{ type: 'tagMention', attrs: { label: 'heroína' } }] },
        ],
      },
    })
    const articles = [wikiArticleInput(card, 'Personagem', personagem.schema)]
    expect(articles[0].tags).toContain('heroína')
    const bytes = await buildWikiPdf(world, articles, {})
    const loaded = await PDFDocument.load(bytes)
    expect(loaded.getTitle()).toBe('Bíblia do mundo — Aethoria')
    expect(loaded.getPageCount()).toBeGreaterThanOrEqual(3) // capa + sumário + conteúdo
    db.close()
  })

  it('mundo sem cards gera PDF válido', async () => {
    const db = openTestDb()
    const { world } = seedWorld(db)
    const bytes = await buildWikiPdf(world, [], {})
    expect((await PDFDocument.load(bytes)).getPageCount()).toBeGreaterThanOrEqual(1)
    db.close()
  })
})

describe('pasta de dados (0.5.0)', () => {
  function tmp(): string {
    return mkdtempSync(join(tmpdir(), 'atlas-050-'))
  }

  it('config: grava, lê, volta para a padrão e JSON inválido vira null', () => {
    const dir = tmp()
    const cfg = join(dir, 'atlas-config.json')
    expect(readDataDirConfig(cfg)).toBeNull()
    writeDataDirConfig(cfg, join(dir, 'dados-novos'))
    expect(readDataDirConfig(cfg)).toBe(join(dir, 'dados-novos'))
    writeFileSync(cfg, '{quebrado', 'utf-8')
    expect(readDataDirConfig(cfg)).toBeNull()
    writeDataDirConfig(cfg, null)
    expect(existsSync(cfg)).toBe(false)
    rmSync(dir, { recursive: true, force: true })
  })

  it('validateDataDirTarget recusa a mesma pasta, pasta dentro e pasta que contém', () => {
    const current = join(tmpdir(), 'atlas-050-atual')
    expect(validateDataDirTarget(current, current)).not.toBeNull()
    expect(validateDataDirTarget(join(current, 'dentro'), current)).not.toBeNull()
    expect(validateDataDirTarget(tmpdir(), current)).not.toBeNull()
    expect(validateDataDirTarget(join(tmpdir(), 'atlas-050-outra'), current)).toBeNull()
    expect(validateDataDirTarget('relativa', current)).not.toBeNull()
  })

  it('migrateDataDir copia tudo e verifica o banco copiado; sem banco, falha', () => {
    const base = tmp()
    const source = join(base, 'origem')
    const target = join(base, 'destino')
    mkdirSync(join(source, 'media'), { recursive: true })
    mkdirSync(join(source, 'backups'), { recursive: true })
    const srcDb = new Database(join(source, 'atlas.db'))
    srcDb.exec('CREATE TABLE t (id INTEGER PRIMARY KEY, v TEXT); INSERT INTO t (v) VALUES (\'x\')')
    srcDb.close()
    writeFileSync(join(source, 'media', 'foto.png'), 'png-bytes')
    writeFileSync(join(source, 'backups', 'b.zip'), 'zip-bytes')
    const result = migrateDataDir(source, target)
    expect(result.filesCopied).toBeGreaterThanOrEqual(3)
    expect(dataDirHasDatabase(target)).toBe(true)
    const copied = new Database(join(target, 'atlas.db'), { readonly: true })
    expect(copied.prepare('SELECT v FROM t').get()).toEqual({ v: 'x' })
    copied.close()
    expect(existsSync(join(target, 'media', 'foto.png'))).toBe(true)
    // A origem fica intacta como reserva.
    expect(dataDirHasDatabase(source)).toBe(true)
    // Origem sem banco não migra.
    expect(() => migrateDataDir(join(base, 'vazia'), join(base, 'outra'))).toThrow()
    rmSync(base, { recursive: true, force: true })
  })
})

describe('regressão: exportar mundo sozinho em .zip (0.5.0)', () => {
  it('o zip do mundo inclui os livros e capítulos', () => {
    const db = openTestDb()
    const { world } = seedWorld(db)
    const book = createBook(db, world.id, { title: 'Livro do mundo' })
    createChapter(db, book.id, { title: 'Capítulo 1' })
    const mediaDir = mkdtempSync(join(tmpdir(), 'atlas-050-media-'))
    const dest = join(tmpdir(), `atlas-050-mundo-${Date.now()}.zip`)
    const out = exportWorldZip(db, mediaDir, world.id, dest)
    expect(out).toBe(dest)
    const zip = new AdmZip(dest)
    const names = zip.getEntries().map((e) => e.entryName)
    expect(names).toContain('tables.json')
    const data = JSON.parse(zip.getEntry('tables.json')!.getData().toString('utf-8')) as { scope: string; tables: { books?: unknown[]; chapters?: unknown[] } }
    expect(data.scope).toBe('world')
    expect(Array.isArray(data.tables.books)).toBe(true)
    expect(data.tables.books?.length).toBe(1)
    expect(Array.isArray(data.tables.chapters)).toBe(true)
    expect(data.tables.chapters?.length).toBe(1)
    rmSync(mediaDir, { recursive: true, force: true })
    rmSync(dest, { force: true })
    db.close()
  })
})
