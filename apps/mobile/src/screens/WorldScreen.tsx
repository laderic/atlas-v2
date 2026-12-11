import { useMemo, useState } from 'react'
import {
  createCard,
  listCardTypes,
  listCards,
  removeWorld,
  searchCards,
} from '@atlas/core'
import { errorMessage, useApp } from '../lib/appContext'
import { getWorldById } from '../lib/queries'
import { exportWorld } from '../lib/transfer'
import { Cover, Sheet, SheetAction } from '../components/ui'
import { CardRow } from '../components/CardRow'

export function WorldScreen({ worldId }: { worldId: string }) {
  const { db, t, locale, navigate, rev, changed, showToast } = useApp()
  const [query, setQuery] = useState('')
  const [typeFilter, setTypeFilter] = useState<string | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [newCardOpen, setNewCardOpen] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const [newTypeId, setNewTypeId] = useState<string | null>(null)

  const world = useMemo(() => getWorldById(db, worldId), [db, worldId, rev])
  const types = useMemo(() => listCardTypes(db, worldId), [db, worldId, rev])
  const typeName = useMemo(() => new Map(types.map((ty) => [ty.id, ty.name])), [types])

  const cards = useMemo(() => {
    const base = query.trim() ? searchCards(db, worldId, query) : listCards(db, worldId)
    return typeFilter ? base.filter((c) => c.typeId === typeFilter) : base
  }, [db, worldId, rev, query, typeFilter])

  if (!world) {
    return (
      <div className="screen">
        <p className="empty-note">{t('mobile.world.noCards')}</p>
        <button type="button" className="btn btn--soft" onClick={() => navigate({ name: 'worlds' })}>
          {t('common.back')}
        </button>
      </div>
    )
  }

  const doExport = async () => {
    setMenuOpen(false)
    try {
      await exportWorld(db, world.id)
    } catch (err) {
      if (err instanceof Error && /cancel/i.test(err.message)) return
      showToast(t('mobile.export.failed', { error: errorMessage(locale, err) }))
    }
  }

  const doCreateCard = () => {
    const title = newTitle.trim()
    if (!title) return
    try {
      const card = createCard(db, { worldId, title, typeId: newTypeId })
      setNewCardOpen(false)
      setNewTitle('')
      setNewTypeId(null)
      changed()
      navigate({ name: 'card', worldId, cardId: card.id, edit: true })
    } catch (err) {
      showToast(errorMessage(locale, err))
    }
  }

  return (
    <div className="screen screen--flush">
      <Cover db={db} mediaId={world.coverMediaId} title={world.name} variant="banner-tall">
        <div className="banner-bar banner-bar--top">
          <button
            type="button"
            className="icon-btn icon-btn--on-banner"
            aria-label={t('common.back')}
            onClick={() => navigate({ name: 'worlds' })}
          >
            ←
          </button>
          <button
            type="button"
            className="icon-btn icon-btn--on-banner"
            aria-label={t('mobile.nav.more')}
            onClick={() => setMenuOpen(true)}
          >
            ⋯
          </button>
        </div>
      </Cover>

      <div className="screen-pad">
        <h1 className="app-title" style={{ marginTop: 16 }}>{world.name}</h1>
        {world.description ? <p className="app-subtitle">{world.description}</p> : null}

        <label className="search-box">
          <span aria-hidden="true">⌕</span>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('mobile.world.searchPlaceholder')}
            type="search"
            enterKeyHint="search"
          />
          {query ? (
            <button type="button" aria-label={t('common.close')} onClick={() => setQuery('')}>
              ✕
            </button>
          ) : null}
        </label>
      </div>

      <div className="chips-row" role="tablist" aria-label={t('mobile.card.type')}>
        <button
          type="button"
          className={`chip${typeFilter === null ? ' chip--active' : ''}`}
          onClick={() => setTypeFilter(null)}
        >
          {t('mobile.world.filterAll')}
        </button>
        {types.map((ty) => (
          <button
            key={ty.id}
            type="button"
            className={`chip${typeFilter === ty.id ? ' chip--active' : ''}`}
            onClick={() => setTypeFilter(typeFilter === ty.id ? null : ty.id)}
          >
            {ty.name}
          </button>
        ))}
      </div>

      <div className="screen-pad">
        {cards.length === 0 ? (
          <p className="empty-note">
            {query.trim() || typeFilter ? t('mobile.world.noResults') : t('mobile.world.noCards')}
          </p>
        ) : (
          <div className="card-list">
            {cards.map((card) => (
              <CardRow
                key={card.id}
                card={card}
                typeName={card.typeId ? typeName.get(card.typeId) : undefined}
                onOpen={() => navigate({ name: 'card', worldId, cardId: card.id })}
              />
            ))}
          </div>
        )}
      </div>

      <button
        type="button"
        className="fab"
        aria-label={t('mobile.world.newCard')}
        onClick={() => setNewCardOpen(true)}
      >
        +
      </button>

      {newCardOpen ? (
        <Sheet title={t('mobile.world.newCard')} onClose={() => setNewCardOpen(false)}>
          <label className="field">
            <span className="field-label">{t('mobile.card.title')}</span>
            <input
              className="text-input"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder={t('mobile.card.titlePlaceholder')}
              autoFocus
              enterKeyHint="done"
              onKeyDown={(e) => {
                if (e.key === 'Enter') doCreateCard()
              }}
            />
          </label>
          <span className="field-label">{t('mobile.card.type')}</span>
          <div className="chips-row" style={{ paddingLeft: 0, paddingRight: 0 }}>
            <button
              type="button"
              className={`chip chip--small${newTypeId === null ? ' chip--active' : ''}`}
              onClick={() => setNewTypeId(null)}
            >
              {t('mobile.card.noType')}
            </button>
            {types.map((ty) => (
              <button
                key={ty.id}
                type="button"
                className={`chip chip--small${newTypeId === ty.id ? ' chip--active' : ''}`}
                onClick={() => setNewTypeId(ty.id)}
              >
                {ty.name}
              </button>
            ))}
          </div>
          <div className="btn-stack">
            <button type="button" className="btn" disabled={!newTitle.trim()} onClick={doCreateCard}>
              {t('common.create')}
            </button>
          </div>
        </Sheet>
      ) : null}

      {menuOpen ? (
        <Sheet title={world.name} onClose={() => setMenuOpen(false)}>
          <SheetAction
            icon="↗"
            label={t('mobile.world.export')}
            hint={t('mobile.world.exportHint')}
            onClick={() => void doExport()}
          />
          <SheetAction
            icon="🗑"
            label={t('mobile.world.delete')}
            danger
            onClick={() => {
              setMenuOpen(false)
              setConfirmDelete(true)
            }}
          />
        </Sheet>
      ) : null}

      {confirmDelete ? (
        <Sheet
          title={t('mobile.world.deleteTitle', { name: world.name })}
          onClose={() => setConfirmDelete(false)}
        >
          <p className="sheet-text">{t('mobile.world.deleteMessage')}</p>
          <div className="btn-stack">
            <button
              type="button"
              className="btn btn--danger"
              onClick={() => {
                removeWorld(db, world.id)
                setConfirmDelete(false)
                changed()
                navigate({ name: 'worlds' })
              }}
            >
              {t('mobile.world.deleteConfirm')}
            </button>
            <button type="button" className="btn btn--soft" onClick={() => setConfirmDelete(false)}>
              {t('common.cancel')}
            </button>
          </div>
        </Sheet>
      ) : null}
    </div>
  )
}
