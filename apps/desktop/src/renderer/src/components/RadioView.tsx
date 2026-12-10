import { useCallback, useEffect, useState } from 'react'
import type { RadioState, RadioTrack, YouTubePlaylist } from '@atlas/core'
import { youtubeDisplayName } from '@atlas/core/browser'
import { safeCall } from '../lib/safeApi'
import { useRadioPlayer } from '../store/radio'
import { LoadingState } from './LoadingState'

/**
 * Rádio (0.6.1, lista de playlists na 0.6.2): duas fontes, sem precisar
 * deixar o YouTube aberto.
 *
 * a) Músicas próprias do PC — o botão abre o seletor de arquivos do
 * sistema (mp3 e outros formatos comuns); os caminhos ficam guardados no
 * banco e o player toca dentro do app. Se o arquivo sumir do PC, a faixa
 * aparece como indisponível em vez de travar o app.
 *
 * b) Playlists do YouTube — uma LISTA: cola o link, o app busca o nome
 * da playlist e guarda; dá para adicionar mais de uma, ver o nome de
 * cada uma, renomear e apagar qualquer uma. Trocar a playlist ativa
 * toca a escolhida. Só o YouTube precisa de internet: sem internet, a
 * tela avisa em vez de mostrar uma tela vazia, e o resto do app
 * continua funcionando offline.
 *
 * Quem toca de verdade é a barra no topo (`RadioBar`, no lado oposto ao
 * mini Pomodoro); esta tela só gerencia a biblioteca e manda tocar.
 */
export function RadioView() {
  const [state, setState] = useState<RadioState | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [unavailable, setUnavailable] = useState<Set<string>>(new Set())
  const [ytInput, setYtInput] = useState('')
  const [ytError, setYtError] = useState<string | null>(null)
  const [online, setOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true))
  const [savingYt, setSavingYt] = useState(false)
  const [removingId, setRemovingId] = useState<string | null>(null)
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameDraft, setRenameDraft] = useState('')

  const player = useRadioPlayer()

  const load = useCallback(async () => {
    try {
      const data = await safeCall('Não foi possível carregar o Rádio', () => window.atlas.radio.state())
      setState(data)
      setError(null)
      // Playlist migrada da 0.6.1 (ou adicionada sem internet) ainda sem
      // nome: busca o nome na página dela e guarda, sem travar a tela.
      for (const item of data.youtubePlaylists) {
        if (!item.name) {
          void window.atlas.radio
            .fetchYoutubeTitle(item.url)
            .then((result) => {
              if (result.ok && result.data) void window.atlas.radio.renameYoutube(item.id, result.data).then(() => void load())
            })
            .catch(() => undefined)
        }
      }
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

  const addYoutube = async () => {
    setYtError(null)
    const url = ytInput.trim()
    if (!url) return
    setSavingYt(true)
    try {
      await safeCall('Não foi possível salvar a playlist', () => window.atlas.radio.addYoutube(url))
      setYtInput('')
      await load()
    } catch (err) {
      setYtError(err instanceof Error ? err.message : String(err))
    } finally {
      setSavingYt(false)
    }
  }

  const removeYoutube = async (item: YouTubePlaylist) => {
    if (removingId !== item.id) {
      setRemovingId(item.id)
      return
    }
    setRemovingId(null)
    await safeCall('Não foi possível apagar a playlist', () => window.atlas.radio.removeYoutube(item.id))
    await load()
  }

  const submitRename = async (item: YouTubePlaylist) => {
    const name = renameDraft.trim()
    setRenamingId(null)
    if (!name || name === item.name) return
    await safeCall('Não foi possível renomear a playlist', () => window.atlas.radio.renameYoutube(item.id, name))
    await load()
  }

  const playYoutube = (item: YouTubePlaylist) => {
    player.playYoutube(item)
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

  const currentTrackId = player.source === 'local' ? player.track?.id : null
  const currentYoutubeUrl = player.source === 'youtube' ? player.youtubeUrl : null

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-auto">
      <div>
        <h2 className="font-serif text-2xl">Rádio</h2>
        <p className="mt-1 text-sm text-muted">
          Ouça suas músicas ou playlists do YouTube sem sair do Atlas. Só o YouTube precisa de internet — o resto do app continua offline.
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

      <section className="card-surface flex flex-col gap-3 p-5" aria-label="Playlists do YouTube">
        <h3 className="font-serif text-lg">Playlists do YouTube</h3>
        <p className="text-sm text-muted">
          Cole o link de uma playlist (ou de um vídeo) do YouTube e ouça dentro do Atlas, sem deixar o YouTube aberto. Dá para guardar várias —
          o app busca o nome de cada uma. Precisa de internet — só o player do YouTube usa a rede.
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
            onKeyDown={(e) => {
              if (e.key === 'Enter') void addYoutube()
            }}
          />
          <button className="btn btn-primary btn-sm" onClick={() => void addYoutube()} disabled={savingYt || !ytInput.trim()}>
            {savingYt ? 'Adicionando…' : 'Adicionar playlist'}
          </button>
        </div>
        {ytError && <p className="text-sm text-danger">{ytError}</p>}
        {state.youtubePlaylists.length === 0 ? (
          <p className="text-sm text-muted">Nenhuma playlist ainda. Cole o link acima para adicionar a primeira.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {state.youtubePlaylists.map((item) => {
              const isCurrent = currentYoutubeUrl === item.url
              const renaming = renamingId === item.id
              return (
                <li key={item.id} className="flex items-center justify-between gap-3 rounded-lg bg-raised px-3 py-2">
                  <div className="min-w-0 flex-1">
                    {renaming ? (
                      <span className="flex gap-1">
                        <input
                          className="min-w-0 flex-1 rounded bg-panel px-2 py-1 text-sm outline-none"
                          value={renameDraft}
                          autoFocus
                          aria-label={`Novo nome de ${item.name ?? youtubeDisplayName(item.parsed)}`}
                          onChange={(e) => setRenameDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') void submitRename(item)
                            if (e.key === 'Escape') setRenamingId(null)
                          }}
                        />
                        <button className="shrink-0 rounded bg-accent px-2 py-1 text-sm text-accent-ink" onClick={() => void submitRename(item)}>
                          Salvar
                        </button>
                        <button className="shrink-0 rounded border border-line px-2 py-1 text-sm" onClick={() => setRenamingId(null)}>
                          ×
                        </button>
                      </span>
                    ) : (
                      <p className="truncate text-sm font-medium">
                        {item.name ?? youtubeDisplayName(item.parsed)}
                        {isCurrent && <span className="ml-2 text-accent">· tocando</span>}
                      </p>
                    )}
                    <p className="truncate text-xs text-muted">
                      {item.parsed.kind === 'playlist' ? 'Playlist' : 'Vídeo'} · {item.parsed.kind === 'playlist' ? item.parsed.listId : item.parsed.videoId}
                    </p>
                    {isCurrent && player.ytVideoTitle && (
                      <p className="truncate text-xs text-accent">Tocando agora: {player.ytVideoTitle}</p>
                    )}
                  </div>
                  <div className="flex shrink-0 gap-2">
                    <button className="btn btn-ghost btn-sm" disabled={!online} onClick={() => playYoutube(item)}>
                      Tocar
                    </button>
                    <button
                      className="btn btn-ghost btn-sm"
                      onClick={() => {
                        setRenamingId(item.id)
                        setRenameDraft(item.name ?? '')
                      }}
                    >
                      Renomear
                    </button>
                    {removingId === item.id ? (
                      <>
                        <button className="btn btn-danger btn-sm" onClick={() => void removeYoutube(item)}>
                          Apagar mesmo
                        </button>
                        <button className="btn btn-ghost btn-sm" onClick={() => setRemovingId(null)}>
                          Cancelar
                        </button>
                      </>
                    ) : (
                      <button className="btn btn-ghost btn-sm" onClick={() => void removeYoutube(item)}>
                        Apagar
                      </button>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </div>
  )
}
