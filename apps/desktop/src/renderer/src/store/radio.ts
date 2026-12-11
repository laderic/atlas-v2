import { create } from 'zustand'
import type { RadioRepeatMode, RadioTrack, YouTubeParsed, YouTubePlaylist } from '@atlas/core'
import { advanceQueue, buildQueueOrder, nextRepeatMode, previousQueue, queuePositionOf } from '@atlas/core/browser'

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
 *
 * Player de verdade na aba Rádio (0.6.12): lista de músicas, aleatório,
 * repetir (tudo/uma), próxima/anterior, barra de progresso e volume —
 * tudo mexível na aba; o mini player do topo continua simples. A fila
 * local (ordem + posição) usa a lógica pura de `radioQueue` no core; no
 * YouTube quem manda na fila é o player (`setShuffle`/`setLoop`/
 * `playVideoAt`), e a lista de ids vem dele (`getPlaylist`) para a aba
 * mostrar as faixas com título buscado no main (oEmbed com cache).
 * Aleatório, repetir e volume persistem no banco.
 */

export type RadioSource = 'local' | 'youtube'

export type YouTubeCommand = 'play' | 'pause' | 'next' | 'prev' | 'setVolume' | 'playAt' | 'shuffle' | 'loop'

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
  /** Aleatório (0.6.12) — persiste no banco, vale nos dois modos. */
  shuffle: boolean
  /** Repetir (0.6.12): desligado, tudo ou uma faixa. Persiste no banco. */
  repeat: RadioRepeatMode
  /** Fila local (0.6.12): índices em `tracks`, na ordem que vão tocar. */
  queueOrder: number[]
  /** Onde a faixa atual está dentro de `queueOrder`. */
  queuePosition: number
  /** Progresso da faixa atual (0.6.12), em segundos — barra da aba Rádio. */
  position: { currentTime: number; duration: number }
  /** Pedido de pular na música (0.6.12) — o `RadioBar` executa. */
  seekRequest: { seconds: number; nonce: number } | null
  /** Ids dos vídeos da playlist ativa (0.6.12, via `getPlaylist`). */
  ytPlaylistIds: string[]
  /** Índice do vídeo atual na playlist (0.6.12, via `getPlaylistIndex`). */
  ytPlaylistIndex: number | null
  /** Id do vídeo tocando agora (0.6.12, via `getVideoData`). */
  ytCurrentVideoId: string | null
  ytCommand: { command: YouTubeCommand; nonce: number; value?: number | boolean } | null
  setTracks: (tracks: RadioTrack[]) => void
  setVolume: (volume: number) => void
  /** Carrega aleatório/repetir guardados, sem gravar de novo. */
  hydratePlaybackPrefs: (prefs: { shuffle: boolean; repeat: RadioRepeatMode }) => void
  toggleShuffle: () => void
  cycleRepeat: () => void
  playLocal: (track: RadioTrack) => void
  /** Toca a faixa numa posição da fila atual (clique na lista, 0.6.12). */
  playLocalAtQueuePosition: (position: number) => void
  playYoutube: (playlist: YouTubePlaylist) => void
  /** Toca o vídeo de índice `index` da playlist ativa (0.6.12). */
  playYoutubeAt: (index: number) => void
  toggle: () => void
  /**
   * Pausar/tocar explícitos (0.6.14, sino do Pomodoro): diferente do
   * `toggle`, não dependem da flag `playing` — no YouTube ela pode
   * atrasar (o `onStateChange` nem sempre volta), e retomar a música
   * depois do sino precisa mandar o play de verdade.
   */
  pause: () => void
  play: () => void
  /** `auto` = a faixa terminou sozinha (respeita repetir uma/desligado). */
  next: (auto?: boolean) => void
  prev: () => void
  /** Pula para `seconds` na faixa atual (barra de progresso, 0.6.12). */
  seekTo: (seconds: number) => void
  stop: () => void
  setPlaying: (playing: boolean) => void
  setPosition: (position: Partial<{ currentTime: number; duration: number }>) => void
  setYtReady: (ready: boolean) => void
  setYtLoading: (loading: boolean) => void
  setYtError: (error: string | null) => void
  setYtNotice: (notice: string | null) => void
  setYtSkips: (skips: number) => void
  setYtWatchUrl: (url: string | null) => void
  setYtVideoTitle: (title: string | null) => void
  setYtPlaylist: (ids: string[], index?: number | null) => void
  setYtPlaylistIndex: (index: number | null) => void
  setYtCurrentVideoId: (videoId: string | null) => void
  sendYouTubeCommand: (command: YouTubeCommand, value?: number | boolean) => void
}

function persistPrefs(shuffle: boolean, repeat: RadioRepeatMode) {
  void window.atlas.radio.setPlaybackPrefs({ shuffle, repeat }).catch(() => undefined)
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
  shuffle: false,
  repeat: 'off',
  queueOrder: [],
  queuePosition: 0,
  position: { currentTime: 0, duration: 0 },
  seekRequest: null,
  ytPlaylistIds: [],
  ytPlaylistIndex: null,
  ytCurrentVideoId: null,
  ytCommand: null,
  setTracks: (tracks) => {
    const s = get()
    // A lista mudou (adicionou/removeu): refaz a fila em volta da faixa
    // atual para próxima/anterior não apontarem para faixa errada.
    if (s.source === 'local' && s.track) {
      const idx = tracks.findIndex((t) => t.id === s.track?.id)
      const order = buildQueueOrder(tracks.length, Math.max(idx, 0), s.shuffle)
      set({ tracks, queueOrder: order, queuePosition: queuePositionOf(order, Math.max(idx, 0)) })
    } else {
      set({ tracks })
    }
  },
  setVolume: (volume) => {
    set({ volume })
    void window.atlas.radio.setVolume(volume).catch(() => undefined)
  },
  hydratePlaybackPrefs: (prefs) => set({ shuffle: prefs.shuffle, repeat: prefs.repeat }),
  toggleShuffle: () => {
    const s = get()
    const shuffle = !s.shuffle
    set({ shuffle })
    persistPrefs(shuffle, s.repeat)
    if (s.source === 'youtube') {
      // Se o player ainda não está pronto, o `onReady` aplica o estado
      // atual — o comando aqui é para quando ele já está tocando.
      if (s.ytReady) get().sendYouTubeCommand('shuffle', shuffle)
    } else if (s.source === 'local' && s.track) {
      const idx = s.tracks.findIndex((t) => t.id === s.track?.id)
      const order = buildQueueOrder(s.tracks.length, Math.max(idx, 0), shuffle)
      set({ queueOrder: order, queuePosition: queuePositionOf(order, Math.max(idx, 0)) })
    }
  },
  cycleRepeat: () => {
    const s = get()
    const repeat = nextRepeatMode(s.repeat)
    set({ repeat })
    persistPrefs(s.shuffle, repeat)
    // No YouTube, repetir TUDO é o `setLoop` do player; repetir UMA é
    // tratado no fim da faixa (voltar ao começo) — loop ligado com
    // repetir uma faria a playlist inteira repetir, que não é o pedido.
    if (s.source === 'youtube' && s.ytReady) get().sendYouTubeCommand('loop', repeat === 'all')
  },
  playLocal: (track) => {
    const s = get()
    const idx = s.tracks.findIndex((t) => t.id === track.id)
    const order = buildQueueOrder(s.tracks.length, Math.max(idx, 0), s.shuffle)
    set({
      active: true,
      source: 'local',
      track,
      youtube: null,
      youtubeUrl: null,
      youtubeName: null,
      ytVideoTitle: null,
      ytPlaylistIds: [],
      ytPlaylistIndex: null,
      ytCurrentVideoId: null,
      queueOrder: order,
      queuePosition: queuePositionOf(order, Math.max(idx, 0)),
      position: { currentTime: 0, duration: 0 },
      playing: true,
      ytReady: false,
      ytLoading: false,
      ytError: null,
      ytNotice: null,
      ytSkips: 0,
      ytWatchUrl: null,
    })
    void window.atlas.radio.setLastPlayed('local', track.id).catch(() => undefined)
  },
  playLocalAtQueuePosition: (position) => {
    const s = get()
    const idx = s.queueOrder[position]
    const track = idx === undefined ? undefined : s.tracks[idx]
    if (!track) return
    set({ active: true, source: 'local', track, queuePosition: position, position: { currentTime: 0, duration: 0 }, playing: true })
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
      ytPlaylistIds: [],
      ytPlaylistIndex: null,
      ytCurrentVideoId: null,
      position: { currentTime: 0, duration: 0 },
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
  playYoutubeAt: (index) => {
    const s = get()
    if (s.source !== 'youtube') return
    set({ ytPlaylistIndex: index, ytVideoTitle: null, position: { currentTime: 0, duration: 0 } })
    get().sendYouTubeCommand('playAt', index)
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
  pause: () => {
    const s = get()
    if (!s.active) return
    if (s.source === 'youtube') {
      get().sendYouTubeCommand('pause')
      return
    }
    set({ playing: false })
  },
  play: () => {
    const s = get()
    if (!s.active) return
    if (s.source === 'youtube') {
      get().sendYouTubeCommand('play')
      return
    }
    set({ playing: true })
  },
  next: (auto = false) => {
    const s = get()
    if (s.source === 'youtube') {
      // O avanço automático é do próprio player; aqui só o botão.
      if (!auto) get().sendYouTubeCommand('next')
      return
    }
    if (!s.track || s.tracks.length === 0) return
    const order = s.queueOrder.length === s.tracks.length ? s.queueOrder : buildQueueOrder(s.tracks.length, s.tracks.findIndex((t) => t.id === s.track?.id), s.shuffle)
    const advance = advanceQueue(order, s.queuePosition, s.repeat, auto)
    if (advance.kind === 'stop') {
      set({ playing: false, position: { currentTime: 0, duration: s.position.duration } })
      return
    }
    if (advance.kind === 'restart') {
      set({ playing: true })
      get().seekTo(0)
      return
    }
    const nextTrack = s.tracks[advance.index]
    if (!nextTrack) return
    set({ track: nextTrack, queueOrder: order, queuePosition: advance.position, position: { currentTime: 0, duration: 0 }, playing: true })
    void window.atlas.radio.setLastPlayed('local', nextTrack.id).catch(() => undefined)
  },
  prev: () => {
    const s = get()
    // Como nos players de verdade: já passou do começo, "Anterior"
    // volta ao início da faixa em vez de trocar de música.
    if (s.active && s.position.currentTime > 3) {
      get().seekTo(0)
      if (s.source === 'local') set({ playing: true })
      return
    }
    if (s.source === 'youtube') {
      get().sendYouTubeCommand('prev')
      return
    }
    if (!s.track || s.tracks.length === 0) return
    const order = s.queueOrder.length === s.tracks.length ? s.queueOrder : buildQueueOrder(s.tracks.length, s.tracks.findIndex((t) => t.id === s.track?.id), s.shuffle)
    const prev = previousQueue(order, s.queuePosition)
    if (!prev) return
    const prevTrack = s.tracks[prev.index]
    if (!prevTrack) return
    set({ track: prevTrack, queueOrder: order, queuePosition: prev.position, position: { currentTime: 0, duration: 0 }, playing: true })
    void window.atlas.radio.setLastPlayed('local', prevTrack.id).catch(() => undefined)
  },
  seekTo: (seconds) => {
    const s = get()
    if (!s.active) return
    const clamped = Math.max(0, s.position.duration > 0 ? Math.min(seconds, s.position.duration) : seconds)
    set({
      position: { ...s.position, currentTime: clamped },
      seekRequest: { seconds: clamped, nonce: (s.seekRequest?.nonce ?? 0) + 1 },
    })
  },
  stop: () => {
    set({
      active: false,
      source: null,
      track: null,
      youtube: null,
      youtubeUrl: null,
      youtubeName: null,
      ytVideoTitle: null,
      ytPlaylistIds: [],
      ytPlaylistIndex: null,
      ytCurrentVideoId: null,
      position: { currentTime: 0, duration: 0 },
      playing: false,
      ytReady: false,
      ytLoading: false,
      ytError: null,
      ytNotice: null,
      ytSkips: 0,
      ytWatchUrl: null,
    })
    void window.atlas.radio.setLastPlayed(null, null).catch(() => undefined)
  },
  setPlaying: (playing) => set({ playing }),
  setPosition: (position) => set((s) => ({ position: { ...s.position, ...position } })),
  setYtReady: (ready) => set({ ytReady: ready }),
  setYtLoading: (loading) => set({ ytLoading: loading }),
  setYtError: (error) => set({ ytError: error }),
  setYtNotice: (notice) => set({ ytNotice: notice }),
  setYtSkips: (skips) => set({ ytSkips: skips }),
  setYtWatchUrl: (url) => set({ ytWatchUrl: url }),
  setYtVideoTitle: (title) => set({ ytVideoTitle: title }),
  setYtPlaylist: (ids, index) =>
    set((s) => ({
      ytPlaylistIds: ids,
      ytPlaylistIndex: index === undefined ? s.ytPlaylistIndex : index,
    })),
  setYtPlaylistIndex: (index) => set({ ytPlaylistIndex: index }),
  setYtCurrentVideoId: (videoId) => set({ ytCurrentVideoId: videoId }),
  sendYouTubeCommand: (command, value) => {
    const nonce = (get().ytCommand?.nonce ?? 0) + 1
    set({ ytCommand: { command, nonce, value } })
  },
}))
