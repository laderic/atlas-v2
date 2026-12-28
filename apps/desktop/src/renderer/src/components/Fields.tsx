import type { ReactNode } from 'react'

/**
 * Caixinhas do app (0.6.61, item 11 da análise): um jeito só de
 * escolher cor e de mostrar abas, em vez de cada tela montar o seu.
 * O seletor de cor do sistema continua sendo o do sistema — o que
 * se unifica é o gatilho: amostras opcionais, botão "sem cor",
 * tamanho único e o hex ao lado quando a tela pede.
 */

export function ColorField({
  value,
  onChange,
  onBlur,
  ariaLabel,
  swatches,
  swatchAriaLabel,
  allowNone = false,
  noneLabel,
  showHex = false,
  fallback = '#b5542d',
}: {
  /** Cor atual em hex, ou '' para "sem cor" (com allowNone). */
  value: string
  onChange: (color: string) => void
  onBlur?: () => void
  ariaLabel: string
  /** Amostras rápidas antes do seletor livre. */
  swatches?: string[]
  swatchAriaLabel?: (color: string) => string
  allowNone?: boolean
  noneLabel?: string
  showHex?: boolean
  /** Cor mostrada no seletor quando value é ''. */
  fallback?: string
}) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5" data-color-field>
      {allowNone && (
        <button
          type="button"
          className={`flex h-8 w-8 items-center justify-center rounded-full border text-sm ${value === '' ? 'border-accent ring-2 ring-accent' : 'border-line text-muted'}`}
          onClick={() => onChange('')}
          aria-label={noneLabel}
          title={noneLabel}
        >
          ∅
        </button>
      )}
      {swatches?.map((c) => (
        <button
          key={c}
          type="button"
          className={`h-8 w-8 rounded-full border ${value === c ? 'border-accent ring-2 ring-accent' : 'border-line'}`}
          style={{ background: c }}
          onClick={() => onChange(c)}
          aria-label={swatchAriaLabel ? swatchAriaLabel(c) : c}
          title={c}
        />
      ))}
      <input
        type="color"
        className="h-8 w-10 shrink-0 cursor-pointer rounded border border-line bg-raised p-0.5"
        value={value === '' ? fallback : value}
        aria-label={ariaLabel}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onBlur}
      />
      {showHex && value !== '' && <span className="text-xs text-muted">{value}</span>}
    </span>
  )
}

export interface TabItem<T extends string> {
  id: T
  label: ReactNode
}

/**
 * Abas do app: pílulas (padrão) ou segmentado. Só apresentação —
 * quem guarda a aba escolhida é a tela. `dataAttr` preserva os
 * atributos que testes e automação já usam (data-mesa-tab etc.).
 */
export function Tabs<T extends string>({
  items,
  value,
  onChange,
  ariaLabel,
  variant = 'pill',
  dataAttr,
  className = '',
}: {
  items: TabItem<T>[]
  value: T
  onChange: (id: T) => void
  ariaLabel: string
  variant?: 'pill' | 'segmented' | 'boxed'
  dataAttr?: string
  className?: string
}) {
  const wrap =
    variant === 'segmented'
      ? 'flex gap-1 rounded-lg bg-raised p-1'
      : variant === 'boxed'
        ? 'flex flex-wrap items-center gap-1 self-start rounded-xl border border-line bg-panel p-1'
        : 'flex flex-wrap items-center gap-1'
  return (
    <div className={`${wrap} ${className}`} role="tablist" aria-label={ariaLabel}>
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          role="tab"
          aria-selected={value === item.id}
          {...(dataAttr ? { [dataAttr]: item.id } : {})}
          className={
            variant === 'pill'
              ? `rounded-full px-4 py-1.5 text-sm ${value === item.id ? 'bg-accent font-medium text-accent-ink' : 'border border-line text-muted hover:bg-raised hover:text-ink'}`
              : `${variant === 'segmented' ? 'flex-1 rounded-md px-2' : 'rounded-lg px-4'} py-1.5 text-sm font-medium ${value === item.id ? 'bg-accent text-accent-ink' : 'text-muted hover:bg-raised hover:text-ink'}`
          }
          onClick={() => onChange(item.id)}
        >
          {item.label}
        </button>
      ))}
    </div>
  )
}
