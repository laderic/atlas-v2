import { useState } from 'react'
import { useWorkspace } from '../store/workspace'

/**
 * Tela de Tags (0.2.3): lista as tags do mundo ativo com a quantidade de
 * cards que usam cada uma e um campo para descrever o que a tag significa
 * (pedido 5 — "tags devem ter um espaço para descrever o que é").
 * Clicar numa tag abre a lista de cards filtrada por ela.
 */
export function TagsView({ onOpenTag }: { onOpenTag: (tag: string) => void }) {
  const tags = useWorkspace((s) => s.tags)
  const tagMeta = useWorkspace((s) => s.tagMeta)
  const setTagDescription = useWorkspace((s) => s.setTagDescription)
  const [editing, setEditing] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState<string | null>(null)

  const descriptionOf = (tag: string) => tagMeta.find((m) => m.tag === tag)?.description ?? null

  const save = async (tag: string) => {
    const value = editing[tag] ?? ''
    setSaving(tag)
    try {
      await setTagDescription(tag, value)
      setEditing((e) => {
        const next = { ...e }
        delete next[tag]
        return next
      })
    } finally {
      setSaving(null)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h2 className="font-serif text-2xl">Tags</h2>
        <p className="text-sm text-muted">
          Cada tag pode ter uma descrição — o que ela significa no seu mundo. Clique numa tag para ver os cards que a
          usam.
        </p>
      </div>
      {tags.length === 0 && <p className="text-muted">Nenhuma tag ainda. Use #nome no texto de um card para criar uma.</p>}
      <ul className="flex flex-col gap-3">
        {tags.map(({ tag, count }) => {
          const desc = descriptionOf(tag)
          const draft = editing[tag]
          return (
            <li key={tag} className="rounded-xl border border-line bg-panel p-4">
              <div className="flex items-center gap-3">
                <button
                  className="rounded bg-raised px-2.5 py-1 font-medium text-[#e8a33d] hover:underline"
                  onClick={() => onOpenTag(tag)}
                  title="Ver cards com esta tag"
                >
                  #{tag}
                </button>
                <span className="text-sm text-muted">
                  {count} {count === 1 ? 'card' : 'cards'}
                </span>
              </div>
              {draft === undefined ? (
                <p className="mt-2 text-sm text-muted">
                  {desc ?? 'Sem descrição.'}{' '}
                  <button
                    className="text-accent hover:underline"
                    onClick={() => setEditing((e) => ({ ...e, [tag]: desc ?? '' }))}
                  >
                    {desc ? 'Editar descrição' : 'Adicionar descrição'}
                  </button>
                </p>
              ) : (
                <div className="mt-2 flex flex-col gap-2">
                  <textarea
                    className="min-h-16 w-full rounded bg-raised px-3 py-2 text-sm outline-none"
                    value={draft}
                    onChange={(e) => setEditing((prev) => ({ ...prev, [tag]: e.target.value }))}
                    placeholder="O que esta tag significa?"
                    aria-label={`Descrição da tag ${tag}`}
                  />
                  <div className="flex gap-2">
                    <button
                      className="rounded bg-accent px-3 py-1.5 text-sm font-medium text-accent-ink disabled:opacity-50"
                      disabled={saving === tag}
                      onClick={() => void save(tag)}
                    >
                      Salvar
                    </button>
                    <button
                      className="rounded border border-line px-3 py-1.5 text-sm"
                      onClick={() =>
                        setEditing((e) => {
                          const next = { ...e }
                          delete next[tag]
                          return next
                        })
                      }
                    >
                      Cancelar
                    </button>
                  </div>
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
