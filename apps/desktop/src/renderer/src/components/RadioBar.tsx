import { useEffect, useRef, useState } from 'react'
import { YOUTUBE_MAX_AUTO_SKIPS, extractYouTubePlayerInfo, youtubeEmbedUrl, youtubePlayerErrorAction, youtubeWatchUrl } from '@atlas/core/browser'
import { useLocale, useT } from '../store/locale'
import { safeCall } from '../lib/safeApi'
import { useRadioPlayer } from '../store/radio'
import type { OpenSection } from './IconNav'

/**
 * A barra do Rádio (0.6.1, refeita na 0.6.2, no topo desde a 0.6.5): mini
 * player fixo no topo do app, no lado oposto ao mini Pomodoro — o
 * Pomodoro fica de um lado e o Rádio do outro, no espaço que ficava
 * vazio no meio da barra de cima. Embaixo não ocupa mais nada. Fica
 * fora de qualquer tela, para a música continuar enquanto o usuário usa
 * o Atlas — trocar de seção não para o som.
 *
 * - Música do PC: um `<audio>` apontando para `atlas-audio://<id>` (o
 *   protocolo do main só serve arquivos da tabela do Rádio).
 * - YouTube: o iframe embutido fica visível em tamanho pequeno — o
 *   player do YouTube pausa se o iframe some da tela, então ele fica
 *   aqui, na barra. Os controles mandam comandos por `postMessage` e o
 *   estado (tocando/pausado) volta por mensagem do iframe.
 *
 * Por que o play do YouTube não funcionava (0.6.1): o código marcava
 * `playing: true` na hora de pedir para tocar, mas o player nunca
 * avisava nada de volta — o aperto de mão `listening` que a API do
 * YouTube exige antes de emitir `onReady`/`onStateChange` nunca era
 * enviado, então o app não sabia que o player estava parado (autoplay
 * barrado num perfil novo) e a barra mostrava "Tocando" sem som. Agora
 * o `listening` vai ao carregar o iframe, o `playVideo` só é mandado
 * quando o `onReady` chega, os comandos esperam o player ficar pronto,
 * e o `playing` só vira `true` com o `onStateChange` de verdade — se o
 * player não responder em 12 s, a barra mostra o erro em vez de fingir.
 *
 * Por que o play devolvia o erro 153 (0.6.3): o YouTube exige que quem
 * incorpora o player se identifique pelo cabeçalho HTTP `Referer`, e a
 * página do app é `file://` — sem Referer, o player recusa tudo com o
 * 153, até no Windows com internet direta. O main injeta o Referer do
 * Atlas nas requisições ao YouTube. Se mesmo assim um vídeo não puder
 * ser tocado aqui (não encontrado, privado, incorporação desativada),
 * a barra pula para o próximo sozinho numa playlist (até 5 seguidos) e,
 * quando não dá para pular, mostra o motivo com o botão "Assistir no
 * YouTube" — o 153 nunca pula, porque é erro do player todo.
 *
 * Por que o título ficava parado no nome da playlist (0.6.5): a barra
 * mostrava o nome da playlist buscado antes de tocar, e nada atualizava
 * quando o vídeo mudava. Agora o título vem do próprio player
 * (`getVideoData`, que volta como `infoDelivery` com `videoData.title`)
 * e é pedido de novo sempre que um vídeo começa a tocar — o nome da
 * playlist só aparece como provisório, enquanto o título real ainda não
 * chegou. Música local já mostrava a faixa atual (`track.name`).
 */
/**
 * Chave traduzida da mensagem de um erro do player do YouTube (0.6.7):
 * `youtubePlayerErrorAction` (core) decide pular ou parar, mas a mensagem
 * dele vem em português — aqui a mensagem vem do dicionário, pelo código
 * do erro e pelo tipo (playlist/vídeo).
 */
function ytErrorKey(code: number, kind: 'playlist' | 'video', skip: boolean): string {
  if (code === 100) return skip ? 'radio.youtube.error.notFoundSkip' : 'radio.youtube.error.notFoundStop'
  if (code === 101 || code === 150) return skip ? 'radio.youtube.error.embedSkip' : 'radio.youtube.error.embedStop'
  if (code === 153) return 'radio.youtube.error.153'
  if (code === 5) return 'radio.youtube.error.5'
  if (code === 2) return 'radio.youtube.error.2'
  return 'radio.youtube.error.unknown'
}

export function RadioBar({ onOpenSection }: { onOpenSection: (section: OpenSection) => void }) {
  const t = useT()
  const locale = useLocale((s) => s.locale)
  const player = useRadioPlayer()
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const iframeRef = useRef<HTMLIFrameElement | null>(null)
  const [audioMissing, setAudioMissing] = useState(false)
  const [audioError, setAudioError] = useState<string | null>(null)
  /** Nonce do último comando do YouTube já enviado (não reenvia à toa). */
  const lastSentNonce = useRef(0)

  // Volume e lista de faixas guardados no banco, carregados na abertura.
  useEffect(() => {
    let cancelled = false
    safeCall(t('radio.loadError'), () => window.atlas.radio.state())
      .then((s) => {
        if (cancelled) return
        useRadioPlayer.getState().setTracks(s.tracks)
        useRadioPlayer.getState().setVolume(s.volume)
        useRadioPlayer.getState().hydratePlaybackPrefs({ shuffle: s.shuffle, repeat: s.repeat })
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [])

  // Áudio local: troca de faixa (só troca a fonte e limpa os erros).
  useEffect(() => {
    const audio = audioRef.current
    if (!audio) return
    if (player.source !== 'local' || !player.track) return
    setAudioMissing(false)
    setAudioError(null)
    const src = `atlas-audio://${player.track.id}`
    if (audio.getAttribute('src') !== src) {
      audio.src = src
      audio.load()
    }
  }, [player.source, player.track])

  // Áudio local: tocar/pausar — o erro do `play()` aparece na barra em
  // vez de ser engolido (0.6.2).
  useEffect(() => {
    const audio = audioRef.current
    if (!audio) return
    if (player.source !== 'local') {
      audio.pause()
      return
    }
    if (player.playing) {
      void audio.play().catch((err: unknown) => {
        setAudioError(err instanceof Error ? err.message : t('radio.audio.playError'))
      })
    } else {
      audio.pause()
    }
    // `player.track` nas dependências (0.6.12): trocar de faixa com o
    // player já tocando troca a fonte e dá `load()` no efeito acima —
    // sem chamar `play()` de novo a faixa nova ficava pausada no começo
    // (a sonda pegou: "Próxima" com aleatório caía numa faixa parada).
  }, [player.playing, player.source, player.track])

  useEffect(() => {
    const audio = audioRef.current
    if (audio) audio.volume = player.volume
  }, [player.volume])

  const postToYouTube = (message: unknown) => {
    iframeRef.current?.contentWindow?.postMessage(
      typeof message === 'string' ? message : JSON.stringify(message),
      'https://www.youtube-nocookie.com',
    )
  }

  // Aperto de mão da API do YouTube (0.6.2): sem o `listening` o player
  // nunca emite `onReady` nem `onStateChange` — o app ficava surdo.
  const sendListening = () => {
    postToYouTube({ event: 'listening' })
  }

  // Pede o título do vídeo que está tocando agora (0.6.5): o player
  // responde com `infoDelivery` trazendo `videoData.title` — é assim
  // que a barra sabe qual música está tocando, em vez de mostrar o
  // nome da playlist o tempo todo.
  const requestVideoData = () => {
    postToYouTube({ event: 'command', func: 'getVideoData', args: [] })
  }
  // só vão quando o player respondeu `onReady` — comando mandado antes
  // disso é descartado pelo player. O `nonce` garante que cada comando
  // vai uma vez só (antes o efeito reenviava a cada mudança de volume).
  useEffect(() => {
    const cmd = player.ytCommand
    if (!cmd || player.source !== 'youtube' || !player.ytReady) return
    if (lastSentNonce.current === cmd.nonce) return
    lastSentNonce.current = cmd.nonce
    const func =
      cmd.command === 'play'
        ? 'playVideo'
        : cmd.command === 'pause'
          ? 'pauseVideo'
          : cmd.command === 'next'
            ? 'nextVideo'
            : cmd.command === 'prev'
              ? 'previousVideo'
              : cmd.command === 'playAt'
                ? 'playVideoAt'
                : cmd.command === 'shuffle'
                  ? 'setShuffle'
                  : cmd.command === 'loop'
                    ? 'setLoop'
                    : 'setVolume'
    const args =
      cmd.command === 'setVolume'
        ? [Math.round(player.volume * 100)]
        : cmd.command === 'playAt' || cmd.command === 'shuffle' || cmd.command === 'loop'
          ? [cmd.value]
          : []
    postToYouTube({ event: 'command', func, args })
    // Trocar de faixa pelo clique na lista (0.6.12): pede o título novo
    // quando o vídeo começar (o `onStateChange` também pede).
    if (cmd.command === 'playAt' || cmd.command === 'next' || cmd.command === 'prev') requestVideoData()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [player.ytCommand, player.ytReady, player.source])

  // Pular na música (0.6.12): a barra de progresso da aba Rádio pede
  // pela store e quem executa é aqui, onde moram o `<audio>` e o iframe.
  const lastSeekNonce = useRef(0)
  useEffect(() => {
    const req = player.seekRequest
    if (!req || lastSeekNonce.current === req.nonce) return
    lastSeekNonce.current = req.nonce
    if (player.source === 'local' && audioRef.current) {
      audioRef.current.currentTime = req.seconds
      if (player.playing) void audioRef.current.play().catch(() => undefined)
    } else if (player.source === 'youtube' && player.ytReady) {
      postToYouTube({ event: 'command', func: 'seekTo', args: [req.seconds, true] })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [player.seekRequest, player.source, player.ytReady])

  // Volume do YouTube: efeito próprio, sem passar pelo sino de comandos.
  useEffect(() => {
    if (player.source !== 'youtube' || !player.ytReady) return
    postToYouTube({ event: 'command', func: 'setVolume', args: [Math.round(player.volume * 100)] })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [player.volume, player.ytReady, player.source])

  // Progresso e lista da playlist (0.6.12): pergunta ao player de meio
  // em meio segundo onde ele está — as respostas voltam como
  // `infoDelivery` e alimentam a barra de progresso e a lista de
  // músicas da aba Rádio. Repetir UMA no YouTube também mora aqui:
  // perto do fim da faixa, volta ao começo antes de o player avançar
  // sozinho para a próxima (o `setLoop` repete a playlist inteira, que
  // é o repetir TUDO).
  useEffect(() => {
    if (player.source !== 'youtube' || !player.ytReady) return
    const timer = window.setInterval(() => {
      const s = useRadioPlayer.getState()
      if (s.source !== 'youtube' || !s.ytReady) return
      postToYouTube({ event: 'command', func: 'getCurrentTime', args: [] })
      postToYouTube({ event: 'command', func: 'getDuration', args: [] })
      postToYouTube({ event: 'command', func: 'getPlaylistIndex', args: [] })
      if (s.ytPlaylistIds.length === 0) postToYouTube({ event: 'command', func: 'getPlaylist', args: [] })
      const { currentTime, duration } = s.position
      if (s.repeat === 'one' && s.playing && duration > 2 && currentTime > 1 && duration - currentTime <= 0.8) {
        s.seekTo(0)
      }
    }, 500)
    return () => window.clearInterval(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [player.source, player.ytReady])

  // Se o player do YouTube não responder em 12 s (sem internet, erro de
  // certificado/rede), mostra o erro em vez de fingir que está tocando.
  useEffect(() => {
    if (player.source !== 'youtube') return
    const timer = window.setTimeout(() => {
      const s = useRadioPlayer.getState()
      if (s.source === 'youtube' && !s.ytReady) {
        s.setYtLoading(false)
        s.setYtError(t('radio.youtube.loadTimeout'))
      }
    }, 12000)
    return () => window.clearTimeout(timer)
  }, [player.source, player.youtubeUrl])

  // Estado do YouTube de volta (pronto, tocando/pausado, terminou, erro),
  // via mensagem do iframe — só aceita mensagem da origem do player.
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== 'https://www.youtube-nocookie.com') return
      let data: { event?: string; info?: number | Record<string, unknown> }
      try {
        data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data
      } catch {
        return
      }
      const s = useRadioPlayer.getState()
      if (s.source !== 'youtube') return
      if (data.event === 'onReady') {
        s.setYtReady(true)
        s.setYtLoading(false)
        s.setYtError(null)
        postToYouTube({ event: 'command', func: 'setVolume', args: [Math.round(s.volume * 100)] })
        // Aleatório e repetir guardados valem desde o começo (0.6.12):
        // repetir tudo é o loop do player; repetir uma é tratado no fim
        // da faixa, então o loop fica desligado nesse modo.
        postToYouTube({ event: 'command', func: 'setShuffle', args: [s.shuffle] })
        postToYouTube({ event: 'command', func: 'setLoop', args: [s.repeat === 'all'] })
        // Lista de músicas da playlist (0.6.12): os ids vêm do player;
        // os títulos a aba busca no main (oEmbed com cache).
        postToYouTube({ event: 'command', func: 'getPlaylist', args: [] })
        postToYouTube({ event: 'command', func: 'getPlaylistIndex', args: [] })
        // Sem comando pendente, o pedido era tocar: manda o play de
        // verdade (não depende só do `autoplay=1` da URL). Comando
        // pendente que não é pausa (aleatório ligado antes de carregar,
        // por exemplo) também não pode segurar o play.
        if (!s.ytCommand || s.ytCommand.command !== 'pause') postToYouTube({ event: 'command', func: 'playVideo', args: [] })
        // E pergunta o estado real do player (0.6.3): com o `autoplay=1`
        // da URL, o vídeo pode começar a tocar antes de o aperto de mão
        // `listening` chegar — aí o `onStateChange = 1` já passou e a
        // barra ficaria em "Pausado" com o vídeo tocando. A resposta vem
        // como `infoDelivery` (abaixo) e acerta a barra. Junto, pede o
        // título do vídeo que está tocando (0.6.5).
        postToYouTube({ event: 'command', func: 'getPlayerState', args: [] })
        requestVideoData()
        return
      }
      if (data.event === 'onError' && typeof data.info === 'number') {
        s.setYtLoading(false)
        s.setPlaying(false)
        // Erro do player (0.6.3): erro de UM vídeo só (não encontrado,
        // privado, incorporação desativada) pula para o próximo sozinho
        // numa playlist; erro do player todo (153: sem identificação do
        // app; 5: falha do player) não adianta pular — para e explica,
        // com o botão "Assistir no YouTube". Depois de vários pulos
        // seguidos, para também, para não atravessar a playlist inteira.
        const kind = s.youtube?.kind ?? 'video'
        const decision = youtubePlayerErrorAction(data.info, kind, locale)
        if (decision.action === 'skip' && s.ytSkips < YOUTUBE_MAX_AUTO_SKIPS) {
          s.setYtSkips(s.ytSkips + 1)
          s.setYtNotice(t(ytErrorKey(data.info, kind, true), { code: data.info }))
          // O título do vídeo com erro não pode ficar na barra enquanto
          // o próximo carrega (0.6.5): limpa e volta o nome da playlist
          // como provisório, até o título do próximo chegar.
          s.setYtVideoTitle(null)
          s.sendYouTubeCommand('next')
        } else if (decision.action === 'skip') {
          s.setYtNotice(null)
          s.setYtError(t('radio.youtube.tooManySkips'))
          s.setYtWatchUrl(s.youtube ? youtubeWatchUrl(s.youtube) : null)
        } else {
          s.setYtNotice(null)
          s.setYtError(t(ytErrorKey(data.info, kind, false), { code: data.info }))
          s.setYtWatchUrl(s.youtube ? youtubeWatchUrl(s.youtube) : null)
        }
        return
      }
      if (data.event === 'infoDelivery' && data.info && typeof data.info === 'object') {
        // Título do vídeo que está tocando (0.6.5): a resposta ao
        // `getVideoData` traz `videoData.title` — é ele que a barra
        // mostra, e não mais o nome da playlist. Progresso, lista de
        // ids e índice da playlist (0.6.12) vêm na mesma mensagem.
        const info = extractYouTubePlayerInfo(data.info)
        if (info.title) s.setYtVideoTitle(info.title)
        if (info.playlist) s.setYtPlaylist(info.playlist, info.playlistIndex)
        else if (info.playlistIndex !== undefined) s.setYtPlaylistIndex(info.playlistIndex)
        if (info.videoId && info.videoId !== s.ytCurrentVideoId) {
          // Faixa nova: o progresso recomeça (a duração nova chega na
          // próxima resposta, se não veio nesta).
          s.setYtCurrentVideoId(info.videoId)
          s.setPosition({ currentTime: info.currentTime ?? 0, duration: info.duration ?? 0 })
        } else {
          if (info.currentTime !== undefined) s.setPosition({ currentTime: info.currentTime })
          if (info.duration !== undefined) s.setPosition({ duration: info.duration })
        }
        // Resposta ao `getPlayerState` (0.6.3): o estado real do player,
        // para a barra não ficar em "Pausado" quando o vídeo já está
        // tocando (o `onStateChange = 1` pode ter passado antes do
        // aperto de mão `listening`).
        const state = (data.info as Record<string, unknown>).playerState
        if (typeof state === 'number') {
          if (state === 1) {
            s.setPlaying(true)
            s.setYtLoading(false)
            s.setYtError(null)
            s.setYtSkips(0)
            s.setYtNotice(null)
            s.setYtWatchUrl(null)
            // Um vídeo começou a tocar — garante o título dele (0.6.5):
            // se a playlist avançou sozinha ou pelo botão "Próxima", o
            // título anterior não pode ficar.
            requestVideoData()
          } else if (state === 2) {
            s.setPlaying(false)
            s.setYtLoading(false)
          } else if (state === 3) {
            s.setYtLoading(true)
          }
        }
        return
      }
      if (data.event !== 'onStateChange' || typeof data.info !== 'number') return
      if (data.info === 1) {
        s.setPlaying(true)
        s.setYtLoading(false)
        s.setYtError(null)
        // Tocou de verdade: zera os pulos e o aviso (0.6.3).
        s.setYtSkips(0)
        s.setYtNotice(null)
        s.setYtWatchUrl(null)
        // E pede o título do vídeo que começou (0.6.5): é aqui que a
        // barra troca de música quando a playlist avança — sozinha, pelo
        // botão "Próxima" ou pulando um vídeo com erro.
        requestVideoData()
      } else if (data.info === 2) {
        s.setPlaying(false)
        s.setYtLoading(false)
      } else if (data.info === 3) {
        s.setYtLoading(true)
      } else if (data.info === 0) {
        // Fim da faixa (0.6.12): repetir UMA volta ao começo da mesma
        // faixa (na playlist, pelo índice — o player pode já ter
        // avançado); vídeo único sem repetir para, como antes. No meio
        // da playlist o avanço é do próprio player.
        if (s.repeat === 'one') {
          if (s.youtube?.kind === 'playlist' && s.ytPlaylistIndex !== null) s.playYoutubeAt(s.ytPlaylistIndex)
          else {
            s.seekTo(0)
            s.sendYouTubeCommand('play')
          }
        } else if (s.youtube?.kind === 'video') {
          s.setPlaying(false)
        }
      }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [])

  if (!player.active) return null

  // Título da barra (0.6.5): o título do vídeo que está tocando agora
  // ganha do nome da playlist — o nome da playlist só aparece como
  // provisório, enquanto o título real ainda não chegou. Música local
  // mostra o nome da faixa atual (troca em avançar/voltar).
  const title =
    player.source === 'youtube'
      ? player.ytVideoTitle?.trim() ||
        player.youtubeName?.trim() ||
        t(player.youtube?.kind === 'video' ? 'radio.youtube.fallbackVideo' : 'radio.youtube.fallbackPlaylist')
      : (player.track?.name ?? t('nav.radio'))
  const subtitle = audioMissing
    ? t('radio.bar.fileMissingNext')
    : audioError
      ? t('radio.bar.playFailed', { error: audioError })
      : player.ytError
        ? player.ytError
        : player.ytNotice
          ? player.ytNotice
          : player.source === 'youtube'
            ? player.ytLoading
              ? t('radio.bar.loadingYoutube')
              : player.playing
                ? t('radio.bar.playingYoutube')
                : t('radio.bar.pausedYoutube')
            : t('radio.bar.localMusic')

  // "Assistir no YouTube" (0.6.3): abre a playlist/vídeo no navegador
  // quando o player não toca dentro do Atlas. Tenta o IPC (só YouTube é
  // aceito) e, se não abrir, cai para o `window.open` (que o main também
  // manda para fora do app) — sem estourar erro na tela.
  const openYoutube = async () => {
    if (!player.ytWatchUrl) return
    try {
      const result = await window.atlas.app.openExternal(player.ytWatchUrl)
      if (!result.ok || !result.data) window.open(player.ytWatchUrl, '_blank', 'noopener')
    } catch {
      window.open(player.ytWatchUrl, '_blank', 'noopener')
    }
  }

  return (
    <div className="flex min-w-0 shrink-0 items-center gap-2" role="region" aria-label={t('radio.bar.playerAria')}>
      {/* O <audio> vive sempre montado: desmontar cortaria o som ao trocar de seção. */}
      <audio
        ref={audioRef}
        onEnded={() => useRadioPlayer.getState().next(true)}
        onLoadedMetadata={(e) => useRadioPlayer.getState().setPosition({ duration: e.currentTarget.duration || 0 })}
        onTimeUpdate={(e) => useRadioPlayer.getState().setPosition({ currentTime: e.currentTarget.currentTime })}
        onError={() => {
          if (player.source === 'local' && player.track) setAudioMissing(true)
        }}
      />
      {player.source === 'youtube' && player.youtube && (
        <iframe
          key={player.youtubeUrl ?? 'youtube'}
          ref={iframeRef}
          title={t('radio.bar.youtubePlayer')}
          src={`${youtubeEmbedUrl(player.youtube)}&autoplay=1`}
          width={96}
          height={54}
          allow="autoplay; encrypted-media; picture-in-picture"
          allowFullScreen
          className="shrink-0 rounded"
          onLoad={() => {
            // O `listening` vai ao carregar e, se o player demorar, vai
            // de novo 1 s depois — sem ele o player fica mudo.
            sendListening()
            window.setTimeout(() => {
              if (!useRadioPlayer.getState().ytReady) sendListening()
            }, 1000)
          }}
        />
      )}
      <div className="w-56 min-w-0 shrink">
        <p className="truncate text-sm font-medium">{title}</p>
        <p className={`truncate text-xs ${audioMissing || audioError || player.ytError ? 'text-danger' : 'text-muted'}`}>{subtitle}</p>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <button className="btn btn-ghost btn-sm" onClick={() => player.prev()} aria-label={t('radio.bar.prev')}>
          ⏮
        </button>
        <button className="btn btn-ghost btn-sm" onClick={() => player.toggle()} aria-label={player.playing ? t('radio.bar.pause') : t('radio.bar.play')}>
          {player.playing ? '⏸' : '▶'}
        </button>
        <button className="btn btn-ghost btn-sm" onClick={() => player.next()} aria-label={t('radio.bar.next')}>
          ⏭
        </button>
      </div>
      <label className="flex shrink-0 items-center gap-2 text-xs text-muted">
        {t('radio.bar.volumeShort')}
        <input
          type="range"
          min={0}
          max={100}
          value={Math.round(player.volume * 100)}
          onChange={(e) => player.setVolume(Number(e.target.value) / 100)}
          aria-label={t('radio.bar.volume')}
          className="w-20"
        />
      </label>
      <button className="btn btn-ghost btn-sm shrink-0" onClick={() => onOpenSection('radio')}>
        {t('radio.bar.openRadio')}
      </button>
      {player.ytWatchUrl && (
        <button className="btn btn-ghost btn-sm shrink-0" onClick={() => void openYoutube()}>
          {t('radio.bar.watchYoutube')}
        </button>
      )}
      <button className="btn btn-ghost btn-sm shrink-0" onClick={() => player.stop()} aria-label={t('radio.bar.stop')}>
        ✕
      </button>
    </div>
  )
}
