import type { MapPath, MapRegion, MapStamp, TerrainGrid } from '@atlas/core'
import type { RegionEditHistory } from '@atlas/core/browser'

/** Tipos partilhados da tela de Mapas (1.0.20, Fase 5 item 33: a tela
 * gigante foi quebrada em partes menores em `components/maps/` — só
 * organização interna, comportamento idêntico). */

/** Uma ação desfeita pelo Ctrl+Z do mapa (0.3.4/0.6.20): terreno, caminho
 * criado/apagado e carimbos colocados, movidos/ajustados ou apagados —
 * tudo na MESMA pilha, na ordem em que aconteceu. */
export type MapUndoAction =
  | { kind: 'terrain'; grid: TerrainGrid }
  | { kind: 'path-add'; path: MapPath }
  | { kind: 'path-remove'; path: MapPath }
  | { kind: 'stamp-add'; stamps: MapStamp[] }
  | { kind: 'stamp-remove'; stamps: MapStamp[] }
  | { kind: 'stamp-update'; stamp: MapStamp }

/** Forma da marcação de terreno (0.3.4). */
export type MarkShape = 'polygon' | 'rect' | 'circle'

/** Campos de texto da escala do mapa (0.6.47). */
export interface ScaleDraft {
  width: string
  unitName: string
  walk: string
  horse: string
  boat: string
}

/** Edição de uma zona pronta aberta (0.6.44). */
export interface RegionEditState {
  id: string
  name: string
  color: string
  cardId: string
  original: MapRegion
  history: RegionEditHistory
  selectedPoint: number | null
}

/** Arrasto em andamento na edição de zona (vértice ou zona inteira). */
export interface RegionEditDrag {
  kind: 'vertex' | 'move'
  index: number
  start: { x: number; y: number }
  startPoints: { x: number; y: number }[]
  moved: boolean
}

/** Posição otimista enquanto um pin/carimbo é arrastado. */
export interface MapDragPos {
  id: string
  kind: 'pin' | 'stamp'
  x: number
  y: number
}

/** Menu do pin aberto (0.3.3). */
export interface PinMenuState {
  pinId: string
  x: number
  y: number
}

/** Último clique num pin, para distinguir 1 clique de 2 (0.3.3). */
export interface PinClickState {
  pinId: string
  time: number
  timer: ReturnType<typeof setTimeout> | null
}
