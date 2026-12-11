import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib'
import type { Book, Chapter, World } from '../types'
import type { Locale } from '../locales'
import { enExports, ptExports } from '../locales/exports'
import { asDoc, extractTags, type TiptapNode } from './content'
import { isFantasyDateValue } from './calendar'
import { createZipBuffer } from './zip'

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

/** Caracteres fora do Latin-1 que o WinAnsi aceita (aspas, travessão…). */
const WINANSI_EXTRA = new Set([
  0x20ac, 0x2013, 0x2014, 0x2018, 0x2019, 0x201a, 0x201c, 0x201d, 0x201e, 0x2020, 0x2021, 0x2022, 0x2026, 0x2030, 0x2039, 0x203a,
])

/** Tira o que a fonte padrão do PDF não consegue desenhar (emoji, CJK…). */
export function sanitizeWinAnsi(text: string): string {
  let out = ''
  for (const ch of text) {
    const cp = ch.codePointAt(0) ?? 0
    if (cp === 0x00a0) {
      out += ' '
      continue
    }
    if ((cp >= 0x20 && cp <= 0xff) || WINANSI_EXTRA.has(cp)) out += ch
  }
  return out
}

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
  const lines = wrapText(text, layout.regular, BODY_SIZE, CONTENT_W)
  drawLines(layout, lines, layout.regular, BODY_SIZE, BODY_LEADING, { blankAfter: 8 })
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
      const image = opts.coverImage.mime === 'image/png' ? await doc.embedPng(opts.coverImage.bytes) : await doc.embedJpg(opts.coverImage.bytes)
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

export function buildBookEpub(
  book: Book,
  chapters: Chapter[],
  opts: { worldName: string; generatedAt?: Date; locale?: Locale },
): Buffer {
  const locale = opts.locale ?? 'pt-BR'
  const items: EpubChapterInput[] =
    chapters.length > 0
      ? [...chapters].sort((a, b) => a.position - b.position || a.createdAt - b.createdAt)
      : [{ title: pdfText(locale, 'pdf.book.noChaptersEpub'), content: '' }]
  const modified = (opts.generatedAt ?? new Date()).toISOString().replace(/\.\d{3}Z$/, 'Z')
  const bookId = `atlas-livro-${book.id}`

  const chapterFiles = items.map((chapter, i) => {
    const file = `chapter-${i + 1}.xhtml`
    const paragraphs = splitParagraphs(chapter.content)
    const body = paragraphs.length > 0 ? paragraphs.map((p) => `    <p>${escapeXml(p)}</p>`).join('\n') : '    <p> </p>'
    const xhtml = `<?xml version="1.0" encoding="utf-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="${locale}" lang="${locale}">\n  <head>\n    <title>${escapeXml(chapter.title)}</title>\n    <link rel="stylesheet" type="text/css" href="style.css" />\n  </head>\n  <body>\n    <h1>${escapeXml(chapter.title)}</h1>\n${body}\n  </body>\n</html>\n`
    return { id: `ch${i + 1}`, file, title: chapter.title, xhtml }
  })

  const containerXml = `<?xml version="1.0" encoding="UTF-8"?>\n<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">\n  <rootfiles>\n    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml" />\n  </rootfiles>\n</container>\n`

  const manifestItems = [
    `    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav" />`,
    `    <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml" />`,
    `    <item id="style" href="style.css" media-type="text/css" />`,
    ...chapterFiles.map((c) => `    <item id="${c.id}" href="${c.file}" media-type="application/xhtml+xml" />`),
  ].join('\n')
  const spineItems = chapterFiles.map((c) => `    <itemref idref="${c.id}" />`).join('\n')
  const opf = `<?xml version="1.0" encoding="UTF-8"?>\n<package xmlns="http://www.idpf.org/2007/opf" unique-identifier="bookid" version="3.0">\n  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">\n    <dc:identifier id="bookid">${escapeXml(bookId)}</dc:identifier>\n    <dc:title>${escapeXml(book.title)}</dc:title>\n    <dc:language>${locale}</dc:language>\n    <dc:creator>Atlas</dc:creator>\n    <dc:subject>${escapeXml(opts.worldName)}</dc:subject>\n    <meta property="dcterms:modified">${modified}</meta>\n  </metadata>\n  <manifest>\n${manifestItems}\n  </manifest>\n  <spine toc="ncx">\n${spineItems}\n  </spine>\n</package>\n`

  const navItems = chapterFiles.map((c) => `      <li><a href="${c.file}">${escapeXml(c.title)}</a></li>`).join('\n')
  const nav = `<?xml version="1.0" encoding="utf-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="${locale}" lang="${locale}">\n  <head>\n    <title>${escapeXml(pdfText(locale, 'pdf.book.toc'))} — ${escapeXml(book.title)}</title>\n    <link rel="stylesheet" type="text/css" href="style.css" />\n  </head>\n  <body>\n    <nav epub:type="toc" id="toc">\n      <h1>${escapeXml(pdfText(locale, 'pdf.book.toc'))}</h1>\n      <ol>\n${navItems}\n      </ol>\n    </nav>\n  </body>\n</html>\n`

  const ncxPoints = chapterFiles
    .map(
      (c, i) => `    <navPoint id="np${i + 1}" playOrder="${i + 1}">\n      <navLabel><text>${escapeXml(c.title)}</text></navLabel>\n      <content src="${c.file}" />\n    </navPoint>`,
    )
    .join('\n')
  const ncx = `<?xml version="1.0" encoding="UTF-8"?>\n<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">\n  <head>\n    <meta name="dtb:uid" content="${escapeXml(bookId)}" />\n    <meta name="dtb:depth" content="1" />\n    <meta name="dtb:totalPageCount" content="0" />\n    <meta name="dtb:maxPageNumber" content="0" />\n  </head>\n  <docTitle><text>${escapeXml(book.title)}</text></docTitle>\n  <navMap>\n${ncxPoints}\n  </navMap>\n</ncx>\n`

  const css = `body { font-family: Georgia, serif; line-height: 1.6; margin: 5%; }\nh1 { font-size: 1.6em; margin-bottom: 1em; }\np { margin: 0 0 0.9em 0; text-align: justify; }\nnav ol { list-style: none; padding: 0; }\nnav li { margin: 0.4em 0; }\n`

  return createZipBuffer([
    { name: 'mimetype', data: Buffer.from('application/epub+zip', 'utf-8'), store: true },
    { name: 'META-INF/container.xml', data: Buffer.from(containerXml, 'utf-8') },
    { name: 'OEBPS/content.opf', data: Buffer.from(opf, 'utf-8') },
    { name: 'OEBPS/toc.ncx', data: Buffer.from(ncx, 'utf-8') },
    { name: 'OEBPS/nav.xhtml', data: Buffer.from(nav, 'utf-8') },
    { name: 'OEBPS/style.css', data: Buffer.from(css, 'utf-8') },
    ...chapterFiles.map((c) => ({ name: `OEBPS/${c.file}`, data: Buffer.from(c.xhtml, 'utf-8') })),
  ])
}

/* ---------------- wiki em PDF ("bíblia do mundo") ---------------- */

export interface WikiArticleInput {
  title: string
  typeName: string
  properties: { label: string; value: string }[]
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
): WikiArticleInput {
  return {
    title: card.title,
    typeName,
    properties: typeSchema.map((field) => ({ label: field.label, value: formatPropertyValue(card.properties[field.key], locale) })),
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
      if (article.properties.length > 0) {
        for (const prop of article.properties) {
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
