import type { TerrainGrid, TerrainKind } from '../types'
import { terrainCodeForKind } from './terrainMeta'

/**
 * Grade de terreno (0.3.3) — matemática pura, sem Node nem banco, então
 * pode ser importada pelo renderer (`@atlas/core/browser`).
 *
 * Cada mapa desenhado tem uma grade de células (~8 px sobre o tamanho do
 * mapa). Pintar define o terreno das células; pintar água por cima de
 * terra SUBSTITUI as células, e a divisão aparece sozinha nas fronteiras.
 * A grade é serializada de forma compacta: uma string por linha, com um
 * char '0'..'5' por célula.
 */

/** Lado da célula em px de mapa (equilibra detalhe e tamanho no banco).
    Na 0.6.19 caiu de 8 para 4: com a costa automática, a grade fina é o
    que deixa pintar baía, península e ilhazinha sem degrau. Grades
    antigas são reamostradas na abertura (ver `getOrCreateTerrainGrid`). */
export const TERRAIN_CELL_PX = 4

/** Dimensões da grade de um mapa desenhado (pelo menos 1×1). */
export function gridDimensionsForMap(width: number, height: number): { cols: number; rows: number } {
  return {
    cols: Math.max(1, Math.round(width / TERRAIN_CELL_PX)),
    rows: Math.max(1, Math.round(height / TERRAIN_CELL_PX)),
  }
}

export function createEmptyGrid(cols: number, rows: number): TerrainGrid {
  if (!Number.isInteger(cols) || !Number.isInteger(rows) || cols < 1 || rows < 1) {
    throw new Error('terrain-grid-tamanho-invalido')
  }
  return { cols, rows, cells: new Uint8Array(cols * rows) }
}

export function cloneGrid(grid: TerrainGrid): TerrainGrid {
  return { cols: grid.cols, rows: grid.rows, cells: new Uint8Array(grid.cells) }
}

export function gridCell(grid: TerrainGrid, col: number, row: number): number {
  if (col < 0 || row < 0 || col >= grid.cols || row >= grid.rows) return 0
  return grid.cells[row * grid.cols + col]
}

function setCell(grid: TerrainGrid, col: number, row: number, code: number): void {
  if (col < 0 || row < 0 || col >= grid.cols || row >= grid.rows) return
  grid.cells[row * grid.cols + col] = code
}

/**
 * Pinta um disco de células centrado em (col, row) — em coordenadas de
 * célula, com raio em células (pode ser fracionário). `code` 0 apaga
 * (volta para pergaminho).
 */
export function paintDisc(grid: TerrainGrid, col: number, row: number, radiusCells: number, code: number): void {
  const r = Math.max(0, radiusCells)
  const c0 = Math.max(0, Math.floor(col - r))
  const c1 = Math.min(grid.cols - 1, Math.ceil(col + r))
  const r0 = Math.max(0, Math.floor(row - r))
  const r1 = Math.min(grid.rows - 1, Math.ceil(row + r))
  for (let y = r0; y <= r1; y++) {
    for (let x = c0; x <= c1; x++) {
      const dx = x + 0.5 - col
      const dy = y + 0.5 - row
      if (dx * dx + dy * dy <= r * r) setCell(grid, x, y, code)
    }
  }
}

/** Pinta uma linha de discos entre dois pontos (em coords de célula). */
export function paintLine(
  grid: TerrainGrid,
  col0: number,
  row0: number,
  col1: number,
  row1: number,
  radiusCells: number,
  code: number,
): void {
  const dist = Math.hypot(col1 - col0, row1 - row0)
  const steps = Math.max(1, Math.ceil(dist / Math.max(0.5, radiusCells / 2)))
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    paintDisc(grid, col0 + (col1 - col0) * t, row0 + (row1 - row0) * t, radiusCells, code)
  }
}

/** Raio do pincel em células, a partir do tamanho em px de mapa. */
export function brushRadiusCells(brushPx: number, mapWidth: number, cols: number): number {
  const cellPx = mapWidth / cols
  return Math.max(0.5, brushPx / 2 / cellPx)
}

/** Serializa a grade: uma linha por linha da grade, chars '0'..'5'. */
export function serializeGrid(grid: TerrainGrid): string {
  const lines: string[] = []
  for (let row = 0; row < grid.rows; row++) {
    let line = ''
    for (let col = 0; col < grid.cols; col++) {
      line += String(grid.cells[row * grid.cols + col])
    }
    lines.push(line)
  }
  return lines.join('\n')
}

/** Desserializa — falha com 'terrain-grid-invalido' se o formato não bater. */
export function deserializeGrid(data: string, cols: number, rows: number): TerrainGrid {
  if (typeof data !== 'string') throw new Error('terrain-grid-invalido')
  const lines = data.split('\n')
  if (lines.length !== rows) throw new Error('terrain-grid-invalido: número de linhas diferente do esperado')
  const grid = createEmptyGrid(cols, rows)
  for (let row = 0; row < rows; row++) {
    const line = lines[row]
    if (line.length !== cols) throw new Error('terrain-grid-invalido: linha com tamanho diferente do esperado')
    for (let col = 0; col < cols; col++) {
      const code = line.charCodeAt(col) - 48
      if (code < 0 || code > 5) throw new Error('terrain-grid-invalido: código de terreno desconhecido')
      grid.cells[row * cols + col] = code
    }
  }
  return grid
}

/** Contagem de células com cada código (para testes e depuração). */
export function countGridCells(grid: TerrainGrid): Record<number, number> {
  const counts: Record<number, number> = {}
  for (const code of grid.cells) counts[code] = (counts[code] ?? 0) + 1
  return counts
}

/** Fronteira entre dois terrenos diferentes, em coordenadas de célula. */
export interface TerrainBorder {
  /** Extremidades da aresta compartilhada (coordenadas de célula). */
  x1: number
  y1: number
  x2: number
  y2: number
  /** Códigos dos dois lados. */
  a: number
  b: number
}

/**
 * Detecta as fronteiras da grade: cada par de células vizinhas
 * (direita e abaixo) com códigos diferentes gera uma aresta. É a partir
 * daqui que o desenho traça a borda (costa, borda de mata, …).
 */
export function terrainBorders(grid: TerrainGrid): TerrainBorder[] {
  const borders: TerrainBorder[] = []
  for (let row = 0; row < grid.rows; row++) {
    for (let col = 0; col < grid.cols; col++) {
      const code = grid.cells[row * grid.cols + col]
      if (col + 1 < grid.cols) {
        const right = grid.cells[row * grid.cols + col + 1]
        if (right !== code) {
          borders.push({ x1: col + 1, y1: row, x2: col + 1, y2: row + 1, a: code, b: right })
        }
      }
      if (row + 1 < grid.rows) {
        const below = grid.cells[(row + 1) * grid.cols + col]
        if (below !== code) {
          borders.push({ x1: col, y1: row + 1, x2: col + 1, y2: row + 1, a: code, b: below })
        }
      }
    }
  }
  return borders
}

/** Código de uma posição relativa (0..1) do mapa na grade. */
export function gridCodeAt(grid: TerrainGrid, x: number, y: number): number {
  const col = Math.min(grid.cols - 1, Math.max(0, Math.floor(x * grid.cols)))
  const row = Math.min(grid.rows - 1, Math.max(0, Math.floor(y * grid.rows)))
  return grid.cells[row * grid.cols + col]
}

/** Converte um terreno (kind) para código — atalho usado pelo renderer. */
export function terrainKindCode(kind: TerrainKind): number {
  return terrainCodeForKind(kind)
}

/* ---------------- balde e marcação (0.3.4) ---------------- */

/**
 * Balde (flood fill): preenche a região CONTÍGUA de células com o mesmo
 * código da célula de partida com `code`. Clicar no meio de um lago de
 * terra pinta só aquele lago — a terra do outro lado do mar não muda.
 * Não faz nada quando a região já tem o código pedido. Devolve quantas
 * células foram pintadas.
 */
export function floodFill(grid: TerrainGrid, col: number, row: number, code: number): number {
  const startCol = Math.floor(col)
  const startRow = Math.floor(row)
  if (startCol < 0 || startRow < 0 || startCol >= grid.cols || startRow >= grid.rows) return 0
  const target = grid.cells[startRow * grid.cols + startCol]
  if (target === code) return 0
  let filled = 0
  const stack: [number, number][] = [[startCol, startRow]]
  const seen = new Uint8Array(grid.cols * grid.rows)
  seen[startRow * grid.cols + startCol] = 1
  while (stack.length > 0) {
    const [c, r] = stack.pop() as [number, number]
    if (grid.cells[r * grid.cols + c] !== target) continue
    grid.cells[r * grid.cols + c] = code
    filled++
    if (c > 0 && !seen[r * grid.cols + c - 1]) {
      seen[r * grid.cols + c - 1] = 1
      stack.push([c - 1, r])
    }
    if (c + 1 < grid.cols && !seen[r * grid.cols + c + 1]) {
      seen[r * grid.cols + c + 1] = 1
      stack.push([c + 1, r])
    }
    if (r > 0 && !seen[(r - 1) * grid.cols + c]) {
      seen[(r - 1) * grid.cols + c] = 1
      stack.push([c, r - 1])
    }
    if (r + 1 < grid.rows && !seen[(r + 1) * grid.cols + c]) {
      seen[(r + 1) * grid.cols + c] = 1
      stack.push([c, r + 1])
    }
  }
  return filled
}

/** O centro de uma célula está dentro do polígono? (ray casting). */
export function pointInPolygon(x: number, y: number, points: { x: number; y: number }[]): boolean {
  let inside = false
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const xi = points[i].x
    const yi = points[i].y
    const xj = points[j].x
    const yj = points[j].y
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

/**
 * Preenche a área de dentro de um polígono (pontos relativos 0..1) com
 * `code`. A célula entra quando o seu centro está dentro do polígono.
 * Devolve quantas células foram pintadas. Polígono com menos de 3
 * vértices não pinta nada.
 */
export function fillPolygon(grid: TerrainGrid, points: { x: number; y: number }[], code: number): number {
  if (points.length < 3) return 0
  const xs = points.map((p) => p.x)
  const ys = points.map((p) => p.y)
  const x0 = Math.max(0, Math.floor(Math.min(...xs) * grid.cols))
  const x1 = Math.min(grid.cols - 1, Math.ceil(Math.max(...xs) * grid.cols))
  const y0 = Math.max(0, Math.floor(Math.min(...ys) * grid.rows))
  const y1 = Math.min(grid.rows - 1, Math.ceil(Math.max(...ys) * grid.rows))
  let filled = 0
  for (let row = y0; row <= y1; row++) {
    for (let col = x0; col <= x1; col++) {
      const cx = (col + 0.5) / grid.cols
      const cy = (row + 0.5) / grid.rows
      if (pointInPolygon(cx, cy, points)) {
        setCell(grid, col, row, code)
        filled++
      }
    }
  }
  return filled
}

/** Preenche o retângulo entre dois cantos opostos (relativos 0..1). */
export function fillRect(
  grid: TerrainGrid,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  code: number,
): number {
  const left = Math.min(x0, x1)
  const right = Math.max(x0, x1)
  const top = Math.min(y0, y1)
  const bottom = Math.max(y0, y1)
  const c0 = Math.max(0, Math.floor(left * grid.cols))
  const c1 = Math.min(grid.cols - 1, Math.ceil(right * grid.cols) - 1)
  const r0 = Math.max(0, Math.floor(top * grid.rows))
  const r1 = Math.min(grid.rows - 1, Math.ceil(bottom * grid.rows) - 1)
  let filled = 0
  for (let row = r0; row <= r1; row++) {
    for (let col = c0; col <= c1; col++) {
      setCell(grid, col, row, code)
      filled++
    }
  }
  return filled
}

/** Preenche a elipse de centro (cx, cy) e raios (rx, ry) relativos. */
export function fillEllipse(
  grid: TerrainGrid,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  code: number,
): number {
  if (rx <= 0 || ry <= 0) return 0
  const c0 = Math.max(0, Math.floor((cx - rx) * grid.cols))
  const c1 = Math.min(grid.cols - 1, Math.ceil((cx + rx) * grid.cols) - 1)
  const r0 = Math.max(0, Math.floor((cy - ry) * grid.rows))
  const r1 = Math.min(grid.rows - 1, Math.ceil((cy + ry) * grid.rows) - 1)
  let filled = 0
  for (let row = r0; row <= r1; row++) {
    for (let col = c0; col <= c1; col++) {
      const dx = (col + 0.5) / grid.cols - cx
      const dy = (row + 0.5) / grid.rows - cy
      if ((dx * dx) / (rx * rx) + (dy * dy) / (ry * ry) <= 1) {
        setCell(grid, col, row, code)
        filled++
      }
    }
  }
  return filled
}
