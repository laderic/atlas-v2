import type { CardSummary, CardType, MapPath, MapPin, MapStamp, MediaItem, TerrainGrid, WorldMap } from '@atlas/core'
import { cardBaseImagePath } from '@atlas/core/browser'
import { drawMapPath } from '../../lib/mapPathsCanvas'
import { stampUrl } from '../../lib/mapStamps'
import { mediaUrl } from '../../lib/media'
import { drawTerrainGrid } from '../../lib/terrainGridCanvas'
import type { useT } from '../../store/locale'
import { useUi } from '../../store/ui'

/**
 * Exportar o mapa como PNG, extraído da tela de Mapas na 1.0.20
 * (Fase 5, item 33) sem mudar comportamento.
 */
export async function exportMapPng({
  t,
  activeMap,
  backgroundMedia,
  terrainGrid,
  paths,
  stamps,
  pins,
  cardById,
  mediaById,
  cardTypes,
}: {
  t: ReturnType<typeof useT>
  activeMap: WorldMap | null
  backgroundMedia: MediaItem | undefined
  terrainGrid: TerrainGrid | null
  paths: MapPath[]
  stamps: MapStamp[]
  pins: MapPin[]
  cardById: Map<string, CardSummary>
  mediaById: Map<string, MediaItem>
  cardTypes: CardType[]
}) {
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
