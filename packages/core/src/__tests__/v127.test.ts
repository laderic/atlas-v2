import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { enEditor, ptEditor } from '@atlas/core/locales/editorTools'
import { enTutorial, ptTutorial } from '@atlas/core/locales/tutorial'
import {
  lastOpenedWhen,
  parseLastOpened,
  recordLastOpened,
  serializeLastOpened,
} from '@atlas/core/services/lastOpened'

/**
 * 1.0.27 — "continuar de onde parou" (ideia da análise do Cythera):
 * a home do mundo mostra o último card, capítulo ou mapa aberto,
 * com nome e quando, e um clique volta para ele. Um registro por
 * mundo, guardado nas configurações do app.
 */

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const read = (rel: string) => readFileSync(join(root, rel), 'utf8').replace(/\r\n/g, '\n')

describe('1.0.27 — registro por mundo', () => {
  it('grava, lê de volta e troca sem misturar mundos', () => {
    let map = recordLastOpened({}, { kind: 'card', worldId: 'w1', id: 'c1', title: 'Herói', at: 100 })
    map = recordLastOpened(map, { kind: 'map', worldId: 'w2', id: 'm1', title: 'Continente', at: 200 })
    map = recordLastOpened(map, { kind: 'chapter', worldId: 'w1', id: 'ch1', title: 'Capítulo 3', at: 300 })
    const back = parseLastOpened(serializeLastOpened(map))
    expect(back.w1).toEqual({ kind: 'chapter', worldId: 'w1', id: 'ch1', title: 'Capítulo 3', at: 300 })
    expect(back.w2.kind).toBe('map')
  })

  it('lixo e formato antigo viram vazio, sem quebrar', () => {
    expect(parseLastOpened(null)).toEqual({})
    expect(parseLastOpened('não é json')).toEqual({})
    expect(parseLastOpened('{"w1":{"kind":"outra","id":"x"}}')).toEqual({})
    expect(parseLastOpened('{"w1":{"kind":"card"}}')).toEqual({})
  })

  it('quando: agora, hoje, ontem, data', () => {
    const now = new Date(2026, 11, 28, 15, 0).getTime()
    expect(lastOpenedWhen(now - 60_000, now)).toBe('now')
    expect(lastOpenedWhen(new Date(2026, 11, 28, 9, 0).getTime(), now)).toBe('today')
    expect(lastOpenedWhen(new Date(2026, 11, 27, 23, 0).getTime(), now)).toBe('yesterday')
    expect(lastOpenedWhen(new Date(2026, 11, 20, 9, 0).getTime(), now)).toBe('date')
  })
})

describe('1.0.27 — home e registro nas telas', () => {
  it('banner na home e anotação ao abrir card, capítulo e mapa', () => {
    const home = read('apps/desktop/src/renderer/src/components/WorldHome.tsx')
    expect(home).toContain('data-continue')
    expect(home).toContain("t('continue.title')")
    expect(read('apps/desktop/src/renderer/src/App.tsx')).toContain("recordLastOpened('card'")
    expect(read('apps/desktop/src/renderer/src/components/WritingView.tsx')).toContain("recordLastOpened('chapter'")
    expect(read('apps/desktop/src/renderer/src/components/MapsView.tsx')).toContain("recordLastOpened('map'")
    expect(Object.keys(enEditor).sort()).toEqual(Object.keys(ptEditor).sort())
    expect(ptTutorial['tutorial.step.2.text']).toContain('Continuar de onde parou')
    expect(enTutorial['tutorial.step.2.text']).toContain('Continue where you left off')
  })
})

describe('1.0.27 — versão', () => {
  it('package, lock, README e CHANGELOG na 1.0.27', () => {
    expect(JSON.parse(read('package.json')).version).toBe('1.0.41')
    const lock = JSON.parse(read('package-lock.json'))
    expect(lock.version).toBe('1.0.41')
    expect(lock.packages[''].version).toBe('1.0.41')
    expect(read('README.md')).toContain('Versão atual: **1.0.41**')
    expect(read('CHANGELOG.md')).toContain('## 1.0.27')
  })
})
