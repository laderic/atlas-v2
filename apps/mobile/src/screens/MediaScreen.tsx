import { useMemo, useState } from 'react'
import {
  deleteWorldMedia,
  listWorldMedia,
  mediaUsage,
  renameWorldMedia,
  updateWorld,
  type MediaItem,
} from '@atlas/core'
import { errorMessage, useApp } from '../lib/appContext'
import { getWorldById } from '../lib/queries'
import { importImageFile, pickImageFile } from '../lib/mediaImport'
import { deleteMediaFile } from '../db/atlasDb'
import { MediaThumb } from '../components/ImagePicker'
import { Sheet, SheetAction } from '../components/ui'

/**
 * Biblioteca de imagens do mundo no celular (0.7.5): ver, adicionar da
 * galeria/câmera, renomear, usar como banner e apagar — o mesmo
 * modelo de mídia do PC, para quem só tem celular não depender dele.
 * Imagem em uso (capa, fundo de mapa, foto de quadro) não apaga.
 */
export function MediaScreen({ worldId }: { worldId: string }) {
  const { db, t, locale, navigate, rev, changed, showToast } = useApp()
  const world = useMemo(() => getWorldById(db, worldId), [db, worldId, rev])
  const media = useMemo(
    () => listWorldMedia(db, worldId).filter((m) => m.type === 'image'),
    [db, worldId, rev],
  )
  const [addOpen, setAddOpen] = useState(false)
  const [selected, setSelected] = useState<MediaItem | null>(null)
  const [renameDraft, setRenameDraft] = useState('')
  const [confirmDelete, setConfirmDelete] = useState<MediaItem | null>(null)
  const [busy, setBusy] = useState(false)

  const addFrom = async (source: 'gallery' | 'camera') => {
    if (busy) return
    const file = await pickImageFile(source)
    if (!file) return
    setBusy(true)
    try {
      const imported = await importImageFile(db, worldId, file)
      setAddOpen(false)
      changed()
      showToast(t(imported.alreadyThere ? 'mobile.media.alreadyThere' : 'mobile.media.added'))
    } catch (err) {
      const raw = err instanceof Error ? err.message : ''
      showToast(
        /media-too-large/.test(raw)
          ? t('mobile.media.tooLarge')
          : /media-nao-e-imagem/.test(raw)
            ? t('mobile.media.notImage')
            : t('mobile.media.failed', { error: errorMessage(locale, err) }),
      )
    } finally {
      setBusy(false)
    }
  }

  const doDelete = async (item: MediaItem) => {
    try {
      const { filePathToDelete } = deleteWorldMedia(db, item.id)
      if (filePathToDelete) await deleteMediaFile(filePathToDelete)
      setConfirmDelete(null)
      setSelected(null)
      changed()
    } catch (err) {
      const raw = err instanceof Error ? err.message : ''
      showToast(/media-in-use/.test(raw) ? t('mobile.media.inUse') : errorMessage(locale, err))
    }
  }

  const selectedUsage = selected ? mediaUsage(db, selected.id) : []

  return (
    <div className="screen">
      <header className="app-header">
        <div>
          <h1 className="app-title">{t('mobile.media.title')}</h1>
          {world ? <p className="app-subtitle">{world.name}</p> : null}
        </div>
        <button
          type="button"
          className="icon-btn"
          aria-label={t('common.back')}
          onClick={() => navigate({ name: 'world', worldId })}
        >
          ←
        </button>
      </header>

      {media.length === 0 ? (
        <p className="empty-note">{t('mobile.media.empty')}</p>
      ) : (
        <>
          <p className="sheet-text">
            {t(media.length === 1 ? 'mobile.media.count.one' : 'mobile.media.count.other', {
              count: media.length,
            })}
          </p>
          <div className="media-grid media-grid--library">
            {media.map((item) => (
              <button
                key={item.id}
                type="button"
                className="media-cell"
                onClick={() => {
                  setSelected(item)
                  setRenameDraft(item.name)
                }}
                aria-label={item.name}
              >
                <MediaThumb media={item} />
                <span className="media-cell-name">{item.name}</span>
              </button>
            ))}
          </div>
        </>
      )}

      <button
        type="button"
        className="fab"
        aria-label={t('mobile.media.add')}
        onClick={() => setAddOpen(true)}
      >
        +
      </button>

      {addOpen ? (
        <Sheet title={t('mobile.media.add')} onClose={() => setAddOpen(false)}>
          <SheetAction
            icon="🖼"
            label={t('mobile.media.fromGallery')}
            hint={t('mobile.media.fromGalleryHint')}
            onClick={() => void addFrom('gallery')}
          />
          <SheetAction
            icon="📷"
            label={t('mobile.media.fromCamera')}
            hint={t('mobile.media.fromCameraHint')}
            onClick={() => void addFrom('camera')}
          />
          {busy ? <p className="sheet-text">{t('mobile.loading')}</p> : null}
        </Sheet>
      ) : null}

      {selected ? (
        <Sheet title={selected.name} onClose={() => setSelected(null)}>
          <div className="sheet-image sheet-image--tall">
            <MediaThumb media={selected} className="media-preview-img" />
          </div>
          <label className="field">
            <span className="field-label">{t('mobile.media.rename')}</span>
            <input
              className="text-input"
              value={renameDraft}
              onChange={(e) => setRenameDraft(e.target.value)}
              enterKeyHint="done"
            />
          </label>
          <div className="btn-stack">
            <button
              type="button"
              className="btn"
              disabled={!renameDraft.trim() || renameDraft.trim() === selected.name}
              onClick={() => {
                try {
                  renameWorldMedia(db, selected.id, renameDraft)
                  setSelected(null)
                  changed()
                } catch (err) {
                  showToast(errorMessage(locale, err))
                }
              }}
            >
              {t('common.save')}
            </button>
            <button
              type="button"
              className="btn btn--soft"
              onClick={() => {
                try {
                  updateWorld(db, worldId, { coverMediaId: selected.id })
                  setSelected(null)
                  changed()
                  showToast(t('mobile.card.saved'))
                } catch (err) {
                  showToast(errorMessage(locale, err))
                }
              }}
            >
              {t('mobile.media.useAsWorldBanner')}
            </button>
            {selectedUsage.length > 0 ? (
              <p className="sheet-text">{t('mobile.media.inUse')}</p>
            ) : (
              <button
                type="button"
                className="btn btn--danger-soft"
                onClick={() => setConfirmDelete(selected)}
              >
                {t('common.delete')}
              </button>
            )}
          </div>
        </Sheet>
      ) : null}

      {confirmDelete ? (
        <Sheet
          title={t('mobile.media.deleteTitle', { name: confirmDelete.name })}
          onClose={() => setConfirmDelete(null)}
        >
          <p className="sheet-text">{t('mobile.media.deleteMessage')}</p>
          <div className="btn-stack">
            <button
              type="button"
              className="btn btn--danger"
              onClick={() => void doDelete(confirmDelete)}
            >
              {t('common.delete')}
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
