import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { enEditor, ptEditor } from '@atlas/core/locales/editorTools'
import { enTutorial, ptTutorial } from '@atlas/core/locales/tutorial'
import {
  clampFontSize,
  FONT_DEFAULTS,
  FONT_MAX,
  FONT_MIN,
  fontSettingKey,
  hasCustomFontSize,
} from '@atlas/core/services/fontSize'

/**
 * 1.0.26 — tamanho de letra por tela (ideia da análise do Cythera):
 * card, capítulo e Wiki guardam cada um o seu tamanho, com pontinho
 * no botão Aa mostrando qual tela tem ajuste próprio.
 */

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const read = (rel: string) => readFileSync(join(root, rel), 'utf8').replace(/\r\n/g, '\n')

describe('1.0.26 — tamanho por tela', () => {
  it('padrões são os tamanhos de sempre de cada tela', () => {
    expect(FONT_DEFAULTS).toEqual({ card: 16, chapter: 16, wiki: 17 })
    expect(clampFontSize('card', null)).toBe(16)
    expect(clampFontSize('wiki', 'lixo')).toBe(17)
    expect(clampFontSize('chapter', '20')).toBe(20)
  })

  it('limite mínimo/máximo e inteiro', () => {
    expect(clampFontSize('card', 4)).toBe(FONT_MIN)
    expect(clampFontSize('card', 99)).toBe(FONT_MAX)
    expect(clampFontSize('card', 18.6)).toBe(19)
  })

  it('chave guardada por tela e pontinho de ajuste próprio', () => {
    expect(fontSettingKey('card')).toBe('fontSize.card')
    expect(fontSettingKey('chapter')).toBe('fontSize.chapter')
    expect(fontSettingKey('wiki')).toBe('fontSize.wiki')
    expect(hasCustomFontSize('card', 16)).toBe(false)
    expect(hasCustomFontSize('card', 19)).toBe(true)
    expect(hasCustomFontSize('wiki', 17)).toBe(false)
  })
})

describe('1.0.26 — botão Aa nas três telas', () => {
  it('card, capítulo e Wiki com controle e tamanho aplicado', () => {
    expect(read('apps/desktop/src/renderer/src/components/CardEditor.tsx')).toContain('<FontSizeControl screen="card" />')
    expect(read('apps/desktop/src/renderer/src/components/WritingView.tsx')).toContain('<FontSizeControl screen="chapter" />')
    expect(read('apps/desktop/src/renderer/src/components/WikiView.tsx')).toContain('<FontSizeControl screen="wiki" />')
    const control = read('apps/desktop/src/renderer/src/components/FontSizeControl.tsx')
    expect(control).toContain('data-font-control')
    expect(control).toContain('data-font-dot')
    // O fundo pintado do editor acompanha o tamanho (senão desalinhava).
    expect(read('apps/desktop/src/renderer/src/components/MentionHover.tsx')).toContain('style={rest.style}')
    expect(Object.keys(enEditor).sort()).toEqual(Object.keys(ptEditor).sort())
    expect(ptTutorial['tutorial.step.3.text']).toContain('botão Aa')
    expect(enTutorial['tutorial.step.3.text']).toContain('Aa button')
  })
})

describe('1.0.26 — versão', () => {
  it('package, lock, README e CHANGELOG na 1.0.26', () => {
    expect(JSON.parse(read('package.json')).version).toBe('1.0.29')
    const lock = JSON.parse(read('package-lock.json'))
    expect(lock.version).toBe('1.0.29')
    expect(lock.packages[''].version).toBe('1.0.29')
    expect(read('README.md')).toContain('Versão atual: **1.0.29**')
    expect(read('CHANGELOG.md')).toContain('## 1.0.26')
  })
})
