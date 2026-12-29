import type { CardSummary, CardType, MediaItem } from '@atlas/core'
import { cardBaseImagePath, cardDecorOf, decorStickerPath } from '@atlas/core/browser'
import { decorStyle } from '../lib/cardDecorStyle'
import { coverStyleOf } from '../lib/coverAdjustStyle'
import { isVideoMedia, mediaUrl, thumbUrl } from '../lib/media'
import { useT } from '../store/locale'
import { TypeFallback } from '../lib/typeGlyphs'

/**
 * Card como objeto (0.6.0, sistema de design): capa, cor e ícone do tipo,
 * tags e um trecho do texto — o mesmo cartão em todo lugar (lista de
 * cards, home do mundo, destaques e fixados), em vez de cada tela
 * desenhar o card de um jeito.
 */
export function CardObject({
  card,
  type,
  cover,
  tags = [],
  excerpt,
  selected = false,
  onOpen,
  onTogglePin,
  onOpenTag,
  layout = 'row',
}: {
  card: CardSummary
  type?: CardType | null
  cover?: MediaItem | null
  tags?: string[]
  excerpt?: string
  selected?: boolean
  onOpen: () => void
  onTogglePin?: () => void
  onOpenTag?: (tag: string) => void
  layout?: 'row' | 'grid'
}) {
  const t = useT()
  const decor = cardDecorOf(card.properties)
  const sticker = decorStickerPath(decor.sticker)
  const initial = card.title.trim().charAt(0).toUpperCase() || '?'
  return (
    <article
      className={`card-surface relative flex flex-col overflow-hidden text-left ${
        layout === 'grid' ? '' : 'w-full'
      } ${selected ? 'ring-2 ring-accent' : ''}`}
      style={decorStyle(decor)}
      data-card-decor={decor.frame !== 'none' || decor.background !== 'none' || sticker ? '' : undefined}
    >
      {sticker && (
        <img
          src={sticker}
          alt=""
          aria-hidden
          data-card-sticker
          className="pointer-events-none absolute right-1 top-1 h-8 w-8 object-contain opacity-90"
        />
      )}
      <div className="flex min-w-0 flex-1 items-stretch gap-3 p-3">
        {cover ? (
          isVideoMedia(cover) ? (
            <video src={mediaUrl(cover.filePath)} className="h-14 w-14 shrink-0 rounded-md object-cover" preload="metadata" muted />
          ) : (
            <span className="relative h-14 w-14 shrink-0 overflow-hidden rounded-md">
              <img src={thumbUrl(cover.filePath, 128)} alt="" className="absolute inset-0 h-full w-full object-cover" style={coverStyleOf(card.properties)} loading="lazy" data-card-cover />
            </span>
          )
        ) : cardBaseImagePath(type) ? (
          /* Sem foto: a imagem base do tipo (0.6.25). */
          <img src={cardBaseImagePath(type)!} alt="" data-card-base-image className="h-14 w-14 shrink-0 rounded-md object-cover" loading="lazy" />
        ) : (
          <span
            className="flex h-14 w-14 shrink-0 items-center justify-center rounded-md font-serif text-2xl"
            style={{ background: type?.color ?? 'var(--raised)', color: 'var(--text)' }}
            aria-hidden
          >
            {/* Sem capa: o desenho do tipo, o símbolo próprio (emoji de
                tipo importado da v1) ou a letra inicial — nunca a chave
                crua ("map-pin") como texto (0.6.6). */}
            <TypeFallback icon={type?.icon} initial={initial} size={28} />
          </span>
        )}
        <button className="min-w-0 flex-1 text-left" onClick={onOpen} aria-label={t('cardobject.openAria', { title: card.title })}>
          <span className="flex items-center gap-2">
            <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: type?.color ?? 'var(--muted)' }} aria-hidden />
            <span className="min-w-0 flex-1 truncate font-serif text-base font-medium leading-tight">{card.title}</span>
            {card.pinned && (
              <span className="shrink-0 text-xs font-medium text-accent-text" title={t('cardobject.pinnedTitle')}>
                {t('cardobject.pinned')}
              </span>
            )}
            {card.secret && (
              <span className="shrink-0 rounded-full bg-raised px-2 py-0.5 text-xs font-medium text-ink" title={t('cardobject.secretTitle')}>
                {t('cardobject.secret')}
              </span>
            )}
            {card.status === 'rascunho' && (
              <span className="shrink-0 rounded-full bg-raised px-2 py-0.5 text-xs font-medium text-muted" title={t('cardobject.draftTitle')}>
                {t('cardobject.draft')}
              </span>
            )}
          </span>
          {type && <span className="mt-0.5 block text-xs text-muted">{type.name}</span>}
          {excerpt && <span className="mt-1 block truncate text-sm text-muted">{excerpt}</span>}
        </button>
        {onTogglePin && (
          <button
            className="shrink-0 self-start rounded px-2 py-1 text-sm text-muted hover:bg-raised hover:text-ink"
            title={card.pinned ? t('cardobject.unpinTitle') : t('cardobject.pinTitle')}
            aria-label={card.pinned ? t('cardobject.unpinAria', { title: card.title }) : t('cardobject.pinAria', { title: card.title })}
            aria-pressed={card.pinned}
            onClick={onTogglePin}
          >
            {card.pinned ? '★' : '☆'}
          </button>
        )}
      </div>
      {tags.length > 0 && (
        <div className="flex flex-wrap gap-1 border-t border-line px-3 py-2">
          {tags.map((tag) => (
            <button
              key={tag}
              className="rounded-full bg-raised px-2 py-0.5 text-xs font-medium text-tag hover:underline"
              onClick={() => onOpenTag?.(tag)}
              title={onOpenTag ? t('cardobject.viewTag', { tag }) : undefined}
            >
              #{tag}
            </button>
          ))}
        </div>
      )}
    </article>
  )
}
