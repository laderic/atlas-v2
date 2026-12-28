import { useCallback, useEffect, type Dispatch, type SetStateAction } from 'react'
import type { MapScale, MapScaleUnit, PathStyle, TerrainKind, WorldMap } from '@atlas/core'
import { calibrateMapWidth, convertMapScaleUnit, normalizeMapScale } from '@atlas/core/browser'
import { safeCall } from '../../lib/safeApi'
import type { useT } from '../../store/locale'
import type { ScaleDraft } from './mapsTypes'

type Point = { x: number; y: number }

/**
 * Escala customizável, régua e tempo de viagem (0.6.47), extraído da
 * tela de Mapas na 1.0.20 (Fase 5, item 33) sem mudar comportamento:
 * o estado continua na tela e entra por parâmetro.
 */
export function useMapScale({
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
}: {
  t: ReturnType<typeof useT>
  readOnly: boolean
  activeMap: WorldMap | null
  mapScale: MapScale | null
  setMapScale: Dispatch<SetStateAction<MapScale | null>>
  scaleDraft: ScaleDraft
  setScaleDraft: Dispatch<SetStateAction<ScaleDraft>>
  measureMode: 'ruler' | 'calibrate' | null
  setMeasureMode: Dispatch<SetStateAction<'ruler' | 'calibrate' | null>>
  measurePoints: Point[]
  setMeasurePoints: Dispatch<SetStateAction<Point[]>>
  calibrateKnown: string
  setCalibrateKnown: Dispatch<SetStateAction<string>>
  setRegionDraft: Dispatch<SetStateAction<Point[] | null>>
  setRegionUndone: Dispatch<SetStateAction<Point[]>>
  setFogTool: Dispatch<SetStateAction<'paint' | 'erase' | null>>
  setTerrainKind: Dispatch<SetStateAction<TerrainKind | null>>
  setTerrainEraser: Dispatch<SetStateAction<boolean>>
  setPathStyle: Dispatch<SetStateAction<PathStyle | null>>
  setSelectedStampAsset: Dispatch<SetStateAction<string | null>>
  setAddPinMode: Dispatch<SetStateAction<boolean>>
  setPendingPin: Dispatch<SetStateAction<Point | null>>
  pathStyle: PathStyle | null
  selectedStampAsset: string | null
  terrainKind: TerrainKind | null
  terrainEraser: boolean
  addPinMode: boolean
  regionDraft: Point[] | null
  fogTool: 'paint' | 'erase' | null
}) {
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
  return { effectiveScale, commitScaleDraft, changeScaleUnit, toggleRuler, toggleCalibrate, applyCalibration }
}
