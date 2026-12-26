import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Book, BookCatalog, BookDesign, BookFontFamily, BookPageSize, Chapter, ChapterImage, KdpPaper, KdpTrimId, MediaItem } from '@atlas/core'
import {
  KDP_TRIMS,
  MM_PER_PT,
  bookPageSizeMm,
  buildCatalogLines,
  coverLayout,
  ean13Bars,
  estimateSpineMm,
  formatIsbn,
  kdpSpineMm,
  layoutBook,
  normalizeBookCatalog,
  normalizeBookDesign,
  parseIsbn,
  sanitizeWinAnsi,
  withKdp,
  type BookPage,
  type CoverLayout,
  type PlacedLine,
  type TextMeasurer,
} from '@atlas/core/browser'
import { isPdfMedia, isVideoMedia, mediaUrl } from '../lib/media'
import { safeCall } from '../lib/safeApi'
import { useLocale, useT } from '../store/locale'
import { useUi } from '../store/ui'

/**
 * Diagramação e capa do livro (0.6.17, desktop): prévia fiel ao PDF —
 * o núcleo pagina o miolo linha a linha (`layoutBook`) e calcula a capa
 * aberta (`coverLayout`); aqui só desenhamos o resultado e deixamos
 * arrastar/redimensionar as imagens livres da página, com o texto
 * contornando ao vivo. As larguras vêm das fontes padrão do PDF
 * (pdf-lib), as mesmas do arquivo exportado.
 */

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
const round1 = (value: number) => Math.round(value * 10) / 10
/** Número para o campo: até 2 casas, sem zeros à toa (1,45 não vira 1,5). */
const formatNumber = (value: number) => String(Math.round(value * 100) / 100)

const FONT_CSS: Record<BookFontFamily, string> = {
  serif: '"Times New Roman", Times, serif',
  sans: 'Arial, Helvetica, sans-serif',
  mono: '"Courier New", Courier, monospace',
}

/* ---------------- measurer (fontes padrão do PDF) ---------------- */

let measurerPromise: Promise<TextMeasurer> | null = null

/** Cria (uma vez) o medidor de texto com as 12 fontes padrão do pdf-lib. */
function loadMeasurer(): Promise<TextMeasurer> {
  if (!measurerPromise) {
    measurerPromise = (async () => {
      const { PDFDocument, StandardFonts } = await import('pdf-lib')
      const doc = await PDFDocument.create()
      const sets: Record<BookFontFamily, [string, string, string, string]> = {
        serif: [StandardFonts.TimesRoman, StandardFonts.TimesRomanBold, StandardFonts.TimesRomanItalic, StandardFonts.TimesRomanBoldItalic],
        sans: [StandardFonts.Helvetica, StandardFonts.HelveticaBold, StandardFonts.HelveticaOblique, StandardFonts.HelveticaBoldOblique],
        mono: [StandardFonts.Courier, StandardFonts.CourierBold, StandardFonts.CourierOblique, StandardFonts.CourierBoldOblique],
      }
      const fonts = new Map<string, { widthOfTextAtSize: (text: string, size: number) => number }>()
      for (const [family, names] of Object.entries(sets)) {
        const variants = ['regular', 'bold', 'italic', 'boldItalic']
        for (let i = 0; i < names.length; i++) {
          fonts.set(`${family}:${variants[i]}`, await doc.embedFont(names[i] as never))
        }
      }
      // Cache: a paginação mede as mesmas palavras muitas vezes (e de novo
      // a cada movimento do arrasto de uma imagem).
      const cache = new Map<string, number>()
      const measure: TextMeasurer = (text, sizePt, family, bold, italic) => {
        const clean = sanitizeWinAnsi(text)
        if (clean === '') return 0
        const key = `${family}|${bold ? 1 : 0}${italic ? 1 : 0}|${sizePt}|${clean}`
        const hit = cache.get(key)
        if (hit !== undefined) return hit
        const font = fonts.get(`${family}:${bold && italic ? 'boldItalic' : bold ? 'bold' : italic ? 'italic' : 'regular'}`)!
        let widthMm: number
        try {
          widthMm = font.widthOfTextAtSize(clean, sizePt) * MM_PER_PT
        } catch {
          widthMm = clean.length * sizePt * 0.5 * MM_PER_PT
        }
        if (cache.size > 30000) cache.clear()
        cache.set(key, widthMm)
        return widthMm
      }
      return measure
    })()
  }
  return measurerPromise
}

/* ---------------- controles pequenos ---------------- */

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-line bg-panel p-3">
      <h3 className="font-serif text-base">{title}</h3>
      <div className="mt-2 flex flex-col gap-2">{children}</div>
    </section>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-sm">
      <span className="text-muted">{label}</span>
      {children}
    </label>
  )
}

const inputClass = 'w-full rounded bg-raised px-2.5 py-1.5 text-sm outline-none disabled:opacity-50'
const buttonClass = 'rounded border border-line bg-raised px-3 py-1.5 text-sm hover:bg-panel disabled:opacity-50'

/**
 * Campo numérico que não perde o que a pessoa digita: guarda o texto
 * local enquanto focado (aceita vírgula) e só entrega números válidos.
 */
function NumberField({
  label,
  value,
  step,
  min,
  max,
  disabled,
  onChange,
}: {
  label: string
  value: number
  step: number
  min: number
  max: number
  disabled?: boolean
  onChange: (value: number) => void
}) {
  const [text, setText] = useState(String(value))
  const focused = useRef(false)
  useEffect(() => {
    if (!focused.current) setText(formatNumber(value))
  }, [value])
  return (
    <Field label={label}>
      <input
        type="number"
        className={inputClass}
        value={text}
        step={step}
        min={min}
        max={max}
        disabled={disabled}
        aria-label={label}
        onFocus={() => {
          focused.current = true
        }}
        onChange={(e) => {
          setText(e.target.value)
          const parsed = Number.parseFloat(e.target.value.replace(',', '.'))
          if (Number.isFinite(parsed)) onChange(clamp(parsed, min, max))
        }}
        onBlur={() => {
          focused.current = false
          setText(formatNumber(value))
        }}
      />
    </Field>
  )
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-2 text-sm">
      <span>{label}</span>
      <input type="checkbox" className="h-4 w-4 shrink-0 accent-[var(--accent)]" checked={checked} onChange={(e) => onChange(e.target.checked)} aria-label={label} />
    </label>
  )
}

/**
 * Código de barras EAN-13 na prévia da contracapa — as mesmas barras
 * do PDF/PNG (núcleo), desenhadas em divs na escala da prévia.
 */
function BarcodePreview({
  box,
  isbn,
  scale,
}: {
  box: { xMm: number; yMm: number; widthMm: number; heightMm: number }
  isbn: string
  scale: number
}) {
  const padMm = 2
  const digitSpaceMm = 4
  const barsX = padMm + digitSpaceMm
  const moduleMm = (box.widthMm - padMm * 2 - digitSpaceMm) / 95
  const barsTopMm = padMm + 4
  const barsHeightMm = box.heightMm - padMm * 2 - 4 - 4.2
  const digitStyle: React.CSSProperties = {
    position: 'absolute',
    bottom: padMm * scale - 8 * MM_PER_PT * scale,
    fontSize: 8 * MM_PER_PT * scale,
    lineHeight: 1,
    fontFamily: FONT_CSS.sans,
    color: '#000000',
    transform: 'translateX(-50%)',
    whiteSpace: 'pre',
  }
  return (
    <div
      className="absolute bg-white"
      style={{ left: box.xMm * scale, top: box.yMm * scale, width: box.widthMm * scale, height: box.heightMm * scale }}
      aria-label={formatIsbn(isbn)}
      role="img"
    >
      <span
        className="absolute whitespace-pre"
        style={{
          left: (box.widthMm / 2) * scale,
          top: padMm * scale,
          transform: 'translateX(-50%)',
          fontSize: 7.5 * MM_PER_PT * scale,
          lineHeight: 1,
          fontFamily: FONT_CSS.sans,
          color: '#000000',
        }}
      >
        {formatIsbn(isbn)}
      </span>
      {ean13Bars(isbn).map((bar, i) => (
        <div
          key={i}
          className="absolute bg-black"
          style={{
            left: (barsX + bar.xModules * moduleMm) * scale,
            top: barsTopMm * scale,
            width: Math.max(1, bar.widthModules * moduleMm * scale),
            height: (barsHeightMm + (bar.guard ? 1.8 : 0)) * scale,
          }}
        />
      ))}
      <span style={{ ...digitStyle, left: (padMm + digitSpaceMm / 2) * scale }}>{isbn[0]}</span>
      <span style={{ ...digitStyle, left: (barsX + 24 * moduleMm) * scale }}>{isbn.slice(1, 7)}</span>
      <span style={{ ...digitStyle, left: (barsX + 71 * moduleMm) * scale }}>{isbn.slice(7)}</span>
    </div>
  )
}

/* ---------------- seletor de imagem (biblioteca + importar) ---------------- */

type PickerTarget = 'cover' | 'back' | 'chapter'

function ImagePicker({
  title,
  items,
  loading,
  onPick,
  onImport,
  onClose,
}: {
  title: string
  items: MediaItem[]
  loading: boolean
  onPick: (item: MediaItem) => void
  onImport: (file: File) => void
  onClose: () => void
}) {
  const t = useT()
  const [query, setQuery] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  const images = items.filter((item) => !isVideoMedia(item) && !isPdfMedia(item))
  const q = query.trim().toLowerCase()
  const shown = q === '' ? images : images.filter((item) => item.name.toLowerCase().includes(q))

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-label={title} onPointerDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-xl bg-panel p-4 shadow-xl">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-serif text-xl">{title}</h2>
          <button className={buttonClass} onClick={onClose}>
            {t('common.close')}
          </button>
        </div>
        <div className="mt-3 flex gap-2">
          <input
            className={`${inputClass} min-w-0 flex-1`}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('media.searchPlaceholder')}
            aria-label={t('media.searchAria')}
          />
          <button className="shrink-0 rounded bg-accent px-3 py-1.5 text-sm font-medium text-accent-ink" onClick={() => fileRef.current?.click()}>
            {t('writing.design.importImage')}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            aria-label={t('writing.design.importImage')}
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (file) onImport(file)
            }}
          />
        </div>
        <div className="mt-3 min-h-0 flex-1 overflow-auto">
          {loading ? (
            <p className="text-sm text-muted">{t('common.loading')}</p>
          ) : shown.length === 0 ? (
            <p className="text-sm text-muted">{images.length === 0 ? t('media.empty') : t('media.emptyFilter')}</p>
          ) : (
            <ul className="grid grid-cols-4 gap-2 sm:grid-cols-5">
              {shown.map((item) => (
                <li key={item.id}>
                  <button
                    className="group block w-full overflow-hidden rounded-lg border border-line bg-raised text-left hover:border-accent"
                    title={item.name}
                    onClick={() => onPick(item)}
                  >
                    <img src={mediaUrl(item.filePath)} alt={item.name} className="aspect-square w-full object-cover" loading="lazy" draggable={false} />
                    <span className="block truncate px-1.5 py-1 text-xs text-muted group-hover:text-ink">{item.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  )
}

/** Tamanho natural de uma imagem da biblioteca (para a proporção real). */
function naturalSize(item: MediaItem): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => resolve({ width: img.naturalWidth || 4, height: img.naturalHeight || 3 })
    img.onerror = () => resolve({ width: 4, height: 3 })
    img.src = mediaUrl(item.filePath)
  })
}

/** Desenha o EAN-13 do ISBN num retângulo do canvas (mm → px via `pxPerMm`). */
function drawEan13Canvas(
  ctx: CanvasRenderingContext2D,
  box: { xMm: number; yMm: number; widthMm: number; heightMm: number },
  isbn: string,
  pxPerMm: number,
): void {
  const X = (mm: number) => mm * pxPerMm
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(X(box.xMm), X(box.yMm), X(box.widthMm), X(box.heightMm))
  ctx.fillStyle = '#000000'
  ctx.textAlign = 'center'
  const padMm = 2
  const labelSizePx = (7.5 * pxPerMm * 25.4) / 72
  ctx.font = `${labelSizePx}px ${FONT_CSS.sans}`
  ctx.textBaseline = 'alphabetic'
  ctx.fillText(formatIsbn(isbn), X(box.xMm + box.widthMm / 2), X(box.yMm + padMm) + labelSizePx)
  const digitSpaceMm = 4
  const barsX = box.xMm + padMm + digitSpaceMm
  const moduleMm = (box.widthMm - padMm * 2 - digitSpaceMm) / 95
  const barsTopMm = box.yMm + padMm + 4
  const barsHeightMm = box.heightMm - padMm * 2 - 4 - 4.2
  for (const bar of ean13Bars(isbn)) {
    const heightMm = barsHeightMm + (bar.guard ? 1.8 : 0)
    ctx.fillRect(X(barsX + bar.xModules * moduleMm), X(barsTopMm), X(bar.widthModules * moduleMm), X(heightMm))
  }
  const digitSizePx = (8 * pxPerMm * 25.4) / 72
  ctx.font = `${digitSizePx}px ${FONT_CSS.sans}`
  const baseline = X(box.yMm + box.heightMm - padMm)
  ctx.fillText(isbn[0], X(box.xMm + padMm + digitSpaceMm / 2), baseline)
  ctx.fillText(isbn.slice(1, 7), X(barsX + 24 * moduleMm), baseline)
  ctx.fillText(isbn.slice(7), X(barsX + 71 * moduleMm), baseline)
}

/* ---------------- tela principal ---------------- */

interface DragOverride {
  id: string
  chapterId: string
  pageIndex: number
  xMm: number
  yMm: number
  widthMm: number
  heightMm: number
}

interface DragState {
  kind: 'move' | 'corner' | 'right' | 'bottom'
  id: string
  chapterId: string
  /** Página física onde a imagem está agora (para o redimensionar). */
  physicalIndex: number
  /** Deslocamento do ponteiro dentro da imagem, em mm (arrastar). */
  grabXMm: number
  grabYMm: number
  aspect: number
  moved: boolean
  /** Posição/tamanho de partida, para clique sem arrasto não salvar à toa. */
  start: DragOverride
  last: DragOverride
}

export function BookDesignView({
  worldId,
  book,
  chapters: chaptersProp,
  onBack,
  onBookChange,
}: {
  worldId: string
  book: Book
  chapters: Chapter[]
  onBack: () => void
  onBookChange: (book: Book) => void
}) {
  const t = useT()
  const locale = useLocale((s) => s.locale)

  const [design, setDesign] = useState<BookDesign>(() => normalizeBookDesign(book.design))
  const [author, setAuthor] = useState(book.author)
  const [synopsis, setSynopsis] = useState(book.synopsis)
  // Editorial (0.6.50): ISBN salvo + rascunho do campo, ficha catalográfica.
  const [isbn, setIsbn] = useState(book.isbn)
  const [isbnDraft, setIsbnDraft] = useState(book.isbn)
  const [isbnMessage, setIsbnMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null)
  const [catalog, setCatalog] = useState<BookCatalog>(() => normalizeBookCatalog(book.catalog))
  const [coverMediaId, setCoverMediaId] = useState<string | null>(book.coverMediaId)
  const [backMediaId, setBackMediaId] = useState<string | null>(book.backMediaId)
  // Capítulos relidos do banco ao abrir: o texto salvo pelo autosave do
  // editor não volta para a lista do pai, então a prop pode estar velha.
  const [chapters, setChapters] = useState<Chapter[]>(chaptersProp)
  const [imagesByChapter, setImagesByChapter] = useState<Record<string, ChapterImage[]>>({})
  const [mediaItems, setMediaItems] = useState<MediaItem[]>([])
  const [mediaById, setMediaById] = useState<Record<string, MediaItem>>({})
  const [measure, setMeasure] = useState<TextMeasurer | null>(null)
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState<'miolo' | 'capa'>('miolo')
  const [scale, setScale] = useState(2.2) // px por mm
  const [picker, setPicker] = useState<PickerTarget | null>(null)
  const [pickerLoading, setPickerLoading] = useState(false)
  const [imageChapterId, setImageChapterId] = useState<string>('')
  const [selectedImageId, setSelectedImageId] = useState<string | null>(null)
  const [captionDraft, setCaptionDraft] = useState('')
  const [dragOverride, setDragOverride] = useState<DragOverride | null>(null)
  const [exporting, setExporting] = useState<string | null>(null)

  const designRef = useRef(design)
  designRef.current = design
  const authorRef = useRef(author)
  authorRef.current = author
  const synopsisRef = useRef(synopsis)
  synopsisRef.current = synopsis
  const catalogRef = useRef(catalog)
  catalogRef.current = catalog
  const saveTimers = useRef<{ design?: number; author?: number; synopsis?: number; caption?: number; catalog?: number }>({})
  const pendingSaves = useRef<{ design: boolean; author: boolean; synopsis: boolean; catalog: boolean }>({ design: false, author: false, synopsis: false, catalog: false })
  const fileInputRef = useRef<HTMLInputElement>(null)
  const fileTargetRef = useRef<PickerTarget>('cover')
  const previewRef = useRef<HTMLDivElement>(null)
  const pageRefs = useRef(new Map<number, HTMLDivElement>())
  const dragRef = useRef<DragState | null>(null)
  const dragRaf = useRef<number | null>(null)
  const dragPoint = useRef<{ x: number; y: number } | null>(null)

  const sortedChapters = useMemo(
    () => [...chapters].sort((a, b) => a.position - b.position || a.createdAt - b.createdAt),
    [chapters],
  )

  useEffect(() => {
    if (!imageChapterId && sortedChapters.length > 0) setImageChapterId(sortedChapters[0].id)
  }, [imageChapterId, sortedChapters])

  /* -------- carregamento inicial -------- */
  useEffect(() => {
    let alive = true
    void (async () => {
      try {
        const [measurer, freshChapters, images, media] = await Promise.all([
          loadMeasurer(),
          safeCall(t('writing.design.loadError'), () => window.atlas.books.chapters(book.id)),
          safeCall(t('writing.design.loadError'), () => window.atlas.books.chapterImages(book.id)),
          safeCall(t('writing.design.loadError'), () => window.atlas.media.list(worldId)),
        ])
        if (!alive) return
        setMeasure(() => measurer)
        setChapters(freshChapters)
        setImagesByChapter(images)
        setMediaItems(media)
        const byId: Record<string, MediaItem> = {}
        for (const item of media) byId[item.id] = item
        setMediaById(byId)
        // Arte/imagem que não está na biblioteca deste mundo: busca solta.
        const wanted = new Set<string>()
        if (book.coverMediaId) wanted.add(book.coverMediaId)
        if (book.backMediaId) wanted.add(book.backMediaId)
        for (const list of Object.values(images)) for (const img of list) wanted.add(img.mediaId)
        for (const id of wanted) {
          if (byId[id]) continue
          try {
            const item = await safeCall(t('writing.design.loadError'), () => window.atlas.media.get(id))
            if (alive && item) setMediaById((prev) => ({ ...prev, [item.id]: item }))
          } catch {
            // Mídia sumida: a prévia mostra a moldura no lugar.
          }
        }
      } catch {
        // safeCall já mostrou o toast.
      } finally {
        if (alive) setLoading(false)
      }
    })()
    return () => {
      alive = false
    }
    // Só na abertura (o pai remonta a tela por livro, com key).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book.id, worldId])

  /* -------- salvar (debounce curto, sem perder o que digita) -------- */
  const saveBookPatch = useCallback(
    async (patch: Parameters<typeof window.atlas.books.update>[1]) => {
      const saved = await safeCall(t('writing.design.saveError'), () => window.atlas.books.update(book.id, patch))
      onBookChange(saved)
      return saved
    },
    [book.id, onBookChange, t],
  )

  const flushSaves = useCallback(async () => {
    const timers = saveTimers.current
    window.clearTimeout(timers.design)
    window.clearTimeout(timers.author)
    window.clearTimeout(timers.synopsis)
    window.clearTimeout(timers.catalog)
    const pending = pendingSaves.current
    const patch: Parameters<typeof window.atlas.books.update>[1] = {}
    if (pending.design) patch.design = normalizeBookDesign(designRef.current)
    if (pending.author) patch.author = authorRef.current
    if (pending.synopsis) patch.synopsis = synopsisRef.current
    if (pending.catalog) patch.catalog = normalizeBookCatalog(catalogRef.current)
    pendingSaves.current = { design: false, author: false, synopsis: false, catalog: false }
    if (Object.keys(patch).length === 0) return
    try {
      await saveBookPatch(patch)
    } catch {
      // Toast já mostrado; o estado local continua na tela.
    }
  }, [saveBookPatch])

  // Ao desmontar (voltar/trocar de tela), tenta gravar o que ficou pendente.
  useEffect(() => {
    return () => {
      void flushSaves()
    }
  }, [flushSaves])

  const updateDesign = useCallback((mutate: (draft: BookDesign) => BookDesign) => {
    setDesign((prev) => normalizeBookDesign(mutate(structuredClone(prev))))
    pendingSaves.current.design = true
    window.clearTimeout(saveTimers.current.design)
    saveTimers.current.design = window.setTimeout(() => void flushSaves(), 450)
  }, [flushSaves])

  const updateAuthor = (value: string) => {
    setAuthor(value)
    pendingSaves.current.author = true
    window.clearTimeout(saveTimers.current.author)
    saveTimers.current.author = window.setTimeout(() => void flushSaves(), 600)
  }

  const updateSynopsis = (value: string) => {
    setSynopsis(value)
    pendingSaves.current.synopsis = true
    window.clearTimeout(saveTimers.current.synopsis)
    saveTimers.current.synopsis = window.setTimeout(() => void flushSaves(), 600)
  }

  const updateCatalog = (mutate: (draft: BookCatalog) => BookCatalog) => {
    setCatalog((prev) => normalizeBookCatalog(mutate(structuredClone(prev))))
    pendingSaves.current.catalog = true
    window.clearTimeout(saveTimers.current.catalog)
    saveTimers.current.catalog = window.setTimeout(() => void flushSaves(), 600)
  }

  /**
   * ISBN: só salva válido (dígito verificador conferido no núcleo);
   * inválido mostra o aviso e não salva nada. Vazio limpa o ISBN.
   */
  const saveIsbn = async () => {
    const draft = isbnDraft.trim()
    if (draft === '') {
      if (isbn !== '') {
        try {
          const saved = await saveBookPatch({ isbn: '' })
          setIsbn(saved.isbn)
          setIsbnDraft(saved.isbn)
        } catch {
          // Toast já mostrado.
        }
      }
      setIsbnMessage(null)
      return
    }
    const parsed = parseIsbn(draft)
    if (!parsed.ok) {
      setIsbnMessage({ kind: 'error', text: t('writing.design.isbnInvalid') })
      return
    }
    try {
      const saved = await saveBookPatch({ isbn: draft })
      setIsbn(saved.isbn)
      setIsbnDraft(saved.isbn)
      setIsbnMessage({
        kind: 'ok',
        text: t(parsed.fromIsbn10 ? 'writing.design.isbnConverted' : 'writing.design.isbnOk', { isbn: formatIsbn(saved.isbn) }),
      })
    } catch {
      setIsbnMessage({ kind: 'error', text: t('writing.design.isbnInvalid') })
    }
  }

  /* -------- paginação e capa (núcleo) -------- */
  const effectiveImages = useMemo(() => {
    if (!dragOverride) return imagesByChapter
    const next: Record<string, ChapterImage[]> = {}
    for (const [chapterId, list] of Object.entries(imagesByChapter)) {
      next[chapterId] = list.map((img) =>
        img.id === dragOverride.id
          ? { ...img, pageIndex: dragOverride.pageIndex, xMm: dragOverride.xMm, yMm: dragOverride.yMm, widthMm: dragOverride.widthMm, heightMm: dragOverride.heightMm }
          : img,
      )
    }
    return next
  }, [imagesByChapter, dragOverride])

  const layout = useMemo(() => {
    if (!measure) return null
    return layoutBook({
      title: book.title,
      author,
      chapters: sortedChapters.map((c) => ({ id: c.id, title: c.title, content: c.content })),
      imagesByChapter: effectiveImages,
      design,
      labels: { toc: t('pdf.book.toc'), chapter: t('pdf.book.chapter'), catalog: t('pdf.book.catalogCip') },
      measure,
      catalog: { data: catalog, isbn },
    })
  }, [measure, book.title, author, sortedChapters, effectiveImages, design, t, catalog, isbn])

  const layoutRef = useRef(layout)
  layoutRef.current = layout
  const scaleRef = useRef(scale)
  scaleRef.current = scale

  const pageCount = layout?.pageCount ?? 0
  const cover = useMemo<CoverLayout | null>(() => {
    if (!measure) return null
    return coverLayout(design, Math.max(1, pageCount), { title: book.title, author, synopsis, isbn }, measure)
  }, [measure, design, pageCount, book.title, author, synopsis, isbn])

  const selectedImage = useMemo(() => {
    if (!selectedImageId) return null
    for (const list of Object.values(imagesByChapter)) {
      const found = list.find((img) => img.id === selectedImageId)
      if (found) return found
    }
    return null
  }, [imagesByChapter, selectedImageId])

  useEffect(() => {
    setCaptionDraft(selectedImage?.caption ?? '')
  }, [selectedImageId]) // eslint-disable-line react-hooks/exhaustive-deps

  const saveCaption = useCallback(
    async (imageId: string, caption: string) => {
      try {
        const updated = await safeCall(t('writing.design.imageError'), () => window.atlas.books.updateChapterImage(imageId, { caption }))
        setImagesByChapter((prev) => {
          const next: Record<string, ChapterImage[]> = {}
          for (const [chapterId, list] of Object.entries(prev)) {
            next[chapterId] = list.map((img) => (img.id === updated.id ? updated : img))
          }
          return next
        })
      } catch {
        // Toast já mostrado.
      }
    },
    [t],
  )

  /* -------- arrastar e redimensionar imagens na página -------- */

  /**
   * Páginas onde uma imagem deste capítulo pode morar, com o pageIndex
   * que ela deve guardar em cada uma. No modo contínuo, a abertura do
   * capítulo divide a última página do anterior: essa página é o
   * pageIndex 0 do capítulo, mesmo o chapterPageIndex dela sendo do
   * capítulo anterior.
   */
  const candidatePages = useCallback(
    (chapterId: string): { page: BookPage; pageIndex: number }[] => {
      const current = layoutRef.current
      if (!current) return []
      const out: { page: BookPage; pageIndex: number }[] = []
      for (const page of current.pages) {
        if (page.chapterId === chapterId && page.chapterPageIndex !== null) {
          out.push({ page, pageIndex: page.chapterPageIndex })
        }
      }
      const chapterIndex = sortedChapters.findIndex((c) => c.id === chapterId)
      if (designRef.current.chapterStart === 'continuous' && chapterIndex > 0) {
        const startPhysical = (current.chapterStartPages[chapterIndex] ?? 1) - 1
        const shared = current.pages.find((p) => p.physicalIndex === startPhysical)
        if (shared && shared.chapterId !== chapterId) out.unshift({ page: shared, pageIndex: 0 })
      }
      return out
    },
    [sortedChapters],
  )

  /** Página do capítulo sob o ponteiro (ou a mais perto, no vão entre páginas). */
  const pageAtPoint = useCallback(
    (chapterId: string, clientX: number, clientY: number) => {
      let best: { page: BookPage; pageIndex: number; rect: DOMRect; distance: number } | null = null
      for (const candidate of candidatePages(chapterId)) {
        const el = pageRefs.current.get(candidate.page.physicalIndex)
        if (!el) continue
        const rect = el.getBoundingClientRect()
        const dx = clientX < rect.left ? rect.left - clientX : clientX > rect.right ? clientX - rect.right : 0
        const dy = clientY < rect.top ? rect.top - clientY : clientY > rect.bottom ? clientY - rect.bottom : 0
        const distance = dx * dx + dy * dy
        if (!best || distance < best.distance) best = { ...candidate, rect, distance }
        if (distance === 0) break
      }
      return best
    },
    [candidatePages],
  )

  const applyDragPoint = useCallback(
    (clientX: number, clientY: number): DragOverride | null => {
      const drag = dragRef.current
      if (!drag) return null
      const s = scaleRef.current
      const pageSize = bookPageSizeMm(designRef.current)
      const last = drag.last
      let next: DragOverride
      if (drag.kind === 'move') {
        const target = pageAtPoint(drag.chapterId, clientX, clientY)
        if (!target) return null
        const xMm = clamp((clientX - target.rect.left) / s - drag.grabXMm, 0, Math.max(0, pageSize.widthMm - last.widthMm))
        const yMm = clamp((clientY - target.rect.top) / s - drag.grabYMm, 0, Math.max(0, pageSize.heightMm - last.heightMm))
        next = { ...last, pageIndex: target.pageIndex, xMm: round1(xMm), yMm: round1(yMm) }
        drag.physicalIndex = target.page.physicalIndex
      } else {
        // Redimensionar fica na página onde a imagem está, mantendo a proporção.
        const el = pageRefs.current.get(drag.physicalIndex)
        if (!el) return null
        const rect = el.getBoundingClientRect()
        const pointerXMm = (clientX - rect.left) / s
        const pointerYMm = (clientY - rect.top) / s
        let widthMm = last.widthMm
        if (drag.kind === 'corner') {
          widthMm = Math.max(pointerXMm - last.xMm, (pointerYMm - last.yMm) * drag.aspect)
        } else if (drag.kind === 'right') {
          widthMm = pointerXMm - last.xMm
        } else {
          widthMm = (pointerYMm - last.yMm) * drag.aspect
        }
        widthMm = clamp(widthMm, 15, pageSize.widthMm - last.xMm)
        let heightMm = widthMm / drag.aspect
        if (last.yMm + heightMm > pageSize.heightMm) {
          heightMm = Math.max(10, pageSize.heightMm - last.yMm)
          widthMm = heightMm * drag.aspect
        }
        next = { ...last, widthMm: round1(widthMm), heightMm: round1(heightMm) }
      }
      drag.last = next
      drag.moved = true
      return next
    },
    [pageAtPoint],
  )

  const startDrag = (
    e: React.PointerEvent,
    kind: DragState['kind'],
    page: BookPage,
    image: { id: string; xMm: number; yMm: number; widthMm: number; heightMm: number },
    chapterId: string,
    pageIndex: number,
  ) => {
    if (e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()
    setSelectedImageId(image.id)
    const el = pageRefs.current.get(page.physicalIndex)
    const rect = el?.getBoundingClientRect()
    const s = scaleRef.current
    dragRef.current = {
      kind,
      id: image.id,
      chapterId,
      physicalIndex: page.physicalIndex,
      grabXMm: rect ? (e.clientX - rect.left) / s - image.xMm : 0,
      grabYMm: rect ? (e.clientY - rect.top) / s - image.yMm : 0,
      aspect: image.heightMm > 0 ? image.widthMm / image.heightMm : 4 / 3,
      moved: false,
      start: { id: image.id, chapterId, pageIndex, xMm: image.xMm, yMm: image.yMm, widthMm: image.widthMm, heightMm: image.heightMm },
      last: { id: image.id, chapterId, pageIndex, xMm: image.xMm, yMm: image.yMm, widthMm: image.widthMm, heightMm: image.heightMm },
    }
    // A captura vai para o container da prévia (estável): a imagem pode
    // mudar de página no meio do arrasto e o elemento dela é recriado em
    // outra página — capturar nela perderia o ponteiro. Capturar aqui só
    // acontece depois do pointerdown na imagem/alça, então nenhum clique
    // de botão é roubado (lição dos quadros).
    previewRef.current?.setPointerCapture(e.pointerId)
  }

  const onPreviewPointerMove = (e: React.PointerEvent) => {
    if (!dragRef.current) return
    dragPoint.current = { x: e.clientX, y: e.clientY }
    if (dragRaf.current !== null) return
    dragRaf.current = requestAnimationFrame(() => {
      dragRaf.current = null
      const point = dragPoint.current
      if (!point || !dragRef.current) return
      const next = applyDragPoint(point.x, point.y)
      if (next) setDragOverride(next)
    })
  }

  const finishDrag = async (e: React.PointerEvent) => {
    const drag = dragRef.current
    if (!drag) return
    dragRef.current = null
    if (dragRaf.current !== null) {
      cancelAnimationFrame(dragRaf.current)
      dragRaf.current = null
    }
    // Aplica o ponto final antes de salvar (o rAF pode não ter rodado).
    dragRef.current = drag
    const final = applyDragPoint(e.clientX, e.clientY) ?? drag.last
    dragRef.current = null
    const unchanged =
      final.pageIndex === drag.start.pageIndex &&
      final.xMm === drag.start.xMm &&
      final.yMm === drag.start.yMm &&
      final.widthMm === drag.start.widthMm &&
      final.heightMm === drag.start.heightMm
    if (!drag.moved || unchanged) {
      setDragOverride(null)
      return
    }
    setDragOverride(final)
    try {
      const updated = await safeCall(t('writing.design.imageError'), () =>
        window.atlas.books.updateChapterImage(drag.id, {
          pageIndex: final.pageIndex,
          xMm: final.xMm,
          yMm: final.yMm,
          widthMm: final.widthMm,
          heightMm: final.heightMm,
        }),
      )
      setImagesByChapter((prev) => {
        const next: Record<string, ChapterImage[]> = {}
        for (const [chapterId, list] of Object.entries(prev)) {
          next[chapterId] = list.map((img) => (img.id === updated.id ? updated : img))
        }
        return next
      })
    } catch {
      // Toast já mostrado; limpar o override volta à posição salva.
    } finally {
      setDragOverride(null)
    }
  }

  const cancelDrag = () => {
    dragRef.current = null
    if (dragRaf.current !== null) cancelAnimationFrame(dragRaf.current)
    dragRaf.current = null
    setDragOverride(null)
  }

  /* -------- escolher / importar / tirar imagens -------- */

  const rememberMedia = useCallback((item: MediaItem) => {
    setMediaById((prev) => ({ ...prev, [item.id]: item }))
    setMediaItems((prev) => (prev.some((m) => m.id === item.id) ? prev : [item, ...prev]))
  }, [])

  const openPicker = async (target: PickerTarget) => {
    setPicker(target)
    setPickerLoading(true)
    try {
      const media = await safeCall(t('writing.design.loadError'), () => window.atlas.media.list(worldId))
      setMediaItems(media)
      setMediaById((prev) => {
        const next = { ...prev }
        for (const item of media) next[item.id] = item
        return next
      })
    } catch {
      // Toast já mostrado; a grade mostra o que já tinha.
    } finally {
      setPickerLoading(false)
    }
  }

  const setCoverArt = async (target: 'cover' | 'back', mediaId: string | null) => {
    if (target === 'cover') setCoverMediaId(mediaId)
    else setBackMediaId(mediaId)
    try {
      await saveBookPatch(target === 'cover' ? { coverMediaId: mediaId } : { backMediaId: mediaId })
    } catch {
      // Toast já mostrado.
    }
  }

  const addImageToChapter = async (item: MediaItem) => {
    const chapterId = imageChapterId || sortedChapters[0]?.id
    if (!chapterId) return
    const natural = await naturalSize(item)
    const aspect = natural.width / Math.max(1, natural.height)
    const pageSize = bookPageSizeMm(design)
    const contentWidth = pageSize.widthMm - design.marginsMm.inner - design.marginsMm.outer
    const contentHeight = pageSize.heightMm - design.marginsMm.top - design.marginsMm.bottom
    let widthMm = Math.min(55, contentWidth)
    let heightMm = widthMm / aspect
    if (heightMm > contentHeight) {
      heightMm = contentHeight
      widthMm = heightMm * aspect
    }
    try {
      const created = await safeCall(t('writing.design.imageError'), () =>
        window.atlas.books.addChapterImage(chapterId, {
          mediaId: item.id,
          pageIndex: 0,
          xMm: round1(design.marginsMm.inner),
          yMm: round1(design.marginsMm.top),
          widthMm: round1(widthMm),
          heightMm: round1(heightMm),
          caption: '',
        }),
      )
      setImagesByChapter((prev) => ({ ...prev, [chapterId]: [...(prev[chapterId] ?? []), created] }))
      setSelectedImageId(created.id)
      setTab('miolo')
      // Rola até a abertura do capítulo para a imagem nova aparecer.
      const chapterIndex = sortedChapters.findIndex((c) => c.id === chapterId)
      const startPhysical = (layoutRef.current?.chapterStartPages[chapterIndex] ?? 1) - 1
      requestAnimationFrame(() => {
        pageRefs.current.get(startPhysical)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      })
    } catch {
      // Toast já mostrado.
    }
  }

  const pickImage = async (target: PickerTarget, item: MediaItem) => {
    rememberMedia(item)
    setPicker(null)
    if (target === 'chapter') await addImageToChapter(item)
    else await setCoverArt(target, item.id)
  }

  const importImage = async (target: PickerTarget, file: File) => {
    try {
      const filePath = window.atlas.media.getPathForFile(file)
      const item = await safeCall(t('media.importError'), () => window.atlas.media.store({ worldId, filePath }))
      await pickImage(target, item)
    } catch {
      // Toast já mostrado.
    }
  }

  const removeChapterImage = async (image: ChapterImage) => {
    try {
      await safeCall(t('writing.design.imageError'), () => window.atlas.books.removeChapterImage(image.id))
      setImagesByChapter((prev) => ({
        ...prev,
        [image.chapterId]: (prev[image.chapterId] ?? []).filter((img) => img.id !== image.id),
      }))
      if (selectedImageId === image.id) setSelectedImageId(null)
    } catch {
      // Toast já mostrado.
    }
  }

  /* -------- exportar -------- */

  const runExport = async (kind: 'pdf' | 'epub' | 'coverPdf' | 'coverPng' | 'barcodePng') => {
    if (exporting) return
    setExporting(kind)
    try {
      await flushSaves()
      let result: { cancelled: boolean; path?: string }
      if (kind === 'pdf') {
        result = await safeCall(t('writing.design.exportError'), () => window.atlas.exports.bookPdf(book.id))
      } else if (kind === 'epub') {
        result = await safeCall(t('writing.design.exportError'), () => window.atlas.exports.bookEpub(book.id))
      } else if (kind === 'coverPdf') {
        result = await safeCall(t('writing.design.exportError'), () => window.atlas.exports.bookCoverPdf(book.id))
      } else if (kind === 'coverPng') {
        const png = await renderCoverPng()
        if (!png) return
        result = await safeCall(t('writing.design.exportError'), () => window.atlas.exports.bookCoverPng(book.id, png))
      } else {
        const png = await renderBarcodePng()
        if (!png) return
        result = await safeCall(t('writing.design.exportError'), () => window.atlas.exports.bookBarcodePng(book.id, png))
      }
      if (!result.cancelled && result.path) {
        useUi.getState().showToast(t('writing.design.exported', { path: result.path }))
      }
    } catch {
      // Toast já mostrado.
    } finally {
      setExporting(null)
    }
  }

  /** Desenha a capa aberta num canvas a 300 dpi (a mesma geometria da prévia). */
  const renderCoverPng = async (): Promise<Uint8Array | null> => {
    if (!cover) return null
    const pxPerMm = 300 / 25.4
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(cover.widthMm * pxPerMm)
    canvas.height = Math.round(cover.heightMm * pxPerMm)
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      useUi.getState().showToast(t('writing.design.exportError'))
      return null
    }
    const X = (mm: number) => mm * pxPerMm
    ctx.fillStyle = design.cover.bgColor
    ctx.fillRect(0, 0, canvas.width, canvas.height)

    const loadBitmap = async (mediaId: string | null): Promise<ImageBitmap | null> => {
      if (!mediaId) return null
      let item: MediaItem | undefined = mediaById[mediaId]
      if (!item) {
        item = (await safeCall(t('writing.design.exportError'), () => window.atlas.media.get(mediaId))) ?? undefined
        if (item) rememberMedia(item)
      }
      if (!item) throw new Error('media missing')
      const response = await fetch(mediaUrl(item.filePath))
      if (!response.ok) throw new Error('media fetch failed')
      const blob = await response.blob()
      return createImageBitmap(blob)
    }

    const drawArt = async (mediaId: string | null, rect: CoverLayout['frontArt']) => {
      const bitmap = await loadBitmap(mediaId)
      if (!bitmap) return
      // Cover fit: preenche o painel e corta o excesso, centrado.
      const scaleArt = Math.max(rect.widthMm / bitmap.width, rect.heightMm / bitmap.height)
      const wMm = bitmap.width * scaleArt
      const hMm = bitmap.height * scaleArt
      ctx.save()
      ctx.beginPath()
      ctx.rect(X(rect.xMm), X(rect.yMm), X(rect.widthMm), X(rect.heightMm))
      ctx.clip()
      ctx.drawImage(bitmap, X(rect.xMm + (rect.widthMm - wMm) / 2), X(rect.yMm + (rect.heightMm - hMm) / 2), X(wMm), X(hMm))
      ctx.restore()
      bitmap.close()
    }

    try {
      await drawArt(backMediaId, cover.backArt)
      await drawArt(coverMediaId, cover.frontArt)
    } catch {
      useUi.getState().showToast(t('writing.design.exportError'))
      return null
    }
    // Lombada e orelhas por cima da arte (igual ao PDF da capa).
    ctx.fillStyle = design.cover.bgColor
    for (const panel of cover.panels) {
      if (panel.kind === 'spine' || panel.kind.startsWith('flap')) {
        ctx.fillRect(X(panel.xMm), 0, X(panel.widthMm), canvas.height)
      }
    }
    ctx.fillStyle = design.cover.textColor
    ctx.textAlign = 'center'
    for (const line of cover.texts) {
      const sizePx = (line.sizePt * 300) / 72
      ctx.font = `${line.italic ? 'italic ' : ''}${line.bold ? 'bold ' : ''}${sizePx}px ${FONT_CSS[design.fontFamily]}`
      const text = sanitizeWinAnsi(line.text)
      if (line.rotated) {
        ctx.save()
        ctx.translate(X(line.centerXMm), X(line.baselineYMm))
        ctx.rotate(-Math.PI / 2)
        ctx.textBaseline = 'middle'
        ctx.fillText(text, 0, 0)
        ctx.restore()
      } else {
        ctx.textBaseline = 'alphabetic'
        ctx.fillText(text, X(line.centerXMm), X(line.baselineYMm))
      }
    }
    if (cover.barcode) {
      const b = cover.barcode
      if (b.isbn) {
        drawEan13Canvas(ctx, b, b.isbn, pxPerMm)
      } else {
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(X(b.xMm), X(b.yMm), X(b.widthMm), X(b.heightMm))
        ctx.fillStyle = '#333333'
        ctx.font = `${(9 * 300) / 72}px ${FONT_CSS.sans}`
        ctx.textBaseline = 'middle'
        ctx.fillText('ISBN', X(b.xMm + b.widthMm / 2), X(b.yMm + b.heightMm / 2))
      }
    }
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
    if (!blob) {
      useUi.getState().showToast(t('writing.design.exportError'))
      return null
    }
    return new Uint8Array(await blob.arrayBuffer())
  }

  /** Imagem só do código de barras (PNG a 300 dpi, caixinha de 44 × 27 mm). */
  const renderBarcodePng = async (): Promise<Uint8Array | null> => {
    if (!isbn) return null
    const pxPerMm = 300 / 25.4
    const box = { xMm: 0, yMm: 0, widthMm: 44, heightMm: 27 }
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(box.widthMm * pxPerMm)
    canvas.height = Math.round(box.heightMm * pxPerMm)
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      useUi.getState().showToast(t('writing.design.exportError'))
      return null
    }
    drawEan13Canvas(ctx, box, isbn, pxPerMm)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
    if (!blob) {
      useUi.getState().showToast(t('writing.design.exportError'))
      return null
    }
    return new Uint8Array(await blob.arrayBuffer())
  }

  /* -------- desenho da prévia -------- */

  const imageOwner = useMemo(() => {
    const map = new Map<string, { chapterId: string; pageIndex: number }>()
    for (const [chapterId, list] of Object.entries(effectiveImages)) {
      for (const img of list) map.set(img.id, { chapterId, pageIndex: img.pageIndex })
    }
    return map
  }, [effectiveImages])

  const renderLine = (line: PlacedLine, key: string, color = '#1c1a17') => (
    <span
      key={key}
      className="absolute whitespace-pre"
      style={{
        left: line.xMm * scale,
        top: (line.baselineYMm - line.sizePt * MM_PER_PT) * scale,
        fontSize: line.sizePt * MM_PER_PT * scale,
        lineHeight: 1,
        fontFamily: FONT_CSS[line.family],
        fontWeight: line.bold ? 700 : 400,
        fontStyle: line.italic ? 'italic' : 'normal',
        wordSpacing: line.wordSpacingMm > 0 ? line.wordSpacingMm * scale : undefined,
        color,
      }}
    >
      {line.text}
    </span>
  )

  const renderPage = (page: BookPage) => {
    const headerLine: PlacedLine | null = page.header
      ? {
          text: page.header,
          xMm: page.centerXMm,
          baselineYMm: (design.kdp.enabled && design.kdp.bleed ? 3.175 : 0) + design.marginsMm.top * 0.55,
          sizePt: 9,
          family: design.fontFamily,
          bold: false,
          italic: true,
          widthMm: 0,
          wordSpacingMm: 0,
        }
      : null
    const folioLine: PlacedLine | null =
      page.folio !== null
        ? {
            text: String(page.folio),
            xMm: page.centerXMm,
            baselineYMm: page.heightMm - (design.kdp.enabled && design.kdp.bleed ? 3.175 : 0) - design.marginsMm.bottom * 0.5,
            sizePt: 9.5,
            family: design.fontFamily,
            bold: false,
            italic: false,
            widthMm: 0,
            wordSpacingMm: 0,
          }
        : null
    return (
      <div
        key={page.physicalIndex}
        ref={(el) => {
          if (el) pageRefs.current.set(page.physicalIndex, el)
          else pageRefs.current.delete(page.physicalIndex)
        }}
        className="relative flex-none bg-white shadow-lg"
        style={{ width: page.widthMm * scale, height: page.heightMm * scale }}
      >
        {page.boxes.map((box, i) => (
          <div
            key={`box${i}`}
            className="absolute border border-neutral-800"
            style={{ left: box.xMm * scale, top: box.yMm * scale, width: box.widthMm * scale, height: box.heightMm * scale }}
          />
        ))}
        {page.lines.map((line, i) => renderLine(line, `l${i}`))}
        {headerLine && (
          <span
            className="absolute whitespace-pre"
            style={{
              left: headerLine.xMm * scale,
              top: (headerLine.baselineYMm - headerLine.sizePt * MM_PER_PT) * scale,
              transform: 'translateX(-50%)',
              fontSize: headerLine.sizePt * MM_PER_PT * scale,
              lineHeight: 1,
              fontFamily: FONT_CSS[headerLine.family],
              fontStyle: 'italic',
              color: '#6b675f',
            }}
          >
            {headerLine.text}
          </span>
        )}
        {folioLine && (
          <span
            className="absolute whitespace-pre"
            style={{
              left: folioLine.xMm * scale,
              top: (folioLine.baselineYMm - folioLine.sizePt * MM_PER_PT) * scale,
              transform: 'translateX(-50%)',
              fontSize: folioLine.sizePt * MM_PER_PT * scale,
              lineHeight: 1,
              fontFamily: FONT_CSS[folioLine.family],
              color: '#6b675f',
            }}
          >
            {folioLine.text}
          </span>
        )}
        {page.images.map((image) => {
          const owner = imageOwner.get(image.id)
          const item = mediaById[image.mediaId]
          const selected = selectedImageId === image.id
          const dragging = dragOverride?.id === image.id
          const captionHmm = image.captionLines.length > 0 ? 3.2 + image.captionLines.length * 8.5 * 1.3 * MM_PER_PT : 0
          return (
            <div key={image.id}>
              {image.captionLines.map((line, i) => renderLine(line, `cap${image.id}-${i}`, '#6b675f'))}
              <div
                data-book-image={image.id}
                className="absolute touch-none select-none"
                style={{
                  left: image.xMm * scale,
                  top: image.yMm * scale,
                  width: image.widthMm * scale,
                  height: image.heightMm * scale,
                  cursor: dragging ? 'grabbing' : 'move',
                  outline: selected ? '2px solid var(--accent)' : undefined,
                  outlineOffset: 2,
                  zIndex: selected ? 20 : 10,
                }}
                title={t('writing.design.imageHint')}
                onPointerDown={(e) => {
                  if (owner) startDrag(e, 'move', page, image, owner.chapterId, owner.pageIndex)
                }}
              >
                {item ? (
                  <img
                    src={mediaUrl(item.filePath)}
                    alt={item.name}
                    draggable={false}
                    className="pointer-events-none h-full w-full"
                    style={{ objectFit: 'fill' }}
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center border border-dashed border-neutral-400 bg-neutral-100 text-xs text-neutral-500">
                    {t('writing.design.noImage')}
                  </div>
                )}
                {selected && owner && (
                  <>
                    <div
                      className="absolute right-0 top-0 h-full w-2 cursor-ew-resize touch-none"
                      style={{ transform: 'translateX(50%)' }}
                      onPointerDown={(e) => startDrag(e, 'right', page, image, owner.chapterId, owner.pageIndex)}
                    />
                    <div
                      className="absolute bottom-0 left-0 h-2 w-full cursor-ns-resize touch-none"
                      style={{ transform: 'translateY(50%)' }}
                      onPointerDown={(e) => startDrag(e, 'bottom', page, image, owner.chapterId, owner.pageIndex)}
                    />
                    <div
                      className="absolute bottom-0 right-0 h-3.5 w-3.5 cursor-nwse-resize touch-none rounded-sm border border-white shadow"
                      style={{ transform: 'translate(50%, 50%)', background: 'var(--accent)' }}
                      title={t('writing.design.imageHint')}
                      onPointerDown={(e) => startDrag(e, 'corner', page, image, owner.chapterId, owner.pageIndex)}
                    />
                  </>
                )}
                {selected && !dragging && selectedImage && (
                  <div
                    className="absolute left-0 z-30 flex items-center gap-1 rounded-lg border border-line bg-panel p-1.5 shadow-lg"
                    style={{ top: (image.heightMm + captionHmm + 2) * scale, width: clamp(image.widthMm * scale, 210, 300) }}
                    onPointerDown={(e) => e.stopPropagation()}
                  >
                    <input
                      className={`${inputClass} min-w-0 flex-1`}
                      value={captionDraft}
                      placeholder={t('writing.design.captionPlaceholder')}
                      aria-label={t('writing.design.caption')}
                      onChange={(e) => {
                        setCaptionDraft(e.target.value)
                        window.clearTimeout(saveTimers.current.caption)
                        const imageId = selectedImage.id
                        const caption = e.target.value
                        saveTimers.current.caption = window.setTimeout(() => void saveCaption(imageId, caption), 600)
                      }}
                      onBlur={() => {
                        window.clearTimeout(saveTimers.current.caption)
                        if (captionDraft !== selectedImage.caption) void saveCaption(selectedImage.id, captionDraft)
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
                      }}
                    />
                    <button
                      className="shrink-0 rounded border border-line bg-raised px-2 py-1.5 text-sm text-danger"
                      title={t('writing.design.deleteImage')}
                      aria-label={t('writing.design.deleteImage')}
                      onClick={() => void removeChapterImage(selectedImage)}
                    >
                      ×
                    </button>
                  </div>
                )}
              </div>
            </div>
          )
        })}
      </div>
    )
  }

  const renderCover = () => {
    if (!cover) return <p className="text-muted">{t('common.loading')}</p>
    const coverItem = coverMediaId ? mediaById[coverMediaId] : undefined
    const backItem = backMediaId ? mediaById[backMediaId] : undefined
    const artImg = (item: MediaItem | undefined, rect: CoverLayout['frontArt'], alt: string) =>
      item ? (
        <img
          src={mediaUrl(item.filePath)}
          alt={alt}
          draggable={false}
          className="absolute object-cover"
          style={{ left: rect.xMm * scale, top: rect.yMm * scale, width: rect.widthMm * scale, height: rect.heightMm * scale }}
        />
      ) : null
    const fmt = (value: number) => new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(value)
    return (
      <div className="flex flex-col items-center gap-3">
        <div
          className="relative flex-none shadow-lg"
          style={{ width: cover.widthMm * scale, height: cover.heightMm * scale, background: design.cover.bgColor }}
        >
          {artImg(backItem, cover.backArt, t('writing.design.backArt'))}
          {artImg(coverItem, cover.frontArt, t('writing.design.coverArt'))}
          {cover.panels
            .filter((panel) => panel.kind === 'spine' || panel.kind.startsWith('flap'))
            .map((panel) => (
              <div
                key={panel.kind}
                className="absolute top-0 h-full"
                style={{ left: panel.xMm * scale, width: panel.widthMm * scale, background: design.cover.bgColor }}
              />
            ))}
          {cover.texts.map((line, i) =>
            line.rotated ? (
              <span
                key={i}
                className="absolute whitespace-pre"
                style={{
                  left: line.centerXMm * scale,
                  top: line.baselineYMm * scale,
                  transform: 'translate(-50%, -50%) rotate(-90deg)',
                  fontSize: line.sizePt * MM_PER_PT * scale,
                  lineHeight: 1,
                  fontFamily: FONT_CSS[design.fontFamily],
                  fontWeight: line.bold ? 700 : 400,
                  fontStyle: line.italic ? 'italic' : 'normal',
                  color: design.cover.textColor,
                }}
              >
                {line.text}
              </span>
            ) : (
              <span
                key={i}
                className="absolute whitespace-pre"
                style={{
                  left: line.centerXMm * scale,
                  top: (line.baselineYMm - line.sizePt * MM_PER_PT) * scale,
                  transform: 'translateX(-50%)',
                  fontSize: line.sizePt * MM_PER_PT * scale,
                  lineHeight: 1,
                  fontFamily: FONT_CSS[design.fontFamily],
                  fontWeight: line.bold ? 700 : 400,
                  fontStyle: line.italic ? 'italic' : 'normal',
                  color: design.cover.textColor,
                }}
              >
                {line.text}
              </span>
            ),
          )}
          {cover.barcode &&
            (cover.barcode.isbn ? (
              <BarcodePreview box={cover.barcode} isbn={cover.barcode.isbn} scale={scale} />
            ) : (
              <div
                className="absolute flex items-center justify-center bg-white"
                style={{
                  left: cover.barcode.xMm * scale,
                  top: cover.barcode.yMm * scale,
                  width: cover.barcode.widthMm * scale,
                  height: cover.barcode.heightMm * scale,
                  fontSize: 9 * MM_PER_PT * scale,
                  fontFamily: FONT_CSS.sans,
                  color: '#333333',
                }}
              >
                ISBN
              </div>
            ))}
          {/* Guias: corte (sangria) e dobras dos painéis. */}
          <div
            className="pointer-events-none absolute border border-dashed border-white/50"
            style={{
              left: cover.bleedMm * scale,
              top: cover.bleedMm * scale,
              width: (cover.widthMm - cover.bleedMm * 2) * scale,
              height: (cover.heightMm - cover.bleedMm * 2) * scale,
            }}
          />
          {cover.panels
            .filter((panel) => panel.xMm > cover.bleedMm)
            .map((panel) => (
              <div
                key={`guide-${panel.kind}`}
                className="pointer-events-none absolute top-0 h-full border-l border-dashed border-white/50"
                style={{ left: panel.xMm * scale }}
              />
            ))}
        </div>
        <p className="text-sm text-muted">{t('writing.design.coverSize', { width: fmt(cover.widthMm), height: fmt(cover.heightMm) })}</p>
      </div>
    )
  }

  /* -------- painel de ajustes -------- */

  const estimatedSpine = estimateSpineMm(Math.max(1, pageCount))
  const fmtMm = (value: number) => new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(value)

  const artField = (label: string, target: 'cover' | 'back', mediaId: string | null) => {
    const item = mediaId ? mediaById[mediaId] : undefined
    return (
      <div className="flex flex-col gap-1">
        <span className="text-sm text-muted">{label}</span>
        {item ? (
          <img src={mediaUrl(item.filePath)} alt={item.name} className="h-24 w-full rounded-lg border border-line object-cover" draggable={false} />
        ) : (
          <p className="rounded-lg border border-dashed border-line px-2.5 py-2 text-sm text-muted">{t('writing.design.noImage')}</p>
        )}
        <div className="flex flex-wrap gap-1.5">
          <button className={buttonClass} onClick={() => void openPicker(target)}>
            {t('writing.design.chooseImage')}
          </button>
          <button
            className={buttonClass}
            onClick={() => {
              fileTargetRef.current = target
              fileInputRef.current?.click()
            }}
          >
            {t('writing.design.importImage')}
          </button>
          {mediaId && (
            <button className={`${buttonClass} text-danger`} onClick={() => void setCoverArt(target, null)}>
              {t('writing.design.removeImage')}
            </button>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      {/* Cabeçalho */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          className={buttonClass}
          onClick={() => {
            void flushSaves().then(onBack)
          }}
        >
          ← {t('writing.design.back')}
        </button>
        <h2 className="min-w-0 truncate font-serif text-2xl">
          {t('writing.design.title')} — {book.title}
        </h2>
        <div className="ml-auto flex items-center gap-2">
          <div className="flex gap-1 rounded-lg bg-raised p-1" role="tablist" aria-label={t('writing.design.title')}>
            <button
              role="tab"
              aria-selected={tab === 'miolo'}
              className={`rounded-md px-3 py-1.5 text-sm ${tab === 'miolo' ? 'bg-accent font-medium text-accent-ink' : 'text-muted hover:text-ink'}`}
              onClick={() => setTab('miolo')}
            >
              {t('writing.design.tabMiolo')}
            </button>
            <button
              role="tab"
              aria-selected={tab === 'capa'}
              className={`rounded-md px-3 py-1.5 text-sm ${tab === 'capa' ? 'bg-accent font-medium text-accent-ink' : 'text-muted hover:text-ink'}`}
              onClick={() => setTab('capa')}
            >
              {t('writing.design.tabCover')}
            </button>
          </div>
          <span className="text-sm text-muted">{t('writing.design.pages', { count: pageCount })}</span>
          <button className={buttonClass} aria-label={t('writing.design.zoomOut')} title={t('writing.design.zoomOut')} onClick={() => setScale((s) => clamp(s / 1.2, 0.9, 5))}>
            −
          </button>
          <span className="w-12 text-center text-sm text-muted">{Math.round((scale / 2.2) * 100)}%</span>
          <button className={buttonClass} aria-label={t('writing.design.zoomIn')} title={t('writing.design.zoomIn')} onClick={() => setScale((s) => clamp(s * 1.2, 0.9, 5))}>
            +
          </button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 gap-4">
        {/* Painel de ajustes */}
        <aside className="flex w-80 shrink-0 flex-col gap-3 overflow-auto pr-1" aria-label={t('writing.design.title')}>
          <Section title={t('writing.design.sectionPage')}>
            <Field label={t('writing.design.pageSize')}>
              <select
                className={inputClass}
                value={design.pageSize}
                disabled={design.kdp.enabled}
                aria-label={t('writing.design.pageSize')}
                onChange={(e) => updateDesign((d) => ({ ...d, pageSize: e.target.value as BookPageSize }))}
              >
                <option value="14x21">{t('writing.design.size14x21')}</option>
                <option value="16x23">{t('writing.design.size16x23')}</option>
                <option value="a5">{t('writing.design.sizeA5')}</option>
                <option value="a4">{t('writing.design.sizeA4')}</option>
                <option value="6x9">{t('writing.design.size6x9')}</option>
              </select>
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <NumberField label={t('writing.design.marginTop')} value={design.marginsMm.top} step={1} min={8} max={60} onChange={(v) => updateDesign((d) => ({ ...d, marginsMm: { ...d.marginsMm, top: v } }))} />
              <NumberField label={t('writing.design.marginBottom')} value={design.marginsMm.bottom} step={1} min={8} max={60} onChange={(v) => updateDesign((d) => ({ ...d, marginsMm: { ...d.marginsMm, bottom: v } }))} />
              <NumberField label={t('writing.design.marginInner')} value={design.marginsMm.inner} step={1} min={8} max={60} onChange={(v) => updateDesign((d) => ({ ...d, marginsMm: { ...d.marginsMm, inner: v } }))} />
              <NumberField label={t('writing.design.marginOuter')} value={design.marginsMm.outer} step={0.5} min={6} max={60} onChange={(v) => updateDesign((d) => ({ ...d, marginsMm: { ...d.marginsMm, outer: v } }))} />
            </div>
          </Section>

          <Section title={t('writing.design.sectionText')}>
            <Field label={t('writing.design.font')}>
              <select
                className={inputClass}
                value={design.fontFamily}
                aria-label={t('writing.design.font')}
                onChange={(e) => updateDesign((d) => ({ ...d, fontFamily: e.target.value as BookFontFamily }))}
              >
                <option value="serif">{t('writing.design.fontSerif')}</option>
                <option value="sans">{t('writing.design.fontSans')}</option>
                <option value="mono">{t('writing.design.fontMono')}</option>
              </select>
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <NumberField label={t('writing.design.fontSize')} value={design.fontSizePt} step={0.5} min={8} max={20} onChange={(v) => updateDesign((d) => ({ ...d, fontSizePt: v }))} />
              <NumberField label={t('writing.design.lineHeight')} value={design.lineHeight} step={0.05} min={1.1} max={2.2} onChange={(v) => updateDesign((d) => ({ ...d, lineHeight: v }))} />
              <NumberField label={t('writing.design.paragraphSpacing')} value={design.paragraphSpacingMm} step={0.5} min={0} max={15} onChange={(v) => updateDesign((d) => ({ ...d, paragraphSpacingMm: v }))} />
              <NumberField label={t('writing.design.firstLineIndent')} value={design.firstLineIndentMm} step={0.5} min={0} max={25} onChange={(v) => updateDesign((d) => ({ ...d, firstLineIndentMm: v }))} />
            </div>
            <Field label={t('writing.design.align')}>
              <select
                className={inputClass}
                value={design.align}
                aria-label={t('writing.design.align')}
                onChange={(e) => updateDesign((d) => ({ ...d, align: e.target.value as BookDesign['align'] }))}
              >
                <option value="justify">{t('writing.design.alignJustify')}</option>
                <option value="left">{t('writing.design.alignLeft')}</option>
              </select>
            </Field>
          </Section>

          <Section title={t('writing.design.sectionChapters')}>
            <Field label={t('writing.design.chapterStart')}>
              <select
                className={inputClass}
                value={design.chapterStart}
                aria-label={t('writing.design.chapterStart')}
                onChange={(e) => updateDesign((d) => ({ ...d, chapterStart: e.target.value as BookDesign['chapterStart'] }))}
              >
                <option value="page">{t('writing.design.chapterStartPage')}</option>
                <option value="continuous">{t('writing.design.chapterStartContinuous')}</option>
              </select>
            </Field>
            <NumberField label={t('writing.design.chapterTitleSize')} value={design.chapterTitleSizePt} step={1} min={12} max={36} onChange={(v) => updateDesign((d) => ({ ...d, chapterTitleSizePt: v }))} />
            <Toggle label={t('writing.design.chapterNumber')} checked={design.chapterNumber} onChange={(v) => updateDesign((d) => ({ ...d, chapterNumber: v }))} />
            <Toggle label={t('writing.design.ornament')} checked={design.ornament} onChange={(v) => updateDesign((d) => ({ ...d, ornament: v }))} />
            <Toggle label={t('writing.design.pageNumbers')} checked={design.pageNumbers} onChange={(v) => updateDesign((d) => ({ ...d, pageNumbers: v }))} />
            <Toggle label={t('writing.design.header')} checked={design.header} onChange={(v) => updateDesign((d) => ({ ...d, header: v }))} />
            <Toggle label={t('writing.design.titlePage')} checked={design.titlePage} onChange={(v) => updateDesign((d) => ({ ...d, titlePage: v }))} />
            <Toggle label={t('writing.design.toc')} checked={design.toc} onChange={(v) => updateDesign((d) => ({ ...d, toc: v }))} />
          </Section>

          <Section title={t('writing.design.sectionCover')}>
            <Field label={t('writing.design.author')}>
              <input
                className={inputClass}
                value={author}
                placeholder={t('writing.design.authorPlaceholder')}
                aria-label={t('writing.design.author')}
                onChange={(e) => updateAuthor(e.target.value)}
                onBlur={() => void flushSaves()}
              />
            </Field>
            <Field label={t('writing.design.synopsis')}>
              <textarea
                className={`${inputClass} min-h-24 resize-y`}
                value={synopsis}
                placeholder={t('writing.design.synopsisPlaceholder')}
                aria-label={t('writing.design.synopsis')}
                onChange={(e) => updateSynopsis(e.target.value)}
                onBlur={() => void flushSaves()}
              />
            </Field>
            {artField(t('writing.design.coverArt'), 'cover', coverMediaId)}
            {artField(t('writing.design.backArt'), 'back', backMediaId)}
            <div className="grid grid-cols-2 gap-2">
              <Field label={t('writing.design.coverBg')}>
                <span className="flex items-center gap-2">
                  <input
                    type="color"
                    className="h-9 w-12 shrink-0 cursor-pointer rounded border border-line bg-raised p-0.5"
                    value={design.cover.bgColor}
                    aria-label={t('writing.design.coverBg')}
                    onChange={(e) => updateDesign((d) => ({ ...d, cover: { ...d.cover, bgColor: e.target.value } }))}
                  />
                  <span className="text-xs text-muted">{design.cover.bgColor}</span>
                </span>
              </Field>
              <Field label={t('writing.design.coverText')}>
                <span className="flex items-center gap-2">
                  <input
                    type="color"
                    className="h-9 w-12 shrink-0 cursor-pointer rounded border border-line bg-raised p-0.5"
                    value={design.cover.textColor}
                    aria-label={t('writing.design.coverText')}
                    onChange={(e) => updateDesign((d) => ({ ...d, cover: { ...d.cover, textColor: e.target.value } }))}
                  />
                  <span className="text-xs text-muted">{design.cover.textColor}</span>
                </span>
              </Field>
            </div>
            <Toggle label={t('writing.design.showTitle')} checked={design.cover.showTitle} onChange={(v) => updateDesign((d) => ({ ...d, cover: { ...d.cover, showTitle: v } }))} />
            <Toggle label={t('writing.design.showAuthor')} checked={design.cover.showAuthor} onChange={(v) => updateDesign((d) => ({ ...d, cover: { ...d.cover, showAuthor: v } }))} />
            <div className="grid grid-cols-2 gap-2">
              <NumberField label={t('writing.design.flap')} value={design.kdp.enabled ? 0 : design.cover.flapMm} step={1} min={0} max={120} disabled={design.kdp.enabled} onChange={(v) => updateDesign((d) => ({ ...d, cover: { ...d.cover, flapMm: v } }))} />
              <NumberField label={t('writing.design.bleed')} value={design.kdp.enabled ? 3.175 : design.cover.bleedMm} step={0.5} min={0} max={10} disabled={design.kdp.enabled} onChange={(v) => updateDesign((d) => ({ ...d, cover: { ...d.cover, bleedMm: v } }))} />
            </div>
            <Toggle
              label={t('writing.design.spineAuto')}
              checked={design.cover.spineMm === null}
              onChange={(auto) => updateDesign((d) => ({ ...d, cover: { ...d.cover, spineMm: auto ? null : estimatedSpine } }))}
            />
            <NumberField
              label={t('writing.design.spine')}
              value={design.kdp.enabled ? kdpSpineMm(Math.max(1, pageCount), design.kdp.paper) : (design.cover.spineMm ?? estimatedSpine)}
              step={0.5}
              min={2}
              max={80}
              disabled={design.kdp.enabled || design.cover.spineMm === null}
              onChange={(v) => updateDesign((d) => ({ ...d, cover: { ...d.cover, spineMm: v } }))}
            />
            <p className="text-xs text-muted">{t('writing.design.spineInfo', { mm: fmtMm(cover?.spineMm ?? estimatedSpine), pages: pageCount })}</p>
            <Toggle label={t('writing.design.barcode')} checked={design.cover.barcodeBox} onChange={(v) => updateDesign((d) => ({ ...d, cover: { ...d.cover, barcodeBox: v } }))} />
          </Section>

          <Section title={t('writing.design.sectionEditorial')}>
            <Field label={t('writing.design.isbn')}>
              <input
                className={inputClass}
                value={isbnDraft}
                placeholder={t('writing.design.isbnPlaceholder')}
                aria-label={t('writing.design.isbn')}
                onChange={(e) => {
                  setIsbnDraft(e.target.value)
                  setIsbnMessage(null)
                }}
                onBlur={() => void saveIsbn()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
                }}
              />
            </Field>
            <p className="text-xs text-muted">{t('writing.design.isbnHint')}</p>
            {isbnMessage && (
              <p className={`text-sm ${isbnMessage.kind === 'error' ? 'text-danger' : 'text-accent'}`} role={isbnMessage.kind === 'error' ? 'alert' : undefined}>
                {isbnMessage.text}
              </p>
            )}
            <button className={buttonClass} disabled={!isbn || exporting !== null} onClick={() => void runExport('barcodePng')}>
              {t('writing.design.isbnExportPng')}
            </button>

            <h4 className="mt-2 font-serif text-base">{t('writing.design.catalogTitle')}</h4>
            <p className="text-xs text-muted">{t('writing.design.catalogHint')}</p>
            <Toggle
              label={t('writing.design.catalogInclude')}
              checked={catalog.includeInBook}
              onChange={(v) => updateCatalog((c) => ({ ...c, includeInBook: v }))}
            />
            <Field label={t('writing.design.catalogAuthor')}>
              <input
                className={inputClass}
                value={catalog.author}
                placeholder={author || t('writing.design.authorPlaceholder')}
                aria-label={t('writing.design.catalogAuthor')}
                onChange={(e) => updateCatalog((c) => ({ ...c, author: e.target.value }))}
                onBlur={() => void flushSaves()}
              />
            </Field>
            <Field label={t('writing.design.catalogBookTitle')}>
              <input
                className={inputClass}
                value={catalog.title}
                placeholder={book.title}
                aria-label={t('writing.design.catalogBookTitle')}
                onChange={(e) => updateCatalog((c) => ({ ...c, title: e.target.value }))}
                onBlur={() => void flushSaves()}
              />
            </Field>
            <Field label={t('writing.design.catalogSubtitle')}>
              <input
                className={inputClass}
                value={catalog.subtitle}
                aria-label={t('writing.design.catalogSubtitle')}
                onChange={(e) => updateCatalog((c) => ({ ...c, subtitle: e.target.value }))}
                onBlur={() => void flushSaves()}
              />
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label={t('writing.design.catalogCity')}>
                <input
                  className={inputClass}
                  value={catalog.city}
                  aria-label={t('writing.design.catalogCity')}
                  onChange={(e) => updateCatalog((c) => ({ ...c, city: e.target.value }))}
                  onBlur={() => void flushSaves()}
                />
              </Field>
              <Field label={t('writing.design.catalogYear')}>
                <input
                  className={inputClass}
                  value={catalog.year}
                  placeholder={String(new Date().getFullYear())}
                  aria-label={t('writing.design.catalogYear')}
                  onChange={(e) => updateCatalog((c) => ({ ...c, year: e.target.value }))}
                  onBlur={() => void flushSaves()}
                />
              </Field>
            </div>
            <Field label={t('writing.design.catalogPublisher')}>
              <input
                className={inputClass}
                value={catalog.publisher}
                aria-label={t('writing.design.catalogPublisher')}
                onChange={(e) => updateCatalog((c) => ({ ...c, publisher: e.target.value }))}
                onBlur={() => void flushSaves()}
              />
            </Field>
            <NumberField
              label={t('writing.design.catalogPages')}
              value={catalog.pages}
              step={1}
              min={0}
              max={100000}
              onChange={(v) => updateCatalog((c) => ({ ...c, pages: Math.floor(v) }))}
            />
            <Field label={t('writing.design.catalogSubjects')}>
              <input
                className={inputClass}
                value={catalog.subjects}
                placeholder={t('writing.design.catalogSubjectsPlaceholder')}
                aria-label={t('writing.design.catalogSubjects')}
                onChange={(e) => updateCatalog((c) => ({ ...c, subjects: e.target.value }))}
                onBlur={() => void flushSaves()}
              />
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label={t('writing.design.catalogCdd')}>
                <input
                  className={inputClass}
                  value={catalog.cdd}
                  aria-label={t('writing.design.catalogCdd')}
                  onChange={(e) => updateCatalog((c) => ({ ...c, cdd: e.target.value }))}
                  onBlur={() => void flushSaves()}
                />
              </Field>
              <Field label={t('writing.design.catalogCdu')}>
                <input
                  className={inputClass}
                  value={catalog.cdu}
                  aria-label={t('writing.design.catalogCdu')}
                  onChange={(e) => updateCatalog((c) => ({ ...c, cdu: e.target.value }))}
                  onBlur={() => void flushSaves()}
                />
              </Field>
            </div>
            <div>
              <span className="text-sm text-muted">{t('writing.design.catalogPreview')}</span>
              <div className="mt-1 border border-line bg-white p-3 text-[13px] leading-snug text-neutral-900" style={{ fontFamily: FONT_CSS.serif }}>
                {buildCatalogLines(catalog, isbn, { author, title: book.title }, pageCount).map((line, i) => (
                  <p key={i} className={line.indent === 1 ? 'ml-8 -indent-4' : undefined}>
                    {line.text}
                  </p>
                ))}
              </div>
            </div>

            <h4 className="mt-2 font-serif text-base">{t('writing.design.kdpTitle')}</h4>
            <Toggle
              label={t('writing.design.kdpEnable')}
              checked={design.kdp.enabled}
              onChange={(v) => updateDesign((d) => withKdp(d, { enabled: v }, Math.max(1, pageCount)))}
            />
            {design.kdp.enabled && (
              <>
                <Field label={t('writing.design.kdpTrim')}>
                  <select
                    className={inputClass}
                    value={design.kdp.trim}
                    aria-label={t('writing.design.kdpTrim')}
                    onChange={(e) => updateDesign((d) => withKdp(d, { trim: e.target.value as KdpTrimId }, Math.max(1, pageCount)))}
                  >
                    {KDP_TRIMS.map((trim) => (
                      <option key={trim.id} value={trim.id}>
                        {trim.widthIn} × {trim.heightIn} pol ({fmtMm(trim.widthIn * 25.4)} × {fmtMm(trim.heightIn * 25.4)} mm)
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label={t('writing.design.kdpPaper')}>
                  <select
                    className={inputClass}
                    value={design.kdp.paper}
                    aria-label={t('writing.design.kdpPaper')}
                    onChange={(e) => updateDesign((d) => withKdp(d, { paper: e.target.value as KdpPaper }, Math.max(1, pageCount)))}
                  >
                    <option value="white">{t('writing.design.kdpPaperWhite')}</option>
                    <option value="cream">{t('writing.design.kdpPaperCream')}</option>
                  </select>
                </Field>
                <Toggle
                  label={t('writing.design.kdpBleed')}
                  checked={design.kdp.bleed}
                  onChange={(v) => updateDesign((d) => withKdp(d, { bleed: v }, Math.max(1, pageCount)))}
                />
                <p className="text-xs text-muted">
                  {t('writing.design.kdpInfo', { spine: fmtMm(kdpSpineMm(Math.max(1, pageCount), design.kdp.paper)), pages: pageCount })}
                </p>
              </>
            )}
          </Section>

          <Section title={t('writing.design.sectionImages')}>
            {sortedChapters.length === 0 ? (
              <p className="text-sm text-muted">{t('writing.design.noChapters')}</p>
            ) : (
              <>
                <Field label={t('writing.design.imageChapter')}>
                  <select
                    className={inputClass}
                    value={imageChapterId}
                    aria-label={t('writing.design.imageChapter')}
                    onChange={(e) => setImageChapterId(e.target.value)}
                  >
                    {sortedChapters.map((chapter) => (
                      <option key={chapter.id} value={chapter.id}>
                        {chapter.title}
                      </option>
                    ))}
                  </select>
                </Field>
                <button className="rounded bg-accent px-3 py-2 text-sm font-medium text-accent-ink" onClick={() => void openPicker('chapter')}>
                  {t('writing.design.addImage')}
                </button>
                <p className="text-xs text-muted">{t('writing.design.imageHint')}</p>
              </>
            )}
          </Section>

          <Section title={t('writing.design.sectionExport')}>
            <div className="grid grid-cols-2 gap-2">
              <button className="rounded bg-accent px-3 py-2 text-sm font-medium text-accent-ink disabled:opacity-50" disabled={exporting !== null} onClick={() => void runExport('pdf')}>
                {t('writing.design.exportPdf')}
              </button>
              <button className={`${buttonClass} py-2`} disabled={exporting !== null} onClick={() => void runExport('epub')}>
                {t('writing.design.exportEpub')}
              </button>
              <button className={`${buttonClass} py-2`} disabled={exporting !== null} onClick={() => void runExport('coverPdf')}>
                {t('writing.design.exportCoverPdf')}
              </button>
              <button className={`${buttonClass} py-2`} disabled={exporting !== null || !cover} onClick={() => void runExport('coverPng')}>
                {t('writing.design.exportCoverPng')}
              </button>
            </div>
          </Section>
        </aside>

        {/* Prévia */}
        <div
          ref={previewRef}
          className="min-w-0 flex-1 overflow-auto rounded-xl border border-line bg-raised/40 p-6"
          onPointerDown={(e) => {
            if (!(e.target as HTMLElement).closest('[data-book-image]')) setSelectedImageId(null)
          }}
          onPointerMove={onPreviewPointerMove}
          onPointerUp={(e) => void finishDrag(e)}
          onPointerCancel={cancelDrag}
        >
          {loading || !layout ? (
            <p className="text-center text-muted">{t('common.loading')}</p>
          ) : tab === 'miolo' ? (
            layout.pages.length === 0 ? (
              <p className="text-center text-muted">{t('writing.design.noChapters')}</p>
            ) : (
              <div className="flex flex-col items-center gap-6">
                {layout.pages.map((page) => renderPage(page))}
              </div>
            )
          ) : (
            renderCover()
          )}
        </div>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        aria-label={t('writing.design.importImage')}
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) void importImage(fileTargetRef.current, file)
        }}
      />

      {picker && (
        <ImagePicker
          title={
            picker === 'cover'
              ? t('writing.design.coverArt')
              : picker === 'back'
                ? t('writing.design.backArt')
                : t('writing.design.addImage')
          }
          items={mediaItems}
          loading={pickerLoading}
          onPick={(item) => void pickImage(picker, item)}
          onImport={(file) => void importImage(picker, file)}
          onClose={() => setPicker(null)}
        />
      )}
    </div>
  )
}
