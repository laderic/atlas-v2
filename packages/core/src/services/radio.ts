import type Database from 'better-sqlite3'
import { existsSync } from 'node:fs'
import type { RadioState, RadioTrack, YouTubeParsed, YouTubePlaylist } from '../types'
import { getAppSetting, setAppSetting } from './appSettings'
import { extractYouTubeTitle, parseYouTubeUrl } from './youtube'

export { parseYouTubeUrl, youtubeEmbedUrl } from './youtube'

/**
 * Rádio (0.6.1): duas fontes, sem precisar deixar o YouTube aberto.
 *
 * a) Músicas do PC: o usuário escolhe arquivos de áudio e o app guarda
 *    SÓ O CAMINHO no banco (`radio_tracks`, migração v11) — o arquivo
 *    continua no computador. A reprodução é pelo protocolo `atlas-audio`
 *    (registrado no main), que só serve arquivos que estão na tabela.
 *    Se o arquivo sumir, o player mostra "indisponível" em vez de travar.
 * b) Playlists do YouTube (0.6.2: lista, antes era uma só): os links
 *    colados são validados aqui (playlist ou vídeo único) e tocados
 *    embutidos no app, pelo embed do YouTube — que é a única parte do
 *    app que precisa de internet. Sem internet, a tela mostra um aviso
 *    claro em vez de tela vazia. O nome de cada playlist é buscado na
 *    página dela (o oEmbed não funciona para playlist) e, sem ele, a
 *    tela mostra o id.
 *
 * O resto do app continua offline-first: nada aqui toca na rede.
 */

/** Formatos de áudio que o Chromium toca (e o diálogo de arquivo aceita). */
export const RADIO_AUDIO_EXTENSIONS = ['mp3', 'ogg', 'oga', 'wav', 'flac', 'm4a', 'aac', 'opus', 'webm'] as const

export function listRadioTracks(db: Database.Database): RadioTrack[] {
  try {
    const rows = db.prepare(`SELECT id, name, path, added_at FROM radio_tracks ORDER BY added_at ASC`).all() as { id: string; name: string; path: string; added_at: number }[]
    return rows.map((r) => ({ id: r.id, name: r.name, path: r.path, addedAt: r.added_at }))
  } catch {
    return []
  }
}

export function addRadioTrack(db: Database.Database, input: { name: string; path: string }): RadioTrack {
  const name = input.name.trim()
  const path = input.path.trim()
  if (!name || !path) throw new Error('radio-invalido: nome e caminho são obrigatórios')
  // O mesmo arquivo não entra duas vezes: devolve a linha que já existe.
  const existing = db.prepare(`SELECT id, name, path, added_at FROM radio_tracks WHERE path = ?`).get(path) as { id: string; name: string; path: string; added_at: number } | undefined
  if (existing) return { id: existing.id, name: existing.name, path: existing.path, addedAt: existing.added_at }
  const track: RadioTrack = { id: crypto.randomUUID(), name, path, addedAt: Date.now() }
  db.prepare(`INSERT INTO radio_tracks (id, name, path, added_at) VALUES (?, ?, ?, ?)`).run(track.id, track.name, track.path, track.addedAt)
  return track
}

export function removeRadioTrack(db: Database.Database, id: string): void {
  db.prepare(`DELETE FROM radio_tracks WHERE id = ?`).run(id)
}

export function getRadioTrack(db: Database.Database, id: string): RadioTrack | null {
  try {
    const row = db.prepare(`SELECT id, name, path, added_at FROM radio_tracks WHERE id = ?`).get(id) as { id: string; name: string; path: string; added_at: number } | undefined
    return row ? { id: row.id, name: row.name, path: row.path, addedAt: row.added_at } : null
  } catch {
    return null
  }
}

/** O arquivo ainda existe no PC? (O Rádio mostra "indisponível" quando não.) */
export function radioTrackExists(path: string): boolean {
  try {
    return existsSync(path)
  } catch {
    return false
  }
}

/** Lista de playlists/vídeos do YouTube guardados (0.6.2: lista, antes era um só). */
export function listYoutubePlaylists(db: Database.Database): YouTubePlaylist[] {
  const raw = getAppSetting(db, 'radio.youtubePlaylists')
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    const list: YouTubePlaylist[] = []
    for (const item of parsed as Record<string, unknown>[]) {
      if (!item || typeof item !== 'object') continue
      const url = typeof item.url === 'string' ? item.url : ''
      const parsedUrl = url ? parseYouTubeUrl(url) : null
      if (!parsedUrl) continue
      list.push({
        id: typeof item.id === 'string' && item.id ? item.id : crypto.randomUUID(),
        url,
        name: typeof item.name === 'string' && item.name.trim() ? item.name.trim() : null,
        parsed: parsedUrl,
      })
    }
    return list
  } catch {
    return []
  }
}

function saveYoutubePlaylists(db: Database.Database, list: YouTubePlaylist[]): void {
  setAppSetting(db, 'radio.youtubePlaylists', JSON.stringify(list))
}

/** Adiciona uma playlist/vídeo à lista (link repetido não entra duas vezes). */
export function addYoutubePlaylist(db: Database.Database, raw: string, name?: string): YouTubePlaylist {
  const trimmed = raw.trim()
  if (!trimmed) throw new Error('youtube-invalido: cole o link de uma playlist ou de um vídeo do YouTube')
  const parsed = parseYouTubeUrl(trimmed)
  if (!parsed) throw new Error('youtube-invalido: cole o link de uma playlist ou de um vídeo do YouTube')
  const list = listYoutubePlaylists(db)
  const key = (p: YouTubeParsed) => (p.kind === 'playlist' ? `playlist:${p.listId}` : `video:${p.videoId}`)
  const existing = list.find((p) => key(p.parsed) === key(parsed))
  if (existing) return existing
  const item: YouTubePlaylist = { id: crypto.randomUUID(), url: trimmed, name: name?.trim() ? name.trim() : null, parsed }
  list.push(item)
  saveYoutubePlaylists(db, list)
  return item
}

/** Apaga uma playlist/vídeo da lista. */
export function removeYoutubePlaylist(db: Database.Database, id: string): void {
  const list = listYoutubePlaylists(db)
  saveYoutubePlaylists(db, list.filter((p) => p.id !== id))
}

/** Renomeia uma playlist/vídeo da lista (nome vazio volta a mostrar o id). */
export function renameYoutubePlaylist(db: Database.Database, id: string, name: string): YouTubePlaylist | null {
  const list = listYoutubePlaylists(db)
  const item = list.find((p) => p.id === id)
  if (!item) return null
  item.name = name.trim() ? name.trim() : null
  saveYoutubePlaylists(db, list)
  return item
}

/**
 * Busca o nome de uma playlist/vídeo do YouTube na página dele (o oEmbed
 * não funciona para playlist). Devolve `null` sem internet ou quando a
 * página não traz título — quem chama usa o id como nome nesses casos.
 * Roda no main (único lugar com rede); o renderer nunca busca direto.
 *
 * O `fetchImpl` existe porque o `fetch` global do main (undici do Node 20
 * do Electron 33) NÃO usa o proxy do sistema: atrás de um proxy (ou de
 * certificado interceptado) ele falha na hora, e o nome da playlist nunca
 * vinha (0.6.2). O main passa `net.fetch` (a rede do Chromium, que usa o
 * proxy e respeita `--ignore-certificate-errors`); os testes usam o
 * padrão ou um stub.
 */
export type FetchImpl = (input: string, init?: RequestInit) => Promise<Response>

export async function fetchYouTubePlaylistTitle(url: string, fetchImpl: FetchImpl = fetch): Promise<string | null> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 8000)
  try {
    const res = await fetchImpl(url, { signal: controller.signal, headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36' } })
    if (!res.ok) return null
    const html = await res.text()
    return extractYouTubeTitle(html)
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

/** Tudo que a tela do Rádio precisa numa só chamada. */
export function getRadioState(db: Database.Database): RadioState {
  const last = getRadioLastPlayed(db)
  return {
    tracks: listRadioTracks(db),
    youtubePlaylists: listYoutubePlaylists(db),
    volume: getRadioVolume(db),
    lastSource: last.source,
    lastTrackId: last.trackId,
  }
}

export function getRadioVolume(db: Database.Database): number {
  const raw = getAppSetting(db, 'radio.volume')
  const v = raw === null ? NaN : Number(raw)
  return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0.8
}

export function setRadioVolume(db: Database.Database, volume: number): void {
  setAppSetting(db, 'radio.volume', String(Math.min(1, Math.max(0, volume))))
}

export function getRadioLastPlayed(db: Database.Database): { source: 'local' | 'youtube' | null; trackId: string | null } {
  const source = getAppSetting(db, 'radio.lastSource')
  const trackId = getAppSetting(db, 'radio.lastTrackId')
  return {
    source: source === 'local' || source === 'youtube' ? source : null,
    trackId: trackId && trackId.length > 0 ? trackId : null,
  }
}

export function setRadioLastPlayed(db: Database.Database, source: 'local' | 'youtube' | null, trackId: string | null = null): void {
  setAppSetting(db, 'radio.lastSource', source ?? '')
  setAppSetting(db, 'radio.lastTrackId', trackId ?? '')
}
