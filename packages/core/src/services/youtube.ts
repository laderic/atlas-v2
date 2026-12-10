import type { YouTubeParsed } from '../types'

/**
 * Links do YouTube (0.6.1): só manipulação de texto, sem Node nem banco —
 * por isso vive aqui, e não em `radio.ts` (que usa `node:fs` e o banco):
 * o renderer também precisa entender o link (o `RadioBar` monta o embed),
 * e o renderer só pode importar valores do submódulo `@atlas/core/browser`.
 */

/**
 * Entende um link do YouTube: playlist (`list=...`, em watch, playlist
 * ou music) ou um vídeo único (`v=...` ou youtu.be). Qualquer outra coisa
 * (link que não é do YouTube, playlist sem id) devolve `null`.
 */
export function parseYouTubeUrl(raw: string): YouTubeParsed | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  let url: URL
  try {
    url = new URL(trimmed)
  } catch {
    return null
  }
  const host = url.hostname.replace(/^www\./, '')
  if (host !== 'youtube.com' && host !== 'music.youtube.com' && host !== 'youtu.be' && host !== 'youtube-nocookie.com') return null
  const list = url.searchParams.get('list')
  if (list && /^[\w-]{10,}$/.test(list)) return { kind: 'playlist', listId: list }
  const v = url.searchParams.get('v')
  if (v && /^[\w-]{11}$/.test(v)) return { kind: 'video', videoId: v }
  if (host === 'youtu.be') {
    const id = url.pathname.split('/').filter(Boolean)[0]
    if (id && /^[\w-]{11}$/.test(id)) return { kind: 'video', videoId: id }
  }
  return null
}

/** URL do player embutido (youtube-nocookie, com a API JS ligada para os controles). */
export function youtubeEmbedUrl(parsed: YouTubeParsed): string {
  if (parsed.kind === 'playlist') {
    return `https://www.youtube-nocookie.com/embed/videoseries?list=${parsed.listId}&enablejsapi=1&rel=0`
  }
  return `https://www.youtube-nocookie.com/embed/${parsed.videoId}?enablejsapi=1&rel=0`
}
