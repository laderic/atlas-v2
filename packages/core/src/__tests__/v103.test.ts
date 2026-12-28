import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { translate } from '@atlas/core/locales'

/** 1.0.3 — Fase 2, item 2: Pomodoro + Metas + Rádio viram Foco. */
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const readSource = (...parts: string[]) => readFileSync(join(ROOT, ...parts), 'utf8').replace(/\r\n/g, '\n')
const COMPONENTS = 'apps/desktop/src/renderer/src/components'

describe('1.0.3 — Foco numa seção só', () => {
  it('barra sem Pomodoro/Metas/Rádio, com Foco (18 → 16)', () => {
    const nav = readSource(COMPONENTS, 'IconNav.tsx')
    for (const id of ['pomodoro', 'metas', 'radio']) expect(nav).not.toContain(`id: '${id}'`)
    expect(nav).toContain("id: 'foco'")
    expect(nav.match(/labelKey: 'nav\./g)).toHaveLength(13)
    expect(translate('pt-BR', 'nav.foco')).toBe('Foco')
    expect(translate('en', 'nav.foco')).toBe('Focus')
  })

  it('sub-abas Pomodoro | Metas diárias | Rádio com as telas de sempre', () => {
    const grouped = readSource(COMPONENTS, 'GroupedViews.tsx')
    expect(grouped).toContain('data-focus-tab')
    expect(grouped).toContain('<Pomodoro />')
    expect(grouped).toContain('<DailyGoalsView')
    expect(grouped).toContain('<RadioView />')
  })

  it('mini Pomodoro e barrinha do Rádio continuam no topo', () => {
    const app = readSource('apps/desktop/src/renderer/src/App.tsx')
    expect(app).toContain('<MiniPomodoro onOpenSection={openSection} />')
    expect(app).toContain('<RadioBar onOpenSection={openSection} />')
    expect(readSource(COMPONENTS, 'MiniPomodoro.tsx')).toContain("onOpenSection('pomodoro')")
    expect(readSource(COMPONENTS, 'RadioBar.tsx')).toContain("onOpenSection('radio')")
  })

  it('atalhos antigos e tutorial abrem a sub-aba certa', () => {
    const app = readSource('apps/desktop/src/renderer/src/App.tsx')
    expect(app).toContain("target === 'pomodoro'")
    expect(app).toContain("target === 'metas'")
    expect(app).toContain("target === 'radio'")
    const tutorial = readSource(COMPONENTS, 'Tutorial.tsx')
    expect(tutorial).toContain("step(27, 'foco:metas', 'foco')")
    expect(tutorial).toContain("step(28, 'foco:radio', 'foco')")
    expect(translate('pt-BR', 'tutorial.step.27.text')).toContain('seção Foco')
    expect(translate('en', 'tutorial.step.28.text')).toContain('Focus section')
  })

  it('versão raiz 1.0.17', () => {
    const pkg = JSON.parse(readSource('package.json')) as { version: string }
    const lock = JSON.parse(readSource('package-lock.json')) as { version: string; packages: Record<string, { version: string }> }
    expect(pkg.version).toBe('1.0.29')
    expect(lock.version).toBe('1.0.29')
    expect(lock.packages[''].version).toBe('1.0.29')
    expect(readSource('CHANGELOG.md')).toContain('## 1.0.3')
    expect(readSource('README.md')).toContain('Versão atual: **1.0.29**')
  })
})
