import type Database from 'better-sqlite3'
import { existsSync } from 'node:fs'
import type { RadioState, RadioTrack, YouTubeParsed } from '../types'
import { getAppSetting, setAppSetting, deleteAppSetting } from './appSettings'
import { parseYouTubeUrl } from './youtube'

export { parseYouTubeUrl, youtubeEmbedUrl } from './youtube'

/**
 * Rádio (0.6.1): duas fontes, sem precisar deixar o YouTube aberto.
 *
 * a) Músicas do PC: o usuário escolhe arquivos de áudio e o app guarda
 *    SÓ O CAMINHO no banco (`radio_tracks`, migração v11) — o arquivo
 *    continua no computador. A reprodução é pelo protocolo `atlas-audio`
 *    (registrado no main), que só serve arquivos que estão na tabela.
 *    Se o arquivo sumir, o player mostra "indisponível" em vez de travar.
 * b) Playlist do YouTube: o link colado é validado aqui (playlist ou
 *    vídeo único) e tocado embutido no app, pelo embed do YouTube — que
 *    é a única parte do app que precisa de internet. Sem internet, a tela
 *    mostra um aviso claro em vez de tela vazia.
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

export function getYoutubeUrl(db: Database.Database): string | null {
  return getAppSetting(db, 'radio.youtubeUrl')
}

/** Valida e guarda o link da playlist (string vazia limpa). */
export function setYoutubeUrl(db: Database.Database, raw: string): { url: string; parsed: YouTubeParsed } | null {
  const trimmed = raw.trim()
  if (!trimmed) {
    deleteAppSetting(db, 'radio.youtubeUrl')
    return null
  }
  const parsed = parseYouTubeUrl(trimmed)
  if (!parsed) throw new Error('youtube-invalido: cole o link de uma playlist ou de um vídeo do YouTube')
  setAppSetting(db, 'radio.youtubeUrl', trimmed)
  return { url: trimmed, parsed }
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

/** Tudo que a tela do Rádio precisa numa só chamada. */
export function getRadioState(db: Database.Database): RadioState {
  const youtubeUrl = getYoutubeUrl(db)
  const youtube = youtubeUrl ? parseYouTubeUrl(youtubeUrl) : null
  const last = getRadioLastPlayed(db)
  return {
    tracks: listRadioTracks(db),
    youtubeUrl: youtubeUrl && youtubeUrl.length > 0 ? youtubeUrl : null,
    youtube,
    volume: getRadioVolume(db),
    lastSource: last.source,
    lastTrackId: last.trackId,
  }
}
