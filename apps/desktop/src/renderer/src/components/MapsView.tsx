import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { MapPin, MapStamp, MapTerrain, TerrainKind, WorldMap } from '@atlas/core'
import { TERRAIN_KINDS, terrainColor } from '@atlas/core/browser'
import { MAP_STAMP_CATEGORIES, stampUrl } from '../lib/mapStamps'
import { mediaUrl } from '../lib/media'
import { safeCall } from '../lib/safeApi'
import { useUi } from '../store/ui'
import { useWorkspace } from '../store/workspace'
import { ImportByLink } from './ImportByLink'

/**
 * Mapas (Fase 2, 0.3.0): mapas de imagem (foto de fundo + pins de cards)
 * e mapas desenhados (pergaminho + carimbos + pins), com pan/zoom e
 * exportação para PNG.
 */
export function MapsView({ worldId, onOpenCard }: { worldId: string; onOpenCard: (id: string) => void }) {
  const { cards, cardTypes, media, addMediaItem, loadMedia } = useWorkspace()
  const [maps, setMaps] = useState<WorldMap[]>([])
  const [activeMapId, setActiveMapId] = useState<string | null>(null)
  const [pins, setPins] = useState<MapPin[]>([])
  const [stamps, setStamps] = useState<MapStamp[]>([])
  const [terrain, setTerrain] = useState<MapTerrain[]>([])
  const [loading, setLoading] = useState(true)

  const [newMapName, setNewMapName] = useState('')
  const [createMode, setCreateMode] = useState<'drawn' | 'image' | null>(null)
  const [selectedBgId, setSelectedBgId] = useState<string>('')
  const [uploading, setUploading] = useState(false)
  // Tamanho do mapa desenhado (0.3.1, item 6): predefinições + personalizado.
  const [drawnSize, setDrawnSize] = useState<'small' | 'medium' | 'large' | 'huge' | 'custom'>('medium')
  const [customWidth, setCustomWidth] = useState('1600')
  const [customHeight, setCustomHeight] = useState('1200')

  const DRAWN_SIZES = {
    small: { label: 'Pequeno', width: 800, height: 600 },
    medium: { label: 'Médio', width: 1600, height: 1200 },
    large: { label: 'Grande', width: 2400, height: 1800 },
    huge: { label: 'Enorme', width: 3200, height: 2400 },
    custom: { label: 'Personalizado', width: 1600, height: 1200 },
  } as const

  const resolveDrawnSize = (): { width: number; height: number } => {
    if (drawnSize !== 'custom') {
      const preset = DRAWN_SIZES[drawnSize]
      return { width: preset.width, height: preset.height }
    }
    const clamp = (value: string, fallback: number) => {
      const n = Math.round(Number(value))
      return Number.isFinite(n) ? Math.min(4000, Math.max(400, n)) : fallback
    }
    return { width: clamp(customWidth, 1600), height: clamp(customHeight, 1200) }
  }
  const fileRef = useRef<HTMLInputElement>(null)

  // Vista do canvas (pan em px de tela, zoom multiplicador).
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [zoom, setZoom] = useState(1)
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<HTMLDivElement>(null)

  // Modos de interação sobre o mapa.
  const [addPinMode, setAddPinMode] = useState(false)
  const [pendingPin, setPendingPin] = useState<{ x: number; y: number } | null>(null)
  const [pinSearch, setPinSearch] = useState('')
  const [pinTypeFilter, setPinTypeFilter] = useState('')
  const [selectedStampAsset, setSelectedStampAsset] = useState<string | null>(null)
  const [stampCategory, setStampCategory] = useState(MAP_STAMP_CATEGORIES[0]?.id ?? '')
  const [selectedPinId, setSelectedPinId] = useState<string | null>(null)
  const [selectedStampId, setSelectedStampId] = useState<string | null>(null)
  // Pincel de terreno (0.3.2, só em mapa desenhado): tipo ativo, borracha,
  // tamanho do pincel em px de mapa e o traço sendo desenhado.
  const [terrainKind, setTerrainKind] = useState<TerrainKind | null>(null)
  const [terrainEraser, setTerrainEraser] = useState(false)
  const [brushPx, setBrushPx] = useState(60)
  const [draftStroke, setDraftStroke] = useState<{ kind: TerrainKind; size: number; points: { x: number; y: number }[] } | null>(null)
  const strokeRef = useRef<{ kind: TerrainKind; size: number; points: { x: number; y: number }[] } | null>(null)
  // Posição otimista enquanto um pin/carimbo é arrastado.
  const [dragPos, setDragPos] = useState<{ id: string; kind: 'pin' | 'stamp'; x: number; y: number } | null>(null)

  const activeMap = maps.find((m) => m.id === activeMapId) ?? null
  const mediaById = useMemo(() => new Map(media.map((m) => [m.id, m])), [media])
  const cardById = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards])
  const backgroundMedia = activeMap?.backgroundMediaId ? mediaById.get(activeMap.backgroundMediaId) : undefined
  const images = useMemo(() => media.filter((m) => m.type !== 'video'), [media])

  /** Cards do seletor de pin (0.3.2): busca por texto + filtro por tipo. */
  const pinCards = useMemo(() => {
    const query = pinSearch.trim().toLowerCase()
    return cards.filter((card) => {
      if (query && !card.title.toLowerCase().includes(query)) return false
      if (pinTypeFilter && card.typeId !== pinTypeFilter) return false
      return true
    })
  }, [cards, pinSearch, pinTypeFilter])

  const loadMaps = useCallback(async () => {
    setLoading(true)
    try {
      const list = await safeCall('Não foi possível carregar os mapas', () => window.atlas.maps.list(worldId))
      setMaps(list)
      setActiveMapId((prev) => (prev && list.some((m) => m.id === prev) ? prev : (list[0]?.id ?? null)))
    } catch {
      setMaps([])
    } finally {
      setLoading(false)
    }
  }, [worldId])

  useEffect(() => {
    void loadMaps()
  }, [loadMaps])

  // Pins, carimbos e terrenos do mapa ativo.
  useEffect(() => {
    if (!activeMapId) {
      setPins([])
      setStamps([])
      setTerrain([])
      return
    }
    let cancelled = false
    void (async () => {
      try {
        const [p, s, t] = await Promise.all([
          safeCall('Não foi possível carregar os pins', () => window.atlas.maps.pins(activeMapId)),
          safeCall('Não foi possível carregar os carimbos', () => window.atlas.maps.stamps(activeMapId)),
          safeCall('Não foi possível carregar os terrenos', () => window.atlas.maps.terrain(activeMapId)),
        ])
        if (!cancelled) {
          setPins(p)
          setStamps(s)
          setTerrain(t)
        }
      } catch {
        if (!cancelled) {
          setPins([])
          setStamps([])
          setTerrain([])
        }
      }
    })()
    setSelectedPinId(null)
    setSelectedStampId(null)
    setPendingPin(null)
    setAddPinMode(false)
    setSelectedStampAsset(null)
    setTerrainKind(null)
    setTerrainEraser(false)
    setDraftStroke(null)
    strokeRef.current = null
    setPan({ x: 0, y: 0 })
    setZoom(1)
    return () => {
      cancelled = true
    }
  }, [activeMapId])

  const createDrawnMap = async () => {
    const name = newMapName.trim()
    if (!name) return
    const { width, height } = resolveDrawnSize()
    try {
      const map = await safeCall('Não foi possível criar o mapa', () =>
        window.atlas.maps.create({ worldId, name, kind: 'drawn', width, height }),
      )
      setMaps((prev) => [...prev, map])
      setActiveMapId(map.id)
      setNewMapName('')
      setCreateMode(null)
    } catch {
      // O safeCall já mostrou o toast de erro.
    }
  }

  const createImageMap = async (backgroundMediaId: string) => {
    const name = newMapName.trim()
    if (!name) return
    try {
      const map = await safeCall('Não foi possível criar o mapa', () =>
        window.atlas.maps.create({ worldId, name, kind: 'image', backgroundMediaId }),
      )
      setMaps((prev) => [...prev, map])
      setActiveMapId(map.id)
      setNewMapName('')
      setCreateMode(null)
      setSelectedBgId('')
    } catch {
      // O safeCall já mostrou o toast de erro.
    }
  }

  const uploadBackground = async (file: File) => {
    setUploading(true)
    try {
      const path = window.atlas.media.getPathForFile(file)
      const item = await safeCall('Não foi possível importar a imagem', () =>
        window.atlas.media.store({ worldId, filePath: path }),
      )
      addMediaItem(item)
      await loadMedia(worldId)
      await createImageMap(item.id)
    } catch {
      // O safeCall já mostrou o toast de erro.
    } finally {
      setUploading(false)
    }
  }

  const removeMap = async (map: WorldMap) => {
    if (!window.confirm(`Excluir o mapa "${map.name}"? Pins, carimbos e terrenos dele também serão excluídos.`)) return
    try {
      await safeCall('Não foi possível excluir o mapa', () => window.atlas.maps.remove(map.id))
      setMaps((prev) => prev.filter((m) => m.id !== map.id))
      if (activeMapId === map.id) setActiveMapId(null)
    } catch {
      // O safeCall já mostrou o toast de erro.
    }
  }

  /** Posição (0..1) no mapa a partir de um clique na tela. */
  const pointFromEvent = (e: React.PointerEvent | React.MouseEvent): { x: number; y: number } | null => {
    const el = mapRef.current
    if (!el) return null
    const rect = el.getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0) return null
    return {
      x: Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)),
      y: Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height)),
    }
  }

  // --- Pan do fundo (arrastar) vs. clique (sem arrastar) ---
  const panDrag = useRef<{ startX: number; startY: number; panX: number; panY: number; moved: boolean } | null>(null)

  const onMapPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return
    if (terrainEraser) {
      // Borracha: o clique num traço apaga o traço (onClick do traço);
      // não inicia pan para o clique chegar ao traço.
      return
    }
    if (terrainKind && activeMap) {
      // Pincel de terreno: arrastar pinta o traço, não move a vista.
      const point = pointFromEvent(e)
      if (!point) return
      const stroke = { kind: terrainKind, size: brushPx / activeMap.width, points: [point] }
      strokeRef.current = stroke
      setDraftStroke(stroke)
      ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
      return
    }
    panDrag.current = { startX: e.clientX, startY: e.clientY, panX: pan.x, panY: pan.y, moved: false }
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  }

  const onMapPointerMove = (e: React.PointerEvent) => {
    const stroke = strokeRef.current
    if (stroke) {
      const point = pointFromEvent(e)
      if (!point) return
      const last = stroke.points[stroke.points.length - 1]
      // Amostra os pontos: só grava quando andou o bastante, para o traço
      // não virar milhares de pontos num arrastar longo.
      if (Math.abs(point.x - last.x) + Math.abs(point.y - last.y) >= 0.008) {
        stroke.points.push(point)
        setDraftStroke({ ...stroke, points: [...stroke.points] })
      }
      return
    }
    const drag = panDrag.current
    if (!drag) return
    const dx = e.clientX - drag.startX
    const dy = e.clientY - drag.startY
    if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true
    if (drag.moved) setPan({ x: drag.panX + dx, y: drag.panY + dy })
  }

  const onMapPointerUp = (e: React.PointerEvent) => {
    const stroke = strokeRef.current
    strokeRef.current = null
    if (stroke) {
      // Fim do traço de terreno: grava no banco ao soltar o mouse.
      setDraftStroke(null)
      if (!activeMap) return
      const points =
        stroke.points.length === 1
          ? [...stroke.points, { x: Math.min(1, stroke.points[0].x + 0.002), y: stroke.points[0].y }]
          : stroke.points
      void (async () => {
        try {
          const saved = await safeCall('Não foi possível pintar o terreno', () =>
            window.atlas.maps.addTerrain({ mapId: activeMap.id, kind: stroke.kind, points, size: stroke.size }),
          )
          setTerrain((prev) => [...prev, saved])
        } catch {
          // O safeCall já mostrou o toast de erro.
        }
      })()
      return
    }
    const drag = panDrag.current
    panDrag.current = null
    if (!drag || drag.moved || !activeMap) return
    const point = pointFromEvent(e)
    if (!point) return
    if (addPinMode) {
      setPendingPin(point)
      setPinSearch('')
      setPinTypeFilter('')
      return
    }
    if (selectedStampAsset) {
      void (async () => {
        try {
          const stamp = await safeCall('Não foi possível colocar o carimbo', () =>
            window.atlas.maps.addStamp({ mapId: activeMap.id, asset: selectedStampAsset, x: point.x, y: point.y, scale: 1 }),
          )
          setStamps((prev) => [...prev, stamp])
        } catch {
          // O safeCall já mostrou o toast de erro.
        }
      })()
      return
    }
    setSelectedPinId(null)
    setSelectedStampId(null)
  }

  /** Apaga um traço de terreno (borracha: clique no traço). */
  const removeTerrain = async (stroke: MapTerrain) => {
    try {
      await safeCall('Não foi possível apagar o terreno', () => window.atlas.maps.removeTerrain(stroke.id))
      setTerrain((prev) => prev.filter((t) => t.id !== stroke.id))
    } catch {
      // O safeCall já mostrou o toast de erro.
    }
  }

  const zoomAt = (factor: number) => {
    setZoom((z) => Math.min(4, Math.max(0.2, z * factor)))
  }

  const resetView = () => {
    setPan({ x: 0, y: 0 })
    setZoom(1)
  }

  // --- Pins ---
  const addPin = async (cardId: string) => {
    if (!activeMap || !pendingPin) return
    try {
      const pin = await safeCall('Não foi possível adicionar o pin', () =>
        window.atlas.maps.addPin({ mapId: activeMap.id, cardId, x: pendingPin.x, y: pendingPin.y }),
      )
      setPins((prev) => [...prev, pin])
      setPendingPin(null)
      setAddPinMode(false)
    } catch {
      // O safeCall já mostrou o toast de erro.
    }
  }

  const removePin = async (pin: MapPin) => {
    const card = cardById.get(pin.cardId)
    if (!window.confirm(`Remover o pin de "${card?.title ?? 'card'}" do mapa?`)) return
    try {
      await safeCall('Não foi possível remover o pin', () => window.atlas.maps.removePin(pin.id))
      setPins((prev) => prev.filter((p) => p.id !== pin.id))
      setSelectedPinId(null)
    } catch {
      // O safeCall já mostrou o toast de erro.
    }
  }

  const pinDrag = useRef<{ id: string; startX: number; startY: number; origX: number; origY: number; moved: boolean } | null>(null)

  const onPinPointerDown = (e: React.PointerEvent, pin: MapPin) => {
    if (e.button !== 0) return
    e.stopPropagation()
    pinDrag.current = { id: pin.id, startX: e.clientX, startY: e.clientY, origX: pin.x, origY: pin.y, moved: false }
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  }

  const onPinPointerMove = (e: React.PointerEvent, pin: MapPin) => {
    const drag = pinDrag.current
    if (!drag || drag.id !== pin.id) return
    const el = mapRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const dx = (e.clientX - drag.startX) / rect.width
    const dy = (e.clientY - drag.startY) / rect.height
    if (Math.abs(e.clientX - drag.startX) + Math.abs(e.clientY - drag.startY) > 4) drag.moved = true
    if (drag.moved) {
      setDragPos({
        id: pin.id,
        kind: 'pin',
        x: Math.min(1, Math.max(0, drag.origX + dx)),
        y: Math.min(1, Math.max(0, drag.origY + dy)),
      })
    }
  }

  const onPinPointerUp = async (e: React.PointerEvent, pin: MapPin) => {
    const drag = pinDrag.current
    pinDrag.current = null
    if (!drag || drag.id !== pin.id) return
    if (!drag.moved) {
      setSelectedPinId(pin.id)
      setSelectedStampId(null)
      onOpenCard(pin.cardId)
      return
    }
    const pos = dragPos
    setDragPos(null)
    if (!pos) return
    try {
      const updated = await safeCall('Não foi possível mover o pin', () => window.atlas.maps.movePin(pin.id, pos.x, pos.y))
      setPins((prev) => prev.map((p) => (p.id === updated.id ? updated : p)))
    } catch {
      // O safeCall já mostrou o toast de erro.
    }
  }

  // --- Carimbos ---
  const stampDrag = useRef<{ id: string; startX: number; startY: number; origX: number; origY: number; moved: boolean } | null>(null)

  const onStampPointerDown = (e: React.PointerEvent, stamp: MapStamp) => {
    if (e.button !== 0) return
    e.stopPropagation()
    stampDrag.current = { id: stamp.id, startX: e.clientX, startY: e.clientY, origX: stamp.x, origY: stamp.y, moved: false }
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  }

  const onStampPointerMove = (e: React.PointerEvent, stamp: MapStamp) => {
    const drag = stampDrag.current
    if (!drag || drag.id !== stamp.id) return
    const el = mapRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const dx = (e.clientX - drag.startX) / rect.width
    const dy = (e.clientY - drag.startY) / rect.height
    if (Math.abs(e.clientX - drag.startX) + Math.abs(e.clientY - drag.startY) > 4) drag.moved = true
    if (drag.moved) {
      setDragPos({
        id: stamp.id,
        kind: 'stamp',
        x: Math.min(1, Math.max(0, drag.origX + dx)),
        y: Math.min(1, Math.max(0, drag.origY + dy)),
      })
    }
  }

  const onStampPointerUp = async (e: React.PointerEvent, stamp: MapStamp) => {
    const drag = stampDrag.current
    stampDrag.current = null
    if (!drag || drag.id !== stamp.id) return
    if (!drag.moved) {
      setSelectedStampId(stamp.id)
      setSelectedPinId(null)
      return
    }
    const pos = dragPos
    setDragPos(null)
    if (!pos) return
    try {
      const updated = await safeCall('Não foi possível mover o carimbo', () =>
        window.atlas.maps.updateStamp(stamp.id, { x: pos.x, y: pos.y }),
      )
      setStamps((prev) => prev.map((s) => (s.id === updated.id ? updated : s)))
    } catch {
      // O safeCall já mostrou o toast de erro.
    }
  }

  const selectedStamp = stamps.find((s) => s.id === selectedStampId) ?? null
  // Rascunho local de escala/rotação: grava no banco ao soltar o slider.
  const [stampDraft, setStampDraft] = useState<{ scale: number; rotation: number } | null>(null)
  useEffect(() => {
    setStampDraft(selectedStamp ? { scale: selectedStamp.scale, rotation: selectedStamp.rotation } : null)
  }, [selectedStamp?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const commitStampDraft = async () => {
    if (!selectedStamp || !stampDraft) return
    if (stampDraft.scale === selectedStamp.scale && stampDraft.rotation === selectedStamp.rotation) return
    try {
      const updated = await safeCall('Não foi possível ajustar o carimbo', () =>
        window.atlas.maps.updateStamp(selectedStamp.id, { scale: stampDraft.scale, rotation: stampDraft.rotation }),
      )
      setStamps((prev) => prev.map((s) => (s.id === updated.id ? updated : s)))
    } catch {
      // O safeCall já mostrou o toast de erro.
    }
  }

  const removeStamp = async (stamp: MapStamp) => {
    if (!window.confirm('Excluir este carimbo do mapa?')) return
    try {
      await safeCall('Não foi possível excluir o carimbo', () => window.atlas.maps.removeStamp(stamp.id))
      setStamps((prev) => prev.filter((s) => s.id !== stamp.id))
      setSelectedStampId(null)
    } catch {
      // O safeCall já mostrou o toast de erro.
    }
  }

  // --- Exportar PNG ---
  const exportPng = async () => {
    if (!activeMap) return
    const canvas = document.createElement('canvas')
    canvas.width = activeMap.width
    canvas.height = activeMap.height
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const loadImage = async (url: string): Promise<HTMLImageElement> => {
      const res = await fetch(url)
      const blob = await res.blob()
      const objectUrl = URL.createObjectURL(blob)
      try {
        const img = new Image()
        await new Promise<void>((resolve, reject) => {
          img.onload = () => resolve()
          img.onerror = () => reject(new Error('image-load-failed'))
          img.src = objectUrl
        })
        return img
      } finally {
        URL.revokeObjectURL(objectUrl)
      }
    }

    let backgroundFailed = false
    if (activeMap.kind === 'drawn') {
      const gradient = ctx.createRadialGradient(
        activeMap.width / 2, activeMap.height / 2, 100,
        activeMap.width / 2, activeMap.height / 2, Math.max(activeMap.width, activeMap.height) / 1.4,
      )
      gradient.addColorStop(0, '#f0e4c4')
      gradient.addColorStop(1, '#e2d0a5')
      ctx.fillStyle = gradient
      ctx.fillRect(0, 0, activeMap.width, activeMap.height)
    } else if (backgroundMedia) {
      try {
        const img = await loadImage(mediaUrl(backgroundMedia.filePath))
        ctx.drawImage(img, 0, 0, activeMap.width, activeMap.height)
      } catch {
        backgroundFailed = true
        ctx.fillStyle = '#e9dcbd'
        ctx.fillRect(0, 0, activeMap.width, activeMap.height)
      }
    } else {
      ctx.fillStyle = '#e9dcbd'
      ctx.fillRect(0, 0, activeMap.width, activeMap.height)
    }

    // Terrenos (0.3.2): antes dos carimbos e pins, nas mesmas cores e
    // espessuras proporcionais da tela, com leve desfoque para parecer
    // pintado à mão e não chapado.
    for (const stroke of terrain) {
      ctx.save()
      ctx.globalAlpha = 0.55
      ctx.strokeStyle = terrainColor(stroke.kind)
      ctx.lineWidth = stroke.size * activeMap.width
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.filter = 'blur(2px)'
      ctx.beginPath()
      stroke.points.forEach((p, i) => {
        const px = p.x * activeMap.width
        const py = p.y * activeMap.height
        if (i === 0) ctx.moveTo(px, py)
        else ctx.lineTo(px, py)
      })
      ctx.stroke()
      ctx.restore()
    }

    for (const stamp of stamps) {
      try {
        const img = await loadImage(stampUrl(stamp.asset))
        const size = 120 * stamp.scale
        ctx.save()
        ctx.translate(stamp.x * activeMap.width, stamp.y * activeMap.height)
        ctx.rotate((stamp.rotation * Math.PI) / 180)
        ctx.drawImage(img, -size / 2, -size / 2, size, size)
        ctx.restore()
      } catch {
        // Carimbo que falhou não bloqueia a exportação.
      }
    }

    for (const pin of pins) {
      const card = cardById.get(pin.cardId)
      const cx = pin.x * activeMap.width
      const cy = pin.y * activeMap.height
      ctx.beginPath()
      ctx.arc(cx, cy, 16, 0, Math.PI * 2)
      ctx.fillStyle = '#b3541e'
      ctx.fill()
      ctx.lineWidth = 2
      ctx.strokeStyle = '#fff'
      ctx.stroke()
      ctx.fillStyle = '#fff'
      ctx.font = 'bold 16px serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(card?.title.trim().charAt(0).toUpperCase() ?? '?', cx, cy + 1)
      if (card) {
        ctx.font = '14px sans-serif'
        ctx.textAlign = 'left'
        ctx.fillStyle = '#3a2f1d'
        ctx.fillText(card.title, cx + 22, cy + 5)
      }
    }

    canvas.toBlob((blob) => {
      if (!blob) {
        useUi.getState().showToast('Não foi possível gerar o PNG do mapa')
        return
      }
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `${activeMap.name.replace(/[\\/:*?"<>|]/g, '_') || 'mapa'}.png`
      a.click()
      URL.revokeObjectURL(url)
      useUi.getState().showToast(
        backgroundFailed ? 'PNG exportado sem a imagem de fundo (não foi possível carregá-la)' : 'PNG do mapa exportado',
      )
    }, 'image/png')
  }

  const pinPos = (pin: MapPin) =>
    dragPos?.kind === 'pin' && dragPos.id === pin.id ? { x: dragPos.x, y: dragPos.y } : { x: pin.x, y: pin.y }
  const stampPos = (stamp: MapStamp) =>
    dragPos?.kind === 'stamp' && dragPos.id === stamp.id ? { x: dragPos.x, y: dragPos.y } : { x: stamp.x, y: stamp.y }

  if (loading) {
    return <p className="py-8 text-center text-sm text-muted">Carregando mapas…</p>
  }

  return (
    <div className="flex min-h-0 flex-1 gap-4">
      {/* Coluna esquerda: lista de mapas + criar */}
      <aside className="flex w-64 shrink-0 flex-col gap-3 overflow-y-auto rounded-xl border border-line bg-panel p-4">
        <h2 className="font-serif text-2xl">Mapas</h2>
        {maps.length === 0 ? (
          <p className="text-sm text-muted">Nenhum mapa ainda. Crie um mapa desenhado ou de imagem para começar.</p>
        ) : (
          <ul className="flex flex-col gap-1">
            {maps.map((map) => (
              <li key={map.id} className="group flex items-center gap-1">
                <button
                  className={`min-w-0 flex-1 rounded px-3 py-2 text-left text-sm ${
                    map.id === activeMapId ? 'bg-raised font-medium' : 'hover:bg-raised'
                  }`}
                  onClick={() => setActiveMapId(map.id)}
                >
                  <span className="block truncate">{map.name}</span>
                  <span className="block text-xs text-muted">{map.kind === 'drawn' ? 'Desenhado' : 'Imagem'}</span>
                </button>
                <button
                  className="rounded px-2 py-1 text-muted opacity-0 hover:bg-raised hover:text-danger group-hover:opacity-100"
                  title={`Excluir ${map.name}`}
                  aria-label={`Excluir ${map.name}`}
                  onClick={() => void removeMap(map)}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}

        <div className="flex flex-col gap-2 border-t border-line pt-3">
          <input
            className="rounded bg-raised px-3 py-2 text-sm outline-none"
            value={newMapName}
            onChange={(e) => setNewMapName(e.target.value)}
            placeholder="Nome do novo mapa…"
            aria-label="Nome do novo mapa"
          />
          <button
            className="rounded bg-accent px-3 py-2 text-sm font-medium text-accent-ink disabled:opacity-50"
            disabled={!newMapName.trim()}
            onClick={() => setCreateMode(createMode === 'drawn' ? null : 'drawn')}
          >
            Novo mapa desenhado
          </button>
          <button
            className="rounded border border-line px-3 py-2 text-sm disabled:opacity-50"
            disabled={!newMapName.trim()}
            onClick={() => setCreateMode(createMode === 'image' ? null : 'image')}
          >
            Novo mapa de imagem
          </button>
          {createMode === 'drawn' && (
            <div className="flex flex-col gap-2 rounded-lg bg-raised p-3">
              <p className="text-xs text-muted">Tamanho do mapa desenhado:</p>
              <div className="flex flex-wrap gap-1">
                {(Object.keys(DRAWN_SIZES) as Array<keyof typeof DRAWN_SIZES>).map((key) => {
                  const preset = DRAWN_SIZES[key]
                  return (
                    <button
                      key={key}
                      className={`rounded-full px-2 py-1 text-xs ${drawnSize === key ? 'bg-accent text-accent-ink' : 'bg-panel'}`}
                      aria-pressed={drawnSize === key}
                      onClick={() => setDrawnSize(key)}
                    >
                      {preset.label}
                      {key !== 'custom' ? ` ${preset.width}×${preset.height}` : ''}
                    </button>
                  )
                })}
              </div>
              {drawnSize === 'custom' && (
                <div className="flex items-center gap-2 text-sm">
                  <label className="flex items-center gap-1">
                    Largura
                    <input
                      type="number"
                      className="w-20 rounded bg-panel px-2 py-1 text-sm outline-none"
                      value={customWidth}
                      min={400}
                      max={4000}
                      onChange={(e) => setCustomWidth(e.target.value)}
                      aria-label="Largura personalizada do mapa"
                    />
                  </label>
                  <span className="text-muted">×</span>
                  <label className="flex items-center gap-1">
                    Altura
                    <input
                      type="number"
                      className="w-20 rounded bg-panel px-2 py-1 text-sm outline-none"
                      value={customHeight}
                      min={400}
                      max={4000}
                      onChange={(e) => setCustomHeight(e.target.value)}
                      aria-label="Altura personalizada do mapa"
                    />
                  </label>
                  <span className="text-xs text-muted">(400–4000)</span>
                </div>
              )}
              <button
                className="rounded bg-accent px-3 py-1.5 text-sm font-medium text-accent-ink disabled:opacity-50"
                disabled={!newMapName.trim()}
                onClick={() => void createDrawnMap()}
              >
                Criar mapa desenhado
              </button>
            </div>
          )}
          {createMode === 'image' && (
            <div className="flex flex-col gap-2 rounded-lg bg-raised p-3">
              <p className="text-xs text-muted">Imagem de fundo — escolha uma da biblioteca:</p>
              {images.length === 0 ? (
                <p className="text-xs text-muted">Nenhuma imagem na biblioteca ainda — faça upload abaixo ou importe por link.</p>
              ) : (
                <>
                  <div className="grid max-h-56 grid-cols-3 content-start gap-1.5 overflow-y-auto pr-1">
                    {images.map((m) => (
                      <button
                        key={m.id}
                        className={`overflow-hidden rounded-lg border text-left ${
                          selectedBgId === m.id ? 'border-accent ring-2 ring-accent' : 'border-line hover:border-accent'
                        }`}
                        title={m.name}
                        aria-label={`Usar ${m.name} como fundo do mapa`}
                        aria-pressed={selectedBgId === m.id}
                        onClick={() => setSelectedBgId(selectedBgId === m.id ? '' : m.id)}
                      >
                        <img src={mediaUrl(m.filePath)} alt={m.name} className="h-16 w-full object-cover" loading="lazy" />
                        <span className="block truncate px-1 py-0.5 text-[10px] text-muted">{m.name}</span>
                      </button>
                    ))}
                  </div>
                  <button
                    className="rounded bg-accent px-3 py-1.5 text-sm text-accent-ink disabled:opacity-50"
                    disabled={!selectedBgId || !newMapName.trim()}
                    onClick={() => void createImageMap(selectedBgId)}
                  >
                    Criar com esta imagem
                  </button>
                </>
              )}
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  e.target.value = ''
                  if (file) void uploadBackground(file)
                }}
              />
              <button
                className="rounded border border-line px-3 py-1.5 text-sm disabled:opacity-50"
                disabled={uploading}
                onClick={() => fileRef.current?.click()}
              >
                {uploading ? 'Enviando…' : 'Ou fazer upload de uma imagem do PC…'}
              </button>
              <ImportByLink
                worldId={worldId}
                onImported={(item) => {
                  addMediaItem(item)
                  void createImageMap(item.id)
                }}
              />
            </div>
          )}
        </div>

        {/* Paleta de carimbos (só em mapa desenhado) */}
        {activeMap?.kind === 'drawn' && (
          <div className="flex min-h-0 flex-1 flex-col gap-2 border-t border-line pt-3">
            <h3 className="text-sm font-medium">Carimbos</h3>
            <div className="flex flex-wrap gap-1">
              {MAP_STAMP_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  className={`rounded-full px-2 py-1 text-xs ${stampCategory === cat.id ? 'bg-accent text-accent-ink' : 'bg-raised'}`}
                  onClick={() => setStampCategory(cat.id)}
                >
                  {cat.label}
                </button>
              ))}
            </div>
            <div className="grid min-h-0 flex-1 grid-cols-3 content-start gap-1 overflow-y-auto pr-1">
              {MAP_STAMP_CATEGORIES.find((c) => c.id === stampCategory)?.files.map((file) => {
                const asset = `${stampCategory}/${file}`
                return (
                  <button
                    key={file}
                    className={`rounded-lg border p-1 ${
                      selectedStampAsset === asset ? 'border-accent bg-raised' : 'border-line hover:bg-raised'
                    }`}
                    title={file}
                    onClick={() => {
                      setSelectedStampAsset(selectedStampAsset === asset ? null : asset)
                      setAddPinMode(false)
                      setPendingPin(null)
                      setTerrainKind(null)
                      setTerrainEraser(false)
                    }}
                  >
                    <img src={stampUrl(asset)} alt={file} className="h-12 w-full object-contain" loading="lazy" />
                  </button>
                )
              })}
            </div>
            {selectedStampAsset && (
              <p className="text-xs text-muted">Carimbo selecionado — clique no mapa para colocá-lo. Clique de novo na paleta para cancelar.</p>
            )}
          </div>
        )}

        {/* Pincel de terreno (só em mapa desenhado, 0.3.2) */}
        {activeMap?.kind === 'drawn' && (
          <div className="flex flex-col gap-2 border-t border-line pt-3">
            <h3 className="text-sm font-medium">Terrenos</h3>
            <p className="text-xs text-muted">
              Escolha o terreno e arraste no mapa para pintar. A borracha apaga um traço ao clicar nele.
            </p>
            <div className="flex flex-wrap gap-1">
              {TERRAIN_KINDS.map((t) => (
                <button
                  key={t.kind}
                  className={`flex items-center gap-1.5 rounded-full px-2 py-1 text-xs ${
                    terrainKind === t.kind ? 'bg-accent text-accent-ink' : 'bg-raised'
                  }`}
                  aria-pressed={terrainKind === t.kind}
                  aria-label={`Pintar terreno ${t.label}`}
                  onClick={() => {
                    setTerrainKind(terrainKind === t.kind ? null : t.kind)
                    setTerrainEraser(false)
                    setSelectedStampAsset(null)
                    setAddPinMode(false)
                    setPendingPin(null)
                  }}
                >
                  <span
                    className="inline-block h-3 w-3 rounded-full border border-line"
                    style={{ backgroundColor: t.color }}
                    aria-hidden
                  />
                  {t.label}
                </button>
              ))}
              <button
                className={`rounded-full px-2 py-1 text-xs ${terrainEraser ? 'bg-accent text-accent-ink' : 'bg-raised'}`}
                aria-pressed={terrainEraser}
                aria-label="Borracha de terreno"
                onClick={() => {
                  setTerrainEraser(!terrainEraser)
                  setTerrainKind(null)
                  setSelectedStampAsset(null)
                  setAddPinMode(false)
                  setPendingPin(null)
                }}
              >
                Borracha
              </button>
            </div>
            <label className="flex items-center gap-2 text-xs text-muted">
              Tamanho do pincel
              <input
                type="range"
                min={20}
                max={200}
                step={10}
                value={brushPx}
                onChange={(e) => setBrushPx(Number(e.target.value))}
                aria-label="Tamanho do pincel de terreno"
              />
              <span className="w-10 text-xs">{brushPx}px</span>
            </label>
            {terrainKind && (
              <p className="text-xs text-muted">
                Pintando {TERRAIN_KINDS.find((t) => t.kind === terrainKind)?.label} — arraste no mapa para pintar.
              </p>
            )}
            {terrainEraser && (
              <p className="text-xs text-muted">Borracha ativa — clique num traço de terreno para apagá-lo.</p>
            )}
          </div>
        )}
      </aside>

      {/* Área do canvas */}
      <section className="flex min-w-0 flex-1 flex-col gap-3" aria-label="Mapa">
        {!activeMap ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 rounded-xl border border-line bg-panel p-6 text-center">
            <h3 className="font-serif text-2xl">Nenhum mapa ainda</h3>
            <p className="max-w-md text-sm text-muted">
              Crie um mapa desenhado para montar o mundo com carimbos de pergaminho, ou um mapa de imagem para marcar
              lugares sobre uma imagem da sua biblioteca.
            </p>
            <div className="flex gap-2">
              <button
                className="rounded bg-accent px-4 py-2 text-sm font-medium text-accent-ink disabled:opacity-50"
                disabled={!newMapName.trim()}
                onClick={() => setCreateMode('drawn')}
              >
                Novo mapa desenhado
              </button>
              <button
                className="rounded border border-line px-4 py-2 text-sm disabled:opacity-50"
                disabled={!newMapName.trim()}
                onClick={() => setCreateMode('image')}
              >
                Novo mapa de imagem
              </button>
            </div>
            <p className="text-xs text-muted">Dê um nome ao mapa no campo da coluna ao lado antes de criar.</p>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-serif text-xl">{activeMap.name}</h3>
              <span className="text-xs text-muted">{activeMap.kind === 'drawn' ? 'Mapa desenhado' : 'Mapa de imagem'}</span>
              <span className="flex-1" />
              <button
                className={`rounded px-3 py-1.5 text-sm ${addPinMode ? 'bg-accent text-accent-ink' : 'bg-raised'}`}
                onClick={() => {
                  setAddPinMode(!addPinMode)
                  setSelectedStampAsset(null)
                  setPendingPin(null)
                  setTerrainKind(null)
                  setTerrainEraser(false)
                }}
              >
                {addPinMode ? 'Clique no mapa para o pin… (cancelar)' : '+ Adicionar pin'}
              </button>
              <button className="rounded bg-raised px-3 py-1.5 text-sm" onClick={() => void exportPng()}>
                Exportar PNG
              </button>
              <span className="flex items-center gap-1">
                <button className="rounded bg-raised px-2.5 py-1.5 text-sm" onClick={() => zoomAt(1 / 1.2)} aria-label="Diminuir zoom">
                  −
                </button>
                <button className="rounded bg-raised px-2 py-1.5 text-xs" onClick={resetView} title="Centralizar e resetar o zoom">
                  {Math.round(zoom * 100)}%
                </button>
                <button className="rounded bg-raised px-2.5 py-1.5 text-sm" onClick={() => zoomAt(1.2)} aria-label="Aumentar zoom">
                  +
                </button>
              </span>
            </div>

            {selectedStamp && stampDraft && (
              <div className="flex flex-wrap items-center gap-4 rounded-lg border border-line bg-panel px-3 py-2 text-sm">
                <span className="font-medium">Carimbo selecionado</span>
                <label className="flex items-center gap-2">
                  Tamanho
                  <input
                    type="range"
                    min={0.5}
                    max={2.5}
                    step={0.1}
                    value={stampDraft.scale}
                    onChange={(e) => setStampDraft({ ...stampDraft, scale: Number(e.target.value) })}
                    onPointerUp={() => void commitStampDraft()}
                    onKeyUp={() => void commitStampDraft()}
                    aria-label="Escala do carimbo"
                  />
                  <span className="w-8 text-xs text-muted">{stampDraft.scale.toFixed(1)}×</span>
                </label>
                <label className="flex items-center gap-2">
                  Rotação
                  <input
                    type="range"
                    min={-180}
                    max={180}
                    step={1}
                    value={stampDraft.rotation}
                    onChange={(e) => setStampDraft({ ...stampDraft, rotation: Number(e.target.value) })}
                    onPointerUp={() => void commitStampDraft()}
                    onKeyUp={() => void commitStampDraft()}
                    aria-label="Rotação do carimbo"
                  />
                  <span className="w-10 text-xs text-muted">{stampDraft.rotation}°</span>
                </label>
                <button
                  className="rounded bg-raised px-3 py-1.5 text-sm text-danger"
                  onClick={() => void removeStamp(selectedStamp)}
                >
                  Excluir carimbo
                </button>
              </div>
            )}

            {pendingPin && (
              <div className="rounded-lg border border-line bg-panel p-3">
                <p className="mb-2 text-sm">Escolha o card para o pin:</p>
                {cards.length === 0 ? (
                  <p className="text-sm text-muted">Nenhum card neste mundo ainda — crie cards primeiro.</p>
                ) : (
                  <>
                    <div className="mb-2 flex gap-2">
                      <input
                        className="min-w-0 flex-1 rounded bg-raised px-3 py-1.5 text-sm outline-none"
                        value={pinSearch}
                        onChange={(e) => setPinSearch(e.target.value)}
                        placeholder="Buscar card pelo nome…"
                        aria-label="Buscar card para o pin"
                      />
                      <select
                        className="rounded bg-raised px-2 py-1.5 text-sm outline-none"
                        value={pinTypeFilter}
                        onChange={(e) => setPinTypeFilter(e.target.value)}
                        aria-label="Filtrar cards para o pin por tipo"
                      >
                        <option value="">Todos os tipos</option>
                        {cardTypes.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    {pinCards.length === 0 ? (
                      <p className="text-sm text-muted">Nenhum card com esses filtros.</p>
                    ) : (
                      <div className="flex max-h-40 flex-wrap gap-1 overflow-y-auto">
                        {pinCards.map((card) => (
                          <button
                            key={card.id}
                            className="rounded-full bg-raised px-3 py-1.5 text-sm hover:bg-accent hover:text-accent-ink"
                            onClick={() => void addPin(card.id)}
                          >
                            {card.title}
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                )}
                <button className="mt-2 text-sm text-muted hover:text-ink" onClick={() => setPendingPin(null)}>
                  Cancelar
                </button>
              </div>
            )}

            <div
              ref={containerRef}
              className="relative min-h-0 flex-1 overflow-hidden rounded-xl border border-line bg-raised"
              onWheel={(e) => {
                // Zoom com a roda do mouse (Ctrl não é obrigatório).
                setZoom((z) => Math.min(4, Math.max(0.2, z * (e.deltaY < 0 ? 1.1 : 1 / 1.1))))
              }}
            >
              <div
                ref={mapRef}
                className="absolute left-0 top-0 touch-none select-none"
                style={{
                  width: activeMap.width,
                  height: activeMap.height,
                  transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                  transformOrigin: '0 0',
                  cursor: addPinMode || selectedStampAsset || terrainKind || terrainEraser ? 'crosshair' : 'grab',
                  ...(activeMap.kind === 'drawn'
                    ? {
                        backgroundColor: '#e9dcbd',
                        backgroundImage: 'radial-gradient(ellipse at 50% 40%, #f0e4c4 0%, #e9dcbd 55%, #dcc99a 100%)',
                        border: '2px solid #b39b5f',
                      }
                    : {}),
                }}
                onPointerDown={onMapPointerDown}
                onPointerMove={onMapPointerMove}
                onPointerUp={onMapPointerUp}
              >
                {activeMap.kind === 'image' && backgroundMedia && (
                  <img
                    src={mediaUrl(backgroundMedia.filePath)}
                    alt=""
                    className="pointer-events-none absolute inset-0 h-full w-full object-cover"
                    draggable={false}
                  />
                )}
                {activeMap.kind === 'image' && !backgroundMedia && (
                  <p className="absolute inset-0 flex items-center justify-center text-sm text-muted">
                    Imagem de fundo não encontrada na biblioteca.
                  </p>
                )}

                {/* Terrenos (0.3.2): abaixo dos carimbos e pins, acima do pergaminho */}
                {(terrain.length > 0 || draftStroke) && (
                  <svg className="pointer-events-none absolute inset-0 z-[5] h-full w-full overflow-visible" aria-hidden>
                    <defs>
                      <filter id="terrain-soft" x="-20%" y="-20%" width="140%" height="140%">
                        <feGaussianBlur stdDeviation="2.5" />
                      </filter>
                    </defs>
                    <g filter="url(#terrain-soft)">
                      {terrain.map((stroke) => (
                        <polyline
                          key={stroke.id}
                          points={stroke.points.map((p) => `${p.x * activeMap.width},${p.y * activeMap.height}`).join(' ')}
                          fill="none"
                          stroke={terrainColor(stroke.kind)}
                          strokeWidth={stroke.size * activeMap.width}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          opacity={0.55}
                          className={terrainEraser ? 'pointer-events-auto cursor-pointer' : undefined}
                          onClick={terrainEraser ? () => void removeTerrain(stroke) : undefined}
                        >
                          <title>{`Terreno ${stroke.kind} — clique para apagar`}</title>
                        </polyline>
                      ))}
                      {draftStroke && (
                        <polyline
                          points={draftStroke.points.map((p) => `${p.x * activeMap.width},${p.y * activeMap.height}`).join(' ')}
                          fill="none"
                          stroke={terrainColor(draftStroke.kind)}
                          strokeWidth={draftStroke.size * activeMap.width}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          opacity={0.55}
                        />
                      )}
                    </g>
                  </svg>
                )}

                {/* Carimbos */}
                {stamps.map((stamp) => {
                  const pos = stampPos(stamp)
                  const scale = selectedStamp?.id === stamp.id && stampDraft ? stampDraft.scale : stamp.scale
                  const rotation = selectedStamp?.id === stamp.id && stampDraft ? stampDraft.rotation : stamp.rotation
                  return (
                    <img
                      key={stamp.id}
                      src={stampUrl(stamp.asset)}
                      alt=""
                      draggable={false}
                      className={`absolute touch-none select-none ${selectedStamp?.id === stamp.id ? 'z-20 outline-2 outline-accent' : 'z-10'}`}
                      style={{
                        left: `${pos.x * 100}%`,
                        top: `${pos.y * 100}%`,
                        width: 120,
                        height: 120,
                        transform: `translate(-50%, -50%) rotate(${rotation}deg) scale(${scale})`,
                        cursor: 'grab',
                      }}
                      onPointerDown={(e) => onStampPointerDown(e, stamp)}
                      onPointerMove={(e) => onStampPointerMove(e, stamp)}
                      onPointerUp={(e) => void onStampPointerUp(e, stamp)}
                    />
                  )
                })}

                {/* Pins */}
                {pins.map((pin) => {
                  const card = cardById.get(pin.cardId)
                  if (!card) return null
                  const pos = pinPos(pin)
                  const selected = selectedPinId === pin.id
                  return (
                    <div
                      key={pin.id}
                      className="absolute z-30 touch-none"
                      style={{ left: `${pos.x * 100}%`, top: `${pos.y * 100}%`, transform: 'translate(-50%, -50%)' }}
                    >
                      <button
                        className={`flex h-8 w-8 items-center justify-center rounded-full border-2 font-serif text-sm font-bold shadow ${
                          selected ? 'border-white bg-accent text-accent-ink' : 'border-white bg-[#b3541e] text-white'
                        }`}
                        title={card.title}
                        aria-label={`Abrir ${card.title}`}
                        onPointerDown={(e) => onPinPointerDown(e, pin)}
                        onPointerMove={(e) => onPinPointerMove(e, pin)}
                        onPointerUp={(e) => void onPinPointerUp(e, pin)}
                        onContextMenu={(e) => {
                          e.preventDefault()
                          void removePin(pin)
                        }}
                      >
                        {card.title.trim().charAt(0).toUpperCase() || '?'}
                      </button>
                      {selected && (
                        <button
                          className="absolute -right-2 -top-2 flex h-5 w-5 items-center justify-center rounded-full bg-danger text-xs font-bold text-white shadow"
                          title="Remover pin"
                          aria-label="Remover pin"
                          onClick={(e) => {
                            e.stopPropagation()
                            void removePin(pin)
                          }}
                        >
                          ×
                        </button>
                      )}
                    </div>
                  )
                })}
              </div>
              <p className="pointer-events-none absolute bottom-2 left-3 z-40 text-xs text-muted">
                Arraste o fundo para mover a vista · roda do mouse dá zoom · arraste pins e carimbos para mover
                {activeMap.kind === 'drawn' ? ' · pincel de terreno: escolha o terreno na barra e arraste no mapa · borracha: clique num traço para apagar' : ''}
              </p>
            </div>
          </>
        )}
      </section>
    </div>
  )
}
