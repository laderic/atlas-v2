import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { translate } from '@atlas/core/locales'

/** 1.0.17 — Fase 3, item 24: ligar card sem decorar @. */
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const readSource = (...parts: string[]) => readFileSync(join(ROOT, ...parts), 'utf8').replace(/\r\n/g, '\n')
const COMPONENTS = 'apps/desktop/src/renderer/src/components'

describe('1.0.17 — + Ligar card e criar pelo @', () => {
  it('textos nos dois idiomas', () => {
    expect(translate('pt-BR', 'common.createAndLinkCard', { title: 'Ana' })).toContain('Criar card')
    expect(translate('pt-BR', 'cardeditor.addMention')).toBe('+ Ligar card')
    expect(translate('en', 'cardeditor.addMention')).toBe('+ Link card')
  })

  it('botão visível só no card; no capítulo quem liga é o painel da direita (1.0.17)', () => {
    expect(readSource(COMPONENTS, 'CardEditor.tsx')).toContain('data-link-card-button')
    const writing = readSource(COMPONENTS, 'WritingView.tsx')
    expect(writing).not.toContain('data-link-card-button')
    expect(writing).not.toContain('dataAttr="writing-link"')
    // O painel da direita com os cards para ligar continua lá.
    expect(writing).toContain('writing.panel.title')
    expect(writing).toContain('CardPickerRow')
  })

  it('sugestão do @ cria card novo e liga, sem duplicar existente', () => {
    for (const file of ['CardEditor.tsx', 'WritingView.tsx']) {
      const source = readSource(COMPONENTS, file)
      expect(source).toContain('triggerCardCreate')
      expect(source).toContain('data-create-link-card')
      expect(source).toContain('createAndLinkTriggerCard')
      expect(source).toContain('c.aliases')
    }
  })

  it('tutorial explica o botão e a criação pelo @', () => {
    expect(translate('pt-BR', 'tutorial.step.3.text')).toContain('+ Ligar card')
    expect(translate('pt-BR', 'tutorial.step.3.text')).toContain('criar o card novo')
    expect(translate('en', 'tutorial.step.3.text')).toContain('+ Link card')
  })

  it('versão raiz 1.0.17', () => {
    const pkg = JSON.parse(readSource('package.json')) as { version: string }
    const lock = JSON.parse(readSource('package-lock.json')) as { version: string; packages: Record<string, { version: string }> }
    expect(pkg.version).toBe('1.0.36')
    expect(lock.version).toBe('1.0.36')
    expect(lock.packages[''].version).toBe('1.0.36')
    expect(readSource('CHANGELOG.md')).toContain('## 1.0.17')
    expect(readSource('README.md')).toContain('Versão atual: **1.0.36**')
  })
})
