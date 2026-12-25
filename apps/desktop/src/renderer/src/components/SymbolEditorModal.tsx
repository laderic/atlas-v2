import { useCallback, useEffect, useRef, useState } from 'react'
import type { MediaItem } from '@atlas/core'
import { isPdfMedia, isVideoMedia, mediaUrl } from '../lib/media'
import { safeCall } from '../lib/safeApi'
import { useT } from '../store/locale'
import { MediaLibrary } from './MediaLibrary'

type Tab = 'library' | 'crop' | 'draw'
type Tool = 'brush' | 'eraser' | 'line' | 'rect' | 'circle' | 'fill'
interface Rect {
  x: number
  y: number
  w: number
  h: number
}

const DRAW_SIZE = 512
const PALETTE = ['#2b2118', '#7a3b1e', '#b5542d', '#c99a2e', '#4a6b3a', '#2e5a6b', '#4b3a6b', '#8c2f39', '#f3e5c3', '#ffffff']

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v))
}

/**
 * Editor de símbolo da língua inventada (0.6.42), pedido do laderic:
 * o símbolo de uma letra ou de uma palavra pode vir de três jeitos —
 * **recortado de uma imagem** (folha com vários símbolos: arrasta o
 * retângulo e pega só o pedaço), **imagem inteira** escolhida na
 * grade de miniaturas da biblioteca (nunca pelo nome) ou **desenhado**
 * no editor próprio (pincel, borracha, linha, retângulo, círculo,
 * balde, cores, tamanhos, desfazer/refazer, fundo transparente ou
 * pergaminho). Recorte e desenho viram imagem nova na biblioteca.
 */
export function SymbolEditorModal({
  worldId,
  title,
  currentId,
  onPick,
  onClose,
}: {
  worldId: string
  title: string
  currentId?: string | null
  onPick: (mediaId: string | null) => void
  onClose: () => void
}) {
  const t = useT()
  const [tab, setTab] = useState<Tab>('library')
  const [source, setSource] = useState<MediaItem | null>(null)
  const [crop, setCrop] = useState<Rect>({ x: 0.25, y: 0.25, w: 0.5, h: 0.5 })
  const [saving, setSaving] = useState(false)
  const cropBoxRef = useRef<HTMLDivElement>(null)
  const cropDrag = useRef<{ mode: 'new' | 'move' | 'resize'; startX: number; startY: number; orig: Rect } | null>(null)

  const [tool, setTool] = useState<Tool>('brush')
  const [color, setColor] = useState('#2b2118')
  const [size, setSize] = useState(10)
  const [parchmentBg, setParchmentBg] = useState(false)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const drawing = useRef<{ startX: number; startY: number; snapshot: string } | null>(null)
  const undoStack = useRef<string[]>([])
  const redoStack = useRef<string[]>([])
  const [, setHistoryTick] = useState(0)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const storePng = useCallback(
    async (dataUrl: string, name: string): Promise<string | null> => {
      setSaving(true)
      try {
        const item = await safeCall(t('language.symbol.error'), () =>
          window.atlas.media.storeBytes({
            worldId,
            name,
            dataBase64: dataUrl.replace(/^data:image\/png;base64,/, ''),
          }),
        )
        return item.id
      } catch {
        return null
      } finally {
        setSaving(false)
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [worldId],
  )

  /* ---------------- recorte ---------------- */

  const cropPoint = (e: React.PointerEvent): { x: number; y: number } => {
    const box = cropBoxRef.current!.getBoundingClientRect()
    return { x: clamp01((e.clientX - box.left) / box.width), y: clamp01((e.clientY - box.top) / box.height) }
  }

  const onCropDown = (e: React.PointerEvent) => {
    if (!source) return
    ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
    const p = cropPoint(e)
    const handle = (e.target as HTMLElement).dataset.cropHandle === '1'
    const inside = p.x >= crop.x && p.x <= crop.x + crop.w && p.y >= crop.y && p.y <= crop.y + crop.h
    if (handle) {
      cropDrag.current = { mode: 'resize', startX: p.x, startY: p.y, orig: { ...crop } }
    } else if (inside) {
      cropDrag.current = { mode: 'move', startX: p.x, startY: p.y, orig: { ...crop } }
    } else {
      cropDrag.current = { mode: 'new', startX: p.x, startY: p.y, orig: { x: p.x, y: p.y, w: 0, h: 0 } }
      setCrop({ x: p.x, y: p.y, w: 0.001, h: 0.001 })
    }
  }

  const onCropMove = (e: React.PointerEvent) => {
    const drag = cropDrag.current
    if (!drag) return
    const p = cropPoint(e)
    if (drag.mode === 'new') {
      setCrop({
        x: Math.min(drag.startX, p.x),
        y: Math.min(drag.startY, p.y),
        w: Math.max(0.01, Math.abs(p.x - drag.startX)),
        h: Math.max(0.01, Math.abs(p.y - drag.startY)),
      })
    } else if (drag.mode === 'move') {
      setCrop({
        ...drag.orig,
        x: Math.min(1 - drag.orig.w, Math.max(0, drag.orig.x + (p.x - drag.startX))),
        y: Math.min(1 - drag.orig.h, Math.max(0, drag.orig.y + (p.y - drag.startY))),
      })
    } else {
      setCrop({
        ...drag.orig,
        w: Math.min(1 - drag.orig.x, Math.max(0.02, drag.orig.w + (p.x - drag.startX))),
        h: Math.min(1 - drag.orig.y, Math.max(0.02, drag.orig.h + (p.y - drag.startY))),
      })
    }
  }

  const useCrop = async () => {
    if (!source) return
    const img = new Image()
    img.src = mediaUrl(source.filePath)
    await img.decode()
    const sx = Math.round(crop.x * img.naturalWidth)
    const sy = Math.round(crop.y * img.naturalHeight)
    const sw = Math.max(1, Math.round(crop.w * img.naturalWidth))
    const sh = Math.max(1, Math.round(crop.h * img.naturalHeight))
    const scale = Math.min(1, 1024 / Math.max(sw, sh))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(sw * scale))
    canvas.height = Math.max(1, Math.round(sh * scale))
    canvas.getContext('2d')!.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height)
    const id = await storePng(canvas.toDataURL('image/png'), 'simbolo-recorte.png')
    if (id) onPick(id)
  }

  /* ---------------- desenho ---------------- */

  const ctx = () => canvasRef.current!.getContext('2d')!
  const snapshot = () => canvasRef.current!.toDataURL('image/png')
  const restore = (dataUrl: string) =>
    new Promise<void>((resolve) => {
      const img = new Image()
      img.onload = () => {
        const c = ctx()
        c.save()
        c.globalCompositeOperation = 'source-over'
        c.clearRect(0, 0, DRAW_SIZE, DRAW_SIZE)
        c.drawImage(img, 0, 0)
        c.restore()
        resolve()
      }
      img.src = dataUrl
    })

  const pushUndo = () => {
    undoStack.current.push(snapshot())
    if (undoStack.current.length > 40) undoStack.current.shift()
    redoStack.current = []
    setHistoryTick((n) => n + 1)
  }

  const undo = async () => {
    const prev = undoStack.current.pop()
    if (!prev) return
    redoStack.current.push(snapshot())
    await restore(prev)
    setHistoryTick((n) => n + 1)
  }
  const redo = async () => {
    const next = redoStack.current.pop()
    if (!next) return
    undoStack.current.push(snapshot())
    await restore(next)
    setHistoryTick((n) => n + 1)
  }

  // Ctrl+Z/Ctrl+Y do desenho na janela: o foco pode estar fora do
  // modal (canvas não recebe foco), então ouvir só no modal falhava.
  useEffect(() => {
    if (tab !== 'draw') return
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return
      const key = e.key.toLowerCase()
      if (key === 'z') {
        e.preventDefault()
        if (e.shiftKey) void redo()
        else void undo()
      } else if (key === 'y') {
        e.preventDefault()
        void redo()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab])

  const drawPoint = (e: React.PointerEvent): { x: number; y: number } => {
    const box = canvasRef.current!.getBoundingClientRect()
    return {
      x: ((e.clientX - box.left) / box.width) * DRAW_SIZE,
      y: ((e.clientY - box.top) / box.height) * DRAW_SIZE,
    }
  }

  const floodFill = (startX: number, startY: number) => {
    const c = ctx()
    const image = c.getImageData(0, 0, DRAW_SIZE, DRAW_SIZE)
    const data = image.data
    const sx = Math.floor(startX)
    const sy = Math.floor(startY)
    if (sx < 0 || sy < 0 || sx >= DRAW_SIZE || sy >= DRAW_SIZE) return
    const at = (x: number, y: number) => (y * DRAW_SIZE + x) * 4
    const target = [...data.slice(at(sx, sy), at(sx, sy) + 4)]
    const fill = [
      parseInt(color.slice(1, 3), 16),
      parseInt(color.slice(3, 5), 16),
      parseInt(color.slice(5, 7), 16),
      255,
    ]
    if (target.every((v, i) => v === fill[i])) return
    const tolerance = 32
    const matches = (i: number) =>
      Math.abs(data[i] - target[0]) <= tolerance &&
      Math.abs(data[i + 1] - target[1]) <= tolerance &&
      Math.abs(data[i + 2] - target[2]) <= tolerance &&
      Math.abs(data[i + 3] - target[3]) <= tolerance
    const stack: [number, number][] = [[sx, sy]]
    const seen = new Uint8Array(DRAW_SIZE * DRAW_SIZE)
    while (stack.length) {
      const [x, y] = stack.pop()!
      if (x < 0 || y < 0 || x >= DRAW_SIZE || y >= DRAW_SIZE) continue
      const idx = y * DRAW_SIZE + x
      if (seen[idx]) continue
      seen[idx] = 1
      const i = at(x, y)
      if (!matches(i)) continue
      data[i] = fill[0]
      data[i + 1] = fill[1]
      data[i + 2] = fill[2]
      data[i + 3] = fill[3]
      stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1])
    }
    c.putImageData(image, 0, 0)
  }

  const strokeStyle = () => {
    const c = ctx()
    c.lineCap = 'round'
    c.lineJoin = 'round'
    c.lineWidth = size
    c.strokeStyle = color
    c.fillStyle = color
    c.globalCompositeOperation = tool === 'eraser' ? 'destination-out' : 'source-over'
    return c
  }

  const onDrawDown = (e: React.PointerEvent) => {
    ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
    const p = drawPoint(e)
    pushUndo()
    if (tool === 'fill') {
      floodFill(p.x, p.y)
      return
    }
    drawing.current = { startX: p.x, startY: p.y, snapshot: snapshot() }
    if (tool === 'brush' || tool === 'eraser') {
      const c = strokeStyle()
      c.beginPath()
      c.moveTo(p.x, p.y)
      c.lineTo(p.x + 0.01, p.y + 0.01)
      c.stroke()
    }
  }

  const onDrawMove = async (e: React.PointerEvent) => {
    const drag = drawing.current
    if (!drag) return
    const p = drawPoint(e)
    if (tool === 'brush' || tool === 'eraser') {
      const c = strokeStyle()
      c.beginPath()
      c.moveTo(drag.startX, drag.startY)
      c.lineTo(p.x, p.y)
      c.stroke()
      drag.startX = p.x
      drag.startY = p.y
      return
    }
    // Forma: volta ao retrato de antes do arrasto e desenha a prévia.
    await restore(drag.snapshot)
    const c = strokeStyle()
    c.beginPath()
    if (tool === 'line') {
      c.moveTo(drag.startX, drag.startY)
      c.lineTo(p.x, p.y)
    } else if (tool === 'rect') {
      c.rect(drag.startX, drag.startY, p.x - drag.startX, p.y - drag.startY)
    } else if (tool === 'circle') {
      const rx = Math.abs(p.x - drag.startX) / 2
      const ry = Math.abs(p.y - drag.startY) / 2
      c.ellipse(drag.startX + (p.x - drag.startX) / 2, drag.startY + (p.y - drag.startY) / 2, rx, ry, 0, 0, Math.PI * 2)
    }
    c.stroke()
  }

  const useDrawing = async () => {
    const out = document.createElement('canvas')
    out.width = DRAW_SIZE
    out.height = DRAW_SIZE
    const c = out.getContext('2d')!
    if (parchmentBg) {
      c.fillStyle = '#f3e5c3'
      c.fillRect(0, 0, DRAW_SIZE, DRAW_SIZE)
    }
    c.drawImage(canvasRef.current!, 0, 0)
    const id = await storePng(out.toDataURL('image/png'), 'simbolo-desenho.png')
    if (id) onPick(id)
  }

  const tabButton = (value: Tab, label: string) => (
    <button
      className={`rounded-full px-4 py-1.5 text-sm ${tab === value ? 'bg-accent text-accent-ink' : 'bg-raised'}`}
      onClick={() => setTab(value)}
      data-symbol-tab={value}
    >
      {label}
    </button>
  )

  const toolButton = (value: Tool, label: string) => (
    <button
      className={`rounded px-3 py-1.5 text-sm ${tool === value ? 'bg-accent text-accent-ink' : 'bg-raised'}`}
      onClick={() => setTool(value)}
      data-symbol-tool={value}
    >
      {label}
    </button>
  )

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-6"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
      data-symbol-editor
    >
      <div
        className="flex h-[88vh] w-[min(1024px,94vw)] flex-col gap-4 overflow-hidden rounded-xl border border-line bg-panel p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3">
          <h2 className="font-serif text-xl">{title}</h2>
          <div className="flex gap-2">
            {currentId && (
              <button className="rounded border border-line px-3 py-1.5 text-sm" onClick={() => onPick(null)}>
                {t('language.symbol.remove')}
              </button>
            )}
            <button className="rounded border border-line px-3 py-1.5 text-sm" onClick={onClose}>
              {t('common.close')}
            </button>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap gap-2">
          {tabButton('library', t('language.symbol.tabLibrary'))}
          {tabButton('crop', t('language.symbol.tabCrop'))}
          {tabButton('draw', t('language.symbol.tabDraw'))}
        </div>

        {tab === 'library' && (
          <>
            <p className="shrink-0 text-sm text-muted">{t('language.symbol.libraryHint')}</p>
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
              <MediaLibrary
                pickable={(item) => item.type === 'image' && !isPdfMedia(item) && !isVideoMedia(item)}
                currentId={currentId}
                onPick={(item) => {
                  setSource(item)
                  setCrop({ x: 0.25, y: 0.25, w: 0.5, h: 0.5 })
                  setTab('crop')
                }}
              />
            </div>
          </>
        )}

        {tab === 'crop' && (
          <div className="flex min-h-0 flex-1 flex-col gap-3">
            <p className="text-sm text-muted">{t('language.symbol.cropHint')}</p>
            {source ? (
              <>
                <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden">
                  <div className="overflow-hidden">
                  <div
                    ref={cropBoxRef}
                    className="relative max-h-full touch-none select-none"
                    onPointerDown={onCropDown}
                    onPointerMove={onCropMove}
                    onPointerUp={() => (cropDrag.current = null)}
                    data-symbol-crop
                  >
                    <img
                      src={mediaUrl(source.filePath)}
                      alt=""
                      draggable={false}
                      className="max-h-[52vh] w-auto max-w-full object-contain"
                    />
                    <div
                      className="absolute cursor-move border-2 border-accent"
                      style={{
                        left: `${crop.x * 100}%`,
                        top: `${crop.y * 100}%`,
                        width: `${crop.w * 100}%`,
                        height: `${crop.h * 100}%`,
                        boxShadow: '0 0 0 9999px rgba(0,0,0,0.55)',
                      }}
                      data-symbol-crop-rect
                    >
                      <span
                        data-crop-handle="1"
                        className="absolute -bottom-2 -right-2 h-4 w-4 cursor-nwse-resize rounded-full border border-line bg-accent"
                      />
                    </div>
                  </div>
                  </div>
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  <button
                    className="rounded bg-accent px-4 py-2 text-sm text-accent-ink disabled:opacity-50"
                    disabled={saving}
                    onClick={() => void useCrop()}
                    data-symbol-use-crop
                  >
                    {saving ? t('language.symbol.saving') : t('language.symbol.useCrop')}
                  </button>
                  <button
                    className="rounded bg-raised px-4 py-2 text-sm disabled:opacity-50"
                    disabled={saving}
                    onClick={() => onPick(source.id)}
                    data-symbol-use-whole
                  >
                    {t('language.symbol.useWhole')}
                  </button>
                </div>
              </>
            ) : (
              <p className="text-muted">{t('language.symbol.cropEmpty')}</p>
            )}
          </div>
        )}

        {/* Desenho fica montado escondido: trocar de aba não apaga o traço. */}
        <div className={tab === 'draw' ? 'flex min-h-0 flex-1 flex-col gap-3 overflow-auto' : 'hidden'}>
            <p className="text-sm text-muted">{t('language.symbol.drawHint')}</p>
            <div className="flex flex-wrap items-center gap-2">
              {toolButton('brush', t('language.symbol.toolBrush'))}
              {toolButton('eraser', t('language.symbol.toolEraser'))}
              {toolButton('line', t('language.symbol.toolLine'))}
              {toolButton('rect', t('language.symbol.toolRect'))}
              {toolButton('circle', t('language.symbol.toolCircle'))}
              {toolButton('fill', t('language.symbol.toolFill'))}
              <span className="mx-1 h-6 w-px bg-line" />
              {PALETTE.map((c) => (
                <button
                  key={c}
                  aria-label={`${t('language.symbol.color')} ${c}`}
                  className={`h-7 w-7 rounded-full border ${color === c ? 'ring-2 ring-accent' : 'border-line'}`}
                  style={{ background: c }}
                  onClick={() => setColor(c)}
                />
              ))}
              <input
                type="color"
                aria-label={t('language.symbol.color')}
                className="h-8 w-10 cursor-pointer rounded bg-raised"
                value={color}
                onChange={(e) => setColor(e.target.value)}
              />
              <label className="flex items-center gap-2 text-sm text-muted">
                {t('language.symbol.size')}
                <input
                  type="range"
                  min={2}
                  max={60}
                  value={size}
                  aria-label={t('language.symbol.size')}
                  onChange={(e) => setSize(Number(e.target.value))}
                />
                <span className="w-8">{size}</span>
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button className="rounded bg-raised px-3 py-1.5 text-sm disabled:opacity-50" disabled={undoStack.current.length === 0} onClick={() => void undo()} data-symbol-undo>
                {t('language.symbol.undo')}
              </button>
              <button className="rounded bg-raised px-3 py-1.5 text-sm disabled:opacity-50" disabled={redoStack.current.length === 0} onClick={() => void redo()} data-symbol-redo>
                {t('language.symbol.redo')}
              </button>
              <button
                className="rounded bg-raised px-3 py-1.5 text-sm"
                onClick={() => {
                  pushUndo()
                  ctx().clearRect(0, 0, DRAW_SIZE, DRAW_SIZE)
                }}
                data-symbol-clear
              >
                {t('language.symbol.clear')}
              </button>
              <span className="mx-1 h-6 w-px bg-line" />
              <span className="text-sm text-muted">{t('language.symbol.background')}</span>
              <button className={`rounded-full px-3 py-1 text-sm ${!parchmentBg ? 'bg-accent text-accent-ink' : 'bg-raised'}`} onClick={() => setParchmentBg(false)}>
                {t('language.symbol.bgTransparent')}
              </button>
              <button className={`rounded-full px-3 py-1 text-sm ${parchmentBg ? 'bg-accent text-accent-ink' : 'bg-raised'}`} onClick={() => setParchmentBg(true)}>
                {t('language.symbol.bgParchment')}
              </button>
            </div>
            <div className="flex items-start justify-center">
              <canvas
                ref={canvasRef}
                width={DRAW_SIZE}
                height={DRAW_SIZE}
                className="aspect-square w-[min(52vh,90vw)] touch-none rounded-lg border border-line"
                style={{
                  background: parchmentBg
                    ? '#f3e5c3'
                    : 'repeating-conic-gradient(#d8cdb4 0% 25%, #efe6cf 0% 50%) 0 0/24px 24px',
                  cursor: tool === 'fill' ? 'pointer' : 'crosshair',
                }}
                onPointerDown={onDrawDown}
                onPointerMove={(e) => void onDrawMove(e)}
                onPointerUp={() => (drawing.current = null)}
                data-symbol-canvas
              />
            </div>
            <div className="flex shrink-0 gap-2">
              <button
                className="rounded bg-accent px-4 py-2 text-sm text-accent-ink disabled:opacity-50"
                disabled={saving}
                onClick={() => void useDrawing()}
                data-symbol-use-drawing
              >
                {saving ? t('language.symbol.saving') : t('language.symbol.useDrawing')}
              </button>
            </div>
        </div>
      </div>
    </div>
  )
}
