/**
 * Decisão do que o botão apertado faz no mapa (0.3.5): o botão do meio
 * do mouse (button 1) sempre move o mapa — como se o usuário não
 * estivesse com nenhuma ferramenta na mão — e a ferramenta só age com
 * o botão esquerdo. O botão direito (e qualquer outro) não faz nada.
 *
 * Função pura para poder testar a decisão sem montar o React: o
 * MapsView usa o resultado dela no onMapPointerDown.
 */
export type MapPointerDownAction =
  | 'middle-pan' // botão do meio: pan do mapa, qualquer ferramenta
  | 'path' // botão esquerdo + ferramenta de caminho ativa
  | 'bucket' // botão esquerdo + balde, em mapa desenhado
  | 'mark' // botão esquerdo + marcação, em mapa desenhado
  | 'paint' // botão esquerdo + pincel de terreno ou borracha, em mapa desenhado
  | 'stamp' // botão esquerdo + pincel de carimbo, em mapa desenhado
  | 'scatter' // botão esquerdo + pincel de floresta/montanha, em mapa desenhado
  | 'left-pan' // botão esquerdo sem ferramenta: pan do fundo
  | 'ignore' // outro botão, ou sem mapa ativo

export interface MapPointerDownState {
  /** Botão do PointerEvent: 0 esquerdo, 1 meio, 2 direito. */
  button: number
  /** Se há um mapa ativo aberto. */
  hasMap: boolean
  /** Tipo do mapa ativo. */
  mapKind: 'drawn' | 'image'
  /** Ferramenta de caminho selecionada. */
  pathStyle: boolean
  /** Ferramenta de terreno selecionada. */
  terrainTool: 'brush' | 'bucket' | 'mark'
  /** Um terreno (Terra, Mar…) está escolhido no pincel. */
  terrainKind: boolean
  /** A borracha do terreno está ativa. */
  terrainEraser: boolean
  /** Um carimbo está selecionado na paleta. */
  selectedStamp: boolean
  /** Pincel de espalhar floresta/montanha na mão (1.0.23). */
  scatterBrush?: boolean
}

export function resolveMapPointerDownAction(state: MapPointerDownState): MapPointerDownAction {
  // O botão do meio vence qualquer ferramenta: mover o mapa.
  if (state.button === 1) return 'middle-pan'
  if (state.button !== 0) return 'ignore'
  if (!state.hasMap) return 'ignore'
  // Caminho vale em mapa desenhado e de imagem.
  if (state.pathStyle) return 'path'
  if (state.mapKind === 'drawn') {
    if (state.terrainTool === 'bucket') return 'bucket'
    if (state.terrainTool === 'mark') return 'mark'
    if (state.terrainKind || state.terrainEraser) return 'paint'
    if (state.selectedStamp) return 'stamp'
    if (state.scatterBrush) return 'scatter'
  }
  return 'left-pan'
}

/**
 * Seleção de vários carimbos (0.6.20): ids dos carimbos cujo centro
 * cai dentro do retângulo arrastado com Shift no mapa (coordenadas
 * relativas 0..1, cantos em qualquer ordem). É o centro que conta —
 * carimbo meio dentro/meio fora só entra se o centro estiver dentro.
 */
export function stampsInSelectionRect(
  stamps: readonly { id: string; x: number; y: number }[],
  a: { x: number; y: number },
  b: { x: number; y: number },
): string[] {
  const minX = Math.min(a.x, b.x)
  const maxX = Math.max(a.x, b.x)
  const minY = Math.min(a.y, b.y)
  const maxY = Math.max(a.y, b.y)
  return stamps.filter((s) => s.x >= minX && s.x <= maxX && s.y >= minY && s.y <= maxY).map((s) => s.id)
}

/**
 * Shift+clique num carimbo (0.6.20): soma à seleção se não estava,
 * tira da seleção se já estava — sem mexer nos outros selecionados.
 */
export function toggleStampSelection(selectedIds: readonly string[], stampId: string): string[] {
  return selectedIds.includes(stampId)
    ? selectedIds.filter((id) => id !== stampId)
    : [...selectedIds, stampId]
}
