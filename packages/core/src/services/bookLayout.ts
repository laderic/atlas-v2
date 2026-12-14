import type { BookDesign, BookFontFamily, ChapterImage } from '../types'
import { BOOK_PAGE_SIZES, MM_PER_PT, wrapMeasured, type TextMeasurer } from './bookDesign'

/**
 * Motor de diagramação do livro (0.6.17): pagina o miolo de verdade —
 * página de título, sumário com nº de página, capítulos com abertura,
 * cabeçalho e número de página — e coloca as imagens livres na página
 * com o **texto contornando** (inclusive dos dois lados, quando a
 * imagem está no meio).
 *
 * Puro e sem pdf-lib: recebe um `TextMeasurer` (larguras das fontes
 * padrão do PDF). A prévia do renderer e o PDF exportado desenham a
 * partir do mesmo resultado, linha a linha — o que se vê é o que sai.
 *
 * Coordenadas em mm, origem no canto superior esquerdo da página;
 * linhas guardam a linha de base (baseline), como o PDF desenha.
 */

/** Caracteres fora do Latin-1 que o WinAnsi aceita (aspas, travessão…). */
const WINANSI_EXTRA = new Set([
  0x20ac, 0x2013, 0x2014, 0x2018, 0x2019, 0x201a, 0x201c, 0x201d, 0x201e, 0x2020, 0x2021, 0x2022, 0x2026, 0x2030, 0x2039, 0x203a,
])

/** Tira o que a fonte padrão do PDF não desenha (emoji, CJK…). */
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

export interface PlacedLine {
  text: string
  xMm: number
  baselineYMm: number
  sizePt: number
  family: BookFontFamily
  bold: boolean
  italic: boolean
  /** Largura natural do texto (sem o espaçamento de justificação). */
  widthMm: number
  /** Espaço extra entre palavras (justificado); 0 = alinhado à esquerda. */
  wordSpacingMm: number
}

export interface PlacedImage {
  id: string
  mediaId: string
  xMm: number
  yMm: number
  widthMm: number
  heightMm: number
  captionLines: PlacedLine[]
}

export type BookPageKind = 'title' | 'toc' | 'chapter'

export interface BookPage {
  kind: BookPageKind
  /** Índice físico no PDF (0 = primeira página). */
  physicalIndex: number
  chapterId: string | null
  chapterIndex: number | null
  /** Página dentro do capítulo (0 = abertura) — onde as imagens moram. */
  chapterPageIndex: number | null
  widthMm: number
  heightMm: number
  lines: PlacedLine[]
  images: PlacedImage[]
  header: string | null
  folio: number | null
}

export interface BookLayoutResult {
  pages: BookPage[]
  pageCount: number
  /** Página física (1-based) onde cada capítulo começa. */
  chapterStartPages: number[]
}

export interface LayoutChapterInput {
  id: string
  title: string
  content: string
}

const IMAGE_GUTTER_X_MM = 3.5
const IMAGE_GUTTER_Y_MM = 2
const MIN_SEGMENT_MM = 16
const CAPTION_SIZE_PT = 8.5

function splitParagraphs(text: string): string[] {
  return text
    .replace(/\r\n?/g, '\n')
    .split(/\n+/)
    .map((p) => p.trim())
    .filter((p) => p !== '')
}

interface Obstacle {
  x0: number
  x1: number
  y0: number
  y1: number
}

export function layoutBook(input: {
  title: string
  author: string
  chapters: LayoutChapterInput[]
  imagesByChapter: Record<string, ChapterImage[]>
  design: BookDesign
  labels: { toc: string; chapter: string }
  measure: TextMeasurer
}): BookLayoutResult {
  const { design, measure } = input
  const page = BOOK_PAGE_SIZES[design.pageSize]
  const family = design.fontFamily
  const bodySize = design.fontSizePt
  const leadingMm = bodySize * design.lineHeight * MM_PER_PT

  const marginsFor = (physicalIndex: number) => {
    // Página ímpar (1, 3, 5… no papel) é a da direita: lombada à esquerda.
    const recto = physicalIndex % 2 === 0
    return {
      left: recto ? design.marginsMm.inner : design.marginsMm.outer,
      right: recto ? design.marginsMm.outer : design.marginsMm.inner,
      top: design.marginsMm.top,
      bottom: design.marginsMm.bottom,
    }
  }

  const captionLinesFor = (image: ChapterImage): PlacedLine[] => {
    const caption = sanitizeWinAnsi(image.caption.trim())
    if (!caption) return []
    const wrapped = wrapMeasured(caption, image.widthMm, CAPTION_SIZE_PT, family, false, true, measure)
    return wrapped.map((line, i) => {
      const widthMm = measure(line, CAPTION_SIZE_PT, family, false, true)
      return {
        text: line,
        xMm: image.xMm + Math.max(0, (image.widthMm - widthMm) / 2),
        baselineYMm: image.yMm + image.heightMm + 3.2 + i * CAPTION_SIZE_PT * 1.3 * MM_PER_PT,
        sizePt: CAPTION_SIZE_PT,
        family,
        bold: false,
        italic: true,
        widthMm,
        wordSpacingMm: 0,
      }
    })
  }

  const placedImage = (image: ChapterImage): PlacedImage => ({
    id: image.id,
    mediaId: image.mediaId,
    xMm: image.xMm,
    yMm: image.yMm,
    widthMm: image.widthMm,
    heightMm: image.heightMm,
    captionLines: captionLinesFor(image),
  })

  const obstacleFor = (image: ChapterImage): Obstacle => {
    const captionH = captionLinesFor(image).length * CAPTION_SIZE_PT * 1.3 * MM_PER_PT
    return {
      x0: image.xMm - IMAGE_GUTTER_X_MM,
      x1: image.xMm + image.widthMm + IMAGE_GUTTER_X_MM,
      y0: image.yMm - IMAGE_GUTTER_Y_MM,
      y1: image.yMm + image.heightMm + (captionH > 0 ? captionH + 3.2 : 0) + IMAGE_GUTTER_Y_MM,
    }
  }

  /* -------- frente do livro: título + sumário -------- */
  const tocEntriesPerPage = (first: boolean): number => {
    const usable = page.heightMm - design.marginsMm.top - design.marginsMm.bottom
    const heading = first ? 22 : 0
    return Math.max(1, Math.floor((usable - heading) / (bodySize * 1.9 * MM_PER_PT)))
  }
  let tocPageCount = 0
  if (design.toc && input.chapters.length > 0) {
    let remaining = input.chapters.length
    let first = true
    while (remaining > 0) {
      remaining -= tocEntriesPerPage(first)
      tocPageCount++
      first = false
    }
  }
  const frontCount = (design.titlePage ? 1 : 0) + tocPageCount

  /* -------- capítulos (com imagens contornadas) -------- */
  const layoutChapters = (effectiveImages: Record<string, ChapterImage[]>) => {
    const pages: BookPage[] = []
    const chapterStartPages: number[] = []
    let physical = frontCount

    const newChapterPage = (chapter: LayoutChapterInput, chapterIndex: number, chapterPageIndex: number): BookPage => {
      const p: BookPage = {
        kind: 'chapter',
        physicalIndex: physical++,
        chapterId: chapter.id,
        chapterIndex,
        chapterPageIndex,
        widthMm: page.widthMm,
        heightMm: page.heightMm,
        lines: [],
        images: (effectiveImages[chapter.id] ?? [])
          .filter((img) => img.pageIndex === chapterPageIndex)
          .map(placedImage),
        header: null,
        folio: null,
      }
      pages.push(p)
      return p
    }

    input.chapters.forEach((chapter, chapterIndex) => {
      const chapterImages = effectiveImages[chapter.id] ?? []
      let chapterPageIndex = 0
      let current!: BookPage
      let y = 0
      const startFreshPage = () => {
        current = newChapterPage(chapter, chapterIndex, chapterPageIndex)
        y = marginsFor(current.physicalIndex).top
      }
      if (design.chapterStart === 'page' || chapterIndex === 0 || pages.length === 0) {
        startFreshPage()
      } else {
        // Contínuo: segue na última página, com respiro antes do título.
        current = pages[pages.length - 1]
        chapterPageIndex = current.chapterPageIndex ?? 0
        y = (current as BookPage & { _cursorY?: number })._cursorY ?? marginsFor(current.physicalIndex).top
        y += 8
        // Imagens desta página já estão nela; as do capítulo novo com
        // pageIndex 0 entram também (a página é compartilhada).
        for (const img of chapterImages.filter((i) => i.pageIndex === 0)) {
          if (!current.images.some((p) => p.id === img.id)) current.images.push(placedImage(img))
        }
      }
      chapterStartPages.push(current.physicalIndex + 1)

      const contentBottom = () => page.heightMm - marginsFor(current.physicalIndex).bottom
      const obstacles = (): Obstacle[] =>
        chapterImages
          .filter((img) => img.pageIndex === (current.chapterPageIndex ?? 0) || (design.chapterStart === 'continuous' && current.chapterId !== chapter.id && img.pageIndex === 0))
          .map(obstacleFor)
          .concat(
            // Imagens de outro capítulo na mesma página (contínuo) também contornam.
            current.images
              .filter((p) => !chapterImages.some((i) => i.id === p.id))
              .map((p) => obstacleFor({ ...p, chapterId: '', pageIndex: 0, caption: p.captionLines.map((l) => l.text).join(' '), createdAt: 0, updatedAt: 0 })),
          )

      const advancePage = () => {
        ;(current as BookPage & { _cursorY?: number })._cursorY = y
        chapterPageIndex = (current.chapterPageIndex ?? 0) + 1
        // No modo contínuo a página seguinte já é só deste capítulo.
        current = newChapterPage(chapter, chapterIndex, chapterPageIndex)
        y = marginsFor(current.physicalIndex).top
      }

      /* abertura do capítulo */
      const headingLines: { text: string; sizePt: number; bold: boolean; italic: boolean; spaceBeforeMm: number }[] = []
      if (design.chapterNumber) {
        headingLines.push({
          text: `${input.labels.chapter} ${chapterIndex + 1}`,
          sizePt: Math.max(10, bodySize),
          bold: false,
          italic: true,
          spaceBeforeMm: 0,
        })
      }
      const titleSize = design.chapterTitleSizePt
      const margins0 = marginsFor(current.physicalIndex)
      const titleWidth = page.widthMm - margins0.left - margins0.right
      for (const line of wrapMeasured(sanitizeWinAnsi(chapter.title), titleWidth, titleSize, family, true, false, measure)) {
        headingLines.push({ text: line, sizePt: titleSize, bold: true, italic: false, spaceBeforeMm: 2 })
      }
      if (design.ornament) {
        headingLines.push({ text: '· · ·', sizePt: bodySize + 2, bold: false, italic: false, spaceBeforeMm: 2 })
      }
      const headingHeight =
        headingLines.reduce((sum, l) => sum + l.spaceBeforeMm + l.sizePt * 1.3 * MM_PER_PT, 0) + 6
      if (design.chapterStart === 'page') y += 14
      if (y + headingHeight + leadingMm * 2 > contentBottom() && current.lines.length > 0) advancePage()
      for (const h of headingLines) {
        y += h.spaceBeforeMm
        const widthMm = measure(h.text, h.sizePt, family, h.bold, h.italic)
        const m = marginsFor(current.physicalIndex)
        current.lines.push({
          text: h.text,
          xMm: m.left + Math.max(0, (page.widthMm - m.left - m.right - widthMm) / 2),
          baselineYMm: y + h.sizePt * MM_PER_PT,
          sizePt: h.sizePt,
          family,
          bold: h.bold,
          italic: h.italic,
          widthMm,
          wordSpacingMm: 0,
        })
        y += h.sizePt * 1.3 * MM_PER_PT
      }
      y += 6

      /* corpo */
      const paragraphs = splitParagraphs(chapter.content)
      const flowParagraph = (raw: string, isFirst: boolean) => {
        const text = sanitizeWinAnsi(raw)
        if (text === '***' || text === '---' || text === '* * *') {
          if (y + leadingMm * 2 > contentBottom()) advancePage()
          y += leadingMm * 0.6
          const widthMm = measure('· · ·', bodySize + 1, family, false, false)
          const m = marginsFor(current.physicalIndex)
          current.lines.push({
            text: '· · ·',
            xMm: m.left + Math.max(0, (page.widthMm - m.left - m.right - widthMm) / 2),
            baselineYMm: y + bodySize * MM_PER_PT,
            sizePt: bodySize + 1,
            family,
            bold: false,
            italic: false,
            widthMm,
            wordSpacingMm: 0,
          })
          y += leadingMm * 1.6
          return
        }
        const words = text.split(/\s+/).filter(Boolean)
        let wi = 0
        let firstBand = true
        while (wi < words.length) {
          if (y + leadingMm > contentBottom()) {
            advancePage()
            continue
          }
          const m = marginsFor(current.physicalIndex)
          const contentLeft = m.left
          const contentRight = page.widthMm - m.right
          // Segmentos livres nesta faixa de linha (texto dos dois lados).
          let segments: { x0: number; x1: number }[] = [{ x0: contentLeft, x1: contentRight }]
          for (const ob of obstacles()) {
            if (y + leadingMm <= ob.y0 || y >= ob.y1) continue
            const next: { x0: number; x1: number }[] = []
            for (const seg of segments) {
              if (ob.x1 <= seg.x0 || ob.x0 >= seg.x1) {
                next.push(seg)
                continue
              }
              if (ob.x0 > seg.x0) next.push({ x0: seg.x0, x1: Math.min(ob.x0, seg.x1) })
              if (ob.x1 < seg.x1) next.push({ x0: Math.max(ob.x1, seg.x0), x1: seg.x1 })
            }
            segments = next
          }
          segments = segments.filter((s) => s.x1 - s.x0 >= MIN_SEGMENT_MM)
          if (segments.length === 0) {
            // Imagem cobre a largura toda nesta faixa: desce até passar dela.
            const blocking = obstacles().filter((ob) => y + leadingMm > ob.y0 && y < ob.y1)
            const jumpTo = Math.min(...blocking.map((ob) => ob.y1))
            y = Math.max(y + leadingMm, jumpTo)
            continue
          }
          if (firstBand && !isFirst && design.firstLineIndentMm > 0) {
            segments[0] = { x0: segments[0].x0 + design.firstLineIndentMm, x1: segments[0].x1 }
          }
          // Enche os segmentos da faixa, da esquerda para a direita.
          const fragments: { text: string; x0: number; segWidth: number; widthMm: number; words: number }[] = []
          for (const seg of segments) {
            if (wi >= words.length) break
            const segWidth = seg.x1 - seg.x0
            let lineWords: string[] = []
            while (wi < words.length) {
              const candidate = [...lineWords, words[wi]].join(' ')
              if (measure(candidate, bodySize, family, false, false) <= segWidth) {
                lineWords.push(words[wi])
                wi++
              } else {
                break
              }
            }
            if (lineWords.length === 0) {
              // Palavra maior que o segmento: quebra por caractere.
              const word = words[wi]
              let chunk = ''
              for (const ch of word) {
                if (measure(chunk + ch, bodySize, family, false, false) > segWidth && chunk) break
                chunk += ch
              }
              if (chunk === word) {
                lineWords = [word]
                wi++
              } else if (chunk) {
                lineWords = [chunk]
                words[wi] = word.slice(chunk.length)
              } else {
                continue
              }
            }
            const text2 = lineWords.join(' ')
            fragments.push({
              text: text2,
              x0: seg.x0,
              segWidth,
              widthMm: measure(text2, bodySize, family, false, false),
              words: lineWords.length,
            })
          }
          const paragraphEnds = wi >= words.length
          fragments.forEach((frag, fi) => {
            const isLastFragment = paragraphEnds && fi === fragments.length - 1
            let wordSpacingMm = 0
            if (design.align === 'justify' && !isLastFragment && frag.words > 1) {
              const extra = (frag.segWidth - frag.widthMm) / (frag.words - 1)
              if (extra > 0 && extra <= 2.4) wordSpacingMm = extra
            }
            current.lines.push({
              text: frag.text,
              xMm: frag.x0,
              baselineYMm: y + bodySize * MM_PER_PT,
              sizePt: bodySize,
              family,
              bold: false,
              italic: false,
              widthMm: frag.widthMm,
              wordSpacingMm,
            })
          })
          y += leadingMm
          firstBand = false
        }
        y += design.paragraphSpacingMm
      }
      paragraphs.forEach((p, i) => flowParagraph(p, i === 0))
      ;(current as BookPage & { _cursorY?: number })._cursorY = y
    })

    return { pages, chapterStartPages }
  }

  // Imagem além da última página do capítulo: prende na última e
  // repagina (o texto passa a contornar nela). Poucas voltas bastam.
  let effectiveImages: Record<string, ChapterImage[]> = {}
  for (const [chapterId, imgs] of Object.entries(input.imagesByChapter)) {
    effectiveImages[chapterId] = imgs.map((i) => ({ ...i }))
  }
  let chapterResult = layoutChapters(effectiveImages)
  for (let round = 0; round < 4; round++) {
    const lastPageByChapter = new Map<string, number>()
    for (const p of chapterResult.pages) {
      if (p.chapterId && p.chapterPageIndex !== null) {
        lastPageByChapter.set(p.chapterId, Math.max(lastPageByChapter.get(p.chapterId) ?? 0, p.chapterPageIndex))
      }
    }
    let changed = false
    for (const imgs of Object.values(effectiveImages)) {
      for (const img of imgs) {
        const last = lastPageByChapter.get(img.chapterId)
        if (last !== undefined && img.pageIndex > last) {
          img.pageIndex = last
          changed = true
        }
      }
    }
    if (!changed) break
    chapterResult = layoutChapters(effectiveImages)
  }

  /* -------- monta o livro inteiro -------- */
  const pages: BookPage[] = []
  if (design.titlePage) {
    const m = marginsFor(0)
    const lines: PlacedLine[] = []
    const titleSize = Math.min(34, design.chapterTitleSizePt + 10)
    const titleLines = wrapMeasured(sanitizeWinAnsi(input.title), page.widthMm - m.left - m.right, titleSize, family, true, false, measure)
    let y = page.heightMm * 0.3
    for (const line of titleLines) {
      const widthMm = measure(line, titleSize, family, true, false)
      lines.push({
        text: line,
        xMm: m.left + Math.max(0, (page.widthMm - m.left - m.right - widthMm) / 2),
        baselineYMm: y,
        sizePt: titleSize,
        family,
        bold: true,
        italic: false,
        widthMm,
        wordSpacingMm: 0,
      })
      y += titleSize * 1.3 * MM_PER_PT
    }
    if (design.ornament) {
      const widthMm = measure('· · ·', bodySize + 2, family, false, false)
      lines.push({
        text: '· · ·',
        xMm: m.left + Math.max(0, (page.widthMm - m.left - m.right - widthMm) / 2),
        baselineYMm: y + 6,
        sizePt: bodySize + 2,
        family,
        bold: false,
        italic: false,
        widthMm,
        wordSpacingMm: 0,
      })
      y += 12
    }
    if (input.author.trim()) {
      const widthMm = measure(sanitizeWinAnsi(input.author.trim()), bodySize + 3, family, false, false)
      lines.push({
        text: sanitizeWinAnsi(input.author.trim()),
        xMm: m.left + Math.max(0, (page.widthMm - m.left - m.right - widthMm) / 2),
        baselineYMm: y + 10,
        sizePt: bodySize + 3,
        family,
        bold: false,
        italic: false,
        widthMm,
        wordSpacingMm: 0,
      })
    }
    pages.push({
      kind: 'title',
      physicalIndex: 0,
      chapterId: null,
      chapterIndex: null,
      chapterPageIndex: null,
      widthMm: page.widthMm,
      heightMm: page.heightMm,
      lines,
      images: [],
      header: null,
      folio: null,
    })
  }

  if (tocPageCount > 0) {
    let entryIndex = 0
    for (let tocPage = 0; tocPage < tocPageCount; tocPage++) {
      const physicalIndex = (design.titlePage ? 1 : 0) + tocPage
      const m = marginsFor(physicalIndex)
      const lines: PlacedLine[] = []
      let y = m.top
      if (tocPage === 0) {
        const size = design.chapterTitleSizePt
        const widthMm = measure(input.labels.toc, size, family, true, false)
        lines.push({
          text: input.labels.toc,
          xMm: m.left + Math.max(0, (page.widthMm - m.left - m.right - widthMm) / 2),
          baselineYMm: y + size * MM_PER_PT,
          sizePt: size,
          family,
          bold: true,
          italic: false,
          widthMm,
          wordSpacingMm: 0,
        })
        y += 22
      }
      const capacity = tocEntriesPerPage(tocPage === 0)
      for (let i = 0; i < capacity && entryIndex < input.chapters.length; i++, entryIndex++) {
        const chapter = input.chapters[entryIndex]
        const pageNum = String(chapterResult.chapterStartPages[entryIndex] ?? '')
        const contentWidth = page.widthMm - m.left - m.right
        let title = sanitizeWinAnsi(chapter.title)
        const numWidth = measure(pageNum, bodySize, family, false, false)
        while (title.length > 1 && measure(`${title} …`, bodySize, family, false, false) > contentWidth - numWidth - 4) {
          title = title.slice(0, -1)
        }
        const titleWidth = measure(title, bodySize, family, false, false)
        const dotWidth = measure('.', bodySize, family, false, false)
        const dots = Math.max(2, Math.floor((contentWidth - titleWidth - numWidth - 4) / Math.max(dotWidth, 0.5)))
        const text = `${title} ${'.'.repeat(dots)} ${pageNum}`
        lines.push({
          text,
          xMm: m.left,
          baselineYMm: y + bodySize * MM_PER_PT,
          sizePt: bodySize,
          family,
          bold: false,
          italic: false,
          widthMm: measure(text, bodySize, family, false, false),
          wordSpacingMm: 0,
        })
        y += bodySize * 1.9 * MM_PER_PT
      }
      pages.push({
        kind: 'toc',
        physicalIndex,
        chapterId: null,
        chapterIndex: null,
        chapterPageIndex: null,
        widthMm: page.widthMm,
        heightMm: page.heightMm,
        lines,
        images: [],
        header: null,
        folio: null,
      })
    }
  }

  // Cabeçalho e número de página (fora das aberturas, como num livro).
  const chapterOpeningPhysical = new Set(chapterResult.chapterStartPages.map((n) => n - 1))
  for (const p of chapterResult.pages) {
    const isOpening = chapterOpeningPhysical.has(p.physicalIndex)
    if (design.pageNumbers && !isOpening) p.folio = p.physicalIndex + 1
    if (design.header && !isOpening && p.chapterIndex !== null) {
      p.header =
        p.physicalIndex % 2 === 0
          ? sanitizeWinAnsi(input.chapters[p.chapterIndex]?.title ?? '')
          : sanitizeWinAnsi(input.title)
    }
    delete (p as BookPage & { _cursorY?: number })._cursorY
    pages.push(p)
  }

  return { pages, pageCount: pages.length, chapterStartPages: chapterResult.chapterStartPages }
}
