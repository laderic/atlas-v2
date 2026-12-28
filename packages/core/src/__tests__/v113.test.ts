import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { translate } from '@atlas/core/locales'

/** 1.0.14 — Fase 3, item 24: ligar card sem decorar @. */
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const readSource = (...parts: string[]) => readFileSync(join(ROOT, ...parts), 'utf8').replace(/\r\n/g, '\n')
const COMPONENTS = 'apps/desktop/src/renderer/src/components'

describe('1.0.14 — + Ligar card e criar pelo @', () => {
  it('textos nos dois idiomas', () => {
    expect(translate('pt-BR', 'common.linkCard')).toBe('+ Ligar card')
    expect(translate('en', 'common.linkCard')).toBe('+ Link card')
    expect(translate('pt-BR', 'common.createAndLinkCard', { title: 'Ana' })).toContain('Criar card')
    expect(translate('pt-BR', 'cardeditor.addMention')).toBe('+ Ligar card')
  })

  it('botão visível no card e no capítulo', () => {
    expect(readSource(COMPONENTS, 'CardEditor.tsx')).toContain('data-link-card-button')
    const writing = readSource(COMPONENTS, 'WritingView.tsx')
    expect(writing).toContain('data-link-card-button')
    expect(writing).toContain('dataAttr="writing-link"')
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

  it('versão raiz 1.0.14', () => {
    const pkg = JSON.parse(readSource('package.json')) as { version: string }
    const lock = JSON.parse(readSource('package-lock.json')) as { version: string; packages: Record<string, { version: string }> }
    expect(pkg.version).toBe('1.0.14')
    expect(lock.version).toBe('1.0.14')
    expect(lock.packages[''].version).toBe('1.0.14')
    expect(readSource('CHANGELOG.md')).toContain('## 1.0.14')
    expect(readSource('README.md')).toContain('Versão atual: **1.0.14**')
  })
})
