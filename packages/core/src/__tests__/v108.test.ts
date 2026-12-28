import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { translate } from '@atlas/core/locales'

/** 1.0.17 — Fase 3, item 8: imagem sempre pela mesma grade de miniaturas. */
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const readSource = (...parts: string[]) => readFileSync(join(ROOT, ...parts), 'utf8').replace(/\r\n/g, '\n')
const COMPONENTS = 'apps/desktop/src/renderer/src/components'

describe('1.0.17 — seletor de imagem unificado', () => {
  it('modal único aceita o filtro de cada lugar', () => {
    const modal = readSource(COMPONENTS, 'MediaPickerModal.tsx')
    expect(modal).toContain('data-media-picker')
    expect(modal).toContain('pickable = isCoverMedia')
    expect(modal).toContain('export function isStillImage')
    expect(modal).toContain('<MediaLibrary')
  })

  it('livro, Wiki, mapa e quadro usam o modal único, sem grade própria', () => {
    for (const file of ['BookDesignView.tsx', 'WikiView.tsx', 'MapsView.tsx', 'BoardView.tsx']) {
      const source = readSource(COMPONENTS, file)
      expect(source, file).toContain('<MediaPickerModal')
      expect(source, file).toContain('pickable={isStillImage}')
    }
    expect(readSource(COMPONENTS, 'BookDesignView.tsx')).not.toContain('function ImagePicker')
    expect(readSource(COMPONENTS, 'WikiView.tsx')).toContain('data-wiki-image-picker')
    expect(readSource(COMPONENTS, 'MapsView.tsx')).toContain('data-map-background-picker')
    expect(readSource(COMPONENTS, 'BoardView.tsx')).not.toContain("from './MediaLibrary'")
  })

  it('capa de card, mundo e evento continuam no mesmo modal', () => {
    for (const file of ['CardEditor.tsx', 'WorldBanner.tsx', 'TimelineView.tsx']) {
      expect(readSource(COMPONENTS, file), file).toContain('<MediaPickerModal')
    }
    expect(readSource(COMPONENTS, 'SymbolEditorModal.tsx')).toContain('pickable={isStillImage}')
  })

  it('tutorial diz a regra nos dois idiomas', () => {
    expect(translate('pt-BR', 'tutorial.step.3.text')).toContain('mesma grade de miniaturas')
    expect(translate('en', 'tutorial.step.3.text')).toContain('same library thumbnail grid')
  })

  it('versão raiz 1.0.17', () => {
    const pkg = JSON.parse(readSource('package.json')) as { version: string }
    const lock = JSON.parse(readSource('package-lock.json')) as { version: string; packages: Record<string, { version: string }> }
    expect(pkg.version).toBe('1.0.31')
    expect(lock.version).toBe('1.0.31')
    expect(lock.packages[''].version).toBe('1.0.31')
    expect(readSource('CHANGELOG.md')).toContain('## 1.0.17')
    expect(readSource('README.md')).toContain('Versão atual: **1.0.31**')
  })
})
