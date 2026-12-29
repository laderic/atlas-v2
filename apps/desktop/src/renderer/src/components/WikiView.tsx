import { useEffect, useMemo, useState } from 'react'
import type { Card, CardSummary, MediaItem, WikiBlock, WikiBlockKind } from '@atlas/core'
import { asDoc, cardBaseImagePath, docText, extractTags, isFantasyDateValue, matchesCardQuery, HEADING_SCALE, headingLevelOfLine, normalizeTag, stripSpanMarkers, type TiptapNode } from '@atlas/core/browser'
import { isVideoMedia, mediaUrl } from '../lib/media'
import { TypeGlyphIcon, typeIconKind } from '../lib/typeGlyphs'
import { safeCall } from '../lib/safeApi'
import { coverStyleOf } from '../lib/coverAdjustStyle'
import { useLocale, useT } from '../store/locale'
import { usePlayerMode } from '../store/player'
import { useUi } from '../store/ui'
import { useWorkspace } from '../store/workspace'
import { useAutoLinkIndex } from '../store/autoLink'
import { ConfirmDialog } from './ConfirmDialog'
import { Tabs } from './Fields'
import { FormattedTextNode, MentionLink } from './MentionHover'
import { MediaPickerModal, isStillImage } from './MediaPickerModal'
import { CardPicker } from './CardPicker'
import { FontSizeControl } from './FontSizeControl'
import { useScreenFontSize } from '../store/fontSize'

/**
 * Wiki do mundo (Fase 3, 0.4.0; refeita na 0.4.1 no estilo da wiki do
 * vvd.world; página redesenhada na 0.6.29 a partir da referência do
 * LegendKeeper que o laderic mandou): barra lateral com busca e
 * árvore de artigos por categoria, e a página do card como uma wiki
 * de verdade — banner de capa com o título sobreposto e degradê para
 * o fundo, texto principal à esquerda com links internos sublinhados
 * e, à direita, a caixa de informações: imagem, propriedades do tipo
 * e blocos próprios do usuário (texto com rótulo, imagem da
 * biblioteca, link para outro card), cada um com o rótulo em
 * caixa-alta, separados por linhas finas, com "+ Adicionar bloco" no
 * rodapé da caixa. O tema continua o do Atlas (pergaminho/escuro/
 * claro) — a referência é a forma, não as cores.
 *
 * A wiki continua sendo a visão de leitura dos cards: o texto se
 * edita no card; aqui só a caixa de informações é montável. No modo
 * jogador (0.6.28) os cards já chegam filtrados do main, os blocos
 * também, e a caixa vira só leitura.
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
  // Pilha de páginas visitadas (0.6.29): clicar num link interno abre a
  // página daquilo e o "Voltar" retorna — como navegar numa wiki.
  const [history, setHistory] = useState<string[]>([])
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())

  const typeName = useMemo(() => {
    const map = new Map(cardTypes.map((t) => [t.id, t.name]))
    return (card: CardSummary) => (card.typeId ? map.get(card.typeId) ?? t('common.noType') : t('common.noType'))
  }, [cardTypes, t])

  const typeIcon = useMemo(() => {
    const map = new Map(cardTypes.map((t) => [t.id, t.icon ?? '']))
    return (card: CardSummary) => (card.typeId ? map.get(card.typeId) ?? '' : '')
  }, [cardTypes])

  // Busca no texto inteiro sem carregar o texto de todos (1.0.18,
  // item 19): o índice de busca do main (FTS, já filtrado no modo
  // jogador) devolve os ids que casam; título/apelido/trecho casam
  // na hora, aqui.
  const [textMatchIds, setTextMatchIds] = useState<Set<string> | null>(null)
  useEffect(() => {
    const q = query.trim()
    if (!q || !worldId) {
      setTextMatchIds(null)
      return
    }
    let alive = true
    const timer = setTimeout(() => {
      window.atlas.cards
        .search(worldId, q)
        .then((result) => {
          if (alive) setTextMatchIds(new Set(result.ok ? result.data.map((c) => c.id) : []))
        })
        .catch(() => {
          if (alive) setTextMatchIds(new Set())
        })
    }, 250)
    return () => {
      alive = false
      clearTimeout(timer)
    }
  }, [query, worldId])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return cards.filter((card) => {
      if (tagFilter && !card.tags.includes(tagFilter)) return false
      if (q === '') return true
      return (
        matchesCardQuery(card, query) ||
        card.excerpt.toLowerCase().includes(q) ||
        (textMatchIds?.has(card.id) ?? false)
      )
    })
  }, [cards, query, tagFilter, textMatchIds])

  const grouped = useMemo(() => {
    const map = new Map<string, CardSummary[]>()
    for (const card of filtered) {
      const name = typeName(card)
      const list = map.get(name) ?? []
      list.push(card)
      map.set(name, list)
    }
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0], locale))
  }, [filtered, typeName, locale])

  const openSummary = openCardId ? cards.find((c) => c.id === openCardId) ?? null : null
  // A página mostra o texto inteiro: busca o card completo ao abrir
  // (a lista guarda resumo, 1.0.18). Enquanto busca, mostra o título.
  const [openCard, setOpenCard] = useState<Card | null>(null)
  useEffect(() => {
    if (!openCardId) {
      setOpenCard(null)
      return
    }
    let alive = true
    window.atlas.cards
      .get(openCardId)
      .then((result) => {
        if (alive) setOpenCard(result.ok ? result.data : null)
      })
      .catch(() => {
        if (alive) setOpenCard(null)
      })
    return () => {
      alive = false
    }
  }, [openCardId])

  /** Abre uma página vinda de link interno, guardando a atual no histórico. */
  const openArticle = (id: string) => {
    if (id === openCardId) return
    if (openCardId) setHistory((prev) => [...prev, openCardId])
    setOpenCardId(id)
  }

  /** Abre pela árvore/busca: página nova, histórico zerado. */
  const openFromIndex = (id: string) => {
    setHistory([])
    setOpenCardId(id)
  }

  const goBack = () => {
    setHistory((prev) => {
      const next = [...prev]
      const last = next.pop()
      if (last) setOpenCardId(last)
      return next
    })
  }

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
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-serif text-2xl">{t('nav.wiki')}</h2>
            <FontSizeControl screen="wiki" />
          </div>
          <p className="text-sm text-muted">
            {cards.length} {cards.length === 1 ? t('wiki.articles.one') : t('wiki.articles.other')}
            {tagFilter && (
              <>
                {' · tag '}
                <button className="font-medium text-accent-text hover:underline" onClick={() => setTagFilter(null)} title={t('wiki.tagFilter.clearTitle')}>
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
                            className={`w-full rounded-lg px-2 py-1.5 text-left text-sm ${card.id === openCardId ? 'bg-raised font-medium text-accent-text' : 'hover:bg-raised'}`}
                            onClick={() => openFromIndex(card.id)}
                            title={card.title}
                          >
                            <span className="block truncate">
                              {card.secret ? '🔒 ' : ''}
                              {card.title}
                            </span>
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

      {/* Página do card. */}
      <article className="min-w-0 flex-1 overflow-auto rounded-xl border border-line bg-panel" aria-label={t('wiki.article.aria')}>
        {openCard && openSummary ? (
          <WikiArticle
            key={openCard.id}
            card={openCard}
            typeName={typeName(openSummary)}
            typeIcon={typeIcon(openSummary)}
            canGoBack={history.length > 0}
            onBack={goBack}
            onOpenArticle={openArticle}
            onOpenCard={onOpenCard}
            onFilterTag={(tag) => setTagFilter(tag)}
          />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center">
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
  canGoBack,
  onBack,
  onOpenArticle,
  onOpenCard,
  onFilterTag,
}: {
  card: Card
  typeName: string
  typeIcon: string
  canGoBack: boolean
  onBack: () => void
  onOpenArticle: (id: string) => void
  onOpenCard: (id: string) => void
  onFilterTag: (tag: string) => void
}) {
  const { cardTypes, cards } = useWorkspace()
  const t = useT()
  const readOnly = usePlayerMode()
  const [coverItem, setCoverItem] = useState<MediaItem | null>(null)
  const [mentions, setMentions] = useState<CardSummary[]>([])
  const [backlinks, setBacklinks] = useState<CardSummary[]>([])
  const [blocks, setBlocks] = useState<WikiBlock[]>([])
  const [blockMedia, setBlockMedia] = useState<Map<string, MediaItem>>(new Map())

  const type = cardTypes.find((t) => t.id === card.typeId) ?? null
  const autoLink = useAutoLinkIndex(cards)
  const tags = extractTags(card.content)
  const text = docText(card.content)
  // Ícone do tipo no título da página (0.6.6): desenho, símbolo próprio
  // (emoji de tipo importado da v1) ou nada — nunca a chave crua.
  const iconKind = typeIconKind(typeIcon)
  // Banner e imagem da caixa: foto do card ou imagem base do tipo
  // (0.6.25) quando não há foto — a página nunca nasce vazia.
  const baseImage = cardBaseImagePath(type)
  const coverIsVideo = coverItem ? isVideoMedia(coverItem) : false
  const bannerSrc = coverItem && !coverIsVideo ? mediaUrl(coverItem.filePath) : baseImage

  const loadBlocks = async () => {
    const list = await safeCall(t('wiki.block.loadError'), () => window.atlas.wikiBlocks.list(card.id))
    setBlocks(list)
    const mediaIds = [...new Set(list.map((b) => b.mediaId).filter((id): id is string => Boolean(id)))]
    const items = await Promise.all(
      mediaIds.map(async (id) => {
        try {
          return await window.atlas.media.get(id).then((r) => (r.ok ? r.data : null))
        } catch {
          return null
        }
      }),
    )
    setBlockMedia(new Map(items.filter((i): i is MediaItem => Boolean(i)).map((i) => [i.id, i])))
  }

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
    loadBlocks().catch(() => undefined)
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card.id, card.coverMediaId])

  const renderNode = (node: TiptapNode, key: number, stripHeadingPrefix = false) => {
    if (node.type === 'mention') {
      const id = String(node.attrs?.id ?? '')
      const label = String(node.attrs?.label ?? '')
      // Menção azul em linha com cartãozinho no hover (0.6.31); clicar
      // continua abrindo o artigo, como antes.
      return (
        <MentionLink
          key={key}
          target={{ kind: 'card', cardId: id }}
          label={label}
          currentCardId={card.id}
          onOpenCard={onOpenArticle}
          onOpenTag={onFilterTag}
        />
      )
    }
    if (node.type === 'tagMention') {
      const label = normalizeTag(String(node.attrs?.label ?? ''))
      if (!label) return null
      return (
        <MentionLink
          key={key}
          target={{ kind: 'tag', tag: label }}
          label={`#${label}`}
          currentCardId={card.id}
          onOpenCard={onOpenArticle}
          onOpenTag={onFilterTag}
        />
      )
    }
    if (node.type === 'text') {
      // Tamanho de trecho (1.0.30), segredo destacado e ligação
      // automática na leitura — os marcadores somem.
      return (
        <FormattedTextNode
          key={key}
          text={node.text ?? ''}
          currentCardId={card.id}
          onOpenCard={onOpenArticle}
          onOpenTag={onFilterTag}
          secretTitle={t('cardeditor.secretExcerpt.hint')}
          stripHeadingPrefix={stripHeadingPrefix}
        />
      )
    }
    return null
  }

  /** Trecho secreto destacado na leitura do mestre, como no texto. */
  const renderSecretAware = (value: string) => {
    const parts = stripSpanMarkers(value).split('||')
    if (parts.length === 1) return value
    return parts.map((part, i) =>
      i % 2 === 1 ? (
        <mark key={i} className="rounded bg-raised px-1 text-ink" title={t('cardeditor.secretExcerpt.hint')}>
          🔒 {part}
        </mark>
      ) : (
        <span key={i}>{part}</span>
      ),
    )
  }

  const paragraphs = asDoc(card.content).content ?? []
  const wikiFontSize = useScreenFontSize('wiki')
  const cardTitle = (id: string) => cards.find((c) => c.id === id)?.title ?? null

  return (
    <div className="mx-auto w-full max-w-[1120px] pb-10">
      {/* Banner de capa com título sobreposto e degradê para o fundo. */}
      <header className="relative h-60 overflow-hidden">
        {bannerSrc ? (
          <img src={bannerSrc} alt="" className="absolute inset-0 h-full w-full object-cover" style={coverItem && !coverIsVideo ? coverStyleOf(card.properties) : undefined} data-card-cover={coverItem && !coverIsVideo ? '' : undefined} />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-raised to-panel" aria-hidden="true">
            {iconKind === 'glyph' && (
              <span className="absolute inset-0 flex items-center justify-center text-muted opacity-40">
                <TypeGlyphIcon icon={typeIcon} size={96} />
              </span>
            )}
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-panel via-panel/25 to-transparent" aria-hidden="true" />
        {canGoBack && (
          <button
            className="absolute left-6 top-4 rounded-full border border-line bg-panel/85 px-3 py-1 text-sm font-medium backdrop-blur hover:bg-panel"
            onClick={onBack}
            title={t('wiki.article.backTitle')}
          >
            ← {t('wiki.article.back')}
          </button>
        )}
        <div className="absolute inset-x-0 bottom-0 px-8 pb-4">
          <p className="flex items-center gap-1.5 text-sm text-muted">
            <span>{t('nav.wiki')}</span>
            <span aria-hidden="true">·</span>
            {iconKind === 'glyph' && (
              <span className="inline-flex align-[-2px]">
                <TypeGlyphIcon icon={typeIcon} size={14} />
              </span>
            )}
            {iconKind === 'symbol' && <span>{typeIcon}</span>}
            <span>{typeName}</span>
            {card.secret && (
              <span className="ml-2 rounded-full bg-raised px-2 py-0.5 text-xs font-medium text-ink">
                {t('wiki.article.secretBadge')}
              </span>
            )}
          </p>
          <h3 className="mt-1 font-serif text-4xl leading-tight">{card.title}</h3>
          {(card.aliases ?? []).length > 0 && (
            <p className="mt-1 text-sm text-muted" data-wiki-aliases>
              {t('mention.aliases', { aliases: card.aliases.join(', ') })}
            </p>
          )}
        </div>
      </header>

      <div className="mt-6 grid items-start gap-8 px-8 lg:grid-cols-[minmax(0,1fr)_340px]">
        {/* Coluna principal: texto, tags, menções e backlinks. */}
        <div className="min-w-0">
          <div className="whitespace-pre-wrap font-serif leading-8" style={{ fontSize: wikiFontSize }} data-wiki-text>
            {paragraphs.length === 0 || paragraphs.every((p) => (p.content ?? []).length === 0) ? (
              <span className="text-muted">{text === '' ? t('wiki.article.noText') : text}</span>
            ) : (
              paragraphs.map((p, i) => {
                // Título de verdade (1.0.31): a linha inteira com cara
                // de título, prefixo fora.
                const firstText = (p.content ?? []).find((n) => n.type === 'text')?.text ?? ''
                const heading = headingLevelOfLine(firstText)
                return (
                  <p
                    key={i}
                    className="mb-4 min-h-6"
                    data-heading={heading ?? undefined}
                    style={
                      heading
                        ? { fontSize: `${HEADING_SCALE[heading]}em`, fontWeight: 600, lineHeight: 1.3 }
                        : undefined
                    }
                  >
                    {(p.content ?? []).map((n, j) => renderNode(n, j, heading !== null && j === 0))}
                  </p>
                )
              })
            )}
          </div>
          {tags.length > 0 && (
            <p className="mt-2 text-sm">
              {tags.map((tag) => (
                <button key={tag} className="mr-3 font-medium text-tag hover:underline" onClick={() => onFilterTag(tag)}>
                  #{tag}
                </button>
              ))}
            </p>
          )}
          {mentions.length > 0 && (
            <section className="mt-8 border-t border-line pt-5">
              <h4 className="font-serif text-xl">{t('wiki.article.mentions')}</h4>
              <ul className="mt-2 flex flex-col gap-1">
                {mentions.map((m) => (
                  <li key={m.id}>
                    <button className="text-accent-text underline decoration-dotted underline-offset-4 hover:underline" onClick={() => onOpenArticle(m.id)}>
                      → {m.title}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {backlinks.length > 0 && (
            <section className="mt-8 border-t border-line pt-5">
              <h4 className="font-serif text-xl">{t('wiki.article.backlinks')}</h4>
              <ul className="mt-2 flex flex-col gap-1">
                {backlinks.map((b) => (
                  <li key={b.id}>
                    <button className="text-accent-text underline decoration-dotted underline-offset-4 hover:underline" onClick={() => onOpenArticle(b.id)}>
                      → {b.title}
                    </button>
                  </li>
                  ))}
              </ul>
            </section>
          )}
          <div className="mt-8">
            <button className="rounded bg-accent px-4 py-2 text-sm font-medium text-accent-ink" onClick={() => onOpenCard(card.id)}>
              {t('wiki.article.openCard')}
            </button>
          </div>
        </div>

        {/* Caixa de informações: imagem, propriedades e blocos próprios. */}
        <WikiInfobox
          card={card}
          type={type}
          bannerSrc={bannerSrc}
          coverItem={coverItem}
          blocks={blocks}
          blockMedia={blockMedia}
          readOnly={readOnly}
          cardTitle={cardTitle}
          renderSecretAware={renderSecretAware}
          onOpenArticle={onOpenArticle}
          onBlocksChanged={() => void loadBlocks().catch(() => undefined)}
        />
      </div>
    </div>
  )
}

/** Rótulo em caixa-alta pequeno e cinza — a marca visual da caixa. */
function BlockLabel({ children }: { children: string }) {
  return <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">{children}</p>
}

function WikiInfobox({
  card,
  type,
  bannerSrc,
  coverItem,
  blocks,
  blockMedia,
  readOnly,
  cardTitle,
  renderSecretAware,
  onOpenArticle,
  onBlocksChanged,
}: {
  card: Card
  type: { schema: { key: string; label: string; kind: string }[] } | null
  bannerSrc: string | null
  coverItem: MediaItem | null
  blocks: WikiBlock[]
  blockMedia: Map<string, MediaItem>
  readOnly: boolean
  cardTitle: (id: string) => string | null
  renderSecretAware: (value: string) => React.ReactNode
  onOpenArticle: (id: string) => void
  onBlocksChanged: () => void
}) {
  const t = useT()
  const [adding, setAdding] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [removing, setRemoving] = useState<WikiBlock | null>(null)

  const move = async (index: number, delta: number) => {
    const next = [...blocks]
    const target = index + delta
    if (target < 0 || target >= next.length) return
    const [moved] = next.splice(index, 1)
    next.splice(target, 0, moved)
    await safeCall(t('wiki.block.error'), () =>
      window.atlas.wikiBlocks.reorder(card.id, next.map((b) => b.id)),
    ).catch(() => undefined)
    onBlocksChanged()
  }

  const remove = async (block: WikiBlock) => {
    setRemoving(null)
    await safeCall(t('wiki.block.error'), () => window.atlas.wikiBlocks.remove(block.id)).catch(
      () => undefined,
    )
    onBlocksChanged()
  }

  return (
    <aside
      className="overflow-hidden rounded-lg border border-line bg-panel shadow-sm lg:sticky lg:top-6"
      aria-label={t('wiki.infobox.aria', { title: card.title })}
    >
      {(bannerSrc || coverItem) && (
        <div className="px-4 pb-3 pt-4">
          <BlockLabel>{t('wiki.infobox.image')}</BlockLabel>
          {coverItem && isVideoMedia(coverItem) ? (
            <video
              src={mediaUrl(coverItem.filePath)}
              className="mt-2 aspect-[4/3] w-full rounded-md object-cover"
              controls
              preload="metadata"
            />
          ) : bannerSrc ? (
            <span className="relative mt-2 block aspect-[4/3] w-full overflow-hidden rounded-md">
              <img
                src={bannerSrc}
                alt={t('wiki.infobox.imageAlt', { title: card.title })}
                className="absolute inset-0 h-full w-full object-cover"
                style={coverItem && !isVideoMedia(coverItem) ? coverStyleOf(card.properties) : undefined}
                data-card-cover={coverItem && !isVideoMedia(coverItem) ? '' : undefined}
              />
            </span>
          ) : null}
        </div>
      )}

      {type?.schema
        // Propriedade vazia não vira bloco: a caixa mostra o que existe,
        // como na referência — preencher continua sendo no card.
        .filter((field) => {
          const value = (card.properties as Record<string, unknown>)[field.key]
          return value !== null && value !== undefined && value !== '' && !(Array.isArray(value) && value.length === 0)
        })
        .map((field) => {
        const value = (card.properties as Record<string, unknown>)[field.key]
        const linkedTitle =
          field.kind === 'card' && typeof value === 'string' && value ? cardTitle(value) : null
        return (
          <div key={field.key} className="border-t border-line px-4 py-3">
            <BlockLabel>{field.label}</BlockLabel>
            <div className="mt-1 text-sm">
              {linkedTitle ? (
                <button
                  className="font-medium text-accent-text underline decoration-dotted underline-offset-4 hover:underline"
                  onClick={() => onOpenArticle(String(value))}
                >
                  {linkedTitle}
                </button>
              ) : field.kind === 'card' ? (
                // Destino secreto (modo jogador) ou apagado: nunca o id cru.
                <span className="text-muted">—</span>
              ) : (
                renderSecretAware(formatProperty(value, t))
              )}
            </div>
          </div>
        )
      })}

      {blocks.map((block, index) => {
        const media = block.mediaId ? blockMedia.get(block.mediaId) : undefined
        const linkedTitle = block.targetCardId ? cardTitle(block.targetCardId) : null
        return (
          <div key={block.id} className="group border-t border-line px-4 py-3">
            <div className="flex items-start justify-between gap-2">
              <BlockLabel>{block.label}</BlockLabel>
              {!readOnly && (
                <span className="flex shrink-0 gap-0.5 text-muted opacity-60 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
                  <button
                    className="rounded px-1 text-xs hover:bg-raised disabled:opacity-30"
                    title={t('wiki.block.moveUp')}
                    aria-label={t('wiki.block.moveUp')}
                    disabled={index === 0}
                    onClick={() => void move(index, -1)}
                  >
                    ↑
                  </button>
                  <button
                    className="rounded px-1 text-xs hover:bg-raised disabled:opacity-30"
                    title={t('wiki.block.moveDown')}
                    aria-label={t('wiki.block.moveDown')}
                    disabled={index === blocks.length - 1}
                    onClick={() => void move(index, 1)}
                  >
                    ↓
                  </button>
                  <button
                    className="rounded px-1 text-xs hover:bg-raised"
                    title={t('wiki.block.edit')}
                    aria-label={t('wiki.block.edit')}
                    onClick={() => {
                      setAdding(false)
                      setEditingId(editingId === block.id ? null : block.id)
                    }}
                  >
                    ✎
                  </button>
                  <button
                    className="rounded px-1 text-xs hover:bg-raised hover:text-danger"
                    title={t('wiki.block.remove')}
                    aria-label={t('wiki.block.remove')}
                    onClick={() => setRemoving(block)}
                  >
                    🗑
                  </button>
                </span>
              )}
            </div>
            {editingId === block.id && !readOnly ? (
              <WikiBlockForm
                card={card}
                block={block}
                onDone={() => {
                  setEditingId(null)
                  onBlocksChanged()
                }}
                onCancel={() => setEditingId(null)}
              />
            ) : (
              <div className="mt-1 text-sm">
                {block.kind === 'text' && (
                  <p className="whitespace-pre-wrap leading-relaxed">{renderSecretAware(block.text)}</p>
                )}
                {block.kind === 'image' && media && (
                  <img
                    src={mediaUrl(media.filePath)}
                    alt={t('wiki.block.imageAlt', { label: block.label })}
                    className="w-full rounded-md object-cover"
                  />
                )}
                {block.kind === 'link' &&
                  (linkedTitle && block.targetCardId ? (
                    <button
                      className="font-medium text-accent-text underline decoration-dotted underline-offset-4 hover:underline"
                      onClick={() => onOpenArticle(block.targetCardId!)}
                    >
                      {linkedTitle}
                    </button>
                  ) : (
                    <span className="text-muted">—</span>
                  ))}
              </div>
            )}
          </div>
        )
      })}

      {!readOnly &&
        (adding ? (
          <div className="border-t border-line px-4 py-3">
            <WikiBlockForm
              card={card}
              block={null}
              onDone={() => {
                setAdding(false)
                onBlocksChanged()
              }}
              onCancel={() => setAdding(false)}
            />
          </div>
        ) : (
          <button
            className="w-full border-t border-line px-4 py-3 text-center text-sm text-muted hover:bg-raised hover:text-ink"
            title={t('wiki.block.addTitle')}
            onClick={() => {
              setEditingId(null)
              setAdding(true)
            }}
          >
            {t('wiki.block.add')}
          </button>
        ))}

      {removing && (
        <ConfirmDialog
          title={t('wiki.block.removeTitle')}
          message={t('wiki.block.removeMessage', { label: removing.label })}
          confirmLabel={t('wiki.block.remove')}
          onConfirm={() => void remove(removing)}
          onCancel={() => setRemoving(null)}
        />
      )}
    </aside>
  )
}

/** Formulário de bloco novo ou edição, dentro da própria caixa. */
function WikiBlockForm({
  card,
  block,
  onDone,
  onCancel,
}: {
  card: Card
  block: WikiBlock | null
  onDone: () => void
  onCancel: () => void
}) {
  const t = useT()
  const cards = useWorkspace((s) => s.cards)
  const [kind, setKind] = useState<WikiBlockKind>(block?.kind ?? 'text')
  const [label, setLabel] = useState(block?.label ?? '')
  const [text, setText] = useState(block?.text ?? '')
  const [mediaId, setMediaId] = useState<string | null>(block?.mediaId ?? null)
  const [targetCardId, setTargetCardId] = useState<string | null>(block?.targetCardId ?? null)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [pickedImage, setPickedImage] = useState<MediaItem | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!mediaId || pickedImage?.id === mediaId) return
    let alive = true
    window.atlas.media.get(mediaId).then((r) => { if (alive && r.ok) setPickedImage(r.data) }).catch(() => undefined)
    return () => { alive = false }
  }, [mediaId, pickedImage?.id])

  const linkCandidates = useMemo(() => cards.filter((c) => c.id !== card.id), [cards, card.id])

  const canSave =
    label.trim() !== '' &&
    (kind === 'text' ? text.trim() !== '' : kind === 'image' ? mediaId !== null : targetCardId !== null)

  const save = async () => {
    if (!canSave || saving) return
    setSaving(true)
    try {
      if (block) {
        await safeCall(t('wiki.block.error'), () =>
          window.atlas.wikiBlocks.update(block.id, {
            label: label.trim(),
            text,
            mediaId,
            targetCardId,
          }),
        )
      } else {
        await safeCall(t('wiki.block.error'), () =>
          window.atlas.wikiBlocks.create({
            cardId: card.id,
            kind,
            label: label.trim(),
            text,
            mediaId,
            targetCardId,
          }),
        )
      }
      onDone()
    } catch {
      // O toast do safeCall já avisou; o formulário fica aberto.
    } finally {
      setSaving(false)
    }
  }

  const labelPlaceholder =
    kind === 'image'
      ? t('wiki.block.labelImagePlaceholder')
      : kind === 'link'
        ? t('wiki.block.labelLinkPlaceholder')
        : t('wiki.block.labelPlaceholder')

  return (
    <div className="mt-1 flex flex-col gap-2">
      {!block && (
        <Tabs
          ariaLabel={t('wiki.block.addTitle')}
          value={kind}
          onChange={setKind}
          items={(['text', 'image', 'link'] as WikiBlockKind[]).map((k) => ({
            id: k,
            label: t(`wiki.block.kind.${k}`),
          }))}
        />
      )}
      <label className="flex flex-col gap-1 text-xs text-muted">
        {t('wiki.block.label')}
        <input
          className="rounded border border-line bg-panel px-2 py-1.5 text-sm text-ink outline-none focus:border-accent"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder={labelPlaceholder}
          autoFocus={!block}
        />
      </label>
      {kind === 'text' && (
        <label className="flex flex-col gap-1 text-xs text-muted">
          {t('wiki.block.text')}
          <textarea
            className="min-h-20 rounded border border-line bg-panel px-2 py-1.5 text-sm text-ink outline-none focus:border-accent"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={t('wiki.block.textPlaceholder')}
          />
        </label>
      )}
      {kind === 'image' && (
        <div className="flex flex-col gap-1">
          <span className="text-xs text-muted">{t('wiki.block.chooseImage')}</span>
          {pickedImage && mediaId === pickedImage.id && (
            <img src={mediaUrl(pickedImage.filePath)} alt={pickedImage.name} className="max-h-40 w-full rounded-md border border-line object-cover" />
          )}
          <button type="button" className="rounded border border-line px-3 py-1.5 text-sm hover:bg-raised" data-wiki-image-picker onClick={() => setPickerOpen(true)}>
            {t('wiki.block.chooseImage')}
          </button>
          {pickerOpen && (
            <MediaPickerModal
              title={t('wiki.block.chooseImage')}
              currentId={mediaId}
              pickable={isStillImage}
              onPick={(item) => { if (item) { setMediaId(item.id); setPickedImage(item) } setPickerOpen(false) }}
              onClose={() => setPickerOpen(false)}
            />
          )}
        </div>
      )}
      {kind === 'link' && (
        <div className="flex flex-col gap-1">
          <span className="text-xs text-muted">{t('wiki.block.chooseCard')}</span>
          <CardPicker
            cards={linkCandidates}
            value={targetCardId}
            placeholder={t('wiki.block.searchCard')}
            ariaLabel={t('wiki.block.searchCard')}
            limit={30}
            showSecretLock
            dataAttr="wiki-link"
            onPick={(picked) => setTargetCardId(picked?.id ?? null)}
          />
        </div>
      )}
      <div className="flex justify-end gap-2">
        <button className="rounded border border-line px-3 py-1.5 text-sm hover:bg-raised" onClick={onCancel}>
          {t('common.cancel')}
        </button>
        <button
          className="rounded bg-accent px-3 py-1.5 text-sm font-medium text-accent-ink disabled:opacity-50"
          disabled={!canSave || saving}
          onClick={() => void save()}
        >
          {t('wiki.block.save')}
        </button>
      </div>
    </div>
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
