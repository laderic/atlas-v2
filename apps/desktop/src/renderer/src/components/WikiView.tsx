import { useMemo, useState } from 'react'
import type { Card } from '@atlas/core'
import { docText } from '@atlas/core/browser'
import { useWorkspace } from '../store/workspace'

/**
 * Wiki do mundo (Fase 3, 0.4.0): a wiki É a visão de leitura dos cards —
 * sem edição separada. Navegação por tipo de card, busca e lista de
 * artigos; clicar abre o card.
 */
export function WikiView({ onOpenCard }: { onOpenCard: (id: string) => void }) {
  const cards = useWorkspace((s) => s.cards)
  const cardTypes = useWorkspace((s) => s.cardTypes)
  const [query, setQuery] = useState('')
  const [typeFilter, setTypeFilter] = useState<string>('todos')
  const [openCardId, setOpenCardId] = useState<string | null>(null)

  const typeName = useMemo(() => {
    const map = new Map(cardTypes.map((t) => [t.id, t.name]))
    return (card: Card) => (card.typeId ? map.get(card.typeId) ?? 'Sem tipo' : 'Sem tipo')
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
      if (typeFilter !== 'todos' && typeName(card) !== typeFilter) return false
      if (q === '') return true
      const text = docText(card.content).toLowerCase()
      return card.title.toLowerCase().includes(q) || text.includes(q)
    })
  }, [cards, query, typeFilter, typeName])

  const grouped = useMemo(() => {
    const map = new Map<string, Card[]>()
    for (const card of filtered) {
      const name = typeName(card)
      const list = map.get(name) ?? []
      list.push(card)
      map.set(name, list)
    }
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0], 'pt-BR'))
  }, [filtered, typeName])

  const openCard = openCardId ? cards.find((c) => c.id === openCardId) ?? null : null

  return (
    <div className="flex min-h-0 flex-1 gap-4">
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div>
          <h2 className="font-serif text-2xl">Wiki</h2>
          <p className="text-sm text-muted">A wiki do mundo, feita dos seus cards — {cards.length} {cards.length === 1 ? 'artigo' : 'artigos'}.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            className="min-w-48 flex-1 rounded bg-panel px-3 py-2 text-sm outline-none"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar na wiki…"
            aria-label="Buscar na wiki"
          />
          <select
            className="rounded bg-panel px-3 py-2 text-sm outline-none"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            aria-label="Filtrar por tipo"
          >
            <option value="todos">Todos os tipos</option>
            {[...counts.entries()].sort((a, b) => a[0].localeCompare(b[0], 'pt-BR')).map(([name, count]) => (
              <option key={name} value={name}>
                {name} ({count})
              </option>
            ))}
          </select>
        </div>
        {filtered.length === 0 ? (
          <p className="text-sm text-muted">Nenhum artigo encontrado.</p>
        ) : (
          <div className="flex flex-col gap-4 overflow-auto pr-1">
            {grouped.map(([name, list]) => (
              <section key={name} aria-label={`Artigos de ${name}`}>
                <h3 className="mb-1 font-serif text-lg">
                  {name} <span className="text-sm text-muted">({list.length})</span>
                </h3>
                <ul className="flex flex-col gap-1">
                  {list.map((card) => (
                    <li key={card.id}>
                      <button
                        className={`w-full rounded-lg border px-3 py-2 text-left ${card.id === openCardId ? 'border-accent bg-raised' : 'border-line bg-panel hover:bg-raised'}`}
                        onClick={() => setOpenCardId(card.id)}
                      >
                        <span className="block font-medium">{card.title}</span>
                        <span className="block truncate text-sm text-muted">{docText(card.content).slice(0, 120)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
      </div>

      <aside className="flex w-[380px] shrink-0 flex-col overflow-auto rounded-xl border border-line bg-panel p-5" aria-label="Artigo">
        {openCard ? (
          <>
            <p className="text-sm text-muted">{typeName(openCard)}</p>
            <h3 className="mt-1 font-serif text-2xl">{openCard.title}</h3>
            <p className="mt-3 whitespace-pre-wrap leading-relaxed">{docText(openCard.content) || 'Sem texto.'}</p>
            <button className="mt-4 self-start rounded bg-accent px-4 py-2 text-sm font-medium text-accent-ink" onClick={() => onOpenCard(openCard.id)}>
              Abrir o card
            </button>
          </>
        ) : (
          <p className="text-sm text-muted">Escolha um artigo à esquerda para ler.</p>
        )}
      </aside>
    </div>
  )
}
