import { describe, expect, it } from 'vitest'
import {
  YOUTUBE_MAX_AUTO_SKIPS,
  isSafeYouTubeExternalUrl,
  youtubeEmbedUrl,
  youtubePlayerErrorAction,
  youtubeWatchUrl,
} from '@atlas/core/services/youtube'

/**
 * 0.6.3 — erro 153 do YouTube: o player exige identificação do embedder
 * pelo `Referer` (o app é `file://` e não mandava nenhum), e vídeo com
 * erro pula sozinho numa playlist em vez de travar a barra.
 */
describe('0.6.3 — erro 153 do YouTube', () => {
  it('youtubeWatchUrl monta o link de assistir (playlist e vídeo)', () => {
    expect(youtubeWatchUrl({ kind: 'playlist', listId: 'PLlaN88a7y2_plecYoJxvRFTLHVbIVAOoc' })).toBe(
      'https://www.youtube.com/playlist?list=PLlaN88a7y2_plecYoJxvRFTLHVbIVAOoc',
    )
    expect(youtubeWatchUrl({ kind: 'video', videoId: 'dQw4w9WgXcQ' })).toBe('https://www.youtube.com/watch?v=dQw4w9WgXcQ')
  })

  it('isSafeYouTubeExternalUrl só aceita link https do YouTube', () => {
    expect(isSafeYouTubeExternalUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe(true)
    expect(isSafeYouTubeExternalUrl('https://www.youtube.com/playlist?list=PLlaN88a7y2_plecYoJxvRFTLHVbIVAOoc')).toBe(true)
    expect(isSafeYouTubeExternalUrl('https://music.youtube.com/playlist?list=PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf')).toBe(true)
    expect(isSafeYouTubeExternalUrl('https://youtu.be/dQw4w9WgXcQ')).toBe(true)
    expect(isSafeYouTubeExternalUrl('https://www.google.com/')).toBe(false)
    expect(isSafeYouTubeExternalUrl('https://youtube.com.evil.com/watch?v=dQw4w9WgXcQ')).toBe(false)
    expect(isSafeYouTubeExternalUrl('http://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe(false)
    expect(isSafeYouTubeExternalUrl('javascript:alert(1)')).toBe(false)
    expect(isSafeYouTubeExternalUrl('')).toBe(false)
    expect(isSafeYouTubeExternalUrl('não é um link')).toBe(false)
  })

  it('erro 100 (não encontrado/privado): pula na playlist, para no vídeo único', () => {
    const skip = youtubePlayerErrorAction(100, 'playlist')
    expect(skip.action).toBe('skip')
    if (skip.action === 'skip') expect(skip.notice).toContain('pulando para o próximo')
    const stop = youtubePlayerErrorAction(100, 'video')
    expect(stop.action).toBe('stop')
    if (stop.action === 'stop') expect(stop.message).toContain('privado')
  })

  it('erros 101 e 150 (incorporação desativada): pulam na playlist, param no vídeo único', () => {
    for (const code of [101, 150]) {
      expect(youtubePlayerErrorAction(code, 'playlist').action).toBe('skip')
      const stop = youtubePlayerErrorAction(code, 'video')
      expect(stop.action).toBe('stop')
      if (stop.action === 'stop') expect(stop.message).toContain('não pode ser tocado dentro do Atlas')
    }
  })

  it('erro 153 (sem identificação do app): nunca pula — é erro do player todo', () => {
    for (const kind of ['playlist', 'video'] as const) {
      const action = youtubePlayerErrorAction(153, kind)
      expect(action.action).toBe('stop')
      if (action.action === 'stop') expect(action.message).toContain('153')
    }
  })

  it('outros erros (2, 5, desconhecido): param com mensagem em português', () => {
    expect(youtubePlayerErrorAction(5, 'playlist').action).toBe('stop')
    expect(youtubePlayerErrorAction(2, 'video').action).toBe('stop')
    const unknown = youtubePlayerErrorAction(999, 'playlist')
    expect(unknown.action).toBe('stop')
    if (unknown.action === 'stop') expect(unknown.message).toContain('999')
  })

  it('o limite de pulos seguidos é 5', () => {
    expect(YOUTUBE_MAX_AUTO_SKIPS).toBe(5)
  })

  it('o embed continua youtube-nocookie com a API JS ligada', () => {
    expect(youtubeEmbedUrl({ kind: 'playlist', listId: 'PLlaN88a7y2_plecYoJxvRFTLHVbIVAOoc' })).toBe(
      'https://www.youtube-nocookie.com/embed/videoseries?list=PLlaN88a7y2_plecYoJxvRFTLHVbIVAOoc&enablejsapi=1&rel=0',
    )
    expect(youtubeEmbedUrl({ kind: 'video', videoId: 'dQw4w9WgXcQ' })).toBe(
      'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?enablejsapi=1&rel=0',
    )
  })
})
