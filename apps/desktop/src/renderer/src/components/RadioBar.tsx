import { useEffect, useRef, useState } from 'react'
import { youtubeEmbedUrl } from '@atlas/core/browser'
import { safeCall } from '../lib/safeApi'
import { useRadioPlayer } from '../store/radio'
import type { NavSection } from './IconNav'

/**
 * A barra do Rádio (0.6.1): fica fixa no rodapé do app, fora de qualquer
 * tela, para a música continuar enquanto o usuário usa o Atlas — trocar
 * de seção não para o som.
 *
 * - Música do PC: um `<audio>` apontando para `atlas-audio://<id>` (o
 *   protocolo do main só serve arquivos da tabela do Rádio).
 * - YouTube: o iframe embutido fica visível em tamanho pequeno — o
 *   player do YouTube pausa se o iframe some da tela, então ele fica
 *   aqui, na barra. Os controles mandam comandos por `postMessage` e o
 *   estado (tocando/pausado) volta por mensagem do iframe.
 */
export function RadioBar({ onOpenSection }: { onOpenSection: (section: NavSection) => void }) {
  const player = useRadioPlayer()
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const iframeRef = useRef<HTMLIFrameElement | null>(null)
  const [audioMissing, setAudioMissing] = useState(false)

  // Volume e lista de faixas guardados no banco, carregados na abertura.
  useEffect(() => {
    let cancelled = false
    safeCall('Não foi possível carregar o Rádio', () => window.atlas.radio.state())
      .then((s) => {
        if (cancelled) return
        useRadioPlayer.getState().setTracks(s.tracks)
        useRadioPlayer.getState().setVolume(s.volume)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [])

  // Áudio local: troca de faixa, tocar/pausar e volume.
  useEffect(() => {
    const audio = audioRef.current
    if (!audio) return
    if (player.source !== 'local' || !player.track) return
    setAudioMissing(false)
    const src = `atlas-audio://${player.track.id}`
    if (audio.getAttribute('src') !== src) {
      audio.src = src
      audio.load()
    }
    if (player.playing) {
      void audio.play().catch(() => undefined)
    }
  }, [player.source, player.track, player.playing])

  useEffect(() => {
    const audio = audioRef.current
    if (!audio) return
    if (player.source !== 'local') {
      audio.pause()
      return
    }
    if (player.playing) {
      void audio.play().catch(() => undefined)
    } else {
      audio.pause()
    }
  }, [player.playing, player.source])

  useEffect(() => {
    const audio = audioRef.current
    if (audio) audio.volume = player.volume
  }, [player.volume])

  // Comandos para o iframe do YouTube (tocar, pausar, próxima, anterior,
  // volume): cada comando novo no store vira um postMessage.
  useEffect(() => {
    const frame = iframeRef.current
    const cmd = player.ytCommand
    if (!frame || !cmd || player.source !== 'youtube') return
    const func =
      cmd.command === 'play'
        ? 'playVideo'
        : cmd.command === 'pause'
          ? 'pauseVideo'
          : cmd.command === 'next'
            ? 'nextVideo'
            : cmd.command === 'prev'
              ? 'previousVideo'
              : 'setVolume'
    const args = cmd.command === 'setVolume' ? [Math.round(player.volume * 100)] : []
    frame.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args }), 'https://www.youtube-nocookie.com')
  }, [player.ytCommand, player.source, player.volume])

  // Estado do YouTube de volta (tocando/pausado/terminou), via mensagem
  // do iframe — só aceita mensagem da origem do player embutido.
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== 'https://www.youtube-nocookie.com') return
      let data: { event?: string; info?: number }
      try {
        data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data
      } catch {
        return
      }
      if (data.event !== 'onStateChange' || typeof data.info !== 'number') return
      const s = useRadioPlayer.getState()
      if (s.source !== 'youtube') return
      if (data.info === 1) s.setPlaying(true)
      else if (data.info === 2) s.setPlaying(false)
      else if (data.info === 0 && s.youtube?.kind === 'video') s.setPlaying(false)
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [])

  if (!player.active) return null

  const title = player.source === 'youtube' ? `YouTube — ${player.youtube?.kind === 'playlist' ? 'playlist' : 'vídeo'}` : (player.track?.name ?? 'Rádio')

  return (
    <div className="flex shrink-0 items-center gap-3 border-t border-line bg-raised px-4 py-2" role="region" aria-label="Player do Rádio">
      {/* O <audio> vive sempre montado: desmontar cortaria o som ao trocar de seção. */}
      <audio
        ref={audioRef}
        onEnded={() => useRadioPlayer.getState().next()}
        onError={() => {
          if (player.source === 'local' && player.track) setAudioMissing(true)
        }}
      />
      {player.source === 'youtube' && player.youtube && (
        <iframe
          ref={iframeRef}
          title="Player do YouTube"
          src={`${youtubeEmbedUrl(player.youtube)}&autoplay=1`}
          width={160}
          height={90}
          allow="autoplay; encrypted-media; picture-in-picture"
          allowFullScreen
          className="shrink-0 rounded"
        />
      )}
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{title}</p>
        {audioMissing ? (
          <p className="truncate text-xs text-danger">
            Arquivo não encontrado no computador — movido ou apagado. Use “Próxima” para seguir.
          </p>
        ) : (
          <p className="truncate text-xs text-muted">{player.source === 'youtube' ? 'Tocando dentro do Atlas (precisa de internet)' : 'Música do seu PC'}</p>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <button className="btn btn-ghost btn-sm" onClick={() => player.prev()} aria-label="Anterior">
          ⏮
        </button>
        <button className="btn btn-ghost btn-sm" onClick={() => player.toggle()} aria-label={player.playing ? 'Pausar' : 'Tocar'}>
          {player.playing ? '⏸' : '▶'}
        </button>
        <button className="btn btn-ghost btn-sm" onClick={() => player.next()} aria-label="Próxima">
          ⏭
        </button>
      </div>
      <label className="flex shrink-0 items-center gap-2 text-xs text-muted">
        Vol.
        <input
          type="range"
          min={0}
          max={100}
          value={Math.round(player.volume * 100)}
          onChange={(e) => player.setVolume(Number(e.target.value) / 100)}
          aria-label="Volume do Rádio"
          className="w-20"
        />
      </label>
      <button className="btn btn-ghost btn-sm shrink-0" onClick={() => onOpenSection('radio')}>
        Abrir rádio
      </button>
      <button className="btn btn-ghost btn-sm shrink-0" onClick={() => player.stop()} aria-label="Parar o Rádio">
        ✕
      </button>
    </div>
  )
}
