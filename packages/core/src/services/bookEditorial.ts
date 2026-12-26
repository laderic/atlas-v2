import type { BookCatalog, BookDesign, KdpPaper, KdpTrimId } from '../types'

/**
 * Editorial brasileiro do livro (0.6.50) — a parte pura e testável:
 * ISBN (validar dígito verificador, converter ISBN-10 para 978),
 * código de barras EAN-13 de verdade (padrão de barras), ficha
 * catalográfica no padrão brasileiro e as medidas do molde Amazon
 * KDP (tamanhos de miolo, margens, sangria e lombada por papel).
 *
 * Sem Node, sem pdf-lib, sem rede: a prévia do renderer, o PDF da
 * capa, o PNG e a imagem do código desenham a partir daqui.
 */

/* ---------------- ISBN ---------------- */

export type IsbnError = 'isbn-empty' | 'isbn-length' | 'isbn-chars' | 'isbn-prefix' | 'isbn-check-digit'

export type IsbnResult =
  | { ok: true; isbn13: string; fromIsbn10: boolean }
  | { ok: false; reason: IsbnError }

/** Dígito verificador do ISBN-13 a partir dos 12 primeiros dígitos. */
export function isbn13CheckDigit(first12: string): number {
  let sum = 0
  for (let i = 0; i < 12; i++) {
    sum += Number(first12[i]) * (i % 2 === 0 ? 1 : 3)
  }
  return (10 - (sum % 10)) % 10
}

/** Dígito verificador do ISBN-10 a partir dos 9 primeiros dígitos (10 = X). */
export function isbn10CheckDigit(first9: string): number {
  let sum = 0
  for (let i = 0; i < 9; i++) {
    sum += Number(first9[i]) * (10 - i)
  }
  return (11 - (sum % 11)) % 11
}

/**
 * Lê um ISBN digitado (com ou sem hífens/espaços): ISBN-13 (978/979)
 * com o dígito verificador conferido, ou ISBN-10 (dígito X vale)
 * convertido para ISBN-13 com prefixo 978 e dígito novo. Inválido
 * volta com o motivo — quem chama recusa sem salvar lixo.
 */
export function parseIsbn(raw: string): IsbnResult {
  const clean = String(raw ?? '').replace(/[\s-]/g, '').toUpperCase()
  if (clean === '') return { ok: false, reason: 'isbn-empty' }
  if (/[^0-9X]/.test(clean)) return { ok: false, reason: 'isbn-chars' }
  if (clean.length === 13) {
    if (!/^\d{13}$/.test(clean)) return { ok: false, reason: 'isbn-chars' }
    if (!clean.startsWith('978') && !clean.startsWith('979')) return { ok: false, reason: 'isbn-prefix' }
    if (isbn13CheckDigit(clean.slice(0, 12)) !== Number(clean[12])) {
      return { ok: false, reason: 'isbn-check-digit' }
    }
    return { ok: true, isbn13: clean, fromIsbn10: false }
  }
  if (clean.length === 10) {
    const first9 = clean.slice(0, 9)
    if (!/^\d{9}$/.test(first9)) return { ok: false, reason: 'isbn-chars' }
    const check = clean[9] === 'X' ? 10 : Number(clean[9])
    if (isbn10CheckDigit(first9) !== check) return { ok: false, reason: 'isbn-check-digit' }
    const base = `978${first9}`
    return { ok: true, isbn13: base + String(isbn13CheckDigit(base)), fromIsbn10: true }
  }
  return { ok: false, reason: 'isbn-length' }
}

/** `true` se os 13 dígitos formam um ISBN-13 válido (prefixo + dígito). */
export function isValidIsbn13(isbn: string): boolean {
  const result = parseIsbn(isbn)
  return result.ok && !result.fromIsbn10
}

/**
 * ISBN para mostrar (ficha, contracapa): só os dígitos, sem hífens
 * inventados — a separação em grupos depende da faixa da editora e
 * hífen errado é pior que nenhum.
 */
export function formatIsbn(isbn13: string): string {
  return `ISBN ${isbn13}`
}

/* ---------------- EAN-13 ---------------- */

// Codificação dos dígitos do EAN-13: L (ímpar), G (par) à esquerda e
// R à direita. O primeiro dígito escolhe o padrão L/G dos seis
// seguintes (paridade) e não vira barra — vai escrito à esquerda.
const EAN_L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011']
const EAN_G = ['0100111', '0110011', '0011011', '0100001', '0011101', '0111001', '0000101', '0010001', '0001001', '0010111']
const EAN_R = ['1110010', '1100110', '1101100', '1000010', '1011100', '1001110', '1010000', '1000100', '1001000', '1110100']
const EAN_PARITY = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL']

/**
 * Os 95 módulos do EAN-13 (true = barra preta): guarda inicial (101),
 * 6 dígitos à esquerda, guarda do meio (01010), 6 dígitos à direita e
 * guarda final (101). Pressupõe ISBN-13 válido (ver `parseIsbn`).
 */
export function ean13Modules(isbn13: string): boolean[] {
  const digits = isbn13.split('').map(Number)
  const parity = EAN_PARITY[digits[0]]
  let bits = '101'
  for (let i = 0; i < 6; i++) {
    bits += parity[i] === 'L' ? EAN_L[digits[1 + i]] : EAN_G[digits[1 + i]]
  }
  bits += '01010'
  for (let i = 0; i < 6; i++) {
    bits += EAN_R[digits[7 + i]]
  }
  bits += '101'
  return bits.split('').map((b) => b === '1')
}

export interface EanBar {
  /** Início da barra, em módulos a partir da esquerda (0–94). */
  xModules: number
  /** Largura em módulos (barras vizinhas viram uma só). */
  widthModules: number
  /** Barra de guarda (início/meio/fim): desce um pouco mais, como no código impresso. */
  guard: boolean
}

/** Barras do EAN-13 já juntadas, prontas para desenhar (PDF/canvas/prévia). */
export function ean13Bars(isbn13: string): EanBar[] {
  const modules = ean13Modules(isbn13)
  const bars: EanBar[] = []
  let i = 0
  while (i < modules.length) {
    if (!modules[i]) {
      i++
      continue
    }
    let j = i
    while (j < modules.length && modules[j]) j++
    // Guardas: módulos 0–2, 45–49 e 92–94.
    const guard = j <= 3 || (i >= 45 && j <= 50) || i >= 92
    bars.push({ xModules: i, widthModules: j - i, guard })
    i = j
  }
  return bars
}

/** Módulos de respiro (quiet zone) de cada lado do EAN-13 impresso. */
export const EAN_QUIET_MODULES = 11

/* ---------------- ficha catalográfica ---------------- */

export function defaultBookCatalog(): BookCatalog {
  return {
    includeInBook: false,
    author: '',
    title: '',
    subtitle: '',
    city: '',
    publisher: '',
    year: '',
    pages: 0,
    subjects: '',
    cdd: '',
    cdu: '',
  }
}

function catalogText(value: unknown, max = 300): string {
  return typeof value === 'string' ? value.slice(0, max) : ''
}

/** Completa/valida a ficha guardada (JSON antigo ou editado à mão). */
export function normalizeBookCatalog(raw: unknown): BookCatalog {
  const d = defaultBookCatalog()
  if (!raw || typeof raw !== 'object') return d
  const r = raw as Record<string, unknown>
  const pages = typeof r.pages === 'number' && Number.isFinite(r.pages) ? Math.floor(r.pages) : 0
  return {
    includeInBook: r.includeInBook === true,
    author: catalogText(r.author),
    title: catalogText(r.title),
    subtitle: catalogText(r.subtitle),
    city: catalogText(r.city, 120),
    publisher: catalogText(r.publisher, 160),
    year: catalogText(r.year, 20),
    pages: Math.min(100000, Math.max(0, pages)),
    subjects: catalogText(r.subjects, 1000),
    cdd: catalogText(r.cdd, 40),
    cdu: catalogText(r.cdu, 40),
  }
}

/**
 * Entrada pelo sobrenome, como manda a ficha: "João da Silva" vira
 * "Silva, João da". Nome de uma palavra só fica como está; já com
 * vírgula, respeita o que a pessoa escreveu.
 */
export function catalogAuthorEntry(author: string): string {
  const clean = author.trim().replace(/\s+/g, ' ')
  if (clean === '' || clean.includes(',')) return clean
  const parts = clean.split(' ')
  if (parts.length === 1) return clean
  const surname = parts[parts.length - 1]
  const given = parts.slice(0, -1).join(' ')
  return `${surname}, ${given}`
}

/** Assuntos separados por vírgula ou ponto e vírgula, sem vazios nem repetidos. */
export function catalogSubjects(subjects: string): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const part of subjects.split(/[;,]/)) {
    const clean = part.trim().replace(/\.$/, '')
    if (clean === '' || seen.has(clean.toLowerCase())) continue
    seen.add(clean.toLowerCase())
    out.push(clean)
  }
  return out
}

export interface CatalogLine {
  text: string
  /** Recuo da linha dentro da caixa (0 = entrada, 1 = corpo da ficha). */
  indent: 0 | 1
}

/**
 * Monta as linhas da ficha no padrão brasileiro (modelo simplificado
 * da CIP): entrada pelo sobrenome, título : subtítulo / autor. –
 * Cidade : Editora, ano, páginas, ISBN, assuntos numerados com
 * "I. Título." e CDD/CDU quando houver. Campo vazio não aparece;
 * `pageCount` é o nº de páginas da diagramação (usado quando a ficha
 * está no automático). É um modelo — a ficha oficial é a da
 * biblioteca/editora.
 */
export function buildCatalogLines(
  catalog: BookCatalog,
  isbn: string,
  fallback: { author: string; title: string },
  pageCount: number,
): CatalogLine[] {
  const author = catalog.author.trim() || fallback.author.trim()
  const title = catalog.title.trim() || fallback.title.trim()
  const lines: CatalogLine[] = []

  const entry = catalogAuthorEntry(author)
  if (entry) lines.push({ text: entry, indent: 0 })

  // Título : subtítulo / Autor. – Cidade : Editora, ano.
  let titleLine = title
  if (catalog.subtitle.trim()) titleLine += ` : ${catalog.subtitle.trim()}`
  if (author) titleLine += ` / ${author}`
  titleLine += '.'
  const imprint: string[] = []
  if (catalog.city.trim() && catalog.publisher.trim()) {
    imprint.push(`${catalog.city.trim()} : ${catalog.publisher.trim()}`)
  } else if (catalog.city.trim()) {
    imprint.push(catalog.city.trim())
  } else if (catalog.publisher.trim()) {
    imprint.push(catalog.publisher.trim())
  }
  if (catalog.year.trim()) {
    if (imprint.length > 0) imprint[0] += `, ${catalog.year.trim()}`
    else imprint.push(catalog.year.trim())
  }
  if (imprint.length > 0) titleLine += ` – ${imprint.join('')}.`
  if (title) lines.push({ text: titleLine, indent: 1 })

  const pages = catalog.pages > 0 ? catalog.pages : pageCount
  if (pages > 0) lines.push({ text: `${pages} p.`, indent: 1 })

  if (isValidIsbn13(isbn)) lines.push({ text: formatIsbn(isbn), indent: 1 })

  const subjects = catalogSubjects(catalog.subjects)
  if (subjects.length > 0) {
    const numbered = subjects.map((s, i) => `${i + 1}. ${s}.`).join(' ')
    lines.push({ text: `${numbered} I. Título.`, indent: 1 })
  }

  const classification: string[] = []
  if (catalog.cdd.trim()) classification.push(`CDD ${catalog.cdd.trim()}`)
  if (catalog.cdu.trim()) classification.push(`CDU ${catalog.cdu.trim()}`)
  if (classification.length > 0) lines.push({ text: classification.join('   '), indent: 1 })

  return lines
}

/* ---------------- molde Amazon KDP ---------------- */

export const MM_PER_INCH = 25.4
/** Sangria que o KDP pede: 0,125 pol = 3,175 mm (≈3,2 mm). */
export const KDP_BLEED_MM = 0.125 * MM_PER_INCH
/** Texto na lombada só com 79+ páginas (regra do KDP). */
export const KDP_SPINE_TEXT_MIN_PAGES = 79

export interface KdpTrim {
  id: KdpTrimId
  widthIn: number
  heightIn: number
}

/** Tamanhos de miolo do KDP mais usados (polegadas). */
export const KDP_TRIMS: KdpTrim[] = [
  { id: '5x8', widthIn: 5, heightIn: 8 },
  { id: '5.25x8', widthIn: 5.25, heightIn: 8 },
  { id: '5.5x8.5', widthIn: 5.5, heightIn: 8.5 },
  { id: '6x9', widthIn: 6, heightIn: 9 },
  { id: '6.69x9.61', widthIn: 6.69, heightIn: 9.61 },
  { id: '7x10', widthIn: 7, heightIn: 10 },
  { id: '7.5x9.25', widthIn: 7.5, heightIn: 9.25 },
  { id: '8x10', widthIn: 8, heightIn: 10 },
  { id: '8.5x11', widthIn: 8.5, heightIn: 11 },
]

export function kdpTrim(id: KdpTrimId): KdpTrim {
  return KDP_TRIMS.find((t) => t.id === id) ?? KDP_TRIMS[3]
}

export function kdpTrimMm(id: KdpTrimId): { widthMm: number; heightMm: number } {
  const trim = kdpTrim(id)
  const round3 = (v: number) => Math.round(v * 1000) / 1000
  return { widthMm: round3(trim.widthIn * MM_PER_INCH), heightMm: round3(trim.heightIn * MM_PER_INCH) }
}

/**
 * Margem da lombada (gutter) que o KDP pede, pelo nº de páginas:
 * 24–150 → 0,375 pol; 151–300 → 0,5; 301–500 → 0,625; 501–700 →
 * 0,75; 701+ → 0,875.
 */
export function kdpGutterMm(pageCount: number): number {
  const inches =
    pageCount <= 150 ? 0.375 : pageCount <= 300 ? 0.5 : pageCount <= 500 ? 0.625 : pageCount <= 700 ? 0.75 : 0.875
  return inches * MM_PER_INCH
}

/**
 * Margens aplicadas ao escolher o molde KDP: lombada pela tabela do
 * KDP, fora/cima/baixo no mínimo que o KDP pede (0,25 pol; com
 * sangria, 0,375 pol da borda de corte para o texto não cair no
 * corte) — cima/baixo com folga de 0,5 pol, como nos modelos do KDP.
 */
export function kdpMarginsMm(
  pageCount: number,
  bleed: boolean,
): { top: number; bottom: number; inner: number; outer: number } {
  return {
    top: 0.5 * MM_PER_INCH,
    bottom: 0.5 * MM_PER_INCH,
    inner: kdpGutterMm(Math.max(1, pageCount)),
    outer: (bleed ? 0.375 : 0.25) * MM_PER_INCH,
  }
}

/**
 * Lombada pela fórmula do KDP: papel branco 0,002252 pol/página,
 * papel creme 0,0025 pol/página.
 */
export function kdpSpineMm(pageCount: number, paper: KdpPaper): number {
  const perPageIn = paper === 'cream' ? 0.0025 : 0.002252
  return Math.round(Math.max(1, pageCount) * perPageIn * MM_PER_INCH * 100) / 100
}

/** Tamanho do arquivo da capa aberta no KDP (contracapa+lombada+capa+sangria). */
export function kdpCoverSizeMm(
  trim: KdpTrimId,
  pageCount: number,
  paper: KdpPaper,
): { widthMm: number; heightMm: number; spineMm: number } {
  const page = kdpTrimMm(trim)
  const spineMm = kdpSpineMm(pageCount, paper)
  return {
    widthMm: page.widthMm * 2 + spineMm + KDP_BLEED_MM * 2,
    heightMm: page.heightMm + KDP_BLEED_MM * 2,
    spineMm,
  }
}

/**
 * Aplica o molde KDP ao design: liga o molde, troca as margens pelas
 * do KDP (pelo nº de páginas atual), sangria da capa em 3,2 mm e sem
 * orelhas (o KDP não tem orelha). Desligar só desliga — tamanho e
 * margens ficam como estão, para não desfazer o trabalho da pessoa.
 */
export function withKdp(
  design: BookDesign,
  patch: Partial<BookDesign['kdp']>,
  pageCount: number,
): BookDesign {
  const kdp = { ...design.kdp, ...patch }
  if (!kdp.enabled) return { ...design, kdp }
  return {
    ...design,
    kdp,
    marginsMm: kdpMarginsMm(pageCount, kdp.bleed),
    cover: { ...design.cover, flapMm: 0, bleedMm: KDP_BLEED_MM },
  }
}
