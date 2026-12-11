import { describe, expect, it } from 'vitest'
import Database from 'better-sqlite3'
import { runMigrations } from '@atlas/core/db/migrations'
import { fetchYouTubeVideoTitles, type FetchImpl } from '@atlas/core/services/radio'
import { youTubeTitleBatches } from '@atlas/core/services/youtube'
import {
  classifyUpdateError,
  compareVersions,
  initialUpdateState,
  isNewerVersion,
  reduceUpdateState,
  type UpdateState,
} from '@atlas/core/services/updater'
import { dictFor } from '@atlas/core/locales'
import { advancePomodoro, initialPomodoroState, normalizePomodoroSettings } from '@atlas/core/services/pomodoro'

const pt = dictFor('pt-BR')
const en = dictFor('en')

/**
 * 0.6.13 — atualização dentro do app pelas Configurações (Releases do
 * GitHub, electron-updater no processo principal). Aqui entra o que dá
 * para testar sem rede nem app empacotado: a máquina de estados que a
 * tela desenha, a comparação de versões e a classificação do erro
 * para a mensagem simples no idioma escolhido.
 */

const idle = (): UpdateState => initialUpdateState('0.6.13', true)

describe('0.6.13 — estados da atualização', () => {
  it('nasce em repouso com a versão atual; sem suporte, nasce unsupported', () => {
    expect(idle()).toEqual({
      status: 'idle',
      currentVersion: '0.6.13',
      availableVersion: null,
      percent: null,
      error: null,
    })
    expect(initialUpdateState('0.6.13', false).status).toBe('unsupported')
    // Unsupported ignora qualquer evento (rodando do código-fonte).
    expect(reduceUpdateState(initialUpdateState('0.6.13', false), { type: 'check-started' }).status).toBe(
      'unsupported',
    )
  })

  it('verificar e já estar na mais nova', () => {
    const checking = reduceUpdateState(idle(), { type: 'check-started' })
    expect(checking.status).toBe('checking')
    const done = reduceUpdateState(checking, { type: 'no-update' })
    expect(done.status).toBe('up-to-date')
    expect(done.availableVersion).toBeNull()
  })

  it('versão nova: disponível → baixando com progresso → pronta para reiniciar', () => {
    let state = reduceUpdateState(idle(), { type: 'check-started' })
    state = reduceUpdateState(state, { type: 'update-available', version: '0.7.0' })
    expect(state).toMatchObject({ status: 'available', availableVersion: '0.7.0', percent: null })
    state = reduceUpdateState(state, { type: 'download-started' })
    expect(state).toMatchObject({ status: 'downloading', percent: 0 })
    state = reduceUpdateState(state, { type: 'download-progress', percent: 42.6 })
    expect(state.percent).toBe(43)
    state = reduceUpdateState(state, { type: 'download-progress', percent: 140 })
    expect(state.percent).toBe(100)
    state = reduceUpdateState(state, { type: 'downloaded', version: '0.7.0' })
    expect(state).toMatchObject({ status: 'downloaded', availableVersion: '0.7.0', percent: 100 })
  })

  it('nada baixa sem clique: progresso sem download em andamento é ignorado', () => {
    expect(reduceUpdateState(idle(), { type: 'download-progress', percent: 50 }).status).toBe('idle')
    expect(reduceUpdateState(idle(), { type: 'download-started' }).status).toBe('idle')
  })

  it('verificar de novo não desfaz download em andamento nem download pronto', () => {
    const downloading = reduceUpdateState(
      reduceUpdateState(idle(), { type: 'update-available', version: '0.7.0' }),
      { type: 'download-started' },
    )
    expect(reduceUpdateState(downloading, { type: 'check-started' })).toBe(downloading)
    expect(reduceUpdateState(downloading, { type: 'no-update' })).toBe(downloading)
    const downloaded = reduceUpdateState(downloading, { type: 'downloaded', version: '0.7.0' })
    expect(reduceUpdateState(downloaded, { type: 'check-started' })).toBe(downloaded)
    expect(reduceUpdateState(downloaded, { type: 'error', message: 'tarde demais' })).toBe(downloaded)
  })

  it('erro guarda a mensagem e mantém a versão encontrada para tentar baixar de novo', () => {
    let state = reduceUpdateState(idle(), { type: 'update-available', version: '0.7.0' })
    state = reduceUpdateState(state, { type: 'download-started' })
    state = reduceUpdateState(state, { type: 'error', message: 'net::ERR_INTERNET_DISCONNECTED' })
    expect(state).toMatchObject({ status: 'error', availableVersion: '0.7.0', percent: null })
    // Tentar de novo a partir do erro volta a baixar.
    state = reduceUpdateState(state, { type: 'download-started' })
    expect(state.status).toBe('downloading')
    expect(state.error).toBeNull()
  })

  it('erro na verificação limpa o progresso e permite verificar outra vez', () => {
    let state = reduceUpdateState(idle(), { type: 'check-started' })
    state = reduceUpdateState(state, { type: 'error', message: 'getaddrinfo ENOTFOUND github.com' })
    expect(state.status).toBe('error')
    state = reduceUpdateState(state, { type: 'check-started' })
    expect(state).toMatchObject({ status: 'checking', error: null })
  })
})

describe('0.6.13 — comparação de versões', () => {
  it('compara x.y.z numericamente, com ou sem o v da tag', () => {
    expect(compareVersions('0.6.13', '0.6.13')).toBe(0)
    expect(compareVersions('v0.6.13', '0.6.13')).toBe(0)
    expect(compareVersions('0.6.9', '0.6.13')).toBeLessThan(0)
    expect(compareVersions('0.7.0', '0.6.13')).toBeGreaterThan(0)
    expect(compareVersions('1.0.0', '0.9.9')).toBeGreaterThan(0)
  })

  it('pré-lançamento vale menos que a versão final', () => {
    expect(compareVersions('0.7.0-beta.1', '0.7.0')).toBeLessThan(0)
    expect(isNewerVersion('0.7.0', '0.6.13')).toBe(true)
    expect(isNewerVersion('0.6.10', '0.6.13')).toBe(false)
  })
})

describe('0.6.13 — mensagem simples do erro', () => {
  it('sem internet vira erro de rede', () => {
    expect(classifyUpdateError('net::ERR_INTERNET_DISCONNECTED')).toBe('network')
    expect(classifyUpdateError('getaddrinfo ENOTFOUND github.com')).toBe('network')
    expect(classifyUpdateError('connect ECONNREFUSED 140.82.121.4:443')).toBe('network')
  })

  it('Release/arquivo ausente vira não encontrado; o resto é genérico', () => {
    expect(classifyUpdateError('HttpError: 404 Not Found')).toBe('not-found')
    expect(classifyUpdateError('No published versions on GitHub')).toBe('not-found')
    expect(classifyUpdateError('checksum mismatch')).toBe('generic')
  })

  it('textos da seção Atualização existem nos dois idiomas', () => {
    const keys = [
      'settings.update.title',
      'settings.update.check',
      'settings.update.upToDate',
      'settings.update.available',
      'settings.update.downloading',
      'settings.update.restart',
      'settings.update.errorNetwork',
      'settings.update.toastAvailable',
    ]
    for (const key of keys) {
      expect(dictFor('pt-BR')[key], key).toBeTruthy()
      expect(dictFor('en')[key], key).toBeTruthy()
    }
  })
})

/**
 * Correção do Rádio na mesma 0.6.13 (reporte do laderic na 0.6.12):
 * playlist de 200 músicas mostrava só os ids — a tela buscava em lotes
 * de 200 e só atualizava no fim. Agora lotes pequenos progressivos,
 * poucos pedidos espaçados e retry quando o oEmbed limita (429).
 */
describe('0.6.13 — títulos da playlist grande (Rádio)', () => {
  it('lotes pequenos na ordem da playlist: os primeiros nomes vêm primeiro', () => {
    const ids = Array.from({ length: 200 }, (_, i) => `id${i}`)
    const batches = youTubeTitleBatches(ids)
    expect(batches).toHaveLength(10)
    expect(batches[0]).toHaveLength(20)
    expect(batches[0][0]).toBe('id0')
    expect(batches.flat()).toEqual(ids)
    expect(youTubeTitleBatches([], 20)).toEqual([])
    expect(youTubeTitleBatches(['a', 'b'], 0)).toEqual([['a', 'b']])
  })

  function openTestDb(): Database.Database {
    const db = new Database(':memory:')
    db.pragma('foreign_keys = ON')
    runMigrations(db)
    return db
  }

  const fakeResponse = (status: number, title?: string) =>
    ({
      ok: status >= 200 && status < 300,
      status,
      json: async () => (title ? { title } : {}),
    }) as Response

  it('429 (limite do oEmbed) ganha uma segunda tentativa e o título chega', async () => {
    const db = openTestDb()
    let calls = 0
    const fetchImpl: FetchImpl = async () => {
      calls++
      return calls === 1 ? fakeResponse(429) : fakeResponse(200, 'Nome da música')
    }
    const titles = await fetchYouTubeVideoTitles(db, ['dQw4w9WgXcQ'], fetchImpl)
    expect(titles['dQw4w9WgXcQ']).toBe('Nome da música')
    expect(calls).toBe(2)
  }, 15000)

  it('vídeo privado/apagado (404) não repete o pedido e volta null', async () => {
    const db = openTestDb()
    let calls = 0
    const fetchImpl: FetchImpl = async () => {
      calls++
      return fakeResponse(404)
    }
    const titles = await fetchYouTubeVideoTitles(db, ['dQw4w9WgXcQ'], fetchImpl)
    expect(titles['dQw4w9WgXcQ']).toBeNull()
    expect(calls).toBe(1)
  })

  it('título buscado entra no cache: a segunda chamada não pede de novo', async () => {
    const db = openTestDb()
    let calls = 0
    const fetchImpl: FetchImpl = async () => {
      calls++
      return fakeResponse(200, 'Do cache')
    }
    await fetchYouTubeVideoTitles(db, ['dQw4w9WgXcQ'], fetchImpl)
    const again = await fetchYouTubeVideoTitles(db, ['dQw4w9WgXcQ'], fetchImpl)
    expect(again['dQw4w9WgXcQ']).toBe('Do cache')
    expect(calls).toBe(1)
  })
})

describe('Aviso do Pomodoro (0.6.13)', () => {
  it('som de aviso ligado por padrão; só desliga quem desmarcou', () => {
    expect(normalizePomodoroSettings(null).sound).toBe(true)
    expect(normalizePomodoroSettings({ sound: false }).sound).toBe(false)
    expect(normalizePomodoroSettings({ sound: 'x' }).sound).toBe(true)
    expect(initialPomodoroState().settings.sound).toBe(true)
  })

  it('fim do foco marca finishedMode focus (aviso de pausa) e fim da pausa marca a pausa', () => {
    const now = 1_700_000_000_000
    const focus = { ...initialPomodoroState(), running: true, endsAt: now + 1000, secondsLeft: 1 }
    const toBreak = advancePomodoro(focus, now + 1000)
    expect(toBreak.mode).toBe('short')
    expect(toBreak.finishedMode).toBe('focus')
    const brk = { ...toBreak, endsAt: now + 2000, secondsLeft: 1 }
    const toFocus = advancePomodoro(brk, now + 2000)
    expect(toFocus.mode).toBe('focus')
    expect(toFocus.finishedMode).toBe('short')
  })

  it('textos do aviso existem em pt e en', () => {
    expect(pt['pomodoro.settings.sound']).toContain('Som')
    expect(en['pomodoro.settings.sound']).toContain('sound')
    expect(pt['pomodoro.alert.break']).toContain('pausa')
    expect(en['pomodoro.alert.focus']).toContain('focus')
  })
})
