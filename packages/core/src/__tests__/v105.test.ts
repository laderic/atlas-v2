import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { translate } from '@atlas/core/locales'

/** 1.0.5 — Fase 2, item 4: Mídia + Documentos viram Arquivos. */
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const readSource = (...parts: string[]) => readFileSync(join(ROOT, ...parts), 'utf8').replace(/\r\n/g, '\n')
const COMPONENTS = 'apps/desktop/src/renderer/src/components'

describe('1.0.5 — Arquivos numa seção só', () => {
  it('barra sem Docs/Mídia separados, com Arquivos (15 → 14)', () => {
    const nav = readSource(COMPONENTS, 'IconNav.tsx')
    expect(nav).not.toContain("id: 'documentos'")
    expect(nav).not.toContain("id: 'biblioteca'")
    expect(nav).toContain("id: 'arquivos'")
    expect(nav.match(/labelKey: 'nav\./g)).toHaveLength(13)
    expect(translate('pt-BR', 'nav.arquivos')).toBe('Arquivos')
    expect(translate('en', 'nav.arquivos')).toBe('Files')
  })

  it('sub-abas Mídia | Documentos, dados sem juntar', () => {
    const grouped = readSource(COMPONENTS, 'GroupedViews.tsx')
    expect(grouped).toContain('data-files-tab')
    expect(grouped).toContain('<MediaLibrary />')
    expect(grouped).toContain('<DocumentsView')
    expect(translate('pt-BR', 'nav.files.midia')).toBe('Mídia')
    expect(translate('en', 'nav.files.documentos')).toBe('Documents')
  })

  it('regras de cada tela continuam (jogador só leitura nos Documentos)', () => {
    expect(readSource(COMPONENTS, 'DocumentsView.tsx')).toContain('usePlayerMode')
    expect(readSource(COMPONENTS, 'DocumentsView.tsx')).toContain('!readOnly')
  })

  it('atalhos antigos, meta diária e tutorial abrem a sub-aba certa', () => {
    const app = readSource('apps/desktop/src/renderer/src/App.tsx')
    expect(app).toContain("target === 'biblioteca'")
    expect(app).toContain("target === 'documentos'")
    expect(readSource('packages/core/src/services/dailyGoals.ts')).toContain("section: 'biblioteca'")
    const tutorial = readSource(COMPONENTS, 'Tutorial.tsx')
    expect(tutorial).toContain("step(20, 'arquivos:documentos', 'arquivos')")
    expect(translate('pt-BR', 'tutorial.step.20.title')).toBe('Arquivos')
  })

  it('versão raiz 1.0.17', () => {
    const pkg = JSON.parse(readSource('package.json')) as { version: string }
    const lock = JSON.parse(readSource('package-lock.json')) as { version: string; packages: Record<string, { version: string }> }
    expect(pkg.version).toBe('1.0.41')
    expect(lock.version).toBe('1.0.41')
    expect(lock.packages[''].version).toBe('1.0.41')
    expect(readSource('CHANGELOG.md')).toContain('## 1.0.5')
    expect(readSource('README.md')).toContain('Versão atual: **1.0.41**')
  })
})
