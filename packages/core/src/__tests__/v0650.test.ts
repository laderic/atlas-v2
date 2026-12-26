import AdmZip from 'adm-zip'
import Database from 'better-sqlite3'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PDFDocument } from 'pdf-lib'
import { describe, expect, it } from 'vitest'
import { initializeDatabase } from '@atlas/core/db/initialize'
import { LATEST_VERSION, currentVersion, ensure0650 } from '@atlas/core/db/migrations'
import { translate } from '@atlas/core/locales'
import {
  buildBookEpub,
  buildCoverPdf,
  buildDesignedBookPdf,
  createBookMeasurer,
} from '@atlas/core/services/bookExport'
import { bookPageSizeMm, coverLayout, defaultBookDesign, normalizeBookDesign } from '@atlas/core/services/bookDesign'
import {
  buildCatalogLines,
  catalogAuthorEntry,
  defaultBookCatalog,
  ean13Bars,
  ean13Modules,
  isbn10CheckDigit,
  isbn13CheckDigit,
  kdpCoverSizeMm,
  kdpGutterMm,
  kdpMarginsMm,
  kdpSpineMm,
  kdpTrimMm,
  parseIsbn,
  withKdp,
} from '@atlas/core/services/bookEditorial'
import { layoutBook } from '@atlas/core/services/bookLayout'
import { createBook, createChapter, getBook, listBooks, listChapters, updateBook, updateChapter } from '@atlas/core/services/books'
import { createWorld } from '@atlas/core/services/store'
import { buildPlayerWorldManifest, buildWorldManifest, importWorldManifest } from '@atlas/core/services/worldTransfer'

/**
 * 0.6.50 — editorial brasileiro (item 8 escolhido pelo laderic):
 * ISBN com dígito verificador e código de barras EAN-13 de verdade
 * na contracapa (prévia, PDF da capa, PNG e imagem exportável),
 * ficha catalográfica no padrão brasileiro como página do livro
 * (PDF e EPUB) e molde Amazon KDP (tamanhos, margens/sangria e
 * lombada pela fórmula do KDP por papel).
 */

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const PLAYER = { playerMode: true }
const VALID_ISBN = '9788533302273' // 978-85-333-0227-3

function openTestDb() {
  const db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  initializeDatabase(db)
  return db
}

function worldWithBook() {
  const db = openTestDb()
  const world = createWorld(db, { name: 'Asthalia' })
  const book = createBook(db, world.id, { title: 'Estrela do Caos' })
  const chapter = createChapter(db, book.id, { title: 'Capítulo um' })
  updateChapter(db, chapter.id, { content: Array(30).fill('a antiga estrada de pedra cortava o reino').join(' ') })
  return { db, world, book: getBook(db, book.id)! }
}

describe('0.6.50 — ISBN', () => {
  it('aceita ISBN-13 com/sem hífens e confere o dígito verificador', () => {
    expect(parseIsbn('978-85-333-0227-3')).toEqual({ ok: true, isbn13: VALID_ISBN, fromIsbn10: false })
    expect(parseIsbn(VALID_ISBN)).toEqual({ ok: true, isbn13: VALID_ISBN, fromIsbn10: false })
    expect(parseIsbn('978 85 333 0227 3').ok).toBe(true)
    expect(isbn13CheckDigit('978853330227')).toBe(3)
    // Dígito trocado é recusado.
    expect(parseIsbn('978-85-333-0227-4')).toEqual({ ok: false, reason: 'isbn-check-digit' })
    expect(parseIsbn('9788533302270')).toEqual({ ok: false, reason: 'isbn-check-digit' })
  })

  it('converte ISBN-10 para 978 (inclusive dígito X) e recusa o inválido', () => {
    expect(isbn10CheckDigit('853330227')).toBe(4)
    expect(parseIsbn('85-333-0227-4')).toEqual({ ok: true, isbn13: VALID_ISBN, fromIsbn10: true })
    expect(parseIsbn('0-8044-2957-X').ok).toBe(true)
    expect(parseIsbn('85-333-0227-5')).toEqual({ ok: false, reason: 'isbn-check-digit' })
  })

  it('recusa vazio, tamanho errado, letra e prefixo que não é ISBN', () => {
    expect(parseIsbn('')).toEqual({ ok: false, reason: 'isbn-empty' })
    expect(parseIsbn('978853330227')).toEqual({ ok: false, reason: 'isbn-length' })
    expect(parseIsbn('978-85-ABC-0227-3')).toEqual({ ok: false, reason: 'isbn-chars' })
    // EAN de produto (789) não é ISBN.
    expect(parseIsbn('7891234567895')).toEqual({ ok: false, reason: 'isbn-prefix' })
  })

  it('salva normalizado no livro, recusa inválido sem salvar lixo e limpa com vazio', () => {
    const { db, book } = worldWithBook()
    const saved = updateBook(db, book.id, { isbn: '978-85-333-0227-3' })
    expect(saved.isbn).toBe(VALID_ISBN)
    expect(getBook(db, book.id)!.isbn).toBe(VALID_ISBN)
    expect(() => updateBook(db, book.id, { isbn: '978-85-333-0227-4' })).toThrow(/isbn-invalido/)
    expect(getBook(db, book.id)!.isbn).toBe(VALID_ISBN)
    const converted = updateBook(db, book.id, { isbn: '85-333-0227-4' })
    expect(converted.isbn).toBe(VALID_ISBN)
    expect(updateBook(db, book.id, { isbn: '' }).isbn).toBe('')
  })
})

describe('0.6.50 — código de barras EAN-13', () => {
  it('95 módulos com guardas e paridade do primeiro dígito', () => {
    const modules = ean13Modules(VALID_ISBN)
    expect(modules).toHaveLength(95)
    // Guardas: 101 no início/fim, 01010 no meio.
    expect(modules.slice(0, 3)).toEqual([true, false, true])
    expect(modules.slice(45, 50)).toEqual([false, true, false, true, false])
    expect(modules.slice(92)).toEqual([true, false, true])
    // Primeiro dígito 9 → paridade LGGLGL para 7,8,5,3,3,3.
    // 7 em L = 0111011; 8 em G = 0001001.
    expect(modules.slice(3, 10).map(Number).join('')).toBe('0111011')
    expect(modules.slice(10, 17).map(Number).join('')).toBe('0001001')
    // Direita em R: último dígito 3 = 1000010.
    expect(modules.slice(85, 92).map(Number).join('')).toBe('1000010')
  })

  it('barras juntadas cobrem os módulos pretos e marcam as guardas', () => {
    const bars = ean13Bars(VALID_ISBN)
    const covered = bars.reduce((sum, b) => sum + b.widthModules, 0)
    expect(covered).toBe(ean13Modules(VALID_ISBN).filter(Boolean).length)
    expect(bars[0]).toEqual({ xModules: 0, widthModules: 1, guard: true })
    expect(bars[bars.length - 1]).toEqual({ xModules: 94, widthModules: 1, guard: true })
    expect(bars.some((b) => b.guard && b.xModules >= 45 && b.xModules <= 49)).toBe(true)
    // ISBN diferente, barras diferentes.
    expect(ean13Modules('9780306406157')).not.toEqual(ean13Modules(VALID_ISBN))
  })

  it('caixinha na contracapa: com ISBN entra o código; sem ISBN, só com o interruptor', async () => {
    const measure = await createBookMeasurer()
    const design = defaultBookDesign()
    const withIsbn = coverLayout(design, 200, { title: 'T', author: 'A', synopsis: '', isbn: VALID_ISBN }, measure)
    expect(withIsbn.barcode?.isbn).toBe(VALID_ISBN)
    const without = coverLayout(design, 200, { title: 'T', author: 'A', synopsis: '' }, measure)
    expect(without.barcode).toBeNull()
    const boxOnly = coverLayout(
      { ...design, cover: { ...design.cover, barcodeBox: true } },
      200,
      { title: 'T', author: 'A', synopsis: '' },
      measure,
    )
    expect(boxOnly.barcode?.isbn).toBeNull()
    // A caixinha fica dentro do painel da contracapa.
    const back = withIsbn.panels.find((p) => p.kind === 'back')!
    expect(withIsbn.barcode!.xMm).toBeGreaterThanOrEqual(back.xMm)
    expect(withIsbn.barcode!.xMm + withIsbn.barcode!.widthMm).toBeLessThanOrEqual(back.xMm + back.widthMm)
  })

  it('PDF da capa sai com o código (arquivo válido, medida da capa aberta)', async () => {
    const { db, book } = worldWithBook()
    const saved = updateBook(db, book.id, { isbn: VALID_ISBN, author: 'João da Silva' })
    const { bytes, widthMm, heightMm } = await buildCoverPdf(saved, { pageCount: 200 })
    const doc = await PDFDocument.load(bytes)
    expect(doc.getPageCount()).toBe(1)
    const size = doc.getPage(0).getSize()
    expect(Math.abs(size.width - widthMm * (72 / 25.4))).toBeLessThan(1)
    expect(Math.abs(size.height - heightMm * (72 / 25.4))).toBeLessThan(1)
    // As barras vetoriais estão no fluxo de conteúdo da página.
    const raw = Buffer.from(bytes).toString('latin1')
    expect(raw.length).toBeGreaterThan(2000)
  })
})

describe('0.6.50 — ficha catalográfica', () => {
  const catalog = {
    ...defaultBookCatalog(),
    includeInBook: true,
    subtitle: 'a queda do reino',
    city: 'São Paulo',
    publisher: 'Editora Atlas',
    year: '2026',
    subjects: 'Ficção brasileira, Fantasia; Ficção brasileira',
    cdd: '869.3',
  }

  it('entrada pelo sobrenome e linhas no padrão brasileiro', () => {
    expect(catalogAuthorEntry('João da Silva')).toBe('Silva, João da')
    expect(catalogAuthorEntry('Madonna')).toBe('Madonna')
    expect(catalogAuthorEntry('Silva, João')).toBe('Silva, João')
    const lines = buildCatalogLines(catalog, VALID_ISBN, { author: 'João da Silva', title: 'Estrela do Caos' }, 212)
    expect(lines.map((l) => l.text)).toEqual([
      'Silva, João da',
      'Estrela do Caos : a queda do reino / João da Silva. – São Paulo : Editora Atlas, 2026.',
      '212 p.',
      `ISBN ${VALID_ISBN}`,
      '1. Ficção brasileira. 2. Fantasia. I. Título.',
      'CDD 869.3',
    ])
    expect(lines[0].indent).toBe(0)
    expect(lines.slice(1).every((l) => l.indent === 1)).toBe(true)
  })

  it('campo vazio não aparece; páginas fixas vencem o automático; sem ISBN não inventa', () => {
    const lines = buildCatalogLines(
      { ...defaultBookCatalog(), pages: 180, cdu: '821.134.3' },
      '',
      { author: '', title: 'Só Título' },
      212,
    )
    expect(lines.map((l) => l.text)).toEqual(['Só Título.', '180 p.', 'CDU 821.134.3'])
  })

  it('página da ficha após a de título no miolo, com caixa; desligada não entra', async () => {
    const measure = await createBookMeasurer()
    const design = defaultBookDesign()
    const chapters = [{ id: 'c1', title: 'Um', content: 'Texto do capítulo.' }]
    const base = { title: 'Estrela do Caos', author: 'João da Silva', chapters, imagesByChapter: {}, design, labels: { toc: 'Sumário', chapter: 'Capítulo' }, measure }
    const withCatalog = layoutBook({ ...base, catalog: { data: catalog, isbn: VALID_ISBN } })
    expect(withCatalog.pages.map((p) => p.kind)).toEqual(['title', 'catalog', 'toc', 'chapter'])
    const ficha = withCatalog.pages[1]
    expect(ficha.boxes).toHaveLength(1)
    const texts = ficha.lines.map((l) => l.text).join(' ')
    expect(texts).toContain('Silva, João da')
    expect(texts).toContain(`ISBN ${VALID_ISBN}`)
    // Páginas automáticas contam a própria ficha.
    expect(texts).toContain(`${withCatalog.pageCount} p.`)
    expect(withCatalog.chapterStartPages).toEqual([4])

    const without = layoutBook({ ...base, catalog: { data: { ...catalog, includeInBook: false }, isbn: VALID_ISBN } })
    expect(without.pages.some((p) => p.kind === 'catalog')).toBe(false)
    expect(without.pageCount).toBe(withCatalog.pageCount - 1)
  })

  it('PDF do miolo e EPUB levam a ficha; EPUB leva o ISBN nos metadados', async () => {
    const { db, world, book } = worldWithBook()
    const saved = updateBook(db, book.id, { isbn: VALID_ISBN, author: 'João da Silva', catalog })
    const realChapters = listChapters(db, book.id)
    const pdf = await buildDesignedBookPdf(saved, realChapters, {
      worldName: world.name,
      imagesByChapter: {},
      mediaBytes: {},
    })
    const doc = await PDFDocument.load(pdf.bytes)
    expect(doc.getPageCount()).toBe(pdf.pageCount)
    expect(pdf.pageCount).toBeGreaterThanOrEqual(4)

    const epub = buildBookEpub(saved, realChapters, { worldName: world.name, pageCount: pdf.pageCount })
    const zip = new AdmZip(epub)
    const catalogXhtml = zip.getEntry('OEBPS/catalog.xhtml')?.getData().toString('utf-8') ?? ''
    expect(catalogXhtml).toContain('Silva, João da')
    expect(catalogXhtml).toContain(`ISBN ${VALID_ISBN}`)
    expect(catalogXhtml).toContain(`${pdf.pageCount} p.`)
    const opf = zip.getEntry('OEBPS/content.opf')?.getData().toString('utf-8') ?? ''
    expect(opf).toContain(`urn:isbn:${VALID_ISBN}`)
    expect(opf).toContain('catalog.xhtml')

    // Desligada: nada de ficha no EPUB.
    const off = updateBook(db, book.id, { catalog: { ...catalog, includeInBook: false } })
    const epubOff = new AdmZip(buildBookEpub(off, realChapters, { worldName: world.name }))
    expect(epubOff.getEntry('OEBPS/catalog.xhtml')).toBeNull()
  })
})

describe('0.6.50 — molde Amazon KDP', () => {
  it('tamanhos de miolo, margens pela tabela e lombada por papel', () => {
    expect(kdpTrimMm('6x9')).toEqual({ widthMm: 152.4, heightMm: 228.6 })
    expect(kdpTrimMm('5x8').widthMm).toBeCloseTo(127)
    // Gutter: 0,375 pol até 150 págs; 0,5 até 300; 0,625 até 500…
    expect(kdpGutterMm(100)).toBeCloseTo(0.375 * 25.4)
    expect(kdpGutterMm(200)).toBeCloseTo(0.5 * 25.4)
    expect(kdpGutterMm(400)).toBeCloseTo(0.625 * 25.4)
    expect(kdpGutterMm(800)).toBeCloseTo(0.875 * 25.4)
    expect(kdpMarginsMm(200, false).outer).toBeCloseTo(0.25 * 25.4)
    expect(kdpMarginsMm(200, true).outer).toBeCloseTo(0.375 * 25.4)
    // Lombada: branco 0,002252 pol/pág, creme 0,0025 pol/pág.
    expect(kdpSpineMm(200, 'white')).toBeCloseTo(200 * 0.002252 * 25.4, 1)
    expect(kdpSpineMm(200, 'cream')).toBeCloseTo(200 * 0.0025 * 25.4, 1)
    expect(kdpSpineMm(200, 'cream')).toBeGreaterThan(kdpSpineMm(200, 'white'))
    const cover = kdpCoverSizeMm('6x9', 200, 'white')
    expect(cover.widthMm).toBeCloseTo(152.4 * 2 + cover.spineMm + 3.175 * 2, 1)
    expect(cover.heightMm).toBeCloseTo(228.6 + 3.175 * 2, 1)
  })

  it('escolher o molde aplica tamanho, margens, sangria e lombada; desligar não desfaz', async () => {
    const design = withKdp(defaultBookDesign(), { enabled: true, trim: '5.5x8.5', bleed: true, paper: 'cream' }, 200)
    expect(bookPageSizeMm(design)).toEqual(kdpTrimMm('5.5x8.5'))
    expect(design.marginsMm.inner).toBeCloseTo(0.5 * 25.4)
    expect(design.marginsMm.outer).toBeCloseTo(0.375 * 25.4)
    expect(design.cover.flapMm).toBe(0)
    expect(design.cover.bleedMm).toBeCloseTo(3.175)
    // Normalização guarda o molde (design antigo sem kdp abre desligado).
    expect(normalizeBookDesign(JSON.parse(JSON.stringify(design))).kdp).toEqual(design.kdp)
    expect(normalizeBookDesign({}).kdp.enabled).toBe(false)
    expect(normalizeBookDesign({ kdp: { enabled: true, trim: '9x9', paper: 'azul' } }).kdp).toEqual({
      enabled: true,
      trim: '6x9',
      bleed: false,
      paper: 'white',
    })
    const off = withKdp(design, { enabled: false }, 200)
    expect(off.kdp.enabled).toBe(false)
    expect(off.marginsMm).toEqual(design.marginsMm)

    // Capa no molde: lombada da fórmula, sem orelha, caixinha no tamanho do KDP.
    const measure = await createBookMeasurer()
    const cover = coverLayout(design, 200, { title: 'T', author: 'A', synopsis: '', isbn: VALID_ISBN }, measure)
    expect(cover.spineMm).toBeCloseTo(kdpSpineMm(200, 'cream'), 1)
    expect(cover.bleedMm).toBeCloseTo(3.175)
    expect(cover.panels.some((p) => p.kind.startsWith('flap'))).toBe(false)
    expect(cover.barcode?.widthMm).toBe(50.8)
    expect(cover.barcode?.isbn).toBe(VALID_ISBN)
    // Texto na lombada só com 79+ páginas no KDP.
    const thin = coverLayout(design, 50, { title: 'Título', author: 'A', synopsis: '' }, measure)
    expect(thin.texts.some((t) => t.rotated)).toBe(false)
    const thick = coverLayout(design, 200, { title: 'Título', author: 'A', synopsis: '' }, measure)
    expect(thick.texts.some((t) => t.rotated)).toBe(true)
  })

  it('miolo com sangria: página do arquivo cresce e o conteúdo desloca', async () => {
    const measure = await createBookMeasurer()
    const design = withKdp(defaultBookDesign(), { enabled: true, trim: '6x9', bleed: true }, 100)
    const layout = layoutBook({
      title: 'T',
      author: 'A',
      chapters: [{ id: 'c1', title: 'Um', content: Array(80).fill('palavra antiga do reino perdido').join(' ') }],
      imagesByChapter: {},
      design,
      labels: { toc: 'Sumário', chapter: 'Capítulo' },
      measure,
    })
    const first = layout.pages[0]
    expect(first.widthMm).toBeCloseTo(152.4 + 3.175, 2)
    expect(first.heightMm).toBeCloseTo(228.6 + 3.175 * 2, 2)
    // Verso (página física 1) tem o corte deslocado para a direita.
    expect(layout.pages[1].centerXMm).toBeCloseTo(3.175 + 152.4 / 2, 2)
    expect(first.centerXMm).toBeCloseTo(152.4 / 2, 2)
  })
})

describe('0.6.50 — banco, save e modo jogador', () => {
  it('migração v31: banco antigo sem as colunas abre sem ISBN/ficha e o ensure é idempotente', () => {
    expect(LATEST_VERSION).toBe(31)
    const db = new Database(':memory:')
    db.pragma('foreign_keys = ON')
    initializeDatabase(db)
    expect(currentVersion(db)).toBe(31)
    const world = createWorld(db, { name: 'Asthalia' })
    const book = createBook(db, world.id, { title: 'Livro' })
    expect(book.isbn).toBe('')
    expect(book.catalog.includeInBook).toBe(false)
    // Simula banco antigo: tira as colunas e garante de novo.
    db.exec(`ALTER TABLE books DROP COLUMN isbn`)
    db.exec(`ALTER TABLE books DROP COLUMN catalog`)
    ensure0650(db)
    ensure0650(db)
    const cols = (db.pragma('table_info(books)') as { name: string }[]).map((c) => c.name)
    expect(cols).toContain('isbn')
    expect(cols).toContain('catalog')
    expect(getBook(db, book.id)!.isbn).toBe('')
  })

  it('save leva ISBN e ficha; save antigo sem eles importa sem quebrar', () => {
    const { db, world, book } = worldWithBook()
    updateBook(db, book.id, {
      isbn: VALID_ISBN,
      catalog: { ...defaultBookCatalog(), includeInBook: true, city: 'São Paulo', year: '2026' },
    })
    const { manifest } = buildWorldManifest(db, world.id)
    const db2 = openTestDb()
    importWorldManifest(db2, manifest)
    const imported = listBooks(db2, world.id)[0]
    expect(imported.isbn).toBe(VALID_ISBN)
    expect(imported.catalog.city).toBe('São Paulo')
    expect(imported.catalog.includeInBook).toBe(true)

    // Save antigo: linhas de books sem isbn/catalog.
    const oldManifest = JSON.parse(JSON.stringify(manifest)) as typeof manifest
    for (const row of oldManifest.tables.books as Record<string, unknown>[]) {
      delete row.isbn
      delete row.catalog
    }
    const db3 = openTestDb()
    importWorldManifest(db3, oldManifest)
    const oldImported = listBooks(db3, world.id)[0]
    expect(oldImported.isbn).toBe('')
    expect(oldImported.catalog.includeInBook).toBe(false)
  })

  it('modo jogador e cópia do jogador não vazam trecho secreto da ficha', () => {
    const { db, world, book } = worldWithBook()
    updateBook(db, book.id, {
      title: 'Estrela ||do Caos||',
      author: 'João ||Secreto|| Silva',
      isbn: VALID_ISBN,
      catalog: {
        ...defaultBookCatalog(),
        includeInBook: true,
        author: 'João ||Secreto|| Silva',
        title: 'Estrela ||do Caos||',
        subjects: 'Fantasia, ||Segredo||',
      },
    })
    const playerBook = listBooks(db, world.id, PLAYER)[0]
    expect(playerBook.title).not.toContain('Caos')
    expect(playerBook.catalog.author).not.toContain('Secreto')
    expect(playerBook.catalog.title).not.toContain('Caos')
    expect(playerBook.catalog.subjects).not.toContain('Segredo')
    expect(playerBook.isbn).toBe(VALID_ISBN)

    const { manifest } = buildPlayerWorldManifest(db, world.id)
    const row = (manifest.tables.books as Record<string, unknown>[])[0]
    expect(String(row.catalog)).not.toContain('Secreto')
    expect(String(row.catalog)).not.toContain('Caos')
    expect(row.isbn).toBe(VALID_ISBN)
  })
})

describe('0.6.50 — textos, tutorial e versão', () => {
  it('textos pt/en da seção editorial e do diálogo', () => {
    for (const locale of ['pt-BR', 'en'] as const) {
      for (const key of [
        'writing.design.sectionEditorial',
        'writing.design.isbn',
        'writing.design.isbnInvalid',
        'writing.design.isbnExportPng',
        'writing.design.catalogTitle',
        'writing.design.catalogInclude',
        'writing.design.catalogPreview',
        'writing.design.kdpEnable',
        'writing.design.kdpInfo',
        'main.dialog.exportBarcode',
        'pdf.book.catalog',
        'pdf.book.catalogCip',
      ]) {
        expect(translate(locale, key), `${locale} ${key}`).not.toBe(key)
      }
    }
    expect(translate('pt-BR', 'writing.design.isbnInvalid')).toContain('inválido')
    expect(translate('pt-BR', 'writing.design.kdpInfo', { spine: '11,4', pages: 200 })).toContain('79+')
    expect(translate('en', 'writing.design.kdpInfo', { spine: '11.4', pages: 200 })).toContain('does not guarantee')
  })

  it('tutorial do livro menciona ISBN, ficha e KDP; versão 0.6.50 na raiz e no lock', () => {
    expect(translate('pt-BR', 'tutorial.step.17.text')).toContain('ISBN')
    expect(translate('pt-BR', 'tutorial.step.17.text')).toContain('ficha catalográfica')
    expect(translate('en', 'tutorial.step.17.text')).toContain('KDP')
    const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf-8')) as { version: string }
    const lock = JSON.parse(readFileSync(join(ROOT, 'package-lock.json'), 'utf-8')) as {
      version: string
      packages: Record<string, { version: string }>
    }
    expect(pkg.version).toBe('0.6.51')
    expect(lock.version).toBe('0.6.51')
    expect(lock.packages[''].version).toBe('0.6.51')
  })
})
