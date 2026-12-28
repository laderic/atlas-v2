import type { BookCatalog, BookDesign, BookFontFamily, ChapterImage } from '../types'
import { MM_PER_PT, bookPageSizeMm, wrapMeasured, type TextMeasurer } from './bookDesign'
import { KDP_BLEED_MM, buildCatalogLines } from './bookEditorial'
import { HEADING_SCALE, SPAN_SCALE, headingLevelOfLine, headingPrefixLength, parseSpanRuns } from './textFormat'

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

export type BookPageKind = 'title' | 'catalog' | 'toc' | 'chapter'

/** Caixa desenhada na página (a moldura da ficha catalográfica). */
export interface PlacedBox {
  xMm: number
  yMm: number
  widthMm: number
  heightMm: number
}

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
  /** Caixas (moldura da ficha catalográfica). */
  boxes: PlacedBox[]
  header: string | null
  folio: number | null
  /** Centro horizontal da área de corte (cabeçalho/número), com sangria do KDP. */
  centerXMm: number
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
  labels: { toc: string; chapter: string; catalog?: string }
  measure: TextMeasurer
  /** Ficha catalográfica (0.6.50): entra após a página de título quando ligada. */
  catalog?: { data: BookCatalog; isbn: string } | null
}): BookLayoutResult {
  const { design, measure } = input
  const trim = bookPageSizeMm(design)
  // Sangria do miolo no molde KDP: a página do arquivo cresce 3,2 mm
  // na borda de fora e em cima/baixo (o que o KDP pede); o conteúdo
  // continua medido a partir do corte, deslocado pela sangria.
  const bleedMm = design.kdp.enabled && design.kdp.bleed ? KDP_BLEED_MM : 0
  const page = { widthMm: trim.widthMm + bleedMm, heightMm: trim.heightMm + bleedMm * 2 }
  const family = design.fontFamily
  const bodySize = design.fontSizePt
  const leadingMm = bodySize * design.lineHeight * MM_PER_PT

  /** Deslocamento do corte dentro da página do arquivo (sangria). */
  const offsetFor = (physicalIndex: number) => ({
    // Página da direita (recto): sangria à direita; verso: à esquerda.
    x: bleedMm > 0 && physicalIndex % 2 === 1 ? bleedMm : 0,
    y: bleedMm,
  })
  const centerXFor = (physicalIndex: number) => offsetFor(physicalIndex).x + trim.widthMm / 2

  const marginsFor = (physicalIndex: number) => {
    // Página ímpar (1, 3, 5… no papel) é a da direita: lombada à esquerda.
    const recto = physicalIndex % 2 === 0
    const off = offsetFor(physicalIndex)
    const left = off.x + (recto ? design.marginsMm.inner : design.marginsMm.outer)
    const contentRight = off.x + trim.widthMm - (recto ? design.marginsMm.outer : design.marginsMm.inner)
    return {
      left,
      right: page.widthMm - contentRight,
      top: off.y + design.marginsMm.top,
      bottom: off.y + design.marginsMm.bottom,
    }
  }

  const captionLinesFor = (image: ChapterImage, physicalIndex: number): PlacedLine[] => {
    const caption = sanitizeWinAnsi(image.caption.trim())
    if (!caption) return []
    const off = offsetFor(physicalIndex)
    const wrapped = wrapMeasured(caption, image.widthMm, CAPTION_SIZE_PT, family, false, true, measure)
    return wrapped.map((line, i) => {
      const widthMm = measure(line, CAPTION_SIZE_PT, family, false, true)
      return {
        text: line,
        xMm: off.x + image.xMm + Math.max(0, (image.widthMm - widthMm) / 2),
        baselineYMm: off.y + image.yMm + image.heightMm + 3.2 + i * CAPTION_SIZE_PT * 1.3 * MM_PER_PT,
        sizePt: CAPTION_SIZE_PT,
        family,
        bold: false,
        italic: true,
        widthMm,
        wordSpacingMm: 0,
      }
    })
  }

  const placedImage = (image: ChapterImage, physicalIndex: number): PlacedImage => {
    const off = offsetFor(physicalIndex)
    return {
      id: image.id,
      mediaId: image.mediaId,
      xMm: off.x + image.xMm,
      yMm: off.y + image.yMm,
      widthMm: image.widthMm,
      heightMm: image.heightMm,
      captionLines: captionLinesFor(image, physicalIndex),
    }
  }

  const obstacleFor = (image: ChapterImage, physicalIndex: number): Obstacle => {
    const off = offsetFor(physicalIndex)
    const captionH = captionLinesFor(image, physicalIndex).length * CAPTION_SIZE_PT * 1.3 * MM_PER_PT
    return {
      x0: off.x + image.xMm - IMAGE_GUTTER_X_MM,
      x1: off.x + image.xMm + image.widthMm + IMAGE_GUTTER_X_MM,
      y0: off.y + image.yMm - IMAGE_GUTTER_Y_MM,
      y1: off.y + image.yMm + image.heightMm + (captionH > 0 ? captionH + 3.2 : 0) + IMAGE_GUTTER_Y_MM,
    }
  }

  /** Obstáculo de uma imagem já colocada (coordenadas da página, com sangria). */
  const obstacleForPlaced = (placed: PlacedImage): Obstacle => {
    const captionH = placed.captionLines.length * CAPTION_SIZE_PT * 1.3 * MM_PER_PT
    return {
      x0: placed.xMm - IMAGE_GUTTER_X_MM,
      x1: placed.xMm + placed.widthMm + IMAGE_GUTTER_X_MM,
      y0: placed.yMm - IMAGE_GUTTER_Y_MM,
      y1: placed.yMm + placed.heightMm + (captionH > 0 ? captionH + 3.2 : 0) + IMAGE_GUTTER_Y_MM,
    }
  }

  /* -------- frente do livro: título + sumário -------- */
  const tocEntriesPerPage = (first: boolean): number => {
    const usable = trim.heightMm - design.marginsMm.top - design.marginsMm.bottom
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
  const catalogInBook = input.catalog?.data.includeInBook === true
  const frontCount = (design.titlePage ? 1 : 0) + (catalogInBook ? 1 : 0) + tocPageCount

  /* -------- capítulos (com imagens contornadas) -------- */
  const layoutChapters = (effectiveImages: Record<string, ChapterImage[]>) => {
    const pages: BookPage[] = []
    const chapterStartPages: number[] = []
    let physical = frontCount

    const newChapterPage = (chapter: LayoutChapterInput, chapterIndex: number, chapterPageIndex: number): BookPage => {
      const physicalIndex = physical++
      const p: BookPage = {
        kind: 'chapter',
        physicalIndex,
        chapterId: chapter.id,
        chapterIndex,
        chapterPageIndex,
        widthMm: page.widthMm,
        heightMm: page.heightMm,
        lines: [],
        images: (effectiveImages[chapter.id] ?? [])
          .filter((img) => img.pageIndex === chapterPageIndex)
          .map((img) => placedImage(img, physicalIndex)),
        boxes: [],
        header: null,
        folio: null,
        centerXMm: centerXFor(physicalIndex),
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
          if (!current.images.some((p) => p.id === img.id)) current.images.push(placedImage(img, current.physicalIndex))
        }
      }
      chapterStartPages.push(current.physicalIndex + 1)

      const contentBottom = () => page.heightMm - marginsFor(current.physicalIndex).bottom
      const obstacles = (): Obstacle[] =>
        chapterImages
          .filter((img) => img.pageIndex === (current.chapterPageIndex ?? 0) || (design.chapterStart === 'continuous' && current.chapterId !== chapter.id && img.pageIndex === 0))
          .map((img) => obstacleFor(img, current.physicalIndex))
          .concat(
            // Imagens de outro capítulo na mesma página (contínuo) também contornam.
            current.images
              .filter((p) => !chapterImages.some((i) => i.id === p.id))
              .map(obstacleForPlaced),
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
        // Palavras com o tamanho do trecho (1.0.30): {+grande+} sai
        // maior no livro, {-pequeno-} menor — os marcadores somem.
        // Título de verdade (1.0.31): linha com # sai maior e em
        // negrito, com respiro antes e depois.
        const heading = headingLevelOfLine(text)
        const headingBase = heading ? bodySize * HEADING_SCALE[heading] : bodySize
        if (heading && !isFirst) y += leadingMm * 0.9
        interface SizedWord { text: string; sizePt: number }
        const words: SizedWord[] = []
        for (const run of parseSpanRuns(text.slice(headingPrefixLength(text)))) {
          if (run.marker) continue
          const sizePt = run.size ? headingBase * SPAN_SCALE[run.size] : headingBase
          for (const word of run.text.split(/\s+/).filter(Boolean)) words.push({ text: word, sizePt })
        }
        const spaceMm = (sizePt: number) => measure(' ', sizePt, family, !!heading, false)
        const wordMm = (word: SizedWord) => measure(word.text, word.sizePt, family, !!heading, false)
        const maxLeadingMm = Math.max(leadingMm, ...words.map((w) => w.sizePt * design.lineHeight * MM_PER_PT))
        let wi = 0
        let firstBand = true
        while (wi < words.length) {
          if (y + maxLeadingMm > contentBottom() && y > marginsFor(current.physicalIndex).top) {
            advancePage()
            continue
          }
          const m = marginsFor(current.physicalIndex)
          const contentLeft = m.left
          const contentRight = page.widthMm - m.right
          // Segmentos livres nesta faixa de linha (texto dos dois lados).
          let segments: { x0: number; x1: number }[] = [{ x0: contentLeft, x1: contentRight }]
          for (const ob of obstacles()) {
            if (y + maxLeadingMm <= ob.y0 || y >= ob.y1) continue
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
            const blocking = obstacles().filter((ob) => y + maxLeadingMm > ob.y0 && y < ob.y1)
            const jumpTo = Math.min(...blocking.map((ob) => ob.y1))
            y = Math.max(y + leadingMm, jumpTo)
            continue
          }
          if (firstBand && !isFirst && design.firstLineIndentMm > 0) {
            segments[0] = { x0: segments[0].x0 + design.firstLineIndentMm, x1: segments[0].x1 }
          }
          // Enche os segmentos da faixa, da esquerda para a direita.
          // Cada pedaço de mesmo tamanho vira uma linha colocada.
          interface Fragment { text: string; x0: number; segWidth: number; widthMm: number; words: number; sizePt: number; aloneInSegment: boolean }
          const fragments: Fragment[] = []
          for (const seg of segments) {
            if (wi >= words.length) break
            const segWidth = seg.x1 - seg.x0
            const segFragments: Fragment[] = []
            let x = seg.x0
            let used = 0
            while (wi < words.length) {
              const word = words[wi]
              const gap = used > 0 ? spaceMm(word.sizePt) : 0
              const width = wordMm(word)
              if (used > 0 && used + gap + width > segWidth) break
              if (used === 0 && width > segWidth) {
                // Palavra maior que o segmento: quebra por caractere.
                let chunk = ''
                for (const ch of word.text) {
                  if (measure(chunk + ch, word.sizePt, family, !!heading, false) > segWidth && chunk) break
                  chunk += ch
                }
                if (!chunk) break
                segFragments.push({
                  text: chunk, x0: x, segWidth,
                  widthMm: measure(chunk, word.sizePt, family, !!heading, false),
                  words: 1, sizePt: word.sizePt, aloneInSegment: false,
                })
                if (chunk === word.text) wi++
                else words[wi] = { text: word.text.slice(chunk.length), sizePt: word.sizePt }
                used = segWidth
                break
              }
              const last = segFragments[segFragments.length - 1]
              if (last && last.sizePt === word.sizePt) {
                last.text += ` ${word.text}`
                last.widthMm += gap + width
                last.words++
              } else {
                segFragments.push({
                  text: word.text, x0: x + gap, segWidth, widthMm: width,
                  words: 1, sizePt: word.sizePt, aloneInSegment: false,
                })
              }
              used += gap + width
              x = seg.x0 + used
              wi++
            }
            if (segFragments.length === 1) segFragments[0].aloneInSegment = true
            fragments.push(...segFragments)
          }
          if (fragments.length === 0) break
          const bandSizePt = Math.max(...fragments.map((f) => f.sizePt))
          const bandLeadingMm = Math.max(leadingMm, bandSizePt * design.lineHeight * MM_PER_PT)
          const paragraphEnds = wi >= words.length
          fragments.forEach((frag, fi) => {
            const isLastFragment = paragraphEnds && fi === fragments.length - 1
            let wordSpacingMm = 0
            if (design.align === 'justify' && frag.aloneInSegment && !isLastFragment && frag.words > 1) {
              const extra = (frag.segWidth - frag.widthMm) / (frag.words - 1)
              if (extra > 0 && extra <= 2.4) wordSpacingMm = extra
            }
            current.lines.push({
              text: frag.text,
              xMm: frag.x0,
              baselineYMm: y + bandSizePt * MM_PER_PT,
              sizePt: frag.sizePt,
              family,
              bold: !!heading,
              italic: false,
              widthMm: frag.widthMm,
              wordSpacingMm,
            })
          })
          y += bandLeadingMm
          firstBand = false
        }
        y += design.paragraphSpacingMm + (heading ? leadingMm * 0.5 : 0)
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
    let y = offsetFor(0).y + trim.heightMm * 0.3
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
      boxes: [],
      header: null,
      folio: null,
      centerXMm: centerXFor(0),
    })
  }

  // Ficha catalográfica (0.6.50): página logo após a de título (o
  // verso dela, como manda o padrão), caixa com recuo na parte de
  // baixo da página. O nº de páginas automático já conta esta página.
  if (catalogInBook && input.catalog) {
    const physicalIndex = design.titlePage ? 1 : 0
    const m = marginsFor(physicalIndex)
    const contentWidth = page.widthMm - m.left - m.right
    const boxWidth = Math.min(contentWidth, 115)
    const boxX = m.left + (contentWidth - boxWidth) / 2
    const sizePt = 9.5
    const leading = sizePt * 1.35 * MM_PER_PT
    const padMm = 5
    const indentMm = 8
    const totalPages = frontCount + chapterResult.pages.length
    const logical = buildCatalogLines(
      input.catalog.data,
      input.catalog.isbn,
      { author: input.author, title: input.title },
      totalPages,
    )
    const lines: PlacedLine[] = []
    let cursorY = 0 // relativo ao topo interno da caixa
    for (const logicalLine of logical) {
      const indent = logicalLine.indent === 1 ? indentMm : 0
      const wrapped = wrapMeasured(
        sanitizeWinAnsi(logicalLine.text),
        boxWidth - padMm * 2 - indent,
        sizePt,
        family,
        false,
        false,
        measure,
      )
      wrapped.forEach((text, i) => {
        lines.push({
          text,
          xMm: boxX + padMm + indent + (i > 0 ? 6 : 0),
          baselineYMm: cursorY + sizePt * MM_PER_PT,
          sizePt,
          family,
          bold: false,
          italic: false,
          widthMm: measure(text, sizePt, family, false, false),
          wordSpacingMm: 0,
        })
        cursorY += leading
      })
    }
    const boxHeight = cursorY + padMm * 2
    const bottomLimit = offsetFor(physicalIndex).y + trim.heightMm - design.marginsMm.bottom
    const boxY = Math.max(m.top, bottomLimit - boxHeight)
    for (const line of lines) line.baselineYMm += boxY + padMm
    const heading = input.labels.catalog ?? 'Dados Internacionais de Catalogação na Publicação (CIP)'
    const headingSize = 8.5
    lines.unshift({
      text: sanitizeWinAnsi(heading),
      xMm: boxX,
      baselineYMm: boxY - 3,
      sizePt: headingSize,
      family,
      bold: false,
      italic: true,
      widthMm: measure(sanitizeWinAnsi(heading), headingSize, family, false, true),
      wordSpacingMm: 0,
    })
    pages.push({
      kind: 'catalog',
      physicalIndex,
      chapterId: null,
      chapterIndex: null,
      chapterPageIndex: null,
      widthMm: page.widthMm,
      heightMm: page.heightMm,
      lines,
      images: [],
      boxes: [{ xMm: boxX, yMm: boxY, widthMm: boxWidth, heightMm: boxHeight }],
      header: null,
      folio: null,
      centerXMm: centerXFor(physicalIndex),
    })
  }

  if (tocPageCount > 0) {
    let entryIndex = 0
    for (let tocPage = 0; tocPage < tocPageCount; tocPage++) {
      const physicalIndex = (design.titlePage ? 1 : 0) + (catalogInBook ? 1 : 0) + tocPage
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
        boxes: [],
        header: null,
        folio: null,
        centerXMm: centerXFor(physicalIndex),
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
