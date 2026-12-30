import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { translate } from '@atlas/core/locales'

/** 1.0.17 — Fase 3, item 9: escolher card sempre com busca, foto e tipo. */
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const readSource = (...parts: string[]) => readFileSync(join(ROOT, ...parts), 'utf8').replace(/\r\n/g, '\n')
const COMPONENTS = 'apps/desktop/src/renderer/src/components'

describe('1.0.17 — seletor de card unificado', () => {
  it('componente único com busca nome/apelido, foto e tipo', () => {
    const picker = readSource(COMPONENTS, 'CardPicker.tsx')
    expect(picker).toContain('data-card-picker-search')
    expect(picker).toContain('matchesCardQuery')
    expect(picker).toContain('data-card-picker-row')
    expect(picker).toContain('cardBaseImagePath')
    expect(picker).toContain('export function CardPickerField')
    expect(translate('pt-BR', 'common.cardPicker.search')).toContain('apelido')
    expect(translate('en', 'common.cardPicker.search')).toContain('alias')
  })

  it('selects de texto viraram o campo único', () => {
    const expectations: Record<string, string[]> = {
      'CardEditor.tsx': ['dataAttr={`field-${field.key}`}', 'dataAttr="mention"', 'dataAttr="inventory"'],
      'MapsView.tsx': ['dataAttr="region-create"', 'dataAttr="region-edit"', 'dataAttr="pin"'],
      'TimelineView.tsx': ['dataAttr="event"'],
      'QuestsView.tsx': ['dataAttr="quest"'],
      'CharacterSheetsView.tsx': ['dataAttr="sheet"', 'dataAttr="sheet-copy"'],
      'LanguageView.tsx': ['dataAttr="language"'],
      'WikiView.tsx': ['dataAttr="wiki-link"', 'showSecretLock'],
      'MesaView.tsx': ['dataAttr="mesa-combat"'],
    }
    for (const [file, needles] of Object.entries(expectations)) {
      const source = readSource(COMPONENTS, file)
      expect(source, file).toContain("from './CardPicker'")
      for (const needle of needles) expect(source, `${file} ${needle}`).toContain(needle)
    }
  })

  it('quadro e escrita reusam a linha com foto e tipo', () => {
    expect(readSource(COMPONENTS, 'BoardView.tsx')).toContain('<CardPickerRow')
    expect(readSource(COMPONENTS, 'BoardView.tsx')).toContain('draggable')
    expect(readSource(COMPONENTS, 'WritingView.tsx')).toContain('<CardPickerRow')
  })

  it('tutorial diz a regra nos dois idiomas', () => {
    expect(translate('pt-BR', 'tutorial.step.3.text')).toContain('mesmo seletor, com busca, foto e tipo')
    expect(translate('en', 'tutorial.step.3.text')).toContain('same picker, with search, photo and type')
  })

  it('versão raiz 1.0.17', () => {
    const pkg = JSON.parse(readSource('package.json')) as { version: string }
    const lock = JSON.parse(readSource('package-lock.json')) as { version: string; packages: Record<string, { version: string }> }
    expect(pkg.version).toBe('1.0.43')
    expect(lock.version).toBe('1.0.43')
    expect(lock.packages[''].version).toBe('1.0.43')
    expect(readSource('CHANGELOG.md')).toContain('## 1.0.17')
    expect(readSource('README.md')).toContain('Versão atual: **1.0.43**')
  })
})
