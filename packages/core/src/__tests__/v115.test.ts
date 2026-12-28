import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { translate } from '@atlas/core/locales'

/** 1.0.15 — correções do uso real: Fechar da família e capítulo sem + Ligar card. */
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const readSource = (...parts: string[]) => readFileSync(join(ROOT, ...parts), 'utf8').replace(/\r\n/g, '\n')
const COMPONENTS = 'apps/desktop/src/renderer/src/components'

describe('1.0.15 — Fechar do seletor de família e capítulo sem + Ligar card', () => {
  it('o modal do seletor de card sai do <label> por portal', () => {
    const picker = readSource(COMPONENTS, 'CardPicker.tsx')
    // Dentro do label, o clique no Fechar/fundo era repassado ao botão
    // do campo e reabria o seletor (Pai/Mãe/Cônjuge no card).
    expect(picker).toContain('createPortal(')
    expect(picker).toContain('document.body')
    expect(picker).toContain('data-card-picker-close')
    // Fechar pelo botão, pelo fundo e pelo Esc continuam no código.
    expect(picker).toContain("e.key === 'Escape'")
    expect(picker).toContain('onClick={() => setOpen(false)}')
  })

  it('capítulo sem + Ligar card; criar pelo @ continua', () => {
    const writing = readSource(COMPONENTS, 'WritingView.tsx')
    expect(writing).not.toContain('data-link-card-button')
    expect(writing).not.toContain('linkPicker')
    expect(writing).toContain('data-create-link-card')
    expect(writing).toContain('createAndLinkTriggerCard')
    // No card o botão fica.
    expect(readSource(COMPONENTS, 'CardEditor.tsx')).toContain('data-link-card-button')
  })

  it('textos nos dois idiomas', () => {
    expect(translate('pt-BR', 'common.close')).toBe('Fechar')
    expect(translate('en', 'common.close')).toBe('Close')
    expect(translate('pt-BR', 'cardeditor.addMention')).toBe('+ Ligar card')
    expect(translate('en', 'cardeditor.addMention')).toBe('+ Link card')
  })

  it('versão raiz 1.0.15', () => {
    const pkg = JSON.parse(readSource('package.json')) as { version: string }
    const lock = JSON.parse(readSource('package-lock.json')) as { version: string; packages: Record<string, { version: string }> }
    expect(pkg.version).toBe('1.0.15')
    expect(lock.version).toBe('1.0.15')
    expect(lock.packages[''].version).toBe('1.0.15')
    expect(readSource('CHANGELOG.md')).toContain('## 1.0.15')
    expect(readSource('README.md')).toContain('Versão atual: **1.0.15**')
    expect(readSource('README.md')).toContain('Current version: **1.0.15**')
  })
})
