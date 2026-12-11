import { describe, expect, it } from 'vitest'
import {
  POMODORO_ALERT_RADIO_PAUSE_MS,
  planPomodoroRadioPause,
  shouldResumeRadioAfterPomodoroAlert,
} from '@atlas/core/services/pomodoro'
import { parseChangelog } from '@atlas/core/services/changelog'
import { dictFor } from '@atlas/core/locales'

/**
 * 0.6.14 — o sino do Pomodoro não fica por baixo da música: com o som
 * de aviso ligado e o Rádio tocando, a música pausa antes do sino e
 * retoma sozinha depois dele. Aqui entra a lógica pura da decisão
 * (quem executa é o `lib/pomodoroAlert.ts` do renderer, provado na
 * sonda empacotada com música local de verdade).
 */

describe('0.6.14 — pausar o Rádio durante o sino do Pomodoro', () => {
  it('som ligado e música tocando: pausa e retoma depois do sino', () => {
    const plan = planPomodoroRadioPause(true, true)
    expect(plan.pauseRadio).toBe(true)
    expect(plan.resumeAfterMs).toBe(POMODORO_ALERT_RADIO_PAUSE_MS)
    // Tempo suficiente para as duas notas do sino (0.6.14) soarem.
    expect(plan.resumeAfterMs).toBeGreaterThanOrEqual(2000)
    expect(plan.resumeAfterMs).toBeLessThanOrEqual(4000)
  })

  it('som desligado não pausa a música (não há sino para ouvir)', () => {
    expect(planPomodoroRadioPause(false, true)).toEqual({ pauseRadio: false, resumeAfterMs: 0 })
  })

  it('música já pausada não pausa de novo nem retoma sozinha', () => {
    expect(planPomodoroRadioPause(true, false)).toEqual({ pauseRadio: false, resumeAfterMs: 0 })
    expect(planPomodoroRadioPause(false, false)).toEqual({ pauseRadio: false, resumeAfterMs: 0 })
  })

  it('retoma só a mesma faixa que foi pausada', () => {
    expect(
      shouldResumeRadioAfterPomodoroAlert({
        pausedTrackKey: 'local:faixa-1',
        currentTrackKey: 'local:faixa-1',
      }),
    ).toBe(true)
    expect(
      shouldResumeRadioAfterPomodoroAlert({
        pausedTrackKey: 'youtube:https://www.youtube.com/playlist?list=PLx',
        currentTrackKey: 'youtube:https://www.youtube.com/playlist?list=PLx',
      }),
    ).toBe(true)
  })

  it('não retoma se nada foi pausado pelo aviso', () => {
    expect(
      shouldResumeRadioAfterPomodoroAlert({
        pausedTrackKey: null,
        currentTrackKey: 'local:faixa-1',
      }),
    ).toBe(false)
  })

  it('não retoma se o usuário trocou de música ou parou o Rádio durante o sino', () => {
    expect(
      shouldResumeRadioAfterPomodoroAlert({
        pausedTrackKey: 'local:faixa-1',
        currentTrackKey: 'local:faixa-2',
      }),
    ).toBe(false)
    expect(
      shouldResumeRadioAfterPomodoroAlert({
        pausedTrackKey: 'local:faixa-1',
        currentTrackKey: null,
      }),
    ).toBe(false)
  })

  it('retoma mesmo sem olhar a flag tocando (play explícito é inofensivo se já tocava)', () => {
    // No YouTube a flag "tocando" pode não voltar para pausado; a
    // retomada manda play explícito, então não depende dela.
    expect(
      shouldResumeRadioAfterPomodoroAlert({
        pausedTrackKey: 'local:faixa-1',
        currentTrackKey: 'local:faixa-1',
      }),
    ).toBe(true)
  })
})

describe('0.6.14 — Novidades nas Configurações (CHANGELOG embutido)', () => {
  const sample = [
    '# Changelog — Atlas (recomeço)',
    '',
    'Histórico de mudanças por versão.',
    '',
    '## 0.6.14 — Sino do Pomodoro pausa a música (2026-12-11)',
    '',
    '### Novo',
    '',
    '- **Pausa a música** antes do sino',
    '  e retoma depois.',
    '- Segunda coisa.',
    '',
    'Um parágrafo solto.',
    '',
    '## 0.3.0 — Mapas e canvas livre (Fase 2)',
    '',
    '### Adicionado',
    '',
    '- Mapas.',
    '',
    '## Entrada antiga fora do padrão',
    '',
    'Texto qualquer.',
  ].join('\n')

  it('quebra por versão, da mais nova para a mais antiga, ignorando o preâmbulo', () => {
    const entries = parseChangelog(sample)
    expect(entries.map((e) => e.version)).toEqual(['0.6.14', '0.3.0', null])
    expect(entries[0].title).toBe('Sino do Pomodoro pausa a música')
    expect(entries[0].date).toBe('2026-12-11')
    // Parêntese que não é data fica no título.
    expect(entries[1].title).toBe('Mapas e canvas livre (Fase 2)')
    expect(entries[1].date).toBeNull()
  })

  it('blocos: subtítulo, itens com continuação juntada e parágrafo', () => {
    const [entry] = parseChangelog(sample)
    expect(entry.blocks).toEqual([
      { kind: 'heading', text: 'Novo' },
      { kind: 'bullet', text: '**Pausa a música** antes do sino e retoma depois.' },
      { kind: 'bullet', text: 'Segunda coisa.' },
      { kind: 'paragraph', text: 'Um parágrafo solto.' },
    ])
  })

  it('entrada fora do padrão não quebra: vira título sem versão', () => {
    const entries = parseChangelog(sample)
    expect(entries[2].title).toBe('Entrada antiga fora do padrão')
    expect(entries[2].blocks).toEqual([{ kind: 'paragraph', text: 'Texto qualquer.' }])
    expect(parseChangelog('')).toEqual([])
    expect(parseChangelog('# Só o título\n\nSem versões.')).toEqual([])
  })

  it('textos da seção existem em pt e en', () => {
    const pt = dictFor('pt-BR')
    const en = dictFor('en')
    expect(pt['settings.changelog.title']).toBe('Novidades')
    expect(en['settings.changelog.title']).toBe("What's new")
    expect(pt['settings.changelog.current']).toContain('versão')
    expect(en['settings.changelog.portugueseOnly']).toContain('Portuguese')
  })
})
