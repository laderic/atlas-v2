import type { TerrainGrid } from '../types'
import { TERRAIN_CODES } from './terrainMeta'

/**
 * Costa automática do mapa desenhado (0.6.19) — matemática pura, sem
 * Node nem banco, importável pelo renderer e pelo mobile.
 *
 * A ideia (pedido do laderic vendo o One Tools Pro): pintar terra faz a
 * ilha se montar sozinha, com a costa nascendo na borda entre terra e
 * água. Em vez de seguir os degraus da grade célula a célula, o desenho
 * usa um CAMPO de terra suavizado (máscara de terra com blur) e extrai
 * o contorno dele por marching squares, com interpolação — a costa sai
 * orgânica, sem cara de grade. O mesmo campo em limiares mais baixos dá
 * a faixa de águas rasas e a linha de costa externa (o eco clássico dos
 * mapas de pergaminho).
 *
 * Terra = terra/floresta/deserto/neve. Água = mar ou pergaminho (0):
 * pintar terra sobre o pergaminho já forma ilha com costa, e a borracha
 * (ou o pincel de mar) apaga de volta para a água.
 */

export function isLandCode(code: number): boolean {
  return (
    code === TERRAIN_CODES.terra ||
    code === TERRAIN_CODES.floresta ||
    code === TERRAIN_CODES.deserto ||
    code === TERRAIN_CODES.neve
  )
}

export function isWaterCode(code: number): boolean {
  return !isLandCode(code)
}

/** Limiares do campo de terra: costa, eco externo e águas rasas. */
export const COAST_THRESHOLD = 0.35
export const COAST_ECHO_THRESHOLD = 0.2
export const SHALLOW_THRESHOLD = 0.1

/**
 * Campo de terra suavizado: 1 dentro da terra, 0 na água, valores
 * intermediários perto da costa. Amostras nos centros das células,
 * com uma moldura de zeros em volta (para o contorno fechar mesmo
 * quando a terra encosta na borda do mapa). O tamanho devolvido é
 * (cols+2) × (rows+2); a amostra (i, j) fica na posição de célula
 * (i - 0.5, j - 0.5) — ou seja, o centro da célula (col, row) é a
 * amostra (col+1, row+1), na coordenada (col+0.5, row+0.5).
 */
export interface LandField {
  width: number
  height: number
  values: Float32Array
}

function boxBlurPass(values: Float32Array, cols: number, rows: number): Float32Array {
  // Kernel [1,2,1] (gaussiano discreto): suaviza sem apagar ilhazinha
  // de pincel fino — com blur uniforme ela sumia do campo.
  const tmp = new Float32Array(cols * rows)
  const out = new Float32Array(cols * rows)
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const xm = x > 0 ? x - 1 : 0
      const xp = x < cols - 1 ? x + 1 : cols - 1
      tmp[y * cols + x] = (values[y * cols + xm] + 2 * values[y * cols + x] + values[y * cols + xp]) / 4
    }
  }
  for (let y = 0; y < rows; y++) {
    const ym = y > 0 ? y - 1 : 0
    const yp = y < rows - 1 ? y + 1 : rows - 1
    for (let x = 0; x < cols; x++) {
      out[y * cols + x] = (tmp[ym * cols + x] + 2 * tmp[y * cols + x] + tmp[yp * cols + x]) / 4
    }
  }
  return out
}

export function landField(grid: TerrainGrid): LandField {
  const { cols, rows } = grid
  let values: Float32Array = new Float32Array(cols * rows)
  for (let i = 0; i < cols * rows; i++) {
    values[i] = isLandCode(grid.cells[i]) ? 1 : 0
  }
  // Dois passes de blur 3×3: suaviza a grade sem apagar ilhazinha nem
  // península fina (um disco de 1 célula de raio ainda passa do limiar
  // da costa; ver testes da 0.6.19).
  values = boxBlurPass(values, cols, rows)
  values = boxBlurPass(values, cols, rows)
  const width = cols + 2
  const height = rows + 2
  const padded = new Float32Array(width * height)
  for (let y = 0; y < rows; y++) {
    padded.set(values.subarray(y * cols, (y + 1) * cols), (y + 1) * width + 1)
  }
  return { width, height, values: padded }
}

/** Valor do campo numa posição de célula (interpolação bilinear). */
export function landFieldAt(field: LandField, col: number, row: number): number {
  const x = col + 0.5
  const y = row + 0.5
  const x0 = Math.max(0, Math.min(field.width - 2, Math.floor(x)))
  const y0 = Math.max(0, Math.min(field.height - 2, Math.floor(y)))
  const fx = Math.min(1, Math.max(0, x - x0))
  const fy = Math.min(1, Math.max(0, y - y0))
  const v00 = field.values[y0 * field.width + x0]
  const v10 = field.values[y0 * field.width + x0 + 1]
  const v01 = field.values[(y0 + 1) * field.width + x0]
  const v11 = field.values[(y0 + 1) * field.width + x0 + 1]
  return v00 * (1 - fx) * (1 - fy) + v10 * fx * (1 - fy) + v01 * (1 - fx) * fy + v11 * fx * fy
}

export interface CoastPoint {
  x: number
  y: number
}

/**
 * Contornos fechados do campo num limiar, em coordenadas de célula
 * (x entre 0..cols, y entre 0..rows), via marching squares com
 * interpolação linear nas arestas e suavização de Chaikin. Cada
 * contorno é um anel fechado (o último ponto não repete o primeiro).
 * Ilha vira um anel; lago dentro da terra vira anel próprio — desenhar
 * todos com a regra even-odd recorta o lago certinho.
 */
export function coastContours(field: LandField, threshold: number): CoastPoint[][] {
  const { width, height, values } = field
  const at = (x: number, y: number) => values[y * width + x]
  // Segmentos soltos do marching squares, depois costurados pelas pontas.
  const segments: [CoastPoint, CoastPoint][] = []
  const interp = (a: number, b: number) => {
    const d = b - a
    if (Math.abs(d) < 1e-9) return 0.5
    return Math.min(1, Math.max(0, (threshold - a) / d))
  }
  for (let y = 0; y < height - 1; y++) {
    for (let x = 0; x < width - 1; x++) {
      const tl = at(x, y)
      const tr = at(x + 1, y)
      const br = at(x + 1, y + 1)
      const bl = at(x, y + 1)
      let mask = 0
      if (tl >= threshold) mask |= 8
      if (tr >= threshold) mask |= 4
      if (br >= threshold) mask |= 2
      if (bl >= threshold) mask |= 1
      if (mask === 0 || mask === 15) continue
      // Pontos de cruzamento nas 4 arestas (coords de célula: a amostra
      // (x, y) mora em (x - 0.5, y - 0.5)).
      const top: CoastPoint = { x: x - 0.5 + interp(tl, tr), y: y - 0.5 }
      const right: CoastPoint = { x: x + 0.5, y: y - 0.5 + interp(tr, br) }
      const bottom: CoastPoint = { x: x - 0.5 + interp(bl, br), y: y + 0.5 }
      const left: CoastPoint = { x: x - 0.5, y: y - 0.5 + interp(tl, bl) }
      const add = (a: CoastPoint, b: CoastPoint) => segments.push([a, b])
      switch (mask) {
        case 1:
        case 14:
          add(left, bottom)
          break
        case 2:
        case 13:
          add(bottom, right)
          break
        case 3:
        case 12:
          add(left, right)
          break
        case 4:
        case 11:
          add(top, right)
          break
        case 5: {
          // Sela: decide pelo centro.
          const center = (tl + tr + br + bl) / 4
          if (center >= threshold) {
            add(left, top)
            add(bottom, right)
          } else {
            add(left, bottom)
            add(top, right)
          }
          break
        }
        case 6:
        case 9:
          add(top, bottom)
          break
        case 7:
        case 8:
          add(left, top)
          break
        case 10: {
          const center = (tl + tr + br + bl) / 4
          if (center >= threshold) {
            add(left, bottom)
            add(top, right)
          } else {
            add(left, top)
            add(bottom, right)
          }
          break
        }
      }
    }
  }
  return stitchSegments(segments)
}

function pointKey(p: CoastPoint): string {
  return `${Math.round(p.x * 1024)},${Math.round(p.y * 1024)}`
}

/** Costura os segmentos do marching squares em anéis fechados. */
function stitchSegments(segments: [CoastPoint, CoastPoint][]): CoastPoint[][] {
  // Índice das duas pontas de cada segmento: ligar é O(1) por passo,
  // mesmo pintando num mapa enorme (redesenho a cada movimento do mouse).
  const byPoint = new Map<string, { idx: number; end: 0 | 1 }[]>()
  segments.forEach(([a, b], i) => {
    for (const [p, end] of [
      [a, 0],
      [b, 1],
    ] as [CoastPoint, 0 | 1][]) {
      const key = pointKey(p)
      const list = byPoint.get(key)
      if (list) list.push({ idx: i, end })
      else byPoint.set(key, [{ idx: i, end }])
    }
  })
  const used = new Uint8Array(segments.length)
  const rings: CoastPoint[][] = []
  for (let i = 0; i < segments.length; i++) {
    if (used[i]) continue
    used[i] = 1
    const ring: CoastPoint[] = [segments[i][0], segments[i][1]]
    // Anda ligando a ponta final ao próximo segmento que encosta nela
    // (em qualquer direção), até fechar o anel ou acabar.
    for (;;) {
      const last = ring[ring.length - 1]
      if (ring.length > 2 && pointKey(last) === pointKey(ring[0])) {
        ring.pop()
        break
      }
      const candidates = byPoint.get(pointKey(last)) ?? []
      const next = candidates.find((c) => !used[c.idx])
      if (!next) break
      used[next.idx] = 1
      ring.push(segments[next.idx][next.end === 0 ? 1 : 0])
    }
    if (ring.length >= 3) rings.push(chaikin(ring))
  }
  return rings
}

/** Suavização de Chaikin (corta os cantos) — a costa perde o ângulo da grade. */
function chaikin(ring: CoastPoint[]): CoastPoint[] {
  let pts = ring
  for (let pass = 0; pass < 2; pass++) {
    const out: CoastPoint[] = []
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i]
      const b = pts[(i + 1) % pts.length]
      out.push({ x: a.x * 0.75 + b.x * 0.25, y: a.y * 0.75 + b.y * 0.25 })
      out.push({ x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75 })
    }
    pts = out
  }
  return pts
}

/** Área de um anel (shoelace, sempre positiva), em células². */
export function ringArea(ring: CoastPoint[]): number {
  let sum = 0
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]
    const b = ring[(i + 1) % ring.length]
    sum += a.x * b.y - b.x * a.y
  }
  return Math.abs(sum) / 2
}

/**
 * Reamostra uma grade para outro tamanho (vizinho mais próximo) — é
 * como os mapas antigos (grade de 8 px) sobem para a grade fina de
 * 4 px da 0.6.19 sem perder o desenho.
 */
export function resampleGrid(grid: TerrainGrid, cols: number, rows: number): TerrainGrid {
  if (grid.cols === cols && grid.rows === rows) {
    return { cols, rows, cells: new Uint8Array(grid.cells) }
  }
  const cells = new Uint8Array(cols * rows)
  for (let y = 0; y < rows; y++) {
    const sy = Math.min(grid.rows - 1, Math.floor(((y + 0.5) / rows) * grid.rows))
    for (let x = 0; x < cols; x++) {
      const sx = Math.min(grid.cols - 1, Math.floor(((x + 0.5) / cols) * grid.cols))
      cells[y * cols + x] = grid.cells[sy * grid.cols + sx]
    }
  }
  return { cols, rows, cells }
}
