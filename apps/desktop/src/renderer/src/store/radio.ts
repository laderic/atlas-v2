import { create } from 'zustand'
import type { RadioTrack, YouTubeParsed, YouTubePlaylist } from '@atlas/core'

/**
 * O player do Rádio (0.6.1, refeito na 0.6.2): o estado do que está
 * tocando vive aqui, fora de qualquer tela, para a música continuar
 * enquanto o usuário usa o app — trocar de seção não para o som. Quem
 * toca de verdade é o `RadioBar` (a barra fixa no rodapé, com o `<audio>`
 * das músicas do PC e o iframe do YouTube); as telas só mandam nele por
 * estas ações.
 *
 * `ytCommand` é um "sino": cada comando para o iframe do YouTube (tocar,
 * pausar, próxima, anterior) incrementa o `nonce`, e o `RadioBar` executa
 * o comando quando o vê mudar — o postMessage para o iframe mora lá.
 * Quem toca de verdade é o `RadioBar` (o mini player no topo do app, no
 * lado oposto ao mini Pomodoro, com o `<audio>` das músicas do PC e o
 * iframe do YouTube); as telas só mandam nele por estas ações.
 *
 * `playing` é o estado REAL do player, não o pedido (0.6.2): no YouTube
 * ele só vira `true` quando o player avisa (`onStateChange = 1`) — antes
 * o `playYoutube` já marcava `true` na hora e a barra mostrava "Tocando"
 * com o player parado (o autoplay barrado e nenhum evento voltando, já
 * que o aperto de mão `listening` nunca era enviado). Enquanto o player
 * não responde, `ytLoading` é `true` e a barra mostra "Carregando…"; se
 * ele falhar, `ytError` mostra o motivo em vez de fingir que toca.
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
  /** Nome da playlist/vídeo tocando (para a barra mostrar). */
  youtubeName: string | null
  /**
   * Título do vídeo que está tocando AGORA (0.6.5): vem do próprio
   * player (`getVideoData`) e troca sozinho quando a playlist avança.
   * `null` enquanto o título real ainda não chegou — aí a barra mostra
   * o `youtubeName` como provisório.
   */
  ytVideoTitle: string | null
  /** A lista de faixas do PC, na ordem da tela do Rádio (próxima/anterior). */
  tracks: RadioTrack[]
  /** Tocando de verdade (no YouTube, só o `onStateChange` do player muda). */
  playing: boolean
  /** O player do YouTube já respondeu `onReady` (aceita comandos). */
  ytReady: boolean
  /** O YouTube foi pedido mas ainda não confirmou que está tocando. */
  ytLoading: boolean
  /** O YouTube falhou (sem internet, erro do player) — null quando ok. */
  ytError: string | null
  /** Aviso passageiro (ex.: "vídeo pulado") — some quando toca de novo. */
  ytNotice: string | null
  /** Quantos vídeos seguidos com erro o Rádio já pulou sozinho (0.6.3). */
  ytSkips: number
  /** Link para assistir no YouTube quando o player não toca aqui (0.6.3). */
  ytWatchUrl: string | null
  /** Volume 0..1 — vale para o áudio local e para o YouTube. */
  volume: number
  ytCommand: { command: YouTubeCommand; nonce: number } | null
  setTracks: (tracks: RadioTrack[]) => void
  setVolume: (volume: number) => void
  playLocal: (track: RadioTrack) => void
  playYoutube: (playlist: YouTubePlaylist) => void
  toggle: () => void
  next: () => void
  prev: () => void
  stop: () => void
  setPlaying: (playing: boolean) => void
  setYtReady: (ready: boolean) => void
  setYtLoading: (loading: boolean) => void
  setYtError: (error: string | null) => void
  setYtNotice: (notice: string | null) => void
  setYtSkips: (skips: number) => void
  setYtWatchUrl: (url: string | null) => void
  setYtVideoTitle: (title: string | null) => void
  sendYouTubeCommand: (command: YouTubeCommand) => void
}

export const useRadioPlayer = create<RadioPlayerState>()((set, get) => ({
  active: false,
  source: null,
  track: null,
  youtube: null,
  youtubeUrl: null,
  youtubeName: null,
  ytVideoTitle: null,
  tracks: [],
  playing: false,
  ytReady: false,
  ytLoading: false,
  ytError: null,
  ytNotice: null,
  ytSkips: 0,
  ytWatchUrl: null,
  volume: 0.8,
  ytCommand: null,
  setTracks: (tracks) => set({ tracks }),
  setVolume: (volume) => {
    set({ volume })
    void window.atlas.radio.setVolume(volume).catch(() => undefined)
  },
  playLocal: (track) => {
    set({ active: true, source: 'local', track, youtube: null, youtubeUrl: null, youtubeName: null, ytVideoTitle: null, playing: true, ytReady: false, ytLoading: false, ytError: null, ytNotice: null, ytSkips: 0, ytWatchUrl: null })
    void window.atlas.radio.setLastPlayed('local', track.id).catch(() => undefined)
  },
  playYoutube: (playlist) => {
    // Não marca `playing` aqui: o player ainda nem carregou. O `RadioBar`
    // manda `playVideo` quando o iframe responder `onReady`, e o
    // `onStateChange` confirma que está tocando de verdade.
    set({
      active: true,
      source: 'youtube',
      track: null,
      youtube: playlist.parsed,
      youtubeUrl: playlist.url,
      youtubeName: playlist.name,
      ytVideoTitle: null,
      playing: false,
      ytReady: false,
      ytLoading: true,
      ytError: null,
      ytNotice: null,
      ytSkips: 0,
      ytWatchUrl: null,
      ytCommand: null,
    })
    void window.atlas.radio.setLastPlayed('youtube', null).catch(() => undefined)
  },
  toggle: () => {
    const s = get()
    if (!s.active) return
    if (s.source === 'youtube') {
      // O estado real volta pelo `onStateChange`; aqui só vai o comando.
      // Se o player ainda não está pronto, o `RadioBar` guarda o comando
      // e manda quando o `onReady` chegar.
      get().sendYouTubeCommand(s.playing ? 'pause' : 'play')
      return
    }
    set({ playing: !s.playing })
  },
  next: () => {
    const s = get()
    if (s.source === 'youtube') {
      get().sendYouTubeCommand('next')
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
    set({ active: false, source: null, track: null, youtube: null, youtubeUrl: null, youtubeName: null, ytVideoTitle: null, playing: false, ytReady: false, ytLoading: false, ytError: null, ytNotice: null, ytSkips: 0, ytWatchUrl: null })
    void window.atlas.radio.setLastPlayed(null, null).catch(() => undefined)
  },
  setPlaying: (playing) => set({ playing }),
  setYtReady: (ready) => set({ ytReady: ready }),
  setYtLoading: (loading) => set({ ytLoading: loading }),
  setYtError: (error) => set({ ytError: error }),
  setYtNotice: (notice) => set({ ytNotice: notice }),
  setYtSkips: (skips) => set({ ytSkips: skips }),
  setYtWatchUrl: (url) => set({ ytWatchUrl: url }),
  setYtVideoTitle: (title) => set({ ytVideoTitle: title }),
  sendYouTubeCommand: (command) => {
    const nonce = (get().ytCommand?.nonce ?? 0) + 1
    set({ ytCommand: { command, nonce } })
  },
}))
