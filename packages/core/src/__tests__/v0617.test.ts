import AdmZip from 'adm-zip'
import Database from 'better-sqlite3'
import { PDFDocument } from 'pdf-lib'
import { describe, expect, it } from 'vitest'
import { initializeDatabase } from '@atlas/core/db/initialize'
import { LATEST_VERSION } from '@atlas/core/db/migrations'
import { translate } from '@atlas/core/locales'
import { buildCoverPdf, buildDesignedBookPdf, buildBookEpub, createBookMeasurer } from '@atlas/core/services/bookExport'
import { coverLayout, defaultBookDesign, estimateSpineMm, normalizeBookDesign } from '@atlas/core/services/bookDesign'
import { layoutBook } from '@atlas/core/services/bookLayout'
import {
  addChapterImage,
  createBook,
  createChapter,
  getBook,
  listBookChapterImages,
  removeChapterImage,
  updateBook,
  updateChapter,
  updateChapterImage,
} from '@atlas/core/services/books'
import { mediaUsage } from '@atlas/core/services/mediaLibrary'
import { createWorld } from '@atlas/core/services/store'
import { buildWorldManifest, importWorldManifest } from '@atlas/core/services/worldTransfer'
import * as portable from '@atlas/core/portable'

/**
 * 0.6.17 — livro diagramado: capa/contracapa com lombada e sangria,
 * miolo paginado (título, sumário, aberturas, folio/cabeçalho) e
 * imagens livres na página com o texto contornando dos dois lados.
 */

function openTestDb(): Database.Database {
  const db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  initializeDatabase(db)
  return db
}

const RED_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==',
  'base64',
)

function seedMedia(db: Database.Database, worldId: string, name = 'arte.png'): string {
  const id = `media-${name}`
  db.prepare(
    `INSERT INTO media (id, world_id, file_path, type, name, hash, size) VALUES (?, ?, ?, 'image', ?, ?, ?)`,
  ).run(id, worldId, `aa/${name}`, name, `hash-${name}`, RED_PNG.length)
  return id
}

const LONG_PARA = Array(50).fill('a antiga estrada de pedra cortava o reino perdido').join(' ')

describe('0.6.17 — design do livro', () => {
  it('migração v18 e padrões completos para livro antigo', () => {
    expect(LATEST_VERSION).toBe(24)
    const db = openTestDb()
    const world = createWorld(db, { name: 'Asthalia' })
    const book = createBook(db, world.id, { title: 'Estrela do Caos' })
    expect(book.author).toBe('')
    expect(book.coverMediaId).toBeNull()
    expect(book.design).toEqual(defaultBookDesign())
    const cols = (db.pragma('table_info(books)') as { name: string }[]).map((c) => c.name)
    expect(cols).toContain('design')
    expect(cols).toContain('back_media_id')
  })

  it('normalizeBookDesign completa e prende valores fora do limite', () => {
    const design = normalizeBookDesign({
      pageSize: 'a5',
      fontSizePt: 99,
      marginsMm: { top: 1 },
      cover: { bgColor: 'vermelho', spineMm: 500 },
    })
    expect(design.pageSize).toBe('a5')
    expect(design.fontSizePt).toBe(20)
    expect(design.marginsMm.top).toBe(8)
    expect(design.marginsMm.inner).toBe(defaultBookDesign().marginsMm.inner)
    expect(design.cover.bgColor).toBe(defaultBookDesign().cover.bgColor)
    expect(design.cover.spineMm).toBe(80)
    expect(normalizeBookDesign('lixo')).toEqual(defaultBookDesign())
  })

  it('updateBook guarda autor, sinopse, artes e design', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Asthalia' })
    const coverId = seedMedia(db, world.id, 'capa.png')
    const book = createBook(db, world.id, { title: 'Livro' })
    const design = { ...defaultBookDesign(), pageSize: '16x23' as const }
    const updated = updateBook(db, book.id, {
      author: 'Laderic',
      synopsis: 'Uma sinopse.',
      coverMediaId: coverId,
      design,
    })
    expect(updated.author).toBe('Laderic')
    expect(getBook(db, book.id)?.design.pageSize).toBe('16x23')
    expect(mediaUsage(db, coverId)).toContain('book-cover')
  })
})

describe('0.6.17 — imagens no capítulo', () => {
  it('CRUD com limites e proteção de mídia em uso', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Asthalia' })
    const mediaId = seedMedia(db, world.id, 'mapa.png')
    const book = createBook(db, world.id, { title: 'Livro' })
    const chapter = createChapter(db, book.id, { title: 'Capítulo um' })
    const image = addChapterImage(db, chapter.id, {
      mediaId,
      pageIndex: 0,
      xMm: 50,
      yMm: 60,
      widthMm: 40,
      heightMm: 30,
      caption: 'O mapa antigo',
    })
    expect(listBookChapterImages(db, book.id)[chapter.id]).toHaveLength(1)
    expect(mediaUsage(db, mediaId)).toContain('chapter-image')
    const moved = updateChapterImage(db, image.id, { xMm: -5, widthMm: 9999 })
    expect(moved.xMm).toBe(0)
    expect(moved.widthMm).toBe(400)
    removeChapterImage(db, image.id)
    expect(listBookChapterImages(db, book.id)[chapter.id]).toBeUndefined()
    expect(mediaUsage(db, mediaId)).not.toContain('chapter-image')
  })

  it('imagem vai e volta no save de um mundo (.zip)', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Asthalia' })
    const mediaId = seedMedia(db, world.id, 'capa.png')
    const book = createBook(db, world.id, { title: 'Livro' })
    updateBook(db, book.id, { author: 'Laderic', coverMediaId: mediaId, synopsis: 'Sinopse' })
    const chapter = createChapter(db, book.id, { title: 'Um' })
    addChapterImage(db, chapter.id, { mediaId, xMm: 30, yMm: 40, widthMm: 50, heightMm: 35 })
    const { manifest } = buildWorldManifest(db, world.id)
    expect(manifest.tables.chapter_images).toHaveLength(1)

    const db2 = openTestDb()
    const summary = importWorldManifest(db2, manifest)
    expect(summary.worldsImported).toBe(1)
    const imported = getBook(db2, book.id)
    expect(imported?.author).toBe('Laderic')
    expect(imported?.coverMediaId).toBe(mediaId)
    expect(listBookChapterImages(db2, book.id)[chapter.id]).toHaveLength(1)
  })
})

describe('0.6.17 — motor de diagramação', () => {
  it('pagina com título, sumário, aberturas e folio fora das aberturas', async () => {
    const measure = await createBookMeasurer()
    const design = { ...defaultBookDesign(), header: true, chapterNumber: true }
    const result = layoutBook({
      title: 'Estrela do Caos',
      author: 'Laderic',
      chapters: [
        { id: 'c1', title: 'O começo', content: `${LONG_PARA}\n\n${LONG_PARA}` },
        { id: 'c2', title: 'A viagem', content: LONG_PARA },
      ],
      imagesByChapter: {},
      design,
      labels: { toc: 'Sumário', chapter: 'Capítulo' },
      measure,
    })
    expect(result.pages[0].kind).toBe('title')
    expect(result.pages[1].kind).toBe('toc')
    expect(result.chapterStartPages[0]).toBe(3)
    const tocText = result.pages[1].lines.map((l) => l.text).join(' ')
    expect(tocText).toContain('O começo')
    expect(tocText).toContain('3')
    const opening = result.pages.find((p) => p.physicalIndex === 2)!
    expect(opening.folio).toBeNull()
    expect(opening.lines.some((l) => l.text === 'Capítulo 1')).toBe(true)
    const body = result.pages.find((p) => p.kind === 'chapter' && p.physicalIndex > 2)!
    expect(body.folio).toBe(body.physicalIndex + 1)
    expect(body.header).toBeTruthy()
  })

  it('imagem no meio da página: texto contorna dos dois lados', async () => {
    const measure = await createBookMeasurer()
    const result = layoutBook({
      title: 'Livro',
      author: '',
      chapters: [{ id: 'c1', title: 'Um', content: `${LONG_PARA}\n\n${LONG_PARA}\n\n${LONG_PARA}` }],
      imagesByChapter: {
        c1: [
          {
            id: 'i1',
            chapterId: 'c1',
            mediaId: 'm1',
            pageIndex: 0,
            xMm: 52,
            yMm: 62,
            widthMm: 36,
            heightMm: 32,
            caption: 'O mapa',
            createdAt: 0,
            updatedAt: 0,
          },
        ],
      },
      design: defaultBookDesign(),
      labels: { toc: 'Sumário', chapter: 'Capítulo' },
      measure,
    })
    const page = result.pages.find((p) => p.images.length > 0)!
    expect(page.images[0].captionLines.map((l) => l.text)).toEqual(['O mapa'])
    const bands = new Map<number, typeof page.lines>()
    for (const line of page.lines) {
      const key = Math.round(line.baselineYMm * 10)
      bands.set(key, [...(bands.get(key) ?? []), line])
    }
    const twoSided = [...bands.values()].filter((b) => b.length > 1)
    expect(twoSided.length).toBeGreaterThan(3)
    // Nenhuma linha atravessa a imagem (com a folga do contorno).
    for (const line of page.lines) {
      const overlapsY = line.baselineYMm > 62 && line.baselineYMm < 62 + 32 + 6
      if (!overlapsY) continue
      const lineEnd = line.xMm + line.widthMm + line.wordSpacingMm * Math.max(0, line.text.split(' ').length - 1)
      const crosses = line.xMm < 52 + 36 && lineEnd > 52
      expect(crosses).toBe(false)
    }
  })

  it('imagem além da última página prende na última e repagina', async () => {
    const measure = await createBookMeasurer()
    const result = layoutBook({
      title: 'Livro',
      author: '',
      chapters: [{ id: 'c1', title: 'Um', content: 'Texto curto.' }],
      imagesByChapter: {
        c1: [
          {
            id: 'i1', chapterId: 'c1', mediaId: 'm1', pageIndex: 9,
            xMm: 30, yMm: 40, widthMm: 50, heightMm: 35,
            caption: '', createdAt: 0, updatedAt: 0,
          },
        ],
      },
      design: defaultBookDesign(),
      labels: { toc: 'Sumário', chapter: 'Capítulo' },
      measure,
    })
    const chapterPages = result.pages.filter((p) => p.kind === 'chapter')
    expect(chapterPages[chapterPages.length - 1].images).toHaveLength(1)
  })
})

describe('0.6.17 — capa aberta', () => {
  it('geometria: contracapa + lombada + capa + sangria, nas medidas', async () => {
    const measure = await createBookMeasurer()
    const design = defaultBookDesign() // 14×21, sangria 3, sem orelhas
    const layout = coverLayout(design, 200, { title: 'Livro', author: 'Autor', synopsis: 'Sinopse' }, measure)
    expect(layout.spineMm).toBe(estimateSpineMm(200))
    expect(layout.spineMm).toBe(11)
    expect(layout.widthMm).toBe(3 + 140 + 11 + 140 + 3)
    expect(layout.heightMm).toBe(210 + 6)
    expect(layout.panels.map((p) => p.kind)).toEqual(['back', 'spine', 'front'])
    expect(layout.texts.some((t) => t.rotated)).toBe(true)
    const withFlaps = coverLayout(
      { ...design, cover: { ...design.cover, flapMm: 70 } },
      200,
      { title: 'Livro', author: 'Autor', synopsis: '' },
      measure,
    )
    expect(withFlaps.widthMm).toBe(layout.widthMm + 140)
    expect(withFlaps.panels.map((p) => p.kind)).toEqual(['flap-back', 'back', 'spine', 'front', 'flap-front'])
  })

  it('PDF da capa sai na medida exata (mm → pt)', async () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Asthalia' })
    const book = createBook(db, world.id, { title: 'Estrela do Caos' })
    updateBook(db, book.id, { author: 'Laderic', synopsis: 'Uma sinopse longa o bastante.' })
    const fresh = getBook(db, book.id)!
    const { bytes, widthMm, heightMm, spineMm } = await buildCoverPdf(fresh, {
      pageCount: 200,
      coverImage: { bytes: RED_PNG, mime: 'image/png' },
    })
    const doc = await PDFDocument.load(bytes)
    const size = doc.getPage(0).getSize()
    expect(size.width).toBeCloseTo(widthMm * (72 / 25.4), 1)
    expect(size.height).toBeCloseTo(heightMm * (72 / 25.4), 1)
    expect(spineMm).toBe(11)
  })
})

describe('0.6.17 — exportações diagramadas', () => {
  it('PDF do miolo com imagem, sumário e páginas do formato escolhido', async () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Asthalia' })
    const mediaId = seedMedia(db, world.id, 'mapa.png')
    const book = createBook(db, world.id, { title: 'Estrela do Caos' })
    updateBook(db, book.id, { author: 'Laderic' })
    const chapter = createChapter(db, book.id, { title: 'O começo' })
    updateChapter(db, chapter.id, { content: `${LONG_PARA}\n\n${LONG_PARA}` })
    addChapterImage(db, chapter.id, { mediaId, pageIndex: 0, xMm: 30, yMm: 55, widthMm: 45, heightMm: 34, caption: 'Mapa' })
    const fresh = getBook(db, book.id)!
    const { bytes, pageCount } = await buildDesignedBookPdf(fresh, [{ ...chapter, content: `${LONG_PARA}\n\n${LONG_PARA}` }], {
      worldName: world.name,
      imagesByChapter: listBookChapterImages(db, book.id),
      mediaBytes: { [mediaId]: { bytes: RED_PNG, mime: 'image/png' } },
    })
    const doc = await PDFDocument.load(bytes)
    expect(doc.getPageCount()).toBe(pageCount)
    expect(pageCount).toBeGreaterThan(3)
    const size = doc.getPage(0).getSize()
    expect(size.width).toBeCloseTo(140 * (72 / 25.4), 1)
    expect(size.height).toBeCloseTo(210 * (72 / 25.4), 1)
  })

  it('EPUB com capa embutida, autor, sinopse e imagem flutuando', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Asthalia' })
    const book = createBook(db, world.id, { title: 'Estrela do Caos' })
    updateBook(db, book.id, { author: 'Laderic', synopsis: 'A sinopse do livro.' })
    const chapter = createChapter(db, book.id, { title: 'O começo' })
    updateChapter(db, chapter.id, { content: 'Primeiro parágrafo.\n\nSegundo parágrafo.' })
    const fresh = getBook(db, book.id)!
    const buffer = buildBookEpub(fresh, [{ ...chapter, content: 'Primeiro parágrafo.\n\nSegundo parágrafo.' }], {
      worldName: world.name,
      coverImage: { bytes: RED_PNG, mime: 'image/png', caption: '', float: 'none', widthPercent: 100 },
      chapterImages: {
        [chapter.id]: [
          { bytes: RED_PNG, mime: 'image/png', caption: 'O mapa', float: 'right', widthPercent: 40 },
        ],
      },
    })
    const zip = new AdmZip(buffer)
    const names = zip.getEntries().map((e) => e.entryName)
    expect(names).toContain('OEBPS/cover.xhtml')
    expect(names.some((n) => n.startsWith('OEBPS/images/cover-'))).toBe(true)
    const opf = zip.getEntry('OEBPS/content.opf')!.getData().toString('utf-8')
    expect(opf).toContain('properties="cover-image"')
    expect(opf).toContain('<dc:creator>Laderic</dc:creator>')
    expect(opf).toContain('A sinopse do livro.')
    const chapterXhtml = zip.getEntry('OEBPS/chapter-1.xhtml')!.getData().toString('utf-8')
    expect(chapterXhtml).toContain('figure-right')
    expect(chapterXhtml).toContain('<figcaption>O mapa</figcaption>')
  })

  it('textos da diagramação existem em pt e en; motor no entry portátil', () => {
    for (const key of [
      'writing.design.open',
      'writing.design.tabCover',
      'writing.design.addImage',
      'writing.design.exportCoverPdf',
      'pdf.book.chapter',
    ] as const) {
      expect(translate('pt-BR', key)).not.toBe(key)
      expect(translate('en', key)).not.toBe(key)
    }
    expect(typeof portable.layoutBook).toBe('function')
    expect(typeof portable.coverLayout).toBe('function')
    expect(typeof portable.addChapterImage).toBe('function')
  })
})
