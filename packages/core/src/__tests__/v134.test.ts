import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import type { LanguageLetter, LanguageWord } from '@atlas/core/types'
import { enFeatures, ptFeatures } from '@atlas/core/locales/features'
import { enTutorial, ptTutorial } from '@atlas/core/locales/tutorial'
import { missingGlyphCount, renderScriptTokens } from '@atlas/core/services/scriptRender'

/**
 * 1.0.34 — texto na escrita inventada: glifo de palavra do
 * dicionário, letra a letra pelo alfabeto, acento na base, faltante
 * marcada (nunca inventada), exportar PNG.
 */

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const read = (rel: string) => readFileSync(join(root, rel), 'utf8').replace(/\r\n/g, '\n')

const letter = (l: string, symbol: string, mediaId: string | null = null): LanguageLetter => ({
  id: `l-${l}`,
  worldId: 'w',
  cardId: 'lang',
  letter: l,
  symbol,
  mediaId,
})
const word = (w: string, symbolMediaId: string | null): LanguageWord => ({
  id: `w-${w}`,
  worldId: 'w',
  cardId: 'lang',
  word: w,
  meaning: 'mar',
  pronunciation: '',
  wordClass: '',
  symbolMediaId,
})

describe('1.0.34 — escrita: glifos', () => {
  it('palavra do dicionário com símbolo vira um glifo só', () => {
    const tokens = renderScriptTokens('thalor vem', [letter('V', 'ᐯ'), letter('E', 'ᐁ'), letter('M', 'ᒪ')], [word('thalor', 'media-1')])
    expect(tokens[0]).toEqual({ kind: 'glyph', source: 'thalor', symbol: '', mediaId: 'media-1', missing: false })
    expect(tokens.filter((t) => t.kind === 'glyph')).toHaveLength(4)
  })

  it('letra a letra, acento cai na base, faltante marcada', () => {
    const tokens = renderScriptTokens('Águx', [letter('A', 'ᐊ'), letter('G', 'ᐊᐧ'), letter('U', 'ᐅ')])
    const glyphs = tokens.filter((t) => t.kind === 'glyph')
    expect(glyphs.map((g) => (g.kind === 'glyph' ? g.symbol : ''))).toEqual(['ᐊ', 'ᐊᐧ', 'ᐅ', 'x'])
    expect(missingGlyphCount(tokens)).toBe(1)
  })

  it('espaço, quebra e pontuação ficam', () => {
    const tokens = renderScriptTokens('a, b!\nc', [letter('A', 'ᐊ'), letter('B', 'ᐯ'), letter('C', 'ᒋ')])
    expect(tokens.map((t) => t.kind)).toEqual(['glyph', 'punct', 'space', 'glyph', 'punct', 'newline', 'glyph'])
  })
})

describe('1.0.34 — telas, textos e versão', () => {
  it('botão no card, no capítulo e no tradutor; exportar PNG', () => {
    expect(read('apps/desktop/src/renderer/src/components/CardEditor.tsx')).toContain('ScriptRenderButton')
    expect(read('apps/desktop/src/renderer/src/components/WritingView.tsx')).toContain('ScriptRenderButton')
    expect(read('apps/desktop/src/renderer/src/components/LanguageView.tsx')).toContain('ScriptRenderButton')
    const modal = read('apps/desktop/src/renderer/src/components/ScriptRenderModal.tsx')
    expect(modal).toContain('data-script-export')
    expect(modal).toContain("toDataURL('image/png')")
  })

  it('textos pt/en e tutorial', () => {
    expect(ptFeatures['script.title']).toBeTruthy()
    expect(enFeatures['script.title']).toBeTruthy()
    expect(ptTutorial['tutorial.step.16.text']).toContain('Ver na escrita')
    expect(enTutorial['tutorial.step.16.text']).toContain('View in the script')
  })

  it('versão 1.0.34 no pacote, no lock (só campos do app) e no README', () => {
    const pkg = JSON.parse(read('package.json'))
    const lock = JSON.parse(read('package-lock.json'))
    expect(pkg.version).toBe('1.0.40')
    expect(lock.version).toBe('1.0.40')
    expect(lock.packages[''].version).toBe('1.0.40')
    expect(read('README.md')).toContain('Versão atual: **1.0.40**')
    expect(read('README.md')).toContain('Current version: **1.0.40**')
  })
})
