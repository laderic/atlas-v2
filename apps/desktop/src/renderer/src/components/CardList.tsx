import { useEffect, useMemo, useRef } from 'react'
import { extractTags, plainText } from '@atlas/core/browser'
import type { Card } from '@atlas/core'
import { useWorkspace } from '../store/workspace'

/**
 * Lista de cards do mundo ativo: busca (FTS5), filtros por tipo, pasta e
 * tag, e criação rápida. Clicar num card abre o editor.
 */
export function CardList() {
  const {
    cards,
    cardTypes,
    folders,
    tags,
    searchQuery,
    setSearchQuery,
    searchResults,
    runSearch,
    typeFilter,
    folderFilter,
    tagFilter,
    setTypeFilter,
    setFolderFilter,
    setTagFilter,
    selectedCardId,
    selectCard,
    createCard,
  } = useWorkspace()
  const timerRef = useRef<number | undefined>(undefined)

  useEffect(() => {
    window.clearTimeout(timerRef.current)
    if (!searchQuery.trim()) return
    timerRef.current = window.setTimeout(() => void runSearch(searchQuery), 300)
    return () => window.clearTimeout(timerRef.current)
  }, [searchQuery, runSearch])

  const visible = useMemo(() => {
    let list: Card[] = searchResults ?? cards
    if (typeFilter) list = list.filter((c) => c.typeId === typeFilter)
    else if (typeFilter === '') list = list.filter((c) => c.typeId === null)
    if (folderFilter) list = list.filter((c) => c.folderId === folderFilter)
    else if (folderFilter === '') list = list.filter((c) => c.folderId === null)
    if (tagFilter) list = list.filter((c) => extractTags(c.content).includes(tagFilter))
    return list
  }, [searchResults, cards, typeFilter, folderFilter, tagFilter])

  const typeOf = (card: Card) => cardTypes.find((t) => t.id === card.typeId)

  return (
    <div className="flex min-h-0 flex-col gap-3">
      <div className="flex gap-2">
        <input
          className="min-w-0 flex-1 rounded bg-panel px-3 py-2 text-ink outline-none"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Buscar cards… (Ctrl+K)"
          aria-label="Buscar cards"
        />
        <button
          className="shrink-0 rounded bg-accent px-4 py-2 font-medium text-accent-ink"
          onClick={async () => {
            const card = await createCard({ title: 'Novo card', typeId: typeFilter || undefined, folderId: folderFilter || undefined })
            selectCard(card.id)
          }}
        >
          + Card
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        <select
          className="rounded bg-panel px-2 py-1.5 text-sm outline-none"
          value={typeFilter === null ? 'todos' : typeFilter === '' ? 'sem-tipo' : typeFilter}
          onChange={(e) => setTypeFilter(e.target.value === 'todos' ? null : e.target.value === 'sem-tipo' ? '' : e.target.value)}
          aria-label="Filtrar por tipo"
        >
          <option value="todos">Todos os tipos</option>
          <option value="sem-tipo">Sem tipo</option>
          {cardTypes.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
        <select
          className="rounded bg-panel px-2 py-1.5 text-sm outline-none"
          value={folderFilter === null ? 'todas' : folderFilter === '' ? 'sem-pasta' : folderFilter}
          onChange={(e) => setFolderFilter(e.target.value === 'todas' ? null : e.target.value === 'sem-pasta' ? '' : e.target.value)}
          aria-label="Filtrar por pasta"
        >
          <option value="todas">Todas as pastas</option>
          <option value="sem-pasta">Sem pasta</option>
          {folders.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
        </select>
        <select
          className="rounded bg-panel px-2 py-1.5 text-sm outline-none"
          value={tagFilter ?? 'todas'}
          onChange={(e) => setTagFilter(e.target.value === 'todas' ? null : e.target.value)}
          aria-label="Filtrar por tag"
        >
          <option value="todas">Todas as tags</option>
          {tags.map((t) => (
            <option key={t.tag} value={t.tag}>
              #{t.tag} ({t.count})
            </option>
          ))}
        </select>
      </div>

      <ul className="flex min-h-0 flex-1 flex-col gap-2 overflow-auto pr-1">
        {visible.length === 0 && <li className="py-6 text-center text-sm text-muted">Nenhum card encontrado.</li>}
        {visible.map((card) => {
          const type = typeOf(card)
          const excerpt = plainText(card.content).replace(/\s+/g, ' ').trim()
          const cardTags = extractTags(card.content)
          return (
            <li key={card.id}>
              <button
                className={`w-full rounded-lg border p-3 text-left ${
                  card.id === selectedCardId ? 'border-accent bg-raised' : 'border-line bg-panel hover:bg-raised'
                }`}
                onClick={() => selectCard(card.id)}
              >
                <span className="flex items-center gap-2">
                  <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: type?.color ?? '#9a9cab' }} aria-hidden />
                  <span className="min-w-0 flex-1 truncate font-medium">{card.title}</span>
                  {type && <span className="shrink-0 text-xs text-muted">{type.name}</span>}
                </span>
                {excerpt && <span className="mt-1 block truncate text-sm text-muted">{excerpt.slice(0, 120)}</span>}
                {cardTags.length > 0 && (
                  <span className="mt-1.5 flex flex-wrap gap-1">
                    {cardTags.map((t) => (
                      <span key={t} className="rounded-full bg-bg px-2 py-0.5 text-xs text-muted">
                        #{t}
                      </span>
                    ))}
                  </span>
                )}
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
