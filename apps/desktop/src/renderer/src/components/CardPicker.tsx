import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { cardBaseImagePath, matchesCardQuery, stripSecretText } from '@atlas/core/browser'
import type { CardSummary } from '@atlas/core'
import { isVideoMedia, mediaUrl, thumbUrl } from '../lib/media'
import { TypeFallback } from '../lib/typeGlyphs'
import { coverStyleOf } from '../lib/coverAdjustStyle'
import { useT } from '../store/locale'
import { useWorkspace } from '../store/workspace'

/**
 * Escolher card (1.0.9, Fase 3 item 9): um seletor só para o app
 * inteiro — busca por nome/apelido e cada linha com foto (capa ou
 * imagem base do tipo), nome e tipo. Antes cada tela reinventava:
 * `<select>` de texto puro sem busca (campo de referência/família,
 * zona, evento, missão, ficha, língua) ou lista própria (pin, Wiki,
 * Mesa). Quem chama decide candidatos, valor vazio e o que a escolha
 * faz; o modo jogador continua barrado nos lugares de sempre — este
 * componente não abre porta nova.
 */

function CardPhoto({ card, size = 40 }: { card: CardSummary; size?: number }) {
  const cardTypes = useWorkspace((s) => s.cardTypes)
  const media = useWorkspace((s) => s.media)
  const ensureMediaItems = useWorkspace((s) => s.ensureMediaItems)
  const type = cardTypes.find((ct) => ct.id === card.typeId) ?? null
  const cover = card.coverMediaId ? media.find((m) => m.id === card.coverMediaId) : undefined
  useEffect(() => {
    if (card.coverMediaId && !cover) void ensureMediaItems([card.coverMediaId])
  }, [card.coverMediaId, cover, ensureMediaItems])
  const base = cardBaseImagePath(type)
  const style = { width: size, height: size }
  const ring = 'shrink-0 rounded-full border border-line object-cover'
  if (cover) {
    return isVideoMedia(cover) ? (
      <video src={mediaUrl(cover.filePath)} className={ring} style={style} preload="metadata" muted draggable={false} />
    ) : (
      <span className="relative shrink-0 overflow-hidden rounded-full border border-line" style={style}>
        <img src={thumbUrl(cover.filePath, 128)} alt="" className="absolute inset-0 h-full w-full object-cover" style={coverStyleOf(card.properties)} loading="lazy" draggable={false} data-card-cover />
      </span>
    )
  }
  if (base) return <img src={base} alt="" data-card-base-image className={ring} style={style} loading="lazy" draggable={false} />
  return (
    <span className="flex shrink-0 items-center justify-center rounded-full border border-line font-serif" style={{ ...style, background: type?.color ?? 'var(--raised)' }} aria-hidden>
      <TypeFallback icon={type?.icon} initial={card.title.trim().charAt(0).toUpperCase() || '?'} size={Math.round(size * 0.5)} />
    </span>
  )
}

export function CardPickerRow({
  card,
  selected,
  disabled,
  subtitle,
  showSecretLock,
  onPick,
  draggable,
  onDragStart,
  title,
  dataAttr,
}: {
  card: CardSummary
  selected?: boolean
  disabled?: boolean
  /** Linha de baixo própria; sem ela, tipo + apelidos. */
  subtitle?: string
  showSecretLock?: boolean
  onPick: (card: CardSummary) => void
  draggable?: boolean
  onDragStart?: (e: React.DragEvent) => void
  title?: string
  dataAttr?: string
}) {
  const t = useT()
  const cardTypes = useWorkspace((s) => s.cardTypes)
  const type = cardTypes.find((ct) => ct.id === card.typeId) ?? null
  const detail = subtitle ?? [type?.name ?? t('common.noType'), ...card.aliases].join(' · ')
  return (
    <button
      type="button"
      data-card-picker-row={dataAttr ?? card.id}
      aria-pressed={selected}
      disabled={disabled}
      draggable={draggable}
      onDragStart={onDragStart}
      title={title}
      className={`flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left text-sm disabled:opacity-40 ${
        selected ? 'bg-raised font-medium text-accent-text ring-1 ring-accent' : 'hover:bg-raised'
      }`}
      onClick={() => onPick(card)}
    >
      <CardPhoto card={card} />
      <span className="min-w-0 flex-1">
        <span className="block truncate">
          {showSecretLock && card.secret ? '🔒 ' : ''}
          {stripSecretText(card.title)}
          {card.secret && <span className="ml-2 text-xs text-muted">{t('common.cardPicker.secret')}</span>}
        </span>
        <span className="block truncate text-xs text-muted">{stripSecretText(detail)}</span>
      </span>
    </button>
  )
}

export function CardPicker({
  cards,
  value,
  onPick,
  noneLabel,
  placeholder,
  ariaLabel,
  limit = 40,
  showSecretLock,
  disabledIds,
  subtitleOf,
  autoFocus,
  dataAttr,
  header,
}: {
  cards: CardSummary[]
  value?: string | null
  onPick: (card: CardSummary | null) => void
  /** Botão de ficar sem card (valor vazio), quando o lugar aceita. */
  noneLabel?: string
  placeholder?: string
  ariaLabel?: string
  limit?: number
  showSecretLock?: boolean
  disabledIds?: Set<string>
  subtitleOf?: (card: CardSummary) => string
  autoFocus?: boolean
  dataAttr?: string
  header?: ReactNode
}) {
  const t = useT()
  const [query, setQuery] = useState('')
  const shown = useMemo(
    () => cards.filter((c) => matchesCardQuery(c, query)).slice(0, limit),
    [cards, query, limit],
  )
  return (
    <div className="flex min-h-0 flex-col gap-2" data-card-picker={dataAttr ?? ''}>
      {header}
      <input
        className="w-full rounded bg-raised px-3 py-2 text-sm outline-none"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={placeholder ?? t('common.cardPicker.search')}
        aria-label={ariaLabel ?? placeholder ?? t('common.cardPicker.search')}
        data-card-picker-search
        autoFocus={autoFocus}
      />
      <div className="flex max-h-72 min-h-0 flex-col gap-0.5 overflow-auto rounded-lg border border-line bg-panel p-1.5">
        {noneLabel && (
          <button
            type="button"
            data-card-picker-none
            aria-pressed={!value}
            className={`rounded-lg px-2.5 py-2 text-left text-sm ${!value ? 'bg-raised font-medium text-accent-text' : 'hover:bg-raised'}`}
            onClick={() => onPick(null)}
          >
            {noneLabel}
          </button>
        )}
        {shown.map((card) => (
          <CardPickerRow
            key={card.id}
            card={card}
            selected={value === card.id}
            disabled={disabledIds?.has(card.id)}
            subtitle={subtitleOf?.(card)}
            showSecretLock={showSecretLock}
            onPick={(c) => onPick(c)}
          />
        ))}
        {shown.length === 0 && <p className="px-2.5 py-2 text-sm text-muted">{t('common.cardPicker.none')}</p>}
      </div>
    </div>
  )
}

/**
 * Campo de escolher card: botão com foto/nome/tipo do escolhido que
 * abre o seletor único num modal — no lugar dos `<select>` de texto.
 */
export function CardPickerField({
  cards,
  value,
  onPick,
  noneLabel,
  ariaLabel,
  disabled,
  className,
  dataAttr,
}: {
  cards: CardSummary[]
  value: string | null
  onPick: (card: CardSummary | null) => void
  noneLabel?: string
  ariaLabel?: string
  disabled?: boolean
  className?: string
  dataAttr?: string
}) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const current = value ? cards.find((c) => c.id === value) ?? null : null
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])
  return (
    <>
      <button
        type="button"
        data-card-picker-field={dataAttr ?? ''}
        aria-label={ariaLabel ?? t('common.cardPicker.choose')}
        aria-haspopup="dialog"
        disabled={disabled}
        className={className ?? 'flex min-w-52 items-center gap-2 rounded bg-panel px-3 py-2 text-left text-sm outline-none disabled:opacity-50'}
        onClick={() => setOpen(true)}
      >
        {current ? (
          <>
            <CardPhoto card={current} size={28} />
            <span className="min-w-0 flex-1 truncate">{stripSecretText(current.title)}</span>
          </>
        ) : (
          <span className="min-w-0 flex-1 truncate text-muted">{noneLabel ?? t('common.cardPicker.choose')}</span>
        )}
        <span aria-hidden className="shrink-0 text-muted">▾</span>
      </button>
      {open &&
        // Portal para fora do <label> que envolve o campo (família no
        // card, evento, ficha…): com o modal dentro do label, qualquer
        // clique nele — Fechar, fundo, até escolher — era repassado ao
        // botão do campo e reabria o seletor na hora (1.0.15).
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
            role="dialog"
            aria-modal="true"
            aria-label={ariaLabel ?? t('common.cardPicker.choose')}
            onClick={() => setOpen(false)}
          >
            <div className="flex max-h-[85vh] w-full max-w-lg flex-col gap-3 rounded-xl border border-line bg-panel p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-serif text-xl">{ariaLabel ?? t('common.cardPicker.choose')}</h2>
                <button type="button" data-card-picker-close className="rounded border border-line px-3 py-1.5 text-sm" onClick={() => setOpen(false)}>
                  {t('common.close')}
                </button>
              </div>
              <CardPicker
                cards={cards}
                value={value}
                noneLabel={noneLabel}
                autoFocus
                onPick={(card) => {
                  setOpen(false)
                  onPick(card)
                }}
              />
            </div>
          </div>,
          document.body,
        )}
    </>
  )
}
