import { useEffect, useMemo, useState } from 'react'
import { listWorldMedia, type MediaItem } from '@atlas/core'
import { errorMessage, useApp } from '../lib/appContext'
import { importImageFile, pickImageFile, type ImportedImage } from '../lib/mediaImport'
import { mediaDataUrl } from '../db/atlasDb'
import { Sheet, SheetAction } from './ui'

/** Miniatura de uma imagem da biblioteca (data URL com cache). */
export function MediaThumb({ media, className }: { media: MediaItem; className?: string }) {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    void mediaDataUrl(media.filePath).then((dataUrl) => {
      if (alive) setUrl(dataUrl)
    })
    return () => {
      alive = false
    }
  }, [media.filePath])
  return url ? (
    <img className={className ?? 'media-thumb-img'} src={url} alt="" draggable={false} />
  ) : (
    <span className="media-thumb-empty" aria-hidden="true">
      🖼
    </span>
  )
}

/**
 * Escolher uma imagem (0.7.5): da biblioteca do mundo, da galeria do
 * celular ou tirando foto. A foto nova entra na biblioteca (mesmo
 * modelo do PC) e já volta escolhida. Usada na capa do card, no
 * banner do mundo, na foto do quadro e na imagem do mapa novo.
 */
export function ImagePickerSheet({
  worldId,
  title,
  currentMediaId,
  removeLabel,
  onPick,
  onRemove,
  onClose,
}: {
  worldId: string
  title: string
  currentMediaId?: string | null
  removeLabel?: string
  onPick: (media: MediaItem, imported?: ImportedImage) => void
  onRemove?: () => void
  onClose: () => void
}) {
  const { db, t, locale, rev, changed, showToast } = useApp()
  const [busy, setBusy] = useState(false)
  const media = useMemo(
    () => listWorldMedia(db, worldId).filter((m) => m.type === 'image'),
    [db, worldId, rev],
  )

  const addFrom = async (source: 'gallery' | 'camera') => {
    if (busy) return
    const file = await pickImageFile(source)
    if (!file) return
    setBusy(true)
    try {
      const imported = await importImageFile(db, worldId, file)
      changed()
      showToast(t(imported.alreadyThere ? 'mobile.media.alreadyThere' : 'mobile.media.added'))
      onPick(imported.media, imported)
    } catch (err) {
      const message = errorMessage(locale, err)
      showToast(
        /media-too-large/.test(err instanceof Error ? err.message : '')
          ? t('mobile.media.tooLarge')
          : /media-nao-e-imagem/.test(err instanceof Error ? err.message : '')
            ? t('mobile.media.notImage')
            : t('mobile.media.failed', { error: message }),
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet title={title} onClose={onClose}>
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
      {onRemove && currentMediaId ? (
        <SheetAction icon="✕" label={removeLabel ?? ''} danger onClick={onRemove} />
      ) : null}

      <h3 className="sheet-section">{t('mobile.media.pickExisting')}</h3>
      {media.length === 0 ? (
        <p className="sheet-text">{t('mobile.media.noneExisting')}</p>
      ) : (
        <div className="media-grid">
          {media.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`media-cell${item.id === currentMediaId ? ' media-cell--current' : ''}`}
              onClick={() => onPick(item)}
              aria-label={item.name}
            >
              <MediaThumb media={item} />
              <span className="media-cell-name">{item.name}</span>
            </button>
          ))}
        </div>
      )}
      {busy ? <p className="sheet-text">{t('mobile.loading')}</p> : null}
    </Sheet>
  )
}
