import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { translate } from '@atlas/core/locales'

/** 1.0.2 — Fase 2, item 1: Configurações + Sobre + Importar/Exportar
 * numa seção só (Geral | Dados e backup | Sobre e novidades). */
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const readSource = (...parts: string[]) => readFileSync(join(ROOT, ...parts), 'utf8').replace(/\r\n/g, '\n')
const COMPONENTS = 'apps/desktop/src/renderer/src/components'

describe('1.0.2 — Configurações numa seção só', () => {
  it('barra lateral sem Sobre nem Importar (20 → 18 ícones)', () => {
    const nav = readSource(COMPONENTS, 'IconNav.tsx')
    expect(nav).not.toContain("id: 'sobre'")
    expect(nav).not.toContain("id: 'importar'")
    expect(nav).toContain("id: 'configuracoes'")
    expect(nav.match(/labelKey: 'nav\./g)).toHaveLength(13)
  })

  it('sub-abas Geral | Dados e backup | Sobre e novidades', () => {
    const grouped = readSource(COMPONENTS, 'GroupedViews.tsx')
    expect(grouped).toContain('data-settings-tab')
    expect(grouped).toContain('<SettingsView />')
    expect(grouped).toContain('<Import />')
    expect(grouped).toContain('<AboutView />')
    expect(translate('pt-BR', 'nav.settings.dados')).toBe('Dados e backup')
    expect(translate('en', 'nav.settings.sobre')).toBe('About & news')
  })

  it('Novidades e tutorial num lugar só, sem duplicação', () => {
    expect(readSource(COMPONENTS, 'SettingsView.tsx')).not.toContain('ChangelogSection')
    expect(readSource(COMPONENTS, 'SettingsView.tsx')).not.toContain('settings.tutorial.title')
    expect(readSource(COMPONENTS, 'AboutView.tsx')).not.toContain('settings.tutorial.title')
    const grouped = readSource(COMPONENTS, 'GroupedViews.tsx')
    expect(grouped.match(/<ChangelogSection \/>/g)).toHaveLength(1)
    expect(grouped.match(/settings\.tutorial\.title/g)).toHaveLength(2)
  })

  it('atalhos antigos abrem a sub-aba certa e tutorial aponta para lá', () => {
    const app = readSource('apps/desktop/src/renderer/src/App.tsx')
    expect(app).toContain("target === 'importar'")
    expect(app).toContain("target === 'sobre'")
    expect(app).toContain("setSettingsTab('dados')")
    const tutorial = readSource(COMPONENTS, 'Tutorial.tsx')
    expect(tutorial).toContain("step(29, 'configuracoes:dados', 'configuracoes')")
    expect(translate('pt-BR', 'tutorial.step.29.title')).toBe('Dados e backup')
    expect(translate('en', 'tutorial.step.31.text')).toContain('About & news')
  })

  it('nome claro: Backup (tudo) × Exportar mundo (.zip)', () => {
    expect(translate('pt-BR', 'import.exportAll')).toContain('Backup completo')
    expect(translate('pt-BR', 'import.exportOneWorld')).toContain('Exportar mundo')
    expect(translate('en', 'import.exportAll')).toContain('Full backup')
    expect(translate('en', 'import.exportOneWorld')).toContain('Export world')
  })

  it('versão raiz 1.0.15', () => {
    const pkg = JSON.parse(readSource('package.json')) as { version: string }
    const lock = JSON.parse(readSource('package-lock.json')) as { version: string; packages: Record<string, { version: string }> }
    expect(pkg.version).toBe('1.0.15')
    expect(lock.version).toBe('1.0.15')
    expect(lock.packages[''].version).toBe('1.0.15')
    expect(readSource('CHANGELOG.md')).toContain('## 1.0.2')
    expect(readSource('README.md')).toContain('Versão atual: **1.0.15**')
  })
})
