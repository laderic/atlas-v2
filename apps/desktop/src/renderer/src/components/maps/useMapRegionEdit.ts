import type { Dispatch, MutableRefObject, SetStateAction } from 'react'
import type { CardSummary, CardType, MapRegion, PathStyle, TerrainKind, TerrainPoint, WorldMap } from '@atlas/core'
import {
  applyRegionEdit,
  insertRegionPoint,
  moveRegionPoint,
  redoDraftPoint,
  redoRegionEdit,
  removeRegionPoint,
  startRegionEdit,
  translateRegionPoints,
  undoDraftPoint,
  undoRegionEdit,
} from '@atlas/core/browser'
import { safeCall } from '../../lib/safeApi'
import type { useT } from '../../store/locale'
import type { PinMenuState, RegionEditDrag, RegionEditState } from './mapsTypes'

type Point = { x: number; y: number }

/**
 * Desenho de região por pontos e edição de zona pronta (0.6.41–0.6.44),
 * extraído da tela de Mapas na 1.0.20 (Fase 5, item 33) sem mudar
 * comportamento: o estado continua na tela e entra por parâmetro.
 */
export function useMapRegionEdit({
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
}: {
  t: ReturnType<typeof useT>
  readOnly: boolean
  activeMap: WorldMap | null
  cardById: Map<string, CardSummary>
  cardTypes: CardType[]
  pointFromEvent: (e: React.PointerEvent | React.MouseEvent) => Point | null
  regionDraft: Point[] | null
  setRegionDraft: Dispatch<SetStateAction<Point[] | null>>
  regionUndone: Point[]
  setRegionUndone: Dispatch<SetStateAction<Point[]>>
  setRegionName: Dispatch<SetStateAction<string>>
  setRegionColor: Dispatch<SetStateAction<string>>
  setRegionCardId: Dispatch<SetStateAction<string>>
  setShowRegions: Dispatch<SetStateAction<boolean>>
  setFogTool: Dispatch<SetStateAction<'paint' | 'erase' | null>>
  setTerrainKind: Dispatch<SetStateAction<TerrainKind | null>>
  setTerrainEraser: Dispatch<SetStateAction<boolean>>
  setPathStyle: Dispatch<SetStateAction<PathStyle | null>>
  setSelectedStampAsset: Dispatch<SetStateAction<string | null>>
  setAddPinMode: Dispatch<SetStateAction<boolean>>
  setPinMenu: Dispatch<SetStateAction<PinMenuState | null>>
  setSelectedRegionId: Dispatch<SetStateAction<string | null>>
  regionEdit: RegionEditState | null
  setRegionEdit: Dispatch<SetStateAction<RegionEditState | null>>
  regionEditDragPoints: Point[] | null
  setRegionEditDragPoints: Dispatch<SetStateAction<Point[] | null>>
  setRegionEditHoverPoint: Dispatch<SetStateAction<number | null>>
  regionEditDragRef: MutableRefObject<RegionEditDrag | null>
  setRegions: Dispatch<SetStateAction<MapRegion[]>>
  markPoints: TerrainPoint[]
  markUndone: TerrainPoint[]
  setMarkPoints: Dispatch<SetStateAction<TerrainPoint[]>>
  setMarkUndone: Dispatch<SetStateAction<TerrainPoint[]>>
}) {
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
  return {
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
  }
}
