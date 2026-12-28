import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { translate } from '@atlas/core/locales'

/** 1.0.4 — Fase 2, item 3: Estatísticas + Revisão viram Retrato. */
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const readSource = (...parts: string[]) => readFileSync(join(ROOT, ...parts), 'utf8').replace(/\r\n/g, '\n')
const COMPONENTS = 'apps/desktop/src/renderer/src/components'

describe('1.0.4 — Retrato do mundo', () => {
  it('barra sem Estatísticas/Revisão, com Retrato (16 → 15)', () => {
    const nav = readSource(COMPONENTS, 'IconNav.tsx')
    expect(nav).not.toContain("id: 'estatisticas'")
    expect(nav).not.toContain("id: 'revisao'")
    expect(nav).toContain("id: 'retrato'")
    expect(nav.match(/labelKey: 'nav\./g)).toHaveLength(13)
    expect(translate('pt-BR', 'nav.retrato')).toBe('Retrato do mundo')
    expect(translate('en', 'nav.retrato')).toBe('World portrait')
  })

  it('sub-abas Visão geral | Contradições | Família', () => {
    const grouped = readSource(COMPONENTS, 'GroupedViews.tsx')
    expect(grouped).toContain('data-portrait-tab')
    expect(grouped).toContain('<StatisticsView')
    expect(grouped).toContain('<ReviewView')
    expect(translate('pt-BR', 'nav.portrait.geral')).toBe('Visão geral')
    expect(translate('en', 'nav.portrait.familia')).toBe('Family')
  })

  it('Revisão controlada pelo Retrato, sem cabeçalho duplicado', () => {
    const review = readSource(COMPONENTS, 'ReviewView.tsx')
    expect(review).toContain('controlledTab')
    expect(review).toContain('{!controlledTab && (')
    // Modo jogador continua: dispensa só fora dele.
    expect(review).toContain('usePlayerMode')
    expect(review).toContain('{!readOnly && (')
  })

  it('atalhos antigos e tutorial abrem a sub-aba certa', () => {
    const app = readSource('apps/desktop/src/renderer/src/App.tsx')
    expect(app).toContain("target === 'estatisticas'")
    expect(app).toContain("target === 'revisao'")
    const tutorial = readSource(COMPONENTS, 'Tutorial.tsx')
    expect(tutorial).toContain("step(13, 'retrato:geral', 'retrato')")
    expect(tutorial).toContain("step(14, 'retrato:contradicoes', 'retrato')")
    expect(translate('pt-BR', 'tutorial.step.13.title')).toBe('Retrato do mundo')
  })

  it('versão raiz 1.0.15', () => {
    const pkg = JSON.parse(readSource('package.json')) as { version: string }
    const lock = JSON.parse(readSource('package-lock.json')) as { version: string; packages: Record<string, { version: string }> }
    expect(pkg.version).toBe('1.0.15')
    expect(lock.version).toBe('1.0.15')
    expect(lock.packages[''].version).toBe('1.0.15')
    expect(readSource('CHANGELOG.md')).toContain('## 1.0.4')
    expect(readSource('README.md')).toContain('Versão atual: **1.0.15**')
  })
})
