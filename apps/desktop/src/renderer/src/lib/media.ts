import type { MediaItem } from '@atlas/core'

export function mediaUrl(filePath: string): string {
  return `atlas-media://${filePath}`
}

const VIDEO_EXTS = new Set(['.mp4', '.webm', '.mov', '.m4v'])

/** Vídeo (e não imagem) — pelo `type` gravado ou pela extensão do arquivo. */
export function isVideoMedia(item: MediaItem): boolean {
  if (item.type === 'video') return true
  const ext = item.filePath.slice(item.filePath.lastIndexOf('.')).toLowerCase()
  return VIDEO_EXTS.has(ext)
}

export function formatMediaSize(size: number | null): string {
  if (size === null || size === undefined) return '—'
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(0)} KB`
  return `${(size / (1024 * 1024)).toFixed(1)} MB`
}
