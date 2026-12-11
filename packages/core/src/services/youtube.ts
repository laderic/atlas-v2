import type { YouTubeParsed } from '../types'
import { translate, type Locale } from '../locales'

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

/** Nome para mostrar de uma playlist/vídeo quando o título não foi buscado. */
export function youtubeDisplayName(parsed: YouTubeParsed, locale: Locale = 'pt-BR'): string {
  return parsed.kind === 'playlist'
    ? translate(locale, 'radio.youtube.displayPlaylist', { id: parsed.listId })
    : translate(locale, 'radio.youtube.displayVideo', { id: parsed.videoId })
}

/** Link para assistir no site do YouTube (playlist ou vídeo único). */
export function youtubeWatchUrl(parsed: YouTubeParsed): string {
  if (parsed.kind === 'playlist') return `https://www.youtube.com/playlist?list=${parsed.listId}`
  return `https://www.youtube.com/watch?v=${parsed.videoId}`
}

/**
 * Só links do YouTube podem ser abertos no navegador pelo botão
 * "Assistir no YouTube" — qualquer outra coisa (outro site, `javascript:`)
 * é recusada, para o botão nunca virar porta de saída para link estranho.
 */
export function isSafeYouTubeExternalUrl(raw: string): boolean {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    return false
  }
  if (url.protocol !== 'https:') return false
  const host = url.hostname.replace(/^www\./, '')
  return host === 'youtube.com' || host === 'music.youtube.com' || host === 'youtu.be'
}

/** Quantos vídeos seguidos com erro o Rádio pula sozinho antes de parar (0.6.3). */
export const YOUTUBE_MAX_AUTO_SKIPS = 5

/**
 * O que o Rádio faz quando o player do YouTube devolve um erro (0.6.3).
 * Erro de UM vídeo só (não encontrado, privado, incorporação desativada):
 * numa playlist, pula para o próximo sozinho; num vídeo único, para e
 * explica, com o botão "Assistir no YouTube". Erro do PLAYER TODO (153:
 * sem identificação do app; 5: falha do player): não adianta pular —
 * todos os vídeos falhariam do mesmo jeito — então para e explica.
 */
export type YouTubePlayerErrorAction = { action: 'skip'; notice: string } | { action: 'stop'; message: string }

export function youtubePlayerErrorAction(code: number, kind: 'playlist' | 'video', locale: Locale = 'pt-BR'): YouTubePlayerErrorAction {
  if (code === 100) {
    return kind === 'playlist'
      ? { action: 'skip', notice: translate(locale, 'radio.youtube.error.notFoundSkip') }
      : { action: 'stop', message: translate(locale, 'radio.youtube.error.notFoundStop') }
  }
  if (code === 101 || code === 150) {
    return kind === 'playlist'
      ? { action: 'skip', notice: translate(locale, 'radio.youtube.error.embedSkip') }
      : { action: 'stop', message: translate(locale, 'radio.youtube.error.embedStop') }
  }
  if (code === 153) {
    return { action: 'stop', message: translate(locale, 'radio.youtube.error.153') }
  }
  if (code === 5) {
    return { action: 'stop', message: translate(locale, 'radio.youtube.error.5') }
  }
  if (code === 2) {
    return { action: 'stop', message: translate(locale, 'radio.youtube.error.2') }
  }
  return { action: 'stop', message: translate(locale, 'radio.youtube.error.unknown', { code }) }
}

const HTML_ENTITIES: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&nbsp;': ' ' }

/**
 * Título do vídeo que está tocando agora, a partir da resposta do player
 * (0.6.5). Quando o app pede `getVideoData` ao player embutido, a resposta
 * vem como `infoDelivery` com `info.videoData = { video_id, author,
 * title }`. Devolve `null` quando a resposta não traz um título
 * aproveitável (player ainda carregando, formato inesperado, título
 * vazio) — aí a barra continua mostrando o nome da playlist como
 * provisório, e troca quando o título real chegar.
 */
export function extractYouTubeVideoDataTitle(info: unknown): string | null {
  if (!info || typeof info !== 'object') return null
  const videoData = (info as Record<string, unknown>).videoData
  if (!videoData || typeof videoData !== 'object') return null
  const title = (videoData as Record<string, unknown>).title
  if (typeof title !== 'string') return null
  const cleaned = title.replace(/\s+/g, ' ').trim()
  return cleaned ? cleaned : null
}

/**
 * O título que a barra do Rádio mostra (0.6.5): o título do vídeo que
 * está tocando agora ganha do nome da playlist — o nome da playlist só
 * aparece como provisório, enquanto o título real ainda não chegou, ou
 * quando o player não informou nenhum. Nunca devolve vazio: sem título
 * de vídeo nem nome de playlist, cai no genérico.
 */
export function currentYouTubeTitle(videoTitle: string | null, playlistName: string | null, kind: 'playlist' | 'video', locale: Locale = 'pt-BR'): string {
  if (videoTitle && videoTitle.trim()) return videoTitle.trim()
  if (playlistName && playlistName.trim()) return playlistName.trim()
  return kind === 'playlist' ? translate(locale, 'radio.youtube.fallbackPlaylist') : translate(locale, 'radio.youtube.fallbackVideo')
}

/**
 * Tira o título de uma página do YouTube (o HTML da página da playlist
 * ou do vídeo). O oEmbed do YouTube NÃO funciona para playlist (devolve
 * "Bad Request"), mas o `<title>` da página traz o nome — ex.:
 * "Rick Astley: Official Music Videos - YouTube". Devolve `null` quando
 * o HTML não tem título aproveitável (página de erro, bloqueio).
 */
export function extractYouTubeTitle(html: string): string | null {
  const match = html.match(/<title[^>]*>([\s\S]*?)<\/title\s*>/i)
  if (!match) return null
  let title = match[1].replace(/&#(\d+);/g, (_m, code: string) => {
    const n = Number(code)
    return Number.isFinite(n) ? String.fromCodePoint(n) : ''
  })
  for (const [entity, char] of Object.entries(HTML_ENTITIES)) title = title.split(entity).join(char)
  title = title.replace(/\s+/g, ' ').trim().replace(/\s*-\s*YouTube\s*$/i, '').trim()
  if (!title || /^(youtube|error|not found|página não encontrada)/i.test(title)) return null
  return title
}

/**
 * O que o player embutido conta sobre a reprodução (0.6.12), a partir das
 * mensagens `infoDelivery`: tempo atual, duração, a lista de ids da
 * playlist (`getPlaylist`), o índice atual (`getPlaylistIndex`) e os
 * dados do vídeo. Cada campo só entra quando vem num formato aproveitável
 * — mensagem parcial ou estranha devolve objeto vazio, nunca quebra.
 */
export interface YouTubePlayerInfo {
  currentTime?: number
  duration?: number
  playlist?: string[]
  playlistIndex?: number
  videoId?: string
  title?: string
}

const VIDEO_ID_RE = /^[\w-]{11}$/

export function extractYouTubePlayerInfo(info: unknown): YouTubePlayerInfo {
  const out: YouTubePlayerInfo = {}
  if (!info || typeof info !== 'object') return out
  const rec = info as Record<string, unknown>
  if (typeof rec.currentTime === 'number' && Number.isFinite(rec.currentTime) && rec.currentTime >= 0) out.currentTime = rec.currentTime
  if (typeof rec.duration === 'number' && Number.isFinite(rec.duration) && rec.duration > 0) out.duration = rec.duration
  if (Array.isArray(rec.playlist)) {
    const ids = rec.playlist.filter((id): id is string => typeof id === 'string' && VIDEO_ID_RE.test(id))
    if (ids.length > 0) out.playlist = ids
  }
  if (typeof rec.playlistIndex === 'number' && Number.isInteger(rec.playlistIndex) && rec.playlistIndex >= 0) out.playlistIndex = rec.playlistIndex
  const videoData = rec.videoData
  if (videoData && typeof videoData === 'object') {
    const vd = videoData as Record<string, unknown>
    if (typeof vd.video_id === 'string' && VIDEO_ID_RE.test(vd.video_id)) out.videoId = vd.video_id
    const title = extractYouTubeVideoDataTitle(info)
    if (title) out.title = title
  }
  return out
}

/**
 * Título de um vídeo a partir da resposta do oEmbed do YouTube (0.6.12) —
 * é assim que a lista de faixas da playlist ganha nome sem chave de API:
 * o player informa os ids (`getPlaylist`) e o main busca o título de cada
 * um no oEmbed, com cache. Devolve `null` para resposta sem título.
 */
export function parseYouTubeOEmbedTitle(json: unknown): string | null {
  if (!json || typeof json !== 'object') return null
  const title = (json as Record<string, unknown>).title
  if (typeof title !== 'string') return null
  const cleaned = title.replace(/\s+/g, ' ').trim()
  return cleaned ? cleaned : null
}

/** URL do oEmbed de um vídeo (só id válido de 11 caracteres). */
export function youtubeOEmbedUrl(videoId: string): string | null {
  if (!VIDEO_ID_RE.test(videoId)) return null
  return `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}&format=json`
}

/**
 * Quantos ids a tela pede por vez ao buscar os títulos (0.6.13): lote
 * pequeno, do começo da playlist, para os primeiros nomes aparecerem
 * rápido em vez de esperar a playlist inteira (200 músicas) terminar.
 */
export const RADIO_YT_TITLES_BATCH = 20

/** Divide os ids em lotes pequenos, na ordem da playlist. */
export function youTubeTitleBatches(videoIds: string[], batchSize: number = RADIO_YT_TITLES_BATCH): string[][] {
  const size = Math.max(1, Math.floor(batchSize) || RADIO_YT_TITLES_BATCH)
  const batches: string[][] = []
  for (let i = 0; i < videoIds.length; i += size) batches.push(videoIds.slice(i, i + size))
  return batches
}
