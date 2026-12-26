import type { BookDesign, BookFontFamily, BookPageSize, KdpTrimId } from '../types'
import { KDP_BLEED_MM, KDP_SPINE_TEXT_MIN_PAGES, KDP_TRIMS, isValidIsbn13, kdpSpineMm, kdpTrimMm } from './bookEditorial'

/**
 * Diagramação e capa do livro (0.6.17) — a parte pura: padrões,
 * normalização do JSON guardado, medidas de página/lombada e a
 * geometria da capa aberta. Sem Node, sem pdf-lib: a prévia do
 * renderer, o PDF da capa e o PNG desenham a partir daqui, então os
 * três mostram exatamente a mesma capa.
 *
 * Medidas em milímetros (como a gráfica pede); fonte em pontos.
 */

export const MM_PER_PT = 25.4 / 72
export const PT_PER_MM = 72 / 25.4

/** Mede a largura de um texto em mm (a fonte de verdade é o pdf-lib). */
export type TextMeasurer = (
  text: string,
  sizePt: number,
  family: BookFontFamily,
  bold: boolean,
  italic: boolean,
) => number

export const BOOK_PAGE_SIZES: Record<BookPageSize, { widthMm: number; heightMm: number }> = {
  '14x21': { widthMm: 140, heightMm: 210 },
  '16x23': { widthMm: 160, heightMm: 230 },
  a5: { widthMm: 148, heightMm: 210 },
  a4: { widthMm: 210, heightMm: 297 },
  '6x9': { widthMm: 152.4, heightMm: 228.6 },
}

export function defaultBookDesign(): BookDesign {
  return {
    pageSize: '14x21',
    marginsMm: { top: 20, bottom: 20, inner: 22, outer: 16 },
    fontFamily: 'serif',
    fontSizePt: 11,
    lineHeight: 1.45,
    paragraphSpacingMm: 2,
    firstLineIndentMm: 0,
    align: 'justify',
    chapterStart: 'page',
    chapterTitleSizePt: 20,
    chapterNumber: false,
    ornament: true,
    pageNumbers: true,
    header: false,
    titlePage: true,
    toc: true,
    kdp: { enabled: false, trim: '6x9', bleed: false, paper: 'white' },
    cover: {
      bgColor: '#2e4038',
      textColor: '#f3ead8',
      showTitle: true,
      showAuthor: true,
      flapMm: 0,
      spineMm: null,
      bleedMm: 3,
      barcodeBox: false,
    },
  }
}

function clamp(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : fallback
  return Math.min(max, Math.max(min, n))
}

function color(value: unknown, fallback: string): string {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value) ? value : fallback
}

/**
 * Completa/valida o design guardado (JSON possivelmente antigo ou
 * editado à mão): o que faltar ou estiver fora dos limites volta ao
 * padrão, sem quebrar a abertura do livro.
 */
export function normalizeBookDesign(raw: unknown): BookDesign {
  const d = defaultBookDesign()
  if (!raw || typeof raw !== 'object') return d
  const r = raw as Record<string, unknown>
  const margins = (r.marginsMm ?? {}) as Record<string, unknown>
  const cover = (r.cover ?? {}) as Record<string, unknown>
  const kdp = (r.kdp ?? {}) as Record<string, unknown>
  const pageSizes: BookPageSize[] = ['14x21', '16x23', 'a5', 'a4', '6x9']
  const families: BookFontFamily[] = ['serif', 'sans', 'mono']
  return {
    pageSize: pageSizes.includes(r.pageSize as BookPageSize) ? (r.pageSize as BookPageSize) : d.pageSize,
    marginsMm: {
      top: clamp(margins.top, 8, 60, d.marginsMm.top),
      bottom: clamp(margins.bottom, 8, 60, d.marginsMm.bottom),
      inner: clamp(margins.inner, 8, 60, d.marginsMm.inner),
      // Fora pode ir a 6 mm: o mínimo do KDP sem sangria é 0,25 pol (6,35 mm).
      outer: clamp(margins.outer, 6, 60, d.marginsMm.outer),
    },
    fontFamily: families.includes(r.fontFamily as BookFontFamily) ? (r.fontFamily as BookFontFamily) : d.fontFamily,
    fontSizePt: clamp(r.fontSizePt, 8, 20, d.fontSizePt),
    lineHeight: clamp(r.lineHeight, 1.1, 2.2, d.lineHeight),
    paragraphSpacingMm: clamp(r.paragraphSpacingMm, 0, 15, d.paragraphSpacingMm),
    firstLineIndentMm: clamp(r.firstLineIndentMm, 0, 25, d.firstLineIndentMm),
    align: r.align === 'left' ? 'left' : 'justify',
    chapterStart: r.chapterStart === 'continuous' ? 'continuous' : 'page',
    chapterTitleSizePt: clamp(r.chapterTitleSizePt, 12, 36, d.chapterTitleSizePt),
    chapterNumber: r.chapterNumber === true,
    ornament: r.ornament !== false,
    pageNumbers: r.pageNumbers !== false,
    header: r.header === true,
    titlePage: r.titlePage !== false,
    toc: r.toc !== false,
    kdp: {
      enabled: kdp.enabled === true,
      trim: KDP_TRIMS.some((t) => t.id === kdp.trim) ? (kdp.trim as KdpTrimId) : d.kdp.trim,
      bleed: kdp.bleed === true,
      paper: kdp.paper === 'cream' ? 'cream' : 'white',
    },
    cover: {
      bgColor: color(cover.bgColor, d.cover.bgColor),
      textColor: color(cover.textColor, d.cover.textColor),
      showTitle: cover.showTitle !== false,
      showAuthor: cover.showAuthor !== false,
      flapMm: clamp(cover.flapMm, 0, 120, 0),
      spineMm:
        cover.spineMm === null || cover.spineMm === undefined
          ? null
          : clamp(cover.spineMm, 2, 80, 10),
      bleedMm: clamp(cover.bleedMm, 0, 10, d.cover.bleedMm),
      barcodeBox: cover.barcodeBox === true,
    },
  }
}

/**
 * Lombada estimada pelo nº de páginas do miolo: papel offset 75 g/m²,
 * ~0,055 mm por página (a conta que as gráficas usam como ponto de
 * partida). Mínimo de 3 mm para caber o título; o usuário pode fixar
 * outro valor na tela da capa.
 */
export function estimateSpineMm(pageCount: number): number {
  return Math.max(3, Math.round(pageCount * 0.055 * 10) / 10)
}

/**
 * Tamanho de corte da página do miolo: com o molde KDP ligado, o
 * tamanho é o do KDP escolhido; desligado, o formato comum.
 */
export function bookPageSizeMm(design: BookDesign): { widthMm: number; heightMm: number } {
  return design.kdp.enabled ? kdpTrimMm(design.kdp.trim) : BOOK_PAGE_SIZES[design.pageSize]
}

export interface CoverPanel {
  kind: 'flap-back' | 'back' | 'spine' | 'front' | 'flap-front'
  xMm: number
  widthMm: number
}

export interface CoverTextLine {
  text: string
  /** Centro horizontal da linha (mm, origem no canto do arquivo). */
  centerXMm: number
  /** Linha de base a partir do topo do arquivo (mm). */
  baselineYMm: number
  sizePt: number
  bold: boolean
  italic: boolean
  /** Texto girado (lombada): gira -90° em torno do centro. */
  rotated?: boolean
}

export interface CoverLayout {
  /** Tamanho do arquivo inteiro, com sangria (mm). */
  widthMm: number
  heightMm: number
  bleedMm: number
  spineMm: number
  pageWidthMm: number
  pageHeightMm: number
  panels: CoverPanel[]
  /** Retângulos (com sangria) onde a arte da capa/contracapa entra. */
  frontArt: { xMm: number; yMm: number; widthMm: number; heightMm: number }
  backArt: { xMm: number; yMm: number; widthMm: number; heightMm: number }
  texts: CoverTextLine[]
  /**
   * Caixinha do ISBN na contracapa; `isbn` válido = código de barras
   * EAN-13 de verdade dentro dela, null = só a caixinha reservada.
   */
  barcode: { xMm: number; yMm: number; widthMm: number; heightMm: number; isbn: string | null } | null
}

/** Quebra em linhas que cabem em `maxWidthMm` (mede com o measurer). */
export function wrapMeasured(
  text: string,
  maxWidthMm: number,
  sizePt: number,
  family: BookFontFamily,
  bold: boolean,
  italic: boolean,
  measure: TextMeasurer,
): string[] {
  const lines: string[] = []
  for (const rawLine of text.replace(/\r\n?/g, '\n').split('\n')) {
    const words = rawLine.split(/\s+/).filter(Boolean)
    if (words.length === 0) {
      lines.push('')
      continue
    }
    let current = ''
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word
      if (measure(candidate, sizePt, family, bold, italic) <= maxWidthMm) {
        current = candidate
        continue
      }
      if (current) lines.push(current)
      if (measure(word, sizePt, family, bold, italic) > maxWidthMm) {
        let chunk = ''
        for (const ch of word) {
          if (measure(chunk + ch, sizePt, family, bold, italic) > maxWidthMm && chunk) {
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

/**
 * Geometria da capa aberta: [orelha] contracapa | lombada | capa
 * [orelha], tudo cercado pela sangria. Origem no canto superior
 * esquerdo do arquivo; quem desenha (PDF/PNG/prévia) só pinta.
 */
export function coverLayout(
  design: BookDesign,
  pageCount: number,
  book: { title: string; author: string; synopsis: string; isbn?: string },
  measure: TextMeasurer,
): CoverLayout {
  const page = bookPageSizeMm(design)
  // Molde KDP: sangria de 3,2 mm, sem orelhas e lombada pela fórmula
  // do KDP (páginas × papel) — o valor manual não vale no molde.
  const bleed = design.kdp.enabled ? KDP_BLEED_MM : design.cover.bleedMm
  const flap = design.kdp.enabled ? 0 : design.cover.flapMm
  const spine = design.kdp.enabled
    ? kdpSpineMm(pageCount, design.kdp.paper)
    : (design.cover.spineMm ?? estimateSpineMm(pageCount))
  const trimWidth = flap * 2 + page.widthMm * 2 + spine
  const widthMm = trimWidth + bleed * 2
  const heightMm = page.heightMm + bleed * 2

  const panels: CoverPanel[] = []
  let x = bleed
  if (flap > 0) {
    panels.push({ kind: 'flap-back', xMm: x, widthMm: flap })
    x += flap
  }
  const backX = x
  panels.push({ kind: 'back', xMm: x, widthMm: page.widthMm })
  x += page.widthMm
  const spineX = x
  panels.push({ kind: 'spine', xMm: x, widthMm: spine })
  x += spine
  const frontX = x
  panels.push({ kind: 'front', xMm: x, widthMm: page.widthMm })
  x += page.widthMm
  if (flap > 0) panels.push({ kind: 'flap-front', xMm: x, widthMm: flap })

  const texts: CoverTextLine[] = []
  const family = design.fontFamily
  // Capa: título no terço superior, autor embaixo.
  if (design.cover.showTitle && book.title.trim()) {
    const size = Math.min(40, Math.max(22, page.widthMm / 4.2))
    const lines = wrapMeasured(book.title.trim(), page.widthMm - 24, size, family, true, false, measure)
    lines.forEach((line, i) => {
      texts.push({
        text: line,
        centerXMm: frontX + page.widthMm / 2,
        baselineYMm: bleed + 34 + i * size * MM_PER_PT * 1.25,
        sizePt: size,
        bold: true,
        italic: false,
      })
    })
  }
  if (design.cover.showAuthor && book.author.trim()) {
    texts.push({
      text: book.author.trim(),
      centerXMm: frontX + page.widthMm / 2,
      baselineYMm: bleed + page.heightMm - 18,
      sizePt: 15,
      bold: false,
      italic: false,
    })
  }
  // Contracapa: sinopse no topo, autor embaixo.
  if (book.synopsis.trim()) {
    const lines = wrapMeasured(book.synopsis.trim(), page.widthMm - 28, 11.5, family, false, false, measure)
    const maxLines = Math.floor((page.heightMm - 70) / (11.5 * MM_PER_PT * 1.5))
    lines.slice(0, Math.max(1, maxLines)).forEach((line, i) => {
      texts.push({
        text: line,
        centerXMm: backX + page.widthMm / 2,
        baselineYMm: bleed + 26 + i * 11.5 * MM_PER_PT * 1.5,
        sizePt: 11.5,
        bold: false,
        italic: false,
      })
    })
  }
  // Lombada: título (e autor) girados, se a lombada tiver largura.
  // No KDP, texto na lombada só com 79+ páginas.
  if (spine >= 5 && book.title.trim() && (!design.kdp.enabled || pageCount >= KDP_SPINE_TEXT_MIN_PAGES)) {
    const spineText = book.author.trim() ? `${book.title.trim()} · ${book.author.trim()}` : book.title.trim()
    const size = Math.min(13, Math.max(8, spine * 0.55))
    texts.push({
      text: spineText,
      centerXMm: spineX + spine / 2,
      baselineYMm: bleed + page.heightMm / 2,
      sizePt: size,
      bold: true,
      italic: false,
      rotated: true,
    })
  }

  return {
    widthMm,
    heightMm,
    bleedMm: bleed,
    spineMm: spine,
    pageWidthMm: page.widthMm,
    pageHeightMm: page.heightMm,
    panels,
    frontArt: { xMm: frontX, yMm: 0, widthMm: page.widthMm + (flap > 0 ? 0 : bleed), heightMm },
    backArt: { xMm: flap > 0 ? backX : 0, yMm: 0, widthMm: page.widthMm + (flap > 0 ? 0 : bleed), heightMm },
    texts,
    // Caixinha do ISBN: aparece com o interruptor ligado ou quando o
    // livro tem ISBN válido (aí vai o código de barras de verdade).
    // No KDP ela ocupa a área que o KDP reserva (2 × 1,2 pol, canto
    // inferior direito da contracapa) — com ISBN nosso, o KDP usa o
    // nosso; sem, ele coloca o dele nesse espaço.
    barcode: (() => {
      const isbn = book.isbn && isValidIsbn13(book.isbn) ? book.isbn : null
      if (!design.cover.barcodeBox && !isbn) return null
      const widthMm = design.kdp.enabled ? 50.8 : 44
      const heightMm = design.kdp.enabled ? 30.48 : 27
      const marginMm = design.kdp.enabled ? 6.35 : 10
      return {
        xMm: backX + page.widthMm - marginMm - widthMm,
        yMm: bleed + page.heightMm - marginMm - heightMm,
        widthMm,
        heightMm,
        isbn,
      }
    })(),
  }
}
