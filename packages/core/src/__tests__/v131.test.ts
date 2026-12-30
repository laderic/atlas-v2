import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { enEditor, ptEditor } from '@atlas/core/locales/editorTools'
import { enTutorial, ptTutorial } from '@atlas/core/locales/tutorial'
import { countWords } from '@atlas/core/services/calendar'
import { layoutBook } from '@atlas/core/services/bookLayout'
import { defaultBookDesign } from '@atlas/core/services/bookDesign'
import { epubParagraphHtml } from '@atlas/core/services/bookExport'
import {
  applyHeading,
  headingLevelAt,
  headingLevelOfLine,
  stripTextFormat,
} from '@atlas/core/services/textFormat'

/**
 * 1.0.31 — títulos de verdade H1/H2/H3 (o laderic quis os dois:
 * tamanho por trecho E títulos). Vale para a linha do cursor ou as
 * linhas da seleção, com visual de título enquanto escreve, na Wiki,
 * na leitura do modo jogador e no livro. A marca é o `# ` no começo
 * da linha, como no Markdown — save antigo abre igual, e `#tag`
 * continua sendo tag.
 */

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const read = (rel: string) => readFileSync(join(root, rel), 'utf8').replace(/\r\n/g, '\n')

describe('1.0.31 — título: aplicar e tirar', () => {
  it('H1 na linha do cursor, resto intacto', () => {
    const text = 'Era uma vez\nA torre\nO mago subiu.'
    const edit = applyHeading(text, 13, 13, 1)
    expect(edit.text).toBe('Era uma vez\n# A torre\nO mago subiu.')
  })

  it('H2/H3 e troca de nível sem duplicar prefixo', () => {
    expect(applyHeading('A torre', 2, 2, 2).text).toBe('## A torre')
    expect(applyHeading('## A torre', 4, 4, 3).text).toBe('### A torre')
    expect(applyHeading('### A torre', 4, 4, 1).text).toBe('# A torre')
  })

  it('Parágrafo tira o título', () => {
    expect(applyHeading('# A torre\ntexto', 3, 3, null).text).toBe('A torre\ntexto')
  })

  it('seleção de várias linhas titula cada uma', () => {
    const edit = applyHeading('um\ndois\ntrês', 0, 8, 2)
    expect(edit.text).toBe('## um\n## dois\ntrês')
  })

  it('linha vazia com cursor ganha o prefixo e o cursor cai depois dele', () => {
    const edit = applyHeading('antes\n\ndepois', 6, 6, 1)
    expect(edit.text).toBe('antes\n# \ndepois')
    expect(edit.start).toBe(8)
  })

  it('#tag não é título e # no meio da linha também não', () => {
    expect(headingLevelOfLine('#vivo')).toBeNull()
    expect(headingLevelOfLine('a # torre')).toBeNull()
    expect(headingLevelOfLine('# Torre')).toBe(1)
    expect(headingLevelOfLine('#### Torre')).toBeNull()
    expect(headingLevelAt('texto\n## Meio\nfim', 8)).toBe(2)
  })

  it('prefixo não conta como palavra e some do texto limpo', () => {
    expect(countWords('# A torre\nO {+mago+} subiu')).toBe(5)
    expect(stripTextFormat('## A {+torre+}\ntexto')).toBe('A torre\ntexto')
  })
})

describe('1.0.31 — título: livro e EPUB', () => {
  it('diagramação coloca o título maior e em negrito, sem o #', () => {
    const design = defaultBookDesign()
    const result = layoutBook({
      title: 'Livro',
      author: 'Autor',
      chapters: [{ id: 'c1', title: 'Capítulo', content: 'Texto antes.\n# A grande torre\nTexto depois do título.' }],
      imagesByChapter: {},
      design,
      labels: { toc: 'Sumário', chapter: 'Capítulo' },
      measure: (text, sizePt) => text.length * sizePt * 0.18,
    })
    const lines = result.pages.flatMap((p) => p.lines)
    const heading = lines.find((l) => l.text.includes('grande torre'))
    expect(heading?.bold).toBe(true)
    expect(heading?.sizePt).toBeGreaterThan(design.fontSizePt)
    expect(lines.some((l) => l.text.startsWith('#'))).toBe(false)
  })

  it('EPUB sai com h2/h3/h4 e sem o #', () => {
    expect(epubParagraphHtml('# A torre')).toBe('    <h2>A torre</h2>')
    expect(epubParagraphHtml('## A torre')).toBe('    <h3>A torre</h3>')
    expect(epubParagraphHtml('### A {+torre+}')).toContain('<h4>A <span')
    expect(epubParagraphHtml('texto comum')).toBe('    <p>texto comum</p>')
  })
})

describe('1.0.31 — título: telas, textos e versão', () => {
  it('botões H1/H2/H3/Parágrafo na barra, editor e leitura com data-heading', () => {
    const toolbar = read('apps/desktop/src/renderer/src/components/FormatToolbar.tsx')
    expect(toolbar).toContain('data-format-heading')
    expect(toolbar).toContain('applyHeading')
    const editor = read('apps/desktop/src/renderer/src/components/RichTextEditor.tsx')
    expect(editor).toContain('dataset.heading')
    expect(editor).toContain('HEADING_SCALE')
    expect(read('apps/desktop/src/renderer/src/components/WikiView.tsx')).toContain('data-heading')
    expect(read('apps/desktop/src/renderer/src/components/CardEditor.tsx')).toContain('data-heading')
  })

  it('textos pt/en e tutorial contam a novidade', () => {
    expect(ptEditor['format.paragraph']).toBe('Parágrafo')
    expect(enEditor['format.paragraph']).toBe('Paragraph')
    expect(ptTutorial['tutorial.step.3.text']).toContain('Título — Parágrafo, H1, H2, H3')
    expect(enTutorial['tutorial.step.3.text']).toContain('Heading buttons')
  })

  it('versão 1.0.31 no pacote, no lock (só campos do app) e no README', () => {
    const pkg = JSON.parse(read('package.json'))
    const lock = JSON.parse(read('package-lock.json'))
    expect(pkg.version).toBe('1.0.43')
    expect(lock.version).toBe('1.0.43')
    expect(lock.packages[''].version).toBe('1.0.43')
    expect(read('README.md')).toContain('Versão atual: **1.0.43**')
    expect(read('README.md')).toContain('Current version: **1.0.43**')
  })
})
