import { useCallback, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import {
  pinchTransform,
  zoomAt,
  type ViewPoint,
  type ViewTransform,
} from './viewport'

/**
 * Gestos de toque da vista de quadros e mapas (0.7.3): um dedo arrasta
 * a vista, dois dedos fazem pinça (zoom + mover), toque curto avisa
 * `onTap`. No quadro, um dedo sobre um nó arrasta o NÓ em vez da vista
 * (`onDragStart` decide pelo alvo do toque) — e segurar o nó sem mover
 * avisa `onLongPress` (menu do nó).
 *
 * A conta mora em `viewport.ts` (pura, testada); aqui é a máquina de
 * estados dos ponteiros. `touch-action: none` no contêiner (CSS) é o
 * que impede o navegador de roubar o gesto para rolar a página.
 */

export interface PanZoomOptions {
  minScale: number
  maxScale: number
  /** Toque curto sem arrastar (ponto em px da tela, relativo ao contêiner). */
  onTap?: (screen: ViewPoint) => void
  /**
   * Um dedo desceu: se devolver true, o gesto vira arrastar de nó e os
   * movimentos chegam em `onDragMove` (deslocamento em px do mundo).
   */
  onDragStart?: (screen: ViewPoint, target: EventTarget | null) => boolean
  onDragMove?: (worldDelta: ViewPoint) => void
  /** `moved` = arrastou de verdade; sem mover, foi um toque no nó. */
  onDragEnd?: (moved: boolean) => void
  /** Arrastar interrompido (segundo dedo, cancelamento): desfazer a prévia. */
  onDragCancel?: () => void
  /** Segurar sem mover (só quando `onDragStart` aceitou o gesto). */
  onLongPress?: () => void
}

type GestureMode = 'pan' | 'drag' | 'pinch'

interface Gesture {
  mode: GestureMode
  startScreen: ViewPoint
  startTime: number
  lastScreen: ViewPoint
  moved: boolean
  // pinça
  startTransform: ViewTransform
  startMid: ViewPoint
  startDist: number
  longPressTimer: ReturnType<typeof setTimeout> | null
  longPressed: boolean
}

const TAP_MAX_MOVE_PX = 10
const TAP_MAX_MS = 500
const LONG_PRESS_MS = 550

export function usePanZoom(options: PanZoomOptions) {
  const [transform, setTransformState] = useState<ViewTransform>({ scale: 1, tx: 0, ty: 0 })
  const transformRef = useRef(transform)
  const optionsRef = useRef(options)
  optionsRef.current = options
  const pointers = useRef(new Map<number, ViewPoint>())
  const gesture = useRef<Gesture | null>(null)

  const setTransform = useCallback((next: ViewTransform) => {
    transformRef.current = next
    setTransformState(next)
  }, [])

  const pointOf = (e: ReactPointerEvent<HTMLElement>): ViewPoint => {
    const rect = e.currentTarget.getBoundingClientRect()
    return { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }

  const clearLongPress = (g: Gesture) => {
    if (g.longPressTimer) clearTimeout(g.longPressTimer)
    g.longPressTimer = null
  }

  const onPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      const point = pointOf(e)
      pointers.current.set(e.pointerId, point)
      try {
        e.currentTarget.setPointerCapture(e.pointerId)
      } catch {
        // Ponteiro já solto: o gesto segue sem captura.
      }
      const opts = optionsRef.current
      if (pointers.current.size === 2) {
        // Segundo dedo: vira pinça. Se estava arrastando um nó, desfaz.
        const g = gesture.current
        if (g) {
          clearLongPress(g)
          if (g.mode === 'drag') opts.onDragCancel?.()
        }
        const [a, b] = [...pointers.current.values()]
        gesture.current = {
          mode: 'pinch',
          startScreen: point,
          startTime: Date.now(),
          lastScreen: point,
          moved: true,
          startTransform: transformRef.current,
          startMid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
          startDist: Math.hypot(a.x - b.x, a.y - b.y),
          longPressTimer: null,
          longPressed: false,
        }
        return
      }
      if (pointers.current.size > 2) return
      const dragging = opts.onDragStart?.(point, e.target) ?? false
      const g: Gesture = {
        mode: dragging ? 'drag' : 'pan',
        startScreen: point,
        startTime: Date.now(),
        lastScreen: point,
        moved: false,
        startTransform: transformRef.current,
        startMid: point,
        startDist: 0,
        longPressTimer: null,
        longPressed: false,
      }
      if (dragging && opts.onLongPress) {
        g.longPressTimer = setTimeout(() => {
          if (gesture.current === g && !g.moved) {
            g.longPressed = true
            opts.onLongPress?.()
          }
        }, LONG_PRESS_MS)
      }
      gesture.current = g
    },
    [],
  )

  const onPointerMove = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      if (!pointers.current.has(e.pointerId)) return
      const point = pointOf(e)
      pointers.current.set(e.pointerId, point)
      const g = gesture.current
      if (!g) return
      const opts = optionsRef.current
      if (g.mode === 'pinch') {
        if (pointers.current.size < 2) return
        const [a, b] = [...pointers.current.values()]
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
        const dist = Math.hypot(a.x - b.x, a.y - b.y)
        setTransform(
          pinchTransform(g.startTransform, g.startMid, g.startDist, mid, dist, opts.minScale, opts.maxScale),
        )
        g.lastScreen = point
        return
      }
      const dx = point.x - g.startScreen.x
      const dy = point.y - g.startScreen.y
      if (!g.moved && Math.hypot(dx, dy) > TAP_MAX_MOVE_PX) {
        g.moved = true
        clearLongPress(g)
      }
      if (g.mode === 'pan') {
        const stepX = point.x - g.lastScreen.x
        const stepY = point.y - g.lastScreen.y
        if (stepX !== 0 || stepY !== 0) {
          const t = transformRef.current
          setTransform({ ...t, tx: t.tx + stepX, ty: t.ty + stepY })
        }
      } else if (g.moved && !g.longPressed) {
        const scale = transformRef.current.scale
        opts.onDragMove?.({ x: dx / scale, y: dy / scale })
      }
      g.lastScreen = point
    },
    [setTransform],
  )

  const finishPointer = useCallback(
    (e: ReactPointerEvent<HTMLElement>, cancelled: boolean) => {
      const point = pointOf(e)
      pointers.current.delete(e.pointerId)
      const g = gesture.current
      if (!g) return
      const opts = optionsRef.current
      if (g.mode === 'pinch') {
        if (pointers.current.size === 1) {
          // Sobrou um dedo: continua como pan a partir dele, sem pulo.
          const [remaining] = [...pointers.current.values()]
          gesture.current = {
            ...g,
            mode: 'pan',
            startScreen: remaining,
            lastScreen: remaining,
            startTime: Date.now(),
            moved: true,
          }
        } else if (pointers.current.size === 0) {
          gesture.current = null
        }
        return
      }
      clearLongPress(g)
      gesture.current = null
      if (cancelled) {
        if (g.mode === 'drag') opts.onDragCancel?.()
        return
      }
      if (g.longPressed) {
        // O menu do nó já abriu; soltar o dedo não faz mais nada.
        if (g.mode === 'drag') opts.onDragCancel?.()
        return
      }
      if (g.mode === 'drag') {
        opts.onDragEnd?.(g.moved)
        return
      }
      const quick = Date.now() - g.startTime <= TAP_MAX_MS
      if (!g.moved && quick) opts.onTap?.(point)
    },
    [],
  )

  const onPointerUp = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => finishPointer(e, false),
    [finishPointer],
  )
  const onPointerCancel = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => finishPointer(e, true),
    [finishPointer],
  )

  /** Roda do mouse (testar no navegador do PC): zoom no cursor. */
  const onWheel = useCallback(
    (e: React.WheelEvent<HTMLElement>) => {
      const opts = optionsRef.current
      const point = pointOf(e as unknown as ReactPointerEvent<HTMLElement>)
      const factor = Math.exp(-e.deltaY * 0.0015)
      setTransform(
        zoomAt(transformRef.current, point, transformRef.current.scale * factor, opts.minScale, opts.maxScale),
      )
    },
    [setTransform],
  )

  return {
    transform,
    transformRef,
    setTransform,
    handlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel, onWheel },
  }
}
