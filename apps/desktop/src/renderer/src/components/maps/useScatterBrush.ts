import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import type { MapStamp, WorldMap } from '@atlas/core'
import {
  scatterBrushAnchors,
  scatterBrushSpacingPx,
  scatterStampPlacements,
  type ScatterBrushKind,
} from '@atlas/core/browser'
import { safeCall } from '../../lib/safeApi'
import type { useT } from '../../store/locale'
import type { MapUndoAction } from './mapsTypes'

type Point = { x: number; y: number }

/**
 * Pincéis de espalhar floresta e montanha (1.0.23): arrastar espalha
 * carimbos de pergaminho variando desenho, tamanho e posição; a
 * passada inteira entra como UMA ação no Ctrl+Z. O que nasce é
 * carimbo normal (`map_stamps` de sempre). No modo jogador o pincel
 * nem existe (só leitura) e escolher outra ferramenta desliga ele.
 */
export function useScatterBrush({
  t,
  readOnly,
  activeMap,
  otherToolActive,
  clearOtherTools,
  setStamps,
  setMapUndo,
}: {
  t: ReturnType<typeof useT>
  readOnly: boolean
  activeMap: WorldMap | null
  /** Outra ferramenta de desenho está na mão (carimbo, terreno, caminho…). */
  otherToolActive: boolean
  clearOtherTools: () => void
  setStamps: Dispatch<SetStateAction<MapStamp[]>>
  setMapUndo: Dispatch<SetStateAction<MapUndoAction[]>>
}) {
  const [scatterBrush, setScatterBrush] = useState<ScatterBrushKind | null>(null)
  const [scatterBrushPx, setScatterBrushPx] = useState(130)
  const [scatterDensity, setScatterDensity] = useState(5)
  // Passada em andamento: `planned` guarda os centros já sorteados
  // para o próximo centro não empilhar no mesmo lugar.
  const strokeRef = useRef<{
    kind: ScatterBrushKind
    lastAnchor: Point | null
    placed: MapStamp[]
    planned: Point[]
    pending: Promise<void>[]
  } | null>(null)

  // Uma ferramenta de cada vez: outra ferramenta na mão (ou o modo
  // jogador) desliga o pincel de espalhar.
  useEffect(() => {
    if (scatterBrush && (readOnly || otherToolActive)) setScatterBrush(null)
  }, [scatterBrush, readOnly, otherToolActive])

  /** Liga/desliga o pincel, soltando as outras ferramentas. */
  const selectScatterBrush = (kind: ScatterBrushKind) => {
    if (readOnly) return
    setScatterBrush((prev) => (prev === kind ? null : kind))
    clearOtherTools()
  }

  /** Troca de mapa: pincel e passada em andamento somem. */
  const resetScatterBrush = () => {
    setScatterBrush(null)
    strokeRef.current = null
  }

  /** Espalha um centro: sorteia os carimbos variados e grava o lote
   * como carimbos normais, aparecendo todos de uma vez. Teto por
   * passada para um arrasto sem fim não virar milhares de carimbos. */
  const scatterAt = (center: Point) => {
    const stroke = strokeRef.current
    if (!stroke || !activeMap || readOnly) return
    const placements = scatterStampPlacements({
      kind: stroke.kind,
      center,
      mapWidth: activeMap.width,
      mapHeight: activeMap.height,
      brushPx: scatterBrushPx,
      density: scatterDensity,
      existing: stroke.planned,
    }).slice(0, Math.max(0, 700 - stroke.planned.length))
    if (placements.length === 0) return
    stroke.planned.push(...placements.map((p) => ({ x: p.x, y: p.y })))
    const mapId = activeMap.id
    stroke.pending.push(
      Promise.all(
        placements.map(async (p) => {
          try {
            return await safeCall(t('maps.stamp.placeError'), () =>
              window.atlas.maps.addStamp({
                mapId,
                asset: p.asset,
                x: p.x,
                y: p.y,
                scale: p.scale,
                rotation: p.rotation,
                flip: p.flip,
              }),
            )
          } catch {
            // O safeCall já mostrou o toast de erro.
            return null
          }
        }),
      ).then((created) => {
        const stampsCreated = created.filter((s): s is MapStamp => s !== null)
        if (stampsCreated.length > 0) {
          setStamps((prev) => [...prev, ...stampsCreated])
          stroke.placed.push(...stampsCreated)
        }
      }),
    )
  }

  /** Começa a passada no clique: espalha o primeiro centro. */
  const startScatterStroke = (point: Point): boolean => {
    if (!scatterBrush || readOnly || activeMap?.kind !== 'drawn') return false
    strokeRef.current = { kind: scatterBrush, lastAnchor: point, placed: [], planned: [], pending: [] }
    scatterAt(point)
    return true
  }

  /**
   * Arrastar espalhando: centros intermediários a cada espaçamento
   * (arrasto rápido sem buraco). Fora do mapa não espalha — nem
   * grudado na borda: a passada pausa e, ao reentrar, continua do
   * ponto de entrada, ainda a mesma passada para o Ctrl+Z.
   */
  const moveScatterStroke = (point: Point, inside: boolean): boolean => {
    const stroke = strokeRef.current
    if (!stroke || !activeMap || readOnly) return false
    if (!inside) {
      stroke.lastAnchor = null
      return true
    }
    if (!stroke.lastAnchor) {
      stroke.lastAnchor = point
      scatterAt(point)
      return true
    }
    const spacing = scatterBrushSpacingPx(stroke.kind, scatterBrushPx, scatterDensity)
    const { anchors, lastAnchor } = scatterBrushAnchors(
      stroke.lastAnchor,
      point,
      activeMap.width,
      activeMap.height,
      spacing,
    )
    stroke.lastAnchor = lastAnchor
    for (const anchor of anchors) scatterAt(anchor)
    return true
  }

  /** Fim da passada: tudo que ela colocou entra como UMA ação no
   * Ctrl+Z (um desfazer tira a passada inteira). */
  const finishScatterStroke = (): boolean => {
    const stroke = strokeRef.current
    strokeRef.current = null
    if (!stroke) return false
    void Promise.all(stroke.pending).then(() => {
      if (stroke.placed.length > 0) {
        setMapUndo((prev) => [...prev.slice(-19), { kind: 'stamp-add', stamps: stroke.placed }])
      }
    })
    return true
  }

  return {
    scatterBrush,
    scatterBrushPx,
    setScatterBrushPx,
    scatterDensity,
    setScatterDensity,
    selectScatterBrush,
    resetScatterBrush,
    startScatterStroke,
    moveScatterStroke,
    finishScatterStroke,
  }
}
