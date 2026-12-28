import type { MediaItem } from '@atlas/core'

/**
 * URL da mídia no protocolo do app. O host é o fixo `media`, e não o
 * começo do caminho: o arquivo vive em `media/<2 primeiros do
 * hash>/<hash><ext>`, e quando os 2 primeiros são só dígitos (ex. `55/...`)
 * o navegador normaliza o host para IP (`55` vira `0.0.0.55`) e o handler
 * recebia um caminho que não existe — a capa/miniatura dava 404 (0.6.2).
 * Com host de letras isso não acontece.
 */
export function mediaUrl(filePath: string): string {
  return `atlas-media://media/${filePath}`
}

/**
 * Miniatura da mídia (1.0.17, Fase 4 item 18): grade e lista pedem a
 * versão pequena (`?thumb=<largura>`) em vez da imagem cheia — o
 * processo principal gera uma vez, guarda em cache fora da pasta de
 * mídia (não entra em backup/save) e serve a pequena. GIF, vídeo e
 * PDF voltam como estão; imagem já pequena também.
 */
export function thumbUrl(filePath: string, width = 384): string {
  return `atlas-media://media/${filePath}?thumb=${width}`
}

const VIDEO_EXTS = new Set(['.mp4', '.webm', '.mov', '.m4v'])

/** Vídeo (e não imagem) — pelo `type` gravado ou pela extensão do arquivo. */
export function isVideoMedia(item: MediaItem): boolean {
  if (item.type === 'video') return true
  const ext = item.filePath.slice(item.filePath.lastIndexOf('.')).toLowerCase()
  return VIDEO_EXTS.has(ext)
}

/** True quando a mídia é um PDF (ficha importada) — não é imagem nem vídeo. */
export function isPdfMedia(item: MediaItem): boolean {
  return item.type === 'pdf' || item.filePath.toLowerCase().endsWith('.pdf')
}

/** Tipo da mídia para o filtro da biblioteca: imagem, gif ou vídeo. */
export function mediaKind(item: Pick<MediaItem, 'type' | 'filePath'>): 'image' | 'gif' | 'video' {
  const ext = item.filePath.slice(item.filePath.lastIndexOf('.')).toLowerCase()
  if (ext === '.gif') return 'gif'
  if (item.type === 'video' || VIDEO_EXTS.has(ext)) return 'video'
  return 'image'
}

export function formatMediaSize(size: number | null): string {
  if (size === null || size === undefined) return '—'
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(0)} KB`
  return `${(size / (1024 * 1024)).toFixed(1)} MB`
}
