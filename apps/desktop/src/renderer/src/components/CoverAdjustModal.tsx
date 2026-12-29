import { useEffect, useRef, useState } from 'react'
import {
  cleanCoverAdjust,
  coverOverflow,
  dragCoverAdjust,
  DEFAULT_COVER_ADJUST,
  type CoverAdjust,
} from '@atlas/core/browser'
import { useT } from '../store/locale'
import { coverAdjustStyle } from '../lib/coverAdjustStyle'

/**
 * Ajustar a capa do card (1.0.41): arrastar a foto para escolher o
 * foco e dar zoom (controle ou roda do mouse), com prévia no
 * formato da capa do card aberto e mini prévias da lista (quadrada)
 * e da galeria/Wiki (larga). Salvar grava; cancelar/Esc volta como
 * estava; Centralizar reseta para o corte de sempre.
 */
export function CoverAdjustModal({
  src,
  initial,
  onSave,
  onClose,
}: {
  src: string
  initial: CoverAdjust
  onSave: (adjust: CoverAdjust) => void
  onClose: () => void
}) {
  const t = useT()
  const [adjust, setAdjust] = useState<CoverAdjust>(() => cleanCoverAdjust(initial))
  const [dragging, setDragging] = useState(false)
  const frameRef = useRef<HTMLDivElement | null>(null)
  const naturalRef = useRef<{ w: number; h: number } | null>(null)
  const dragRef = useRef<{ startX: number; startY: number; start: CoverAdjust } | null>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    e.preventDefault()
    frameRef.current?.setPointerCapture(e.pointerId)
    dragRef.current = { startX: e.clientX, startY: e.clientY, start: adjust }
    setDragging(true)
  }

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    const frame = frameRef.current
    if (!drag || !frame) return
    const rect = frame.getBoundingClientRect()
    const natural = naturalRef.current
    // Sem o tamanho natural ainda, estima pela moldura: a direção e
    // a sensação do arrasto continuam certas.
    const overflow = natural
      ? coverOverflow(rect.width, rect.height, natural.w, natural.h, drag.start.zoom)
      : { x: rect.width * drag.start.zoom, y: rect.height * drag.start.zoom }
    setAdjust(dragCoverAdjust(drag.start, e.clientX - drag.startX, e.clientY - drag.startY, overflow.x, overflow.y))
  }

  const endDrag = () => {
    dragRef.current = null
    setDragging(false)
  }

  const onWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const zoom = adjust.zoom * Math.exp(-e.deltaY * 0.0015)
    setAdjust((prev) => cleanCoverAdjust({ ...prev, zoom }))
  }

  const style = coverAdjustStyle(adjust)

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={t('cardeditor.adjustCover.title')}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="w-[min(600px,94vw)] rounded-xl border border-line bg-panel p-4 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <h2 className="font-serif text-lg font-semibold">{t('cardeditor.adjustCover.title')}</h2>
          <button className="rounded px-2 py-1 text-muted hover:text-ink" aria-label={t('common.close')} onClick={onClose}>
            ✕
          </button>
        </div>
        <p className="mt-1 text-sm text-muted">{t('cardeditor.adjustCover.hint')}</p>

        <div
          ref={frameRef}
          data-cover-adjust-frame
          role="img"
          aria-label={t('cardeditor.adjustCover.frameAria')}
          className={`relative mt-3 aspect-[4/3] w-full touch-none select-none overflow-hidden rounded-lg border border-line bg-raised ${
            dragging ? 'cursor-grabbing' : 'cursor-grab'
          }`}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onWheel={onWheel}
        >
          <img
            src={src}
            alt=""
            draggable={false}
            className="pointer-events-none absolute inset-0 h-full w-full object-cover"
            style={style}
            onLoad={(e) => {
              naturalRef.current = { w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight }
            }}
          />
        </div>

        <div className="mt-3 flex items-end gap-4">
          <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-md border border-line bg-raised" aria-hidden>
            <img src={src} alt="" draggable={false} className="absolute inset-0 h-full w-full object-cover" style={style} />
          </div>
          <div className="relative h-16 w-40 shrink-0 overflow-hidden rounded-md border border-line bg-raised" aria-hidden>
            <img src={src} alt="" draggable={false} className="absolute inset-0 h-full w-full object-cover" style={style} />
          </div>
          <label className="flex min-w-0 flex-1 items-center gap-2 text-sm">
            <span className="shrink-0 text-muted">{t('cardeditor.adjustCover.zoom')}</span>
            <input
              type="range"
              min={1}
              max={3}
              step={0.01}
              value={adjust.zoom}
              data-cover-adjust-zoom
              aria-label={t('cardeditor.adjustCover.zoom')}
              className="min-w-0 flex-1 accent-[var(--accent)]"
              onChange={(e) => setAdjust((prev) => cleanCoverAdjust({ ...prev, zoom: Number(e.target.value) }))}
            />
            <span className="w-10 shrink-0 text-right tabular-nums">{adjust.zoom.toFixed(1)}×</span>
          </label>
        </div>

        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button
            className="mr-auto rounded border border-line px-3 py-1.5 text-sm text-muted hover:text-ink"
            data-cover-adjust-center
            onClick={() => setAdjust({ ...DEFAULT_COVER_ADJUST })}
          >
            {t('cardeditor.adjustCover.center')}
          </button>
          <button className="rounded border border-line px-3 py-1.5 text-sm" data-cover-adjust-cancel onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button
            className="rounded bg-accent px-4 py-1.5 text-sm font-medium text-accent-ink"
            data-cover-adjust-save
            onClick={() => onSave(cleanCoverAdjust(adjust))}
          >
            {t('common.save')}
          </button>
        </div>
      </div>
    </div>
  )
}
