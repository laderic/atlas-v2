import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { MapFog, MapPath, MapPin, MapRegion, MapScale, MapScaleUnit, MapStamp, PathStyle, TerrainGrid, TerrainKind, TerrainPoint, WorldMap } from '@atlas/core'
import {
  PATH_STYLES,
  TERRAIN_KINDS,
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
  pathStyleMeta,
  resolveAreaTerrainCode,
  resolveMapPointerDownAction,
  serializeGrid,
  stampBrushPlacement,
  stampCategoryLabel,
  stampsInSelectionRect,
  toggleStampSelection,
  terrainLabel,
  terrainCodeForKind,
  paintFog,
  fogHiddenCount,
  calibrateMapWidth,
  convertMapScaleUnit,
  formatDistance,
  formatTravelTime,
  mapScaleUnitLabel,
  measureDistance,
  niceScaleBar,
  normalizeMapScale,
  travelTimes,
  addDraftPoint,
  undoDraftPoint,
  redoDraftPoint,
  startRegionEdit,
  applyRegionEdit,
  undoRegionEdit,
  redoRegionEdit,
  moveRegionPoint,
  insertRegionPoint,
  removeRegionPoint,
  translateRegionPoints,
  type RegionEditHistory,
  matchesCardQuery,
} from '@atlas/core/browser'
import { MAP_STAMP_CATEGORIES, stampUrl } from '../lib/mapStamps'
import { drawMapPath, pathSvgD } from '../lib/mapPathsCanvas'
import { mediaUrl } from '../lib/media'
import { safeCall } from '../lib/safeApi'
import { drawTerrainGrid } from '../lib/terrainGridCanvas'
import { useLocale, useT } from '../store/locale'
import { useUi } from '../store/ui'
import { useWorkspace } from '../store/workspace'
import { usePlayerMode } from '../store/player'
import { ImportByLink } from './ImportByLink'
import { LoadingState } from './LoadingState'
import { useConfirm } from './ConfirmDialog'
import { ColorField, Tabs } from './Fields'

/** Uma ação desfeita pelo Ctrl+Z do mapa (0.3.4/0.6.20): terreno, caminho
 * criado/apagado e carimbos colocados, movidos/ajustados ou apagados —
 * tudo na MESMA pilha, na ordem em que aconteceu. */
type MapUndoAction =
  | { kind: 'terrain'; grid: TerrainGrid }
  | { kind: 'path-add'; path: MapPath }
  | { kind: 'path-remove'; path: MapPath }
  | { kind: 'stamp-add'; stamps: MapStamp[] }
  | { kind: 'stamp-remove'; stamps: MapStamp[] }
  | { kind: 'stamp-update'; stamp: MapStamp }

/** Forma da marcação de terreno (0.3.4). */
type MarkShape = 'polygon' | 'rect' | 'circle'

/**
 * Traço de um caminho no SVG do mapa (0.3.4): o mesmo estilo do PNG —
 * trilha pontilhada de tinta, estrada com o meio claro, rio azul suave.
 */
function MapPathShape({
  path,
  mapWidth,
  mapHeight,
  selected,
  ghost,
  onSelect,
}: {
  path: MapPath
  mapWidth: number
  mapHeight: number
  selected?: boolean
  ghost?: boolean
  onSelect?: () => void
}) {
  const d = pathSvgD(path, mapWidth, mapHeight)
  const meta = pathStyleMeta(path.style)
  const w = path.width
  const selectProps = onSelect
    ? {
        pointerEvents: 'stroke' as const,
        onPointerDown: (e: React.PointerEvent) => {
          // Só o botão esquerdo seleciona o caminho: o botão do meio
          // deixa o evento subir até o mapa, para mover o mapa (0.3.5).
          if (e.button !== 0) return
          e.stopPropagation()
          onSelect()
        },
      }
    : { pointerEvents: 'none' as const }
  return (
    <g opacity={ghost ? 0.6 : 1}>
      {selected && (
        <path d={d} fill="none" stroke="#b3541e" strokeWidth={w + 5} strokeLinecap="round" strokeLinejoin="round" opacity={0.45} />
      )}
      {meta.id === 'estrada' ? (
        <>
          <path d={d} fill="none" stroke={meta.color} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" {...selectProps} />
          {meta.innerColor && meta.innerRatio && (
            <path d={d} fill="none" stroke={meta.innerColor} strokeWidth={w * meta.innerRatio} strokeLinecap="round" strokeLinejoin="round" pointerEvents="none" />
          )}
        </>
      ) : (
        <path
          d={d}
          fill="none"
          stroke={meta.color}
          strokeWidth={w}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray={meta.dash ? `${w * meta.dash[0]} ${w * meta.dash[1]}` : undefined}
          opacity={meta.alpha ?? 1}
          {...selectProps}
        />
      )}
    </g>
  )
}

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
  const [pinSearch, setPinSearch] = useState('')
  const [pinTypeFilter, setPinTypeFilter] = useState('')
  const [selectedStampAsset, setSelectedStampAsset] = useState<string | null>(null)
  const [stampCategory, setStampCategory] = useState(MAP_STAMP_CATEGORIES[0]?.id ?? '')
  const [selectedPinId, setSelectedPinId] = useState<string | null>(null)
  // Carimbos selecionados (0.6.20): um clique seleciona um; Shift+clique
  // soma/tira da seleção e Shift+arrastar no fundo seleciona vários de
  // uma vez, para apagar juntos (Delete) com um Ctrl+Z trazendo todos.
  const [selectedStampIds, setSelectedStampIds] = useState<string[]>([])
  // Retângulo de seleção em andamento (Shift+arrastar), em coords do mapa.
  const [selectRect, setSelectRect] = useState<{ a: TerrainPoint; b: TerrainPoint } | null>(null)
  const selectDragRef = useRef<{ a: TerrainPoint } | null>(null)
  // Menu do pin (0.3.3): 1 clique mostra "Abrir card" / "Apagar pin";
  // 2 cliques abrem o card direto, sem passar pelo menu.
  const [pinMenu, setPinMenu] = useState<{ pinId: string; x: number; y: number } | null>(null)
  const pinClickRef = useRef<{ pinId: string; time: number; timer: ReturnType<typeof setTimeout> | null } | null>(null)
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
  const [scaleDraft, setScaleDraft] = useState({ width: '', unitName: '', walk: '', horse: '', boat: '' })
  const [measureMode, setMeasureMode] = useState<'ruler' | 'calibrate' | null>(null)
  const [measurePoints, setMeasurePoints] = useState<{ x: number; y: number }[]>([])
  const [calibrateKnown, setCalibrateKnown] = useState('')
  /** Uma ferramenta de desenho está na mão (0.3.6): pins, carimbos e
      caminhos não podem roubar o clique — o clique vai para o mapa. */
  const mapToolActive =
    pathStyle !== null ||
    selectedStampAsset !== null ||
    terrainKind !== null ||
    terrainEraser ||
    terrainTool === 'bucket' ||
    terrainTool === 'mark' ||
    measureMode !== null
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
  const [regionEdit, setRegionEdit] = useState<{
    id: string
    name: string
    color: string
    cardId: string
    original: MapRegion
    history: RegionEditHistory
    selectedPoint: number | null
  } | null>(null)
  const [regionEditDragPoints, setRegionEditDragPoints] = useState<{ x: number; y: number }[] | null>(null)
  // Ponto sob o mouse na edição (0.6.45): destaca só um pouquinho.
  const [regionEditHoverPoint, setRegionEditHoverPoint] = useState<number | null>(null)
  const regionEditDragRef = useRef<{
    kind: 'vertex' | 'move'
    index: number
    start: { x: number; y: number }
    startPoints: { x: number; y: number }[]
    moved: boolean
  } | null>(null)
  const [fog, setFog] = useState<MapFog | null>(null)
  const [fogTool, setFogTool] = useState<'paint' | 'erase' | null>(null)
  const [fogBrush, setFogBrush] = useState(0.09)
  const fogDraftRef = useRef<MapFog | null>(null)
  const fogCanvasRef = useRef<HTMLCanvasElement>(null)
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
      if (query && !matchesCardQuery(card, query)) return false
      if (pinTypeFilter && card.typeId !== pinTypeFilter) return false
      return true
    })
  }, [cards, pinSearch, pinTypeFilter])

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

  // --- Escala customizável, régua e tempo de viagem (0.6.47) ---
  // Os campos são texto (dá para digitar "12,5"); a escala que vale
  // para medir sai do rascunho na hora — mudou o tamanho, a régua e
  // os tempos recalculam sem esperar salvar. Salva ao sair do campo.
  const parseScaleNumber = (text: string, fallback: number): number => {
    const n = Number(text.replace(',', '.'))
    return Number.isFinite(n) && n > 0 ? n : fallback
  }
  const syncScaleDraft = useCallback((scale: MapScale) => {
    setScaleDraft({
      width: String(scale.widthValue),
      unitName: scale.unitName,
      walk: String(scale.walkPerDay),
      horse: String(scale.horsePerDay),
      boat: String(scale.boatCartPerDay),
    })
  }, [])
  useEffect(() => {
    if (mapScale) syncScaleDraft(mapScale)
    // Só ao trocar de mapa (ou carregar): salvar não pode reescrever
    // o campo enquanto o usuário digita o próximo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapScale?.mapId])
  const effectiveScale: MapScale | null = mapScale
    ? normalizeMapScale(mapScale.mapId, {
        ...mapScale,
        widthValue: parseScaleNumber(scaleDraft.width, mapScale.widthValue),
        unitName: scaleDraft.unitName,
        walkPerDay: parseScaleNumber(scaleDraft.walk, mapScale.walkPerDay),
        horsePerDay: parseScaleNumber(scaleDraft.horse, mapScale.horsePerDay),
        boatCartPerDay: parseScaleNumber(scaleDraft.boat, mapScale.boatCartPerDay),
      })
    : null
  const persistScale = async (next: MapScale) => {
    try {
      const saved = await safeCall(t('maps.scale.saveError'), () => window.atlas.maps.saveScale(next))
      setMapScale(saved)
    } catch {
      // Toast já mostrado; volta ao que estava salvo.
      if (mapScale) syncScaleDraft(mapScale)
    }
  }
  const commitScaleDraft = () => {
    if (readOnly || !mapScale || !effectiveScale) return
    const changed =
      effectiveScale.widthValue !== mapScale.widthValue ||
      effectiveScale.unitName !== mapScale.unitName ||
      effectiveScale.walkPerDay !== mapScale.walkPerDay ||
      effectiveScale.horsePerDay !== mapScale.horsePerDay ||
      effectiveScale.boatCartPerDay !== mapScale.boatCartPerDay
    if (changed) void persistScale(effectiveScale)
    else syncScaleDraft(mapScale)
  }
  const changeScaleUnit = (unit: MapScaleUnit) => {
    if (readOnly || !effectiveScale) return
    // Entre unidades conhecidas converte (o mapa continua do mesmo
    // tamanho de verdade); unidade própria mantém os números.
    const converted = convertMapScaleUnit(effectiveScale, unit)
    setMapScale(converted)
    syncScaleDraft(converted)
    void persistScale(converted)
  }
  const clearOtherToolsForMeasure = () => {
    setRegionDraft(null)
    setRegionUndone([])
    setFogTool(null)
    setTerrainKind(null)
    setTerrainEraser(false)
    setPathStyle(null)
    setSelectedStampAsset(null)
    setAddPinMode(false)
    setPendingPin(null)
  }
  const toggleRuler = () => {
    if (measureMode === 'ruler') {
      setMeasureMode(null)
      setMeasurePoints([])
      return
    }
    clearOtherToolsForMeasure()
    setMeasureMode('ruler')
  }
  const toggleCalibrate = () => {
    if (measureMode === 'calibrate') {
      setMeasureMode(null)
      setMeasurePoints([])
      return
    }
    clearOtherToolsForMeasure()
    setMeasurePoints([])
    setCalibrateKnown('')
    setMeasureMode('calibrate')
  }
  const applyCalibration = () => {
    if (readOnly || !activeMap || !effectiveScale || measurePoints.length !== 2) return
    const known = Number(calibrateKnown.replace(',', '.'))
    if (!Number.isFinite(known) || known <= 0) return
    try {
      const widthValue =
        Math.round(calibrateMapWidth(measurePoints[0], measurePoints[1], known, activeMap.height / activeMap.width) * 100) / 100
      const next = { ...effectiveScale, widthValue }
      setMapScale(next)
      syncScaleDraft(next)
      void persistScale(next)
      // Fica na régua com os mesmos pontos: a distância mostra o
      // trecho conhecido, conferindo a calibração na hora.
      setMeasureMode('ruler')
    } catch {
      // Pontos iguais: o botão nem devia estar valendo; ignora.
    }
  }
  // Outra ferramenta na mão desliga a régua/calibrar (e vice-versa,
  // pelo clearOtherToolsForMeasure) — um clique, uma ferramenta.
  useEffect(() => {
    if (measureMode && (pathStyle || selectedStampAsset || terrainKind || terrainEraser || addPinMode || regionDraft !== null || fogTool)) {
      setMeasureMode(null)
      setMeasurePoints([])
    }
  }, [measureMode, pathStyle, selectedStampAsset, terrainKind, terrainEraser, addPinMode, regionDraft, fogTool])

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
    if (activeMap && (selectedStampAsset || terrainTool === 'mark' || terrainKind || terrainEraser || measureMode)) {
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
      setPinSearch('')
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

  // Desenho por pontos (0.6.41): enquanto a região ou a marcação está
  // aberta, Ctrl+Z volta o último ponto (um por vez) e Ctrl+Y /
  // Ctrl+Shift+Z refaz — sem sair do desenho e sem desfazer o mapa.
  const undoRegionPoint = () => {
    if (regionDraft === null) return
    const next = undoDraftPoint({ points: regionDraft, undone: regionUndone })
    setRegionDraft(next.points)
    setRegionUndone(next.undone)
  }
  // Zona a partir do pin (0.6.42, pedido do laderic): clicar no pin
  // de um card e criar a zona dele — o desenho de região já entra
  // ligado àquele card, com nome e cor do tipo pré-preenchidos.
  const startRegionForCard = (cardId: string) => {
    const card = cardById.get(cardId)
    if (!card) return
    const typeColor = cardTypes.find((ty) => ty.id === card.typeId)?.color
    setRegionDraft([])
    setRegionUndone([])
    setRegionName(card.title)
    setRegionCardId(card.id)
    if (typeColor && /^#[0-9a-fA-F]{6}$/.test(typeColor)) setRegionColor(typeColor)
    setShowRegions(true)
    setFogTool(null)
    setTerrainKind(null)
    setTerrainEraser(false)
    setPathStyle(null)
    setSelectedStampAsset(null)
    setAddPinMode(false)
    setPinMenu(null)
  }
  const redoRegionPoint = () => {
    if (regionDraft === null) return
    const next = redoDraftPoint({ points: regionDraft, undone: regionUndone })
    setRegionDraft(next.points)
    setRegionUndone(next.undone)
  }

  // --- Editar zona pronta (0.6.44) ---
  const beginRegionEdit = (region: MapRegion) => {
    if (readOnly) return
    setRegionDraft(null)
    setRegionUndone([])
    setFogTool(null)
    setTerrainKind(null)
    setTerrainEraser(false)
    setPathStyle(null)
    setSelectedStampAsset(null)
    setAddPinMode(false)
    setPinMenu(null)
    setShowRegions(true)
    setSelectedRegionId(region.id)
    setRegionEdit({
      id: region.id,
      name: region.name,
      color: region.color,
      cardId: region.cardId ?? '',
      original: region,
      history: startRegionEdit(region.points),
      selectedPoint: null,
    })
    setRegionEditDragPoints(null)
    setRegionEditHoverPoint(null)
    regionEditDragRef.current = null
  }

  const saveRegionPatch = async (id: string, patch: { name?: string; color?: string; points?: { x: number; y: number }[]; cardId?: string | null }) => {
    try {
      const updated = await safeCall(t('maps.pin.addError'), () => window.atlas.maps.updateRegion(id, patch))
      setRegions((prev) => prev.map((r) => (r.id === updated.id ? updated : r)))
      return updated
    } catch {
      return null
    }
  }

  /** Ajuste fechado na edição: entra no histórico e salva ao soltar. */
  const applyRegionEditPoints = (points: { x: number; y: number }[], selectedPoint?: number | null) => {
    if (!regionEdit) return
    const history = applyRegionEdit(regionEdit.history, points)
    setRegionEdit({
      ...regionEdit,
      history,
      selectedPoint: selectedPoint !== undefined ? selectedPoint : regionEdit.selectedPoint,
    })
    if (history !== regionEdit.history) void saveRegionPatch(regionEdit.id, { points: history.present })
  }

  const undoRegionEditStep = () => {
    if (!regionEdit || regionEdit.history.past.length === 0) return
    const history = undoRegionEdit(regionEdit.history)
    setRegionEdit({ ...regionEdit, history, selectedPoint: null })
    void saveRegionPatch(regionEdit.id, { points: history.present })
  }

  const redoRegionEditStep = () => {
    if (!regionEdit || regionEdit.history.future.length === 0) return
    const history = redoRegionEdit(regionEdit.history)
    setRegionEdit({ ...regionEdit, history, selectedPoint: null })
    void saveRegionPatch(regionEdit.id, { points: history.present })
  }

  const deleteRegionEditPoint = () => {
    if (!regionEdit || regionEdit.selectedPoint === null) return
    const points = removeRegionPoint(regionEdit.history.present, regionEdit.selectedPoint)
    if (points === regionEdit.history.present) return
    applyRegionEditPoints(points, null)
  }

  /** Esc/cancelar: volta a zona ao que era quando a edição abriu. */
  const cancelRegionEdit = () => {
    if (!regionEdit) return
    const original = regionEdit.original
    setRegionEdit(null)
    setRegionEditDragPoints(null)
    setRegionEditHoverPoint(null)
    regionEditDragRef.current = null
    void saveRegionPatch(original.id, {
      name: original.name,
      color: original.color,
      points: original.points,
      cardId: original.cardId,
    })
  }

  const finishRegionEdit = () => {
    if (!regionEdit) return
    const name = regionEdit.name.trim() || regionEdit.original.name
    void saveRegionPatch(regionEdit.id, {
      name,
      color: regionEdit.color,
      points: regionEdit.history.present,
      cardId: regionEdit.cardId || null,
    })
    setRegionEdit(null)
    setRegionEditDragPoints(null)
    setRegionEditHoverPoint(null)
    regionEditDragRef.current = null
  }

  /** Começa arrastar um vértice (diminuir/aumentar) ou a zona inteira (realocar). */
  const onRegionEditPointerDown = (e: React.PointerEvent, kind: 'vertex' | 'move', index = -1) => {
    if (e.button !== 0 || !regionEdit || readOnly) return
    const point = pointFromEvent(e)
    if (!point) return
    e.stopPropagation()
    e.preventDefault()
    regionEditDragRef.current = {
      kind,
      index,
      start: point,
      startPoints: regionEdit.history.present,
      moved: false,
    }
    if (kind === 'vertex') setRegionEdit({ ...regionEdit, selectedPoint: index })
    ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
  }

  const onRegionEditPointerMove = (e: React.PointerEvent) => {
    const drag = regionEditDragRef.current
    if (!drag || !activeMap) return
    const point = pointFromEvent(e)
    if (!point) return
    const distPx = Math.hypot((point.x - drag.start.x) * activeMap.width, (point.y - drag.start.y) * activeMap.height)
    if (distPx > 3) drag.moved = true
    if (!drag.moved) return
    setRegionEditDragPoints(
      drag.kind === 'vertex'
        ? moveRegionPoint(drag.startPoints, drag.index, point)
        : translateRegionPoints(drag.startPoints, point.x - drag.start.x, point.y - drag.start.y),
    )
  }

  const onRegionEditPointerUp = () => {
    const drag = regionEditDragRef.current
    regionEditDragRef.current = null
    const points = regionEditDragPoints
    setRegionEditDragPoints(null)
    if (!drag || !drag.moved || !points) return
    applyRegionEditPoints(points, drag.kind === 'vertex' ? drag.index : undefined)
  }

  /** Clique numa borda: coloca um ponto novo ali, já selecionado. */
  const onRegionEdgePointerDown = (e: React.PointerEvent, edgeIndex: number) => {
    if (e.button !== 0 || !regionEdit || readOnly) return
    const point = pointFromEvent(e)
    if (!point) return
    e.stopPropagation()
    e.preventDefault()
    applyRegionEditPoints(insertRegionPoint(regionEdit.history.present, edgeIndex, point), edgeIndex + 1)
  }
  const undoMarkPoint = () => {
    const next = undoDraftPoint({ points: markPoints, undone: markUndone })
    setMarkPoints(next.points)
    setMarkUndone(next.undone)
  }
  const redoMarkPoint = () => {
    const next = redoDraftPoint({ points: markPoints, undone: markUndone })
    setMarkPoints(next.points)
    setMarkUndone(next.undone)
  }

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

  // --- Pins ---
  const addPin = async (cardId: string) => {
    if (!activeMap || !pendingPin) return
    try {
      const pin = await safeCall(t('maps.pin.addError'), () =>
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
    if (!(await askConfirm({ title: t('common.delete'), message: t('maps.pin.removeConfirm', { title: card?.title ?? 'card' }), confirmLabel: t('common.delete') }))) return
    try {
      await safeCall(t('maps.pin.removeError'), () => window.atlas.maps.removePin(pin.id))
      setPins((prev) => prev.filter((p) => p.id !== pin.id))
      setSelectedPinId(null)
    } catch {
      // O safeCall já mostrou o toast de erro.
    }
  }

  /**
   * Apaga o pin sem confirmar de novo (0.3.3): o menu do pin já é a
   * confirmação — o usuário escolheu "Apagar pin" ali. Usado pelo menu;
   * o clique direito continua com a confirmação do `removePin`.
   */
  const deletePin = async (pin: MapPin) => {
    try {
      await safeCall(t('maps.pin.removeError'), () => window.atlas.maps.removePin(pin.id))
      setPins((prev) => prev.filter((p) => p.id !== pin.id))
      setSelectedPinId(null)
      setPinMenu(null)
    } catch {
      // O safeCall já mostrou o toast de erro.
    }
  }

  const pinDrag = useRef<{ id: string; startX: number; startY: number; origX: number; origY: number; moved: boolean } | null>(null)

  const onPinPointerDown = (e: React.PointerEvent, pin: MapPin) => {
    if (e.button !== 0) return
    // Com uma ferramenta de desenho na mão (0.3.6), o clique vai para o
    // mapa — não abre o menu do pin nem arrasta o pin: a ferramenta age.
    if (mapToolActive || regionDraft !== null || regionEdit !== null || fogTool) return
    e.stopPropagation()
    setPinMenu(null)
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
      // 1 clique mostra o menu (Abrir card / Apagar pin); 2 cliques abrem
      // o card direto. O menu só abre depois de 250 ms: se o segundo
      // clique chegar antes, é duplo clique e o menu nem aparece.
      // Arrastar (moved) nunca abre o menu — só move o pin.
      const now = Date.now()
      const last = pinClickRef.current
      if (last && last.pinId === pin.id && now - last.time < 500) {
        if (last.timer) clearTimeout(last.timer)
        pinClickRef.current = null
        setPinMenu(null)
        setSelectedPinId(pin.id)
        setSelectedStampIds([])
        // Pin com mapa aninhado (0.6.39): 2 cliques entram no mapa.
        if (pin.targetMapId) openNestedMap(pin)
        else onOpenCard(pin.cardId)
        return
      }
      pinClickRef.current = {
        pinId: pin.id,
        time: now,
        timer: setTimeout(() => {
          setSelectedPinId(pin.id)
          setSelectedStampIds([])
          setPinMenu({ pinId: pin.id, x: e.clientX, y: e.clientY })
          pinClickRef.current = null
        }, 250),
      }
      return
    }
    const pos = dragPos
    setDragPos(null)
    if (!pos) return
    try {
      const updated = await safeCall(t('maps.pin.moveError'), () => window.atlas.maps.movePin(pin.id, pos.x, pos.y))
      setPins((prev) => prev.map((p) => (p.id === updated.id ? updated : p)))
    } catch {
      // O safeCall já mostrou o toast de erro.
    }
  }

  // --- Carimbos ---
  const stampDrag = useRef<{ id: string; startX: number; startY: number; origX: number; origY: number; moved: boolean; shift: boolean } | null>(null)

  const onStampPointerDown = (e: React.PointerEvent, stamp: MapStamp) => {
    if (e.button !== 0) return
    // Com uma ferramenta de desenho na mão (0.3.6), o clique vai para o
    // mapa — não arrasta o carimbo: a ferramenta age, mesmo clicando em
    // cima dele.
    if (mapToolActive || regionDraft !== null || regionEdit !== null || fogTool) return
    e.stopPropagation()
    stampDrag.current = { id: stamp.id, startX: e.clientX, startY: e.clientY, origX: stamp.x, origY: stamp.y, moved: false, shift: e.shiftKey }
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
      // Clique seleciona só ele; Shift+clique soma/tira da seleção (0.6.20).
      setSelectedStampIds((prev) => (drag.shift ? toggleStampSelection(prev, stamp.id) : [stamp.id]))
      setSelectedPinId(null)
      return
    }
    const pos = dragPos
    setDragPos(null)
    if (!pos) return
    try {
      const updated = await safeCall(t('maps.stamp.moveError'), () =>
        window.atlas.maps.updateStamp(stamp.id, { x: pos.x, y: pos.y }),
      )
      setStamps((prev) => prev.map((s) => (s.id === updated.id ? updated : s)))
      // Mover entra no Ctrl+Z (0.6.20): desfazer volta à posição de antes.
      setMapUndo((prev) => [...prev.slice(-19), { kind: 'stamp-update', stamp }])
    } catch {
      // O safeCall já mostrou o toast de erro.
    }
  }

    // O painel de tamanho/rotação é de um carimbo só; vários selecionados
  // ganham o painel de apagar juntos (0.6.20).
  const selectedStamp = selectedStampIds.length === 1 ? (stamps.find((s) => s.id === selectedStampIds[0]) ?? null) : null
  const selectedStamps = stamps.filter((s) => selectedStampIds.includes(s.id))
  // Rascunho local de escala/rotação: grava no banco ao soltar o slider.
  const [stampDraft, setStampDraft] = useState<{ scale: number; rotation: number } | null>(null)
  useEffect(() => {
    setStampDraft(selectedStamp ? { scale: selectedStamp.scale, rotation: selectedStamp.rotation } : null)
  }, [selectedStamp?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const commitStampDraft = async () => {
    if (!selectedStamp || !stampDraft) return
    if (stampDraft.scale === selectedStamp.scale && stampDraft.rotation === selectedStamp.rotation) return
    try {
      const before = selectedStamp
      const updated = await safeCall(t('maps.stamp.adjustError'), () =>
        window.atlas.maps.updateStamp(selectedStamp.id, { scale: stampDraft.scale, rotation: stampDraft.rotation }),
      )
      setStamps((prev) => prev.map((s) => (s.id === updated.id ? updated : s)))
      // Ajustar tamanho/rotação entra no Ctrl+Z (0.6.20).
      setMapUndo((prev) => [...prev.slice(-19), { kind: 'stamp-update', stamp: before }])
    } catch {
      // O safeCall já mostrou o toast de erro.
    }
  }

  const removeStamp = async (stamp: MapStamp) => {
    if (!(await askConfirm({ title: t('common.delete'), message: t('maps.stamp.removeConfirm'), confirmLabel: t('common.delete') }))) return
    try {
      await safeCall(t('maps.stamp.removeError'), () => window.atlas.maps.removeStamp(stamp.id))
      setStamps((prev) => prev.filter((s) => s.id !== stamp.id))
      setSelectedStampIds((prev) => prev.filter((id) => id !== stamp.id))
      // Apagar entra no Ctrl+Z (0.6.20): desfazer traz o carimbo de volta.
      setMapUndo((prev) => [...prev.slice(-19), { kind: 'stamp-remove', stamps: [stamp] }])
    } catch {
      // O safeCall já mostrou o toast de erro.
    }
  }

  /**
   * Apaga todos os carimbos selecionados de uma vez (0.6.20) — Delete,
   * Backspace ou o botão do painel. Sem confirmação: um Ctrl+Z traz
   * todos de volta, então apagar sem querer tem conserto.
   */
  const deleteSelectedStamps = async () => {
    const targets = selectedStamps
    if (targets.length === 0) return
    try {
      for (const stamp of targets) {
        await safeCall(t('maps.stamp.removeError'), () => window.atlas.maps.removeStamp(stamp.id))
      }
      const gone = new Set(targets.map((s) => s.id))
      setStamps((prev) => prev.filter((s) => !gone.has(s.id)))
      setSelectedStampIds([])
      setMapUndo((prev) => [...prev.slice(-19), { kind: 'stamp-remove', stamps: targets }])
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

    // Terrenos (0.3.3): a grade, com bordas nas divisões — o mesmo desenho
    // da tela, para o PNG sair igual ao que se vê no mapa.
    if (activeMap.kind === 'drawn' && terrainGrid) {
      drawTerrainGrid(ctx, terrainGrid, activeMap.width, activeMap.height)
    }

    // Caminhos (0.3.4): o mesmo desenho da tela.
    for (const path of paths) {
      drawMapPath(ctx, path, activeMap.width, activeMap.height)
    }

    for (const stamp of stamps) {
      try {
        const img = await loadImage(stampUrl(stamp.asset))
        const size = 120 * stamp.scale
        ctx.save()
        ctx.translate(stamp.x * activeMap.width, stamp.y * activeMap.height)
        ctx.rotate((stamp.rotation * Math.PI) / 180)
        ctx.scale(stamp.flip ? -1 : 1, 1)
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
      // Capa do card dentro do círculo (0.3.3); sem capa, a letra inicial.
      const cover = card?.coverMediaId ? mediaById.get(card.coverMediaId) : undefined
      let coverImg: HTMLImageElement | null = null
      const coverSrc =
        cover && cover.type !== 'video'
          ? mediaUrl(cover.filePath)
          : card
            ? cardBaseImagePath(cardTypes.find((ty) => ty.id === card.typeId))
            : null
      if (coverSrc) {
        try {
          coverImg = await loadImage(coverSrc)
        } catch {
          coverImg = null
        }
      }
      ctx.save()
      ctx.beginPath()
      ctx.arc(cx, cy, 16, 0, Math.PI * 2)
      if (coverImg) {
        ctx.clip()
        const s = Math.min(coverImg.width, coverImg.height)
        ctx.drawImage(coverImg, (coverImg.width - s) / 2, (coverImg.height - s) / 2, s, s, cx - 16, cy - 16, 32, 32)
      } else {
        ctx.fillStyle = '#b3541e'
        ctx.fill()
        ctx.fillStyle = '#fff'
        ctx.font = 'bold 16px serif'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(card?.title.trim().charAt(0).toUpperCase() ?? '?', cx, cy + 1)
      }
      ctx.restore()
      ctx.beginPath()
      ctx.arc(cx, cy, 16, 0, Math.PI * 2)
      ctx.lineWidth = 2
      ctx.strokeStyle = '#fff'
      ctx.stroke()
      if (card) {
        ctx.font = '14px sans-serif'
        ctx.textAlign = 'left'
        ctx.fillStyle = '#3a2f1d'
        ctx.fillText(card.title, cx + 22, cy + 5)
      }
    }

    canvas.toBlob((blob) => {
      if (!blob) {
        useUi.getState().showToast(t('maps.export.pngError'))
        return
      }
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `${activeMap.name.replace(/[\\/:*?"<>|]/g, '_') || t('maps.export.defaultName')}.png`
      a.click()
      URL.revokeObjectURL(url)
      useUi.getState().showToast(
        backgroundFailed ? t('maps.export.pngNoBackground') : t('maps.export.pngOk'),
      )
    }, 'image/png')
  }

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
                  className="rounded px-2 py-1 text-muted opacity-0 hover:bg-raised hover:text-danger group-hover:opacity-100"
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
              {images.length === 0 ? (
                <p className="text-xs text-muted">{t('maps.noImages')}</p>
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
                        aria-label={t('maps.useAsBackground', { name: m.name })}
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
                    {t('maps.createWithImage')}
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

        {/* Paleta de carimbos (só em mapa desenhado) — seção recolhível
            (0.3.3): a grade de carimbos tem altura máxima e rola por conta
            própria, e a seção inteira recolhe, para os terrenos abaixo
            nunca ficarem inacessíveis. */}
        {activeMap?.kind === 'drawn' && (
          <div className="flex flex-col gap-2 border-t border-line pt-3">
            <button
              className="flex items-center justify-between text-sm font-medium"
              onClick={() => setStampsOpen(!stampsOpen)}
              aria-expanded={stampsOpen}
              aria-label={stampsOpen ? t('maps.stamps.collapse') : t('maps.stamps.expand')}
            >
              <span>{t('maps.stamps.title')}</span>
              <span aria-hidden>{stampsOpen ? '▾' : '▸'}</span>
            </button>
            {stampsOpen && (
              <>
                <div className="flex flex-wrap gap-1">
                  {MAP_STAMP_CATEGORIES.map((cat) => (
                    <button
                      key={cat.id}
                      className={`rounded-full px-2 py-1 text-xs ${stampCategory === cat.id ? 'bg-accent text-accent-ink' : 'bg-raised'}`}
                      onClick={() => setStampCategory(cat.id)}
                    >
                      {stampCategoryLabel(locale, cat.id)}
                    </button>
                  ))}
                </div>
                <div className="grid max-h-72 grid-cols-3 content-start gap-1 overflow-y-auto pr-1">
                  {MAP_STAMP_CATEGORIES.find((c) => c.id === stampCategory)?.files.map((file) => {
                    const asset = `${stampCategory}/${file}`
                    return (
                      <button
                        key={file}
                        data-stamp-thumb
                        className={`rounded-lg border p-1 ${
                          selectedStampAsset === asset
                            ? 'border-accent ring-2 ring-accent'
                            : 'border-[#cbb98f] hover:border-accent'
                        }`}
                        style={{ background: 'linear-gradient(160deg, #f3e8cb, #e7d7ae)' }}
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
                  <div className="flex flex-col gap-2 rounded-lg border border-line bg-panel p-2">
                    <p className="text-xs text-muted">{t('maps.stamps.selectedHint')}</p>
                    <label className="flex items-center gap-2 text-xs">
                      {t('maps.stampBrush.size')}
                      <input
                        type="range"
                        min={0.5}
                        max={2.5}
                        step={0.1}
                        value={stampBrushScale}
                        onChange={(e) => setStampBrushScale(Number(e.target.value))}
                        aria-label={t('maps.stampBrush.sizeAria')}
                      />
                      <span className="w-8 text-xs text-muted">{stampBrushScale.toFixed(1)}×</span>
                    </label>
                    <label className="flex items-center gap-2 text-xs">
                      {t('maps.stampBrush.rotation')}
                      <input
                        type="range"
                        min={-180}
                        max={180}
                        step={1}
                        value={stampBrushRotation}
                        onChange={(e) => setStampBrushRotation(Number(e.target.value))}
                        aria-label={t('maps.stampBrush.rotationAria')}
                      />
                      <span className="w-10 text-xs text-muted">{stampBrushRotation}°</span>
                    </label>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* Pincel de terreno (só em mapa desenhado, 0.3.3) — seção recolhível. */}
        {activeMap?.kind === 'drawn' && (
          <div className="flex flex-col gap-2 border-t border-line pt-3">
            <button
              className="flex items-center justify-between text-sm font-medium"
              onClick={() => setTerrainOpen(!terrainOpen)}
              aria-expanded={terrainOpen}
              aria-label={terrainOpen ? t('maps.terrain.collapse') : t('maps.terrain.expand')}
            >
              <span>{t('maps.terrain.title')}</span>
              <span aria-hidden>{terrainOpen ? '▾' : '▸'}</span>
            </button>
            {terrainOpen && (
              <>
                <p className="text-xs text-muted">{t('maps.terrain.hint')}</p>
                <div className="flex flex-wrap gap-1">
                  {TERRAIN_KINDS.map((tk) => (
                    <button
                      key={tk.kind}
                      className={`flex items-center gap-1.5 rounded-full px-2 py-1 text-xs ${
                        terrainKind === tk.kind ? 'bg-accent text-accent-ink' : 'bg-raised'
                      }`}
                      aria-pressed={terrainKind === tk.kind}
                      aria-label={t('maps.terrain.paintAria', { terrain: terrainLabel(locale, tk.kind) })}
                      onClick={() => {
                        setTerrainKind(terrainKind === tk.kind ? null : tk.kind)
                        setTerrainEraser(false)
                        setSelectedStampAsset(null)
                        setAddPinMode(false)
                        setPendingPin(null)
                      }}
                    >
                      <span
                        className="inline-block h-3 w-3 rounded-full border border-line"
                        style={{ backgroundColor: tk.color }}
                        aria-hidden
                      />
                      {terrainLabel(locale, tk.kind)}
                    </button>
                  ))}
                  <button
                    className={`rounded-full px-2 py-1 text-xs ${terrainEraser ? 'bg-accent text-accent-ink' : 'bg-raised'}`}
                    aria-pressed={terrainEraser}
                    aria-label={t('maps.terrain.eraserAria')}
                    onClick={() => {
                      setTerrainEraser(!terrainEraser)
                      setTerrainKind(null)
                      setSelectedStampAsset(null)
                      setAddPinMode(false)
                      setPendingPin(null)
                    }}
                  >
                    {t('maps.terrain.eraser')}
                  </button>
                </div>
                <label className="flex items-center gap-2 text-xs text-muted">
                  {t('maps.terrain.brushSize')}
                  <input
                    type="range"
                    min={10}
                    max={240}
                    step={5}
                    value={brushPx}
                    onChange={(e) => setBrushPx(Number(e.target.value))}
                    aria-label={t('maps.terrain.brushSizeAria')}
                  />
                  <span className="w-10 text-xs">{brushPx}px</span>
                </label>
                {/* Ferramentas de terreno (0.3.4): pincel, balde e marcação. */}
                <div className="flex flex-wrap gap-1" role="group" aria-label={t('maps.terrain.tool')}>
                  {(
                    [
                      ['brush', t('maps.terrain.tool.brush')],
                      ['bucket', t('maps.terrain.tool.bucket')],
                      ['mark', t('maps.terrain.tool.mark')],
                    ] as const
                  ).map(([tool, label]) => (
                    <button
                      key={tool}
                      className={`rounded-full px-2 py-1 text-xs ${terrainTool === tool ? 'bg-accent text-accent-ink' : 'bg-raised'}`}
                      aria-pressed={terrainTool === tool}
                      aria-label={t('maps.terrain.toolAria', { label })}
                      onClick={() => {
                        setTerrainTool(tool)
                        setMarkPoints([])
                        setMarkUndone([])
                        setSelectedStampAsset(null)
                        setAddPinMode(false)
                        setPendingPin(null)
                        setPathStyle(null)
                        // Marcação e balde sem terreno escolhido ficavam
                        // mudos (0.3.6): o usuário clicava na ferramenta,
                        // clicava no mapa e nada acontecia. Sem terreno e
                        // sem borracha, a ferramenta já nasce com Terra.
                        if ((tool === 'bucket' || tool === 'mark') && !terrainKind && !terrainEraser) {
                          setTerrainKind('terra')
                        }
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {terrainTool === 'mark' && (
                  <div className="flex flex-wrap gap-1" role="group" aria-label={t('maps.mark.shape')}>
                    {(
                      [
                        ['polygon', t('maps.mark.polygon')],
                        ['rect', t('maps.mark.rect')],
                        ['circle', t('maps.mark.circle')],
                      ] as const
                    ).map(([shape, label]) => (
                      <button
                        key={shape}
                        className={`rounded-full px-2 py-1 text-xs ${markShape === shape ? 'bg-accent text-accent-ink' : 'bg-raised'}`}
                        aria-pressed={markShape === shape}
                        aria-label={t('maps.mark.shapeAria', { label })}
                        onClick={() => {
                          setMarkShape(shape)
                          setMarkPoints([])
                          setMarkUndone([])
                        }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                )}
                {terrainTool === 'bucket' && (
                  <p className="text-xs text-muted">{t('maps.bucket.hint', { terrain: areaTerrainLabel })}</p>
                )}
                {terrainTool === 'mark' && markShape === 'polygon' && (
                  <p className="text-xs text-muted">{t('maps.mark.polygonHint', { terrain: areaTerrainLabel })}</p>
                )}
                {terrainTool === 'mark' && markShape !== 'polygon' && (
                  <p className="text-xs text-muted">
                    {t('maps.mark.shapeHint', {
                      shape: markShape === 'rect' ? t('maps.mark.rect') : t('maps.mark.circle'),
                      terrain: areaTerrainLabel,
                    })}
                  </p>
                )}
                {terrainTool === 'mark' && (markPoints.length > 0 || markUndone.length > 0) && (
                  <div className="flex flex-wrap gap-1">
                    <button
                      className="rounded-full bg-raised px-2 py-1 text-xs disabled:opacity-50"
                      disabled={markPoints.length === 0}
                      onClick={undoMarkPoint}
                    >
                      {t('maps.mark.undoPoint')}
                    </button>
                    <button
                      className="rounded-full bg-raised px-2 py-1 text-xs disabled:opacity-50"
                      disabled={markUndone.length === 0}
                      onClick={redoMarkPoint}
                    >
                      {t('maps.mark.redoPoint')}
                    </button>
                  </div>
                )}
                <button
                  className="self-start rounded bg-raised px-3 py-1.5 text-sm disabled:opacity-50"
                  disabled={mapUndo.length === 0}
                  onClick={() => void undoMap()}
                >
                  {t('maps.terrain.undo')}
                </button>
                {terrainKind && (
                  <p className="text-xs text-muted">
                    {t('maps.terrain.painting', { terrain: terrainKind ? terrainLabel(locale, terrainKind) : '' })}
                  </p>
                )}
                {terrainEraser && (
                  <p className="text-xs text-muted">{t('maps.terrain.eraserActive')}</p>
                )}
              </>
            )}
          </div>
        )}

        {/* Caminhos (0.3.4): traçados à mão livre, em mapas desenhados e de imagem. */}
        {activeMap && (
          <div className="flex flex-col gap-2 border-t border-line pt-3">
            <p className="text-sm font-medium">{t('maps.paths.title')}</p>
            <p className="text-xs text-muted">{t('maps.paths.hint')}</p>
            <div className="flex flex-wrap gap-1" role="group" aria-label={t('maps.paths.style')}>
              {PATH_STYLES.map((s) => (
                <button
                  key={s.id}
                  className={`rounded-full px-2 py-1 text-xs ${pathStyle === s.id ? 'bg-accent text-accent-ink' : 'bg-raised'}`}
                  aria-pressed={pathStyle === s.id}
                  aria-label={t('maps.pathStyle.draw', { label: t(`maps.pathStyle.${s.id}`) })}
                  title={t(`maps.pathStyle.${s.id}.hint`)}
                  onClick={() => {
                    setPathStyle(pathStyle === s.id ? null : s.id)
                    setAddPinMode(false)
                    setPendingPin(null)
                    setSelectedStampAsset(null)
                    setTerrainKind(null)
                    setTerrainEraser(false)
                  }}
                >
                  {t(`maps.pathStyle.${s.id}`)}
                </button>
              ))}
            </div>
            {pathStyle && (
              <label className="flex items-center gap-2 text-xs text-muted">
                {t('maps.path.width')}
                <input
                  type="range"
                  min={2}
                  max={20}
                  step={1}
                  value={pathWidth}
                  onChange={(e) => setPathWidth(Number(e.target.value))}
                  aria-label={t('maps.path.widthAria')}
                />
                <span className="w-8 text-xs">{pathWidth}px</span>
              </label>
            )}
            {paths.length > 0 && (
              <ul className="flex max-h-32 flex-col gap-1 overflow-y-auto" aria-label={t('maps.paths.list')}>
                {paths.map((p) => (
                  <li
                    key={p.id}
                    className={`flex items-center justify-between gap-2 rounded px-2 py-1 text-xs ${
                      selectedPathId === p.id ? 'bg-accent text-accent-ink' : 'bg-raised'
                    }`}
                  >
                    <button
                      className="min-w-0 flex-1 truncate text-left"
                      onClick={() => setSelectedPathId(selectedPathId === p.id ? null : p.id)}
                      aria-label={t('maps.path.select', { label: t(`maps.pathStyle.${p.style}`) })}
                    >
                      {t(p.points.length === 1 ? 'maps.path.points.one' : 'maps.path.points.other', { label: t(`maps.pathStyle.${p.style}`), count: p.points.length })}
                    </button>
                    <button
                      className="shrink-0 rounded px-1 text-danger hover:underline"
                      onClick={() => void deletePath(p)}
                      aria-label={t('maps.path.delete', { label: t(`maps.pathStyle.${p.style}`) })}
                    >
                      {t('common.delete')}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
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

            {/* Tamanho do mapa, régua e tempo de viagem (0.6.47) */}
            {effectiveScale && (() => {
              const aspect = activeMap.height / activeMap.width
              const distance = measureDistance(measurePoints, effectiveScale, aspect)
              const times = travelTimes(distance, effectiveScale)
              const unitLabel = mapScaleUnitLabel(effectiveScale, locale)
              const numberField = (
                label: string,
                value: string,
                onChange: (v: string) => void,
                dataAttr: string,
              ) => (
                <label className="flex items-center gap-1.5">
                  {label}
                  <input
                    type="number"
                    min={0}
                    step="any"
                    className="w-20 rounded bg-raised px-2 py-1.5 outline-none disabled:opacity-60"
                    value={value}
                    disabled={readOnly}
                    aria-label={label}
                    {...{ [dataAttr]: true }}
                    onChange={(e) => onChange(e.target.value)}
                    onBlur={commitScaleDraft}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
                    }}
                  />
                </label>
              )
              return (
                <div data-map-scale-panel className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-panel px-3 py-2 text-sm">
                  <span className="font-medium">{t('maps.scale.title')}</span>
                  {numberField(t('maps.scale.width'), scaleDraft.width, (v) => setScaleDraft({ ...scaleDraft, width: v }), 'data-scale-width')}
                  <select
                    className="rounded bg-raised px-2 py-1.5 outline-none disabled:opacity-60"
                    value={effectiveScale.unit}
                    disabled={readOnly}
                    aria-label={t('maps.scale.unit')}
                    data-scale-unit
                    onChange={(e) => changeScaleUnit(e.target.value as MapScaleUnit)}
                  >
                    <option value="km">{t('maps.scale.unit.km')}</option>
                    <option value="leagues">{t('maps.scale.unit.leagues')}</option>
                    <option value="miles">{t('maps.scale.unit.miles')}</option>
                    <option value="custom">{t('maps.scale.unit.custom')}</option>
                  </select>
                  {effectiveScale.unit === 'custom' && (
                    <input
                      className="w-44 rounded bg-raised px-2 py-1.5 outline-none disabled:opacity-60"
                      value={scaleDraft.unitName}
                      disabled={readOnly}
                      placeholder={t('maps.scale.unitNamePlaceholder')}
                      aria-label={t('maps.scale.unitName')}
                      data-scale-unit-name
                      onChange={(e) => setScaleDraft({ ...scaleDraft, unitName: e.target.value })}
                      onBlur={commitScaleDraft}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
                      }}
                    />
                  )}
                  <span className="mx-1 h-5 w-px bg-line" aria-hidden />
                  <button
                    className={`rounded px-3 py-1.5 ${measureMode === 'ruler' ? 'bg-accent text-accent-ink' : 'bg-raised hover:text-accent'}`}
                    aria-pressed={measureMode === 'ruler'}
                    data-scale-ruler
                    onClick={toggleRuler}
                  >
                    {t('maps.scale.ruler')}
                  </button>
                  {!readOnly && (
                    <button
                      className={`rounded px-3 py-1.5 ${measureMode === 'calibrate' ? 'bg-accent text-accent-ink' : 'bg-raised hover:text-accent'}`}
                      aria-pressed={measureMode === 'calibrate'}
                      data-scale-calibrate
                      onClick={toggleCalibrate}
                    >
                      {t('maps.scale.calibrate')}
                    </button>
                  )}
                  <button
                    className="rounded bg-raised px-3 py-1.5 disabled:opacity-50"
                    disabled={measurePoints.length === 0}
                    data-scale-clear
                    onClick={() => setMeasurePoints([])}
                  >
                    {t('maps.scale.clear')}
                  </button>
                  {measureMode === 'calibrate' && measurePoints.length === 2 && (
                    <span className="flex items-center gap-1.5">
                      <label className="flex items-center gap-1.5">
                        {t('maps.scale.calibrateKnown')}
                        <input
                          type="number"
                          min={0}
                          step="any"
                          className="w-20 rounded bg-raised px-2 py-1.5 outline-none"
                          value={calibrateKnown}
                          aria-label={t('maps.scale.calibrateKnown')}
                          data-scale-calibrate-known
                          onChange={(e) => setCalibrateKnown(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') applyCalibration()
                          }}
                        />
                        {unitLabel}
                      </label>
                      <button
                        className="rounded bg-accent px-3 py-1.5 text-accent-ink disabled:opacity-50"
                        disabled={!(Number(calibrateKnown.replace(',', '.')) > 0)}
                        data-scale-calibrate-apply
                        onClick={applyCalibration}
                      >
                        {t('maps.scale.calibrateApply')}
                      </button>
                    </span>
                  )}
                  <span className="w-full text-xs text-muted">
                    {measureMode === 'calibrate'
                      ? t('maps.scale.calibrateHint')
                      : measureMode === 'ruler'
                        ? t('maps.scale.rulerHint')
                        : readOnly
                          ? t('maps.scale.readOnlyHint')
                          : t('maps.scale.widthHint')}
                  </span>
                  <span className="flex w-full flex-wrap items-center gap-x-4 gap-y-1">
                    <span className="font-medium">{t('maps.scale.travel')}</span>
                    {numberField(t('maps.scale.walk'), scaleDraft.walk, (v) => setScaleDraft({ ...scaleDraft, walk: v }), 'data-scale-walk')}
                    {numberField(t('maps.scale.horse'), scaleDraft.horse, (v) => setScaleDraft({ ...scaleDraft, horse: v }), 'data-scale-horse')}
                    {numberField(t('maps.scale.boatCart'), scaleDraft.boat, (v) => setScaleDraft({ ...scaleDraft, boat: v }), 'data-scale-boat')}
                    <span className="text-xs text-muted">{t('maps.scale.speedHint', { unit: unitLabel })}</span>
                  </span>
                  {measurePoints.length >= 2 && (
                    <span className="flex w-full flex-wrap items-center gap-x-4 gap-y-1" data-measure-result>
                      <span className="font-medium">
                        {t('maps.scale.distance')}:{' '}
                        <span data-measure-distance>{formatDistance(distance, effectiveScale, locale)}</span>
                      </span>
                      <span>
                        {t('maps.scale.walk')}: <span data-travel-walk>{formatTravelTime(times.walkDays, locale)}</span>
                      </span>
                      <span>
                        {t('maps.scale.horse')}: <span data-travel-horse>{formatTravelTime(times.horseDays, locale)}</span>
                      </span>
                      <span>
                        {t('maps.scale.boatCart')}: <span data-travel-boat>{formatTravelTime(times.boatCartDays, locale)}</span>
                      </span>
                    </span>
                  )}
                </div>
              )
            })()}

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
                  <select
                    className="rounded bg-raised px-2 py-1.5 outline-none"
                    value={regionCardId}
                    onChange={(e) => setRegionCardId(e.target.value)}
                    aria-label={t('maps.regions.card')}
                  >
                    <option value="">{t('maps.regions.noCard')}</option>
                    {cards.map((c) => (
                      <option key={c.id} value={c.id}>{c.title}</option>
                    ))}
                  </select>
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
                <select
                  className="rounded bg-raised px-2 py-1.5 outline-none"
                  value={regionEdit.cardId}
                  onChange={(e) => {
                    setRegionEdit({ ...regionEdit, cardId: e.target.value })
                    void saveRegionPatch(regionEdit.id, { cardId: e.target.value || null })
                  }}
                  aria-label={t('maps.regions.card')}
                >
                  <option value="">{t('maps.regions.noCard')}</option>
                  {cards.map((c) => (
                    <option key={c.id} value={c.id}>{c.title}</option>
                  ))}
                </select>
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
                    <div className="mb-2 flex gap-2">
                      <input
                        className="min-w-0 flex-1 rounded bg-raised px-3 py-1.5 text-sm outline-none"
                        value={pinSearch}
                        onChange={(e) => setPinSearch(e.target.value)}
                        placeholder={t('maps.pin.searchPlaceholder')}
                        aria-label={t('maps.pin.searchAria')}
                      />
                      <select
                        className="rounded bg-raised px-2 py-1.5 text-sm outline-none"
                        value={pinTypeFilter}
                        onChange={(e) => setPinTypeFilter(e.target.value)}
                        aria-label={t('maps.pin.typeFilter')}
                      >
                        <option value="">{t('maps.allTypes')}</option>
                        {cardTypes.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    {pinCards.length === 0 ? (
                      <p className="text-sm text-muted">{t('maps.pin.noMatch')}</p>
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
                  cursor: addPinMode || selectedStampAsset || terrainKind || terrainEraser || measureMode ? 'crosshair' : 'grab',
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

                {/* Prévia do pincel de terreno (0.6.19): anel do tamanho
                    exato da pincelada, seguindo o mouse — dá para mirar a
                    costa antes de pintar. */}
                {activeMap.kind === 'drawn' &&
                  hoverPoint &&
                  (terrainKind || terrainEraser) &&
                  terrainTool === 'brush' && (
                    <div
                      className="pointer-events-none absolute z-[7] rounded-full border-2 border-[#4a3428]/70 bg-white/20"
                      style={{
                        left: `${hoverPoint.x * 100}%`,
                        top: `${hoverPoint.y * 100}%`,
                        width: brushPx,
                        height: brushPx,
                        transform: 'translate(-50%, -50%)',
                      }}
                      aria-hidden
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
                          <img src={mediaUrl(coverImage.filePath)} alt="" className="h-full w-full object-cover" draggable={false} />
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
