import { useEffect, useState, type ReactNode } from 'react'
import type { SqliteDatabase } from '@atlas/core'
import { mediaDataUrl } from '../db/atlasDb'
import { mediaFilePath } from '../lib/queries'

/** Capa (banner ou miniatura): imagem da mídia ou gradiente com a inicial. */
export function Cover({
  db,
  mediaId,
  title,
  variant,
  baseImage,
  children,
}: {
  db: SqliteDatabase
  mediaId: string | null
  title: string
  variant: 'banner' | 'banner-tall' | 'banner-card' | 'thumb'
  /** Imagem base do tipo do card (0.6.25), quando não há foto própria. */
  baseImage?: string | null
  children?: ReactNode
}) {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    const path = mediaFilePath(db, mediaId)
    if (!path) {
      setUrl(null)
      return
    }
    void mediaDataUrl(path).then((dataUrl) => {
      if (alive) setUrl(dataUrl)
    })
    return () => {
      alive = false
    }
  }, [db, mediaId])

  const initial = title.trim().charAt(0).toUpperCase() || 'A'
  if (variant === 'thumb') {
    return (
      <span className="thumb">
        {url ? <img src={url} alt="" /> : baseImage ? <img src={baseImage} alt="" data-card-base-image /> : initial}
      </span>
    )
  }
  const className =
    variant === 'banner-tall' ? 'banner banner--tall' : variant === 'banner-card' ? 'banner banner--card' : 'banner'
  return (
    <div className={className}>
      {url ? (
        <img src={url} alt="" />
      ) : baseImage ? (
        <img src={baseImage} alt="" data-card-base-image />
      ) : (
        <span className="banner-initial">{initial}</span>
      )}
      {children}
    </div>
  )
}

/** Menu que sobe de baixo (bottom sheet), no alcance do polegar. */
export function Sheet({
  title,
  onClose,
  children,
}: {
  title?: string
  onClose: () => void
  children: ReactNode
}) {
  return (
    <div className="sheet-backdrop" onClick={onClose} role="presentation">
      <div
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sheet-handle" />
        {title ? <h2 className="sheet-title">{title}</h2> : null}
        {children}
      </div>
    </div>
  )
}

export function SheetAction({
  icon,
  label,
  hint,
  danger,
  onClick,
}: {
  icon: string
  label: string
  hint?: string
  danger?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      className={`sheet-action${danger ? ' sheet-action--danger' : ''}`}
      onClick={onClick}
    >
      <span className="action-icon" aria-hidden="true">
        {icon}
      </span>
      <span>
        {label}
        {hint ? <small>{hint}</small> : null}
      </span>
    </button>
  )
}
