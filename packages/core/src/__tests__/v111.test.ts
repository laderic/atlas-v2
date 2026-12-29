import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { translate } from '@atlas/core/locales'

/** 1.0.17 — Fase 3, item 12: uma busca só, com escopo e grupos. */
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const readSource = (...parts: string[]) => readFileSync(join(ROOT, ...parts), 'utf8').replace(/\r\n/g, '\n')
const COMPONENTS = 'apps/desktop/src/renderer/src/components'

describe('1.0.17 — busca única do Atlas', () => {
  it('escopos e grupos existem nos dois idiomas', () => {
    for (const scope of ['all', 'cards', 'screens', 'tags', 'books', 'events', 'maps', 'files', 'worlds', 'actions']) {
      expect(translate('pt-BR', `palette.scope.${scope}` as never)).toBeTruthy()
      expect(translate('en', `palette.scope.${scope}` as never)).toBeTruthy()
    }
    expect(translate('pt-BR', 'palette.searchButton')).toContain('Buscar no Atlas')
    expect(translate('en', 'palette.searchButton')).toContain('Search Atlas')
  })

  it('a busca agrupa card, tela, tag, livro, evento, mapa e arquivo', () => {
    const palette = readSource(COMPONENTS, 'CommandPalette.tsx')
    for (const marker of ['data-global-search', 'data-search-scope', 'data-search-result', "scope: 'books'", "scope: 'events'", "scope: 'maps'", "scope: 'files'", "scope: 'screens'", "scope: 'tags'"]) {
      expect(palette).toContain(marker)
    }
    // Ação antiga de mostrar ações mesmo sem casar com a busca acabou.
    expect(palette).not.toContain("i.section === t('palette.sectionActions')")
  })

  it('botão visível no topo e resultado abre a tela certa', () => {
    const app = readSource('apps/desktop/src/renderer/src/App.tsx')
    expect(app).toContain('data-global-search-button')
    expect(app).toContain('onOpenSection={openSection}')
    expect(app).toContain('onOpenMap={openMap}')
  })

  it('buscas locais dizem o escopo', () => {
    expect(translate('pt-BR', 'cards.search.placeholder')).toBe('Buscar só nos cards…')
    expect(translate('pt-BR', 'wiki.search.placeholder')).toBe('Buscar só na Wiki…')
    expect(translate('pt-BR', 'documents.searchPlaceholder')).toBe('Buscar só nos documentos…')
    expect(translate('en', 'cards.search.placeholder')).toBe('Search cards only…')
    expect(translate('pt-BR', 'tutorial.step.2.text')).toContain('busca única')
    expect(translate('en', 'tutorial.step.2.text')).toContain('one search')
  })

  it('versão raiz 1.0.17', () => {
    const pkg = JSON.parse(readSource('package.json')) as { version: string }
    const lock = JSON.parse(readSource('package-lock.json')) as { version: string; packages: Record<string, { version: string }> }
    expect(pkg.version).toBe('1.0.42')
    expect(lock.version).toBe('1.0.42')
    expect(lock.packages[''].version).toBe('1.0.42')
    expect(readSource('CHANGELOG.md')).toContain('## 1.0.17')
    expect(readSource('README.md')).toContain('Versão atual: **1.0.42**')
  })
})
