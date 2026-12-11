import { useMemo, useState } from 'react'
import { removeWorld, type World } from '@atlas/core'
import { errorMessage, formatDate, useApp } from '../lib/appContext'
import { worldSummaries } from '../lib/queries'
import { exportWorld } from '../lib/transfer'
import { Cover, Sheet, SheetAction } from '../components/ui'

export function WorldsScreen() {
  const { db, t, locale, navigate, rev, changed, showToast, openCreateWorld } = useApp()
  const summaries = useMemo(() => worldSummaries(db), [db, rev])
  const [menuWorld, setMenuWorld] = useState<World | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<World | null>(null)

  const doExport = async (world: World) => {
    setMenuWorld(null)
    try {
      await exportWorld(db, world.id)
    } catch (err) {
      if (err instanceof Error && /cancel/i.test(err.message)) return
      showToast(t('mobile.export.failed', { error: errorMessage(locale, err) }))
    }
  }

  return (
    <div className="screen">
      <header className="app-header">
        <div>
          <h1 className="app-title">{t('mobile.worlds.title')}</h1>
          <p className="app-subtitle">{t('mobile.worlds.subtitle')}</p>
        </div>
      </header>

      {summaries.length === 0 ? (
        <p className="empty-note">{t('mobile.worlds.empty')}</p>
      ) : null}

      <div className="world-list">
        {summaries.map(({ world, cardCount, editedAt }) => (
          <div key={world.id} className="world-card" role="button" tabIndex={0}
            onClick={() => navigate({ name: 'world', worldId: world.id })}>
            <Cover db={db} mediaId={world.coverMediaId} title={world.name} variant="banner" />
            <div className="world-card-body">
              <div>
                <h2 className="world-name">{world.name}</h2>
                <p className="world-meta">
                  {t(cardCount === 1 ? 'mobile.worlds.cardsCount.one' : 'mobile.worlds.cardsCount.other', { count: cardCount })}
                  {' · '}
                  {t('mobile.worlds.editedAt', { date: formatDate(locale, editedAt) })}
                </p>
              </div>
              <button
                type="button"
                className="icon-btn icon-btn--ghost"
                aria-label={world.name}
                onClick={(e) => {
                  e.stopPropagation()
                  setMenuWorld(world)
                }}
              >
                ⋯
              </button>
            </div>
          </div>
        ))}

        <button type="button" className="new-world-card" onClick={openCreateWorld}>
          <strong>{t('mobile.worlds.newWorld')}</strong>
          <span>{t('mobile.worlds.newWorldHint')}</span>
        </button>
      </div>

      {menuWorld ? (
        <Sheet title={menuWorld.name} onClose={() => setMenuWorld(null)}>
          <SheetAction
            icon="↗"
            label={t('mobile.world.export')}
            hint={t('mobile.world.exportHint')}
            onClick={() => void doExport(menuWorld)}
          />
          <SheetAction
            icon="🗑"
            label={t('mobile.world.delete')}
            danger
            onClick={() => {
              setConfirmDelete(menuWorld)
              setMenuWorld(null)
            }}
          />
        </Sheet>
      ) : null}

      {confirmDelete ? (
        <Sheet
          title={t('mobile.world.deleteTitle', { name: confirmDelete.name })}
          onClose={() => setConfirmDelete(null)}
        >
          <p className="sheet-text">{t('mobile.world.deleteMessage')}</p>
          <div className="btn-stack">
            <button
              type="button"
              className="btn btn--danger"
              onClick={() => {
                removeWorld(db, confirmDelete.id)
                setConfirmDelete(null)
                changed()
              }}
            >
              {t('mobile.world.deleteConfirm')}
            </button>
            <button type="button" className="btn btn--soft" onClick={() => setConfirmDelete(null)}>
              {t('common.cancel')}
            </button>
          </div>
        </Sheet>
      ) : null}
    </div>
  )
}
