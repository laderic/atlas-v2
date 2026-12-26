import { useMemo, useState } from 'react'
import { cardBaseImagePath, extractTags, matchesCardQuery, plainText, stripSecretText } from '@atlas/core/browser'
import type { Card } from '@atlas/core'
import { isVideoMedia, mediaUrl } from '../lib/media'
import { useLocale, useT } from '../store/locale'
import { useWorkspace } from '../store/workspace'

/**
 * Galeria (0.2.2): grade de cards do mundo ativo, como no Atlas antigo —
 * capa (imagem/vídeo) ou letra inicial quando não há capa, filtros por tipo
 * com contagem, filtros por #tag, busca por nome e ordenação por nome ou
 * mais recentes. Clicar num card abre o editor dele.
 */
export function Gallery({ onOpenCard }: { onOpenCard: (id: string) => void }) {
  const t = useT()
  const locale = useLocale((s) => s.locale)
  const { cards, cardTypes, tags, media } = useWorkspace()
  const [query, setQuery] = useState('')
  const [typeFilter, setTypeFilter] = useState<string | null>(null)
  const [tagFilter, setTagFilter] = useState<string | null>(null)
  const [sort, setSort] = useState<'name' | 'recent'>('name')

  const mediaById = useMemo(() => new Map(media.map((m) => [m.id, m])), [media])
  const typeOf = (card: Card) => cardTypes.find((t) => t.id === card.typeId)

  const counts = useMemo(() => {
    const map = new Map<string | null, number>()
    for (const c of cards) map.set(c.typeId, (map.get(c.typeId) ?? 0) + 1)
    return map
  }, [cards])

  const visible = useMemo(() => {
    let list = [...cards]
    const q = query.trim().toLowerCase()
    if (q) list = list.filter((c) => matchesCardQuery(c, q))
    if (typeFilter !== null) {
      list = typeFilter === '' ? list.filter((c) => c.typeId === null) : list.filter((c) => c.typeId === typeFilter)
    }
    if (tagFilter) list = list.filter((c) => extractTags(c.content).includes(tagFilter))
    list.sort((a, b) =>
      sort === 'name' ? a.title.localeCompare(b.title, locale) : b.updatedAt - a.updatedAt || b.createdAt - a.createdAt,
    )
    return list
  }, [cards, query, typeFilter, tagFilter, sort, locale])

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-serif text-2xl">{t('gallery.title')}</h2>
        <select
          className="rounded bg-panel px-2 py-1.5 text-sm outline-none"
          value={sort}
          onChange={(e) => setSort(e.target.value as 'name' | 'recent')}
          aria-label={t('gallery.sortAria')}
        >
          <option value="name">{t('gallery.sort.name')}</option>
          <option value="recent">{t('gallery.sort.recent')}</option>
        </select>
        <span className="flex-1" />
        <input
          className="w-56 rounded bg-panel px-3 py-2 text-sm outline-none"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('gallery.searchPlaceholder')}
          aria-label={t('gallery.searchAria')}
        />
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          className={`rounded-full px-3 py-1.5 text-sm ${typeFilter === null ? 'bg-accent text-accent-ink' : 'bg-raised'}`}
          onClick={() => setTypeFilter(null)}
        >
          {t('gallery.all', { count: cards.length })}
        </button>
        {cardTypes.map((t) => (
          <button
            key={t.id}
            className={`rounded-full px-3 py-1.5 text-sm ${typeFilter === t.id ? 'bg-accent text-accent-ink' : 'bg-raised'}`}
            onClick={() => setTypeFilter(typeFilter === t.id ? null : t.id)}
          >
            {t.name} · {counts.get(t.id) ?? 0}
          </button>
        ))}
        {(counts.get(null) ?? 0) > 0 && (
          <button
            className={`rounded-full px-3 py-1.5 text-sm ${typeFilter === '' ? 'bg-accent text-accent-ink' : 'bg-raised'}`}
            onClick={() => setTypeFilter(typeFilter === '' ? null : '')}
          >
            {t('gallery.noTypeCount', { count: counts.get(null) ?? 0 })}
          </button>
        )}
      </div>

      {tags.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {tags.map((t) => (
            <button
              key={t.tag}
              className={`rounded-full px-3 py-1 text-sm ${tagFilter === t.tag ? 'bg-accent text-accent-ink' : 'bg-panel'}`}
              onClick={() => setTagFilter(tagFilter === t.tag ? null : t.tag)}
            >
              #{t.tag} · {t.count}
            </button>
          ))}
        </div>
      )}

      {visible.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted">{t('gallery.empty')}</p>
      ) : (
        <ul className="grid min-h-0 flex-1 auto-rows-max grid-cols-[repeat(auto-fill,minmax(180px,1fr))] content-start gap-3 overflow-auto pr-1">
          {visible.map((card) => {
            const type = typeOf(card)
            const cover = card.coverMediaId ? mediaById.get(card.coverMediaId) : undefined
            const excerpt = stripSecretText(plainText(card.content)).replace(/\s+/g, ' ').trim()
            return (
              <li key={card.id}>
                <button
                  className="block w-full overflow-hidden rounded-xl border border-line bg-panel text-left hover:border-accent"
                  onClick={() => onOpenCard(card.id)}
                >
                  {/* Altura fixa (0.2.4): o mesmo colapso de linhas da
                      biblioteca podia acontecer aqui com muitos cards. */}
                  <span className="relative block h-44 w-full overflow-hidden bg-raised">
                    {cover ? (
                      isVideoMedia(cover) ? (
                        <video src={mediaUrl(cover.filePath)} className="absolute inset-0 h-full w-full object-cover" preload="metadata" muted />
                      ) : (
                        <img src={mediaUrl(cover.filePath)} alt="" className="absolute inset-0 h-full w-full object-cover" loading="lazy" />
                      )
                    ) : cardBaseImagePath(type) ? (
                      <img src={cardBaseImagePath(type)!} alt="" data-card-base-image className="absolute inset-0 h-full w-full object-cover" loading="lazy" />
                    ) : (
                      <span className="flex h-full w-full items-center justify-center font-serif text-6xl text-muted" aria-hidden>
                        {card.title.trim().charAt(0).toUpperCase() || '?'}
                      </span>
                    )}
                    {extractTags(card.content).length > 0 && (
                      <span className="absolute left-2 top-2 flex max-w-full flex-wrap gap-1">
                        {extractTags(card.content).slice(0, 3).map((t) => (
                          <span key={t} className="rounded-full bg-black/60 px-2 py-0.5 text-xs text-white">
                            #{t}
                          </span>
                        ))}
                      </span>
                    )}
                  </span>
                  <span className="block px-3 py-2">
                    <span className="block text-xs uppercase tracking-wide text-muted">{type?.name ?? t('common.noType')}</span>
                    <span className="block truncate font-serif text-lg leading-tight">
                      {card.title}
                      {card.secret && <span className="ml-2 align-middle text-xs font-sans" title={t('cardobject.secretTitle')}>{t('cardobject.secret')}</span>}
                    </span>
                    {excerpt && <span className="mt-0.5 block truncate text-xs text-muted">{excerpt.slice(0, 80)}</span>}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
