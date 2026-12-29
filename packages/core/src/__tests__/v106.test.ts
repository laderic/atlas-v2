import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { translate } from '@atlas/core/locales'
import { CARD_VIEW_MODES, parseCardViewMode } from '../services/cardViews'

/** 1.0.17 — Fase 2, item 5: Tags dentro de Cards. Wiki separada. */
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const readSource = (...parts: string[]) => readFileSync(join(ROOT, ...parts), 'utf8').replace(/\r\n/g, '\n')
const COMPONENTS = 'apps/desktop/src/renderer/src/components'

describe('1.0.17 — Tags como visão dos Cards', () => {
  it('barra sem Tags, Wiki continua separada (14 → 13)', () => {
    const nav = readSource(COMPONENTS, 'IconNav.tsx')
    expect(nav).not.toContain("id: 'tags'")
    expect(nav).toContain("id: 'wiki'")
    expect(nav.match(/labelKey: 'nav\./g)).toHaveLength(13)
  })

  it('Tags é a quinta visão, lembrada como as outras', () => {
    expect(CARD_VIEW_MODES).toEqual(['lista', 'tabela', 'quadro', 'galeria', 'tags'])
    expect(parseCardViewMode('tags')).toBe('tags')
    expect(parseCardViewMode('qualquer')).toBe('lista')
    expect(translate('pt-BR', 'cards.view.tags')).toBe('Tags')
    expect(translate('en', 'cards.view.tags')).toBe('Tags')
    const views = readSource(COMPONENTS, 'CardViews.tsx')
    expect(views).toContain('<TagsView')
    expect(views).toContain("effective === 'tags'")
  })

  it('Ver cards filtra a Lista sem sair dos Cards', () => {
    const views = readSource(COMPONENTS, 'CardViews.tsx')
    expect(views).toContain('setTagFilter(tag)')
    expect(views).toContain("pickView('lista')")
    const app = readSource('apps/desktop/src/renderer/src/App.tsx')
    expect(app).not.toContain("section === 'tags'")
    expect(app).toContain('openTags()')
  })

  it('atalho antigo e tutorial abrem Cards nas Tags', () => {
    const app = readSource('apps/desktop/src/renderer/src/App.tsx')
    expect(app).toContain("target === 'tags'")
    expect(app).toContain('openTagsSignal')
    const tutorial = readSource(COMPONENTS, 'Tutorial.tsx')
    expect(tutorial).toContain("step(24, 'cards:tags', 'cards')")
    expect(translate('pt-BR', 'tutorial.step.24.text')).toContain('visão Tags dos Cards')
  })

  it('versão raiz 1.0.17', () => {
    const pkg = JSON.parse(readSource('package.json')) as { version: string }
    const lock = JSON.parse(readSource('package-lock.json')) as { version: string; packages: Record<string, { version: string }> }
    expect(pkg.version).toBe('1.0.37')
    expect(lock.version).toBe('1.0.37')
    expect(lock.packages[''].version).toBe('1.0.37')
    expect(readSource('CHANGELOG.md')).toContain('## 1.0.17')
    expect(readSource('README.md')).toContain('Versão atual: **1.0.37**')
  })
})
