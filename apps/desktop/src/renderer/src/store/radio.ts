import { create } from 'zustand'
import type { RadioTrack, YouTubeParsed } from '@atlas/core'

/**
 * O player do Rádio (0.6.1): o estado do que está tocando vive aqui, fora
 * de qualquer tela, para a música continuar enquanto o usuário usa o app
 * — trocar de seção não para o som. Quem toca de verdade é o `RadioBar`
 * (a barra fixa no rodapé, com o `<audio>` das músicas do PC e o iframe
 * do YouTube); as telas só mandam nele por estas ações.
 *
 * `ytCommand` é um "sino": cada comando para o iframe do YouTube (tocar,
 * pausar, próxima, anterior) incrementa o `nonce`, e o `RadioBar` executa
 * o comando quando o vê mudar — o postMessage para o iframe mora lá.
 */

export type RadioSource = 'local' | 'youtube'

export type YouTubeCommand = 'play' | 'pause' | 'next' | 'prev' | 'setVolume'

interface RadioPlayerState {
  /** Há algo tocando (ou pausado) no momento — a barra aparece. */
  active: boolean
  source: RadioSource | null
  /** Faixa local tocando (null quando é YouTube). */
  track: RadioTrack | null
  /** Playlist/vídeo do YouTube tocando (null quando é música local). */
  youtube: YouTubeParsed | null
  youtubeUrl: string | null
  /** A lista de faixas do PC, na ordem da tela do Rádio (próxima/anterior). */
  tracks: RadioTrack[]
  playing: boolean
  /** Volume 0..1 — vale para o áudio local e para o YouTube. */
  volume: number
  ytCommand: { command: YouTubeCommand; nonce: number } | null
  setTracks: (tracks: RadioTrack[]) => void
  setVolume: (volume: number) => void
  playLocal: (track: RadioTrack) => void
  playYoutube: (parsed: YouTubeParsed, url: string) => void
  toggle: () => void
  next: () => void
  prev: () => void
  stop: () => void
  setPlaying: (playing: boolean) => void
  sendYouTubeCommand: (command: YouTubeCommand) => void
}

export const useRadioPlayer = create<RadioPlayerState>()((set, get) => ({
  active: false,
  source: null,
  track: null,
  youtube: null,
  youtubeUrl: null,
  tracks: [],
  playing: false,
  volume: 0.8,
  ytCommand: null,
  setTracks: (tracks) => set({ tracks }),
  setVolume: (volume) => {
    set({ volume })
    if (get().source === 'youtube') get().sendYouTubeCommand('setVolume')
    void window.atlas.radio.setVolume(volume).catch(() => undefined)
  },
  playLocal: (track) => {
    set({ active: true, source: 'local', track, youtube: null, youtubeUrl: null, playing: true })
    void window.atlas.radio.setLastPlayed('local', track.id).catch(() => undefined)
  },
  playYoutube: (parsed, url) => {
    set({ active: true, source: 'youtube', track: null, youtube: parsed, youtubeUrl: url, playing: true })
    void window.atlas.radio.setLastPlayed('youtube', null).catch(() => undefined)
  },
  toggle: () => {
    const s = get()
    if (!s.active) return
    const playing = !s.playing
    set({ playing })
    if (s.source === 'youtube') get().sendYouTubeCommand(playing ? 'play' : 'pause')
  },
  next: () => {
    const s = get()
    if (s.source === 'youtube') {
      get().sendYouTubeCommand('next')
      set({ playing: true })
      return
    }
    if (!s.track || s.tracks.length === 0) return
    const current = s.track
    const idx = s.tracks.findIndex((t) => t.id === current.id)
    const nextTrack = s.tracks[(idx + 1) % s.tracks.length]
    set({ track: nextTrack, playing: true })
    void window.atlas.radio.setLastPlayed('local', nextTrack.id).catch(() => undefined)
  },
  prev: () => {
    const s = get()
    if (s.source === 'youtube') {
      get().sendYouTubeCommand('prev')
      set({ playing: true })
      return
    }
    if (!s.track || s.tracks.length === 0) return
    const current = s.track
    const idx = s.tracks.findIndex((t) => t.id === current.id)
    const prevTrack = s.tracks[(idx - 1 + s.tracks.length) % s.tracks.length]
    set({ track: prevTrack, playing: true })
    void window.atlas.radio.setLastPlayed('local', prevTrack.id).catch(() => undefined)
  },
  stop: () => {
    set({ active: false, source: null, track: null, youtube: null, youtubeUrl: null, playing: false })
    void window.atlas.radio.setLastPlayed(null, null).catch(() => undefined)
  },
  setPlaying: (playing) => set({ playing }),
  sendYouTubeCommand: (command) => {
    const nonce = (get().ytCommand?.nonce ?? 0) + 1
    set({ ytCommand: { command, nonce } })
  },
}))
