import {
  COAST_ECHO_THRESHOLD,
  COAST_THRESHOLD,
  SHALLOW_THRESHOLD,
  coastContours,
  isLandCode,
  landField,
  landFieldAt,
  pathStyleMeta,
  terrainBorders,
  terrainBorderStyle,
  terrainColorByCode,
  type CoastPoint,
  type LandField,
  type MapPath,
  type MapStamp,
  type TerrainGrid,
  type WorldMap,
} from '@atlas/core'

/**
 * Mapa desenhado no celular (0.7.3) — só VER, decisão do laderic:
 * nada de desenhar/editar mapa no mobile. O desenho é o mesmo do PC
 * (pergaminho, grade de terreno com bordas, caminhos, carimbos),
 * renderizado uma vez num canvas do tamanho do mapa e usado como
 * imagem na vista com pinça. Os pins ficam por cima, tocáveis.
 *
 * Os carimbos são os mesmos 100 PNGs do desktop, convertidos para
 * WebP pequeno na build (scripts/build-map-stamps.py) para o APK não
 * carregar os 20 MB originais.
 */

/** Grade de terreno no canvas — mesmo desenho de `terrainGridCanvas.ts` do desktop (costa automática, 0.6.19). */
function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

/** Pseudoaleatório determinístico de (x, y) — estável entre redesenhos. */
function hash2(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453
  return s - Math.floor(s)
}

/** Preenchimento suave das células cujo código passa no filtro. */
function fillCells(
  ctx: CanvasRenderingContext2D,
  grid: TerrainGrid,
  width: number,
  height: number,
  accept: (code: number) => boolean,
): void {
  const { cols, rows } = grid
  const off = document.createElement('canvas')
  off.width = cols
  off.height = rows
  const octx = off.getContext('2d')
  if (!octx) return
  const img = octx.createImageData(cols, rows)
  let any = false
  for (let i = 0; i < cols * rows; i++) {
    const code = grid.cells[i]
    if (!accept(code)) continue
    const color = terrainColorByCode(code)
    if (!color) continue
    const [r, g, b] = hexToRgb(color)
    img.data[i * 4] = r
    img.data[i * 4 + 1] = g
    img.data[i * 4 + 2] = b
    img.data[i * 4 + 3] = 230
    any = true
  }
  if (!any) return
  octx.putImageData(img, 0, 0)
  ctx.save()
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.filter = 'blur(1px)'
  ctx.drawImage(off, 0, 0, width, height)
  ctx.restore()
}

function traceRings(
  ctx: CanvasRenderingContext2D,
  rings: CoastPoint[][],
  cellW: number,
  cellH: number,
): void {
  ctx.beginPath()
  for (const ring of rings) {
    if (ring.length < 3) continue
    ctx.moveTo(ring[0].x * cellW, ring[0].y * cellH)
    for (let i = 1; i < ring.length; i++) {
      ctx.lineTo(ring[i].x * cellW, ring[i].y * cellH)
    }
    ctx.closePath()
  }
}

/** Ondinhas no mar: perto da costa sempre, longe só de vez em quando. */
function drawWaves(
  ctx: CanvasRenderingContext2D,
  grid: TerrainGrid,
  field: LandField,
  width: number,
  height: number,
): void {
  const cellW = width / grid.cols
  const cellH = height / grid.rows
  const spacing = 72
  ctx.save()
  ctx.strokeStyle = '#4a3428'
  ctx.lineWidth = 1.6
  ctx.lineCap = 'round'
  for (let gy = spacing / 2; gy < height; gy += spacing) {
    for (let gx = spacing / 2; gx < width; gx += spacing) {
      const jx = gx + (hash2(gx, gy) - 0.5) * spacing * 0.7
      const jy = gy + (hash2(gy, gx) - 0.5) * spacing * 0.7
      const col = jx / cellW
      const row = jy / cellH
      const value = landFieldAt(field, col, row)
      if (value >= COAST_THRESHOLD) continue // dentro da terra, sem onda
      const nearCoast = value > 0.02
      const chance = nearCoast ? 0.85 : 0.22
      if (hash2(jx * 3, jy * 3) > chance) continue
      ctx.globalAlpha = nearCoast ? 0.3 : 0.16
      ctx.beginPath()
      ctx.arc(jx - 6, jy, 6, Math.PI * 1.12, Math.PI * 1.88)
      ctx.arc(jx + 6, jy, 6, Math.PI * 1.12, Math.PI * 1.88)
      ctx.stroke()
    }
  }
  ctx.restore()
}

function drawTerrainGrid(ctx: CanvasRenderingContext2D, grid: TerrainGrid, width: number, height: number): void {
  const { cols, rows } = grid
  const cellW = width / cols
  const cellH = height / rows

  const field = landField(grid)
  const coast = coastContours(field, COAST_THRESHOLD)
  const hasLand = coast.length > 0

  // Mar pintado (código 2) por baixo de tudo.
  fillCells(ctx, grid, width, height, (code) => code === 2)

  if (hasLand) {
    // Águas rasas: o contorno "gordo" do campo, em tom de mar claro.
    const shallow = coastContours(field, SHALLOW_THRESHOLD)
    if (shallow.length > 0) {
      ctx.save()
      traceRings(ctx, shallow, cellW, cellH)
      ctx.fillStyle = 'rgba(140, 160, 140, 0.55)'
      ctx.fill('evenodd')
      ctx.restore()
    }
    // Eco da costa: segunda linha fina no mar, clássico de mapa antigo.
    const echo = coastContours(field, COAST_ECHO_THRESHOLD)
    if (echo.length > 0) {
      ctx.save()
      traceRings(ctx, echo, cellW, cellH)
      ctx.strokeStyle = '#4a3428'
      ctx.lineWidth = 1.4
      ctx.globalAlpha = 0.38
      ctx.stroke()
      ctx.restore()
    }
  }

  // Terra recortada pelo contorno da costa — a ilha ganha a forma
  // orgânica, sem o serrilhado das células.
  if (hasLand) {
    ctx.save()
    traceRings(ctx, coast, cellW, cellH)
    ctx.clip('evenodd')
    fillCells(ctx, grid, width, height, (code) => isLandCode(code))
    // Praia: faixa de areia por dentro da costa.
    traceRings(ctx, coast, cellW, cellH)
    ctx.strokeStyle = 'rgba(232, 210, 158, 0.9)'
    ctx.lineWidth = Math.max(7, cellW * 2.4)
    ctx.stroke()
    ctx.restore()
  }

  // Fronteiras entre terras diferentes: linha de tinta irregular,
  // como antes. Terra × água fica de fora — quem desenha é a costa.
  const segments = terrainBorders(grid)
  if (segments.length > 0) {
    ctx.save()
    ctx.lineCap = 'round'
    for (const s of segments) {
      if (!isLandCode(s.a) || !isLandCode(s.b)) continue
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

  // A linha da costa por cima de tudo.
  if (hasLand) {
    ctx.save()
    traceRings(ctx, coast, cellW, cellH)
    ctx.strokeStyle = '#4a3428'
    ctx.lineWidth = 2.4
    ctx.lineJoin = 'round'
    ctx.globalAlpha = 0.95
    ctx.stroke()
    ctx.restore()
  }

  drawWaves(ctx, grid, field, width, height)
}

function trace(
  ctx: CanvasRenderingContext2D,
  pts: { x: number; y: number }[],
  strokeStyle: string,
  lineWidth: number,
  dash?: [number, number],
  alpha?: number,
): void {
  if (pts.length < 2) return
  ctx.save()
  ctx.beginPath()
  ctx.moveTo(pts[0].x, pts[0].y)
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y)
  ctx.strokeStyle = strokeStyle
  ctx.lineWidth = lineWidth
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  if (dash) ctx.setLineDash(dash)
  if (alpha !== undefined) ctx.globalAlpha = alpha
  ctx.stroke()
  ctx.restore()
}

/** Caminho no canvas — mesmo desenho de `mapPathsCanvas.ts` do desktop. */
function drawMapPath(
  ctx: CanvasRenderingContext2D,
  path: MapPath,
  mapWidth: number,
  mapHeight: number,
): void {
  const pts = path.points.map((p) => ({ x: p.x * mapWidth, y: p.y * mapHeight }))
  if (pts.length < 2) return
  const meta = pathStyleMeta(path.style)
  if (meta.id === 'estrada') {
    trace(ctx, pts, meta.color, path.width)
    if (meta.innerColor && meta.innerRatio) trace(ctx, pts, meta.innerColor, path.width * meta.innerRatio)
    return
  }
  const dash: [number, number] | undefined = meta.dash
    ? [path.width * meta.dash[0], path.width * meta.dash[1]]
    : undefined
  trace(ctx, pts, meta.color, path.width, dash, meta.alpha)
}

/** URL do carimbo WebP gerado na build (relativa, como no desktop). */
export function stampUrl(asset: string): string {
  const [category, file] = asset.split('/')
  return `map-stamps/${category}/${file}.webp`
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error(`imagem não carregou: ${src}`))
    img.src = src
  })
}

/**
 * Renderiza o mapa desenhado inteiro e devolve a imagem (data URL).
 * Carimbo que falhar é pulado — o mapa abre mesmo assim.
 */
export async function renderDrawnMap(
  map: WorldMap,
  grid: TerrainGrid | null,
  paths: MapPath[],
  stamps: MapStamp[],
): Promise<string> {
  const canvas = document.createElement('canvas')
  canvas.width = map.width
  canvas.height = map.height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('canvas indisponível')

  const gradient = ctx.createRadialGradient(
    map.width / 2,
    map.height / 2,
    100,
    map.width / 2,
    map.height / 2,
    Math.max(map.width, map.height) / 1.4,
  )
  gradient.addColorStop(0, '#f0e4c4')
  gradient.addColorStop(1, '#e2d0a5')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, map.width, map.height)

  if (grid) drawTerrainGrid(ctx, grid, map.width, map.height)
  for (const path of paths) drawMapPath(ctx, path, map.width, map.height)

  const images = await Promise.all(
    stamps.map(async (stamp) => {
      try {
        return { stamp, img: await loadImage(stampUrl(stamp.asset)) }
      } catch {
        return { stamp, img: null }
      }
    }),
  )
  for (const { stamp, img } of images) {
    if (!img) continue
    // Mesmo tamanho do desktop: 120px de mapa × escala, quadrado.
    const size = 120 * stamp.scale
    ctx.save()
    ctx.translate(stamp.x * map.width, stamp.y * map.height)
    ctx.rotate((stamp.rotation * Math.PI) / 180)
    ctx.scale(stamp.flip ? -1 : 1, 1)
    ctx.drawImage(img, -size / 2, -size / 2, size, size)
    ctx.restore()
  }

  return canvas.toDataURL('image/png')
}
