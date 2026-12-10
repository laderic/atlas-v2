import { useCallback, useEffect, useState } from 'react'
import type { RadioState, RadioTrack, YouTubeParsed } from '@atlas/core'
import { safeCall } from '../lib/safeApi'
import { useRadioPlayer } from '../store/radio'
import { LoadingState } from './LoadingState'

/**
 * Rádio (0.6.1): duas fontes, sem precisar deixar o YouTube aberto.
 *
 * a) Músicas próprias do PC — o botão abre o seletor de arquivos do
 * sistema (mp3 e outros formatos comuns); os caminhos ficam guardados no
 * banco e o player toca dentro do app. Se o arquivo sumir do PC, a faixa
 * aparece como indisponível em vez de travar o app.
 *
 * b) Playlist do YouTube — cola o link, o app guarda e toca a playlist
 * embutida dentro dele. Só o YouTube precisa de internet: sem internet,
 * a tela avisa em vez de mostrar uma tela vazia, e o resto do app
 * continua funcionando offline.
 *
 * Quem toca de verdade é a barra fixa no rodapé (`RadioBar`); esta tela
 * só gerencia a biblioteca e manda tocar.
 */
export function RadioView() {
  const [state, setState] = useState<RadioState | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [unavailable, setUnavailable] = useState<Set<string>>(new Set())
  const [ytInput, setYtInput] = useState('')
  const [ytError, setYtError] = useState<string | null>(null)
  const [online, setOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true))
  const [savingYt, setSavingYt] = useState(false)

  const player = useRadioPlayer()

  const load = useCallback(async () => {
    try {
      const data = await safeCall('Não foi possível carregar o Rádio', () => window.atlas.radio.state())
      setState(data)
      setError(null)
      setYtInput(data.youtubeUrl ?? '')
      // Confere quais arquivos ainda existem no PC, sem travar a tela.
      const missing = new Set<string>()
      await Promise.all(
        data.tracks.map(async (track) => {
          try {
            const check = await safeCall('Não foi possível verificar a faixa', () => window.atlas.radio.checkTrack(track.id))
            if (!check.exists) missing.add(track.id)
          } catch {
            missing.add(track.id)
          }
        }),
      )
      setUnavailable(missing)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }, [])

  useEffect(() => {
    void load()
    const onOnline = () => setOnline(true)
    const onOffline = () => setOnline(false)
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    return () => {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  }, [load])

  const addFiles = async () => {
    const result = await safeCall('Não foi possível adicionar as músicas', () => window.atlas.radio.pickFiles())
    if (result.cancelled) return
    if (result.added.length === 0) return
    await load()
  }

  const playTrack = (track: RadioTrack) => {
    if (!state) return
    player.setTracks(state.tracks)
    player.playLocal(track)
  }

  const removeTrack = async (track: RadioTrack) => {
    await safeCall('Não foi possível remover a música', () => window.atlas.radio.removeTrack(track.id))
    await load()
  }

  const saveYoutube = async () => {
    setYtError(null)
    const url = ytInput.trim()
    if (!url) {
      setSavingYt(true)
      try {
        await safeCall('Não foi possível limpar a playlist', () => window.atlas.radio.setYoutube(''))
        await load()
      } finally {
        setSavingYt(false)
      }
      return
    }
    setSavingYt(true)
    try {
      await safeCall('Não foi possível salvar a playlist', () => window.atlas.radio.setYoutube(url))
      await load()
    } catch (err) {
      setYtError(err instanceof Error ? err.message : String(err))
    } finally {
      setSavingYt(false)
    }
  }

  const playYoutube = () => {
    if (!state?.youtube || !state.youtubeUrl) return
    player.playYoutube(state.youtube, state.youtubeUrl)
  }

  if (error && !state) {
    return (
      <div className="flex min-h-0 flex-1 flex-col gap-4">
        <h2 className="font-serif text-2xl">Rádio</h2>
        <div className="rounded-lg bg-raised p-4">
          <p className="text-danger">Não foi possível carregar o Rádio: {error}</p>
          <button className="btn btn-primary btn-sm mt-3" onClick={() => void load()}>
            Tentar de novo
          </button>
        </div>
      </div>
    )
  }

  if (!state) {
    return (
      <div className="flex min-h-0 flex-1 flex-col gap-4">
        <h2 className="font-serif text-2xl">Rádio</h2>
        <LoadingState label="Carregando o Rádio…" lines={3} />
      </div>
    )
  }

  const youtube: YouTubeParsed | null = state.youtube
  const currentTrackId = player.source === 'local' ? player.track?.id : null

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-auto">
      <div>
        <h2 className="font-serif text-2xl">Rádio</h2>
        <p className="mt-1 text-sm text-muted">
          Ouça suas músicas ou uma playlist do YouTube sem sair do Atlas. Só o YouTube precisa de internet — o resto do app continua offline.
        </p>
      </div>

      <section className="card-surface flex flex-col gap-3 p-5" aria-label="Músicas do PC">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-serif text-lg">Músicas do PC</h3>
          <button className="btn btn-primary btn-sm" onClick={() => void addFiles()}>
            Adicionar músicas…
          </button>
        </div>
        <p className="text-sm text-muted">MP3, OGG, WAV, FLAC, M4A, AAC, Opus e WebM. Os arquivos ficam no seu computador — o Atlas só guarda o caminho deles.</p>
        {state.tracks.length === 0 ? (
          <p className="text-sm text-muted">Nenhuma música adicionada ainda. Use “Adicionar músicas…” para escolher arquivos de áudio do seu computador.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {state.tracks.map((track) => {
              const missing = unavailable.has(track.id)
              const isCurrent = currentTrackId === track.id
              return (
                <li key={track.id} className="flex items-center justify-between gap-3 rounded-lg bg-raised px-3 py-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">
                      {track.name}
                      {isCurrent && <span className="ml-2 text-accent">· tocando</span>}
                    </p>
                    {missing ? (
                      <p className="text-xs text-danger">Arquivo não encontrado no computador — movido ou apagado.</p>
                    ) : (
                      <p className="truncate text-xs text-muted">{track.path}</p>
                    )}
                  </div>
                  <div className="flex shrink-0 gap-2">
                    <button className="btn btn-ghost btn-sm" disabled={missing} onClick={() => playTrack(track)}>
                      Tocar
                    </button>
                    <button className="btn btn-ghost btn-sm" onClick={() => void removeTrack(track)}>
                      Remover
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <section className="card-surface flex flex-col gap-3 p-5" aria-label="Playlist do YouTube">
        <h3 className="font-serif text-lg">Playlist do YouTube</h3>
        <p className="text-sm text-muted">
          Cole o link de uma playlist (ou de um vídeo) do YouTube e ouça dentro do Atlas, sem deixar o YouTube aberto. Precisa de internet — só
          o player do YouTube usa a rede.
        </p>
        {!online && (
          <div className="rounded-lg border border-line bg-raised p-3" role="alert">
            <p className="text-sm font-medium">Você está sem internet</p>
            <p className="mt-1 text-sm text-muted">
              O player do YouTube não funciona offline. Suas músicas do PC continuam tocando normalmente — o resto do app também.
            </p>
          </div>
        )}
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            className="input flex-1"
            value={ytInput}
            onChange={(e) => setYtInput(e.target.value)}
            placeholder="https://www.youtube.com/playlist?list=…"
            aria-label="Link da playlist do YouTube"
          />
          <button className="btn btn-primary btn-sm" onClick={() => void saveYoutube()} disabled={savingYt}>
            Salvar
          </button>
        </div>
        {ytError && <p className="text-sm text-danger">{ytError}</p>}
        {youtube && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-raised px-3 py-2">
            <p className="text-sm">
              {youtube.kind === 'playlist' ? 'Playlist salva' : 'Vídeo salvo'}
              <span className="text-muted"> · {youtube.kind === 'playlist' ? `lista ${youtube.listId}` : `vídeo ${youtube.videoId}`}</span>
            </p>
            <button className="btn btn-ghost btn-sm" disabled={!online} onClick={playYoutube}>
              Tocar no Rádio
            </button>
          </div>
        )}
      </section>
    </div>
  )
}
