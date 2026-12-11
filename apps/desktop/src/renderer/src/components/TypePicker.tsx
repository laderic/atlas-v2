import type { CardType } from '@atlas/core'
import { GLYPHS } from '../lib/typeGlyphs'

function TypeGlyph({ type }: { type: CardType | null }) {
  const paths = type?.icon ? GLYPHS[type.icon] : undefined
  if (!paths) {
    return (
      <span className="flex h-12 w-12 items-center justify-center rounded-full font-serif text-2xl" style={{ background: type?.color ?? 'var(--muted)', color: '#12141c' }}>
        {(type?.name ?? '?').trim().charAt(0).toUpperCase() || '?'}
      </span>
    )
  }
  return (
    <span className="flex h-12 w-12 items-center justify-center rounded-full" style={{ background: type?.color ?? 'var(--muted)', color: '#12141c' }}>
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        {paths.split('|').map((d, i) => (
          <path key={i} d={d} />
        ))}
      </svg>
    </span>
  )
}

/**
 * Escolha do tipo ao criar um card (0.2.2): uma grade visual, um cartão por
 * tipo, com símbolo e nome embaixo. Clicar cria o card daquele tipo.
 * Tipos customizados aparecem também, com um símbolo genérico (a inicial).
 */
export function TypePicker({
  types,
  onPick,
  onClose,
}: {
  types: CardType[]
  onPick: (typeId: string | null) => void
  onClose: () => void
}) {
  const tiles: (CardType | null)[] = [...types, null]
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-label="Escolher o tipo do card" onClick={onClose}>
      <div className="w-full max-w-lg rounded-xl border border-line bg-panel p-5" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-serif text-xl">Que tipo de card é este?</h2>
          <button className="rounded px-2 py-1 text-muted hover:text-ink" onClick={onClose} aria-label="Fechar">
            ×
          </button>
        </div>
        <div className="grid grid-cols-3 gap-3">
          {tiles.map((t) => (
            <button
              key={t?.id ?? 'sem-tipo'}
              className="flex flex-col items-center gap-2 rounded-xl border border-line bg-raised px-3 py-4 hover:border-accent"
              onClick={() => onPick(t?.id ?? null)}
            >
              <TypeGlyph type={t} />
              <span className="text-sm font-medium">{t?.name ?? 'Sem tipo'}</span>
            </button>
          ))}
        </div>
        <p className="mt-4 text-xs text-muted">Dá para trocar o tipo depois, dentro do editor do card.</p>
      </div>
    </div>
  )
}
