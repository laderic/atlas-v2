import { useEffect, useRef, useState } from 'react'
import {
  AMBIENT_EFFECTS,
  AMBIENT_LAYERS,
  AMBIENT_MIX_KEY,
  ambientActiveCount,
  parseAmbientMix,
  serializeAmbientMix,
  type AmbientLayer,
  type AmbientMix,
} from '@atlas/core/browser'
import { applyAmbientMix, playAmbientEffect } from '../lib/ambientSound'
import { useT } from '../store/locale'

/**
 * Sons de ambiente em camadas (1.0.28, ideia da análise do Cythera),
 * na Tela do mestre: chuva, vento, floresta, taverna, fogueira e rio
 * misturados com volume por camada + efeitos pontuais (trovão, porta,
 * espada, sino, rugido). Tudo gerado no app — nada baixado. O
 * interruptor desliga tudo sem perder a mistura, que fica guardada
 * e volta como estava; sair da Mesa não para o som.
 */
export function AmbientPanel() {
  const t = useT()
  const [mix, setMix] = useState<AmbientMix | null>(null)
  const saveTimer = useRef<number | undefined>(undefined)

  useEffect(() => {
    let alive = true
    void window.atlas.appSettings
      .get(AMBIENT_MIX_KEY)
      .then((result) => {
        if (alive) setMix(parseAmbientMix(result.ok ? result.data : null))
      })
      .catch(() => {
        if (alive) setMix(parseAmbientMix(null))
      })
    return () => {
      alive = false
    }
  }, [])

  const update = (next: AmbientMix) => {
    setMix(next)
    applyAmbientMix(next)
    window.clearTimeout(saveTimer.current)
    saveTimer.current = window.setTimeout(() => {
      void window.atlas.appSettings.set(AMBIENT_MIX_KEY, serializeAmbientMix(next)).catch(() => undefined)
    }, 300)
  }

  if (!mix) return null
  const active = ambientActiveCount(mix)

  const setVolume = (layer: AmbientLayer, volume: number) => {
    // Mexer num volume com o interruptor desligado liga o som:
    // é o gesto de "quero ouvir isso agora".
    update({ on: volume > 0 ? true : mix.on, volumes: { ...mix.volumes, [layer]: volume } })
  }

  return (
    <section className="card-surface flex flex-col gap-3 p-5" aria-label={t('ambient.title')} data-ambient-panel>
      <div className="flex flex-wrap items-center gap-3">
        <h4 className="font-serif text-lg">{t('ambient.title')}</h4>
        <span className="text-xs text-muted" aria-live="polite">
          {active > 0 ? t('ambient.playing', { count: active }) : t('ambient.silent')}
        </span>
        <button
          className={`btn btn-sm ml-auto ${mix.on ? 'btn-primary' : 'btn-ghost'}`}
          aria-pressed={mix.on}
          data-ambient-toggle
          onClick={() => update({ ...mix, on: !mix.on })}
        >
          {mix.on ? `⏸ ${t('ambient.off')}` : `▶ ${t('ambient.on')}`}
        </button>
      </div>
      <p className="text-sm text-muted">{t('ambient.hint')}</p>
      <div className="grid gap-x-6 gap-y-2 md:grid-cols-2">
        {AMBIENT_LAYERS.map((layer) => (
          <label key={layer} className="flex items-center gap-3 text-sm">
            <span className="w-28 shrink-0">
              {t(`ambient.layer.${layer}`)}
            </span>
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={mix.volumes[layer]}
              aria-label={t('ambient.volume', { name: t(`ambient.layer.${layer}`) })}
              data-ambient-layer={layer}
              className="min-w-0 flex-1 accent-[var(--accent)]"
              onChange={(e) => setVolume(layer, Number(e.target.value))}
            />
            <span className="w-8 shrink-0 text-right tabular-nums text-muted">{mix.volumes[layer]}</span>
          </label>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
        <span className="text-sm text-muted">{t('ambient.effects')}</span>
        {AMBIENT_EFFECTS.map((effect) => (
          <button
            key={effect}
            className="btn btn-ghost btn-sm"
            data-ambient-effect={effect}
            onClick={() => playAmbientEffect(effect)}
          >
            {t(`ambient.effect.${effect}`)}
          </button>
        ))}
      </div>
    </section>
  )
}
