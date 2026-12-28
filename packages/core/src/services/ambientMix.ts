/**
 * Sons de ambiente em camadas na Mesa (1.0.28, ideia da análise do
 * Cythera): misturar chuva, vento, floresta, taverna, fogueira e rio
 * com volume por camada, mais efeitos pontuais. Os sons são gerados
 * no app com WebAudio (como o som dos dados) — nada de baixar de
 * servidor nem licença duvidosa. A mistura fica guardada nas
 * configurações do app e volta como estava.
 */

export type AmbientLayer = 'rain' | 'wind' | 'forest' | 'tavern' | 'fire' | 'river'
export type AmbientEffect = 'thunder' | 'door' | 'sword' | 'bell' | 'roar'

export const AMBIENT_LAYERS: readonly AmbientLayer[] = ['rain', 'wind', 'forest', 'tavern', 'fire', 'river']
export const AMBIENT_EFFECTS: readonly AmbientEffect[] = ['thunder', 'door', 'sword', 'bell', 'roar']

export const AMBIENT_MIX_KEY = 'ambient.mix'

export interface AmbientMix {
  /** Interruptor geral: desliga tudo sem perder a mistura. */
  on: boolean
  /** Volume de cada camada, 0–100 (0 = camada desligada). */
  volumes: Record<AmbientLayer, number>
}

export const AMBIENT_DEFAULT_MIX: AmbientMix = {
  on: false,
  volumes: { rain: 0, wind: 0, forest: 0, tavern: 0, fire: 0, river: 0 },
}

function clampVolume(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(n)) return 0
  return Math.max(0, Math.min(100, Math.round(n)))
}

/** Lê a mistura guardada; lixo vira a mistura padrão desligada. */
export function parseAmbientMix(raw: string | null | undefined): AmbientMix {
  if (!raw) return { on: false, volumes: { ...AMBIENT_DEFAULT_MIX.volumes } }
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>
    const volumes = (parsed.volumes ?? {}) as Record<string, unknown>
    return {
      on: parsed.on === true,
      volumes: Object.fromEntries(AMBIENT_LAYERS.map((layer) => [layer, clampVolume(volumes[layer])])) as Record<
        AmbientLayer,
        number
      >,
    }
  } catch {
    return { on: false, volumes: { ...AMBIENT_DEFAULT_MIX.volumes } }
  }
}

export function serializeAmbientMix(mix: AmbientMix): string {
  return JSON.stringify(mix)
}

/** Quantas camadas estão soando (interruptor ligado e volume > 0). */
export function ambientActiveCount(mix: AmbientMix): number {
  if (!mix.on) return 0
  return AMBIENT_LAYERS.filter((layer) => mix.volumes[layer] > 0).length
}
