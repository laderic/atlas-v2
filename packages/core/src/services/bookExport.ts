import {
  PDFDocument,
  StandardFonts,
  clip,
  closePath,
  degrees,
  endPath,
  lineTo,
  moveTo,
  popGraphicsState,
  pushGraphicsState,
  rgb,
  type PDFFont,
  type PDFImage,
  type PDFPage,
} from 'pdf-lib'
import type { Book, BookFontFamily, Chapter, ChapterImage, World } from '../types'
import { coverLayout, normalizeBookDesign, PT_PER_MM, type TextMeasurer } from './bookDesign'
import { layoutBook, sanitizeWinAnsi, type PlacedLine } from './bookLayout'
import { KDP_BLEED_MM, buildCatalogLines, ean13Bars, formatIsbn, isValidIsbn13 } from './bookEditorial'
import type { Locale } from '../locales'
import { enExports, ptExports } from '../locales/exports'
import { asDoc, extractTags, type TiptapNode } from './content'
import { isFantasyDateValue } from './calendar'
import { createZipBuffer } from './zip'
import {
  HEADING_SCALE,
  SPAN_SCALE,
  headingLevelOfLine,
  headingPrefixLength,
  parseSpanRuns,
} from './textFormat'

/**
 * Exportações de leitura (Fase 4, 0.5.0): livro em PDF e EPUB, e a wiki
 * em PDF (a "bíblia do mundo"). Tudo offline, gerado no processo
 * principal — o renderer só abre o diálogo "Salvar como" e recebe o
 * caminho. O PDF usa as fontes padrão do pdf-lib (Times, serifada, como
 * um livro); o EPUB é um EPUB 3 válido, montado à mão com o `zip.ts`.
 *
 * Limite conhecido: as fontes padrão só cobrem o Latin-1 (WinAnsi) —
 * acentos, cedilha, aspas e travessão passam; emoji e outros alfabetos
 * são removidos pelo `sanitizeWinAnsi` em vez de quebrar a exportação.
 */

/* ---------------- texto ---------------- */

export { sanitizeWinAnsi }

/** Quebra o texto em linhas que cabem em `maxWidth` (mede com a fonte). */
export function wrapText(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const clean = sanitizeWinAnsi(text)
  const lines: string[] = []
  for (const rawLine of clean.split('\n')) {
    const words = rawLine.split(/\s+/).filter(Boolean)
    if (words.length === 0) {
      lines.push('')
      continue
    }
    let current = ''
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word
      if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
        current = candidate
        continue
      }
      if (current) lines.push(current)
      // Palavra sozinha maior que a linha: quebra por caractere.
      if (font.widthOfTextAtSize(word, size) > maxWidth) {
        let chunk = ''
        for (const ch of word) {
          if (font.widthOfTextAtSize(chunk + ch, size) > maxWidth) {
            lines.push(chunk)
            chunk = ch
          } else {
            chunk += ch
          }
        }
        current = chunk
      } else {
        current = word
      }
    }
    if (current) lines.push(current)
  }
  return lines
}

/** Parágrafos de um texto simples (uma linha em branco separa). */
export function splitParagraphs(text: string): string[] {
  return text
    .replace(/\r\n?/g, '\n')
    .split(/\n+/)
    .map((p) => p.trim())
    .filter((p) => p !== '')
}

/** Escapa texto para XML/XHTML (EPUB). */
export function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
}

/* ---------------- layout do PDF ---------------- */

const PAGE_W = 595.28 // A4
const PAGE_H = 841.89
const MARGIN = 56
const CONTENT_W = PAGE_W - MARGIN * 2
const BODY_SIZE = 11
const BODY_LEADING = 16
const GRAY = rgb(0.42, 0.42, 0.42)
const DARK = rgb(0.12, 0.12, 0.12)

interface PdfLayout {
  doc: PDFDocument
  regular: PDFFont
  bold: PDFFont
  italic: PDFFont
  page: PDFPage
  /** Topo do cursor (desce a cada linha). */
  y: number
}

async function newLayout(doc: PDFDocument): Promise<PdfLayout> {
  const regular = await doc.embedFont(StandardFonts.TimesRoman)
  const bold = await doc.embedFont(StandardFonts.TimesRomanBold)
  const italic = await doc.embedFont(StandardFonts.TimesRomanItalic)
  const layout: PdfLayout = { doc, regular, bold, italic, page: doc.addPage([PAGE_W, PAGE_H]), y: PAGE_H - MARGIN }
  return layout
}

function newPage(layout: PdfLayout): void {
  layout.page = layout.doc.addPage([PAGE_W, PAGE_H])
  layout.y = PAGE_H - MARGIN
}

function ensureSpace(layout: PdfLayout, height: number): void {
  if (layout.y - height < MARGIN) newPage(layout)
}

/** Desenha as linhas (com quebra já feita); `blankAfter` é o respiro. */
function drawLines(
  layout: PdfLayout,
  lines: string[],
  font: PDFFont,
  size: number,
  leading: number,
  opts: { blankAfter?: number; centered?: boolean; color?: ReturnType<typeof rgb> } = {},
): void {
  for (const line of lines) {
    if (layout.y - leading < MARGIN) newPage(layout)
    const width = font.widthOfTextAtSize(line, size)
    const x = opts.centered ? MARGIN + Math.max(0, (CONTENT_W - width) / 2) : MARGIN
    layout.page.drawText(line, { x, y: layout.y - size, font, size, color: opts.color ?? DARK })
    layout.y -= leading
  }
  if (opts.blankAfter) layout.y -= opts.blankAfter
}

function drawHeading(layout: PdfLayout, text: string, size: number, blankAfter = 10): void {
  const lines = wrapText(text, layout.bold, size, CONTENT_W)
  ensureSpace(layout, lines.length * (size + 4) + blankAfter)
  drawLines(layout, lines, layout.bold, size, size + 4, { blankAfter })
}

function drawParagraph(layout: PdfLayout, text: string): void {
  // Tamanho de trecho (1.0.30): palavra a palavra com o seu tamanho,
  // marcadores fora. Sem trecho marcado, é o parágrafo de sempre.
  const clean = sanitizeWinAnsi(text)
  const heading = headingLevelOfLine(clean)
  const headingBase = heading ? BODY_SIZE * HEADING_SCALE[heading] : BODY_SIZE
  if (heading) layout.y -= 6
  const words: { text: string; size: number }[] = []
  for (const run of parseSpanRuns(clean.slice(headingPrefixLength(clean)))) {
    if (run.marker) continue
    const size = run.size ? headingBase * SPAN_SCALE[run.size] : headingBase
    for (const word of run.text.split(/\s+/).filter(Boolean)) words.push({ text: word, size })
  }
  if (words.length === 0) return
  const font = heading ? layout.bold : layout.regular
  const widthOf = (word: { text: string; size: number }) => font.widthOfTextAtSize(word.text, word.size)
  let line: typeof words = []
  let lineWidth = 0
  const flush = () => {
    if (line.length === 0) return
    const bandSize = Math.max(...line.map((w) => w.size))
    const leading = Math.max(BODY_LEADING, bandSize * 1.45)
    if (layout.y - leading < MARGIN) newPage(layout)
    let x = MARGIN
    for (const word of line) {
      layout.page.drawText(word.text, { x, y: layout.y - bandSize, font, size: word.size, color: DARK })
      x += widthOf(word) + font.widthOfTextAtSize(' ', word.size)
    }
    layout.y -= leading
    line = []
    lineWidth = 0
  }
  for (const word of words) {
    const gap = line.length > 0 ? font.widthOfTextAtSize(' ', word.size) : 0
    if (line.length > 0 && lineWidth + gap + widthOf(word) > CONTENT_W) flush()
    lineWidth += (line.length > 0 ? font.widthOfTextAtSize(' ', word.size) : 0) + widthOf(word)
    line.push(word)
  }
  flush()
  layout.y -= 8
}

/** Parágrafo do EPUB com tamanho de trecho (marcadores fora). */
export function epubParagraphHtml(paragraph: string): string {
  const heading = headingLevelOfLine(paragraph)
  const inner = parseSpanRuns(paragraph.slice(headingPrefixLength(paragraph)))
    .filter((run) => !run.marker)
    .map((run) =>
      run.size
        ? `<span style="font-size:${SPAN_SCALE[run.size]}em">${escapeXml(run.text)}</span>`
        : escapeXml(run.text),
    )
    .join('')
  // Título do capítulo é o h1; título dentro do texto desce um nível.
  if (heading) return `    <h${heading + 1}>${inner}</h${heading + 1}>`
  return `    <p>${inner}</p>`
}

/** Rodapé "Página N de M" em todas as páginas a partir da segunda. */
function addFooters(layout: PdfLayout, locale: Locale = 'pt-BR'): void {
  const pages = layout.doc.getPages()
  for (let i = 1; i < pages.length; i++) {
    const label = pdfText(locale, 'pdf.page', { page: i + 1, total: pages.length })
    const width = layout.regular.widthOfTextAtSize(label, 9)
    pages[i].drawText(label, { x: (PAGE_W - width) / 2, y: 30, font: layout.regular, size: 9, color: GRAY })
  }
}

/** Texto da moldura do documento no idioma (0.6.7): cai para o português quando falta a chave. */
function pdfText(locale: Locale, key: string, vars?: Record<string, string | number>): string {
  const dict: Record<string, string> = locale === 'en' ? enExports : ptExports
  const raw = dict[key] ?? (ptExports as Record<string, string>)[key] ?? key
  if (!vars) return raw
  return raw.replace(/\{(\w+)\}/g, (_, name: string) => (vars[name] === undefined ? `{${name}}` : String(vars[name])))
}

function formatExportDate(date = new Date(), locale: Locale = 'pt-BR'): string {
  return date.toLocaleDateString(locale === 'en' ? 'en-US' : 'pt-BR', { day: '2-digit', month: 'long', year: 'numeric' })
}

/* ---------------- livro em PDF ---------------- */

export interface BookCoverImage {
  bytes: Uint8Array
  mime: 'image/jpeg' | 'image/png'
}

export async function buildBookPdf(
  book: Book,
  chapters: Chapter[],
  opts: { worldName: string; coverImage?: BookCoverImage; generatedAt?: Date; locale?: Locale },
): Promise<Uint8Array> {
  const locale = opts.locale ?? 'pt-BR'
  const doc = await PDFDocument.create()
  doc.setTitle(book.title)
  doc.setAuthor('Atlas')
  doc.setSubject(opts.worldName)
  doc.setKeywords(['Atlas', opts.worldName, pdfText(locale, 'pdf.book.keyword')])
  const layout = await newLayout(doc)

  // Capa: título, mundo, imagem de capa do mundo (se houver) e data.
  const titleLines = wrapText(book.title, layout.bold, 28, CONTENT_W)
  drawLines(layout, titleLines, layout.bold, 28, 34, { centered: true, blankAfter: 8 })
  drawLines(layout, [opts.worldName], layout.italic, 14, 20, { centered: true, blankAfter: 24 })
  if (opts.coverImage) {
    try {
      const image = opts.coverImage.mime === 'image/png' ? await doc.embedPng(new Uint8Array(opts.coverImage.bytes)) : await doc.embedJpg(new Uint8Array(opts.coverImage.bytes))
      const scaled = image.scaleToFit(360, 300)
      ensureSpace(layout, scaled.height + 8)
      layout.page.drawImage(image, { x: (PAGE_W - scaled.width) / 2, y: layout.y - scaled.height, width: scaled.width, height: scaled.height })
      layout.y -= scaled.height + 16
    } catch {
      // Capa ilegível não pode derrubar a exportação.
    }
  }
  drawLines(
    layout,
    [pdfText(locale, 'pdf.exportedBy', { date: formatExportDate(opts.generatedAt, locale) })],
    layout.regular,
    10,
    14,
    { centered: true, color: GRAY },
  )

  // Capítulos: cada um começa numa página nova.
  const ordered = [...chapters].sort((a, b) => a.position - b.position || a.createdAt - b.createdAt)
  if (ordered.length === 0) {
    newPage(layout)
    drawLines(layout, [pdfText(locale, 'pdf.book.noChapters')], layout.italic, BODY_SIZE, BODY_LEADING, { color: GRAY })
  }
  for (const chapter of ordered) {
    newPage(layout)
    drawHeading(layout, chapter.title, 20, 14)
    const paragraphs = splitParagraphs(chapter.content)
    if (paragraphs.length === 0) {
      drawLines(layout, [pdfText(locale, 'pdf.book.emptyChapter')], layout.italic, BODY_SIZE, BODY_LEADING, { color: GRAY })
    }
    for (const paragraph of paragraphs) drawParagraph(layout, paragraph)
  }

  addFooters(layout, locale)
  return doc.save()
}

/* ---------------- livro em EPUB ---------------- */

export interface EpubChapterInput {
  title: string
  content: string
}

export interface EpubImageInput {
  bytes: Uint8Array
  mime: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif'
  caption: string
  /** Lado do contorno no leitor (float), pela posição na página. */
  float: 'left' | 'right' | 'none'
  /** Largura como % da página do livro diagramado. */
  widthPercent: number
}

export function buildBookEpub(
  book: Book,
  chapters: Chapter[],
  opts: {
    worldName: string
    generatedAt?: Date
    locale?: Locale
    /** Arte da capa embutida (0.6.17). */
    coverImage?: EpubImageInput
    /** Imagens por capítulo, na ordem da página (0.6.17). */
    chapterImages?: Record<string, EpubImageInput[]>
    /** Nº de páginas do miolo diagramado, para a ficha no automático (0.6.50). */
    pageCount?: number
  },
): Buffer {
  const locale = opts.locale ?? 'pt-BR'
  const ordered = [...chapters].sort((a, b) => a.position - b.position || a.createdAt - b.createdAt)
  const items: (EpubChapterInput & { id: string })[] =
    ordered.length > 0
      ? ordered
      : [{ id: '', title: pdfText(locale, 'pdf.book.noChaptersEpub'), content: '' }]
  const modified = (opts.generatedAt ?? new Date()).toISOString().replace(/\.\d{3}Z$/, 'Z')
  const bookId = `atlas-livro-${book.id}`

  const extFor = (mime: EpubImageInput['mime']) =>
    mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : mime === 'image/gif' ? 'gif' : 'jpg'
  const imageFiles: { id: string; file: string; mime: string; bytes: Uint8Array }[] = []
  const registerImage = (image: EpubImageInput, prefix: string): string => {
    const file = `images/${prefix}-${imageFiles.length + 1}.${extFor(image.mime)}`
    imageFiles.push({ id: `img${imageFiles.length + 1}`, file, mime: image.mime, bytes: image.bytes })
    return file
  }
  const coverFile = opts.coverImage ? registerImage(opts.coverImage, 'cover') : null

  const chapterFiles = items.map((chapter, i) => {
    const file = `chapter-${i + 1}.xhtml`
    const paragraphs = splitParagraphs(chapter.content)
    const images = (chapter.id && opts.chapterImages?.[chapter.id]) || []
    // As imagens entram espalhadas pelos parágrafos, na ordem das
    // páginas, flutuando para o texto contornar no leitor.
    const figureFor = (image: EpubImageInput): string => {
      const src = registerImage(image, `ch${i + 1}`)
      const cls = image.float === 'none' ? 'figure-center' : `figure-${image.float}`
      const caption = image.caption.trim()
        ? `\n      <figcaption>${escapeXml(image.caption.trim())}</figcaption>`
        : ''
      return `    <figure class="${cls}" style="width:${Math.min(100, Math.max(15, Math.round(image.widthPercent)))}%">\n      <img src="${src}" alt="${escapeXml(image.caption.trim() || chapter.title)}" />${caption}\n    </figure>`
    }
    const blocks: string[] = []
    if (paragraphs.length === 0) {
      for (const image of images) blocks.push(figureFor(image))
      if (blocks.length === 0) blocks.push('    <p> </p>')
    } else {
      const perImage = Math.max(1, Math.floor(paragraphs.length / Math.max(1, images.length)))
      let imageIndex = 0
      paragraphs.forEach((paragraph, pi) => {
        if (imageIndex < images.length && pi === imageIndex * perImage) {
          blocks.push(figureFor(images[imageIndex]))
          imageIndex++
        }
        blocks.push(
          paragraph === '***' || paragraph === '---'
            ? '    <p class="scene-break">· · ·</p>'
            : epubParagraphHtml(paragraph),
        )
      })
      while (imageIndex < images.length) {
        blocks.push(figureFor(images[imageIndex]))
        imageIndex++
      }
    }
    const body = blocks.join('\n')
    const xhtml = `<?xml version="1.0" encoding="utf-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="${locale}" lang="${locale}">\n  <head>\n    <title>${escapeXml(chapter.title)}</title>\n    <link rel="stylesheet" type="text/css" href="style.css" />\n  </head>\n  <body>\n    <h1>${escapeXml(chapter.title)}</h1>\n${body}\n  </body>\n</html>\n`
    return { id: `ch${i + 1}`, file, title: chapter.title, xhtml }
  })

  const containerXml = `<?xml version="1.0" encoding="UTF-8"?>\n<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">\n  <rootfiles>\n    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml" />\n  </rootfiles>\n</container>\n`

  const coverPage = coverFile
    ? `<?xml version="1.0" encoding="utf-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="${locale}" lang="${locale}">\n  <head>\n    <title>${escapeXml(book.title)}</title>\n    <link rel="stylesheet" type="text/css" href="style.css" />\n  </head>\n  <body class="cover-page">\n    <img src="${coverFile}" alt="${escapeXml(book.title)}" />\n  </body>\n</html>\n`
    : null

  // Ficha catalográfica (0.6.50): página própria logo após a capa,
  // quando ligada no livro — o mesmo texto da página do PDF.
  const catalogPage = book.catalog?.includeInBook
    ? (() => {
        const lines = buildCatalogLines(
          book.catalog,
          book.isbn ?? '',
          { author: book.author ?? '', title: book.title },
          opts.pageCount ?? 0,
        )
        const body = lines
          .map((line) => `      <p class="catalog-line${line.indent === 1 ? ' catalog-indent' : ''}">${escapeXml(line.text)}</p>`)
          .join('\n')
        return `<?xml version="1.0" encoding="utf-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="${locale}" lang="${locale}">\n  <head>\n    <title>${escapeXml(pdfText(locale, 'pdf.book.catalog'))}</title>\n    <link rel="stylesheet" type="text/css" href="style.css" />\n  </head>\n  <body>\n    <p class="catalog-cip">${escapeXml(pdfText(locale, 'pdf.book.catalogCip'))}</p>\n    <div class="catalog-box">\n${body}\n    </div>\n  </body>\n</html>\n`
      })()
    : null

  const manifestItems = [
    `    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav" />`,
    `    <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml" />`,
    `    <item id="style" href="style.css" media-type="text/css" />`,
    ...(coverPage
      ? [`    <item id="cover-page" href="cover.xhtml" media-type="application/xhtml+xml" />`]
      : []),
    ...(catalogPage
      ? [`    <item id="catalog-page" href="catalog.xhtml" media-type="application/xhtml+xml" />`]
      : []),
    ...imageFiles.map(
      (img, i) =>
        `    <item id="${img.id}" href="${img.file}" media-type="${img.mime}"${coverFile === img.file ? ' properties="cover-image"' : ''} />`,
    ),
    ...chapterFiles.map((c) => `    <item id="${c.id}" href="${c.file}" media-type="application/xhtml+xml" />`),
  ].join('\n')
  const spineItems = [
    ...(coverPage ? [`    <itemref idref="cover-page" />`] : []),
    ...(catalogPage ? [`    <itemref idref="catalog-page" />`] : []),
    ...chapterFiles.map((c) => `    <itemref idref="${c.id}" />`),
  ].join('\n')
  const creator = (book.author ?? '').trim() || 'Atlas'
  const description = (book.synopsis ?? '').trim()
    ? `\n    <dc:description>${escapeXml((book.synopsis ?? '').trim())}</dc:description>`
    : ''
  const isbnIdentifier =
    book.isbn && isValidIsbn13(book.isbn)
      ? `\n    <dc:identifier id="isbn">urn:isbn:${book.isbn}</dc:identifier>`
      : ''
  const opf = `<?xml version="1.0" encoding="UTF-8"?>\n<package xmlns="http://www.idpf.org/2007/opf" unique-identifier="bookid" version="3.0">\n  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">\n    <dc:identifier id="bookid">${escapeXml(bookId)}</dc:identifier>${isbnIdentifier}\n    <dc:title>${escapeXml(book.title)}</dc:title>\n    <dc:language>${locale}</dc:language>\n    <dc:creator>${escapeXml(creator)}</dc:creator>\n    <dc:subject>${escapeXml(opts.worldName)}</dc:subject>${description}\n    <meta property="dcterms:modified">${modified}</meta>\n  </metadata>\n  <manifest>\n${manifestItems}\n  </manifest>\n  <spine toc="ncx">\n${spineItems}\n  </spine>\n</package>\n`

  const navItems = [
    ...(catalogPage
      ? [`      <li><a href="catalog.xhtml">${escapeXml(pdfText(locale, 'pdf.book.catalog'))}</a></li>`]
      : []),
    ...chapterFiles.map((c) => `      <li><a href="${c.file}">${escapeXml(c.title)}</a></li>`),
  ].join('\n')
  const nav = `<?xml version="1.0" encoding="utf-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="${locale}" lang="${locale}">\n  <head>\n    <title>${escapeXml(pdfText(locale, 'pdf.book.toc'))} — ${escapeXml(book.title)}</title>\n    <link rel="stylesheet" type="text/css" href="style.css" />\n  </head>\n  <body>\n    <nav epub:type="toc" id="toc">\n      <h1>${escapeXml(pdfText(locale, 'pdf.book.toc'))}</h1>\n      <ol>\n${navItems}\n      </ol>\n    </nav>\n  </body>\n</html>\n`

  const ncxOffset = catalogPage ? 1 : 0
  const ncxPoints = [
    ...(catalogPage
      ? [
          `    <navPoint id="np-catalog" playOrder="1">\n      <navLabel><text>${escapeXml(pdfText(locale, 'pdf.book.catalog'))}</text></navLabel>\n      <content src="catalog.xhtml" />\n    </navPoint>`,
        ]
      : []),
    ...chapterFiles.map(
      (c, i) => `    <navPoint id="np${i + 1}" playOrder="${i + 1 + ncxOffset}">\n      <navLabel><text>${escapeXml(c.title)}</text></navLabel>\n      <content src="${c.file}" />\n    </navPoint>`,
    ),
  ].join('\n')
  const ncx = `<?xml version="1.0" encoding="UTF-8"?>\n<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">\n  <head>\n    <meta name="dtb:uid" content="${escapeXml(bookId)}" />\n    <meta name="dtb:depth" content="1" />\n    <meta name="dtb:totalPageCount" content="0" />\n    <meta name="dtb:maxPageNumber" content="0" />\n  </head>\n  <docTitle><text>${escapeXml(book.title)}</text></docTitle>\n  <navMap>\n${ncxPoints}\n  </navMap>\n</ncx>\n`

  const fontCss =
    normalizeBookDesign(book.design).fontFamily === 'sans'
      ? 'Helvetica, Arial, sans-serif'
      : normalizeBookDesign(book.design).fontFamily === 'mono'
        ? 'Courier, monospace'
        : 'Georgia, serif'
  const css = `body { font-family: ${fontCss}; line-height: ${normalizeBookDesign(book.design).lineHeight}; margin: 5%; }\nh1 { font-size: 1.6em; margin-bottom: 1em; }\np { margin: 0 0 0.9em 0; text-align: ${normalizeBookDesign(book.design).align === 'justify' ? 'justify' : 'left'}; }\n.scene-break { text-align: center; }\nfigure { margin: 0.5em 0 1em 0; }\nfigure img { width: 100%; }\nfigcaption { font-size: 0.85em; font-style: italic; text-align: center; color: #555; }\n.figure-left { float: left; margin-right: 1em; }\n.figure-right { float: right; margin-left: 1em; }\n.figure-center { margin-left: auto; margin-right: auto; }\n.cover-page { margin: 0; text-align: center; }\n.cover-page img { max-width: 100%; }\nnav ol { list-style: none; padding: 0; }\nnav li { margin: 0.4em 0; }\n.catalog-cip { font-size: 0.85em; font-style: italic; margin-bottom: 0.4em; }\n.catalog-box { border: 1px solid #333; padding: 1em 1.2em; max-width: 32em; }\n.catalog-line { margin: 0; text-align: left; font-size: 0.95em; }\n.catalog-indent { margin-left: 2em; text-indent: -1em; }\n`

  return createZipBuffer([
    { name: 'mimetype', data: Buffer.from('application/epub+zip', 'utf-8'), store: true },
    { name: 'META-INF/container.xml', data: Buffer.from(containerXml, 'utf-8') },
    { name: 'OEBPS/content.opf', data: Buffer.from(opf, 'utf-8') },
    { name: 'OEBPS/toc.ncx', data: Buffer.from(ncx, 'utf-8') },
    { name: 'OEBPS/nav.xhtml', data: Buffer.from(nav, 'utf-8') },
    { name: 'OEBPS/style.css', data: Buffer.from(css, 'utf-8') },
    ...(coverPage ? [{ name: 'OEBPS/cover.xhtml', data: Buffer.from(coverPage, 'utf-8') }] : []),
    ...(catalogPage ? [{ name: 'OEBPS/catalog.xhtml', data: Buffer.from(catalogPage, 'utf-8') }] : []),
    ...imageFiles.map((img) => ({ name: `OEBPS/${img.file}`, data: Buffer.from(img.bytes) })),
    ...chapterFiles.map((c) => ({ name: `OEBPS/${c.file}`, data: Buffer.from(c.xhtml, 'utf-8') })),
  ])
}

/* ---------------- wiki em PDF ("bíblia do mundo") ---------------- */

export interface WikiArticleInput {
  title: string
  typeName: string
  properties: { label: string; value: string }[]
  /** Blocos próprios da caixa da Wiki (0.6.29), já como rótulo/valor. */
  blocks?: { label: string; value: string }[]
  paragraphs: string[]
  tags: string[]
}

export interface WikiArticleSection {
  typeName: string
  articles: WikiArticleInput[]
}

/** Agrupa os artigos por tipo, na ordem em que chegam (o sumário usa isto). */
export function groupWikiArticles(articles: WikiArticleInput[]): WikiArticleSection[] {
  const sections: WikiArticleSection[] = []
  for (const article of articles) {
    const last = sections[sections.length - 1]
    if (last && last.typeName === article.typeName) last.articles.push(article)
    else sections.push({ typeName: article.typeName, articles: [article] })
  }
  return sections
}

/** Texto puro do card, com as menções resolvidas para o nome (sem o @). */
export function cardPlainTextResolved(content: unknown): string[] {
  const doc = asDoc(content as Parameters<typeof asDoc>[0])
  const children: TiptapNode[] = doc.content ?? []
  // O parágrafo final só de tags não entra no texto (as tags vão separadas).
  const last = children[children.length - 1]
  const tagsOnly =
    last?.type === 'paragraph' && (last.content ?? []).length > 0 && (last.content ?? []).every((n) => n.type === 'tagMention')
  const paragraphs = tagsOnly ? children.slice(0, -1) : children
  const out: string[] = []
  for (const p of paragraphs) {
    if (p.type !== 'paragraph') continue
    out.push(
      (p.content ?? [])
        .map((n) => {
          if (n.type === 'text') return n.text ?? ''
          if (n.type === 'mention') return String(n.attrs?.label ?? '')
          if (n.type === 'tagMention') return `#${String(n.attrs?.label ?? '')}`
          return ''
        })
        .join(''),
    )
  }
  while (out.length > 1 && out[out.length - 1] === '') out.pop()
  return out
}

/** Valor de propriedade de card como texto legível (como a wiki mostra). Em inglês (0.6.7), a data de fantasia vira "day 15 of month 3, year 320". */
export function formatPropertyValue(value: unknown, locale: Locale = 'pt-BR'): string {
  if (value === null || value === undefined || value === '') return '—'
  if (Array.isArray(value)) return value.map((v) => String(v)).join(', ')
  if (isFantasyDateValue(value)) {
    if (locale === 'en') {
      const year = typeof value.year === 'number' ? `, year ${value.year}` : ''
      return `day ${value.day} of month ${value.month + 1}${year}`
    }
    const year = typeof value.year === 'number' ? `, ano ${value.year}` : ''
    return `dia ${value.day} do mês ${value.month + 1}${year}`
  }
  return String(value)
}

export function wikiArticleInput(
  card: { title: string; content: unknown; properties: Record<string, unknown> },
  typeName: string,
  typeSchema: { key: string; label: string }[],
  locale: Locale = 'pt-BR',
  blocks: { label: string; value: string }[] = [],
): WikiArticleInput {
  return {
    title: card.title,
    typeName,
    properties: typeSchema.map((field) => ({ label: field.label, value: formatPropertyValue(card.properties[field.key], locale) })),
    // Bloco de imagem não tem valor em texto — fica fora do PDF (a
    // imagem continua na página da Wiki dentro do app).
    blocks: blocks.filter((b) => b.value.trim() !== ''),
    paragraphs: cardPlainTextResolved(card.content),
    tags: extractTags(card.content as Parameters<typeof extractTags>[0]),
  }
}

/** Quantas linhas de sumário cabem numa página: a 1ª perde o título "Sumário". */
function tocPageCapacity(pageIdx: number): number {
  const usable = PAGE_H - MARGIN * 2
  const heading = pageIdx === 0 ? 22 + 16 : 0
  return Math.floor((usable - heading) / 16)
}

/** Quantas páginas o sumário precisa, dada a quantidade de linhas. */
export function wikiTocPageCount(entryCount: number): number {
  let remaining = entryCount
  let pages = 0
  while (remaining > 0) {
    remaining -= tocPageCapacity(pages)
    pages++
  }
  return Math.max(1, pages)
}

export async function buildWikiPdf(
  world: World,
  articles: WikiArticleInput[],
  opts?: { generatedAt?: Date; locale?: Locale },
): Promise<Uint8Array> {
  const locale = opts?.locale ?? 'pt-BR'
  const doc = await PDFDocument.create()
  doc.setTitle(`${pdfText(locale, 'pdf.wiki.title')} — ${world.name}`)
  doc.setAuthor('Atlas')
  doc.setSubject(world.name)
  doc.setKeywords(['Atlas', world.name, 'wiki'])
  const layout = await newLayout(doc)
  const sections = groupWikiArticles(articles)

  // Sumário: 1 linha por artigo + 1 por seção. O nº de páginas do sumário
  // é determinístico (título truncado numa linha), e as páginas dos
  // artigos são `tocPages + índice`, então dá para montar tudo num só
  // documento.
  const tocEntryCount = sections.reduce((n, s) => n + 1 + s.articles.length, 0)
  const tocPages = wikiTocPageCount(tocEntryCount)

  // Capa.
  drawLines(layout, [pdfText(locale, 'pdf.wiki.title')], layout.bold, 26, 32, { centered: true, blankAfter: 6 })
  const nameLines = wrapText(world.name, layout.bold, 22, CONTENT_W)
  drawLines(layout, nameLines, layout.bold, 22, 28, { centered: true, blankAfter: 12 })
  if (world.description) {
    const descLines = wrapText(world.description, layout.italic, 12, CONTENT_W)
    drawLines(layout, descLines, layout.italic, 12, 16, { centered: true, color: GRAY, blankAfter: 12 })
  }
  const articlesText =
    articles.length === 1
      ? pdfText(locale, 'pdf.wiki.articles.one')
      : pdfText(locale, 'pdf.wiki.articles.other', { count: articles.length })
  drawLines(
    layout,
    [`${articlesText} · ${pdfText(locale, 'pdf.exportedBy', { date: formatExportDate(opts?.generatedAt, locale) })}`],
    layout.regular,
    10,
    14,
    { centered: true, color: GRAY },
  )

  // Páginas do sumário (reservadas): o conteúdo começa depois delas.
  const tocStartPages: PDFPage[] = []
  for (let i = 0; i < tocPages; i++) {
    newPage(layout)
    tocStartPages.push(layout.page)
  }
  // O conteúdo começa na página depois do sumário (a capa é a página 1);
  // o nº da página de cada artigo é o índice 0-based + 1.
  const articlePages = new Map<WikiArticleInput, number>()
  const tocEntries: { title: string; page: number; section: boolean }[] = []

  // Conteúdo: uma seção por tipo, um artigo após o outro.
  for (const section of sections) {
    tocEntries.push({ title: section.typeName, page: 0, section: true })
    newPage(layout)
    drawHeading(layout, section.typeName, 18, 12)
    for (const article of section.articles) {
      // Cada artigo começa numa página nova quando não cabe o título +
      // a primeira linha; artigos curtos seguem na mesma página.
      ensureSpace(layout, 60)
      const contentPageIndex = layout.doc.getPageCount() - 1
      articlePages.set(article, contentPageIndex + 1)
      tocEntries.push({ title: article.title, page: articlePages.get(article) ?? 0, section: false })
      drawHeading(layout, article.title, 15, 8)
      const infoRows = [...article.properties, ...(article.blocks ?? [])]
      if (infoRows.length > 0) {
        for (const prop of infoRows) {
          const line = `${prop.label}: ${prop.value}`
          const lines = wrapText(line, layout.regular, 10, CONTENT_W)
          drawLines(layout, lines, layout.regular, 10, 13, { color: GRAY })
        }
        layout.y -= 6
      }
      const paragraphs = article.paragraphs.length > 0 ? article.paragraphs : [pdfText(locale, 'pdf.wiki.noText')]
      for (const paragraph of paragraphs) drawParagraph(layout, paragraph)
      if (article.tags.length > 0) {
        const tagLine = article.tags.map((t) => `#${t}`).join('  ')
        const lines = wrapText(tagLine, layout.italic, 10, CONTENT_W)
        drawLines(layout, lines, layout.italic, 10, 13, { color: GRAY, blankAfter: 10 })
      } else {
        layout.y -= 10
      }
    }
  }
  if (articles.length === 0) {
    newPage(layout)
    drawLines(layout, [pdfText(locale, 'pdf.wiki.noCards')], layout.italic, BODY_SIZE, BODY_LEADING, { color: GRAY })
  }

  // Desenha o sumário nas páginas reservadas (agora com os nºs certos).
  let tocPageIdx = 0
  let tocY = PAGE_H - MARGIN
  const tocPage = tocStartPages[tocPageIdx]
  tocPage.drawText(pdfText(locale, 'pdf.wiki.toc'), { x: MARGIN, y: tocY - 22, font: layout.bold, size: 20, color: DARK })
  tocY -= 22 + 16
  let lineCount = 0
  const tocLine = (entry: { title: string; page: number; section: boolean }): void => {
    if (lineCount >= tocPageCapacity(tocPageIdx)) {
      tocPageIdx++
      tocY = PAGE_H - MARGIN
      lineCount = 0
    }
    const page = tocStartPages[tocPageIdx]
    const size = entry.section ? 12 : 11
    const font = entry.section ? layout.bold : layout.regular
    const label = entry.section ? entry.title : `  ${entry.title}`
    const pageText = entry.section ? '' : String(entry.page)
    const maxLabelWidth = CONTENT_W - (pageText ? layout.regular.widthOfTextAtSize(pageText, 11) + 12 : 0)
    let shown = sanitizeWinAnsi(label)
    while (shown.length > 1 && font.widthOfTextAtSize(shown, size) > maxLabelWidth) shown = shown.slice(0, -1)
    if (shown !== label) shown = `${shown.trimEnd()}…`
    page.drawText(shown, { x: MARGIN, y: tocY - size, font, size, color: DARK })
    if (pageText) {
      page.drawText(pageText, { x: PAGE_W - MARGIN - layout.regular.widthOfTextAtSize(pageText, 11), y: tocY - size, font: layout.regular, size: 11, color: GRAY })
    }
    tocY -= 16
    lineCount++
  }
  for (const entry of tocEntries) tocLine(entry)

  addFooters(layout, locale)
  return doc.save()
}

/* ---------------- livro diagramado (0.6.17) ---------------- */

const FONT_SETS: Record<BookFontFamily, { regular: StandardFonts; bold: StandardFonts; italic: StandardFonts; boldItalic: StandardFonts }> = {
  serif: {
    regular: StandardFonts.TimesRoman,
    bold: StandardFonts.TimesRomanBold,
    italic: StandardFonts.TimesRomanItalic,
    boldItalic: StandardFonts.TimesRomanBoldItalic,
  },
  sans: {
    regular: StandardFonts.Helvetica,
    bold: StandardFonts.HelveticaBold,
    italic: StandardFonts.HelveticaOblique,
    boldItalic: StandardFonts.HelveticaBoldOblique,
  },
  mono: {
    regular: StandardFonts.Courier,
    bold: StandardFonts.CourierBold,
    italic: StandardFonts.CourierOblique,
    boldItalic: StandardFonts.CourierBoldOblique,
  },
}

interface EmbeddedFonts {
  measure: TextMeasurer
  fontFor: (family: BookFontFamily, bold: boolean, italic: boolean) => PDFFont
}

async function embedBookFonts(doc: PDFDocument): Promise<EmbeddedFonts> {
  const cache = new Map<string, PDFFont>()
  for (const [family, set] of Object.entries(FONT_SETS)) {
    cache.set(`${family}:regular`, await doc.embedFont(set.regular))
    cache.set(`${family}:bold`, await doc.embedFont(set.bold))
    cache.set(`${family}:italic`, await doc.embedFont(set.italic))
    cache.set(`${family}:boldItalic`, await doc.embedFont(set.boldItalic))
  }
  const fontFor = (family: BookFontFamily, bold: boolean, italic: boolean): PDFFont =>
    cache.get(`${family}:${bold && italic ? 'boldItalic' : bold ? 'bold' : italic ? 'italic' : 'regular'}`)!
  return {
    fontFor,
    measure: (text, sizePt, family, bold, italic) =>
      fontFor(family, bold, italic).widthOfTextAtSize(sanitizeWinAnsi(text), sizePt) / PT_PER_MM,
  }
}

/** Measurer solto (sem documento) para a prévia conferir medidas. */
export async function createBookMeasurer(): Promise<TextMeasurer> {
  const doc = await PDFDocument.create()
  const { measure } = await embedBookFonts(doc)
  return measure
}

function hexToRgb(hex: string): ReturnType<typeof rgb> {
  const n = parseInt(hex.slice(1), 16)
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255)
}

function drawPlacedLine(
  page: PDFPage,
  line: PlacedLine,
  pageHeightMm: number,
  fonts: EmbeddedFonts,
  color = DARK,
): void {
  const font = fonts.fontFor(line.family, line.bold, line.italic)
  const y = (pageHeightMm - line.baselineYMm) * PT_PER_MM
  if (line.wordSpacingMm > 0) {
    // Justificado: palavra a palavra, com o espaço extra calculado.
    let x = line.xMm * PT_PER_MM
    const words = line.text.split(' ')
    words.forEach((word, i) => {
      page.drawText(word, { x, y, font, size: line.sizePt, color })
      x += font.widthOfTextAtSize(word, line.sizePt)
      if (i < words.length - 1) {
        x += font.widthOfTextAtSize(' ', line.sizePt) + line.wordSpacingMm * PT_PER_MM
      }
    })
  } else {
    page.drawText(line.text, { x: line.xMm * PT_PER_MM, y, font, size: line.sizePt, color })
  }
}

async function embedImageSafe(doc: PDFDocument, image: BookCoverImage): Promise<PDFImage | null> {
  try {
    // Cópia limpa: Buffer de fs pode vir com byteOffset e o pdf-lib
    // lê do início do ArrayBuffer ("SOI not found in JPEG").
    const bytes = new Uint8Array(image.bytes)
    return image.mime === 'image/png' ? await doc.embedPng(bytes) : await doc.embedJpg(bytes)
  } catch {
    return null
  }
}

export interface DesignedBookInput {
  imagesByChapter: Record<string, ChapterImage[]>
  /** Bytes das imagens por id de mídia (jpg/png; quem chama converte). */
  mediaBytes: Record<string, BookCoverImage>
  locale?: Locale
}

/**
 * PDF do miolo diagramado: página de título, sumário, capítulos com
 * abertura, imagens livres com texto contornando, cabeçalho e número
 * de página — exatamente a prévia da tela de diagramação.
 */
export async function buildDesignedBookPdf(
  book: Book,
  chapters: Chapter[],
  opts: DesignedBookInput & { worldName: string },
): Promise<{ bytes: Uint8Array; pageCount: number }> {
  const locale = opts.locale ?? 'pt-BR'
  const doc = await PDFDocument.create()
  doc.setTitle(book.title)
  if (book.author) doc.setAuthor(book.author)
  doc.setSubject(opts.worldName)
  doc.setKeywords(['Atlas', opts.worldName, pdfText(locale, 'pdf.book.keyword')])
  const fonts = await embedBookFonts(doc)
  const ordered = [...chapters].sort((a, b) => a.position - b.position || a.createdAt - b.createdAt)
  const layout = layoutBook({
    title: book.title,
    author: book.author,
    chapters: ordered,
    imagesByChapter: opts.imagesByChapter,
    design: normalizeBookDesign(book.design),
    labels: {
      toc: pdfText(locale, 'pdf.book.toc'),
      chapter: pdfText(locale, 'pdf.book.chapter'),
      catalog: pdfText(locale, 'pdf.book.catalogCip'),
    },
    measure: fonts.measure,
    catalog: book.catalog ? { data: book.catalog, isbn: book.isbn ?? '' } : null,
  })
  const embedded = new Map<string, PDFImage | null>()
  for (const [mediaId, image] of Object.entries(opts.mediaBytes)) {
    embedded.set(mediaId, await embedImageSafe(doc, image))
  }
  for (const bookPage of layout.pages) {
    const page = doc.addPage([bookPage.widthMm * PT_PER_MM, bookPage.heightMm * PT_PER_MM])
    for (const image of bookPage.images) {
      const pdfImage = embedded.get(image.mediaId)
      if (pdfImage) {
        page.drawImage(pdfImage, {
          x: image.xMm * PT_PER_MM,
          y: (bookPage.heightMm - image.yMm - image.heightMm) * PT_PER_MM,
          width: image.widthMm * PT_PER_MM,
          height: image.heightMm * PT_PER_MM,
        })
      } else {
        // Imagem ilegível não derruba a exportação: moldura no lugar.
        page.drawRectangle({
          x: image.xMm * PT_PER_MM,
          y: (bookPage.heightMm - image.yMm - image.heightMm) * PT_PER_MM,
          width: image.widthMm * PT_PER_MM,
          height: image.heightMm * PT_PER_MM,
          borderColor: GRAY,
          borderWidth: 0.7,
        })
      }
      for (const caption of image.captionLines) {
        drawPlacedLine(page, caption, bookPage.heightMm, fonts, GRAY)
      }
    }
    for (const box of bookPage.boxes) {
      page.drawRectangle({
        x: box.xMm * PT_PER_MM,
        y: (bookPage.heightMm - box.yMm - box.heightMm) * PT_PER_MM,
        width: box.widthMm * PT_PER_MM,
        height: box.heightMm * PT_PER_MM,
        borderColor: DARK,
        borderWidth: 0.8,
      })
    }
    for (const line of bookPage.lines) drawPlacedLine(page, line, bookPage.heightMm, fonts)
    const bleedYMm =
      normalizeBookDesign(book.design).kdp.enabled && normalizeBookDesign(book.design).kdp.bleed ? KDP_BLEED_MM : 0
    if (bookPage.header) {
      const size = 9
      const widthMm = fonts.measure(bookPage.header, size, normalizeBookDesign(book.design).fontFamily, false, true)
      drawPlacedLine(
        page,
        {
          text: bookPage.header,
          xMm: bookPage.centerXMm - widthMm / 2,
          baselineYMm: bleedYMm + normalizeBookDesign(book.design).marginsMm.top * 0.55,
          sizePt: size,
          family: normalizeBookDesign(book.design).fontFamily,
          bold: false,
          italic: true,
          widthMm,
          wordSpacingMm: 0,
        },
        bookPage.heightMm,
        fonts,
        GRAY,
      )
    }
    if (bookPage.folio !== null) {
      const size = 9.5
      const text = String(bookPage.folio)
      const widthMm = fonts.measure(text, size, normalizeBookDesign(book.design).fontFamily, false, false)
      drawPlacedLine(
        page,
        {
          text,
          xMm: bookPage.centerXMm - widthMm / 2,
          baselineYMm: bookPage.heightMm - bleedYMm - normalizeBookDesign(book.design).marginsMm.bottom * 0.5,
          sizePt: size,
          family: normalizeBookDesign(book.design).fontFamily,
          bold: false,
          italic: false,
          widthMm,
          wordSpacingMm: 0,
        },
        bookPage.heightMm,
        fonts,
        GRAY,
      )
    }
  }
  return { bytes: await doc.save(), pageCount: layout.pageCount }
}

/**
 * Desenha o código de barras EAN-13 do ISBN dentro da caixinha
 * (vetorial, sem fonte externa): "ISBN 978…" em cima, barras com as
 * guardas descendo um pouco mais e os dígitos legíveis embaixo —
 * o primeiro à esquerda das barras, como no código impresso.
 * Coordenadas em mm a partir do topo do arquivo da capa.
 */
function drawEan13Pdf(
  page: PDFPage,
  box: { xMm: number; yMm: number; widthMm: number; heightMm: number },
  isbn: string,
  pageHeightMm: number,
  fonts: EmbeddedFonts,
): void {
  const font = fonts.fontFor('sans', false, false)
  const black = rgb(0, 0, 0)
  const padMm = 2
  const labelSize = 7.5
  const label = formatIsbn(isbn)
  page.drawText(label, {
    x: (box.xMm + box.widthMm / 2) * PT_PER_MM - font.widthOfTextAtSize(label, labelSize) / 2,
    y: (pageHeightMm - box.yMm - padMm - labelSize * (25.4 / 72)) * PT_PER_MM,
    font,
    size: labelSize,
    color: black,
  })
  const digitSpaceMm = 4
  const barsX = box.xMm + padMm + digitSpaceMm
  const barsWidthMm = box.widthMm - padMm * 2 - digitSpaceMm
  const moduleMm = barsWidthMm / 95
  const barsTopMm = box.yMm + padMm + 4
  const digitsHeightMm = 4.2
  const barsHeightMm = box.heightMm - padMm * 2 - 4 - digitsHeightMm
  for (const bar of ean13Bars(isbn)) {
    const heightMm = barsHeightMm + (bar.guard ? 1.8 : 0)
    page.drawRectangle({
      x: (barsX + bar.xModules * moduleMm) * PT_PER_MM,
      y: (pageHeightMm - barsTopMm - heightMm) * PT_PER_MM,
      width: bar.widthModules * moduleMm * PT_PER_MM,
      height: heightMm * PT_PER_MM,
      color: black,
    })
  }
  const digitSize = 8
  const digitBaselineMm = box.yMm + box.heightMm - padMm
  const drawDigits = (text: string, centerXMm: number) => {
    page.drawText(text, {
      x: centerXMm * PT_PER_MM - font.widthOfTextAtSize(text, digitSize) / 2,
      y: (pageHeightMm - digitBaselineMm) * PT_PER_MM,
      font,
      size: digitSize,
      color: black,
    })
  }
  // Primeiro dígito à esquerda; os dois grupos de seis sob as barras.
  drawDigits(isbn[0], box.xMm + padMm + digitSpaceMm / 2)
  drawDigits(isbn.slice(1, 7), barsX + (3 + 21) * moduleMm)
  drawDigits(isbn.slice(7), barsX + (50 + 21) * moduleMm)
}

/**
 * PDF da capa aberta para a gráfica: contracapa + lombada + capa
 * (+ orelhas), com sangria e marcas de corte nas medidas reais.
 * `pageCount` é o nº de páginas do miolo diagramado (lombada).
 */
export async function buildCoverPdf(
  book: Book,
  opts: { pageCount: number; coverImage?: BookCoverImage; backImage?: BookCoverImage; locale?: Locale },
): Promise<{ bytes: Uint8Array; widthMm: number; heightMm: number; spineMm: number }> {
  const doc = await PDFDocument.create()
  doc.setTitle(`${book.title} — capa`)
  if (book.author) doc.setAuthor(book.author)
  const fonts = await embedBookFonts(doc)
  const design = normalizeBookDesign(book.design)
  const layout = coverLayout(
    design,
    opts.pageCount,
    { title: book.title, author: book.author ?? '', synopsis: book.synopsis ?? '', isbn: book.isbn ?? '' },
    fonts.measure,
  )
  const page = doc.addPage([layout.widthMm * PT_PER_MM, layout.heightMm * PT_PER_MM])
  const H = layout.heightMm
  const bg = hexToRgb(design.cover.bgColor)
  const ink = hexToRgb(design.cover.textColor)
  page.drawRectangle({ x: 0, y: 0, width: layout.widthMm * PT_PER_MM, height: H * PT_PER_MM, color: bg })

  const drawArt = async (image: BookCoverImage | undefined, rect: typeof layout.frontArt) => {
    if (!image) return
    const pdfImage = await embedImageSafe(doc, image)
    if (!pdfImage) return
    // "Cover fit": preenche o painel e corta o excesso (clip).
    const scale = Math.max(rect.widthMm / pdfImage.width, rect.heightMm / pdfImage.height)
    const w = pdfImage.width * scale
    const h = pdfImage.height * scale
    const x = rect.xMm + (rect.widthMm - w) / 2
    const yTop = rect.yMm + (rect.heightMm - h) / 2
    page.pushOperators(
      pushGraphicsState(),
      moveTo(rect.xMm * PT_PER_MM, (H - rect.yMm - rect.heightMm) * PT_PER_MM),
      lineTo((rect.xMm + rect.widthMm) * PT_PER_MM, (H - rect.yMm - rect.heightMm) * PT_PER_MM),
      lineTo((rect.xMm + rect.widthMm) * PT_PER_MM, (H - rect.yMm) * PT_PER_MM),
      lineTo(rect.xMm * PT_PER_MM, (H - rect.yMm) * PT_PER_MM),
      closePath(),
      clip(),
      endPath(),
    )
    page.drawImage(pdfImage, {
      x: x * PT_PER_MM,
      y: (H - yTop - h) * PT_PER_MM,
      width: w * PT_PER_MM,
      height: h * PT_PER_MM,
    })
    page.pushOperators(popGraphicsState())
  }
  await drawArt(opts.backImage, layout.backArt)
  await drawArt(opts.coverImage, layout.frontArt)
  // Lombada e orelhas por cima da arte (fundo da capa), para a arte da
  // capa não invadir a lombada quando há orelha/sangria.
  for (const panel of layout.panels) {
    if (panel.kind === 'spine' || panel.kind.startsWith('flap')) {
      page.drawRectangle({
        x: panel.xMm * PT_PER_MM,
        y: 0,
        width: panel.widthMm * PT_PER_MM,
        height: H * PT_PER_MM,
        color: bg,
      })
    }
  }

  for (const text of layout.texts) {
    const font = fonts.fontFor(design.fontFamily, text.bold, text.italic)
    const clean = sanitizeWinAnsi(text.text)
    const widthPt = font.widthOfTextAtSize(clean, text.sizePt)
    if (text.rotated) {
      // Lombada: texto girado -90° (lê de baixo para cima).
      page.drawText(clean, {
        x: text.centerXMm * PT_PER_MM + text.sizePt * 0.35,
        y: (H - text.baselineYMm) * PT_PER_MM - widthPt / 2,
        font,
        size: text.sizePt,
        color: ink,
        rotate: degrees(90),
      })
    } else {
      page.drawText(clean, {
        x: text.centerXMm * PT_PER_MM - widthPt / 2,
        y: (H - text.baselineYMm) * PT_PER_MM,
        font,
        size: text.sizePt,
        color: ink,
      })
    }
  }

  if (layout.barcode) {
    const b = layout.barcode
    page.drawRectangle({
      x: b.xMm * PT_PER_MM,
      y: (H - b.yMm - b.heightMm) * PT_PER_MM,
      width: b.widthMm * PT_PER_MM,
      height: b.heightMm * PT_PER_MM,
      color: rgb(1, 1, 1),
    })
    if (b.isbn) {
      drawEan13Pdf(page, b, b.isbn, H, fonts)
    } else {
      const label = 'ISBN'
      const font = fonts.fontFor('sans', false, false)
      page.drawText(label, {
        x: (b.xMm + b.widthMm / 2) * PT_PER_MM - font.widthOfTextAtSize(label, 9) / 2,
        y: (H - b.yMm - b.heightMm / 2) * PT_PER_MM - 3,
        font,
        size: 9,
        color: rgb(0.2, 0.2, 0.2),
      })
    }
  }

  // Marcas de corte: linhas finas nos cantos do corte (fora da sangria
  // quando há sangria; nas bordas do arquivo quando não há).
  const bleed = layout.bleedMm
  const markLen = Math.min(6, Math.max(2, bleed + 2))
  const cutsX = [bleed, layout.widthMm - bleed]
  const cutsY = [bleed, layout.heightMm - bleed]
  const mark = (x1: number, y1: number, x2: number, y2: number) =>
    page.drawLine({
      start: { x: x1 * PT_PER_MM, y: (H - y1) * PT_PER_MM },
      end: { x: x2 * PT_PER_MM, y: (H - y2) * PT_PER_MM },
      thickness: 0.4,
      color: rgb(0.25, 0.25, 0.25),
    })
  for (const cx of cutsX) {
    mark(cx, 0, cx, markLen)
    mark(cx, layout.heightMm - markLen, cx, layout.heightMm)
  }
  for (const cy of cutsY) {
    mark(0, cy, markLen, cy)
    mark(layout.widthMm - markLen, cy, layout.widthMm, cy)
  }
  // Dobras da lombada/orelhas: linhas-guia tracejadas leves.
  for (const panel of layout.panels) {
    if (panel.xMm <= bleed) continue
    page.drawLine({
      start: { x: panel.xMm * PT_PER_MM, y: 0 },
      end: { x: panel.xMm * PT_PER_MM, y: H * PT_PER_MM },
      thickness: 0.35,
      color: rgb(0.55, 0.55, 0.55),
      dashArray: [3, 3],
    })
  }

  return { bytes: await doc.save(), widthMm: layout.widthMm, heightMm: layout.heightMm, spineMm: layout.spineMm }
}
