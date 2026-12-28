import { FONT_MAX, FONT_MIN, hasCustomFontSize, type FontScreen } from '@atlas/core/browser'
import { useT } from '../store/locale'
import { useFontSize } from '../store/fontSize'

/**
 * Botão Aa de tamanho de letra da tela (1.0.26): − e + mudam só esta
 * tela (card, capítulo ou Wiki) e a escolha fica guardada. O
 * pontinho no Aa mostra que esta tela tem ajuste próprio; clicar no
 * tamanho volta ao padrão.
 */
export function FontSizeControl({ screen }: { screen: FontScreen }) {
  const t = useT()
  const size = useFontSize((s) => s.sizes[screen])
  const bump = useFontSize((s) => s.bump)
  const reset = useFontSize((s) => s.reset)
  const custom = hasCustomFontSize(screen, size)
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full border border-line px-1.5 py-0.5 text-xs"
      data-font-control={screen}
      title={t('font.title')}
    >
      <span className="relative px-1 font-serif font-bold" aria-hidden>
        Aa
        {custom && <span className="absolute -right-0.5 -top-0.5 h-1.5 w-1.5 rounded-full bg-accent" data-font-dot />}
      </span>
      <button
        type="button"
        className="rounded px-1.5 py-0.5 hover:bg-raised disabled:opacity-40"
        aria-label={t('font.smaller')}
        disabled={size <= FONT_MIN}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => bump(screen, -1)}
      >
        −
      </button>
      <button
        type="button"
        className="min-w-8 rounded px-1 py-0.5 tabular-nums hover:bg-raised"
        aria-label={t('font.reset')}
        title={t('font.reset')}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => reset(screen)}
      >
        {size}
      </button>
      <button
        type="button"
        className="rounded px-1.5 py-0.5 hover:bg-raised disabled:opacity-40"
        aria-label={t('font.bigger')}
        disabled={size >= FONT_MAX}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => bump(screen, 1)}
      >
        +
      </button>
    </span>
  )
}
