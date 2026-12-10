import { describe, expect, it } from 'vitest'
import { currentYouTubeTitle, extractYouTubeVideoDataTitle } from '@atlas/core/services/youtube'

/**
 * 0.6.5 — o título do Rádio acompanha a música que está tocando agora:
 * vem do próprio player (`getVideoData` → `videoData.title`) e troca
 * quando a playlist avança; o nome da playlist só aparece como
 * provisório, enquanto o título real ainda não chegou. E o mini player
 * do Rádio saiu de baixo e foi para o topo, no lado oposto ao Pomodoro.
 */
describe('0.6.5 — título do vídeo atual do YouTube', () => {
  it('extractYouTubeVideoDataTitle tira o título da resposta do player', () => {
    expect(
      extractYouTubeVideoDataTitle({
        videoData: { video_id: 'dQw4w9WgXcQ', author: 'Rick Astley', title: 'Rick Astley - Never Gonna Give You Up (Official Video)' },
      }),
    ).toBe('Rick Astley - Never Gonna Give You Up (Official Video)')
  })

  it('extractYouTubeVideoDataTitle devolve null sem título aproveitável', () => {
    expect(extractYouTubeVideoDataTitle(null)).toBe(null)
    expect(extractYouTubeVideoDataTitle(undefined)).toBe(null)
    expect(extractYouTubeVideoDataTitle('texto')).toBe(null)
    expect(extractYouTubeVideoDataTitle({})).toBe(null)
    expect(extractYouTubeVideoDataTitle({ videoData: null })).toBe(null)
    expect(extractYouTubeVideoDataTitle({ videoData: {} })).toBe(null)
    expect(extractYouTubeVideoDataTitle({ videoData: { title: 42 } })).toBe(null)
    expect(extractYouTubeVideoDataTitle({ videoData: { title: '' } })).toBe(null)
    expect(extractYouTubeVideoDataTitle({ videoData: { title: '   ' } })).toBe(null)
    // Resposta de outro comando (ex.: getPlayerState) não tem videoData.
    expect(extractYouTubeVideoDataTitle({ playerState: 1 })).toBe(null)
  })

  it('extractYouTubeVideoDataTitle limpa espaços do título', () => {
    expect(extractYouTubeVideoDataTitle({ videoData: { title: '  Música   legal  ' } })).toBe('Música legal')
  })

  it('currentYouTubeTitle: o título do vídeo ganha do nome da playlist', () => {
    expect(currentYouTubeTitle('Never Gonna Give You Up', 'Rick Astley: Official Music Videos', 'playlist')).toBe('Never Gonna Give You Up')
    expect(currentYouTubeTitle('Never Gonna Give You Up', 'Vídeo do YouTube', 'video')).toBe('Never Gonna Give You Up')
  })

  it('currentYouTubeTitle: sem título do vídeo, o nome da playlist é o provisório', () => {
    expect(currentYouTubeTitle(null, 'Rick Astley: Official Music Videos', 'playlist')).toBe('Rick Astley: Official Music Videos')
    expect(currentYouTubeTitle('', 'Minha playlist', 'playlist')).toBe('Minha playlist')
    expect(currentYouTubeTitle('   ', 'Minha playlist', 'playlist')).toBe('Minha playlist')
  })

  it('currentYouTubeTitle: sem nada, cai no genérico (nunca vazio)', () => {
    expect(currentYouTubeTitle(null, null, 'playlist')).toBe('Playlist do YouTube')
    expect(currentYouTubeTitle(null, null, 'video')).toBe('Vídeo do YouTube')
    expect(currentYouTubeTitle(null, '   ', 'video')).toBe('Vídeo do YouTube')
  })
})
