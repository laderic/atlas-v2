import { useMemo, useState } from 'react'
import { listCardTypes, listWorlds, searchCards } from '@atlas/core'
import { useApp } from '../lib/appContext'
import { getWorldById } from '../lib/queries'
import { CardRow } from '../components/CardRow'

export function SearchScreen({ worldId }: { worldId?: string }) {
  const { db, t, navigate, rev } = useApp()
  const [query, setQuery] = useState('')

  const world = useMemo(
    () => (worldId ? getWorldById(db, worldId) : null),
    [db, worldId, rev],
  )

  const groups = useMemo(() => {
    if (!query.trim()) return []
    const worlds = worldId
      ? listWorlds(db).filter((w) => w.id === worldId)
      : listWorlds(db)
    return worlds
      .map((w) => {
        const typeName = new Map(listCardTypes(db, w.id).map((ty) => [ty.id, ty.name]))
        return { world: w, typeName, cards: searchCards(db, w.id, query) }
      })
      .filter((g) => g.cards.length > 0)
  }, [db, worldId, rev, query])

  return (
    <div className="screen">
      <header className="app-header">
        <div>
          <h1 className="app-title">{t('mobile.nav.search')}</h1>
          {world ? <p className="app-subtitle">{world.name}</p> : null}
        </div>
      </header>

      <label className="search-box" style={{ marginTop: 0 }}>
        <span aria-hidden="true">⌕</span>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={world ? t('mobile.search.inWorldPlaceholder') : t('mobile.search.placeholder')}
          type="search"
          enterKeyHint="search"
          autoFocus
        />
        {query ? (
          <button type="button" aria-label={t('common.close')} onClick={() => setQuery('')}>
            ✕
          </button>
        ) : null}
      </label>

      {!query.trim() ? (
        <p className="empty-note">{t('mobile.search.hint')}</p>
      ) : groups.length === 0 ? (
        <p className="empty-note">{t('mobile.search.noResults')}</p>
      ) : (
        groups.map(({ world: w, typeName, cards }) => (
          <div key={w.id}>
            {!worldId ? <h2 className="search-group-title">{w.name}</h2> : null}
            <div className="card-list">
              {cards.map((card) => (
                <CardRow
                  key={card.id}
                  card={card}
                  typeName={card.typeId ? typeName.get(card.typeId) : undefined}
                  onOpen={() => navigate({ name: 'card', worldId: w.id, cardId: card.id })}
                />
              ))}
            </div>
          </div>
        ))
      )}
    </div>
  )
}
