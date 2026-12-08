import { useEffect, useState } from 'react'
import type { Card, World, WorldStats, WorldTheme } from '@atlas/core'
import { safeCall } from '../lib/safeApi'
import { useWorkspace } from '../store/workspace'
import { ConfirmDialog } from './ConfirmDialog'
import { TypePicker } from './TypePicker'

const THEMES: { id: WorldTheme; label: string }[] = [
  { id: 'dark', label: 'Escuro' },
  { id: 'light', label: 'Claro' },
  { id: 'parchment', label: 'Pergaminho' },
]

/**
 * Painel da home do mundo: estatísticas, cards recentes e configurações do
 * mundo (nome, descrição, tema e exclusão com confirmação + backup).
 */
export function WorldHome({ world, onOpenCard }: { world: World; onOpenCard: (id: string) => void }) {
  const { updateWorld, removeWorld, createCard, cardTypes } = useWorkspace()
  const [stats, setStats] = useState<WorldStats | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [name, setName] = useState(world.name)
  const [description, setDescription] = useState(world.description ?? '')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [showTypePicker, setShowTypePicker] = useState(false)

  useEffect(() => {
    setName(world.name)
    setDescription(world.description ?? '')
  }, [world.id, world.name, world.description])

  useEffect(() => {
    let alive = true
    safeCall('Não foi possível carregar as estatísticas', () => window.atlas.worlds.stats(world.id))
      .then((s) => {
        if (alive) setStats(s)
      })
      .catch((err: unknown) => {
        if (alive) setError(err instanceof Error ? err.message : String(err))
      })
    return () => {
      alive = false
    }
  }, [world.id])

  const saveName = async () => {
    if (!name.trim() || name.trim() === world.name) return
    await updateWorld(world.id, { name: name.trim() })
  }

  const saveDescription = async () => {
    if (description.trim() === (world.description ?? '')) return
    await updateWorld(world.id, { description: description.trim() || null })
  }

  return (
    <div className="flex flex-col gap-5">
      <section aria-label="Estatísticas do mundo">
        <h3 className="mb-2 font-serif text-xl">Visão geral</h3>
        {error ? (
          <p className="text-sm text-danger">Não foi possível carregar as estatísticas: {error}</p>
        ) : !stats ? (
          <p className="text-sm text-muted">Carregando…</p>
        ) : (
          <>
            <p className="text-sm text-muted">
              {stats.totalCards} {stats.totalCards === 1 ? 'card' : 'cards'} · {stats.totalTypes} tipos ·{' '}
              {stats.totalFolders} {stats.totalFolders === 1 ? 'pasta' : 'pastas'}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {stats.byType.map((t) => (
                <span key={t.typeId ?? 'sem-tipo'} className="inline-flex items-center gap-1.5 rounded-full bg-raised px-3 py-1 text-sm">
                  <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: t.color ?? '#9a9cab' }} aria-hidden />
                  {t.name} · {t.count}
                </span>
              ))}
              {stats.byType.length === 0 && <span className="text-sm text-muted">Nenhum card ainda.</span>}
            </div>
            <h4 className="mb-2 mt-5 text-sm font-medium text-muted">Recentes</h4>
            {stats.recent.length === 0 ? (
              <p className="text-sm text-muted">Crie o primeiro card para vê-lo aqui.</p>
            ) : (
              <ul className="flex flex-col gap-1">
                {stats.recent.map((card: Card) => (
                  <li key={card.id}>
                    <button className="w-full rounded px-3 py-2 text-left hover:bg-raised" onClick={() => onOpenCard(card.id)}>
                      {card.title}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <button
              className="mt-4 rounded bg-accent px-4 py-2 font-medium text-accent-ink"
              onClick={() => setShowTypePicker(true)}
            >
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
          </>
        )}
      </section>

      <section aria-label="Configurações do mundo" className="rounded-lg bg-raised p-4">
        <h3 className="mb-3 font-serif text-xl">Configurações do mundo</h3>
        <label className="mb-3 block text-sm">
          <span className="text-muted">Nome</span>
          <input
            className="mt-1 w-full rounded bg-panel px-3 py-2 text-ink outline-none"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => void saveName()}
            aria-label="Nome do mundo"
          />
        </label>
        <label className="mb-3 block text-sm">
          <span className="text-muted">Descrição</span>
          <textarea
            className="mt-1 w-full rounded bg-panel px-3 py-2 text-ink outline-none"
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            onBlur={() => void saveDescription()}
            aria-label="Descrição do mundo"
          />
        </label>
        <div className="mb-4">
          <span className="text-sm text-muted">Tema</span>
          <div className="mt-1 flex gap-2">
            {THEMES.map((t) => (
              <button
                key={t.id}
                className={`rounded px-3 py-1.5 text-sm ${world.theme === t.id ? 'bg-accent text-accent-ink' : 'border border-line'}`}
                onClick={() => void updateWorld(world.id, { theme: t.id })}
                aria-pressed={world.theme === t.id}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
        <button className="rounded border border-danger px-3 py-2 text-sm text-danger" onClick={() => setConfirmDelete(true)}>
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
