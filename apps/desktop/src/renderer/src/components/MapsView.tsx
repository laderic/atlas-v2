import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { MapFog, MapPath, MapPin, MapRegion, MapScale, MapStamp, PathStyle, TerrainGrid, TerrainKind, TerrainPoint, WorldMap } from '@atlas/core'
import {
  brushRadiusCells,
  cardBaseImagePath,
  cloneGrid,
  createEmptyGrid,
  deserializeGrid,
  fillEllipse,
  fillPolygon,
  fillRect,
  floodFill,
  gridDimensionsForMap,
  isNearFirstPoint,
  paintDisc,
  paintLine,
  resolveAreaTerrainCode,
  resolveMapPointerDownAction,
  serializeGrid,
  stampBrushPlacement,
  stampsInSelectionRect,
  terrainLabel,
  terrainCodeForKind,
  paintFog,
  fogHiddenCount,
  formatDistance,
  measureDistance,
  niceScaleBar,
  addDraftPoint,
} from '@atlas/core/browser'
import { MAP_STAMP_CATEGORIES, stampUrl } from '../lib/mapStamps'
import { mediaUrl } from '../lib/media'
import { safeCall } from '../lib/safeApi'
import { coverStyleOf } from '../lib/coverAdjustStyle'
import { drawTerrainGrid } from '../lib/terrainGridCanvas'
import { useLocale, useT } from '../store/locale'
import { useWorkspace } from '../store/workspace'
import { usePlayerMode } from '../store/player'
import { useLastOpened } from '../store/lastOpened'
import { ImportByLink } from './ImportByLink'
import { LoadingState } from './LoadingState'
import { useConfirm } from './ConfirmDialog'
import { ColorField } from './Fields'
import { MediaPickerModal, isStillImage } from './MediaPickerModal'
import { CardPicker, CardPickerField } from './CardPicker'
import { MapPathShape } from './maps/MapPathShape'
import { MapScalePanel } from './maps/MapScalePanel'
import { MapBrushPreviews, PathsPanel, ScatterBrushPanel, StampPalettePanel, TerrainPanel } from './maps/MapsToolPanels'
import { exportMapPng } from './maps/mapExport'
import type { MapDragPos, MapUndoAction, MarkShape, PinClickState, PinMenuState, RegionEditDrag, RegionEditState, ScaleDraft } from './maps/mapsTypes'
import { useMapPinsStamps } from './maps/useMapPinsStamps'
import { useMapRegionEdit } from './maps/useMapRegionEdit'
import { useMapScale } from './maps/useMapScale'
import { useScatterBrush } from './maps/useScatterBrush'

/** Uma ação desfeita pelo Ctrl+Z do mapa (0.3.4/0.6.20): terreno, caminho
/**
 * Mapas (Fase 2, 0.3.0): mapas de imagem (foto de fundo + pins de cards)
 * e mapas desenhados (pergaminho + carimbos + pins), com pan/zoom e
 * exportação para PNG.
 */
export function MapsView({ worldId, onOpenCard, focusMapId }: { worldId: string; onOpenCard: (id: string) => void; focusMapId?: string | null }) {
  const [askConfirm, confirmDialog] = useConfirm()
  const t = useT()
  const readOnly = usePlayerMode()
  const locale = useLocale((s) => s.locale)
  const { cards, cardTypes, media, addMediaItem, loadMedia, ensureMediaItems } = useWorkspace()
  const [maps, setMaps] = useState<WorldMap[]>([])
  const [activeMapId, setActiveMapId] = useState<string | null>(null)
  const [pins, setPins] = useState<MapPin[]>([])
  const [stamps, setStamps] = useState<MapStamp[]>([])
  // Grade de terreno do mapa desenhado (0.3.3): a grade confirmada no
  // banco, o rascunho enquanto se pinta e a pilha de desfazer (Ctrl+Z).
  const [terrainGrid, setTerrainGrid] = useState<TerrainGrid | null>(null)
  const [draftGrid, setDraftGrid] = useState<TerrainGrid | null>(null)
  // Pilha de desfazer do mapa (0.3.4): terreno, caminho criado e caminho
  // apagado entram na MESMA pilha, na ordem em que aconteceram — o Ctrl+Z
  // desfaz sempre a última ação, seja ela qual for.
  const [mapUndo, setMapUndo] = useState<MapUndoAction[]>([])
  const [loading, setLoading] = useState(true)

  const [newMapName, setNewMapName] = useState('')
  const [createMode, setCreateMode] = useState<'drawn' | 'image' | null>(null)
  const [selectedBgId, setSelectedBgId] = useState<string>('')
  const [bgPickerOpen, setBgPickerOpen] = useState(false)
  const [uploading, setUploading] = useState(false)
  // Tamanho do mapa desenhado (0.3.1, item 6): predefinições + personalizado.
  const [drawnSize, setDrawnSize] = useState<'small' | 'medium' | 'large' | 'huge' | 'custom'>('medium')
  const [customWidth, setCustomWidth] = useState('1600')
  const [customHeight, setCustomHeight] = useState('1200')

  const DRAWN_SIZES = {
    small: { label: t('maps.size.small'), width: 800, height: 600 },
    medium: { label: t('maps.size.medium'), width: 1600, height: 1200 },
    large: { label: t('maps.size.large'), width: 2400, height: 1800 },
    huge: { label: t('maps.size.huge'), width: 3200, height: 2400 },
    custom: { label: t('maps.size.custom'), width: 1600, height: 1200 },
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
  const [pinTypeFilter, setPinTypeFilter] = useState('')
  const [selectedStampAsset, setSelectedStampAsset] = useState<string | null>(null)
  const [stampCategory, setStampCategory] = useState(MAP_STAMP_CATEGORIES[0]?.id ?? '')
  const [selectedPinId, setSelectedPinId] = useState<string | null>(null)
  // Carimbos selecionados (0.6.20): um clique seleciona um; Shift+clique
  // soma/tira da seleção e Shift+arrastar no fundo seleciona vários de
  // uma vez, para apagar juntos (Delete) com um Ctrl+Z trazendo todos.
  const [selectedStampIds, setSelectedStampIds] = useState<string[]>([])
  const [stampMultiSelect, setStampMultiSelect] = useState(false)
  // Retângulo de seleção em andamento (Shift+arrastar), em coords do mapa.
  const [selectRect, setSelectRect] = useState<{ a: TerrainPoint; b: TerrainPoint } | null>(null)
  const selectDragRef = useRef<{ a: TerrainPoint } | null>(null)
  // Menu do pin (0.3.3): 1 clique mostra "Abrir card" / "Apagar pin";
  // 2 cliques abrem o card direto, sem passar pelo menu.
  const [pinMenu, setPinMenu] = useState<PinMenuState | null>(null)
  const pinClickRef = useRef<PinClickState | null>(null)
  // Seções recolhíveis da barra lateral (0.3.3): nenhuma seção pode ficar
  // cortada sem rolagem — a coluna rola e cada seção recolhe.
  const [stampsOpen, setStampsOpen] = useState(true)
  const [terrainOpen, setTerrainOpen] = useState(true)
  // Pincel de terreno (0.3.3, só em mapa desenhado): tipo ativo, borracha,
  // tamanho do pincel em px de mapa e a sessão de pintura em andamento.
  const [terrainKind, setTerrainKind] = useState<TerrainKind | null>(null)
  const [terrainEraser, setTerrainEraser] = useState(false)
  const [brushPx, setBrushPx] = useState(60)
  const paintRef = useRef<{ grid: TerrainGrid; code: number; lastCol: number; lastRow: number } | null>(null)
  // Pincel de carimbo (0.3.3): arrastar com um carimbo selecionado pinta
  // várias cópias ao longo do caminho — guarda o último ponto onde uma
  // cópia foi colocada.
  // A sessão do pincel guarda as cópias colocadas (0.6.20): a pincelada
  // inteira vira UMA ação no Ctrl+Z, não uma por cópia.
  const stampBrushRef = useRef<{ lastX: number; lastY: number; placed: MapStamp[]; pending: Promise<void>[] } | null>(null)
  // Tamanho e rotação do pincel de carimbo (0.3.4): o usuário configura
  // NA PALETA, antes de colocar — o pincel usa exatamente esses valores
  // em todas as cópias, sem sortear nada.
  const [stampBrushScale, setStampBrushScale] = useState(1)
  const [stampBrushRotation, setStampBrushRotation] = useState(0)
  // Ponto do mapa sob o cursor (0.3.4): prévia fantasma do carimbo e
  // prévia da marcação seguem o mouse.
  const [hoverPoint, setHoverPoint] = useState<TerrainPoint | null>(null)
  // Caminhos (0.3.4): traçados à mão livre, em mapas desenhados e de imagem.
  const [paths, setPaths] = useState<MapPath[]>([])
  const [pathStyle, setPathStyle] = useState<PathStyle | null>(null)
  const [pathWidth, setPathWidth] = useState(6)
  const [selectedPathId, setSelectedPathId] = useState<string | null>(null)
  const [draftPath, setDraftPath] = useState<{ style: PathStyle; width: number; points: TerrainPoint[] } | null>(null)
  const pathDraftRef = useRef<{ style: PathStyle; width: number; points: TerrainPoint[] } | null>(null)
  // Ferramentas de terreno (0.3.4): pincel, balde ou marcação.
  const [terrainTool, setTerrainTool] = useState<'brush' | 'bucket' | 'mark'>('brush')
  const [markShape, setMarkShape] = useState<MarkShape>('polygon')
  const [markPoints, setMarkPoints] = useState<TerrainPoint[]>([])
  // Pontos da marcação desfeitos pelo Ctrl+Z (0.6.41), prontos para refazer.
  const [markUndone, setMarkUndone] = useState<TerrainPoint[]>([])
  // Escala customizável, régua e tempo de viagem (0.6.47): o tamanho
  // que o usuário define para a largura inteira do mapa, a ferramenta
  // de medir (rota com vários trechos) e a calibração por trecho.
  const [mapScale, setMapScale] = useState<MapScale | null>(null)
  const [scaleDraft, setScaleDraft] = useState<ScaleDraft>({ width: '', unitName: '', walk: '', horse: '', boat: '' })
  const [measureMode, setMeasureMode] = useState<'ruler' | 'calibrate' | null>(null)
  const [measurePoints, setMeasurePoints] = useState<{ x: number; y: number }[]>([])
  const [calibrateKnown, setCalibrateKnown] = useState('')
  const terrainCanvasRef = useRef<HTMLCanvasElement>(null)
  // Posição otimista enquanto um pin/carimbo é arrastado.
  // Mapa aninhado, regiões e névoa (0.6.39): trilha mundo > cidade >
  // masmorra, polígonos nomeados e a névoa que esconde do jogador.
  const [trail, setTrail] = useState<string[]>([])
  const [regions, setRegions] = useState<MapRegion[]>([])
  const [showRegions, setShowRegions] = useState(true)
  const [regionDraft, setRegionDraft] = useState<{ x: number; y: number }[] | null>(null)
  // Cantos da região desfeitos pelo Ctrl+Z (0.6.41), prontos para refazer.
  const [regionUndone, setRegionUndone] = useState<{ x: number; y: number }[]>([])
  const [regionName, setRegionName] = useState('')
  const [regionColor, setRegionColor] = useState('#b5542d')
  const [regionCardId, setRegionCardId] = useState('')
  const [selectedRegionId, setSelectedRegionId] = useState<string | null>(null)
  // Editar zona pronta (0.6.44, pedido do laderic): alças nos vértices
  // para diminuir/aumentar, clique na borda coloca ponto novo, arrastar
  // a zona realoca. Cada ajuste fechado salva no banco e entra num
  // histórico próprio (Ctrl+Z ajuste por ajuste); Esc volta ao original.
  const [regionEdit, setRegionEdit] = useState<RegionEditState | null>(null)
  const [regionEditDragPoints, setRegionEditDragPoints] = useState<{ x: number; y: number }[] | null>(null)
  // Ponto sob o mouse na edição (0.6.45): destaca só um pouquinho.
  const [regionEditHoverPoint, setRegionEditHoverPoint] = useState<number | null>(null)
  const regionEditDragRef = useRef<RegionEditDrag | null>(null)
  const [fog, setFog] = useState<MapFog | null>(null)
  const [fogTool, setFogTool] = useState<'paint' | 'erase' | null>(null)
  const [fogBrush, setFogBrush] = useState(0.09)
  const fogDraftRef = useRef<MapFog | null>(null)
  const fogCanvasRef = useRef<HTMLCanvasElement>(null)
  const [dragPos, setDragPos] = useState<MapDragPos | null>(null)

  const activeMap = maps.find((m) => m.id === activeMapId) ?? null
  // Anota o mapa aberto para a home mostrar onde parou (1.0.27).
  const recordLastOpened = useLastOpened((s) => s.record)
  useEffect(() => { if (activeMap) recordLastOpened('map', worldId, activeMap.id, activeMap.name) }, [activeMap, worldId, recordLastOpened])

  // Pincéis de espalhar floresta e montanha (1.0.23, maps/useScatterBrush.ts).
  const {
    scatterBrush, scatterBrushPx, setScatterBrushPx, scatterDensity, setScatterDensity,
    selectScatterBrush, resetScatterBrush, startScatterStroke, moveScatterStroke, finishScatterStroke,
  } = useScatterBrush({
    t, readOnly, activeMap, setStamps, setMapUndo,
    otherToolActive: !!(
      selectedStampAsset || terrainKind || terrainEraser || terrainTool !== 'brush' ||
      pathStyle || addPinMode || fogTool || regionDraft !== null || measureMode
    ),
    clearOtherTools: () => {
      setSelectedStampAsset(null); setTerrainKind(null); setTerrainEraser(false)
      setTerrainTool('brush'); setPathStyle(null); setAddPinMode(false); setPendingPin(null)
      setFogTool(null); setRegionDraft(null); setRegionUndone([])
      setRegionEdit(null); setRegionEditDragPoints(null)
      setMeasureMode(null); setMeasurePoints([]); setMarkPoints([]); setMarkUndone([])
    },
  })

  /** Uma ferramenta de desenho está na mão (0.3.6): pins, carimbos e
      caminhos não podem roubar o clique — o clique vai para o mapa. */
  const mapToolActive =
    pathStyle !== null ||
    selectedStampAsset !== null ||
    scatterBrush !== null ||
    terrainKind !== null ||
    terrainEraser ||
    terrainTool === 'bucket' ||
    terrainTool === 'mark' ||
    measureMode !== null

  const mediaById = useMemo(() => new Map(media.map((m) => [m.id, m])), [media])
  const cardById = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards])
  const backgroundMedia = activeMap?.backgroundMediaId ? mediaById.get(activeMap.backgroundMediaId) : undefined


  const loadMaps = useCallback(async () => {
    setLoading(true)
    try {
      const list = await safeCall(t('maps.loadError'), () => window.atlas.maps.list(worldId))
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

  // Capas fora da lista do mundo (0.6.6): o pin mostra a foto da capa —
  // se a mídia da capa (ou do fundo do mapa de imagem) não veio na
  // lista do mundo, busca por id para a foto aparecer. O `media` está
  // nas dependências de propósito: se o `loadMedia` resolver depois e
  // repor a lista, o efeito roda de novo e busca as que faltam.
  useEffect(() => {
    void ensureMediaItems([...cards.map((c) => c.coverMediaId), activeMap?.backgroundMediaId])
  }, [cards, activeMap, media, ensureMediaItems])

  // Abrir um mapa específico vindo da home (0.6.0): o botão "Abrir mapa"
  // da home pede este mapa, em vez do primeiro da lista.
  useEffect(() => {
    if (focusMapId) setActiveMapId(focusMapId)
  }, [focusMapId])

  // Pins, carimbos e terrenos do mapa ativo.
  useEffect(() => {
    if (!activeMapId) {
      setPins([])
      setStamps([])
      setPaths([])
      setTerrainGrid(null)
      return
    }
    const mapKind = maps.find((m) => m.id === activeMapId)?.kind ?? null
    let cancelled = false
    void (async () => {
      try {
        const [p, s, pa, rg, fg, sc] = await Promise.all([
          safeCall(t('maps.pins.loadError'), () => window.atlas.maps.pins(activeMapId)),
          safeCall(t('maps.stamps.loadError'), () => window.atlas.maps.stamps(activeMapId)),
          safeCall(t('maps.paths.loadError'), () => window.atlas.maps.paths(activeMapId)),
          safeCall(t('maps.pins.loadError'), () => window.atlas.maps.regions(activeMapId)),
          safeCall(t('maps.pins.loadError'), () => window.atlas.maps.fog(activeMapId)),
          safeCall(t('maps.scale.loadError'), () => window.atlas.maps.scale(activeMapId)),
        ])
        // A grade só existe em mapa desenhado: em mapa de imagem o
        // `terrainGrid` falha — e o erro NÃO pode derrubar os pins e os
        // carimbos junto (0.3.3: abrir um mapa de imagem sumia com eles).
        let grid: TerrainGrid | null = null
        if (mapKind === 'drawn') {
          try {
            const terrain = await safeCall(t('maps.terrain.loadError'), () => window.atlas.maps.terrainGrid(activeMapId))
            grid = deserializeGrid(terrain.data, terrain.cols, terrain.rows)
          } catch {
            grid = null
          }
        }
        if (!cancelled) {
          setPins(p)
          setStamps(s)
          setPaths(pa)
          setRegions(rg)
          setFog(fg)
          setMapScale(sc)
          setTerrainGrid(grid)
        }
      } catch {
        if (!cancelled) {
          setPins([])
          setStamps([])
          setPaths([])
          setTerrainGrid(null)
        }
      }
    })()
    setSelectedPinId(null)
    setSelectedStampIds([])
    setSelectedPathId(null)
    setPendingPin(null)
    setAddPinMode(false)
    setSelectedStampAsset(null)
    setTerrainKind(null)
    setTerrainEraser(false)
    setPathStyle(null)
    setDraftPath(null)
    pathDraftRef.current = null
    setMarkPoints([])
    setMarkUndone([])
    setHoverPoint(null)
    setDraftGrid(null)
    paintRef.current = null
    stampBrushRef.current = null
    resetScatterBrush()
    setMapUndo([])
    setPinMenu(null)
    setRegionDraft(null)
    setRegionUndone([])
    setSelectedRegionId(null)
    setRegionEdit(null)
    setRegionEditDragPoints(null)
    setRegionEditHoverPoint(null)
    regionEditDragRef.current = null
    setFogTool(null)
    fogDraftRef.current = null
    setMeasureMode(null)
    setMeasurePoints([])
    setCalibrateKnown('')
    setPan({ x: 0, y: 0 })
    setZoom(1)
    return () => {
      cancelled = true
    }
  }, [activeMapId, maps])

  // Desenha a grade de terreno no canvas (tela) — o mesmo desenho do PNG.
  // Com requestAnimationFrame: pintando, o redesenho acompanha o quadro
  // da tela em vez de enfileirar um desenho completo por movimento do
  // mouse — mapa grande não trava o arrasto (0.6.19).
  useEffect(() => {
    const canvas = terrainCanvasRef.current
    const grid = draftGrid ?? terrainGrid
    if (!canvas || !activeMap || activeMap.kind !== 'drawn' || !grid) return
    const raf = requestAnimationFrame(() => {
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      drawTerrainGrid(ctx, grid, activeMap.width, activeMap.height)
    })
    return () => cancelAnimationFrame(raf)
  }, [terrainGrid, draftGrid, activeMap])

  // Névoa (0.6.39): desenhada num canvas acima de tudo (inclusive pins).
  // Mestre vê translúcida para editar; jogador vê opaca — esconde mesmo.
  useEffect(() => {
    const canvas = fogCanvasRef.current
    if (!canvas || !activeMap || !fog) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    const cellW = canvas.width / fog.cols
    const cellH = canvas.height / fog.rows
    // Desenha as células num canvas temporário e borra a borda: névoa
    // de verdade, não grade quadriculada. O miolo continua opaco no
    // modo jogador (desenha duas vezes para fechar o borrão).
    const tmp = document.createElement('canvas')
    tmp.width = canvas.width
    tmp.height = canvas.height
    const tctx = tmp.getContext('2d')
    if (!tctx) return
    tctx.fillStyle = readOnly ? 'rgba(38, 32, 28, 1)' : 'rgba(74, 62, 96, 0.55)'
    for (let row = 0; row < fog.rows; row++) {
      for (let col = 0; col < fog.cols; col++) {
        if (fog.data[row * fog.cols + col] === '1') {
          tctx.fillRect(col * cellW - 0.5, row * cellH - 0.5, cellW + 1, cellH + 1)
        }
      }
    }
    ctx.filter = 'blur(9px)'
    ctx.drawImage(tmp, 0, 0)
    ctx.drawImage(tmp, 0, 0)
    ctx.filter = 'none'
  }, [fog, activeMap, readOnly])

  // --- Escala, régua e tempo de viagem (maps/useMapScale.ts) ---
  const { effectiveScale, commitScaleDraft, changeScaleUnit, toggleRuler, toggleCalibrate, applyCalibration } =
    useMapScale({
      t,
      readOnly,
      activeMap,
      mapScale,
      setMapScale,
      scaleDraft,
      setScaleDraft,
      measureMode,
      setMeasureMode,
      measurePoints,
      setMeasurePoints,
      calibrateKnown,
      setCalibrateKnown,
      setRegionDraft,
      setRegionUndone,
      setFogTool,
      setTerrainKind,
      setTerrainEraser,
      setPathStyle,
      setSelectedStampAsset,
      setAddPinMode,
      setPendingPin,
      pathStyle,
      selectedStampAsset,
      terrainKind,
      terrainEraser,
      addPinMode,
      regionDraft,
      fogTool,
    })

  /** Entra no mapa aninhado que o pin abre (0.6.39), guardando a trilha. */
  const openNestedMap = (pin: MapPin) => {
    if (!pin.targetMapId || !activeMapId) return
    if (!maps.some((m) => m.id === pin.targetMapId)) return
    setTrail((prev) => {
      const base = prev.length > 0 && prev[prev.length - 1] === activeMapId ? prev : [activeMapId]
      return [...base, pin.targetMapId as string]
    })
    setActiveMapId(pin.targetMapId)
    setPinMenu(null)
  }

  const createDrawnMap = async () => {
    const name = newMapName.trim()
    if (!name) return
    const { width, height } = resolveDrawnSize()
    try {
      const map = await safeCall(t('maps.createError'), () =>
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
      const map = await safeCall(t('maps.createError'), () =>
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
      const item = await safeCall(t('maps.importImageError'), () =>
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
    if (!(await askConfirm({ title: t('common.delete'), message: t('maps.removeConfirm', { name: map.name }), confirmLabel: t('common.delete') }))) return
    try {
      await safeCall(t('maps.removeError'), () => window.atlas.maps.remove(map.id))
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
  // `button`: 0 = pan com o botão esquerdo (sem ferramenta), 1 = pan com
  // o botão do meio (0.3.5) — o do meio vence qualquer ferramenta.
  const panDrag = useRef<{ startX: number; startY: number; panX: number; panY: number; moved: boolean; button: number } | null>(null)

  /** Começa uma sessão de pintura de terreno na grade (ou borracha). */
  const startPaint = (e: React.PointerEvent, code: number): boolean => {
    if (!activeMap || activeMap.kind !== 'drawn') return false
    const point = pointFromEvent(e)
    if (!point) return false
    const dims = gridDimensionsForMap(activeMap.width, activeMap.height)
    const grid = terrainGrid ? cloneGrid(terrainGrid) : createEmptyGrid(dims.cols, dims.rows)
    const radius = brushRadiusCells(brushPx, activeMap.width, grid.cols)
    const col = point.x * grid.cols
    const row = point.y * grid.rows
    paintDisc(grid, col, row, radius, code)
    paintRef.current = { grid, code, lastCol: col, lastRow: row }
    setDraftGrid({ ...grid })
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    return true
  }

  /** Código do terreno da marcação e do balde (0.3.6): nunca é null —
      sem terreno escolhido, preenche com Terra (ver
      `resolveAreaTerrainCode`). A ferramenta nunca fica muda. */
  const areaTerrainCode = (): number => resolveAreaTerrainCode(terrainKind, terrainEraser)

  /** Nome do terreno que a marcação/balde vai usar (0.3.6): o escolhido,
      o pergaminho com a borracha, ou Terra quando nenhum foi escolhido. */
  const areaTerrainLabel = terrainEraser
    ? t('maps.areaTerrain.eraser')
    : terrainLabel(locale, terrainKind ?? 'terra')

  /** Grava uma grade nova no banco e empilha o estado anterior no Ctrl+Z. */
  const commitGrid = async (next: TerrainGrid) => {
    if (!activeMap) return
    if (terrainGrid) {
      setMapUndo((prev) => [...prev.slice(-19), { kind: 'terrain', grid: cloneGrid(terrainGrid) }])
    }
    setTerrainGrid({ ...next })
    try {
      await safeCall(t('maps.terrain.paintError'), () =>
        window.atlas.maps.saveTerrainGrid({ mapId: activeMap.id, cols: next.cols, rows: next.rows, data: serializeGrid(next) }),
      )
    } catch {
      // O safeCall já mostrou o toast de erro.
    }
  }

  /** Clique da ferramenta de marcação (0.3.4): um vértice por clique.
      O terreno é o escolhido — ou Terra, quando nenhum foi escolhido
      (0.3.6, `areaTerrainCode`): antes, sem terreno o clique morria em
      silêncio aqui e a marcação "não funcionava". */
  const handleMarkClick = (point: TerrainPoint) => {
    if (!activeMap || activeMap.kind !== 'drawn') return
    const code = areaTerrainCode()
    const dims = gridDimensionsForMap(activeMap.width, activeMap.height)
    const nextGrid = () => (terrainGrid ? cloneGrid(terrainGrid) : createEmptyGrid(dims.cols, dims.rows))
    if (markShape === 'polygon') {
      // Fechar: clique perto do primeiro vértice (0.3.6: 32 px de mapa,
      // não 16 — em zoom baixo 16 px são ~5 px de tela).
      if (markPoints.length >= 3) {
        const first = markPoints[0]
        if (isNearFirstPoint(point, first, activeMap.width, activeMap.height)) {
          const grid = nextGrid()
          if (fillPolygon(grid, markPoints, code) > 0) void commitGrid(grid)
          setMarkPoints([])
          setMarkUndone([])
          return
        }
      }
      const next = addDraftPoint({ points: markPoints, undone: markUndone }, point)
      setMarkPoints(next.points)
      setMarkUndone(next.undone)
      return
    }
    // Retângulo / círculo: 1º clique fixa a origem, 2º fecha a forma.
    if (markPoints.length === 0) {
      const next = addDraftPoint({ points: markPoints, undone: markUndone }, point)
      setMarkPoints(next.points)
      setMarkUndone(next.undone)
      return
    }
    const origin = markPoints[0]
    const grid = nextGrid()
    let filled = 0
    if (markShape === 'rect') filled = fillRect(grid, origin.x, origin.y, point.x, point.y, code)
    else {
      // Círculo de verdade em px de mapa: o raio é a distância arrastada.
      const rPx = Math.hypot((point.x - origin.x) * activeMap.width, (point.y - origin.y) * activeMap.height)
      filled = fillEllipse(grid, origin.x, origin.y, rPx / activeMap.width, rPx / activeMap.height, code)
    }
    if (filled > 0) void commitGrid(grid)
    setMarkPoints([])
    setMarkUndone([])
  }

  /** Apaga um caminho (entra no Ctrl+Z: desfazer reinsere com o mesmo id). */
  const deletePath = async (path: MapPath) => {
    try {
      await safeCall(t('maps.path.deleteError'), () => window.atlas.maps.removePath(path.id))
      setPaths((prev) => prev.filter((p) => p.id !== path.id))
      setSelectedPathId((prev) => (prev === path.id ? null : prev))
      setMapUndo((prev) => [...prev.slice(-19), { kind: 'path-remove', path }])
    } catch {
      // O safeCall já mostrou o toast de erro.
    }
  }

  /** Coloca uma cópia do carimbo com o tamanho e a rotação configurados
      na paleta (pincel de carimbo, 0.3.4): determinístico — nada de sorteio. */
  const placeStampCopy = async (asset: string, point: { x: number; y: number }): Promise<MapStamp | null> => {
    if (!activeMap) return null
    const placement = stampBrushPlacement(stampBrushScale, stampBrushRotation)
    try {
      const stamp = await safeCall(t('maps.stamp.placeError'), () =>
        window.atlas.maps.addStamp({
          mapId: activeMap.id,
          asset,
          x: point.x,
          y: point.y,
          scale: placement.scale,
          rotation: placement.rotation,
          flip: placement.flip,
        }),
      )
      setStamps((prev) => [...prev, stamp])
      return stamp
    } catch {
      // O safeCall já mostrou o toast de erro.
      return null
    }
  }

  /** Coloca uma cópia contando para a pincelada atual (0.6.20): ao soltar
   * o mouse, tudo que a pincelada colocou entra como uma ação só no Ctrl+Z. */
  const placeStampInBrush = (asset: string, point: { x: number; y: number }) => {
    const brush = stampBrushRef.current
    if (!brush) return
    brush.pending.push(
      placeStampCopy(asset, point).then((stamp) => {
        if (stamp) brush.placed.push(stamp)
      }),
    )
  }

  const onMapPointerDown = (e: React.PointerEvent) => {
    // O botão do meio sempre move o mapa, como se não houvesse
    // ferramenta na mão (0.3.5): vale com pincel, carimbo, caminho,
    // balde ou marcação selecionados. O preventDefault impede o
    // autoscroll que o navegador abre no clique do meio.
    const action = resolveMapPointerDownAction({
      button: e.button,
      hasMap: !!activeMap,
      mapKind: activeMap?.kind ?? 'image',
      pathStyle: !!pathStyle,
      terrainTool,
      terrainKind: !!terrainKind,
      terrainEraser,
      selectedStamp: !!selectedStampAsset,
      scatterBrush: !!scatterBrush && !readOnly,
    })
    if (action === 'middle-pan') {
      e.preventDefault()
      panDrag.current = { startX: e.clientX, startY: e.clientY, panX: pan.x, panY: pan.y, moved: false, button: 1 }
      ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
      return
    }
    if (action === 'ignore') return
    setPinMenu(null)
    // Região e névoa (0.6.39) vencem as outras ferramentas enquanto
    // estão na mão — o clique marca o canto / pinta a névoa.
    if (regionDraft !== null && activeMap) {
      const point = pointFromEvent(e)
      if (point) {
        const next = addDraftPoint({ points: regionDraft, undone: regionUndone }, point)
        setRegionDraft(next.points)
        setRegionUndone(next.undone)
      }
      return
    }
    if (fogTool && activeMap && fog) {
      const point = pointFromEvent(e)
      if (!point) return
      const painted = paintFog(fog, point.x, point.y, fogBrush, fogTool === 'erase')
      fogDraftRef.current = painted
      setFog(painted)
      ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
      return
    }
    // Régua/calibrar (0.6.47): cada clique marca um ponto da rota
    // (imagem ou desenhado, com zoom/pan — a posição é relativa).
    // Calibrar usa só dois pontos: o terceiro começa um trecho novo.
    if (measureMode && activeMap) {
      const point = pointFromEvent(e)
      if (!point) return
      if (measureMode === 'calibrate') {
        setMeasurePoints((prev) => (prev.length >= 2 ? [point] : [...prev, point]))
      } else {
        setMeasurePoints((prev) => [...prev, point])
      }
      return
    }
    // Caminho (0.3.4): vale em mapa desenhado e de imagem — começa o traçado.
    if (action === 'path' && pathStyle && activeMap) {
      const point = pointFromEvent(e)
      if (!point) return
      pathDraftRef.current = { style: pathStyle, width: pathWidth, points: [point] }
      setDraftPath({ style: pathStyle, width: pathWidth, points: [point] })
      setSelectedPathId(null)
      ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
      return
    }
    if (activeMap?.kind === 'drawn') {
      // Balde (0.3.4): preenche a região contígua com o terreno escolhido
      // — ou limpa de volta para o pergaminho, com a borracha. Sem
      // terreno escolhido, preenche com Terra (0.3.6): antes o clique
      // morria em silêncio e o balde "não funcionava".
      if (action === 'bucket') {
        const code = areaTerrainCode()
        const point = pointFromEvent(e)
        if (!point) return
        const dims = gridDimensionsForMap(activeMap.width, activeMap.height)
        const grid = terrainGrid ? cloneGrid(terrainGrid) : createEmptyGrid(dims.cols, dims.rows)
        if (floodFill(grid, point.x * grid.cols, point.y * grid.rows, code) > 0) void commitGrid(grid)
        return
      }
      // Marcação (0.3.4): um vértice por clique.
      if (action === 'mark') {
        const point = pointFromEvent(e)
        if (!point) return
        handleMarkClick(point)
        return
      }
      if (action === 'paint') {
        if (terrainKind) {
          if (startPaint(e, terrainCodeForKind(terrainKind))) return
        } else if (terrainEraser) {
          // Borracha: pinta as células de volta para o pergaminho (código 0).
          if (startPaint(e, 0)) return
        }
      } else if (action === 'stamp' && selectedStampAsset) {
        // Pincel de carimbo: o clique coloca a primeira cópia; arrastar
        // vai pintando mais cópias ao longo do caminho.
        const point = pointFromEvent(e)
        if (!point) return
        stampBrushRef.current = { lastX: point.x, lastY: point.y, placed: [], pending: [] }
        placeStampInBrush(selectedStampAsset, point)
        ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
        return
      } else if (action === 'scatter' && scatterBrush && !readOnly) {
        // Pincel de floresta/montanha (1.0.23): o clique espalha o
        // primeiro centro; arrastar espalha ao longo do caminho.
        const point = pointFromEvent(e)
        if (!point || !startScatterStroke(point)) return
        ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
        return
      }
    }
    // Shift+arrastar no fundo, sem ferramenta na mão (0.6.20): retângulo
    // de seleção de carimbos, em vez de mover a vista. Sem Shift, o
    // arrasto continua sendo o pan de sempre.
    if (e.shiftKey && activeMap?.kind === 'drawn') {
      const point = pointFromEvent(e)
      if (!point) return
      selectDragRef.current = { a: point }
      setSelectRect({ a: point, b: point })
      ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
      return
    }
    panDrag.current = { startX: e.clientX, startY: e.clientY, panX: pan.x, panY: pan.y, moved: false, button: 0 }
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  }

  const onMapPointerMove = (e: React.PointerEvent) => {
    // Ponto sob o cursor: a prévia do carimbo e a da marcação seguem o mouse.
    // A prévia da marcação sempre aparece com a ferramenta ativa (0.3.6):
    // o terreno da marcação nunca é null (`areaTerrainCode`).
    if (activeMap && (selectedStampAsset || scatterBrush || terrainTool === 'mark' || terrainKind || terrainEraser || measureMode)) {
      const hover = pointFromEvent(e)
      if (hover) setHoverPoint(hover)
    }
    // Traçado de caminho em andamento (0.3.4): um ponto a cada ~4 px de mapa.
    if (fogDraftRef.current && fogTool) {
      const point = pointFromEvent(e)
      if (!point) return
      const painted = paintFog(fogDraftRef.current, point.x, point.y, fogBrush, fogTool === 'erase')
      fogDraftRef.current = painted
      setFog(painted)
      return
    }
    const draft = pathDraftRef.current
    if (draft && activeMap) {
      const point = pointFromEvent(e)
      if (!point) return
      const last = draft.points[draft.points.length - 1]
      if (Math.hypot((point.x - last.x) * activeMap.width, (point.y - last.y) * activeMap.height) >= 4) {
        const points = [...draft.points, point]
        draft.points = points
        setDraftPath({ style: draft.style, width: draft.width, points })
      }
      return
    }
    const paint = paintRef.current
    if (paint && activeMap) {
      const point = pointFromEvent(e)
      if (!point) return
      const col = point.x * paint.grid.cols
      const row = point.y * paint.grid.rows
      const radius = brushRadiusCells(brushPx, activeMap.width, paint.grid.cols)
      paintLine(paint.grid, paint.lastCol, paint.lastRow, col, row, radius, paint.code)
      paint.lastCol = col
      paint.lastRow = row
      setDraftGrid({ ...paint.grid })
      return
    }
    if (activeMap && scatterBrush && !readOnly) {
      // Passada de floresta/montanha em andamento (1.0.23): fora do
      // mapa não espalha; dentro, centros a cada espaçamento.
      const rect = mapRef.current?.getBoundingClientRect()
      const inside = !!(
        rect && e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom
      )
      const point = pointFromEvent(e)
      if (point && moveScatterStroke(point, inside)) return
    }
    const brush = stampBrushRef.current
    if (brush && activeMap && selectedStampAsset) {
      const point = pointFromEvent(e)
      if (!point) return
      // Espaçamento entre as cópias conforme o tamanho do pincel.
      const dx = (point.x - brush.lastX) * activeMap.width
      const dy = (point.y - brush.lastY) * activeMap.height
      if (Math.hypot(dx, dy) >= brushPx) {
        brush.lastX = point.x
        brush.lastY = point.y
        placeStampInBrush(selectedStampAsset, point)
      }
      return
    }
    if (selectDragRef.current) {
      const point = pointFromEvent(e)
      if (point) setSelectRect({ a: selectDragRef.current.a, b: point })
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
    if (fogDraftRef.current) {
      const done = fogDraftRef.current
      fogDraftRef.current = null
      void safeCall(t('maps.pins.loadError'), () => window.atlas.maps.saveFog(done))
        .then((saved) => setFog(saved))
        .catch(() => undefined)
      return
    }
    const paint = paintRef.current
    paintRef.current = null
    if (paint) {
      // Fim da pincelada: empilha para o Ctrl+Z e grava a grade inteira
      // no banco ao soltar o mouse (não a cada célula, para não travar).
      const committed = paint.grid
      setDraftGrid(null)
      if (!activeMap) return
      void commitGrid(committed)
      return
    }
    // Fim do traçado de caminho (0.3.4): grava e entra no Ctrl+Z.
    const draft = pathDraftRef.current
    pathDraftRef.current = null
    if (draft) {
      setDraftPath(null)
      if (draft.points.length >= 2 && activeMap) {
        void (async () => {
          try {
            const path = await safeCall(t('maps.path.drawError'), () =>
              window.atlas.maps.addPath({ mapId: activeMap.id, style: draft.style, width: draft.width, points: draft.points }),
            )
            setPaths((prev) => [...prev, path])
            setMapUndo((prev) => [...prev.slice(-19), { kind: 'path-add', path }])
          } catch {
            // O safeCall já mostrou o toast de erro.
          }
        })()
      }
      return
    }
    if (finishScatterStroke()) {
      // Fim da passada de floresta/montanha (1.0.23): um Ctrl+Z tira tudo.
      return
    }
    if (stampBrushRef.current) {
      // Fim do pincel de carimbo (o clique único já colocou uma cópia).
      // A pincelada inteira entra como UMA ação no Ctrl+Z (0.6.20).
      const brush = stampBrushRef.current
      stampBrushRef.current = null
      void Promise.all(brush.pending).then(() => {
        if (brush.placed.length > 0) {
          setMapUndo((prev) => [...prev.slice(-19), { kind: 'stamp-add', stamps: brush.placed }])
        }
      })
      return
    }
    if (selectDragRef.current) {
      // Fim do retângulo (0.6.20): seleciona os carimbos com o centro
      // dentro dele. Delete apaga todos juntos; Esc ou clique fora limpa.
      const a = selectDragRef.current.a
      selectDragRef.current = null
      setSelectRect(null)
      const point = pointFromEvent(e)
      if (point) {
        setSelectedStampIds(stampsInSelectionRect(stamps, a, point))
        setSelectedPinId(null)
      }
      return
    }
    const drag = panDrag.current
    panDrag.current = null
    // Pan do botão do meio (0.3.5): soltar não faz nada — nem abre o
    // seletor de pin, nem mexe na seleção, nem troca a ferramenta.
    if (drag?.button === 1) return
    if (!drag || drag.moved || !activeMap) return
    const point = pointFromEvent(e)
    if (!point) return
    if (addPinMode) {
      setPendingPin(point)
      setPinTypeFilter('')
      return
    }
    setSelectedPinId(null)
    setSelectedStampIds([])
  }

  /**
   * Desfazer do mapa (0.3.3/0.3.4): volta a última ação — pincelada de
   * terreno (grade anterior), balde/marcação (grade anterior), caminho
   * criado (apaga) ou caminho apagado (reinsere com o mesmo id). É o
   * Ctrl+Z que faltava no mapa.
   */
  const undoMap = useCallback(async () => {
    if (mapUndo.length === 0 || !activeMap) return
    const action = mapUndo[mapUndo.length - 1]
    setMapUndo((u) => u.slice(0, -1))
    try {
      if (action.kind === 'terrain') {
        if (!terrainGrid) return
        setTerrainGrid({ ...action.grid })
        await safeCall(t('maps.terrain.undoError'), () =>
          window.atlas.maps.saveTerrainGrid({
            mapId: activeMap.id,
            cols: action.grid.cols,
            rows: action.grid.rows,
            data: serializeGrid(action.grid),
          }),
        )
      } else if (action.kind === 'path-add') {
        await safeCall(t('maps.path.undoError'), () => window.atlas.maps.removePath(action.path.id))
        setPaths((prev) => prev.filter((p) => p.id !== action.path.id))
        setSelectedPathId((prev) => (prev === action.path.id ? null : prev))
      } else if (action.kind === 'path-remove') {
        const restored = await safeCall(t('maps.path.undoError'), () =>
          window.atlas.maps.restorePath(action.path),
        )
        setPaths((prev) => [...prev, restored])
      } else if (action.kind === 'stamp-add') {
        // Desfaz a pincelada inteira (0.6.20): apaga as cópias colocadas.
        for (const stamp of action.stamps) {
          await safeCall(t('maps.stamp.undoError'), () => window.atlas.maps.removeStamp(stamp.id))
        }
        const gone = new Set(action.stamps.map((s) => s.id))
        setStamps((prev) => prev.filter((s) => !gone.has(s.id)))
        setSelectedStampIds((prev) => prev.filter((id) => !gone.has(id)))
      } else if (action.kind === 'stamp-remove') {
        // Traz de volta os carimbos apagados, com o mesmo id (0.6.20).
        const restored: MapStamp[] = []
        for (const stamp of action.stamps) {
          restored.push(await safeCall(t('maps.stamp.undoError'), () => window.atlas.maps.restoreStamp(stamp)))
        }
        setStamps((prev) => [...prev, ...restored.filter((r) => !prev.some((s) => s.id === r.id))])
      } else if (action.kind === 'stamp-update') {
        // Volta posição/tamanho/rotação de antes do ajuste (0.6.20).
        const before = action.stamp
        const updated = await safeCall(t('maps.stamp.undoError'), () =>
          window.atlas.maps.updateStamp(before.id, {
            x: before.x,
            y: before.y,
            scale: before.scale,
            rotation: before.rotation,
            asset: before.asset,
            flip: before.flip,
          }),
        )
        setStamps((prev) => prev.map((s) => (s.id === updated.id ? updated : s)))
      }
    } catch {
      // O safeCall já mostrou o toast de erro.
    }
  }, [mapUndo, activeMap, terrainGrid])

  // --- Região por pontos e edição de zona (maps/useMapRegionEdit.ts) ---
  const {
    undoRegionPoint,
    startRegionForCard,
    redoRegionPoint,
    beginRegionEdit,
    saveRegionPatch,
    undoRegionEditStep,
    redoRegionEditStep,
    deleteRegionEditPoint,
    cancelRegionEdit,
    finishRegionEdit,
    onRegionEditPointerDown,
    onRegionEditPointerMove,
    onRegionEditPointerUp,
    onRegionEdgePointerDown,
    undoMarkPoint,
    redoMarkPoint,
  } = useMapRegionEdit({
    t,
    readOnly,
    activeMap,
    cardById,
    cardTypes,
    pointFromEvent,
    regionDraft,
    setRegionDraft,
    regionUndone,
    setRegionUndone,
    setRegionName,
    setRegionColor,
    setRegionCardId,
    setShowRegions,
    setFogTool,
    setTerrainKind,
    setTerrainEraser,
    setPathStyle,
    setSelectedStampAsset,
    setAddPinMode,
    setPinMenu,
    setSelectedRegionId,
    regionEdit,
    setRegionEdit,
    regionEditDragPoints,
    setRegionEditDragPoints,
    setRegionEditHoverPoint,
    regionEditDragRef,
    setRegions,
    markPoints,
    markUndone,
    setMarkPoints,
    setMarkUndone,
  })

  // Ctrl+Z (ou Cmd+Z) desfaz a última ação no mapa — terreno, balde,
  // marcação ou caminho — mesmo padrão do quadro, ignorando campos de
  // texto. Desenhando região/marcação por pontos, o Ctrl+Z volta o
  // ponto em vez de desfazer o mapa (0.6.41). Esc cancela o desenho
  // por pontos inteiro.
  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      // Esc cancela o desenho aberto — vale mesmo com o foco no nome
      // da região, que é parte do desenho.
      // Esc cancela a régua/calibrar e limpa a medida (0.6.47).
      if (ev.key === 'Escape' && measureMode !== null) {
        setMeasureMode(null)
        setMeasurePoints([])
        return
      }
      if (ev.key === 'Escape' && regionDraft !== null) {
        setRegionDraft(null)
        setRegionUndone([])
        return
      }
      // Esc cancela a edição da zona voltando ao que era (0.6.44).
      if (ev.key === 'Escape' && regionEdit !== null) {
        cancelRegionEdit()
        return
      }
      if (ev.key === 'Escape' && markPoints.length > 0) {
        setMarkPoints([])
        setMarkUndone([])
        return
      }
      const target = ev.target as HTMLElement | null
      const typing =
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)
      if (typing) return
      // Esc limpa a seleção de carimbos sem apagar nada (0.6.20).
      if (ev.key === 'Escape' && selectedStampIds.length > 0) {
        setSelectedStampIds([])
        return
      }
      // Delete/Backspace apaga o ponto selecionado da zona em edição
      // (0.6.44), sem deixar a zona com menos de 3 pontos.
      if ((ev.key === 'Delete' || ev.key === 'Backspace') && regionEdit !== null && regionEdit.selectedPoint !== null) {
        ev.preventDefault()
        deleteRegionEditPoint()
        return
      }
      // Delete/Backspace apaga os carimbos selecionados juntos (0.6.20);
      // um Ctrl+Z traz todos de volta.
      if ((ev.key === 'Delete' || ev.key === 'Backspace') && selectedStampIds.length > 0 && activeMap) {
        ev.preventDefault()
        void deleteSelectedStamps()
        return
      }
      if (!(ev.ctrlKey || ev.metaKey)) return
      const key = ev.key.toLowerCase()
      const isUndo = key === 'z' && !ev.shiftKey
      const isRedo = key === 'y' || (key === 'z' && ev.shiftKey)
      if (!isUndo && !isRedo) return
      if (!activeMap) return
      // Editando zona: o desfazer/refazer é do ajuste (0.6.44).
      if (regionEdit !== null) {
        ev.preventDefault()
        if (isUndo) undoRegionEditStep()
        else redoRegionEditStep()
        return
      }
      // Desenhando: o desfazer/refazer é do ponto, não do mapa inteiro.
      if (regionDraft !== null) {
        ev.preventDefault()
        if (isUndo) undoRegionPoint()
        else redoRegionPoint()
        return
      }
      if (markPoints.length > 0 || markUndone.length > 0) {
        ev.preventDefault()
        if (isUndo) undoMarkPoint()
        else redoMarkPoint()
        return
      }
      // Fora de desenho, só o desfazer do mapa existe (sem refazer geral).
      if (isRedo) return
      ev.preventDefault()
      void undoMap()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
    // deleteSelectedStamps lê a seleção atual; selectedStampIds/stamps nas
    // dependências mantêm o ouvinte com os valores certos.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [undoMap, activeMap, markPoints, markUndone, regionDraft, regionUndone, regionEdit, selectedStampIds, stamps, measureMode])

  const zoomAt = (factor: number) => {
    setZoom((z) => Math.min(4, Math.max(0.2, z * factor)))
  }

  const resetView = () => {
    setPan({ x: 0, y: 0 })
    setZoom(1)
  }

  // --- Pins e carimbos (maps/useMapPinsStamps.ts) ---
  const {
    addPin,
    removePin,
    deletePin,
    onPinPointerDown,
    onPinPointerMove,
    onPinPointerUp,
    onStampPointerDown,
    onStampPointerMove,
    onStampPointerUp,
    selectedStamp,
    selectedStamps,
    stampDraft,
    setStampDraft,
    commitStampDraft,
    removeStamp,
    deleteSelectedStamps,
  } = useMapPinsStamps({
    t,
    askConfirm,
    activeMap,
    pendingPin,
    setPendingPin,
    setAddPinMode,
    setPins,
    cardById,
    setSelectedPinId,
    setPinMenu,
    mapToolActive,
    regionDraft,
    regionEdit,
    fogTool,
    mapRef,
    pinClickRef,
    openNestedMap,
    onOpenCard,
    dragPos,
    setDragPos,
    stampMultiSelect,
    selectedStampIds,
    setSelectedStampIds,
    stamps,
    setStamps,
    setMapUndo,
  })

  // --- Exportar PNG (maps/mapExport.ts) ---
  const exportPng = () =>
    exportMapPng({ t, activeMap, backgroundMedia, terrainGrid, paths, stamps, pins, cardById, mediaById, cardTypes })

  const pinPos = (pin: MapPin) =>
    dragPos?.kind === 'pin' && dragPos.id === pin.id ? { x: dragPos.x, y: dragPos.y } : { x: pin.x, y: pin.y }
  const stampPos = (stamp: MapStamp) =>
    dragPos?.kind === 'stamp' && dragPos.id === stamp.id ? { x: dragPos.x, y: dragPos.y } : { x: stamp.x, y: stamp.y }

  if (loading) {
    return (
      <div className="py-8">
        <LoadingState label={t('maps.loading')} lines={3} />
      </div>
    )
  }

  return (
    <div className="flex min-h-0 flex-1 gap-4">
      {confirmDialog}
      {/* Coluna esquerda: lista de mapas + criar */}
      <aside className="flex w-64 shrink-0 flex-col gap-3 overflow-y-auto rounded-xl border border-line bg-panel p-4">
        <h2 className="font-serif text-2xl">{t('maps.title')}</h2>
        {maps.length === 0 ? (
          <p className="text-sm text-muted">{t('maps.empty')}</p>
        ) : (
          <ul className="flex flex-col gap-1">
            {maps.map((map) => (
              <li key={map.id} className="group flex items-center gap-1">
                <button
                  className={`min-w-0 flex-1 rounded px-3 py-2 text-left text-sm ${
                    map.id === activeMapId ? 'bg-raised font-medium' : 'hover:bg-raised'
                  }`}
                  onClick={() => { setTrail([map.id]); setActiveMapId(map.id) }}
                >
                  <span className="block truncate">{map.name}</span>
                  <span className="block text-xs text-muted">{map.kind === 'drawn' ? t('maps.kind.drawn') : t('maps.kind.image')}</span>
                </button>
                <button
                  className="rounded px-2 py-1 text-muted opacity-60 hover:bg-raised hover:text-danger focus-visible:opacity-100 group-hover:opacity-100"
                  title={t('maps.deleteMap', { name: map.name })}
                  aria-label={t('maps.deleteMap', { name: map.name })}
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
            placeholder={t('maps.newNamePlaceholder')}
            aria-label={t('maps.newName')}
          />
          <button
            className="rounded bg-accent px-3 py-2 text-sm font-medium text-accent-ink disabled:opacity-50"
            disabled={!newMapName.trim()}
            onClick={() => setCreateMode(createMode === 'drawn' ? null : 'drawn')}
          >
            {t('maps.newDrawn')}
          </button>
          <button
            className="rounded border border-line px-3 py-2 text-sm disabled:opacity-50"
            disabled={!newMapName.trim()}
            onClick={() => setCreateMode(createMode === 'image' ? null : 'image')}
          >
            {t('maps.newImage')}
          </button>
          {createMode === 'drawn' && (
            <div className="flex flex-col gap-2 rounded-lg bg-raised p-3">
              <p className="text-xs text-muted">{t('maps.drawnSize')}</p>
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
                    {t('maps.width')}
                    <input
                      type="number"
                      className="w-20 rounded bg-panel px-2 py-1 text-sm outline-none"
                      value={customWidth}
                      min={400}
                      max={4000}
                      onChange={(e) => setCustomWidth(e.target.value)}
                      aria-label={t('maps.customWidth')}
                    />
                  </label>
                  <span className="text-muted">×</span>
                  <label className="flex items-center gap-1">
                    {t('maps.height')}
                    <input
                      type="number"
                      className="w-20 rounded bg-panel px-2 py-1 text-sm outline-none"
                      value={customHeight}
                      min={400}
                      max={4000}
                      onChange={(e) => setCustomHeight(e.target.value)}
                      aria-label={t('maps.customHeight')}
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
                {t('maps.createDrawn')}
              </button>
            </div>
          )}
          {createMode === 'image' && (
            <div className="flex flex-col gap-2 rounded-lg bg-raised p-3">
              <p className="text-xs text-muted">{t('maps.backgroundHint')}</p>
              {selectedBgId && mediaById.get(selectedBgId) && (
                <img src={mediaUrl(mediaById.get(selectedBgId)!.filePath)} alt={mediaById.get(selectedBgId)!.name} className="h-28 w-full rounded-lg border border-line object-cover" />
              )}
              <button type="button" className="rounded border border-line px-3 py-1.5 text-sm" data-map-background-picker onClick={() => setBgPickerOpen(true)}>
                {t('maps.backgroundHint')}
              </button>
              <button
                className="rounded bg-accent px-3 py-1.5 text-sm text-accent-ink disabled:opacity-50"
                disabled={!selectedBgId || !newMapName.trim()}
                onClick={() => void createImageMap(selectedBgId)}
              >
                {t('maps.createWithImage')}
              </button>
              {bgPickerOpen && (
                <MediaPickerModal
                  title={t('maps.backgroundHint')}
                  currentId={selectedBgId || null}
                  pickable={isStillImage}
                  onPick={(item) => { if (item) { addMediaItem(item); setSelectedBgId(item.id) } setBgPickerOpen(false) }}
                  onClose={() => setBgPickerOpen(false)}
                />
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
                {uploading ? t('maps.uploading') : t('maps.uploadFromPc')}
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

        <ScatterBrushPanel
          t={t} activeMap={activeMap} readOnly={readOnly} scatterBrush={scatterBrush}
          onSelectScatterBrush={selectScatterBrush}
          scatterBrushPx={scatterBrushPx} setScatterBrushPx={setScatterBrushPx}
          scatterDensity={scatterDensity} setScatterDensity={setScatterDensity}
        />

        <StampPalettePanel
          t={t}
          locale={locale}
          activeMap={activeMap}
          stampsOpen={stampsOpen}
          setStampsOpen={setStampsOpen}
          stampCategory={stampCategory}
          setStampCategory={setStampCategory}
          stampMultiSelect={stampMultiSelect}
          setStampMultiSelect={setStampMultiSelect}
          selectedStampAsset={selectedStampAsset}
          setSelectedStampAsset={setSelectedStampAsset}
          stampBrushScale={stampBrushScale}
          setStampBrushScale={setStampBrushScale}
          stampBrushRotation={stampBrushRotation}
          setStampBrushRotation={setStampBrushRotation}
          setAddPinMode={setAddPinMode}
          setPendingPin={setPendingPin}
          setTerrainKind={setTerrainKind}
          setTerrainEraser={setTerrainEraser}
        />

        <TerrainPanel
          t={t}
          locale={locale}
          activeMap={activeMap}
          terrainOpen={terrainOpen}
          setTerrainOpen={setTerrainOpen}
          terrainKind={terrainKind}
          setTerrainKind={setTerrainKind}
          terrainEraser={terrainEraser}
          setTerrainEraser={setTerrainEraser}
          brushPx={brushPx}
          setBrushPx={setBrushPx}
          terrainTool={terrainTool}
          setTerrainTool={setTerrainTool}
          markShape={markShape}
          setMarkShape={setMarkShape}
          markPoints={markPoints}
          markUndone={markUndone}
          areaTerrainLabel={areaTerrainLabel}
          undoMarkPoint={undoMarkPoint}
          redoMarkPoint={redoMarkPoint}
          mapUndo={mapUndo}
          undoMap={undoMap}
          setSelectedStampAsset={setSelectedStampAsset}
          setAddPinMode={setAddPinMode}
          setPendingPin={setPendingPin}
          setMarkPoints={setMarkPoints}
          setMarkUndone={setMarkUndone}
          setPathStyle={setPathStyle}
        />

        <PathsPanel
          t={t}
          activeMap={activeMap}
          pathStyle={pathStyle}
          setPathStyle={setPathStyle}
          pathWidth={pathWidth}
          setPathWidth={setPathWidth}
          paths={paths}
          selectedPathId={selectedPathId}
          setSelectedPathId={setSelectedPathId}
          deletePath={deletePath}
          setAddPinMode={setAddPinMode}
          setPendingPin={setPendingPin}
          setSelectedStampAsset={setSelectedStampAsset}
          setTerrainKind={setTerrainKind}
          setTerrainEraser={setTerrainEraser}
        />
      </aside>

      {/* Área do canvas */}
      <section className="flex min-w-0 flex-1 flex-col gap-3" aria-label={t('maps.title')}>
        {!activeMap ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 rounded-xl border border-line bg-panel p-6 text-center">
            <h3 className="font-serif text-2xl">{t('maps.emptyCanvas.title')}</h3>
            <p className="max-w-md text-sm text-muted">{t('maps.emptyCanvas.text')}</p>
            <div className="flex gap-2">
              <button
                className="rounded bg-accent px-4 py-2 text-sm font-medium text-accent-ink disabled:opacity-50"
                disabled={!newMapName.trim()}
                onClick={() => setCreateMode('drawn')}
              >
                {t('maps.newDrawn')}
              </button>
              <button
                className="rounded border border-line px-4 py-2 text-sm disabled:opacity-50"
                disabled={!newMapName.trim()}
                onClick={() => setCreateMode('image')}
              >
                {t('maps.newImage')}
              </button>
            </div>
            <p className="text-xs text-muted">{t('maps.emptyCanvas.nameHint')}</p>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-serif text-xl">{activeMap.name}</h3>
              <span className="text-xs text-muted">{activeMap.kind === 'drawn' ? t('maps.kindLabel.drawn') : t('maps.kindLabel.image')}</span>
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
                {addPinMode ? t('maps.addPin.active') : t('maps.addPin')}
              </button>
              <button className="rounded bg-raised px-3 py-1.5 text-sm" onClick={() => void exportPng()}>
                {t('maps.exportPng')}
              </button>
              <span className="flex items-center gap-1">
                <button className="rounded bg-raised px-2.5 py-1.5 text-sm" onClick={() => zoomAt(1 / 1.2)} aria-label={t('maps.zoomOut')}>
                  −
                </button>
                <button className="rounded bg-raised px-2 py-1.5 text-xs" onClick={resetView} title={t('maps.resetView')}>
                  {Math.round(zoom * 100)}%
                </button>
                <button className="rounded bg-raised px-2.5 py-1.5 text-sm" onClick={() => zoomAt(1.2)} aria-label={t('maps.zoomIn')}>
                  +
                </button>
              </span>
            </div>

            {/* Trilha do mapa aninhado (0.6.39): mundo > cidade > masmorra */}
            {trail.length > 1 && (
              <nav className="flex flex-wrap items-center gap-1 text-sm" aria-label="trilha">
                {trail.map((id, i) => {
                  const m = maps.find((x) => x.id === id)
                  if (!m) return null
                  return (
                    <span key={`${id}-${i}`} className="flex items-center gap-1">
                      {i > 0 && <span className="text-muted">›</span>}
                      <button
                        className={`rounded px-2 py-0.5 ${i === trail.length - 1 ? 'bg-raised font-medium' : 'text-muted hover:text-accent'}`}
                        onClick={() => {
                          setTrail(trail.slice(0, i + 1))
                          setActiveMapId(id)
                        }}
                      >
                        {m.name}
                      </button>
                    </span>
                  )
                })}
              </nav>
            )}

            <MapScalePanel
              t={t}
              locale={locale}
              readOnly={readOnly}
              activeMap={activeMap}
              effectiveScale={effectiveScale}
              scaleDraft={scaleDraft}
              setScaleDraft={setScaleDraft}
              commitScaleDraft={commitScaleDraft}
              changeScaleUnit={changeScaleUnit}
              measureMode={measureMode}
              measurePoints={measurePoints}
              setMeasurePoints={setMeasurePoints}
              calibrateKnown={calibrateKnown}
              setCalibrateKnown={setCalibrateKnown}
              toggleRuler={toggleRuler}
              toggleCalibrate={toggleCalibrate}
              applyCalibration={applyCalibration}
            />

            {/* Regiões e névoa (0.6.39) */}
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-panel px-3 py-2 text-sm">
              <span className="font-medium">{t('maps.regions.title')}</span>
              <label className="flex items-center gap-1.5">
                <input type="checkbox" checked={showRegions} onChange={(e) => setShowRegions(e.target.checked)} />
                {t('maps.regions.show')}
              </label>
              {!readOnly && regionDraft === null && (
                <button
                  className="rounded bg-raised px-3 py-1.5 hover:text-accent"
                  onClick={() => {
                    setRegionEdit(null)
                    setRegionDraft([])
                    setRegionUndone([])
                    setFogTool(null)
                    setTerrainKind(null)
                    setTerrainEraser(false)
                    setPathStyle(null)
                    setSelectedStampAsset(null)
                    setAddPinMode(false)
                  }}
                >
                  {t('maps.regions.draw')}
                </button>
              )}
              {!readOnly && regionDraft !== null && (
                <>
                  <span className="text-muted">{t('maps.regions.drawing', { count: regionDraft.length })}</span>
                  <button
                    className="rounded bg-raised px-3 py-1.5 disabled:opacity-50"
                    disabled={regionDraft.length === 0}
                    onClick={undoRegionPoint}
                  >
                    {t('maps.regions.undoPoint')}
                  </button>
                  <button
                    className="rounded bg-raised px-3 py-1.5 disabled:opacity-50"
                    disabled={regionUndone.length === 0}
                    onClick={redoRegionPoint}
                  >
                    {t('maps.regions.redoPoint')}
                  </button>
                  <input
                    className="w-40 rounded bg-raised px-2 py-1.5 outline-none"
                    placeholder={t('maps.regions.namePlaceholder')}
                    aria-label={t('maps.regions.namePlaceholder')}
                    value={regionName}
                    onChange={(e) => setRegionName(e.target.value)}
                  />
                  <ColorField value={regionColor} onChange={setRegionColor} ariaLabel={t('maps.regions.title')} />
                  <CardPickerField
                    cards={cards}
                    value={regionCardId || null}
                    noneLabel={t('maps.regions.noCard')}
                    ariaLabel={t('maps.regions.card')}
                    dataAttr="region-create"
                    className="flex min-w-44 items-center gap-2 rounded bg-raised px-2 py-1.5 text-left text-sm outline-none"
                    onPick={(picked) => setRegionCardId(picked?.id ?? '')}
                  />
                  <button
                    className="rounded bg-accent px-3 py-1.5 text-accent-ink disabled:opacity-50"
                    disabled={regionDraft.length < 3 || !regionName.trim()}
                    onClick={async () => {
                      try {
                        const region = await safeCall(t('maps.pin.addError'), () =>
                          window.atlas.maps.createRegion({
                            mapId: activeMap.id,
                            name: regionName.trim(),
                            color: regionColor,
                            points: regionDraft,
                            cardId: regionCardId || null,
                          }),
                        )
                        setRegions((prev) => [...prev, region])
                        setRegionDraft(null)
                        setRegionUndone([])
                        setRegionName('')
                        setRegionCardId('')
                        setShowRegions(true)
                      } catch {
                        // toast já mostrado
                      }
                    }}
                  >
                    {t('maps.regions.finish')}
                  </button>
                  <button
                    className="rounded bg-raised px-3 py-1.5"
                    onClick={() => {
                      setRegionDraft(null)
                      setRegionUndone([])
                    }}
                  >
                    {t('maps.regions.cancel')}
                  </button>
                </>
              )}
              <span className="mx-1 h-5 w-px bg-line" aria-hidden />
              <span className="font-medium">{t('maps.fog.title')}</span>
              {!readOnly && (
                <>
                  <button
                    className={`rounded px-3 py-1.5 ${fogTool === 'paint' ? 'bg-accent text-accent-ink' : 'bg-raised hover:text-accent'}`}
                    onClick={() => {
                      setFogTool(fogTool === 'paint' ? null : 'paint')
                      setRegionDraft(null)
                      setRegionUndone([])
                      setTerrainKind(null)
                      setTerrainEraser(false)
                      setPathStyle(null)
                      setSelectedStampAsset(null)
                      setAddPinMode(false)
                    }}
                  >
                    {t('maps.fog.paint')}
                  </button>
                  <button
                    className={`rounded px-3 py-1.5 ${fogTool === 'erase' ? 'bg-accent text-accent-ink' : 'bg-raised hover:text-accent'}`}
                    onClick={() => setFogTool(fogTool === 'erase' ? null : 'erase')}
                  >
                    {t('maps.fog.erase')}
                  </button>
                  <input
                    type="range"
                    min={0.03}
                    max={0.25}
                    step={0.01}
                    value={fogBrush}
                    onChange={(e) => setFogBrush(Number(e.target.value))}
                    aria-label={t('maps.fog.brush')}
                    className="w-24"
                  />
                </>
              )}
              {fog && fogHiddenCount(fog) > 0 && (
                <span className="text-xs text-muted">{t('maps.fog.hidden', { count: fogHiddenCount(fog) })}</span>
              )}
              {!readOnly && <span className="w-full text-xs text-muted">{t('maps.fog.hint')}</span>}
            </div>

            {regionEdit && (
              <div data-region-edit-panel className="flex flex-wrap items-center gap-2 rounded-lg border border-accent bg-panel px-3 py-2 text-sm">
                <span className="font-medium">{t('maps.regions.edit')}</span>
                <input
                  className="w-40 rounded bg-raised px-2 py-1.5 outline-none"
                  placeholder={t('maps.regions.namePlaceholder')}
                  aria-label={t('maps.regions.namePlaceholder')}
                  value={regionEdit.name}
                  onChange={(e) => setRegionEdit({ ...regionEdit, name: e.target.value })}
                  onBlur={() => {
                    const name = regionEdit.name.trim()
                    if (name) void saveRegionPatch(regionEdit.id, { name })
                  }}
                />
                <ColorField
                  value={regionEdit.color}
                  onChange={(color) => setRegionEdit({ ...regionEdit, color })}
                  onBlur={() => void saveRegionPatch(regionEdit.id, { color: regionEdit.color })}
                  ariaLabel={t('maps.regions.title')}
                />
                <CardPickerField
                  cards={cards}
                  value={regionEdit.cardId || null}
                  noneLabel={t('maps.regions.noCard')}
                  ariaLabel={t('maps.regions.card')}
                  dataAttr="region-edit"
                  className="flex min-w-44 items-center gap-2 rounded bg-raised px-2 py-1.5 text-left text-sm outline-none"
                  onPick={(picked) => {
                    setRegionEdit({ ...regionEdit, cardId: picked?.id ?? '' })
                    void saveRegionPatch(regionEdit.id, { cardId: picked?.id ?? null })
                  }}
                />
                <button
                  data-region-undo-edit
                  className="rounded bg-raised px-3 py-1.5 disabled:opacity-50"
                  disabled={regionEdit.history.past.length === 0}
                  onClick={undoRegionEditStep}
                >
                  {t('maps.regions.undoEdit')}
                </button>
                <button
                  data-region-redo-edit
                  className="rounded bg-raised px-3 py-1.5 disabled:opacity-50"
                  disabled={regionEdit.history.future.length === 0}
                  onClick={redoRegionEditStep}
                >
                  {t('maps.regions.redoEdit')}
                </button>
                <button
                  data-region-delete-point
                  className="rounded bg-raised px-3 py-1.5 disabled:opacity-50"
                  disabled={regionEdit.selectedPoint === null || regionEdit.history.present.length <= 3}
                  onClick={deleteRegionEditPoint}
                >
                  {t('maps.regions.deletePoint')}
                </button>
                <button data-region-edit-done className="rounded bg-accent px-3 py-1.5 text-accent-ink" onClick={finishRegionEdit}>
                  {t('maps.regions.editDone')}
                </button>
                <button data-region-edit-cancel className="rounded bg-raised px-3 py-1.5" onClick={cancelRegionEdit}>
                  {t('maps.regions.editCancel')}
                </button>
                <span className="w-full text-xs text-muted">{t('maps.regions.editing')}</span>
              </div>
            )}

            {!regionEdit && selectedRegionId && (() => {
              const region = regions.find((r) => r.id === selectedRegionId)
              if (!region) return null
              const linked = region.cardId ? cardById.get(region.cardId) : undefined
              return (
                <div className="flex flex-wrap items-center gap-3 rounded-lg border border-line bg-panel px-3 py-2 text-sm">
                  <span className="h-4 w-4 rounded" style={{ backgroundColor: region.color }} aria-hidden />
                  <span className="font-medium">{region.name}</span>
                  {linked && (
                    <button className="rounded bg-raised px-3 py-1.5 hover:text-accent" onClick={() => onOpenCard(linked.id)}>
                      {linked.title}
                    </button>
                  )}
                  {!readOnly && (
                    <button
                      data-region-edit-button
                      className="rounded bg-raised px-3 py-1.5 hover:text-accent"
                      onClick={() => beginRegionEdit(region)}
                    >
                      {t('maps.regions.edit')}
                    </button>
                  )}
                  {!readOnly && (
                    <button
                      className="rounded bg-raised px-3 py-1.5 text-danger"
                      onClick={async () => {
                        await safeCall(t('maps.pin.removeError'), () => window.atlas.maps.removeRegion(region.id))
                        setRegions((prev) => prev.filter((r) => r.id !== region.id))
                        setSelectedRegionId(null)
                      }}
                    >
                      {t('maps.regions.delete')}
                    </button>
                  )}
                  <button className="text-muted hover:text-ink" onClick={() => setSelectedRegionId(null)}>
                    {t('maps.regions.cancel')}
                  </button>
                </div>
              )
            })()}

            {selectedStamp && stampDraft && (
              <div className="flex flex-wrap items-center gap-4 rounded-lg border border-line bg-panel px-3 py-2 text-sm">
                <span className="font-medium">{t('maps.stamp.selected')}</span>
                <label className="flex items-center gap-2">
                  {t('maps.stampBrush.size')}
                  <input
                    type="range"
                    min={0.5}
                    max={2.5}
                    step={0.1}
                    value={stampDraft.scale}
                    onChange={(e) => setStampDraft({ ...stampDraft, scale: Number(e.target.value) })}
                    onPointerUp={() => void commitStampDraft()}
                    onKeyUp={() => void commitStampDraft()}
                    aria-label={t('maps.stamp.scale')}
                  />
                  <span className="w-8 text-xs text-muted">{stampDraft.scale.toFixed(1)}×</span>
                </label>
                <label className="flex items-center gap-2">
                  {t('maps.stampBrush.rotation')}
                  <input
                    type="range"
                    min={-180}
                    max={180}
                    step={1}
                    value={stampDraft.rotation}
                    onChange={(e) => setStampDraft({ ...stampDraft, rotation: Number(e.target.value) })}
                    onPointerUp={() => void commitStampDraft()}
                    onKeyUp={() => void commitStampDraft()}
                    aria-label={t('maps.stamp.rotation')}
                  />
                  <span className="w-10 text-xs text-muted">{stampDraft.rotation}°</span>
                </label>
                <button
                  className="rounded bg-raised px-3 py-1.5 text-sm text-danger"
                  onClick={() => void removeStamp(selectedStamp)}
                >
                  {t('maps.stamp.delete')}
                </button>
              </div>
            )}

            {selectedStamps.length > 1 && (
              <div className="flex flex-wrap items-center gap-4 rounded-lg border border-line bg-panel px-3 py-2 text-sm">
                <span className="font-medium">{t('maps.stamps.selectedCount', { count: selectedStamps.length })}</span>
                <span className="text-xs text-muted">{t('maps.stamps.selectedHintDelete')}</span>
                <button
                  className="rounded bg-raised px-3 py-1.5 text-sm text-danger"
                  onClick={() => void deleteSelectedStamps()}
                >
                  {t('maps.stamps.deleteSelected')}
                </button>
                <button className="rounded bg-raised px-3 py-1.5 text-sm" onClick={() => setSelectedStampIds([])}>
                  {t('maps.stamps.clearSelection')}
                </button>
              </div>
            )}

            {pendingPin && (
              <div className="rounded-lg border border-line bg-panel p-3">
                <p className="mb-2 text-sm">{t('maps.pin.choose')}</p>
                {cards.length === 0 ? (
                  <p className="text-sm text-muted">{t('maps.pin.noCards')}</p>
                ) : (
                  <>
                    <CardPicker
                      cards={pinTypeFilter ? cards.filter((c) => c.typeId === pinTypeFilter) : cards}
                      placeholder={t('maps.pin.searchPlaceholder')}
                      ariaLabel={t('maps.pin.searchAria')}
                      dataAttr="pin"
                      header={
                        <select
                          className="rounded bg-raised px-2 py-1.5 text-sm outline-none"
                          value={pinTypeFilter}
                          onChange={(e) => setPinTypeFilter(e.target.value)}
                          aria-label={t('maps.pin.typeFilter')}
                        >
                          <option value="">{t('maps.allTypes')}</option>
                          {cardTypes.map((ct) => (
                            <option key={ct.id} value={ct.id}>{ct.name}</option>
                          ))}
                        </select>
                      }
                      onPick={(picked) => { if (picked) void addPin(picked.id) }}
                    />
                  </>
                )}
                <button className="mt-2 text-sm text-muted hover:text-ink" onClick={() => setPendingPin(null)}>
                  {t('common.cancel')}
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
                  cursor: addPinMode || selectedStampAsset || scatterBrush || terrainKind || terrainEraser || measureMode ? 'crosshair' : 'grab',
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
                onPointerCancel={() => finishScatterStroke()}
                onPointerLeave={() => setHoverPoint(null)}
                onMouseDown={(e) => {
                  // Cinto e suspensórios contra o autoscroll do clique do
                  // meio (0.3.5): se o preventDefault do pointerdown não
                  // segurar o evento de mouse de compatibilidade, este
                  // aqui segura.
                  if (e.button === 1) e.preventDefault()
                }}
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
                    {t('maps.backgroundMissing')}
                  </p>
                )}

                {/* Terrenos (0.3.3): grade desenhada num canvas, abaixo dos
                    carimbos e pins, acima do pergaminho */}
                {activeMap.kind === 'drawn' && (terrainGrid || draftGrid) && (
                  <canvas
                    ref={terrainCanvasRef}
                    width={activeMap.width}
                    height={activeMap.height}
                    className="pointer-events-none absolute inset-0 z-[5] h-full w-full"
                    aria-hidden
                  />
                )}

                {/* Prévias dos pincéis seguindo o mouse (terreno e floresta/montanha). */}
                {activeMap.kind === 'drawn' && (
                  <MapBrushPreviews
                    hoverPoint={hoverPoint}
                    terrainKind={terrainKind}
                    terrainEraser={terrainEraser}
                    terrainTool={terrainTool}
                    brushPx={brushPx}
                    scatterBrush={scatterBrush}
                    scatterBrushPx={scatterBrushPx}
                    readOnly={readOnly}
                  />
                )}

                {/* Caminhos e prévia da marcação (0.3.4) */}
                {(paths.length > 0 || draftPath || markPoints.length > 0) && (
                  <svg
                    className="pointer-events-none absolute inset-0 z-[6] h-full w-full"
                    width={activeMap.width}
                    height={activeMap.height}
                    viewBox={`0 0 ${activeMap.width} ${activeMap.height}`}
                    aria-hidden
                  >
                    {paths.map((p) => (
                      <MapPathShape
                        key={p.id}
                        path={p}
                        mapWidth={activeMap.width}
                        mapHeight={activeMap.height}
                        selected={selectedPathId === p.id}
                        // Com uma ferramenta de desenho na mão (0.3.6), o
                        // caminho não rouba o clique: sem onSelect ele
                        // fica com pointerEvents "none" e o clique vai
                        // para o mapa.
                        onSelect={mapToolActive ? undefined : () => setSelectedPathId(p.id)}
                      />
                    ))}
                    {draftPath && draftPath.points.length >= 2 && (
                      <MapPathShape
                        path={{
                          id: 'draft',
                          mapId: activeMap.id,
                          style: draftPath.style,
                          width: draftPath.width,
                          points: draftPath.points,
                        }}
                        mapWidth={activeMap.width}
                        mapHeight={activeMap.height}
                        ghost
                      />
                    )}
                    {markPoints.length > 0 && activeMap.kind === 'drawn' && (
                      <g pointerEvents="none">
                        <polyline
                          points={[...markPoints, ...(hoverPoint ? [hoverPoint] : [])]
                            .map((p) => `${p.x * activeMap.width},${p.y * activeMap.height}`)
                            .join(' ')}
                          fill="none"
                          stroke="#4a3428"
                          strokeWidth={2}
                          strokeDasharray="6 4"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                        {markShape === 'rect' && markPoints.length === 1 && hoverPoint && (
                          <rect
                            x={Math.min(markPoints[0].x, hoverPoint.x) * activeMap.width}
                            y={Math.min(markPoints[0].y, hoverPoint.y) * activeMap.height}
                            width={Math.abs(hoverPoint.x - markPoints[0].x) * activeMap.width}
                            height={Math.abs(hoverPoint.y - markPoints[0].y) * activeMap.height}
                            fill="none"
                            stroke="#4a3428"
                            strokeWidth={2}
                            strokeDasharray="6 4"
                          />
                        )}
                        {markShape === 'circle' && markPoints.length === 1 && hoverPoint && (
                          <ellipse
                            cx={markPoints[0].x * activeMap.width}
                            cy={markPoints[0].y * activeMap.height}
                            rx={Math.hypot(
                              (hoverPoint.x - markPoints[0].x) * activeMap.width,
                              (hoverPoint.y - markPoints[0].y) * activeMap.height,
                            )}
                            ry={Math.hypot(
                              (hoverPoint.x - markPoints[0].x) * activeMap.width,
                              (hoverPoint.y - markPoints[0].y) * activeMap.height,
                            )}
                            fill="none"
                            stroke="#4a3428"
                            strokeWidth={2}
                            strokeDasharray="6 4"
                          />
                        )}
                        {markPoints.map((p, i) => (
                          <circle
                            key={i}
                            cx={p.x * activeMap.width}
                            cy={p.y * activeMap.height}
                            r={i === 0 ? 6 : 3.5}
                            fill={i === 0 ? '#b3541e' : '#4a3428'}
                            stroke="#fff"
                            strokeWidth={1.2}
                          />
                        ))}
                      </g>
                    )}
                  </svg>
                )}

                {/* Regiões nomeadas (0.6.39): polígono translúcido + nome */}
                {(showRegions && regions.length > 0) || (regionDraft && regionDraft.length > 0) ? (
                  <svg
                    className="absolute inset-0 z-[8] h-full w-full"
                    width={activeMap.width}
                    height={activeMap.height}
                    viewBox={`0 0 ${activeMap.width} ${activeMap.height}`}
                    aria-hidden={!showRegions}
                  >
                    {showRegions &&
                      regions.map((region) => {
                        const editing = regionEdit?.id === region.id
                        const displayPoints = editing
                          ? (regionEditDragPoints ?? regionEdit.history.present)
                          : region.points
                        const displayName = editing ? regionEdit.name : region.name
                        const displayColor = editing ? regionEdit.color : region.color
                        const pts = displayPoints.map((p) => `${p.x * activeMap.width},${p.y * activeMap.height}`).join(' ')
                        const cx = displayPoints.reduce((sum, p) => sum + p.x, 0) / displayPoints.length
                        const cy = displayPoints.reduce((sum, p) => sum + p.y, 0) / displayPoints.length
                        // 0.6.45 (pedido do laderic): ponto visual bem
                        // menor para acertar a ponta sem tapar o desenho;
                        // o alvo de clique/arrasto continua generoso,
                        // invisível, por baixo.
                        const handleR = Math.max(3.5, activeMap.width / 320)
                        const handleHitR = Math.max(15, activeMap.width / 90)
                        return (
                          <g key={region.id}>
                            <polygon
                              points={pts}
                              data-map-region={region.id}
                              data-region-card={region.cardId ?? ''}
                              fill={displayColor}
                              fillOpacity={editing || selectedRegionId === region.id ? 0.42 : 0.26}
                              stroke={displayColor}
                              strokeWidth={editing ? 4 : 3}
                              strokeDasharray={editing ? '10 6' : undefined}
                              style={{
                                pointerEvents:
                                  regionDraft === null && !fogTool && !mapToolActive && (!regionEdit || editing)
                                    ? 'auto'
                                    : 'none',
                                cursor: editing ? 'move' : 'pointer',
                                touchAction: 'none',
                              }}
                              onPointerDown={(e) => {
                                if (editing) {
                                  onRegionEditPointerDown(e, 'move')
                                  return
                                }
                                e.stopPropagation()
                                setSelectedRegionId(region.id)
                              }}
                              onPointerMove={editing ? onRegionEditPointerMove : undefined}
                              onPointerUp={editing ? onRegionEditPointerUp : undefined}
                              onDoubleClick={() => {
                                if (!readOnly && !editing) beginRegionEdit(region)
                              }}
                            />
                            <text
                              x={cx * activeMap.width}
                              y={cy * activeMap.height}
                              textAnchor="middle"
                              fontSize={Math.max(20, activeMap.width / 55)}
                              fontFamily="Georgia, serif"
                              fill="#3d2c1e"
                              stroke="#f3e9cf"
                              strokeWidth={4}
                              paintOrder="stroke"
                              style={{ pointerEvents: 'none' }}
                            >
                              {displayName}
                            </text>
                            {editing && (
                              <g>
                                {/* Bordas clicáveis: clique coloca ponto novo ali (0.6.44) */}
                                {displayPoints.map((p, i) => {
                                  const next = displayPoints[(i + 1) % displayPoints.length]
                                  return (
                                    <line
                                      key={`edge-${i}`}
                                      data-region-edge={i}
                                      x1={p.x * activeMap.width}
                                      y1={p.y * activeMap.height}
                                      x2={next.x * activeMap.width}
                                      y2={next.y * activeMap.height}
                                      stroke="transparent"
                                      strokeWidth={handleHitR * 1.4}
                                      style={{ pointerEvents: 'stroke', cursor: 'copy', touchAction: 'none' }}
                                      onPointerDown={(e) => onRegionEdgePointerDown(e, i)}
                                    />
                                  )
                                })}
                                {/* Alça central: arrastar realoca a zona inteira.
                                    Alvo invisível generoso + visual pequeno. */}
                                <g
                                  data-region-move-handle
                                  style={{ pointerEvents: 'auto', cursor: 'move', touchAction: 'none' }}
                                  onPointerDown={(e) => onRegionEditPointerDown(e, 'move')}
                                  onPointerMove={onRegionEditPointerMove}
                                  onPointerUp={onRegionEditPointerUp}
                                >
                                  <title>{t('maps.regions.editing')}</title>
                                  <circle cx={cx * activeMap.width} cy={cy * activeMap.height} r={handleHitR} fill="transparent" />
                                  <circle
                                    data-region-move-visual
                                    cx={cx * activeMap.width}
                                    cy={cy * activeMap.height}
                                    r={handleR * 1.3}
                                    fill="#fff7e0"
                                    stroke={displayColor}
                                    strokeWidth={2}
                                    style={{ pointerEvents: 'none' }}
                                  />
                                </g>
                                {/* Alças dos vértices: arrastar diminui/aumenta */}
                                {displayPoints.map((p, i) => {
                                  const highlighted =
                                    regionEdit.selectedPoint === i || regionEditHoverPoint === i
                                  return (
                                    <g
                                      key={`point-${i}`}
                                      data-region-point={i}
                                      style={{ pointerEvents: 'auto', cursor: 'grab', touchAction: 'none' }}
                                      onPointerDown={(e) => onRegionEditPointerDown(e, 'vertex', i)}
                                      onPointerMove={onRegionEditPointerMove}
                                      onPointerUp={onRegionEditPointerUp}
                                      onPointerEnter={() => setRegionEditHoverPoint(i)}
                                      onPointerLeave={() =>
                                        setRegionEditHoverPoint((prev) => (prev === i ? null : prev))
                                      }
                                    >
                                      <title>{t('maps.regions.pointHint')}</title>
                                      {/* Alvo invisível: pegar a ponta continua fácil */}
                                      <circle
                                        data-region-point-hit={i}
                                        cx={p.x * activeMap.width}
                                        cy={p.y * activeMap.height}
                                        r={handleHitR}
                                        fill="transparent"
                                      />
                                      {/* Ponto visual pequeno e preciso */}
                                      <circle
                                        data-region-point-visual={i}
                                        cx={p.x * activeMap.width}
                                        cy={p.y * activeMap.height}
                                        r={highlighted ? handleR * 1.55 : handleR}
                                        fill={highlighted ? displayColor : '#fff7e0'}
                                        stroke={displayColor}
                                        strokeWidth={1.8}
                                        style={{ pointerEvents: 'none' }}
                                      />
                                    </g>
                                  )
                                })}
                              </g>
                            )}
                          </g>
                        )
                      })}
                    {regionDraft && regionDraft.length > 0 && (
                      <g pointerEvents="none">
                        <polyline
                          points={regionDraft.map((p) => `${p.x * activeMap.width},${p.y * activeMap.height}`).join(' ')}
                          fill={regionColor}
                          fillOpacity={0.2}
                          stroke={regionColor}
                          strokeWidth={3}
                          strokeDasharray="8 5"
                        />
                        {regionDraft.map((p, i) => (
                          <circle key={i} cx={p.x * activeMap.width} cy={p.y * activeMap.height} r={4.5} fill={regionColor} stroke="#fff" strokeWidth={1.5} />
                        ))}
                      </g>
                    )}
                  </svg>
                ) : null}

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
                      className={`absolute touch-none select-none ${selectedStampIds.includes(stamp.id) ? 'z-20 outline-2 outline-accent' : 'z-10'}`}
                      style={{
                        left: `${pos.x * 100}%`,
                        top: `${pos.y * 100}%`,
                        width: 120,
                        height: 120,
                        transform: `translate(-50%, -50%) rotate(${rotation}deg) scale(${stamp.flip ? -scale : scale}, ${scale})`,
                        cursor: 'grab',
                      }}
                      onPointerDown={(e) => onStampPointerDown(e, stamp)}
                      onPointerMove={(e) => onStampPointerMove(e, stamp)}
                      onPointerUp={(e) => void onStampPointerUp(e, stamp)}
                    />
                  )
                })}

                {/* Prévia fantasma do carimbo (0.3.4): segue o cursor no tamanho
                    e na rotação configurados, para ver o tamanho certinho antes
                    de colocar. */}
                {activeMap.kind === 'drawn' && selectedStampAsset && hoverPoint && (
                  <img
                    src={stampUrl(selectedStampAsset)}
                    alt=""
                    draggable={false}
                    data-ghost="true"
                    className="pointer-events-none absolute z-[15] select-none opacity-50"
                    style={{
                      left: `${hoverPoint.x * 100}%`,
                      top: `${hoverPoint.y * 100}%`,
                      width: 120,
                      height: 120,
                      transform: `translate(-50%, -50%) rotate(${stampBrushRotation}deg) scale(${stampBrushScale}, ${stampBrushScale})`,
                    }}
                  />
                )}

                {/* Retângulo de seleção de carimbos (Shift+arrastar, 0.6.20) */}
                {selectRect && (
                  <div
                    className="pointer-events-none absolute z-40 border-2 border-dashed border-accent bg-accent/10"
                    style={{
                      left: `${Math.min(selectRect.a.x, selectRect.b.x) * 100}%`,
                      top: `${Math.min(selectRect.a.y, selectRect.b.y) * 100}%`,
                      width: `${Math.abs(selectRect.b.x - selectRect.a.x) * 100}%`,
                      height: `${Math.abs(selectRect.b.y - selectRect.a.y) * 100}%`,
                    }}
                  />
                )}

                {/* Pins */}
                {pins.map((pin) => {
                  const card = cardById.get(pin.cardId)
                  if (!card) return null
                  const pos = pinPos(pin)
                  const selected = selectedPinId === pin.id
                  // Capa do card dentro do círculo (0.3.3); sem capa (ou
                  // capa de vídeo), a letra inicial, como antes.
                  const cover = card.coverMediaId ? mediaById.get(card.coverMediaId) : undefined
                  const coverImage = cover && cover.type !== 'video' ? cover : undefined
                  const baseImage = coverImage ? null : cardBaseImagePath(cardTypes.find((ty) => ty.id === card.typeId))
                  return (
                    <div
                      key={pin.id}
                      className="absolute z-30 touch-none"
                      style={{ left: `${pos.x * 100}%`, top: `${pos.y * 100}%`, transform: 'translate(-50%, -50%)' }}
                    >
                      <button
                        className={`flex h-8 w-8 items-center justify-center overflow-hidden rounded-full border-2 font-serif text-sm font-bold shadow ${
                          selected ? 'border-white bg-accent text-accent-ink' : 'border-white bg-[#b3541e] text-white'
                        }`}
                        title={card.title}
                        aria-label={t('maps.pin.menuAria', { title: card.title })}
                        onPointerDown={(e) => onPinPointerDown(e, pin)}
                        onPointerMove={(e) => onPinPointerMove(e, pin)}
                        onPointerUp={(e) => void onPinPointerUp(e, pin)}
                        onContextMenu={(e) => {
                          e.preventDefault()
                          void removePin(pin)
                        }}
                      >
                        {coverImage ? (
                          <img src={mediaUrl(coverImage.filePath)} alt="" className="h-full w-full object-cover" style={coverStyleOf(card.properties)} draggable={false} data-card-cover />
                        ) : baseImage ? (
                          <img src={baseImage} alt="" data-card-base-image className="h-full w-full object-cover" draggable={false} />
                        ) : (
                          card.title.trim().charAt(0).toUpperCase() || '?'
                        )}
                      </button>
                    </div>
                  )
                })}
                {/* Névoa (0.6.39): acima de pins e carimbos — no modo
                    jogador esconde de verdade o que está embaixo. */}
                {fog && fogHiddenCount(fog) > 0 && (
                  <canvas
                    ref={fogCanvasRef}
                    width={activeMap.width}
                    height={activeMap.height}
                    className="pointer-events-none absolute inset-0 z-[35] h-full w-full"
                    data-fog
                    aria-hidden
                  />
                )}
                {/* Régua (0.6.47): linha da rota com a distância escrita,
                    acima da névoa — no modo jogador medir pode. */}
                {effectiveScale && measurePoints.length > 0 && (
                  <svg
                    className="pointer-events-none absolute inset-0 z-[36] h-full w-full"
                    width={activeMap.width}
                    height={activeMap.height}
                    viewBox={`0 0 ${activeMap.width} ${activeMap.height}`}
                    data-measure-line
                    aria-hidden
                  >
                    <polyline
                      points={[...measurePoints, ...(measureMode && hoverPoint ? [hoverPoint] : [])]
                        .map((p) => `${p.x * activeMap.width},${p.y * activeMap.height}`)
                        .join(' ')}
                      fill="none"
                      stroke="#8a3b12"
                      strokeWidth={Math.max(2.5, activeMap.width / 420)}
                      strokeDasharray={measureMode === 'calibrate' ? '10 6' : undefined}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    {measurePoints.map((p, i) => (
                      <circle
                        key={i}
                        cx={p.x * activeMap.width}
                        cy={p.y * activeMap.height}
                        r={Math.max(4, activeMap.width / 260)}
                        fill="#fff7e0"
                        stroke="#8a3b12"
                        strokeWidth={2}
                      />
                    ))}
                    {measurePoints.length >= 2 && (
                      <text
                        x={measurePoints[measurePoints.length - 1].x * activeMap.width}
                        y={measurePoints[measurePoints.length - 1].y * activeMap.height - Math.max(12, activeMap.width / 90)}
                        textAnchor="middle"
                        fontSize={Math.max(18, activeMap.width / 52)}
                        fontFamily="Georgia, serif"
                        fontWeight="bold"
                        fill="#5c2a0e"
                        stroke="#f7ecd2"
                        strokeWidth={5}
                        paintOrder="stroke"
                        data-measure-label
                      >
                        {formatDistance(
                          measureDistance(measurePoints, effectiveScale, activeMap.height / activeMap.width),
                          effectiveScale,
                          locale,
                        )}
                      </text>
                    )}
                  </svg>
                )}
              </div>
              {effectiveScale && (() => {
                const bar = niceScaleBar(effectiveScale.widthValue, activeMap.width * zoom)
                if (!(bar.px > 0)) return null
                return (
                  <div
                    className="pointer-events-none absolute bottom-2 right-3 z-40 rounded bg-panel/85 px-2 py-1 text-center text-xs font-medium text-ink shadow"
                    data-scale-bar
                    aria-hidden
                  >
                    <div
                      className="mx-auto border-b-4 border-l-2 border-r-2 border-ink"
                      style={{ width: bar.px, height: 6 }}
                      data-scale-bar-segment
                    />
                    <span data-scale-bar-label>{formatDistance(bar.value, effectiveScale, locale)}</span>
                  </div>
                )
              })()}
              <p className="pointer-events-none absolute bottom-2 left-3 z-40 text-xs text-muted">
                {t('maps.footer')}
                {activeMap.kind === 'drawn' ? t('maps.footer.drawn') : t('maps.footer.image')}
              </p>
            </div>
          </>
        )}
      </section>

      {/* Menu do pin (0.3.3): 1 clique no pin mostra as opções. */}
      {pinMenu &&
        (() => {
          const pin = pins.find((p) => p.id === pinMenu.pinId)
          const card = pin ? cardById.get(pin.cardId) : undefined
          if (!pin || !card) return null
          return (
            <div className="fixed inset-0 z-50" onClick={() => setPinMenu(null)}>
              <div
                className="absolute flex w-52 flex-col gap-1 rounded-lg border border-line bg-panel p-2 shadow-lg"
                style={{
                  left: Math.min(pinMenu.x, window.innerWidth - 220),
                  top: Math.min(pinMenu.y, window.innerHeight - 170),
                }}
                onClick={(e) => e.stopPropagation()}
              >
                <p className="truncate px-2 py-1 text-sm font-medium">{card.title}</p>
                <button
                  className="rounded px-2 py-1.5 text-left text-sm hover:bg-raised"
                  onClick={() => {
                    setPinMenu(null)
                    onOpenCard(card.id)
                  }}
                >
                  {t('maps.pin.openCard')}
                </button>
                {!readOnly && (
                  <button
                    className="rounded px-2 py-1.5 text-left text-sm font-medium hover:bg-raised"
                    data-pin-create-zone
                    onClick={() => startRegionForCard(card.id)}
                  >
                    {t('maps.regions.fromPin')}
                  </button>
                )}
                {pin.targetMapId && maps.some((m) => m.id === pin.targetMapId) && (
                  <button
                    className="rounded px-2 py-1.5 text-left text-sm font-medium hover:bg-raised"
                    onClick={() => openNestedMap(pin)}
                  >
                    {t('maps.nested.open')}: {maps.find((m) => m.id === pin.targetMapId)?.name}
                  </button>
                )}
                {!readOnly && (
                  <label className="flex flex-col gap-1 px-2 py-1 text-xs text-muted">
                    {t('maps.nested.link')}
                    <select
                      className="rounded bg-raised px-2 py-1.5 text-sm text-ink outline-none"
                      value={pin.targetMapId ?? ''}
                      aria-label={t('maps.nested.link')}
                      onChange={async (e) => {
                        try {
                          const updated = await safeCall(t('maps.pin.moveError'), () =>
                            window.atlas.maps.setPinTarget(pin.id, e.target.value || null),
                          )
                          setPins((prev) => prev.map((p) => (p.id === updated.id ? updated : p)))
                        } catch {
                          // toast já mostrado
                        }
                      }}
                    >
                      <option value="">{t('maps.nested.none')}</option>
                      {maps
                        .filter((m) => m.id !== activeMapId)
                        .map((m) => (
                          <option key={m.id} value={m.id}>{m.name}</option>
                        ))}
                    </select>
                    <span>{t('maps.nested.hint')}</span>
                  </label>
                )}
                {!readOnly && (
                <button
                  className="rounded px-2 py-1.5 text-left text-sm text-danger hover:bg-raised"
                  onClick={() => void deletePin(pin)}
                >
                  {t('maps.pin.delete')}
                </button>
                )}
                <button
                  className="rounded px-2 py-1.5 text-left text-sm text-muted hover:bg-raised"
                  onClick={() => setPinMenu(null)}
                >
                  {t('maps.pin.keep')}
                </button>
              </div>
            </div>
          )
        })()}
    </div>
  )
}
