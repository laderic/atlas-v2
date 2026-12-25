import type { MapFog } from '../types'

/**
 * Névoa do mapa (0.6.39) — parte pura, sem banco: a tela pinta com
 * `paintFog` a cada movimento do pincel e salva ao soltar; o serviço
 * de mapas guarda e devolve a grade.
 */

/** Grade da névoa: 128 colunas, linhas pela proporção do mapa. */
export function fogGridSize(map: { width: number; height: number }): { cols: number; rows: number } {
  const cols = 128
  const rows = Math.max(24, Math.min(160, Math.round((cols * map.height) / Math.max(1, map.width))))
  return { cols, rows }
}

export function emptyFog(mapId: string, map: { width: number; height: number }): MapFog {
  const { cols, rows } = fogGridSize(map)
  return { mapId, cols, rows, data: Array.from({ length: rows }, () => '0'.repeat(cols)).join('\n') }
}


/**
 * Pinta (ou apaga) névoa num círculo sobre a grade — função pura, a
 * tela chama a cada movimento do pincel e salva ao soltar.
 * Coordenadas relativas ao mapa (0..1); raio também relativo à largura.
 */
export function paintFog(fog: MapFog, x: number, y: number, radius: number, erase: boolean): MapFog {
  const lines = fog.data.split('\n').map((l) => l.split(''))
  const cx = x * fog.cols
  const cy = y * fog.rows
  const rx = Math.max(1, radius * fog.cols)
  const ry = Math.max(1, radius * fog.cols * (fog.rows / fog.cols))
  const value = erase ? '0' : '1'
  for (let row = Math.max(0, Math.floor(cy - ry)); row <= Math.min(fog.rows - 1, Math.ceil(cy + ry)); row++) {
    for (let col = Math.max(0, Math.floor(cx - rx)); col <= Math.min(fog.cols - 1, Math.ceil(cx + rx)); col++) {
      const dx = (col + 0.5 - cx) / rx
      const dy = (row + 0.5 - cy) / ry
      if (dx * dx + dy * dy <= 1 && lines[row]) lines[row][col] = value
    }
  }
  return { ...fog, data: lines.map((l) => l.join('')).join('\n') }
}

/** Quantas células estão escondidas (para a tela dizer quanto falta revelar). */
export function fogHiddenCount(fog: MapFog): number {
  let n = 0
  for (const ch of fog.data) if (ch === '1') n += 1
  return n
}
