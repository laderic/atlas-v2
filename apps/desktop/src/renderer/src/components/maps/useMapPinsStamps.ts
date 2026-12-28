import { useEffect, useRef, useState, type Dispatch, type MutableRefObject, type RefObject, type SetStateAction } from 'react'
import type { CardSummary, MapPin, MapStamp, WorldMap } from '@atlas/core'
import { toggleStampSelection } from '@atlas/core/browser'
import { safeCall } from '../../lib/safeApi'
import type { ConfirmAsk } from '../ConfirmDialog'
import type { useT } from '../../store/locale'
import type { MapDragPos, MapUndoAction, PinClickState, PinMenuState, RegionEditState } from './mapsTypes'

type Point = { x: number; y: number }

/**
 * Pins e carimbos do mapa: adicionar, arrastar, selecionar, ajustar e
 * apagar (0.3.3/0.6.20), extraído da tela de Mapas na 1.0.20 (Fase 5,
 * item 33) sem mudar comportamento: o estado continua na tela e entra
 * por parâmetro; só o rascunho de tamanho/rotação do carimbo mora aqui,
 * como já morava junto destes manipuladores.
 */
export function useMapPinsStamps({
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
}: {
  t: ReturnType<typeof useT>
  askConfirm: (ask: ConfirmAsk) => Promise<boolean>
  activeMap: WorldMap | null
  pendingPin: Point | null
  setPendingPin: Dispatch<SetStateAction<Point | null>>
  setAddPinMode: Dispatch<SetStateAction<boolean>>
  setPins: Dispatch<SetStateAction<MapPin[]>>
  cardById: Map<string, CardSummary>
  setSelectedPinId: Dispatch<SetStateAction<string | null>>
  setPinMenu: Dispatch<SetStateAction<PinMenuState | null>>
  mapToolActive: boolean
  regionDraft: Point[] | null
  regionEdit: RegionEditState | null
  fogTool: 'paint' | 'erase' | null
  mapRef: RefObject<HTMLDivElement>
  pinClickRef: MutableRefObject<PinClickState | null>
  openNestedMap: (pin: MapPin) => void
  onOpenCard: (id: string) => void
  dragPos: MapDragPos | null
  setDragPos: Dispatch<SetStateAction<MapDragPos | null>>
  stampMultiSelect: boolean
  selectedStampIds: string[]
  setSelectedStampIds: Dispatch<SetStateAction<string[]>>
  stamps: MapStamp[]
  setStamps: Dispatch<SetStateAction<MapStamp[]>>
  setMapUndo: Dispatch<SetStateAction<MapUndoAction[]>>
}) {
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
  stampDrag.current = { id: stamp.id, startX: e.clientX, startY: e.clientY, origX: stamp.x, origY: stamp.y, moved: false, shift: e.shiftKey || stampMultiSelect }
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
  return {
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
  }
}
