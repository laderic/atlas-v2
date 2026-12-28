import { useState } from 'react'
import {
  DECOR_BACKGROUNDS,
  DECOR_FRAMES,
  DECOR_STICKERS,
  decorStickerPath,
  type CardDecor,
} from '@atlas/core/browser'
import { decorStyle, decorSwatchStyle } from '../lib/cardDecorStyle'
import { useT } from '../store/locale'

/**
 * Decorar o card (1.0.35): moldura, cor de fundo e adesivo escolhidos
 * por grade de miniaturas (regra do laderic: imagem sempre pela
 * grade, nunca por lista de títulos), com prévia ao vivo.
 */
export function CardDecorButton({
  decor,
  onChange,
}: {
  decor: CardDecor
  onChange: (decor: CardDecor) => void
}) {
  const t = useT()
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        type="button"
        className="shrink-0 rounded border border-line px-3 py-1.5 text-sm hover:bg-raised"
        data-decor-open
        onClick={() => setOpen(true)}
      >
        {t('decor.open')}
      </button>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={t('decor.title')}
          data-decor-modal
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setOpen(false)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setOpen(false)
          }}
        >
          <div className="max-h-[90vh] w-full max-w-lg overflow-auto rounded-xl border border-line bg-panel p-5 shadow-xl">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="font-serif text-xl">{t('decor.title')}</h2>
              <button className="rounded px-2 py-1 text-muted hover:text-ink" onClick={() => setOpen(false)} aria-label={t('common.close')}>
                ×
              </button>
            </div>
            <p className="text-sm text-muted">{t('decor.intro')}</p>

            <div
              className="card-surface relative mt-4 overflow-hidden rounded-xl p-4"
              style={decorStyle(decor, true)}
              data-decor-preview
            >
              <p className="font-serif text-lg">Aa</p>
              <p className="text-sm text-muted">Lorem ipsum dolor sit amet.</p>
              {decorStickerPath(decor.sticker) && (
                <img
                  src={decorStickerPath(decor.sticker)!}
                  alt=""
                  className="pointer-events-none absolute right-2 top-2 h-12 w-12 object-contain"
                />
              )}
            </div>

            <h3 className="mt-4 text-sm font-medium text-muted">{t('decor.frame')}</h3>
            <div className="mt-2 grid grid-cols-4 gap-2" data-decor-frames>
              {DECOR_FRAMES.map((id) => (
                <button
                  key={id}
                  className={`flex h-16 flex-col items-center justify-center gap-1 rounded-lg bg-raised text-xs ${decor.frame === id ? 'ring-2 ring-accent' : ''}`}
                  style={decorSwatchStyle('frame', id)}
                  data-decor-frame={id}
                  aria-pressed={decor.frame === id}
                  onClick={() => onChange({ ...decor, frame: id })}
                >
                  <span className="font-serif text-base">Aa</span>
                  {id === 'none' ? t('decor.none') : t(`decor.frame.${id}`)}
                </button>
              ))}
            </div>

            <h3 className="mt-4 text-sm font-medium text-muted">{t('decor.background')}</h3>
            <div className="mt-2 grid grid-cols-4 gap-2" data-decor-backgrounds>
              {DECOR_BACKGROUNDS.map((id) => (
                <button
                  key={id}
                  className={`flex h-16 flex-col items-center justify-center gap-1 rounded-lg bg-raised text-xs ${decor.background === id ? 'ring-2 ring-accent' : ''}`}
                  style={decorSwatchStyle('background', id)}
                  data-decor-background={id}
                  aria-pressed={decor.background === id}
                  onClick={() => onChange({ ...decor, background: id })}
                >
                  <span className="font-serif text-base">Aa</span>
                  {id === 'none' ? t('decor.none') : t(`decor.background.${id}`)}
                </button>
              ))}
            </div>

            <h3 className="mt-4 text-sm font-medium text-muted">{t('decor.sticker')}</h3>
            <div className="mt-2 grid grid-cols-5 gap-2" data-decor-stickers>
              {DECOR_STICKERS.map((id) => (
                <button
                  key={id}
                  className={`flex h-16 items-center justify-center rounded-lg bg-[#f3e5c3] text-xs text-[#3b2a1a] ${decor.sticker === id ? 'ring-2 ring-accent' : ''}`}
                  data-decor-sticker={id}
                  aria-pressed={decor.sticker === id}
                  aria-label={id === 'none' ? t('decor.none') : id.split('/')[1]}
                  onClick={() => onChange({ ...decor, sticker: id })}
                >
                  {decorStickerPath(id) ? (
                    <img src={decorStickerPath(id)!} alt="" className="h-12 w-12 object-contain" loading="lazy" />
                  ) : (
                    t('decor.none')
                  )}
                </button>
              ))}
            </div>

            <div className="mt-5 flex justify-end">
              <button className="rounded bg-accent px-4 py-2 font-medium text-accent-ink" data-decor-done onClick={() => setOpen(false)}>
                {t('decor.done')}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
