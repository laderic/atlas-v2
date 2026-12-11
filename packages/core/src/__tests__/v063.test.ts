import Database from 'better-sqlite3'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { openDatabase } from '@atlas/core/db/connection'
import { LATEST_VERSION, currentVersion, ensure062, runMigrations } from '@atlas/core/db/migrations'
import { SCHEMA_V1 } from '@atlas/core/db/schema'
import { setAppSetting } from '@atlas/core/services/appSettings'
import { createBook, createChapter, createRevision, listRevisions } from '@atlas/core/services/books'
import { createCardVersion, listCardVersions, snapshotOf } from '@atlas/core/services/cardVersions'
import { advancePomodoro, formatPomodoroTime, initialPomodoroState, normalizePomodoroSettings, pomodoroPeriodSeconds } from '@atlas/core/services/pomodoro'
import { addYoutubePlaylist, fetchYouTubePlaylistTitle, getRadioState, listYoutubePlaylists, removeYoutubePlaylist, renameYoutubePlaylist } from '@atlas/core/services/radio'
import { createCard, createWorld } from '@atlas/core/services/store'
import { docFromText } from '@atlas/core/services/content'
import { extractYouTubeTitle, youtubeDisplayName } from '@atlas/core/services/youtube'

function openTestDb(): Database.Database {
  const db = new Database(':memory:')
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  runMigrations(db)
  return db
}

describe('migração v14 — Rádio com lista e limite de 5 (0.6.2)', () => {
  it('a versão mais recente é 14', () => {
    const db = openTestDb()
    expect(LATEST_VERSION).toBe(17)
    expect(currentVersion(db)).toBe(17)
    db.close()
  })

  it('a playlist única antiga vira o primeiro item da lista, sem perder o link', () => {
    const db = openTestDb()
    setAppSetting(db, 'radio.youtubeUrl', 'https://www.youtube.com/playlist?list=PLlaN88a7y2_plecYoJxvRFTLHVbIVAOoc')
    ensure062(db)
    const list = listYoutubePlaylists(db)
    expect(list).toHaveLength(1)
    expect(list[0].url).toContain('list=PLlaN88a7y2_plecYoJxvRFTLHVbIVAOoc')
    expect(list[0].parsed).toEqual({ kind: 'playlist', listId: 'PLlaN88a7y2_plecYoJxvRFTLHVbIVAOoc' })
    expect(list[0].name).toBeNull()
    // A chave antiga sumiu e rodar de novo não duplica.
    expect(() => ensure062(db)).not.toThrow()
    expect(listYoutubePlaylists(db)).toHaveLength(1)
    db.close()
  })

  it('banco estilo v1 ganha a migração na abertura e apara o que já existe', () => {
    const dir = mkdtempSync(join(tmpdir(), 'atlas-v063-'))
    const path = join(dir, 'atlas.db')
    const legacy = new Database(path)
    legacy.exec(SCHEMA_V1)
    legacy.pragma('user_version = 10')
    legacy.prepare(`INSERT INTO worlds (id, name, description, cover_media_id, theme, settings, created_at, updated_at) VALUES ('w1', 'Mundo Antigo', NULL, NULL, 'dark', '{}', 1, 1)`).run()
    legacy.close()
    // Primeira abertura: cria as tabelas novas.
    const db = openDatabase(path)
    const world = { id: 'w1' }
    const card = createCard(db, { worldId: world.id, title: 'Vicente', content: docFromText('Era uma vez.') })
    for (let i = 0; i < 8; i++) createCardVersion(db, card.id, snapshotOf({ ...card, title: `V${i}` }), 1000 + i)
    const book = createBook(db, world.id, { title: 'Livro' })
    const chapter = createChapter(db, book.id, { title: 'Cap 1' })
    for (let i = 0; i < 8; i++) createRevision(db, chapter.id, `texto ${i} `.repeat(30), 1000 + i)
    setAppSetting(db, 'radio.youtubeUrl', 'https://youtu.be/dQw4w9WgXcQ')
    db.close()
    // Segunda abertura: a 0.6.2 apara e migra.
    const reopened = openDatabase(path)
    expect(listCardVersions(reopened, card.id)).toHaveLength(5)
    expect(listCardVersions(reopened, card.id)[0].title).toBe('V7')
    expect(listRevisions(reopened, chapter.id)).toHaveLength(5)
    const playlists = listYoutubePlaylists(reopened)
    expect(playlists).toHaveLength(1)
    expect(playlists[0].parsed).toEqual({ kind: 'video', videoId: 'dQw4w9WgXcQ' })
    reopened.close()
  })
})

describe('Rádio — lista de playlists do YouTube (0.6.2)', () => {
  it('adiciona várias, não duplica o mesmo link e remove qualquer uma', () => {
    const db = openTestDb()
    const a = addYoutubePlaylist(db, 'https://www.youtube.com/playlist?list=PLlaN88a7y2_plecYoJxvRFTLHVbIVAOoc')
    const b = addYoutubePlaylist(db, 'https://youtu.be/dQw4w9WgXcQ', 'Meu vídeo')
    expect(listYoutubePlaylists(db)).toHaveLength(2)
    expect(b.name).toBe('Meu vídeo')
    // O mesmo link não entra duas vezes (nem com outro nome).
    expect(addYoutubePlaylist(db, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'Outro nome').id).toBe(b.id)
    expect(listYoutubePlaylists(db)).toHaveLength(2)
    removeYoutubePlaylist(db, a.id)
    expect(listYoutubePlaylists(db).map((p) => p.id)).toEqual([b.id])
    db.close()
  })

  it('renomeia; nome vazio volta a mostrar o id', () => {
    const db = openTestDb()
    const item = addYoutubePlaylist(db, 'https://www.youtube.com/playlist?list=PLlaN88a7y2_plecYoJxvRFTLHVbIVAOoc')
    expect(renameYoutubePlaylist(db, item.id, '  Rick Astley  ')?.name).toBe('Rick Astley')
    expect(renameYoutubePlaylist(db, item.id, '   ')?.name).toBeNull()
    expect(renameYoutubePlaylist(db, 'inexistente', 'X')).toBeNull()
    db.close()
  })

  it('o estado do rádio traz a lista', () => {
    const db = openTestDb()
    addYoutubePlaylist(db, 'https://www.youtube.com/playlist?list=PLlaN88a7y2_plecYoJxvRFTLHVbIVAOoc')
    addYoutubePlaylist(db, 'https://youtu.be/dQw4w9WgXcQ')
    const state = getRadioState(db)
    expect(state.youtubePlaylists).toHaveLength(2)
    expect(state.youtubePlaylists[0].parsed.kind).toBe('playlist')
    db.close()
  })

  it('o título vem do <title> da página, sem o " - YouTube"', () => {
    expect(extractYouTubeTitle('<html><head><title>Rick Astley: Official Music Videos - YouTube</title></head></html>')).toBe(
      'Rick Astley: Official Music Videos',
    )
    expect(extractYouTubeTitle('<title>Lo-fi beats &amp; chill - YouTube</title>')).toBe('Lo-fi beats & chill')
    expect(extractYouTubeTitle('<title>  Músicas para escrever  - YouTube  </title>')).toBe('Músicas para escrever')
    expect(extractYouTubeTitle('<html><head></head><body>sem título</body></html>')).toBeNull()
    expect(extractYouTubeTitle('')).toBeNull()
  })

  it('o nome de exibição usa o id quando não há título', () => {
    expect(youtubeDisplayName({ kind: 'playlist', listId: 'PLabc1234567' })).toBe('Playlist PLabc1234567')
    expect(youtubeDisplayName({ kind: 'video', videoId: 'dQw4w9WgXcQ' })).toBe('Vídeo dQw4w9WgXcQ')
  })

  it('sem internet, buscar o título devolve null em vez de travar', async () => {
    const title = await fetchYouTubePlaylistTitle('https://127.0.0.1:9/playlist?list=PLabc1234567')
    expect(title).toBeNull()
  })

  it('aceita um fetch próprio (o main passa o net.fetch do Chromium)', async () => {
    // O fetch global do main não usa o proxy do sistema; o main passa o
    // net.fetch — a função tem que usar o fetch que recebe, não o global.
    const html = '<html><head><title>Trilha de escrita - YouTube</title></head></html>'
    const stub = (async () => ({ ok: true, text: async () => html }) as unknown as Response) as typeof fetch
    const title = await fetchYouTubePlaylistTitle('https://www.youtube.com/playlist?list=PLabc1234567', stub)
    expect(title).toBe('Trilha de escrita')
    const failing = (async () => {
      throw new Error('sem rota')
    }) as unknown as typeof fetch
    await expect(fetchYouTubePlaylistTitle('https://www.youtube.com/playlist?list=PLabc1234567', failing)).resolves.toBeNull()
  })
})

describe('revisões de capítulos — no máximo 5 (0.6.2)', () => {
  it('a 6ª revisão descarta a mais antiga', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Aethoria' })
    const book = createBook(db, world.id, { title: 'Livro' })
    const chapter = createChapter(db, book.id, { title: 'Cap 1' })
    for (let i = 0; i < 6; i++) createRevision(db, chapter.id, `revisão ${i} `.repeat(30), 1000 + i)
    const revisions = listRevisions(db, chapter.id)
    expect(revisions).toHaveLength(5)
    expect(revisions[0].content).toContain('revisão 5')
    expect(revisions[4].content).toContain('revisão 1')
    expect(revisions.map((r) => r.content)).not.toContain('revisão 0')
    db.close()
  })
})

describe('Pomodoro — o tempo anda fora da tela (0.6.2)', () => {
  it('o período tem os minutos configurados', () => {
    expect(pomodoroPeriodSeconds('focus', { focus: 25, short: 5, long: 15, cyclesBeforeLong: 4, sound: true })).toBe(1500)
    expect(pomodoroPeriodSeconds('short', { focus: 25, short: 5, long: 15, cyclesBeforeLong: 4, sound: true })).toBe(300)
  })

  it('parado, os segundos não andam', () => {
    const state = initialPomodoroState()
    expect(advancePomodoro(state, 1_700_000_000_000)).toEqual(state)
  })

  it('rodando, o fim do foco vira pausa curta e conta o ciclo', () => {
    const now = 1_700_000_000_000
    const state = { ...initialPomodoroState(), running: true, endsAt: now + 60_000, secondsLeft: 60 }
    const advanced = advancePomodoro(state, now + 60_000)
    expect(advanced.mode).toBe('short')
    expect(advanced.cycles).toBe(1)
    expect(advanced.finishedMode).toBe('focus')
    expect(advanced.secondsLeft).toBe(300)
    expect(advanced.running).toBe(true)
  })

  it('a cada 4 focos a pausa é longa', () => {
    const now = 1_700_000_000_000
    const state = { ...initialPomodoroState(), running: true, endsAt: now + 1000, secondsLeft: 1, cycles: 3 }
    const advanced = advancePomodoro(state, now + 1000)
    expect(advanced.mode).toBe('long')
    expect(advanced.cycles).toBe(4)
    expect(advanced.secondsLeft).toBe(900)
  })

  it('fechar e reabrir horas depois anda pelos períodos que passaram', () => {
    const now = 1_700_000_000_000
    // Foco de 25 min que terminou há 2h35: foco(25) + pausa(5) + foco(25)
    // + pausa(5) + foco(25) + pausa(5) + foco(25) + pausa(5) + foco(25)
    // = 155 min = 2h35. Depois disso estaria no foco seguinte.
    const state = { ...initialPomodoroState(), running: true, endsAt: now, secondsLeft: 0 }
    const advanced = advancePomodoro(state, now + 155 * 60_000)
    expect(advanced.mode).toBe('focus')
    expect(advanced.cycles).toBe(5)
    expect(advanced.running).toBe(true)
    expect(advanced.secondsLeft).toBeGreaterThan(0)
    expect(advanced.secondsLeft).toBeLessThanOrEqual(1500)
  })

  it('o formato é mm:ss', () => {
    expect(formatPomodoroTime(1500)).toBe('25:00')
    expect(formatPomodoroTime(61)).toBe('01:01')
    expect(formatPomodoroTime(0)).toBe('00:00')
  })

  it('configurações inválidas voltam ao padrão', () => {
    expect(normalizePomodoroSettings({ focus: 0, short: 999, long: 'x', cyclesBeforeLong: -2 })).toEqual({
      focus: 1,
      short: 60,
      long: 15,
      cyclesBeforeLong: 1,
      sound: true,
    })
    expect(normalizePomodoroSettings(null)).toEqual({ focus: 25, short: 5, long: 15, cyclesBeforeLong: 4, sound: true })
  })
})
