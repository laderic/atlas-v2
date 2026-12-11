import { useMemo, useState } from 'react'
import { LOCALES, removeWorld } from '@atlas/core'
import { errorMessage, useApp } from '../lib/appContext'
import { getWorldById } from '../lib/queries'
import { exportWorld } from '../lib/transfer'
import { Sheet } from '../components/ui'

export const MOBILE_VERSION = '0.7.5'

export function MoreScreen({ worldId }: { worldId?: string }) {
  const { db, t, locale, setLocale, navigate, rev, changed, showToast, triggerImport } = useApp()
  const [confirmDelete, setConfirmDelete] = useState(false)
  const world = useMemo(
    () => (worldId ? getWorldById(db, worldId) : null),
    [db, worldId, rev],
  )

  const doExport = async () => {
    if (!world) return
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
          <h1 className="app-title">{t('mobile.more.title')}</h1>
          {world ? <p className="app-subtitle">{world.name}</p> : null}
        </div>
      </header>

      {world ? (
        <div className="more-row">
          <h3>{world.name}</h3>
          <div className="btn-stack" style={{ marginTop: 0, marginBottom: 10 }}>
            <button
              type="button"
              className="btn btn--soft"
              onClick={() => navigate({ name: 'timeline', worldId: world.id })}
            >
              ◷ {t('mobile.nav.timeline')}
            </button>
            <button
              type="button"
              className="btn btn--soft"
              onClick={() => navigate({ name: 'books', worldId: world.id })}
            >
              📖 {t('mobile.nav.writing')}
            </button>
            <button
              type="button"
              className="btn btn--soft"
              onClick={() => navigate({ name: 'boards', worldId: world.id })}
            >
              ▦ {t('mobile.nav.boards')}
            </button>
            <button
              type="button"
              className="btn btn--soft"
              onClick={() => navigate({ name: 'maps', worldId: world.id })}
            >
              ✦ {t('mobile.nav.maps')}
            </button>
            <button
              type="button"
              className="btn btn--soft"
              onClick={() => navigate({ name: 'media', worldId: world.id })}
            >
              🖼 {t('mobile.nav.media')}
            </button>
            <button
              type="button"
              className="btn btn--soft"
              onClick={() => navigate({ name: 'calendar', worldId: world.id })}
            >
              🗓 {t('mobile.nav.calendar')}
            </button>
          </div>
          <div className="btn-stack" style={{ marginTop: 0 }}>
            <button type="button" className="btn btn--soft" onClick={() => void doExport()}>
              ↗ {t('mobile.world.export')}
            </button>
            <button
              type="button"
              className="btn btn--danger-soft"
              onClick={() => setConfirmDelete(true)}
            >
              {t('mobile.world.delete')}
            </button>
          </div>
        </div>
      ) : null}

      <div className="more-row">
        <h3>{t('mobile.more.language')}</h3>
        <div className="segmented">
          {LOCALES.map((option) => (
            <button
              key={option.id}
              type="button"
              className={locale === option.id ? 'seg-active' : ''}
              onClick={() => setLocale(option.id)}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      <div className="more-row">
        <h3>{t('mobile.more.import')}</h3>
        <button type="button" className="btn btn--soft" onClick={triggerImport}>
          ⤓ {t('mobile.createWorld.import')}
        </button>
      </div>

      <div className="more-row">
        <h3>{t('mobile.more.about')}</h3>
        <p>{t('mobile.more.aboutText', { version: MOBILE_VERSION })}</p>
        <p className="sheet-text">{t('mobile.more.backupWarning')}</p>
      </div>

      {confirmDelete && world ? (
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
