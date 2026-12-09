import type { TerrainGrid } from '@atlas/core'
import { terrainBorders, terrainColorByCode } from '@atlas/core/browser'
import { terrainBorderStyle } from '@atlas/core/browser'

/**
 * Desenha a grade de terreno num canvas 2D — o mesmo desenho serve para a
 * tela do mapa e para o Exportar PNG.
 *
 * O preenchimento sai de um canvas offscreen do tamanho da grade (uma
 * célula = um pixel), ampliado com suavização + leve blur, para o terreno
 * parecer pintado à mão e não pixelado. Por cima, as fronteiras entre
 * terrenos diferentes ganham borda: UMA linha fina de tinta marrom escura
 * (0.3.4, mesmo tom dos carimbos) — sem faixa colorida — com leve
 * irregularidade (deslocamento determinístico no meio de cada aresta),
 * seguindo o contorno das células.
 */

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

/** Pseudoaleatório determinístico de (x, y) — a irregularidade da borda é estável entre redesenhos. */
function hash2(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453
  return s - Math.floor(s)
}

export function drawTerrainGrid(ctx: CanvasRenderingContext2D, grid: TerrainGrid, width: number, height: number): void {
  const { cols, rows } = grid
  const cellW = width / cols
  const cellH = height / rows

  // Preenchimento: canvas offscreen 1px por célula, ampliado com blur.
  const off = document.createElement('canvas')
  off.width = cols
  off.height = rows
  const octx = off.getContext('2d')
  if (octx) {
    const img = octx.createImageData(cols, rows)
    for (let i = 0; i < cols * rows; i++) {
      const color = terrainColorByCode(grid.cells[i])
      if (!color) continue
      const [r, g, b] = hexToRgb(color)
      img.data[i * 4] = r
      img.data[i * 4 + 1] = g
      img.data[i * 4 + 2] = b
      img.data[i * 4 + 3] = 230
    }
    octx.putImageData(img, 0, 0)
    ctx.save()
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.filter = 'blur(1px)'
    ctx.drawImage(off, 0, 0, width, height)
    ctx.restore()
  }

  // Bordas nas fronteiras entre terrenos diferentes.
  const segments = terrainBorders(grid)
  if (segments.length === 0) return
  ctx.save()
  ctx.lineCap = 'round'
  for (const s of segments) {
    const style = terrainBorderStyle(s.a, s.b)
    if (!style) continue
    const x1 = s.x1 * cellW
    const y1 = s.y1 * cellH
    const x2 = s.x2 * cellW
    const y2 = s.y2 * cellH
    const mx = (x1 + x2) / 2
    const my = (y1 + y2) / 2
    const dx = x2 - x1
    const dy = y2 - y1
    const len = Math.hypot(dx, dy) || 1
    const nx = -dy / len
    const ny = dx / len
    // Deslocamento perpendicular no meio da aresta: borda irregular,
    // desenhada à mão — sem parecer pixelada nem reta demais.
    const j = (hash2(mx, my) - 0.5) * Math.min(cellW, cellH) * 1.2
    ctx.beginPath()
    ctx.moveTo(x1, y1)
    ctx.quadraticCurveTo(mx + nx * j, my + ny * j, x2, y2)
    ctx.strokeStyle = style.color
    ctx.lineWidth = style.width
    ctx.globalAlpha = 0.9
    ctx.stroke()
  }
  ctx.restore()
}
