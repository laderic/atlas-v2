import { useEffect, useRef, useState } from 'react'
import * as pdfjsLib from 'pdfjs-dist'
import * as pdfjsWorker from 'pdfjs-dist/build/pdf.worker.min.mjs'
import type { PdfFormField } from '@atlas/core'
import { mediaUrl } from '../lib/media'
import { useT } from '../store/locale'

/**
 * Visualizador de PDF com campos editáveis em cima (0.4.2).
 *
 * O Electron não tem o visualizador de PDF do Chrome — por isso o
 * `<iframe>` antigo mostrava a área cinza e vazia. Aqui o PDF é
 * renderizado pelo pdf.js, página por página, num canvas, e os campos
 * preenchíveis viram inputs sobrepostos na posição certa do campo
 * (geometria das anotações do pdf.js, convertida para a escala da
 * tela). O valor digitado fica na ficha e, ao salvar, dentro do
 * arquivo (pdf-lib, no main).
 *
 * O worker do pdf.js roda na thread principal ("fake worker"): o
 * módulo do worker é importado e registrado em `globalThis.pdfjsWorker`
 * antes de abrir o documento, então não há Worker por `file://` no
 * app empacotado — o que quebraria a renderização.
 *
 * 0.6.22 — livro grande abre: antes TODAS as páginas eram renderizadas
 * (e guardadas como imagem PNG na memória) antes de mostrar qualquer
 * coisa; um livro de RPG de 26 MB/240 páginas ficava preso em
 * "Abrindo o PDF…" por minutos (bug do laderic). Agora o documento
 * abre, os espaços das páginas aparecem com o tamanho certo e só as
 * páginas perto da tela são desenhadas — rolando, as próximas nascem
 * e as que ficaram longe são liberadas da memória.
 *
 * 0.6.23 — copiar texto do PDF (pedido do laderic: pegar um documento
 * com história de personagem e copiar): cada página desenhada ganha a
 * camada de texto do pdf.js por cima do canvas (texto invisível, na
 * posição exata), então dá para selecionar com o mouse e copiar com
 * Ctrl+C como num leitor de PDF comum. A camada nasce e morre junto
 * com o desenho da página (perto/longe da tela); o zoom só muda a
 * variável `--scale-factor` e a camada acompanha. Na ficha, os campos
 * editáveis ficam POR CIMA da camada de texto — clicar e digitar no
 * campo continua ganhando da seleção. PDF escaneado (só imagem) não
 * tem texto para selecionar, sem erro nem aviso.
 */

;(globalThis as unknown as { pdfjsWorker?: unknown }).pdfjsWorker = pdfjsWorker

/** Escala em que a página é desenhada no canvas (o zoom é só CSS). */
const RENDER_SCALE = 1.5
/** Quanto tempo esperar a abertura antes de mostrar erro com saída. */
const OPEN_TIMEOUT_MS = 45_000

interface OverlayField {
  name: string
  label: string
  type: PdfFormField['type']
  options?: string[]
  /** Posição na página, em pontos do canvas (escala RENDER_SCALE). */
  rect: [number, number, number, number]
}

interface PageSize {
  width: number
  height: number
}

// Sem campos (documentos, 0.6.21): constante, porque um `[]` novo a
// cada render reiniciaria o efeito de abertura sem parar.
const NO_FIELDS: PdfFormField[] = []
const NO_OVERLAY: OverlayField[] = []

type PdfDoc = Awaited<ReturnType<typeof pdfjsLib.getDocument>['promise']>

export function PdfViewer({
  filePath,
  fields = NO_FIELDS,
  values = {},
  onChange = () => undefined,
  onSave,
  saving = false,
  savedAt = null,
  onOpenExternal,
}: {
  /** Caminho do PDF na mídia (para buscar os bytes). */
  filePath: string
  /** Campos do formulário (do `fichas.pdfFields`); sem campos, é só leitura (documentos, 0.6.21). */
  fields?: PdfFormField[]
  /** Valores atuais (nome do campo -> valor). */
  values?: Record<string, string | boolean>
  onChange?: (name: string, value: string | boolean) => void
  onSave?: () => void
  saving?: boolean
  savedAt?: number | null
  /** Saída quando o PDF não abre dentro do app (documentos, 0.6.22). */
  onOpenExternal?: () => void
}) {
  const t = useT()
  const [doc, setDoc] = useState<PdfDoc | null>(null)
  const [pageSizes, setPageSizes] = useState<PageSize[]>([])
  const [fieldsByPage, setFieldsByPage] = useState<Record<number, OverlayField[]>>({})
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [scale, setScale] = useState(1)
  const [retryNonce, setRetryNonce] = useState(0)
  const scrollRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    let alive = true
    let task: ReturnType<typeof pdfjsLib.getDocument> | null = null
    setDoc(null)
    setPageSizes([])
    setFieldsByPage({})
    setError(null)
    setLoading(true)
    void (async () => {
      try {
        const opened = (async () => {
          const res = await fetch(mediaUrl(filePath))
          if (!res.ok) throw new Error(t('sheets.pdf.downloadError', { status: res.status }))
          const bytes = new Uint8Array(await res.arrayBuffer())
          task = pdfjsLib.getDocument({ data: bytes })
          return task.promise
        })()
        // Nunca "Abrindo…" eterno: se a abertura travar, erro com saída.
        const pdf = await Promise.race([
          opened,
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error(t('sheets.pdf.timeout'))), OPEN_TIMEOUT_MS),
          ),
        ])
        if (!alive) return
        // Tamanhos de todas as páginas (sem desenhar nenhuma): os
        // espaços nascem com a altura certa e a rolagem já funciona.
        const sizes: PageSize[] = []
        for (let p = 1; p <= pdf.numPages; p++) {
          const page = await pdf.getPage(p)
          const viewport = page.getViewport({ scale: RENDER_SCALE })
          sizes.push({ width: Math.floor(viewport.width), height: Math.floor(viewport.height) })
          if (!alive) return
        }
        if (!alive) return
        setDoc(pdf)
        setPageSizes(sizes)
        setLoading(false)
        // Campos da ficha: as anotações de todas as páginas são
        // baratas (sem desenho) e a contagem fica exata. Em documento
        // só leitura (fields vazio) nada disso roda.
        if (fields.length > 0) {
          for (let p = 1; p <= pdf.numPages; p++) {
            const page = await pdf.getPage(p)
            const viewport = page.getViewport({ scale: RENDER_SCALE })
            const annotations = await page.getAnnotations()
            const pageFields: OverlayField[] = []
            for (const ann of annotations) {
              if (ann.subtype !== 'Widget') continue
              const fieldName = typeof ann.fieldName === 'string' ? ann.fieldName : ''
              const field = fields.find((f) => f.name === fieldName)
              if (!field || !ann.rect) continue
              // `rect` vem em pontos PDF (origem embaixo); o viewport
              // converte para as coordenadas do canvas.
              const [x1, y1, x2, y2] = viewport.convertToViewportRectangle(ann.rect as [number, number, number, number])
              const width = Math.abs(x2 - x1)
              const height = Math.abs(y2 - y1)
              if (width < 4 || height < 4) continue
              pageFields.push({
                name: field.name,
                label: field.label,
                type: field.type,
                options: field.options,
                rect: [Math.min(x1, x2), Math.min(y1, y2), width, height],
              })
            }
            if (!alive) return
            if (pageFields.length > 0) {
              const pageIndex = p - 1
              setFieldsByPage((prev) => ({ ...prev, [pageIndex]: pageFields }))
            }
          }
        }
      } catch (err) {
        if (!alive) return
        setError(err instanceof Error ? err.message : t('sheets.pdf.openError'))
        setLoading(false)
      }
    })()
    return () => {
      alive = false
      // Libera o documento (bytes, páginas, imagens decodificadas).
      void task?.destroy().catch(() => undefined)
    }
    // Os campos mudam quando o PDF é regravado (salvar) — reabre.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filePath, fields, savedAt, retryNonce])

  if (loading) {
    return <p className="text-sm text-muted">{t('sheets.pdf.opening')}</p>
  }
  if (error || !doc) {
    return (
      <div className="flex flex-col items-start gap-3">
        <p className="text-sm text-danger">{t('sheets.pdf.openFailed', { error: error ?? t('sheets.pdf.openError') })}</p>
        <div className="flex flex-wrap gap-2">
          <button className="rounded border border-line px-3 py-1.5 text-sm" onClick={() => setRetryNonce((n) => n + 1)}>
            {t('sheets.pdf.retry')}
          </button>
          {onOpenExternal && (
            <button className="rounded bg-accent px-3 py-1.5 text-sm font-medium text-accent-ink" onClick={onOpenExternal}>
              {t('sheets.pdf.openExternal')}
            </button>
          )}
        </div>
      </div>
    )
  }
  if (pageSizes.length === 0) {
    return <p className="text-sm text-muted">{t('sheets.pdf.noPages')}</p>
  }

  const fieldCount = Object.values(fieldsByPage).reduce((n, list) => n + list.length, 0)

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-muted">
          {t(pageSizes.length === 1 ? 'sheets.pdf.page.one' : 'sheets.pdf.page.other', { count: pageSizes.length })}
          {fields.length > 0
            ? fieldCount > 0
              ? ` · ${t(fieldCount === 1 ? 'sheets.pdf.editableField.one' : 'sheets.pdf.editableField.other', { count: fieldCount })}`
              : ` · ${t('sheets.pdf.noEditableFields')}`
            : ''}
          {` · ${t('sheets.pdf.selectHint')}`}
        </span>
        <span className="flex-1" />
        <button className="rounded border border-line px-2 py-1 text-xs" onClick={() => setScale((v) => Math.max(0.5, v - 0.25))} aria-label={t('sheets.pdf.zoomOut')}>
          −
        </button>
        <span className="text-xs text-muted">{Math.round(scale * 100)}%</span>
        <button className="rounded border border-line px-2 py-1 text-xs" onClick={() => setScale((v) => Math.min(2, v + 0.25))} aria-label={t('sheets.pdf.zoomIn')}>
          +
        </button>
        {fieldCount > 0 && onSave && (
          <button className="rounded bg-accent px-4 py-2 text-sm font-medium text-accent-ink disabled:opacity-40" disabled={saving} onClick={onSave}>
            {saving ? t('common.save.saving') : t('sheets.pdf.saveFill')}
          </button>
        )}
        {savedAt !== null && <span className="text-sm text-muted">{t('sheets.saved')}</span>}
      </div>
      <div ref={scrollRef} className="flex min-h-0 flex-1 flex-col items-center gap-4 overflow-auto rounded-lg border border-line bg-raised p-4">
        {pageSizes.map((size, index) => (
          <PdfPage
            key={index}
            doc={doc}
            index={index}
            width={size.width}
            height={size.height}
            scale={scale}
            overlayFields={fieldsByPage[index] ?? NO_OVERLAY}
            values={values}
            onChange={onChange}
            scrollRoot={scrollRef}
          />
        ))}
      </div>
      {fieldCount > 0 && <p className="text-xs text-muted">{t('sheets.pdf.valuesNote')}</p>}
    </div>
  )
}

/**
 * Uma página do PDF: o espaço existe desde a abertura (altura certa
 * para a rolagem); o desenho só nasce quando a página chega perto da
 * tela e é liberado quando ela fica longe — livro de 240 páginas não
 * segura 240 imagens na memória.
 */
function PdfPage({
  doc,
  index,
  width,
  height,
  scale,
  overlayFields,
  values,
  onChange,
  scrollRoot,
}: {
  doc: PdfDoc
  index: number
  width: number
  height: number
  scale: number
  overlayFields: OverlayField[]
  values: Record<string, string | boolean>
  onChange: (name: string, value: string | boolean) => void
  scrollRoot: React.RefObject<HTMLDivElement | null>
}) {
  const t = useT()
  const wrapRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const textLayerRef = useRef<HTMLDivElement | null>(null)
  // Zoom atual sem re-disparar o desenho: a camada de texto nasce na
  // escala da tela e depois acompanha o zoom pela variável CSS.
  const scaleRef = useRef(scale)
  scaleRef.current = scale
  const [near, setNear] = useState(false)
  const [rendered, setRendered] = useState(false)

  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) setNear(entry.isIntersecting)
      },
      // Desenha um pouco antes de a página entrar na tela.
      { root: scrollRoot.current, rootMargin: '1200px 0px' },
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [scrollRoot])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    if (!near) {
      // Longe da tela: libera o desenho e a camada de texto (o
      // espaço continua lá).
      if (canvas.width > 0) {
        canvas.width = 0
        canvas.height = 0
      }
      if (textLayerRef.current) textLayerRef.current.replaceChildren()
      setRendered(false)
      return
    }
    let alive = true
    let renderTask: { promise: Promise<void>; cancel: () => void } | null = null
    let textLayer: InstanceType<typeof pdfjsLib.TextLayer> | null = null
    void (async () => {
      try {
        const page = await doc.getPage(index + 1)
        if (!alive) return
        const viewport = page.getViewport({ scale: RENDER_SCALE })
        canvas.width = Math.floor(viewport.width)
        canvas.height = Math.floor(viewport.height)
        const ctx = canvas.getContext('2d')
        if (!ctx) return
        renderTask = page.render({ canvasContext: ctx, viewport })
        await renderTask.promise
        if (alive) setRendered(true)
        // Camada de texto selecionável (0.6.23) por cima do desenho.
        // A viewport dela é a da tela (desenho × zoom); depois o zoom
        // só muda `--scale-factor` no estilo e a camada acompanha.
        const container = textLayerRef.current
        if (!alive || !container) return
        container.replaceChildren()
        textLayer = new pdfjsLib.TextLayer({
          textContentSource: page.streamTextContent(),
          container,
          viewport: page.getViewport({ scale: RENDER_SCALE * scaleRef.current }),
        })
        await textLayer.render()
      } catch {
        // Renderização cancelada (rolou para longe / fechou): o
        // espaço da página continua e ela redesenha ao voltar. PDF
        // sem texto (escaneado) só não ganha camada selecionável.
      }
    })()
    return () => {
      alive = false
      try {
        renderTask?.cancel()
      } catch {
        // Já terminou.
      }
      try {
        textLayer?.cancel()
      } catch {
        // Já terminou.
      }
    }
  }, [doc, index, near])

  return (
    <div
      ref={wrapRef}
      className="relative shrink-0 rounded bg-white shadow"
      style={{ width: width * scale, height: height * scale }}
      aria-label={t('sheets.pdf.pageAria', { n: index + 1 })}
    >
      {!rendered && (
        <span className="absolute inset-0 flex items-center justify-center text-sm text-neutral-400">
          {t('sheets.pdf.pageAria', { n: index + 1 })}
        </span>
      )}
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" aria-label={t('sheets.pdf.pageAlt', { n: index + 1 })} />
      {/* Texto invisível selecionável (0.6.23): selecionar com o mouse
          e Ctrl+C copia. Fica abaixo dos campos da ficha, que ganham
          o clique. `--scale-factor` é a escala da tela (desenho ×
          zoom) que o pdf.js usa para posicionar cada trecho. */}
      <div
        ref={textLayerRef}
        className="textLayer"
        style={{ '--scale-factor': RENDER_SCALE * scale } as React.CSSProperties}
      />
      {overlayFields.map((field) => {
        const [x, y, w, h] = field.rect
        const style: React.CSSProperties = {
          position: 'absolute',
          left: x * scale,
          top: y * scale,
          width: w * scale,
          height: h * scale,
          fontSize: Math.max(9, Math.min(16, h * scale * 0.55)),
          border: '1px solid rgba(138, 109, 27, 0.6)',
          backgroundColor: 'rgba(255, 255, 255, 0.9)',
        }
        const label = field.label && field.label !== field.name ? field.label : ''
        if (field.type === 'checkbox') {
          return (
            <input
              key={field.name}
              type="checkbox"
              className="absolute cursor-pointer"
              style={{ left: x * scale, top: y * scale, width: Math.max(14, w * scale), height: Math.max(14, h * scale) }}
              checked={values[field.name] === true}
              onChange={(e) => onChange(field.name, e.target.checked)}
              title={label || field.name}
              aria-label={label || t('sheets.pdf.fieldAria', { name: field.name })}
            />
          )
        }
        if (field.type === 'dropdown' || field.type === 'radio') {
          return (
            <select
              key={field.name}
              className="absolute rounded-sm px-1 text-black outline-none"
              style={style}
              value={typeof values[field.name] === 'string' ? (values[field.name] as string) : ''}
              onChange={(e) => onChange(field.name, e.target.value)}
              title={label || field.name}
              aria-label={label || t('sheets.pdf.fieldAria', { name: field.name })}
            >
              <option value="">—</option>
              {(field.options ?? []).map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          )
        }
        return (
          <input
            key={field.name}
            className="absolute rounded-sm px-1 text-black outline-none"
            style={style}
            value={typeof values[field.name] === 'string' ? (values[field.name] as string) : ''}
            onChange={(e) => onChange(field.name, e.target.value)}
            title={label || field.name}
            aria-label={label || t('sheets.pdf.fieldAria', { name: field.name })}
            placeholder={label}
          />
        )
      })}
    </div>
  )
}
