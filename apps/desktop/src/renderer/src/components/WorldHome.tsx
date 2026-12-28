import { useCallback, useEffect, useState } from 'react'
import type { CardSummary, MapSummary, World, WorldHomeData, WorldTheme } from '@atlas/core'
import { mediaUrl } from '../lib/media'
import { safeCall } from '../lib/safeApi'
import { useLocale, useT } from '../store/locale'
import { useUi } from '../store/ui'
import { useWorkspace } from '../store/workspace'
import { usePlayerMode } from '../store/player'
import { useLastOpened } from '../store/lastOpened'
import { lastOpenedWhen, type LastOpened } from '@atlas/core/browser'
import { BooksShelf } from './BooksShelf'
import { CardObject } from './CardObject'
import { ConfirmDialog } from './ConfirmDialog'
import { EmptyState, LoadingState } from './LoadingState'
import { GraphView } from './GraphView'
import { TypePicker } from './TypePicker'

const THEMES: { id: WorldTheme; labelKey: string }[] = [
  { id: 'dark', labelKey: 'settings.theme.dark' },
  { id: 'light', labelKey: 'settings.theme.light' },
  { id: 'parchment', labelKey: 'settings.theme.parchment' },
]

/**
 * Home do mundo (0.6.0, Fase 5 — direção visual aprovada): a tela
 * principal do mundo, estilo Campfire + vvd/LegendKeeper. Banner grande
 * (no App, acima), mapa do mundo em destaque no centro quando houver
 * mapa, com os cards ao redor: destaques (cards com capa), fixados,
 * recentes e as contagens por tipo. As configurações do mundo ficam
 * embaixo, na mesma tela.
 *
 * O grafo de relações mora aqui desde a 0.6.41 (pedido do laderic:
 * sem aba própria na barra lateral) — bloco embutido depois do mapa,
 * com busca, filtro por tipo e zoom, e botão para expandir em tela
 * cheia a partir da home (Esc ou o botão fecham, sem remontar).
 */
export function WorldHome({
  world,
  onOpenCard,
  onOpenTag,
  onOpenMap,
  onContinue,
  onOpenBook,
}: {
  world: World
  onOpenCard: (id: string) => void
  onOpenTag: (tag: string) => void
  onOpenMap: (mapId: string) => void
  onContinue: (entry: LastOpened) => void
  onOpenBook: (bookId: string) => void
}) {
  const t = useT()
  const readOnly = usePlayerMode()
  const locale = useLocale((s) => s.locale)
  const { updateWorld, removeWorld, createCard, cardTypes, media, patchCardLocal, ensureMediaItems, cards } = useWorkspace()
  const lastOpened = useLastOpened((s) => s.byWorld[world.id])
  const [home, setHome] = useState<WorldHomeData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [name, setName] = useState(world.name)
  const [description, setDescription] = useState(world.description ?? '')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [showTypePicker, setShowTypePicker] = useState(false)
  const [graphExpanded, setGraphExpanded] = useState(false)

  const load = useCallback(async () => {
    setError(null)
    try {
      const data = await safeCall(t('home.loadHomeError'), () => window.atlas.worlds.home(world.id))
      setHome(data)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }, [world.id])

  useEffect(() => {
    setName(world.name)
    setDescription(world.description ?? '')
  }, [world.id, world.name, world.description])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    if (!graphExpanded) return
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setGraphExpanded(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [graphExpanded])

  // Capas fora da lista do mundo (0.6.6): Destaques, fixados, recentes
  // e o mapa em destaque mostram a foto da capa — se a mídia não veio
  // na lista do mundo, busca por id para a foto aparecer. O `media`
  // está nas dependências de propósito: se o `loadMedia` resolver
  // depois e repor a lista, o efeito roda de novo e busca as que faltam.
  useEffect(() => {
    if (!home) return
    void ensureMediaItems([
      ...home.stats.featured.map((c) => c.coverMediaId),
      ...home.stats.pinned.map((c) => c.coverMediaId),
      ...home.stats.recent.map((c) => c.coverMediaId),
      home.maps[0]?.map.backgroundMediaId,
    ])
  }, [home, media, ensureMediaItems])

  const saveName = async () => {
    if (!name.trim() || name.trim() === world.name) return
    await updateWorld(world.id, { name: name.trim() })
    useUi.getState().setSaveStatus('saved')
  }

  const saveDescription = async () => {
    if (description.trim() === (world.description ?? '')) return
    await updateWorld(world.id, { description: description.trim() || null })
    useUi.getState().setSaveStatus('saved')
  }

  const togglePin = async (card: CardSummary) => {
    const updated = await safeCall(t('home.pinError'), () =>
      window.atlas.cards.update(card.id, { pinned: !card.pinned }),
    )
    patchCardLocal(card.id, { pinned: updated.pinned })
    await load()
  }

  const mediaById = new Map(media.map((m) => [m.id, m]))
  const typeOf = (card: CardSummary) => cardTypes.find((t) => t.id === card.typeId)
  const cardProps = (card: CardSummary) => ({
    type: typeOf(card),
    cover: card.coverMediaId ? mediaById.get(card.coverMediaId) : undefined,
    tags: card.tags,
    excerpt: card.excerpt.slice(0, 120) || undefined,
  })

  const stats = home?.stats ?? null
  const featuredMap: MapSummary | null = home?.maps[0] ?? null
  const featuredMapCover =
    featuredMap?.map.kind === 'image' && featuredMap.map.backgroundMediaId
      ? mediaById.get(featuredMap.map.backgroundMediaId)
      : undefined

  return (
    <div className="flex flex-col gap-6">
      {error ? (
        <div className="card-surface p-4" role="alert">
          <p className="text-danger">{t('home.loadHomeFailed', { error })}</p>
          <button className="btn btn-primary btn-sm mt-2" onClick={() => void load()}>
            {t('common.retry')}
          </button>
        </div>
      ) : !home || !stats ? (
        <LoadingState label={t('home.homeLoading')} lines={4} />
      ) : (
        <>
          {lastOpened &&
            lastOpened.kind !== 'chapter' &&
            (lastOpened.kind !== 'card' || cards.some((c) => c.id === lastOpened.id)) &&
            (lastOpened.kind !== 'map' || home.maps.some((m) => m.map.id === lastOpened.id)) && (
              <section className="card-surface flex flex-wrap items-center gap-3 p-4" aria-label={t('continue.title')} data-continue>
                <span className="text-2xl" aria-hidden>
                  {lastOpened.kind === 'card' ? '🃏' : '🗺'}
                </span>
                <div className="min-w-0 flex-1">
                  <h3 className="font-serif text-lg">{t('continue.title')}</h3>
                  <p className="truncate text-sm text-muted">
                    {t(`continue.kind.${lastOpened.kind}`)} · <span className="font-medium text-ink">{lastOpened.title}</span>
                    {' · '}
                    {t(`continue.when.${lastOpenedWhen(lastOpened.at, Date.now())}`, {
                      time: new Date(lastOpened.at).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' }),
                      date: new Date(lastOpened.at).toLocaleDateString(locale),
                    })}
                  </p>
                </div>
                <button
                  className="btn btn-primary btn-sm"
                  aria-label={t('continue.open', { title: lastOpened.title })}
                  onClick={() => onContinue(lastOpened)}
                >
                  {t('continue.title')} →
                </button>
              </section>
            )}
          {/* Prateleira "Seus livros" (1.0.29): lombadas, "+" para criar
              e a faixa de continuar o capítulo onde parou. */}
          <BooksShelf
            worldId={world.id}
            readOnly={readOnly}
            lastOpened={lastOpened}
            onOpenBook={onOpenBook}
            onContinueChapter={(chapterId) => {
              if (lastOpened) onContinue({ ...lastOpened, kind: 'chapter', id: chapterId })
            }}
          />
          {/* Linha principal: mapa em destaque no centro, fixados ao lado. */}
          <div className="grid gap-4 lg:grid-cols-3">
            <section className="card-surface flex flex-col overflow-hidden lg:col-span-2" aria-label={t('home.map.aria')}>
              {featuredMap ? (
                <>
                  <div className="relative h-64 w-full overflow-hidden">
                    {featuredMapCover ? (
                      <img src={mediaUrl(featuredMapCover.filePath)} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <div
                        className="flex h-full w-full items-center justify-center"
                        style={{ background: 'linear-gradient(135deg, #f0e4c4, #e9dcbd 55%, #dcc99a)' }}
                        aria-hidden
                      >
                        <span className="font-serif text-4xl" style={{ color: '#5b4630' }}>
                          {featuredMap.map.name}
                        </span>
                      </div>
                    )}
                    <span className="absolute left-3 top-3 rounded bg-black/60 px-2 py-1 text-xs font-medium text-white">
                      {featuredMap.map.kind === 'drawn' ? t('home.map.drawn') : t('home.map.image')}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 p-4">
                    <div className="min-w-0 flex-1">
                      <h3 className="truncate font-serif text-xl">{featuredMap.map.name}</h3>
                      <p className="text-sm text-muted">
                        {featuredMap.pinCount} {featuredMap.pinCount === 1 ? t('home.map.pin.one') : t('home.map.pin.other')} · {featuredMap.stampCount}{' '}
                        {featuredMap.stampCount === 1 ? t('home.map.stamp.one') : t('home.map.stamp.other')} · {featuredMap.pathCount}{' '}
                        {featuredMap.pathCount === 1 ? t('home.map.path.one') : t('home.map.path.other')}
                        {home.maps.length > 1 && ` · +${home.maps.length - 1} ${home.maps.length - 1 === 1 ? t('home.map.other.one') : t('home.map.other.other')}`}
                      </p>
                    </div>
                    <button className="btn btn-primary btn-sm" onClick={() => onOpenMap(featuredMap.map.id)}>
                      {t('home.map.open')}
                    </button>
                  </div>
                </>
              ) : (
                <EmptyState
                  title={t('home.map.empty.title')}
                  hint={t('home.map.empty.hint')}
                  action={
                    readOnly ? undefined : (
                      <button className="btn btn-primary btn-sm" onClick={() => onOpenMap('')}>
                        {t('home.map.createFirst')}
                      </button>
                    )
                  }
                />
              )}
            </section>

            <section className="card-surface flex flex-col p-4" aria-label={t('home.pinned.aria')}>
              <h3 className="mb-1 font-serif text-xl">{t('home.pinned.title')}</h3>
              <p className="mb-3 text-sm text-muted">{t('home.pinned.hint')}</p>
              {stats.pinned.length === 0 ? (
                <p className="text-sm text-muted">
                  {t('home.pinned.empty')}
                </p>
              ) : (
                <ul className="flex flex-col gap-2 overflow-auto">
                  {stats.pinned.map((card) => (
                    <li key={card.id}>
                      <CardObject card={card} {...cardProps(card)} onOpen={() => onOpenCard(card.id)} onTogglePin={readOnly ? undefined : () => void togglePin(card)} onOpenTag={onOpenTag} />
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          {/* Grafo de relações embutido na home (0.6.41), sem aba própria. */}
          <section
            aria-label={t('graph.title')}
            className={
              graphExpanded
                ? 'fixed inset-0 z-40 flex flex-col gap-3 overflow-auto bg-bg p-6'
                : 'card-surface flex flex-col gap-3 p-4'
            }
          >
            <div className="flex items-center gap-3">
              <span className="flex-1" />
              <button
                className="btn btn-ghost btn-sm"
                onClick={() => setGraphExpanded((prev) => !prev)}
                aria-expanded={graphExpanded}
              >
                {graphExpanded ? t('graph.collapse') : `⛶ ${t('graph.expand')}`}
              </button>
            </div>
            <div className={graphExpanded ? 'flex min-h-0 flex-1 flex-col' : 'contents'}>
              <GraphView worldId={world.id} onOpenCard={onOpenCard} embedded={!graphExpanded} />
            </div>
          </section>

          {/* Destaques: cards com capa. */}
          <section aria-label={t('home.featured.aria')}>
            <h3 className="mb-2 font-serif text-xl">{t('home.featured.title')}</h3>
            {stats.featured.length === 0 ? (
              <p className="text-sm text-muted">{t('home.featured.empty')}</p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {stats.featured.map((card) => (
                  <CardObject
                    key={card.id}
                    card={card}
                    {...cardProps(card)}
                    layout="grid"
                    onOpen={() => onOpenCard(card.id)}
                    onTogglePin={readOnly ? undefined : () => void togglePin(card)}
                    onOpenTag={onOpenTag}
                  />
                ))}
              </div>
            )}
          </section>

          {/* Visão geral: contagens por tipo + recentes. */}
          <section aria-label={t('home.overview.aria')}>
            <h3 className="mb-2 font-serif text-xl">{t('home.overview.title')}</h3>
            <p className="text-sm text-muted">
              {stats.totalCards} {stats.totalCards === 1 ? t('home.overview.card.one') : t('home.overview.card.other')} · {stats.totalTypes} {stats.totalTypes === 1 ? t('home.overview.type.one') : t('home.overview.type.other')} ·{' '}
              {stats.totalFolders} {stats.totalFolders === 1 ? t('home.overview.folder.one') : t('home.overview.folder.other')}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {stats.byType.map((byType) => (
                <span key={byType.typeId ?? 'sem-tipo'} className="inline-flex items-center gap-1.5 rounded-full bg-raised px-3 py-1 text-sm">
                  <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: byType.color ?? 'var(--muted)' }} aria-hidden />
                  {byType.typeId === null ? t('home.overview.noType') : byType.name} · {byType.count}
                </span>
              ))}
              {stats.byType.length === 0 && <span className="text-sm text-muted">{t('home.overview.noCards')}</span>}
            </div>
            <h4 className="mb-2 mt-5 text-sm font-medium text-muted">{t('home.overview.recent')}</h4>
            {stats.recent.length === 0 ? (
              <p className="text-sm text-muted">{t('home.overview.recentEmpty')}</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {stats.recent.map((card) => (
                  <li key={card.id}>
                    <CardObject card={card} {...cardProps(card)} onOpen={() => onOpenCard(card.id)} onTogglePin={readOnly ? undefined : () => void togglePin(card)} onOpenTag={onOpenTag} />
                  </li>
                ))}
              </ul>
            )}
            {!readOnly && (
              <button className="btn btn-primary mt-4" onClick={() => setShowTypePicker(true)}>
                {t('home.overview.newCard')}
              </button>
            )}
            {!readOnly && showTypePicker && (
              <TypePicker
                types={cardTypes}
                onClose={() => setShowTypePicker(false)}
                onPick={async (typeId) => {
                  setShowTypePicker(false)
                  const card = await createCard({ title: t('cards.newCardTitle'), typeId: typeId ?? undefined })
                  onOpenCard(card.id)
                }}
              />
            )}
          </section>
        </>
      )}

      {!readOnly && (<section aria-label={t('home.worldSettings.aria')} className="card-surface p-5">
        <h3 className="mb-3 font-serif text-xl">{t('home.worldSettings.title')}</h3>
        <label className="mb-3 block text-sm">
          <span className="text-muted">{t('home.worldSettings.name')}</span>
          <input
            className="input mt-1"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => void saveName()}
            aria-label={t('home.worldSettings.nameAria')}
          />
        </label>
        <label className="mb-3 block text-sm">
          <span className="text-muted">{t('home.worldSettings.description')}</span>
          <textarea spellCheck lang={locale} className="input mt-1" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} onBlur={() => void saveDescription()} aria-label={t('home.worldSettings.descriptionAria')} />
        </label>
        <div className="mb-4">
          <span className="text-sm text-muted">{t('home.worldSettings.theme')}</span>
          <div className="mt-1 flex gap-2">
            {THEMES.map((theme) => (
              <button
                key={theme.id}
                className={`btn btn-sm ${world.theme === theme.id ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => void updateWorld(world.id, { theme: theme.id })}
                aria-pressed={world.theme === theme.id}
              >
                {t(theme.labelKey)}
              </button>
            ))}
          </div>
        </div>
        <button className="btn btn-danger btn-sm" onClick={() => setConfirmDelete(true)}>
          {t('home.worldSettings.delete')}
        </button>
      </section>)}

      {!readOnly && confirmDelete && (
        <ConfirmDialog
          title={t('home.worldSettings.deleteTitle', { name: world.name })}
          message={t('home.worldSettings.deleteMessage')}
          confirmLabel={t('home.worldSettings.deleteConfirm')}
          onCancel={() => setConfirmDelete(false)}
          onConfirm={() => {
            setConfirmDelete(false)
            void removeWorld(world.id)
          }}
        />
      )}
    </div>
  )
}
