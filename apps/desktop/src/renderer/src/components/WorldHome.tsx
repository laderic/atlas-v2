import { useCallback, useEffect, useState } from 'react'
import type { Card, MapSummary, World, WorldHomeData, WorldTheme } from '@atlas/core'
import { extractTags, plainText } from '@atlas/core/browser'
import { mediaUrl } from '../lib/media'
import { safeCall } from '../lib/safeApi'
import { useUi } from '../store/ui'
import { useWorkspace } from '../store/workspace'
import { CardObject } from './CardObject'
import { ConfirmDialog } from './ConfirmDialog'
import { EmptyState, LoadingState } from './LoadingState'
import { TypePicker } from './TypePicker'

const THEMES: { id: WorldTheme; label: string }[] = [
  { id: 'dark', label: 'Escuro' },
  { id: 'light', label: 'Claro' },
  { id: 'parchment', label: 'Pergaminho' },
]

/**
 * Home do mundo (0.6.0, Fase 5 — direção visual aprovada): a tela
 * principal do mundo, estilo Campfire + vvd/LegendKeeper. Banner grande
 * (no App, acima), mapa do mundo em destaque no centro quando houver
 * mapa, com os cards ao redor: destaques (cards com capa), fixados,
 * recentes e as contagens por tipo. As configurações do mundo ficam
 * embaixo, na mesma tela.
 */
export function WorldHome({
  world,
  onOpenCard,
  onOpenTag,
  onOpenMap,
}: {
  world: World
  onOpenCard: (id: string) => void
  onOpenTag: (tag: string) => void
  onOpenMap: (mapId: string) => void
}) {
  const { updateWorld, removeWorld, createCard, cardTypes, media, patchCardLocal, ensureMediaItems } = useWorkspace()
  const [home, setHome] = useState<WorldHomeData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [name, setName] = useState(world.name)
  const [description, setDescription] = useState(world.description ?? '')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [showTypePicker, setShowTypePicker] = useState(false)

  const load = useCallback(async () => {
    setError(null)
    try {
      const data = await safeCall('Não foi possível carregar a home do mundo', () => window.atlas.worlds.home(world.id))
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

  const togglePin = async (card: Card) => {
    const updated = await safeCall('Não foi possível fixar o card', () =>
      window.atlas.cards.update(card.id, { pinned: !card.pinned }),
    )
    patchCardLocal(card.id, { pinned: updated.pinned })
    await load()
  }

  const mediaById = new Map(media.map((m) => [m.id, m]))
  const typeOf = (card: Card) => cardTypes.find((t) => t.id === card.typeId)
  const cardProps = (card: Card) => ({
    type: typeOf(card),
    cover: card.coverMediaId ? mediaById.get(card.coverMediaId) : undefined,
    tags: extractTags(card.content),
    excerpt: plainText(card.content).replace(/\s+/g, ' ').trim().slice(0, 120) || undefined,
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
          <p className="text-danger">Não foi possível carregar a home do mundo: {error}</p>
          <button className="btn btn-primary btn-sm mt-2" onClick={() => void load()}>
            Tentar de novo
          </button>
        </div>
      ) : !home || !stats ? (
        <LoadingState label="Carregando a home do mundo…" lines={4} />
      ) : (
        <>
          {/* Linha principal: mapa em destaque no centro, fixados ao lado. */}
          <div className="grid gap-4 lg:grid-cols-3">
            <section className="card-surface flex flex-col overflow-hidden lg:col-span-2" aria-label="Mapa do mundo">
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
                      {featuredMap.map.kind === 'drawn' ? 'Mapa desenhado' : 'Mapa de imagem'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 p-4">
                    <div className="min-w-0 flex-1">
                      <h3 className="truncate font-serif text-xl">{featuredMap.map.name}</h3>
                      <p className="text-sm text-muted">
                        {featuredMap.pinCount} {featuredMap.pinCount === 1 ? 'pin' : 'pins'} · {featuredMap.stampCount}{' '}
                        {featuredMap.stampCount === 1 ? 'carimbo' : 'carimbos'} · {featuredMap.pathCount}{' '}
                        {featuredMap.pathCount === 1 ? 'caminho' : 'caminhos'}
                        {home.maps.length > 1 && ` · +${home.maps.length - 1} ${home.maps.length - 1 === 1 ? 'outro mapa' : 'outros mapas'}`}
                      </p>
                    </div>
                    <button className="btn btn-primary btn-sm" onClick={() => onOpenMap(featuredMap.map.id)}>
                      Abrir mapa
                    </button>
                  </div>
                </>
              ) : (
                <EmptyState
                  title="Nenhum mapa ainda"
                  hint="O mapa do mundo aparece aqui em destaque, com os cards ao redor. Crie um mapa desenhado ou de imagem para começar."
                  action={
                    <button className="btn btn-primary btn-sm" onClick={() => onOpenMap('')}>
                      Criar o primeiro mapa
                    </button>
                  }
                />
              )}
            </section>

            <section className="card-surface flex flex-col p-4" aria-label="Cards fixados">
              <h3 className="mb-1 font-serif text-xl">Fixados</h3>
              <p className="mb-3 text-sm text-muted">Os cards mais importantes do mundo, sempre à mão.</p>
              {stats.pinned.length === 0 ? (
                <p className="text-sm text-muted">
                  Nada fixado ainda. Na lista de cards, toque na estrela (☆) de um card para fixá-lo aqui.
                </p>
              ) : (
                <ul className="flex flex-col gap-2 overflow-auto">
                  {stats.pinned.map((card) => (
                    <li key={card.id}>
                      <CardObject card={card} {...cardProps(card)} onOpen={() => onOpenCard(card.id)} onTogglePin={() => void togglePin(card)} onOpenTag={onOpenTag} />
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          {/* Destaques: cards com capa. */}
          <section aria-label="Destaques do mundo">
            <h3 className="mb-2 font-serif text-xl">Destaques</h3>
            {stats.featured.length === 0 ? (
              <p className="text-sm text-muted">Nenhum card com capa ainda — a capa de um card o traz para cá.</p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {stats.featured.map((card) => (
                  <CardObject
                    key={card.id}
                    card={card}
                    {...cardProps(card)}
                    layout="grid"
                    onOpen={() => onOpenCard(card.id)}
                    onTogglePin={() => void togglePin(card)}
                    onOpenTag={onOpenTag}
                  />
                ))}
              </div>
            )}
          </section>

          {/* Visão geral: contagens por tipo + recentes. */}
          <section aria-label="Visão geral do mundo">
            <h3 className="mb-2 font-serif text-xl">Visão geral</h3>
            <p className="text-sm text-muted">
              {stats.totalCards} {stats.totalCards === 1 ? 'card' : 'cards'} · {stats.totalTypes} tipos ·{' '}
              {stats.totalFolders} {stats.totalFolders === 1 ? 'pasta' : 'pastas'}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {stats.byType.map((t) => (
                <span key={t.typeId ?? 'sem-tipo'} className="inline-flex items-center gap-1.5 rounded-full bg-raised px-3 py-1 text-sm">
                  <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: t.color ?? 'var(--muted)' }} aria-hidden />
                  {t.name} · {t.count}
                </span>
              ))}
              {stats.byType.length === 0 && <span className="text-sm text-muted">Nenhum card ainda.</span>}
            </div>
            <h4 className="mb-2 mt-5 text-sm font-medium text-muted">Recentes</h4>
            {stats.recent.length === 0 ? (
              <p className="text-sm text-muted">Crie o primeiro card para vê-lo aqui.</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {stats.recent.map((card) => (
                  <li key={card.id}>
                    <CardObject card={card} {...cardProps(card)} onOpen={() => onOpenCard(card.id)} onTogglePin={() => void togglePin(card)} onOpenTag={onOpenTag} />
                  </li>
                ))}
              </ul>
            )}
            <button className="btn btn-primary mt-4" onClick={() => setShowTypePicker(true)}>
              + Novo card
            </button>
            {showTypePicker && (
              <TypePicker
                types={cardTypes}
                onClose={() => setShowTypePicker(false)}
                onPick={async (typeId) => {
                  setShowTypePicker(false)
                  const card = await createCard({ title: 'Novo card', typeId: typeId ?? undefined })
                  onOpenCard(card.id)
                }}
              />
            )}
          </section>
        </>
      )}

      <section aria-label="Configurações do mundo" className="card-surface p-5">
        <h3 className="mb-3 font-serif text-xl">Configurações do mundo</h3>
        <label className="mb-3 block text-sm">
          <span className="text-muted">Nome</span>
          <input
            className="input mt-1"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => void saveName()}
            aria-label="Nome do mundo"
          />
        </label>
        <label className="mb-3 block text-sm">
          <span className="text-muted">Descrição</span>
          <textarea spellCheck lang="pt-BR" className="input mt-1" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} onBlur={() => void saveDescription()} aria-label="Descrição do mundo" />
        </label>
        <div className="mb-4">
          <span className="text-sm text-muted">Tema</span>
          <div className="mt-1 flex gap-2">
            {THEMES.map((t) => (
              <button
                key={t.id}
                className={`btn btn-sm ${world.theme === t.id ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => void updateWorld(world.id, { theme: t.id })}
                aria-pressed={world.theme === t.id}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
        <button className="btn btn-danger btn-sm" onClick={() => setConfirmDelete(true)}>
          Excluir mundo…
        </button>
      </section>

      {confirmDelete && (
        <ConfirmDialog
          title={`Excluir o mundo "${world.name}"?`}
          message="O mundo, todos os seus cards e a mídia serão apagados. Um backup automático é feito antes, para você poder restaurar se mudar de ideia."
          confirmLabel="Excluir mundo"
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
