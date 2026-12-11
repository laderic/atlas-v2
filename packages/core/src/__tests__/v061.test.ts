import Database from 'better-sqlite3'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { openDatabase } from '@atlas/core/db/connection'
import { LATEST_VERSION, currentVersion, ensure061Tables, runMigrations } from '@atlas/core/db/migrations'
import { SCHEMA_V1 } from '@atlas/core/db/schema'
import { getAppSetting, isTutorialSeen, markTutorialSeen, setAppSetting } from '@atlas/core/services/appSettings'
import { readTables, verifyBackupZip } from '@atlas/core/services/backup'
import { createBook, createChapter, updateChapter } from '@atlas/core/services/books'
import { DAILY_GOALS, computeCounts, getTodayGoal, listGoalHistory, localDateString, pickGoalIndex, previousDateString } from '@atlas/core/services/dailyGoals'
import { addRadioTrack, addYoutubePlaylist, getRadioState, listRadioTracks, listYoutubePlaylists, parseYouTubeUrl, radioTrackExists, removeRadioTrack, removeYoutubePlaylist, renameYoutubePlaylist, youtubeEmbedUrl } from '@atlas/core/services/radio'
import { createCard, createWorld, listCardTypes, updateCard } from '@atlas/core/services/store'

function openTestDb(): Database.Database {
  const db = new Database(':memory:')
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  runMigrations(db)
  return db
}

describe('migração v11 — metas diárias e Rádio (0.6.1)', () => {
  it('a versão mais recente é 11 e as tabelas novas existem', () => {
    const db = openTestDb()
    expect(LATEST_VERSION).toBe(15)
    expect(currentVersion(db)).toBe(15)
    const tables = (db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table'`).all() as { name: string }[]).map((r) => r.name)
    expect(tables).toContain('daily_goals')
    expect(tables).toContain('radio_tracks')
    db.close()
  })

  it('banco estilo v1 (user_version 10, só schema v1) ganha as tabelas na abertura', () => {
    const dir = mkdtempSync(join(tmpdir(), 'atlas-v061-'))
    const path = join(dir, 'atlas.db')
    const legacy = new Database(path)
    legacy.exec(SCHEMA_V1)
    legacy.pragma('user_version = 10')
    legacy.prepare(`INSERT INTO worlds (id, name, description, cover_media_id, theme, settings, created_at, updated_at) VALUES ('w1', 'Mundo Antigo', NULL, NULL, 'dark', '{}', 1, 1)`).run()
    legacy.close()
    const db = openDatabase(path)
    const tables = (db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table'`).all() as { name: string }[]).map((r) => r.name)
    expect(tables).toContain('daily_goals')
    expect(tables).toContain('radio_tracks')
    // E a meta do dia já funciona no banco antigo.
    const today = getTodayGoal(db)
    expect(today.goal).toBeDefined()
    expect(today.progress).toBe(0)
    db.close()
  })

  it('ensure061Tables é idempotente', () => {
    const db = openTestDb()
    ensure061Tables(db)
    ensure061Tables(db)
    const rows = db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'daily_goals'`).all() as unknown[]
    expect(rows).toHaveLength(1)
    db.close()
  })
})

describe('as 30 metas diárias', () => {
  it('são 30, com ids únicos, metas >= 1 e métricas conhecidas', () => {
    expect(DAILY_GOALS).toHaveLength(30)
    const ids = new Set(DAILY_GOALS.map((g) => g.id))
    expect(ids.size).toBe(30)
    const metrics = new Set(['cards', 'personagem', 'lugar', 'magia', 'criatura', 'words', 'pins', 'stamps', 'events', 'quests', 'questsDone', 'sessions', 'pinned', 'maps', 'tagsInUse', 'sheets', 'books', 'chapters', 'boards', 'boardNodes', 'boardEdges', 'media', 'worlds', 'covers', 'paths'])
    for (const g of DAILY_GOALS) {
      expect(g.target).toBeGreaterThanOrEqual(1)
      expect(metrics.has(g.metric)).toBe(true)
      expect(g.title.length).toBeGreaterThan(0)
      expect(g.section.length).toBeGreaterThan(0)
    }
  })

  it('o sorteio é determinístico pela data e nunca repete a meta de ontem', () => {
    expect(pickGoalIndex('2026-12-09')).toBe(pickGoalIndex('2026-12-09'))
    expect(pickGoalIndex('2026-12-09')).not.toBe(pickGoalIndex('2026-12-10'))
    // Força o caso em que o hash cairia no mesmo índice de ontem: anda um.
    const idx = pickGoalIndex('2026-12-09')
    expect(pickGoalIndex('2026-12-09', idx)).toBe((idx + 1) % 30)
    // Datas variadas caem em metas variadas (não é sempre a mesma).
    const picked = new Set(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10'].map((d) => pickGoalIndex(d)))
    expect(picked.size).toBeGreaterThan(1)
  })

  it('previousDateString volta um dia, inclusive virando o mês e o ano', () => {
    expect(previousDateString('2026-12-09')).toBe('2026-12-08')
    expect(previousDateString('2026-01-01')).toBe('2025-12-31')
    expect(previousDateString('2026-03-01')).toBe('2026-02-28')
    expect(localDateString(new Date(2026, 11, 9, 12, 0, 0))).toBe('2026-12-09')
  })
})

describe('progresso da meta do dia (baseline)', () => {
  it('o que já existia antes não conta; só o que nasce depois do baseline', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Aethoria' })
    createCard(db, { worldId: world.id, title: 'Card antigo' })
    // Primeira abertura do dia: baseline com 1 card.
    const first = getTodayGoal(db, '2026-12-09')
    expect(first.progress).toBe(0)
    expect(first.done).toBe(false)
    // Criar 1 card depois do baseline conta (qualquer meta de cards anda 1).
    createCard(db, { worldId: world.id, title: 'Card novo' })
    const second = getTodayGoal(db, '2026-12-09')
    expect(second.goal.id).toBe(first.goal.id)
    const counts = computeCounts(db)
    expect(counts.cards).toBe(2)
    // O progresso é a diferença entre agora e o baseline (2 - 1 = 1).
    expect(second.progress).toBe(first.goal.metric === 'cards' ? 1 : 0)
    db.close()
  })

  it('concluir a meta grava completed e o histórico mostra o dia', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Aethoria' })
    // Procura um dia cuja meta seja "crie 1 card" para forçar a conclusão.
    // A meta do dia depende da de ontem (nunca repete), então a procura
    // usa o próprio getTodayGoal — o sorteio isolado daria outro dia.
    let day = ''
    for (let d = 1; d <= 90; d++) {
      const candidate = new Date(2026, 0, d)
      const candidateStr = `${candidate.getFullYear()}-${String(candidate.getMonth() + 1).padStart(2, '0')}-${String(candidate.getDate()).padStart(2, '0')}`
      if (getTodayGoal(db, candidateStr).goal.id === 'criar-card-1') {
        day = candidateStr
        break
      }
    }
    expect(day).not.toBe('')
    const before = getTodayGoal(db, day)
    expect(before.goal.id).toBe('criar-card-1')
    expect(before.done).toBe(false)
    createCard(db, { worldId: world.id, title: 'Primeiro card do dia' })
    const after = getTodayGoal(db, day)
    expect(after.done).toBe(true)
    expect(after.progress).toBe(1)
    expect(after.completedAt).not.toBeNull()
    const history = listGoalHistory(db, day)
    // A procura pelos dias criou linhas de dias anteriores — o dia da
    // meta é o mais recente e aparece primeiro, como concluído.
    expect(history[0].date).toBe(day)
    expect(history[0].done).toBe(true)
    expect(history[0].goal.id).toBe('criar-card-1')
    db.close()
  })

  it('palavras escritas contam no progresso da meta de escrita', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Aethoria' })
    const book = createBook(db, world.id, { title: 'Crônicas' })
    const chapter = createChapter(db, book.id, { title: 'Capítulo 1' })
    // Baseline com 0 palavras; escreve 300.
    getTodayGoal(db, '2026-12-09')
    updateChapter(db, chapter.id, { content: 'palavra '.repeat(300).trim() })
    expect(computeCounts(db).words).toBe(300)
    db.close()
  })

  it('o dia seguinte tem baseline novo e meta diferente da de ontem', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Aethoria' })
    const day1 = getTodayGoal(db, '2026-12-09')
    createCard(db, { worldId: world.id, title: 'Card do dia 1' })
    const day2 = getTodayGoal(db, '2026-12-10')
    expect(day2.goal.id).not.toBe(day1.goal.id)
    // O card do dia 1 já existia no baseline do dia 2: progresso 0.
    expect(day2.progress).toBe(0)
    // Histórico com os dois dias, o mais recente primeiro.
    const history = listGoalHistory(db, '2026-12-10')
    expect(history.map((h) => h.date)).toEqual(['2026-12-10', '2026-12-09'])
    db.close()
  })

  it('contagens por tipo de card (Personagem, Lugar, Magia, Criatura)', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Aethoria' })
    const types = listCardTypes(db, world.id)
    const personagem = types.find((t) => t.name === 'Personagem')!
    const lugar = types.find((t) => t.name === 'Lugar')!
    createCard(db, { worldId: world.id, title: 'Heroína', typeId: personagem.id })
    createCard(db, { worldId: world.id, title: 'Vila', typeId: lugar.id })
    const counts = computeCounts(db)
    expect(counts.personagem).toBe(1)
    expect(counts.lugar).toBe(1)
    expect(counts.magia).toBe(0)
    expect(counts.cards).toBe(2)
    db.close()
  })

  it('fixar um card anda a meta de fixados', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Aethoria' })
    const card = createCard(db, { worldId: world.id, title: 'Importante' })
    getTodayGoal(db, '2026-12-09')
    updateCard(db, card.id, { pinned: true })
    expect(computeCounts(db).pinned).toBe(1)
    db.close()
  })
})

describe('Rádio — link do YouTube', () => {
  it('aceita playlist (watch, /playlist e music) e vídeo único (watch e youtu.be)', () => {
    expect(parseYouTubeUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf')).toEqual({ kind: 'playlist', listId: 'PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf' })
    expect(parseYouTubeUrl('https://www.youtube.com/playlist?list=PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf')).toEqual({ kind: 'playlist', listId: 'PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf' })
    expect(parseYouTubeUrl('https://music.youtube.com/playlist?list=PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf')).toEqual({ kind: 'playlist', listId: 'PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf' })
    expect(parseYouTubeUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toEqual({ kind: 'video', videoId: 'dQw4w9WgXcQ' })
    expect(parseYouTubeUrl('https://youtu.be/dQw4w9WgXcQ')).toEqual({ kind: 'video', videoId: 'dQw4w9WgXcQ' })
    // Vídeo com playlist junto: a playlist manda.
    expect(parseYouTubeUrl('https://youtu.be/dQw4w9WgXcQ?list=PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf')).toEqual({ kind: 'playlist', listId: 'PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf' })
  })

  it('recusa o que não é playlist nem vídeo do YouTube', () => {
    expect(parseYouTubeUrl('')).toBeNull()
    expect(parseYouTubeUrl('https://www.google.com/')).toBeNull()
    expect(parseYouTubeUrl('https://www.youtube.com/')).toBeNull()
    expect(parseYouTubeUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=curto')).toEqual({ kind: 'video', videoId: 'dQw4w9WgXcQ' })
    expect(parseYouTubeUrl('não é um link')).toBeNull()
    expect(parseYouTubeUrl('https://vimeo.com/123456')).toBeNull()
  })

  it('o embed usa youtube-nocookie com a API JS ligada', () => {
    expect(youtubeEmbedUrl({ kind: 'playlist', listId: 'PLabc1234567' })).toBe('https://www.youtube-nocookie.com/embed/videoseries?list=PLabc1234567&enablejsapi=1&rel=0')
    expect(youtubeEmbedUrl({ kind: 'video', videoId: 'dQw4w9WgXcQ' })).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?enablejsapi=1&rel=0')
  })

  it('guardar e limpar o link da playlist (0.6.1: lista com um item)', () => {
    const db = openTestDb()
    expect(listYoutubePlaylists(db)).toHaveLength(0)
    const saved = addYoutubePlaylist(db, 'https://www.youtube.com/playlist?list=PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf')
    expect(saved.parsed).toEqual({ kind: 'playlist', listId: 'PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf' })
    expect(listYoutubePlaylists(db)).toHaveLength(1)
    expect(listYoutubePlaylists(db)[0].url).toContain('list=PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf')
    expect(() => addYoutubePlaylist(db, 'https://www.google.com/')).toThrow('youtube-invalido')
    expect(() => addYoutubePlaylist(db, '  ')).toThrow('youtube-invalido')
    removeYoutubePlaylist(db, saved.id)
    expect(listYoutubePlaylists(db)).toHaveLength(0)
    db.close()
  })
})

describe('Rádio — músicas do PC', () => {
  it('adiciona, lista, não duplica o mesmo caminho e remove', () => {
    const db = openTestDb()
    const track = addRadioTrack(db, { name: 'Tema de Aethoria', path: '/home/usuario/musicas/tema.mp3' })
    expect(track.id).toBeTruthy()
    expect(listRadioTracks(db)).toHaveLength(1)
    // O mesmo caminho não entra duas vezes.
    expect(addRadioTrack(db, { name: 'Tema de Aethoria (2)', path: '/home/usuario/musicas/tema.mp3' }).id).toBe(track.id)
    expect(listRadioTracks(db)).toHaveLength(1)
    addRadioTrack(db, { name: 'Batalha', path: '/home/usuario/musicas/batalha.ogg' })
    expect(listRadioTracks(db)).toHaveLength(2)
    removeRadioTrack(db, track.id)
    expect(listRadioTracks(db).map((t) => t.name)).toEqual(['Batalha'])
    db.close()
  })

  it('o estado do rádio junta faixas, playlist e volume', () => {
    const db = openTestDb()
    addRadioTrack(db, { name: 'Tema', path: '/tmp/tema.mp3' })
    addYoutubePlaylist(db, 'https://youtu.be/dQw4w9WgXcQ')
    const state = getRadioState(db)
    expect(state.tracks).toHaveLength(1)
    expect(state.youtubePlaylists).toHaveLength(1)
    expect(state.youtubePlaylists[0].parsed).toEqual({ kind: 'video', videoId: 'dQw4w9WgXcQ' })
    expect(state.volume).toBe(0.8)
    expect(state.lastSource).toBeNull()
    db.close()
  })

  it('radioTrackExists diz se o arquivo ainda está no PC', () => {
    expect(radioTrackExists('/tmp/arquivo-que-nao-existe-061.mp3')).toBe(false)
    expect(radioTrackExists(__filename)).toBe(true)
  })
})

describe('configurações do app (meta)', () => {
  it('get/set de chave/valor e o tutorial visto', () => {
    const db = openTestDb()
    expect(isTutorialSeen(db)).toBe(false)
    expect(getAppSetting(db, 'tutorial.seen')).toBeNull()
    markTutorialSeen(db)
    expect(isTutorialSeen(db)).toBe(true)
    expect(getAppSetting(db, 'tutorial.seen')).toBe('1')
    setAppSetting(db, 'radio.volume', '0.5')
    expect(getAppSetting(db, 'radio.volume')).toBe('0.5')
    db.close()
  })
})

describe('backup leva as tabelas novas e aceita backups antigos', () => {
  it('readTables inclui daily_goals e radio_tracks', () => {
    const db = openTestDb()
    addRadioTrack(db, { name: 'Tema', path: '/tmp/tema.mp3' })
    getTodayGoal(db, '2026-12-09')
    const tables = readTables(db)
    expect(tables.daily_goals).toHaveLength(1)
    expect(tables.radio_tracks).toHaveLength(1)
    db.close()
  })

  it('um backup antigo (sem daily_goals nem radio_tracks) continua válido', () => {
    const manifest = {
      format: 'atlas-backup',
      version: 2,
      createdAt: 1,
      scope: 'full',
      tables: {
        meta: [], worlds: [], media: [], folders: [], card_types: [], cards: [], card_links: [], tags: [], maps: [], map_pins: [], map_stamps: [], map_terrain: [], map_terrain_grid: [], map_paths: [], boards: [], board_nodes: [], board_edges: [], world_calendars: [], timeline_events: [], timeline_events_v1: [], quests: [], quest_cards: [], sessions: [], books: [], chapters: [], chapter_revisions: [], card_sheets: [], character_sheets: [],
      },
    }
    // verifyBackupZip lê o arquivo: escreve o manifesto num ZIP de verdade.
    const dir = mkdtempSync(join(tmpdir(), 'atlas-v061-zip-'))
    const zipPath = join(dir, 'antigo.zip')
    const AdmZip = require('adm-zip') as typeof import('adm-zip')
    const zip = new AdmZip()
    zip.addFile('tables.json', Buffer.from(JSON.stringify(manifest), 'utf-8'))
    zip.writeZip(zipPath)
    expect(verifyBackupZip(zipPath).ok).toBe(true)
  })
})
