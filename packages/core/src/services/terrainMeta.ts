import type { TerrainKind } from '../types'
import type { Locale } from '../locales'
import { enTerrain, ptTerrain } from '../locales/terrain'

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

/**
 * Rótulo do terreno no idioma (0.6.7).
 *
 * A chamada antiga `terrainLabel(kind)` continua valendo e devolve o
 * rótulo em português (o que está no `TERRAIN_KINDS`); a nova é
 * `terrainLabel(locale, kind)`. Terreno desconhecido devolve o próprio
 * kind — nunca quebra a tela.
 */
export function terrainLabel(locale: Locale, kind: TerrainKind): string
export function terrainLabel(kind: TerrainKind): string
export function terrainLabel(localeOrKind: Locale | TerrainKind, kind?: TerrainKind): string {
  if (kind === undefined) {
    return TERRAIN_KINDS.find((t) => t.kind === localeOrKind)?.label ?? localeOrKind
  }
  const dict: Record<string, string> = localeOrKind === 'en' ? enTerrain : ptTerrain
  return dict[`terrain.${kind}`] ?? TERRAIN_KINDS.find((t) => t.kind === kind)?.label ?? kind
}

/* ---------------- grade de terreno (0.3.3) ---------------- */

/** Códigos das células da grade: 0 = nenhum (pergaminho). */
export const TERRAIN_CODES = { nenhum: 0, terra: 1, mar: 2, floresta: 3, deserto: 4, neve: 5 } as const

export function terrainCodeForKind(kind: TerrainKind): number {
  return TERRAIN_CODES[kind] ?? 0
}

export function terrainKindForCode(code: number): TerrainKind | null {
  switch (code) {
    case 1:
      return 'terra'
    case 2:
      return 'mar'
    case 3:
      return 'floresta'
    case 4:
      return 'deserto'
    case 5:
      return 'neve'
    default:
      return null
  }
}

/** Cor de preenchimento da célula pelo código (null = pergaminho). */
export function terrainColorByCode(code: number): string | null {
  const kind = terrainKindForCode(code)
  return kind ? terrainColor(kind) : null
}

/**
 * Tinta das bordas de terreno (0.3.4): UMA só cor para todas as
 * fronteiras — o marrom escuro dos carimbos, traço de tinta desenhado à
 * mão. Antes cada par de terrenos tinha uma faixa colorida própria
 * (costa de areia amarelada, borda de mata verde…), e o usuário achou
 * que ficava "um colorido estranho". Agora a borda é só a linha de
 * tinta, igual aos marcadores; os preenchimentos continuam nas cores
 * suaves de pergaminho.
 */
export const TERRAIN_BORDER_INK = '#4a3428'

/**
 * Código do terreno da marcação e do balde (0.3.6): o terreno
 * escolhido, 0 com a borracha, ou Terra quando nenhum terreno foi
 * escolhido. Antes, sem terreno escolhido o `terrainPaintCode` era null
 * e a marcação e o balde morriam em silêncio — o usuário clicava em
 * "Marcação", clicava no mapa e nada acontecia, sem nenhum aviso.
 * Com o fallback, a ferramenta nunca fica muda: o padrão é Terra.
 */
export function resolveAreaTerrainCode(kind: TerrainKind | null, eraser: boolean): number {
  if (eraser) return 0
  return kind ? terrainCodeForKind(kind) : terrainCodeForKind('terra')
}

/** Raio de fechamento do polígono livre (0.3.6), em px de mapa. Era 16
    — com o mapa em 33% de zoom, 16 px de mapa são ~5 px de tela, quase
    impossível de acertar. Com 32 px o primeiro ponto continua preciso,
    mas dá para fechar sem mirar pixel a pixel. */
export const MARK_CLOSE_RADIUS_PX = 32

/** O ponto está perto o bastante do primeiro vértice para fechar o
    polígono (distância em px de mapa, não em fração 0..1). */
export function isNearFirstPoint(
  point: { x: number; y: number },
  first: { x: number; y: number },
  mapWidth: number,
  mapHeight: number,
  radiusPx: number = MARK_CLOSE_RADIUS_PX,
): boolean {
  const dx = (point.x - first.x) * mapWidth
  const dy = (point.y - first.y) * mapHeight
  return Math.hypot(dx, dy) <= radiusPx
}

/**
 * Estilo da borda na fronteira entre dois terrenos diferentes — uma
 * única linha fina de tinta marrom escura ao longo da divisão, com
 * leve irregularidade de traço manual no desenho. Entre terreno e
 * pergaminho (código 0) não há borda: o terreno some suavemente no
 * pergaminho. `width` é em px de mapa.
 */
export function terrainBorderStyle(a: number, b: number): { color: string; width: number } | null {
  if (a === b) return null
  if (a === 0 || b === 0) return null
  return { color: TERRAIN_BORDER_INK, width: 2 }
}
