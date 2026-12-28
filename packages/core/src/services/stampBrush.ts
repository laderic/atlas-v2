/**
 * Pincel de carimbo (0.3.4) — matemática pura, sem Node nem banco, então
 * pode ser importada pelo renderer (`@atlas/core/browser`).
 *
 * O pincel é DETERMINÍSTICO: cada cópia colocada ao arrastar usa o tamanho
 * e a rotação que o usuário configurou na paleta, sem variação aleatória
 * (na 0.3.3 o pincel sorteava escala, rotação e espelho a cada cópia, e o
 * usuário pediu para deixar como ele colocou). O espelho só existe manual,
 * no carimbo já colocado — o pincel nunca espelha.
 */

/** Tamanho do carimbo no pincel: 0,5× a 2,5× (mesmos limites dos sliders). */
export const STAMP_BRUSH_SCALE_MIN = 0.5
export const STAMP_BRUSH_SCALE_MAX = 2.5
/** Rotação do carimbo no pincel: −180° a 180°. */
export const STAMP_BRUSH_ROTATION_MIN = -180
export const STAMP_BRUSH_ROTATION_MAX = 180

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min
  return Math.min(max, Math.max(min, value))
}

/**
 * Resolve o tamanho e a rotação com que o pincel coloca cada cópia do
 * carimbo: exatamente os valores configurados (limitados aos intervalos
 * dos sliders), sempre sem espelho. Chamar duas vezes com os mesmos
 * valores devolve sempre o mesmo resultado — nada de sorteio.
 */
export function stampBrushPlacement(
  scale: number,
  rotation: number,
): { scale: number; rotation: number; flip: boolean } {
  return {
    scale: clamp(scale, STAMP_BRUSH_SCALE_MIN, STAMP_BRUSH_SCALE_MAX),
    rotation: clamp(rotation, STAMP_BRUSH_ROTATION_MIN, STAMP_BRUSH_ROTATION_MAX),
    flip: false,
  }
}

/**
 * Pincéis de espalhar floresta e montanha (1.0.23): arrastar espalha
 * vários carimbos de pergaminho que o app já tem, com variação natural
 * de desenho, tamanho, posição, rotação leve e espelho — para a mata e
 * a cordilheira não virarem fileira de carimbo repetido. O que nasce é
 * carimbo normal (`map_stamps` de sempre): selecionar, mover, apagar,
 * exportar e save antigo não mudam nada.
 *
 * A matemática é pura e recebe o sorteio por parâmetro: a tela passa o
 * `Math.random` e o teste passa um sorteio com semente, provando o
 * comportamento sem depender da sorte do dia.
 */
export type ScatterBrushKind = 'forest' | 'mountain'

export interface ScatterStampPlacement {
  asset: string
  x: number
  y: number
  scale: number
  rotation: number
  flip: boolean
}

/** Tamanho do pincel de espalhar, em px de mapa (diâmetro da área). */
export const SCATTER_BRUSH_PX_MIN = 50
export const SCATTER_BRUSH_PX_MAX = 240
/** Densidade do pincel de espalhar: 1 (ralo) a 10 (fechado). */
export const SCATTER_DENSITY_MIN = 1
export const SCATTER_DENSITY_MAX = 10

/**
 * Desenhos de cada pincel, com repetição = peso no sorteio: árvore e
 * montanha "comuns" aparecem mais; bosque fechado, cordilheira e pico
 * nevado são o tempero ocasional. Árvore morta/seca, palmeira,
 * cogumelo e monte com caverna ficam de fora — são carimbo de lugar
 * especial, não de mata/cordilheira genérica.
 */
export const SCATTER_BRUSH_ASSETS: Record<ScatterBrushKind, readonly string[]> = {
  forest: [
    'floresta/pinheiro',
    'floresta/pinheiro',
    'floresta/pinheiro',
    'floresta/pinheiro-alto',
    'floresta/pinheiro-alto',
    'floresta/pinheiro-forte',
    'floresta/pinheiro-forte',
    'floresta/pinheiro-jovem',
    'floresta/pinheiro-jovem',
    'floresta/carvalho-grande',
    'floresta/carvalho-grande',
    'floresta/carvalho-folhas',
    'floresta/carvalho-folhas',
    'floresta/carvalho-redondo',
    'floresta/arvore-redonda',
    'floresta/bosque-pinheiros',
    'floresta/bosque-carvalhos',
    'floresta/arbusto',
  ],
  mountain: [
    'montanhas/montanha-media',
    'montanhas/montanha-media',
    'montanhas/montanha-media',
    'montanhas/montanha-grande',
    'montanhas/montanha-grande',
    'montanhas/montanha-baixa',
    'montanhas/montanha-baixa',
    'montanhas/montanha-arredondada',
    'montanhas/montanha-arredondada',
    'montanhas/montanha-rochosa',
    'montanhas/montanha-rochosa',
    'montanhas/montanhas-gemeas',
    'montanhas/montanha-tres-picos',
    'montanhas/cordilheira-tres-picos',
    'montanhas/pico-rochoso',
    'montanhas/montanha-nevada',
    'montanhas/pico-nevado',
  ],
}

function clampScatterBrushPx(brushPx: number): number {
  return clamp(brushPx, SCATTER_BRUSH_PX_MIN, SCATTER_BRUSH_PX_MAX)
}

function clampScatterDensity(density: number): number {
  return clamp(density, SCATTER_DENSITY_MIN, SCATTER_DENSITY_MAX)
}

/**
 * Distância entre um centro de espalhamento e o próximo ao longo do
 * arrasto: pincel maior espaça mais; densidade maior aproxima. É o
 * que impede o arrasto rápido de deixar buraco e o arrasto lento de
 * empilhar tudo no mesmo lugar.
 */
export function scatterBrushSpacingPx(kind: ScatterBrushKind, brushPx: number, density: number): number {
  const px = clampScatterBrushPx(brushPx)
  const d = clampScatterDensity(density)
  const factor = kind === 'forest' ? 0.52 : 0.72
  return clamp((px * factor) / Math.sqrt(d / 5), 22, 170)
}

/**
 * Centros de espalhamento entre dois pontos do arrasto, um a cada
 * `spacingPx`: arrasto rápido ganha centros intermediários (sem
 * buraco) e o resto que não completou um espaçamento fica guardado no
 * `lastAnchor` para o próximo movimento continuar de onde parou.
 */
export function scatterBrushAnchors(
  from: { x: number; y: number },
  to: { x: number; y: number },
  mapWidth: number,
  mapHeight: number,
  spacingPx: number,
): { anchors: { x: number; y: number }[]; lastAnchor: { x: number; y: number } } {
  const dx = (to.x - from.x) * mapWidth
  const dy = (to.y - from.y) * mapHeight
  const distance = Math.hypot(dx, dy)
  const spacing = Math.max(1, spacingPx)
  if (!(distance >= spacing)) return { anchors: [], lastAnchor: from }
  const count = Math.floor(distance / spacing)
  const anchors: { x: number; y: number }[] = []
  for (let i = 1; i <= count; i++) {
    const f = (spacing * i) / distance
    anchors.push({ x: from.x + (to.x - from.x) * f, y: from.y + (to.y - from.y) * f })
  }
  return { anchors, lastAnchor: anchors[anchors.length - 1] }
}

/**
 * Os carimbos de um centro de espalhamento: quantidade pela densidade,
 * posição sorteada dentro do círculo do pincel (nunca fora do mapa —
 * candidato fora é descartado, não grudado na borda), desenho sorteado
 * com peso, tamanho variando em volta do tamanho do pincel, rotação
 * leve (árvore e montanha continuam de pé) e espelho ocasional.
 * Candidato perto demais de um carimbo já planejado nesta passada é
 * tentado de novo em outro lugar: sobrepor pode, empilhar no mesmo
 * centro não. Devolve ordenado de cima para baixo, para o carimbo de
 * baixo (mais perto de quem olha) desenhar por cima do de cima.
 */
export function scatterStampPlacements({
  kind,
  center,
  mapWidth,
  mapHeight,
  brushPx,
  density,
  random = Math.random,
  existing = [],
}: {
  kind: ScatterBrushKind
  center: { x: number; y: number }
  mapWidth: number
  mapHeight: number
  brushPx: number
  density: number
  random?: () => number
  existing?: readonly { x: number; y: number }[]
}): ScatterStampPlacement[] {
  const px = clampScatterBrushPx(brushPx)
  const d = clampScatterDensity(density)
  const assets = SCATTER_BRUSH_ASSETS[kind]
  const wanted = kind === 'forest' ? Math.round(1.2 + d * 0.55) : Math.round(0.7 + d * 0.35)
  const radiusPx = px * (kind === 'forest' ? 0.46 : 0.42)
  const minDistancePx =
    (kind === 'forest' ? Math.max(16, px * 0.2) : Math.max(24, px * 0.34)) / Math.sqrt(d / 5)
  const baseScale = kind === 'forest' ? px / 210 : px / 155
  const placements: ScatterStampPlacement[] = []
  const planned = [...existing]
  for (let i = 0; i < wanted; i++) {
    for (let attempt = 0; attempt < 14; attempt++) {
      const angle = random() * Math.PI * 2
      const radius = Math.sqrt(random()) * radiusPx
      const x = center.x + (Math.cos(angle) * radius) / mapWidth
      const y = center.y + (Math.sin(angle) * radius) / mapHeight
      if (x < 0 || x > 1 || y < 0 || y > 1) continue
      const tooClose = planned.some(
        (p) => Math.hypot((x - p.x) * mapWidth, (y - p.y) * mapHeight) < minDistancePx,
      )
      if (tooClose) continue
      const asset = assets[Math.min(assets.length - 1, Math.floor(random() * assets.length))]
      const scaleVariation = kind === 'forest' ? 0.78 + random() * 0.5 : 0.82 + random() * 0.4
      const rotationRange = kind === 'forest' ? 16 : 10
      placements.push({
        asset,
        x,
        y,
        scale: clamp(baseScale * scaleVariation, 0.3, 1.8),
        rotation: (random() - 0.5) * rotationRange,
        flip: random() < 0.5,
      })
      planned.push({ x, y })
      break
    }
  }
  return placements.sort((a, b) => a.y - b.y)
}
