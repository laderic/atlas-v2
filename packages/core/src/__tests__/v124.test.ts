import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { enEditor, ptEditor } from '@atlas/core/locales/editorTools'
import { enTutorial, ptTutorial } from '@atlas/core/locales/tutorial'
import {
  findMatches,
  nextMatchIndex,
  prevMatchIndex,
  replaceAllInRange,
} from '@atlas/core/services/findReplace'

/**
 * 1.0.24 — procurar e substituir no card e no capítulo (ideia da
 * análise do Cythera): próximo/anterior, substituir um/todos,
 * diferenciar maiúsculas e a trava de trecho selecionado. A troca
 * entra como edição nativa do textarea (um Ctrl+Z desfaz).
 */

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const read = (rel: string) => readFileSync(join(root, rel), 'utf8').replace(/\r\n/g, '\n')

describe('1.0.24 — ocorrências', () => {
  it('acha todas, sem diferenciar maiúsculas por padrão', () => {
    const text = 'O Mago viu o mago. MAGO!'
    expect(findMatches(text, 'mago')).toEqual([
      { start: 2, end: 6 },
      { start: 13, end: 17 },
      { start: 19, end: 23 },
    ])
    expect(findMatches(text, 'Mago', { caseSensitive: true })).toEqual([{ start: 2, end: 6 }])
    expect(findMatches(text, '')).toEqual([])
    expect(findMatches(text, 'dragão')).toEqual([])
  })

  it('trava de trecho: só enxerga dentro da seleção', () => {
    const text = 'mago e mago e mago'
    expect(findMatches(text, 'mago', { range: { start: 7, end: 11 } })).toEqual([{ start: 7, end: 11 }])
    // Ocorrência cortada pela borda da trava não entra.
    expect(findMatches(text, 'mago', { range: { start: 8, end: 18 } })).toEqual([{ start: 14, end: 18 }])
  })

  it('próximo e anterior dão a volta', () => {
    const matches = findMatches('a a a', 'a')
    expect(nextMatchIndex(matches, 0)).toBe(0)
    expect(nextMatchIndex(matches, 1)).toBe(1)
    expect(nextMatchIndex(matches, 5)).toBe(0)
    expect(prevMatchIndex(matches, 5)).toBe(2)
    expect(prevMatchIndex(matches, 2)).toBe(0)
    expect(prevMatchIndex(matches, 0)).toBe(2)
    expect(nextMatchIndex([], 0)).toBe(-1)
    expect(prevMatchIndex([], 0)).toBe(-1)
  })
})

describe('1.0.24 — substituir todos', () => {
  it('troca todas e conta', () => {
    const result = replaceAllInRange('o mago e o Mago', 'mago', 'bruxo')
    expect(result.segment).toBe('o bruxo e o bruxo')
    expect(result.count).toBe(2)
    expect(result.range).toEqual({ start: 0, end: result.segment.length })
  })

  it('com a trava, o resto do texto não é tocado', () => {
    const text = 'mago fora. mago dentro. mago fora.'
    const result = replaceAllInRange(text, 'mago', 'bruxo', { range: { start: 11, end: 23 } })
    expect(result.segment).toBe('bruxo dentro.')
    expect(result.count).toBe(1)
    expect(result.range.start).toBe(11)
  })

  it('sem ocorrência, nada muda', () => {
    const result = replaceAllInRange('texto', 'nada', 'x')
    expect(result).toEqual({ segment: 'texto', count: 0, range: { start: 0, end: 5 } })
  })
})

describe('1.0.24 — barra no card e no capítulo', () => {
  it('botão, Ctrl+F e troca pela API do editor (Ctrl+Z desfaz) nas duas telas', () => {
    const bar = read('apps/desktop/src/renderer/src/components/FindReplaceBar.tsx')
    // 1.0.30: a troca entra pela API do editor rico, um passo de desfazer.
    expect(bar).toContain('el.replaceRange(range.start, range.end, value)')
    expect(bar).toContain('data-find-bar')
    for (const file of ['CardEditor.tsx', 'WritingView.tsx']) {
      const source = read(`apps/desktop/src/renderer/src/components/${file}`)
      expect(source, file).toContain('FindReplaceBar')
      expect(source, file).toContain("e.key.toLowerCase() === 'f'")
      expect(source, file).toContain("t('find.open')")
    }
  })

  it('textos pt/en e tutorial', () => {
    expect(Object.keys(enEditor).sort()).toEqual(Object.keys(ptEditor).sort())
    expect(ptTutorial['tutorial.step.4.text']).toContain('Procurar e substituir')
    expect(enTutorial['tutorial.step.4.text']).toContain('Find and replace')
  })
})

describe('1.0.24 — versão', () => {
  it('package, lock, README e CHANGELOG na 1.0.24', () => {
    expect(JSON.parse(read('package.json')).version).toBe('1.0.43')
    const lock = JSON.parse(read('package-lock.json'))
    expect(lock.version).toBe('1.0.43')
    expect(lock.packages[''].version).toBe('1.0.43')
    expect(read('README.md')).toContain('Versão atual: **1.0.43**')
    expect(read('README.md')).toContain('Current version: **1.0.43**')
    expect(read('CHANGELOG.md')).toContain('## 1.0.24')
  })
})
