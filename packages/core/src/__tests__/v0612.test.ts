import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { runMigrations } from '@atlas/core/db/migrations'
import {
  cacheYouTubeTitles,
  fetchYouTubeVideoTitles,
  getCachedYouTubeTitles,
  getRadioPlaybackPrefs,
  getRadioState,
  setRadioPlaybackPrefs,
  type FetchImpl,
} from '@atlas/core/services/radio'
import { advanceQueue, buildQueueOrder, formatRadioTime, nextRepeatMode, previousQueue, queuePositionOf } from '@atlas/core/services/radioQueue'
import { extractYouTubePlayerInfo, parseYouTubeOEmbedTitle, youtubeOEmbedUrl } from '@atlas/core/services/youtube'
import { dictFor } from '@atlas/core/locales'

/**
 * 0.6.12 — player de verdade na aba Rádio: lista de músicas, aleatório,
 * repetir (tudo/uma), próxima/anterior, progresso e volume. Aqui entra o
 * que dá para testar sem player: a fila local, a persistência de
 * aleatório/repetir, o cache de títulos do oEmbed e a leitura das
 * mensagens do player do YouTube.
 */

function openTestDb(): Database.Database {
  const db = new Database(':memory:')
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  runMigrations(db)
  return db
}

describe('0.6.12 — fila local do Rádio', () => {
  it('sem aleatório, a ordem é a da tela', () => {
    expect(buildQueueOrder(4, 2, false)).toEqual([0, 1, 2, 3])
    expect(buildQueueOrder(0, 0, false)).toEqual([])
  })

  it('com aleatório, a faixa atual fica na frente e o resto embaralha sem repetir', () => {
    // rng fixo: Fisher–Yates determinístico.
    const order = buildQueueOrder(5, 2, true, () => 0)
    expect(order[0]).toBe(2)
    expect([...order].sort()).toEqual([0, 1, 2, 3, 4])
    expect(queuePositionOf(order, 2)).toBe(0)
  })

  it('próxima avança na ordem (inclusive na ordem aleatória)', () => {
    const order = [2, 4, 0, 1, 3]
    expect(advanceQueue(order, 0, 'off', false)).toEqual({ kind: 'track', index: 4, position: 1 })
    expect(advanceQueue(order, 1, 'off', true)).toEqual({ kind: 'track', index: 0, position: 2 })
  })

  it('repetir uma só vale no fim natural — o botão Próxima avança', () => {
    const order = [0, 1, 2]
    expect(advanceQueue(order, 1, 'one', true)).toEqual({ kind: 'restart', index: 1, position: 1 })
    expect(advanceQueue(order, 1, 'one', false)).toEqual({ kind: 'track', index: 2, position: 2 })
  })

  it('no fim da fila: repetir tudo volta, sem repetir o fim natural para e o botão dá a volta', () => {
    const order = [0, 1, 2]
    expect(advanceQueue(order, 2, 'all', true)).toEqual({ kind: 'track', index: 0, position: 0 })
    expect(advanceQueue(order, 2, 'off', true)).toEqual({ kind: 'stop' })
    expect(advanceQueue(order, 2, 'off', false)).toEqual({ kind: 'track', index: 0, position: 0 })
    expect(advanceQueue([], 0, 'all', true)).toEqual({ kind: 'stop' })
  })

  it('anterior volta na ordem e dá a volta no começo', () => {
    const order = [2, 4, 0]
    expect(previousQueue(order, 1)).toEqual({ index: 2, position: 0 })
    expect(previousQueue(order, 0)).toEqual({ index: 0, position: 2 })
    expect(previousQueue([], 0)).toBeNull()
  })

  it('o botão de repetir gira desligado → tudo → uma → desligado', () => {
    expect(nextRepeatMode('off')).toBe('all')
    expect(nextRepeatMode('all')).toBe('one')
    expect(nextRepeatMode('one')).toBe('off')
  })

  it('tempo da barra de progresso formatado', () => {
    expect(formatRadioTime(0)).toBe('0:00')
    expect(formatRadioTime(65)).toBe('1:05')
    expect(formatRadioTime(3725)).toBe('1:02:05')
    expect(formatRadioTime(Number.NaN)).toBe('0:00')
  })
})

describe('0.6.12 — aleatório e repetir persistem', () => {
  it('padrão desligado; grava e relê; entra no estado do Rádio', () => {
    const db = openTestDb()
    expect(getRadioPlaybackPrefs(db)).toEqual({ shuffle: false, repeat: 'off' })
    setRadioPlaybackPrefs(db, { shuffle: true, repeat: 'one' })
    expect(getRadioPlaybackPrefs(db)).toEqual({ shuffle: true, repeat: 'one' })
    const state = getRadioState(db)
    expect(state.shuffle).toBe(true)
    expect(state.repeat).toBe('one')
  })

  it('valor estranho no banco cai no padrão em vez de quebrar', () => {
    const db = openTestDb()
    setRadioPlaybackPrefs(db, { shuffle: true, repeat: 'all' })
    db.prepare(`UPDATE meta SET value = 'banana' WHERE key = 'radio.repeat'`).run()
    expect(getRadioPlaybackPrefs(db)).toEqual({ shuffle: true, repeat: 'off' })
  })
})

describe('0.6.12 — títulos dos vídeos da playlist (oEmbed com cache)', () => {
  const idA = 'aaaaaaaaaaa'
  const idB = 'bbbbbbbbbbb'
  const idC = 'ccccccccccc'

  it('busca os que faltam, guarda no cache e não busca de novo', async () => {
    const db = openTestDb()
    const calls: string[] = []
    const fakeFetch: FetchImpl = async (input) => {
      calls.push(String(input))
      const id = decodeURIComponent(String(input)).includes(idA) ? idA : idB
      return new Response(JSON.stringify({ title: `Música ${id}` }), { status: 200, headers: { 'Content-Type': 'application/json' } })
    }
    const first = await fetchYouTubeVideoTitles(db, [idA, idB], fakeFetch)
    expect(first).toEqual({ [idA]: `Música ${idA}`, [idB]: `Música ${idB}` })
    expect(calls).toHaveLength(2)
    expect(getCachedYouTubeTitles(db)).toEqual({ [idA]: `Música ${idA}`, [idB]: `Música ${idB}` })

    const second = await fetchYouTubeVideoTitles(db, [idA, idB], fakeFetch)
    expect(second).toEqual(first)
    expect(calls).toHaveLength(2) // tudo do cache
  })

  it('falha de rede ou vídeo sem título volta null e não entra no cache', async () => {
    const db = openTestDb()
    const fakeFetch: FetchImpl = async () => new Response('nope', { status: 404 })
    const result = await fetchYouTubeVideoTitles(db, [idC], fakeFetch)
    expect(result).toEqual({ [idC]: null })
    expect(getCachedYouTubeTitles(db)).toEqual({})
  })

  it('id inválido é ignorado e duplicado entra uma vez só', async () => {
    const db = openTestDb()
    let calls = 0
    const fakeFetch: FetchImpl = async () => {
      calls++
      return new Response(JSON.stringify({ title: 'X' }), { status: 200 })
    }
    const result = await fetchYouTubeVideoTitles(db, ['curto', idA, idA, ''], fakeFetch)
    expect(Object.keys(result)).toEqual([idA])
    expect(calls).toBe(1)
  })

  it('o cache tem teto: o título mais antigo sai', () => {
    const db = openTestDb()
    const many: Record<string, string> = {}
    for (let i = 0; i < 510; i++) many[String(i).padStart(11, '0')] = `T${i}`
    cacheYouTubeTitles(db, many)
    const cached = getCachedYouTubeTitles(db)
    expect(Object.keys(cached)).toHaveLength(500)
    expect(cached[String(509).padStart(11, '0')]).toBe('T509')
    expect(cached[String(0).padStart(11, '0')]).toBeUndefined()
  })

  it('parse do oEmbed e URL só com id válido', () => {
    expect(parseYouTubeOEmbedTitle({ title: '  Nome   da música ' })).toBe('Nome da música')
    expect(parseYouTubeOEmbedTitle({ title: '' })).toBeNull()
    expect(parseYouTubeOEmbedTitle(null)).toBeNull()
    expect(youtubeOEmbedUrl(idA)).toContain('oembed')
    expect(youtubeOEmbedUrl('curto')).toBeNull()
  })
})

describe('0.6.12 — mensagens do player do YouTube', () => {
  it('lê progresso, lista de ids, índice e vídeo atual do infoDelivery', () => {
    const info = extractYouTubePlayerInfo({
      currentTime: 42.5,
      duration: 200,
      playlist: ['aaaaaaaaaaa', 'bbbbbbbbbbb', 'lixo'],
      playlistIndex: 1,
      videoData: { video_id: 'bbbbbbbbbbb', title: 'Música B' },
    })
    expect(info).toEqual({
      currentTime: 42.5,
      duration: 200,
      playlist: ['aaaaaaaaaaa', 'bbbbbbbbbbb'],
      playlistIndex: 1,
      videoId: 'bbbbbbbbbbb',
      title: 'Música B',
    })
  })

  it('mensagem parcial ou estranha não quebra nem inventa campo', () => {
    expect(extractYouTubePlayerInfo(null)).toEqual({})
    expect(extractYouTubePlayerInfo({ currentTime: 'x', duration: -1, playlist: 'não' })).toEqual({})
    expect(extractYouTubePlayerInfo({ currentTime: 3 })).toEqual({ currentTime: 3 })
  })
})

describe('0.6.12 — textos do player traduzidos', () => {
  it('as chaves novas existem em português e inglês', () => {
    const pt = dictFor('pt-BR')
    const en = dictFor('en')
    for (const key of [
      'radio.player.title',
      'radio.player.shuffle',
      'radio.player.repeatAll',
      'radio.player.repeatOne',
      'radio.player.progress',
      'radio.player.queueTitle',
      'radio.player.queueLoading',
    ] as const) {
      expect(pt[key], key).toBeTruthy()
      expect(en[key], key).toBeTruthy()
    }
  })
})
