import { useCallback, useEffect, useRef, useState } from 'react'
import type { RadioState, RadioTrack, YouTubePlaylist } from '@atlas/core'
import { formatRadioTime, youTubeTitleBatches } from '@atlas/core/browser'
import { safeCall } from '../lib/safeApi'
import { useT } from '../store/locale'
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
 * mini Pomodoro); esta tela gerencia a biblioteca e manda tocar.
 *
 * Player de verdade (0.6.12): o painel "Tocando agora" no topo da aba
 * tem lista de músicas (clicar toca), aleatório, repetir (tudo/uma),
 * próxima/anterior, barra de progresso arrastável e volume — nos dois
 * modos. O mini player do topo continua simples. Na playlist do
 * YouTube, os ids das faixas vêm do player e os títulos são buscados no
 * main (oEmbed, com cache no banco).
 */

/**
 * Painel do player na aba Rádio (0.6.12): controles completos e lista de
 * músicas da fonte ativa. Quem toca continua sendo o `RadioBar`; aqui só
 * se manda nele pela store.
 */
function RadioPlayerPanel({ tracks, unavailable }: { tracks: RadioTrack[]; unavailable: Set<string> }) {
  const t = useT()
  const player = useRadioPlayer()
  const [dragTime, setDragTime] = useState<number | null>(null)
  const [ytTitles, setYtTitles] = useState<Record<string, string | null>>({})
  const [titlesLoading, setTitlesLoading] = useState(false)
  const titlesRequestedFor = useRef<string>('')

  const ytIds = player.source === 'youtube' ? player.ytPlaylistIds : []
  const ytIdsKey = ytIds.join(',')
  const titlesLoaded = ytIds.filter((id) => ytTitles[id]).length

  // Títulos das faixas do YouTube (0.6.12, progressivo na 0.6.13): busca
  // no main (oEmbed com cache) em lotes pequenos, do começo da playlist,
  // e atualiza a lista a cada lote que volta — numa playlist de 200
  // músicas os primeiros nomes aparecem em segundos, em vez de esperar
  // os 200 terminarem (era o bug: a lista ficava só com os ids). O que
  // falhar (timeout, limite de pedidos do oEmbed) ganha passadas
  // seguintes com espera, em vez de ficar como id até reabrir o app.
  useEffect(() => {
    if (!ytIdsKey) return
    if (titlesRequestedFor.current === ytIdsKey) return
    titlesRequestedFor.current = ytIdsKey
    let cancelled = false
    const ids = ytIdsKey.split(',')
    const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
    void (async () => {
      setTitlesLoading(true)
      try {
        let pending = ids
        // Até 3 passadas: a primeira busca tudo; as seguintes só o que
        // faltou, com uma espera maior entre elas para o limite de
        // pedidos do oEmbed respirar.
        for (let pass = 0; pass < 3 && pending.length > 0; pass++) {
          if (pass > 0) await sleep(pass * 4000)
          const stillMissing: string[] = []
          for (const batch of youTubeTitleBatches(pending)) {
            if (cancelled) return
            try {
              const result = await window.atlas.radio.fetchYoutubeVideoTitles(batch)
              if (cancelled) return
              if (result.ok) {
                setYtTitles((prev) => ({ ...prev, ...result.data }))
                for (const id of batch) if (!result.data[id]) stillMissing.push(id)
              } else {
                stillMissing.push(...batch)
              }
            } catch {
              stillMissing.push(...batch)
            }
          }
          pending = stillMissing
        }
      } finally {
        if (!cancelled) setTitlesLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [ytIdsKey])

  if (!player.active) {
    return (
      <section className="card-surface flex flex-col gap-2 p-5" aria-label={t('radio.player.title')}>
        <h3 className="font-serif text-lg">{t('radio.player.title')}</h3>
        <p className="text-sm text-muted">{t('radio.player.empty')}</p>
      </section>
    )
  }

  const nowTitle =
    player.source === 'youtube'
      ? player.ytVideoTitle?.trim() || player.youtubeName?.trim() || t('radio.youtube.fallbackPlaylist')
      : (player.track?.name ?? t('nav.radio'))
  const duration = player.position.duration
  const shownTime = dragTime ?? player.position.currentTime
  const repeatLabel =
    player.repeat === 'all' ? t('radio.player.repeatAll') : player.repeat === 'one' ? t('radio.player.repeatOne') : t('radio.player.repeatOff')

  const localQueue =
    player.source === 'local'
      ? (player.queueOrder.length === tracks.length ? player.queueOrder : tracks.map((_, i) => i))
          .map((trackIdx, queuePos) => ({ track: tracks[trackIdx], queuePos }))
          .filter((item) => item.track)
      : []

  return (
    <section className="card-surface flex flex-col gap-3 p-5" aria-label={t('radio.player.title')}>
      <div className="min-w-0">
        <h3 className="font-serif text-lg">{t('radio.player.title')}</h3>
        <p className="truncate text-sm font-medium" title={nowTitle}>
          {nowTitle}
          {player.playing && <span className="ml-2 text-accent">{t('radio.nowPlaying')}</span>}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          className={`btn btn-sm ${player.shuffle ? 'bg-accent text-accent-ink' : 'btn-ghost'}`}
          aria-pressed={player.shuffle}
          aria-label={player.shuffle ? t('radio.player.shuffleOn') : t('radio.player.shuffleOff')}
          title={player.shuffle ? t('radio.player.shuffleOn') : t('radio.player.shuffleOff')}
          onClick={() => player.toggleShuffle()}
        >
          🔀 {t('radio.player.shuffle')}
        </button>
        <button className="btn btn-ghost btn-sm" aria-label={t('radio.bar.prev')} title={t('radio.bar.prev')} onClick={() => player.prev()}>
          ⏮
        </button>
        <button
          className="btn btn-primary btn-sm"
          aria-label={player.playing ? t('radio.bar.pause') : t('radio.bar.play')}
          onClick={() => player.toggle()}
        >
          {player.playing ? '⏸' : '▶'}
        </button>
        <button className="btn btn-ghost btn-sm" aria-label={t('radio.bar.next')} title={t('radio.bar.next')} onClick={() => player.next()}>
          ⏭
        </button>
        <button
          className={`btn btn-sm ${player.repeat !== 'off' ? 'bg-accent text-accent-ink' : 'btn-ghost'}`}
          aria-pressed={player.repeat !== 'off'}
          aria-label={repeatLabel}
          title={repeatLabel}
          onClick={() => player.cycleRepeat()}
        >
          {player.repeat === 'one' ? '🔂' : '🔁'} {repeatLabel}
        </button>
        <label className="ml-auto flex items-center gap-2 text-xs text-muted">
          {t('radio.player.volume')}
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(player.volume * 100)}
            onChange={(e) => player.setVolume(Number(e.target.value) / 100)}
            aria-label={t('radio.bar.volume')}
            className="w-28"
          />
        </label>
      </div>

      <div className="flex items-center gap-2 text-xs text-muted">
        <span className="w-10 text-right tabular-nums">{formatRadioTime(shownTime)}</span>
        <input
          type="range"
          min={0}
          max={Math.max(duration, 0)}
          step={0.1}
          value={Math.min(shownTime, Math.max(duration, 0))}
          disabled={duration <= 0}
          aria-label={t('radio.player.progress')}
          className="flex-1"
          onChange={(e) => setDragTime(Number(e.target.value))}
          onPointerUp={() => {
            if (dragTime !== null) player.seekTo(dragTime)
            setDragTime(null)
          }}
          onKeyUp={() => {
            if (dragTime !== null) player.seekTo(dragTime)
            setDragTime(null)
          }}
          onBlur={() => setDragTime(null)}
        />
        <span className="w-10 tabular-nums">{formatRadioTime(duration)}</span>
      </div>

      <div>
        <p className="text-sm font-medium">
          {t('radio.player.queueTitle')}
          {player.source === 'youtube' && ytIds.length > 0 && (
            <span className="ml-2 text-xs font-normal text-muted">{t('radio.player.queueCount', { count: ytIds.length })}</span>
          )}
          {player.source === 'youtube' && titlesLoading && ytIds.length > 0 && (
            <span className="ml-2 text-xs font-normal text-muted">
              {t('radio.player.titlesLoading', { loaded: titlesLoaded, count: ytIds.length })}
            </span>
          )}
          {player.source === 'local' && localQueue.length > 0 && (
            <span className="ml-2 text-xs font-normal text-muted">{t('radio.player.queueCount', { count: localQueue.length })}</span>
          )}
        </p>
        {player.source === 'local' ? (
          <ol className="mt-2 flex max-h-72 flex-col gap-1 overflow-auto">
            {localQueue.map(({ track, queuePos }) => {
              const isCurrent = player.track?.id === track.id
              const missing = unavailable.has(track.id)
              return (
                <li key={`${track.id}-${queuePos}`}>
                  <button
                    className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm ${isCurrent ? 'bg-accent/15 font-medium' : 'bg-raised'}`}
                    disabled={missing}
                    aria-label={t('radio.player.playTrack', { name: track.name })}
                    aria-current={isCurrent || undefined}
                    onClick={() => player.playLocalAtQueuePosition(queuePos)}
                  >
                    <span className="w-6 shrink-0 text-xs text-muted">{queuePos + 1}</span>
                    <span className="min-w-0 flex-1 truncate">{track.name}</span>
                    {isCurrent && <span className="shrink-0 text-accent">{player.playing ? '▶' : '⏸'}</span>}
                    {missing && <span className="shrink-0 text-xs text-danger">{t('radio.local.missing')}</span>}
                  </button>
                </li>
              )
            })}
          </ol>
        ) : ytIds.length === 0 ? (
          <p className="mt-2 text-sm text-muted">{player.ytLoading ? t('radio.player.queueLoading') : t('radio.player.queueEmpty')}</p>
        ) : (
          <ol className="mt-2 flex max-h-72 flex-col gap-1 overflow-auto">
            {ytIds.map((videoId, index) => {
              const isCurrent =
                player.ytPlaylistIndex !== null ? index === player.ytPlaylistIndex : videoId === player.ytCurrentVideoId
              const name = ytTitles[videoId] ?? (isCurrent ? player.ytVideoTitle : null) ?? videoId
              return (
                <li key={`${videoId}-${index}`}>
                  <button
                    className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm ${isCurrent ? 'bg-accent/15 font-medium' : 'bg-raised'}`}
                    aria-label={t('radio.player.playTrack', { name })}
                    aria-current={isCurrent || undefined}
                    onClick={() => player.playYoutubeAt(index)}
                  >
                    <span className="w-6 shrink-0 text-xs text-muted">{index + 1}</span>
                    <span className="min-w-0 flex-1 truncate">{name}</span>
                    {isCurrent && <span className="shrink-0 text-accent">{player.playing ? '▶' : '⏸'}</span>}
                  </button>
                </li>
              )
            })}
          </ol>
        )}
      </div>
    </section>
  )
}

export function RadioView() {
  const t = useT()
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
  const displayName = (item: YouTubePlaylist) =>
    item.name ?? t(item.parsed.kind === 'playlist' ? 'radio.youtube.displayPlaylist' : 'radio.youtube.displayVideo', { id: item.parsed.kind === 'playlist' ? item.parsed.listId : item.parsed.videoId })

  const load = useCallback(async () => {
    try {
      const data = await safeCall(t('radio.loadError'), () => window.atlas.radio.state())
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
            const check = await safeCall(t('radio.local.checkError'), () => window.atlas.radio.checkTrack(track.id))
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
    const result = await safeCall(t('radio.local.addError'), () => window.atlas.radio.pickFiles())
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
    await safeCall(t('radio.local.removeError'), () => window.atlas.radio.removeTrack(track.id))
    await load()
  }

  const addYoutube = async () => {
    setYtError(null)
    const url = ytInput.trim()
    if (!url) return
    setSavingYt(true)
    try {
      await safeCall(t('radio.youtube.saveError'), () => window.atlas.radio.addYoutube(url))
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
    await safeCall(t('radio.youtube.deleteError'), () => window.atlas.radio.removeYoutube(item.id))
    await load()
  }

  const submitRename = async (item: YouTubePlaylist) => {
    const name = renameDraft.trim()
    setRenamingId(null)
    if (!name || name === item.name) return
    await safeCall(t('radio.youtube.renameError'), () => window.atlas.radio.renameYoutube(item.id, name))
    await load()
  }

  const playYoutube = (item: YouTubePlaylist) => {
    player.playYoutube(item)
  }

  if (error && !state) {
    return (
      <div className="flex min-h-0 flex-1 flex-col gap-4">
        <h2 className="font-serif text-2xl">{t('nav.radio')}</h2>
        <div className="rounded-lg bg-raised p-4">
          <p className="text-danger">{t('radio.loadFailed', { error })}</p>
          <button className="btn btn-primary btn-sm mt-3" onClick={() => void load()}>
            {t('common.retry')}
          </button>
        </div>
      </div>
    )
  }

  if (!state) {
    return (
      <div className="flex min-h-0 flex-1 flex-col gap-4">
        <h2 className="font-serif text-2xl">{t('nav.radio')}</h2>
        <LoadingState label={t('radio.loading')} lines={3} />
      </div>
    )
  }

  const currentTrackId = player.source === 'local' ? player.track?.id : null
  const currentYoutubeUrl = player.source === 'youtube' ? player.youtubeUrl : null

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-auto">
      <div>
        <h2 className="font-serif text-2xl">{t('nav.radio')}</h2>
        <p className="mt-1 text-sm text-muted">{t('radio.intro')}</p>
      </div>

      <RadioPlayerPanel tracks={state.tracks} unavailable={unavailable} />

      <section className="card-surface flex flex-col gap-3 p-5" aria-label={t('radio.local.title')}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-serif text-lg">{t('radio.local.title')}</h3>
          <button className="btn btn-primary btn-sm" onClick={() => void addFiles()}>
            {t('radio.local.add')}
          </button>
        </div>
        <p className="text-sm text-muted">{t('radio.local.formats')}</p>
        {state.tracks.length === 0 ? (
          <p className="text-sm text-muted">{t('radio.local.empty')}</p>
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
                      {isCurrent && <span className="ml-2 text-accent">{t('radio.nowPlaying')}</span>}
                    </p>
                    {missing ? (
                      <p className="text-xs text-danger">{t('radio.local.missing')}</p>
                    ) : (
                      <p className="truncate text-xs text-muted">{track.path}</p>
                    )}
                  </div>
                  <div className="flex shrink-0 gap-2">
                    <button className="btn btn-ghost btn-sm" disabled={missing} onClick={() => playTrack(track)}>
                      {t('radio.play')}
                    </button>
                    <button className="btn btn-ghost btn-sm" onClick={() => void removeTrack(track)}>
                      {t('radio.remove')}
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <section className="card-surface flex flex-col gap-3 p-5" aria-label={t('radio.youtube.title')}>
        <h3 className="font-serif text-lg">{t('radio.youtube.title')}</h3>
        <p className="text-sm text-muted">{t('radio.youtube.intro')}</p>
        {!online && (
          <div className="rounded-lg border border-line bg-raised p-3" role="alert">
            <p className="text-sm font-medium">{t('radio.youtube.offlineTitle')}</p>
            <p className="mt-1 text-sm text-muted">
              {t('radio.youtube.offlineBody')}
            </p>
          </div>
        )}
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            className="input flex-1"
            value={ytInput}
            onChange={(e) => setYtInput(e.target.value)}
            placeholder="https://www.youtube.com/playlist?list=…"
            aria-label={t('radio.youtube.inputAria')}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void addYoutube()
            }}
          />
          <button className="btn btn-primary btn-sm" onClick={() => void addYoutube()} disabled={savingYt || !ytInput.trim()}>
            {savingYt ? t('radio.youtube.adding') : t('radio.youtube.add')}
          </button>
        </div>
        {ytError && <p className="text-sm text-danger">{ytError}</p>}
        {state.youtubePlaylists.length === 0 ? (
          <p className="text-sm text-muted">{t('radio.youtube.empty')}</p>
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
                          aria-label={t('radio.youtube.renameAria', { name: displayName(item) })}
                          onChange={(e) => setRenameDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') void submitRename(item)
                            if (e.key === 'Escape') setRenamingId(null)
                          }}
                        />
                        <button className="shrink-0 rounded bg-accent px-2 py-1 text-sm text-accent-ink" onClick={() => void submitRename(item)}>
                          {t('common.save')}
                        </button>
                        <button className="shrink-0 rounded border border-line px-2 py-1 text-sm" onClick={() => setRenamingId(null)} aria-label={t('common.cancel')}>
                          ×
                        </button>
                      </span>
                    ) : (
                      <p className="truncate text-sm font-medium">
                        {displayName(item)}
                        {isCurrent && <span className="ml-2 text-accent">{t('radio.nowPlaying')}</span>}
                      </p>
                    )}
                    <p className="truncate text-xs text-muted">
                      {item.parsed.kind === 'playlist' ? t('radio.youtube.kindPlaylist') : t('radio.youtube.kindVideo')} · {item.parsed.kind === 'playlist' ? item.parsed.listId : item.parsed.videoId}
                    </p>
                    {isCurrent && player.ytVideoTitle && (
                      <p className="truncate text-xs text-accent">{t('radio.youtube.nowPlaying', { title: player.ytVideoTitle })}</p>
                    )}
                  </div>
                  <div className="flex shrink-0 gap-2">
                    <button className="btn btn-ghost btn-sm" disabled={!online} onClick={() => playYoutube(item)}>
                      {t('radio.play')}
                    </button>
                    <button
                      className="btn btn-ghost btn-sm"
                      onClick={() => {
                        setRenamingId(item.id)
                        setRenameDraft(item.name ?? '')
                      }}
                    >
                      {t('radio.youtube.rename')}
                    </button>
                    {removingId === item.id ? (
                      <>
                        <button className="btn btn-danger btn-sm" onClick={() => void removeYoutube(item)}>
                          {t('radio.youtube.deleteConfirm')}
                        </button>
                        <button className="btn btn-ghost btn-sm" onClick={() => setRemovingId(null)}>
                          {t('common.cancel')}
                        </button>
                      </>
                    ) : (
                      <button className="btn btn-ghost btn-sm" onClick={() => void removeYoutube(item)}>
                        {t('radio.youtube.delete')}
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
