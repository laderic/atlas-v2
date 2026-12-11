import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import {
  pinchTransform,
  zoomAt,
  type ViewPoint,
  type ViewTransform,
} from './viewport'
import {
  armGhostClickGuard,
  classifyRelease,
  dragAnchor,
  dragDeltaFromAnchor,
  exceedsDragThreshold,
  isGhostClick,
  LONG_PRESS_MS,
  type GhostClickGuard,
} from './gesture'

/**
 * Gestos de toque da vista de quadros e mapas: um dedo arrasta a
 * vista, dois dedos fazem pinça (zoom + mover), toque curto avisa
 * `onTap`. No quadro, um dedo sobre um nó arrasta o NÓ em vez da
 * vista (`onDragStart` decide pelo alvo do toque) — e segurar o nó
 * sem mover avisa `onLongPress` (menu do nó).
 *
 * Desambiguação (0.7.4, reporte do laderic: o texto solto parecia
 * tentar abrir a interface e escrever ao mesmo tempo): um gesto,
 * um desfecho — a conta mora em `gesture.ts` (pura, testada). Nada
 * se move antes de cruzar o limiar de arrasto (a vista não escorrega
 * num toque, o nó não pula), arrastar nunca abre editor/card ao
 * soltar, toque só abre se for curto e parado, e o clique sintético
 * que o navegador dispara ao soltar o dedo é engolido para não cair
 * na folha de baixo que o toque acabou de abrir.
 *
 * `touch-action: none` no contêiner (CSS) é o que impede o
 * navegador de roubar o gesto para rolar a página.
 */

export interface PanZoomOptions {
  minScale: number
  maxScale: number
  /** Toque curto sem arrastar (ponto em px da tela, relativo ao contêiner). */
  onTap?: (screen: ViewPoint) => void
  /**
   * Um dedo desceu: se devolver true, o gesto vira arrastar de nó e os
   * movimentos chegam em `onDragMove` (deslocamento em px do mundo,
   * contado do ponto em que o limiar de arrasto foi cruzado).
   */
  onDragStart?: (screen: ViewPoint, target: EventTarget | null) => boolean
  onDragMove?: (worldDelta: ViewPoint) => void
  /** `moved` = arrastou de verdade; sem mover, foi um toque curto no nó. */
  onDragEnd?: (moved: boolean) => void
  /** Arrastar interrompido (segundo dedo, cancelamento, faixa morta): desfazer a prévia. */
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
  /** Ponto em que o limiar de arrasto foi cruzado (origem do deslocamento). */
  anchorScreen: ViewPoint | null
  // pinça
  startTransform: ViewTransform
  startMid: ViewPoint
  startDist: number
  longPressTimer: ReturnType<typeof setTimeout> | null
  longPressed: boolean
}

export function usePanZoom(options: PanZoomOptions) {
  const [transform, setTransformState] = useState<ViewTransform>({ scale: 1, tx: 0, ty: 0 })
  const transformRef = useRef(transform)
  const optionsRef = useRef(options)
  optionsRef.current = options
  const pointers = useRef(new Map<number, ViewPoint>())
  const gesture = useRef<Gesture | null>(null)
  const ghostGuard = useRef<GhostClickGuard | null>(null)

  const setTransform = useCallback((next: ViewTransform) => {
    transformRef.current = next
    setTransformState(next)
  }, [])

  // Engole o clique sintético que o navegador dispara ao soltar o
  // dedo do canvas: sem isso, ele cai na folha de baixo que o toque
  // acabou de abrir (editor do texto solto, menu do nó) — fechando
  // no fundo, focando o campo ou apertando um botão no mesmo gesto.
  useEffect(() => {
    const swallowGhostClick = (e: MouseEvent) => {
      if (isGhostClick(ghostGuard.current, { x: e.clientX, y: e.clientY }, Date.now())) {
        ghostGuard.current = null
        e.preventDefault()
        e.stopPropagation()
      }
    }
    window.addEventListener('click', swallowGhostClick, true)
    return () => window.removeEventListener('click', swallowGhostClick, true)
  }, [])

  const pointOf = (e: ReactPointerEvent<HTMLElement>): ViewPoint => {
    const rect = e.currentTarget.getBoundingClientRect()
    return { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }

  const clearLongPress = (g: Gesture) => {
    if (g.longPressTimer) clearTimeout(g.longPressTimer)
    g.longPressTimer = null
  }

  const onPointerDown = useCallback((e: ReactPointerEvent<HTMLElement>) => {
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
        anchorScreen: null,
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
      anchorScreen: null,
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
  }, [])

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
      if (!g.moved && exceedsDragThreshold(g.startScreen, point)) {
        g.moved = true
        g.anchorScreen = dragAnchor(g.startScreen, point)
        clearLongPress(g)
      }
      // Antes de cruzar o limiar, nada se move: um toque que vai abrir
      // o editor/card não escorrega a vista nem o nó no caminho.
      if (g.moved && !g.longPressed) {
        if (g.mode === 'pan') {
          const stepX = point.x - g.lastScreen.x
          const stepY = point.y - g.lastScreen.y
          if (stepX !== 0 || stepY !== 0) {
            const t = transformRef.current
            setTransform({ ...t, tx: t.tx + stepX, ty: t.ty + stepY })
          }
        } else if (g.anchorScreen) {
          opts.onDragMove?.(
            dragDeltaFromAnchor(g.anchorScreen, point, transformRef.current.scale),
          )
        }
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
          // Já nasceu "movido": soltar esse dedo nunca vira toque.
          const [remaining] = [...pointers.current.values()]
          gesture.current = {
            ...g,
            mode: 'pan',
            startScreen: remaining,
            lastScreen: remaining,
            startTime: Date.now(),
            moved: true,
            anchorScreen: remaining,
          }
        } else if (pointers.current.size === 0) {
          gesture.current = null
          if (!cancelled) {
            ghostGuard.current = armGhostClickGuard(
              { x: e.clientX, y: e.clientY },
              Date.now(),
            )
          }
        }
        return
      }
      clearLongPress(g)
      gesture.current = null
      // Arma o guarda-clique-fantasma ANTES de avisar o desfecho: é o
      // desfecho (abrir editor/menu/card) que monta a interface onde
      // o clique sintético cairia.
      if (!cancelled) {
        ghostGuard.current = armGhostClickGuard({ x: e.clientX, y: e.clientY }, Date.now())
      }
      const kind = classifyRelease({
        moved: g.moved,
        longPressed: g.longPressed,
        durationMs: Date.now() - g.startTime,
        cancelled,
      })
      if (g.mode === 'drag') {
        if (kind === 'drag') opts.onDragEnd?.(true)
        else if (kind === 'tap') opts.onDragEnd?.(false)
        // long-press (menu já aberto) e faixa morta: só desfaz a prévia.
        else opts.onDragCancel?.()
        return
      }
      if (kind === 'tap') opts.onTap?.(point)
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

  /** Segurar no canvas não chama o menu do navegador (Android). */
  const onContextMenu = useCallback((e: React.MouseEvent<HTMLElement>) => {
    e.preventDefault()
  }, [])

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
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel,
      onContextMenu,
      onWheel,
    },
  }
}
