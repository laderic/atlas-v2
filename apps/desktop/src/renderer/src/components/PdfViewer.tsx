import { useEffect, useState } from 'react'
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
 */

;(globalThis as unknown as { pdfjsWorker?: unknown }).pdfjsWorker = pdfjsWorker

interface OverlayField {
  name: string
  label: string
  type: PdfFormField['type']
  options?: string[]
  /** Posição na página, em pontos PDF (origem no canto inferior esquerdo). */
  rect: [number, number, number, number]
  pageIndex: number
}

interface PageRender {
  index: number
  width: number
  height: number
  /** Data URL da página renderizada (para o canvas não precisar re-renderizar). */
  image: string
  fields: OverlayField[]
}

// Sem campos (documentos, 0.6.21): constante, porque um `[]` novo a
// cada render reiniciaria o efeito de renderização sem parar.
const NO_FIELDS: PdfFormField[] = []

export function PdfViewer({
  filePath,
  fields = NO_FIELDS,
  values = {},
  onChange = () => undefined,
  onSave,
  saving = false,
  savedAt = null,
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
}) {
  const t = useT()
  const [pages, setPages] = useState<PageRender[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [scale, setScale] = useState(1)

  useEffect(() => {
    let alive = true
    setPages([])
    setError(null)
    setLoading(true)
    void (async () => {
      try {
        const res = await fetch(mediaUrl(filePath))
        if (!res.ok) throw new Error(t('sheets.pdf.downloadError', { status: res.status }))
        const bytes = new Uint8Array(await res.arrayBuffer())
        const doc = await pdfjsLib.getDocument({ data: bytes }).promise
        const out: PageRender[] = []
        for (let p = 1; p <= doc.numPages; p++) {
          const page = await doc.getPage(p)
          const viewport = page.getViewport({ scale: 1.5 })
          const canvas = document.createElement('canvas')
          canvas.width = Math.floor(viewport.width)
          canvas.height = Math.floor(viewport.height)
          const ctx = canvas.getContext('2d')
          if (!ctx) throw new Error(t('sheets.pdf.canvasError'))
          await page.render({ canvasContext: ctx, viewport }).promise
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
              pageIndex: p - 1,
            })
          }
          out.push({ index: p - 1, width: canvas.width, height: canvas.height, image: canvas.toDataURL('image/png'), fields: pageFields })
          if (!alive) return
        }
        if (!alive) return
        setPages(out)
        setLoading(false)
      } catch (err) {
        if (!alive) return
        setError(err instanceof Error ? err.message : t('sheets.pdf.openError'))
        setLoading(false)
      }
    })()
    return () => {
      alive = false
    }
    // Os campos mudam quando o PDF é regravado (salvar) — re-renderiza.
  }, [filePath, fields, savedAt])

  if (loading) {
    return <p className="text-sm text-muted">{t('sheets.pdf.opening')}</p>
  }
  if (error) {
    return <p className="text-sm text-danger">{t('sheets.pdf.openFailed', { error })}</p>
  }
  if (pages.length === 0) {
    return <p className="text-sm text-muted">{t('sheets.pdf.noPages')}</p>
  }

  const fieldCount = pages.reduce((n, p) => n + p.fields.length, 0)

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-muted">
          {t(pages.length === 1 ? 'sheets.pdf.page.one' : 'sheets.pdf.page.other', { count: pages.length })}
          {fields.length > 0
            ? fieldCount > 0
              ? ` · ${t(fieldCount === 1 ? 'sheets.pdf.editableField.one' : 'sheets.pdf.editableField.other', { count: fieldCount })}`
              : ` · ${t('sheets.pdf.noEditableFields')}`
            : ''}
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
      <div className="flex min-h-0 flex-1 flex-col items-center gap-4 overflow-auto rounded-lg border border-line bg-raised p-4">
        {pages.map((page) => (
          <div
            key={page.index}
            className="relative shrink-0 rounded bg-white shadow"
            style={{ width: page.width * scale, height: page.height * scale }}
            aria-label={t('sheets.pdf.pageAria', { n: page.index + 1 })}
          >
            <img src={page.image} alt={t('sheets.pdf.pageAlt', { n: page.index + 1 })} className="absolute inset-0 h-full w-full" draggable={false} />
            {page.fields.map((field) => {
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
        ))}
      </div>
      {fieldCount > 0 && <p className="text-xs text-muted">{t('sheets.pdf.valuesNote')}</p>}
    </div>
  )
}
