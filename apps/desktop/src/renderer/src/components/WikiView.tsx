import { useEffect, useMemo, useState } from 'react'
import type { Card, MediaItem } from '@atlas/core'
import { asDoc, docText, extractTags, isFantasyDateValue, normalizeTag, type TiptapNode } from '@atlas/core/browser'
import { mediaUrl } from '../lib/media'
import { TypeGlyphIcon, typeIconKind } from '../lib/typeGlyphs'
import { safeCall } from '../lib/safeApi'
import { useLocale, useT } from '../store/locale'
import { useUi } from '../store/ui'
import { useWorkspace } from '../store/workspace'

/**
 * Wiki do mundo (Fase 3, 0.4.0; refeita na 0.4.1 no estilo da wiki do
 * vvd.world): barra lateral com busca no topo e árvore de artigos por
 * categoria (tipo de card), painel de leitura limpo com título, e
 * @menções e #tags clicáveis dentro do texto — a menção abre o artigo
 * mencionado, a tag filtra a wiki. A wiki continua sendo a visão de
 * leitura dos cards: sem edição separada — editar é no card.
 */
export function WikiView({ onOpenCard }: { onOpenCard: (id: string) => void }) {
  const t = useT()
  const locale = useLocale((s) => s.locale)
  const cards = useWorkspace((s) => s.cards)
  const cardTypes = useWorkspace((s) => s.cardTypes)
  const worldId = useWorkspace((s) => s.activeWorldId)
  const [exporting, setExporting] = useState(false)

  // Exportar a wiki em PDF — a "bíblia do mundo" (Fase 4, 0.5.0): todos
  // os cards por tipo, com sumário. O main gera o arquivo e abre o
  // diálogo "Salvar como".
  const exportWiki = async () => {
    if (!worldId || exporting) return
    setExporting(true)
    try {
      const result = await safeCall(t('wiki.export.error'), () => window.atlas.exports.wikiPdf(worldId))
      if (!result.cancelled && result.path) {
        useUi.getState().showToast(t('wiki.export.done', { path: result.path }))
      }
    } finally {
      setExporting(false)
    }
  }
  const [query, setQuery] = useState('')
  const [tagFilter, setTagFilter] = useState<string | null>(null)
  const [openCardId, setOpenCardId] = useState<string | null>(null)
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())

  const typeName = useMemo(() => {
    const map = new Map(cardTypes.map((t) => [t.id, t.name]))
    return (card: Card) => (card.typeId ? map.get(card.typeId) ?? t('common.noType') : t('common.noType'))
  }, [cardTypes, t])

  const typeIcon = useMemo(() => {
    const map = new Map(cardTypes.map((t) => [t.id, t.icon ?? '']))
    return (card: Card) => (card.typeId ? map.get(card.typeId) ?? '' : '')
  }, [cardTypes])

  const counts = useMemo(() => {
    const map = new Map<string, number>()
    for (const card of cards) {
      const name = typeName(card)
      map.set(name, (map.get(name) ?? 0) + 1)
    }
    return map
  }, [cards, typeName])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return cards.filter((card) => {
      if (tagFilter && !extractTags(card.content).includes(tagFilter)) return false
      if (q === '') return true
      const text = docText(card.content).toLowerCase()
      return card.title.toLowerCase().includes(q) || text.includes(q)
    })
  }, [cards, query, tagFilter])

  const grouped = useMemo(() => {
    const map = new Map<string, Card[]>()
    for (const card of filtered) {
      const name = typeName(card)
      const list = map.get(name) ?? []
      list.push(card)
      map.set(name, list)
    }
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0], locale))
  }, [filtered, typeName, locale])

  const openCard = openCardId ? cards.find((c) => c.id === openCardId) ?? null : null

  const toggleGroup = (name: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(name)) next.delete(name)
      else next.add(name)
      return next
    })
  }

  return (
    <div className="flex min-h-0 flex-1 gap-4">
      {/* Barra lateral: busca no topo + árvore de artigos por categoria. */}
      <aside className="flex w-72 shrink-0 flex-col gap-3 overflow-auto rounded-xl border border-line bg-panel p-4" aria-label={t('wiki.index.aria')}>
        <div>
          <h2 className="font-serif text-2xl">{t('nav.wiki')}</h2>
          <p className="text-sm text-muted">
            {cards.length} {cards.length === 1 ? t('wiki.articles.one') : t('wiki.articles.other')}
            {tagFilter && (
              <>
                {' · tag '}
                <button className="font-medium text-accent hover:underline" onClick={() => setTagFilter(null)} title={t('wiki.tagFilter.clearTitle')}>
                  #{tagFilter} ×
                </button>
              </>
            )}
          </p>
        </div>
        <input
          className="rounded bg-raised px-3 py-2 text-sm outline-none"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('wiki.search.placeholder')}
          aria-label={t('wiki.search.aria')}
        />
        <button className="rounded bg-accent px-3 py-2 text-sm font-medium text-accent-ink disabled:opacity-50" onClick={() => void exportWiki()} disabled={exporting || cards.length === 0}>
          {t('wiki.export.button')}
        </button>
        {filtered.length === 0 ? (
          <p className="text-sm text-muted">{t('wiki.empty.noArticles')}</p>
        ) : (
          <nav className="flex flex-col gap-3" aria-label={t('wiki.groups.aria')}>
            {grouped.map(([name, list]) => {
              const isCollapsed = collapsed.has(name)
              return (
                <section key={name} aria-label={t('wiki.groups.ariaName', { name })}>
                  <button className="flex w-full items-center justify-between rounded px-1 py-1 text-left text-sm font-medium hover:bg-raised" onClick={() => toggleGroup(name)} aria-expanded={!isCollapsed}>
                    <span>
                      {name} <span className="text-muted">({list.length})</span>
                    </span>
                    <span className="text-muted">{isCollapsed ? '▸' : '▾'}</span>
                  </button>
                  {!isCollapsed && (
                    <ul className="mt-1 flex flex-col gap-0.5 border-l border-line pl-2">
                      {list.map((card) => (
                        <li key={card.id}>
                          <button
                            className={`w-full rounded-lg px-2 py-1.5 text-left text-sm ${card.id === openCardId ? 'bg-raised font-medium text-accent' : 'hover:bg-raised'}`}
                            onClick={() => setOpenCardId(card.id)}
                            title={card.title}
                          >
                            <span className="block truncate">{card.title}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              )
            })}
          </nav>
        )}
        <p className="mt-auto text-xs text-muted">{t('wiki.footer.note')}</p>
      </aside>

      {/* Painel de leitura. */}
      <article className="flex min-w-0 flex-1 flex-col overflow-auto rounded-xl border border-line bg-panel p-6" aria-label={t('wiki.article.aria')}>
        {openCard ? (
          <WikiArticle
            card={openCard}
            typeName={typeName(openCard)}
            typeIcon={typeIcon(openCard)}
            onOpenArticle={(id) => setOpenCardId(id)}
            onOpenCard={onOpenCard}
            onFilterTag={(tag) => setTagFilter(tag)}
          />
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 text-center">
            <h3 className="font-serif text-2xl">{t('wiki.article.emptyTitle')}</h3>
            <p className="text-muted">{t('wiki.article.emptyHint')}</p>
          </div>
        )}
      </article>
    </div>
  )
}

function WikiArticle({
  card,
  typeName,
  typeIcon,
  onOpenArticle,
  onOpenCard,
  onFilterTag,
}: {
  card: Card
  typeName: string
  typeIcon: string
  onOpenArticle: (id: string) => void
  onOpenCard: (id: string) => void
  onFilterTag: (tag: string) => void
}) {
  const { cardTypes, cards } = useWorkspace()
  const t = useT()
  const [coverItem, setCoverItem] = useState<MediaItem | null>(null)
  const [mentions, setMentions] = useState<Card[]>([])
  const [backlinks, setBacklinks] = useState<Card[]>([])

  const type = cardTypes.find((t) => t.id === card.typeId) ?? null
  const tags = extractTags(card.content)
  const text = docText(card.content)
  // Ícone do tipo no título do artigo (0.6.6): desenho, símbolo próprio
  // (emoji de tipo importado da v1) ou nada — nunca a chave crua.
  const iconKind = typeIconKind(typeIcon)

  useEffect(() => {
    let alive = true
    setCoverItem(null)
    if (card.coverMediaId) {
      safeCall(t('wiki.article.coverError'), () => window.atlas.media.get(card.coverMediaId!))
        .then((item) => {
          if (alive) setCoverItem(item)
        })
        .catch(() => undefined)
    }
    void (async () => {
      const [m, b] = await Promise.all([
        safeCall(t('wiki.article.mentionsError'), () => window.atlas.cards.mentions(card.id)),
        safeCall(t('wiki.article.backlinksError'), () => window.atlas.cards.backlinks(card.id)),
      ])
      if (alive) {
        setMentions(m)
        setBacklinks(b)
      }
    })()
    return () => {
      alive = false
    }
  }, [card.id, card.coverMediaId])

  const renderNode = (node: TiptapNode, key: number) => {
    if (node.type === 'mention') {
      const id = String(node.attrs?.id ?? '')
      const label = String(node.attrs?.label ?? '')
      const exists = cards.some((c) => c.id === id)
      return (
        <button
          key={key}
          className="font-medium text-blue-400 underline hover:text-blue-300"
          title={exists ? t('wiki.article.openArticle', { label }) : label}
          onClick={() => exists && onOpenArticle(id)}
        >
          @{label}
        </button>
      )
    }
    if (node.type === 'tagMention') {
      const label = normalizeTag(String(node.attrs?.label ?? ''))
      if (!label) return null
      return (
        <button key={key} className="font-medium text-orange-400 underline hover:text-orange-300" title={t('wiki.article.filterTag', { tag: label })} onClick={() => onFilterTag(label)}>
          #{label}
        </button>
      )
    }
    if (node.type === 'text') {
      const parts = (node.text ?? '').split('||')
      if (parts.length === 1) return <span key={key}>{node.text ?? ''}</span>
      return (
        <span key={key}>
          {parts.map((part, i) =>
            i % 2 === 1 ? (
              <mark key={i} className="rounded bg-raised px-1 text-ink" title={t('cardeditor.secretExcerpt.hint')}>
                🔒 {part}
              </mark>
            ) : (
              <span key={i}>{part}</span>
            ),
          )}
        </span>
      )
    }
    return null
  }

  const paragraphs = asDoc(card.content).content ?? []

  return (
    <>
      <p className="text-sm text-muted">
        {t('nav.wiki')}
        {iconKind === 'glyph' ? (
          <>
            {' · '}
            <span className="inline-flex align-[-2px]">
              <TypeGlyphIcon icon={typeIcon} size={14} />
            </span>{' '}
          </>
        ) : iconKind === 'symbol' ? (
          <> · {typeIcon} </>
        ) : (
          ' · '
        )}
        {typeName}
      </p>
      <h3 className="mt-1 font-serif text-3xl">{card.title}</h3>
      {coverItem && (
        <img src={mediaUrl(coverItem.filePath)} alt={t('wiki.article.coverAlt', { title: card.title })} className="mt-4 max-h-72 w-full rounded-lg object-cover" />
      )}
      {type && type.schema.length > 0 && (
        <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-2 rounded-lg bg-raised p-4">
          {type.schema.map((field) => (
            <div key={field.key} className="flex flex-col">
              <dt className="text-sm text-muted">{field.label}</dt>
              <dd className="font-medium">{formatProperty((card.properties as Record<string, unknown>)[field.key], t)}</dd>
            </div>
          ))}
        </dl>
      )}
      <div className="mt-5 whitespace-pre-wrap font-serif text-base leading-relaxed">
        {paragraphs.length === 0 || paragraphs.every((p) => (p.content ?? []).length === 0) ? (
          <span className="text-muted">{text === '' ? t('wiki.article.noText') : text}</span>
        ) : (
          paragraphs.map((p, i) => (
            <p key={i} className="mb-3 min-h-6">
              {(p.content ?? []).map((n, j) => renderNode(n, j))}
            </p>
          ))
        )}
      </div>
      {tags.length > 0 && (
        <p className="mt-4 text-sm">
          {tags.map((t) => (
            <button key={t} className="mr-3 font-medium text-orange-400 hover:underline" onClick={() => onFilterTag(t)}>
              #{t}
            </button>
          ))}
        </p>
      )}
      {mentions.length > 0 && (
        <section className="mt-6 border-t border-line pt-4">
          <h4 className="font-serif text-lg">{t('wiki.article.mentions')}</h4>
          <ul className="mt-2 flex flex-col gap-1">
            {mentions.map((m) => (
              <li key={m.id}>
                <button className="text-accent hover:underline" onClick={() => onOpenArticle(m.id)}>
                  → {m.title}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {backlinks.length > 0 && (
        <section className="mt-6 border-t border-line pt-4">
          <h4 className="font-serif text-lg">{t('wiki.article.backlinks')}</h4>
          <ul className="mt-2 flex flex-col gap-1">
            {backlinks.map((b) => (
              <li key={b.id}>
                <button className="text-accent hover:underline" onClick={() => onOpenArticle(b.id)}>
                  → {b.title}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="mt-6">
        <button className="rounded bg-accent px-4 py-2 text-sm font-medium text-accent-ink" onClick={() => onOpenCard(card.id)}>
          {t('wiki.article.openCard')}
        </button>
      </div>
    </>
  )
}

function formatProperty(value: unknown, t: (key: string, vars?: Record<string, string | number>) => string): string {
  if (value === null || value === undefined || value === '') return '—'
  if (Array.isArray(value)) return value.map((v) => String(v)).join(', ')
  // Data de fantasia (ex.: o Nascimento do Personagem, 0.4.4): sem o
  // calendário aqui, mostra "dia 15 do mês 3, ano 320" em vez de objeto.
  if (isFantasyDateValue(value)) {
    const month = value.month + 1
    if (typeof value.year === 'number') return t('wiki.property.fantasyDateYear', { day: value.day, month, year: value.year })
    return t('wiki.property.fantasyDate', { day: value.day, month })
  }
  return String(value)
}
