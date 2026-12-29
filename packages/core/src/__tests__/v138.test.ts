import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { docFromText, docInlineSegments, docText, setBodyText } from '@atlas/core/services/content'

/**
 * 1.0.38 — só dava para escrever segurando o mouse (print do laderic):
 * o editor rico (contenteditable) do card morava dentro de um <label>
 * junto dos botões da barra. Ao soltar o clique no texto, o navegador
 * entregava o foco ao primeiro botão do label ("Marcar trecho
 * secreto"); com o mouse pressionado o foco ainda estava no editor,
 * por isso segurar funcionava. Card e capítulo agora usam <div> em
 * volta do editor, que já tem aria-label próprio.
 */

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const read = (rel: string) => readFileSync(join(root, rel), 'utf8').replace(/\r\n/g, '\n')

describe('1.0.38 — foco do editor ao soltar o mouse', () => {
  it('editor do card não mora dentro de label com botões', () => {
    const cardEditor = read('apps/desktop/src/renderer/src/components/CardEditor.tsx')
    expect(cardEditor).toContain('<div className="relative flex flex-col gap-1 text-sm">')
    expect(cardEditor).not.toContain('<label className="relative flex flex-col gap-1 text-sm">')
    expect(cardEditor).toContain('<RichTextEditor')
    expect(cardEditor).toContain("aria-label={t('cardeditor.textAria')}")
  })

  it('editor do capítulo também não mora dentro de label', () => {
    const writing = read('apps/desktop/src/renderer/src/components/WritingView.tsx')
    expect(writing).toContain('<div className="relative flex min-h-0 flex-1 flex-col">')
    expect(writing).not.toContain('<label className="relative flex min-h-0 flex-1 flex-col">')
    expect(writing).toContain('<RichTextEditor')
    expect(writing).toContain("aria-label={t('writing.editor.textAria')}")
  })

  it('Enter no fim do card não some: linha vazia final volta no texto', () => {
    const doc = setBodyText(docFromText('solto e escrevo'), 'solto e escrevo\n')
    expect(docText(doc)).toBe('solto e escrevo\n')
    expect(docInlineSegments(doc).map((s) => s.text).join('')).toBe('solto e escrevo\n')
    const two = setBodyText(doc, 'solto e escrevo\nsegunda linha')
    expect(docText(two)).toBe('solto e escrevo\nsegunda linha')
    expect(docText(docFromText(''))).toBe('')
  })

  it('versão 1.0.39 no package e no lock (só campos do app)', () => {
    const pkg = JSON.parse(read('package.json'))
    const lock = JSON.parse(read('package-lock.json'))
    expect(pkg.version).toBe('1.0.41')
    expect(lock.version).toBe('1.0.41')
    expect(lock.packages[''].version).toBe('1.0.41')
  })
})
