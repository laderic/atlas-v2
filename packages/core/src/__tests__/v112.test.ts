import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { translate } from '@atlas/core/locales'

/** 1.0.17 — Fase 3, item 13: trilhas curtas + Novidades desta versão. */
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const readSource = (...parts: string[]) => readFileSync(join(ROOT, ...parts), 'utf8').replace(/\r\n/g, '\n')
const COMPONENTS = 'apps/desktop/src/renderer/src/components'

describe('1.0.17 — tutorial em trilhas e novidades da versão', () => {
  it('trilhas por assunto nos dois idiomas', () => {
    for (const trail of ['start', 'cards', 'maps', 'writing', 'table', 'files', 'focus', 'settings']) {
      expect(translate('pt-BR', `settings.tutorial.trail.${trail}` as never)).toBeTruthy()
      expect(translate('en', `settings.tutorial.trail.${trail}` as never)).toBeTruthy()
    }
    expect(translate('pt-BR', 'settings.news.title')).toBe('Novidades desta versão')
    expect(translate('en', 'settings.news.title')).toBe('What is new in this version')
    expect(translate('pt-BR', 'settings.tutorial.description')).toContain('não é interrompido')
  })

  it('tutorial filtra os passos pela trilha e mantém o inteiro', () => {
    const tutorial = readSource(COMPONENTS, 'Tutorial.tsx')
    expect(tutorial).toContain('const TRAILS')
    expect(tutorial).toContain('data-tutorial-trail')
    expect(readSource('apps/desktop/src/renderer/src/store/ui.ts')).toContain('tutorialTrail')
  })

  it('Sobre e novidades mostra a versão atual e as trilhas', () => {
    const grouped = readSource(COMPONENTS, 'GroupedViews.tsx')
    expect(grouped).toContain('<CurrentVersionNews />')
    expect(grouped).toContain('data-tutorial-trail-button')
    expect(grouped).toContain('data-tutorial-full')
    expect(readSource(COMPONENTS, 'ChangelogSection.tsx')).toContain('data-current-news')
  })

  it('quem já fez não é interrompido: abertura só sem tutorial.seen', () => {
    const app = readSource('apps/desktop/src/renderer/src/App.tsx')
    expect(app).toContain("get('tutorial.seen')")
    expect(app).toContain('result.data === null')
    expect(translate('pt-BR', 'tutorial.step.32.text')).toContain('trilha curta')
    expect(translate('en', 'tutorial.step.32.text')).toContain('short trail')
  })

  it('versão raiz 1.0.17', () => {
    const pkg = JSON.parse(readSource('package.json')) as { version: string }
    const lock = JSON.parse(readSource('package-lock.json')) as { version: string; packages: Record<string, { version: string }> }
    expect(pkg.version).toBe('1.0.22')
    expect(lock.version).toBe('1.0.22')
    expect(lock.packages[''].version).toBe('1.0.22')
    expect(readSource('CHANGELOG.md')).toContain('## 1.0.17')
    expect(readSource('README.md')).toContain('Versão atual: **1.0.22**')
  })
})
