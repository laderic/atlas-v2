import type { TerrainKind } from '../types'

/**
 * Metadados dos terrenos do pincel de mapa (0.3.2) — sem dependência de
 * Node nem de banco, então pode ser importado pelo renderer
 * (`@atlas/core/browser`). As cores são tons suaves de pergaminho, no
 * estilo do mapa de referência (Asthalia): nada de cor chapada forte — o
 * traço fica translúcido e com leve desfoque na tela, parecendo pintado
 * à mão sobre o pergaminho.
 */
export const TERRAIN_KINDS = [
  { kind: 'terra', label: 'Terra', color: '#d8c49a' },
  { kind: 'mar', label: 'Mar', color: '#a8b8a8' },
  { kind: 'floresta', label: 'Floresta', color: '#9aa87a' },
  { kind: 'deserto', label: 'Deserto', color: '#e0c184' },
  { kind: 'neve', label: 'Neve', color: '#efe9d8' },
] as const satisfies readonly { kind: TerrainKind; label: string; color: string }[]

export function isValidTerrainKind(kind: string): kind is TerrainKind {
  return (TERRAIN_KINDS as readonly { kind: string }[]).some((t) => t.kind === kind)
}

export function terrainColor(kind: TerrainKind): string {
  return TERRAIN_KINDS.find((t) => t.kind === kind)?.color ?? '#d8c49a'
}

export function terrainLabel(kind: TerrainKind): string {
  return TERRAIN_KINDS.find((t) => t.kind === kind)?.label ?? kind
}
