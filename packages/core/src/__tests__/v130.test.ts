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
  applySpanSize,
  parseSpanRuns,
  spanSizeAt,
  stripSpanMarkers,
} from '@atlas/core/services/textFormat'

/**
 * 1.0.30 — tamanho de letra por trecho selecionado (pedido do laderic
 * testando o Aa: "so aumenta o texto todo e n amenta so uma parte").
 * Selecionar um pedaço e deixar só ele pequeno/grande/maior; o resto
 * fica como estava. A marca mora no próprio texto ({+…+}), como o
 * segredo ||…|| — save antigo abre igual. O editor virou
 * contenteditable (cursor certo com linha mais alta) com desfazer
 * próprio: um Ctrl+Z desfaz a aplicação inteira.
 */

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const read = (rel: string) => readFileSync(join(root, rel), 'utf8').replace(/\r\n/g, '\n')

describe('1.0.30 — trecho: aplicar e tirar tamanho', () => {
  it('grande só no trecho selecionado, resto intacto', () => {
    const edit = applySpanSize('o mago fugiu para a torre', 2, 6, 'grande')
    expect(edit.text).toBe('o {+mago+} fugiu para a torre')
    expect(edit.text.slice(edit.start, edit.end)).toBe('mago')
  })

  it('pequeno e maior usam os marcadores deles', () => {
    expect(applySpanSize('abc def', 4, 7, 'pequeno').text).toBe('abc {-def-}')
    expect(applySpanSize('abc def', 4, 7, 'maior').text).toBe('abc {++def++}')
  })

  it('aplicar de novo troca o tamanho, nunca aninha', () => {
    const once = applySpanSize('o mago fugiu', 2, 6, 'grande')
    const twice = applySpanSize(once.text, once.start, once.end, 'pequeno')
    expect(twice.text).toBe('o {-mago-} fugiu')
  })

  it('normal tira a marca do trecho onde a seleção está', () => {
    const text = 'o {+mago+} fugiu'
    expect(applySpanSize(text, 4, 8, null).text).toBe('o mago fugiu')
    // Cursor dentro do trecho também tira.
    expect(applySpanSize(text, 6, 6, null).text).toBe('o mago fugiu')
  })

  it('seleção de várias linhas marca cada linha por si', () => {
    const edit = applySpanSize('linha um\nlinha dois\nlinha três', 6, 20, 'grande')
    expect(edit.text).toBe('linha {+um+}\n{+linha dois+}\nlinha três')
  })

  it('espaço nas bordas fica fora da marca', () => {
    expect(applySpanSize('o mago fugiu', 1, 7, 'grande').text).toBe('o {+mago+} fugiu')
  })

  it('sem seleção, insere o par com o cursor no meio', () => {
    const edit = applySpanSize('o mago', 6, 6, 'grande')
    expect(edit.text).toBe('o mago{++}')
    expect(edit.start).toBe(8)
  })

  it('spanSizeAt acha o tamanho da seleção', () => {
    expect(spanSizeAt('o {+mago+} fugiu', 4, 8)).toBe('grande')
    expect(spanSizeAt('o {+mago+} fugiu', 10, 15)).toBeNull()
  })
})

describe('1.0.30 — trecho: leitura dos marcadores', () => {
  it('pedaços juntam de volta o texto cru, caractere a caractere', () => {
    const text = 'antes {-pequeno-} meio {+grande+} e {++maior++} fim'
    expect(parseSpanRuns(text).map((r) => r.text).join('')).toBe(text)
    expect(parseSpanRuns(text).filter((r) => r.size && !r.marker).map((r) => [r.text, r.size])).toEqual([
      ['pequeno', 'pequeno'],
      ['grande', 'grande'],
      ['maior', 'maior'],
    ])
  })

  it('marcador sem fechamento ou vazio é texto comum', () => {
    expect(stripSpanMarkers('escrevi {+ solto')).toBe('escrevi {+ solto')
    expect(stripSpanMarkers('vazio {++} aqui')).toBe('vazio {++} aqui')
    expect(stripSpanMarkers('sem marca nenhuma')).toBe('sem marca nenhuma')
  })

  it('stripSpanMarkers tira só os marcadores', () => {
    expect(stripSpanMarkers('o {+mago-} fugiu')).toBe('o {+mago-} fugiu')
    expect(stripSpanMarkers('o {+mago+} e {-o gato-}')).toBe('o mago e o gato')
  })

  it('marcador não conta como palavra', () => {
    expect(countWords('o {+mago grande+} fugiu')).toBe(4)
    expect(countWords('texto velho sem marca')).toBe(4)
  })
})

describe('1.0.30 — trecho: livro e EPUB', () => {
  it('diagramação coloca o trecho maior e o pequeno menor, sem marcadores', () => {
    const design = defaultBookDesign()
    const result = layoutBook({
      title: 'Livro',
      author: 'Autor',
      chapters: [{ id: 'c1', title: 'Capítulo', content: 'antes {+bem grande+} meio {-pequenino-} fim do parágrafo.' }],
      imagesByChapter: {},
      design,
      labels: { toc: 'Sumário', chapter: 'Capítulo' },
      measure: (text, sizePt) => text.length * sizePt * 0.18,
    })
    const lines = result.pages.flatMap((p) => p.lines)
    const grande = lines.find((l) => l.text.includes('grande'))
    const pequeno = lines.find((l) => l.text.includes('pequenino'))
    expect(grande?.sizePt).toBeGreaterThan(design.fontSizePt)
    expect(pequeno?.sizePt).toBeLessThan(design.fontSizePt)
    expect(lines.some((l) => l.text.includes('{'))).toBe(false)
  })

  it('EPUB sai com font-size no trecho e sem marcadores', () => {
    const html = epubParagraphHtml('antes {+grande+} e {-pequeno-}')
    expect(html).toContain('font-size:1.25em')
    expect(html).toContain('font-size:0.85em')
    expect(html).not.toContain('{+')
    expect(html).not.toContain('{-')
  })
})

describe('1.0.30 — trecho: telas, textos e versão', () => {
  it('editor rico no card e no capítulo, com a barra de trecho', () => {
    const card = read('apps/desktop/src/renderer/src/components/CardEditor.tsx')
    const writing = read('apps/desktop/src/renderer/src/components/WritingView.tsx')
    for (const src of [card, writing]) {
      expect(src).toContain('<RichTextEditor')
      expect(src).toContain('<FormatToolbar')
      expect(src).toContain('spellCheck')
      expect(src).toContain('lang={locale}')
    }
    const editor = read('apps/desktop/src/renderer/src/components/RichTextEditor.tsx')
    expect(editor).toContain('contentEditable')
    expect(editor).toContain('undoStack')
    expect(editor).toContain("e.key.toLowerCase() === 'z'")
    const toolbar = read('apps/desktop/src/renderer/src/components/FormatToolbar.tsx')
    expect(toolbar).toContain('data-format-toolbar')
    expect(toolbar).toContain('applySpanSize')
  })

  it('leitura (Wiki e modo jogador) mostra o tamanho sem marcadores', () => {
    const wiki = read('apps/desktop/src/renderer/src/components/WikiView.tsx')
    const card = read('apps/desktop/src/renderer/src/components/CardEditor.tsx')
    expect(wiki).toContain('<FormattedTextNode')
    expect(card).toContain('<FormattedTextNode')
    const hover = read('apps/desktop/src/renderer/src/components/MentionHover.tsx')
    expect(hover).toContain('data-span-size')
    expect(hover).not.toContain('MentionTextarea')
  })

  it('textos pt/en e tutorial contam a novidade', () => {
    expect(ptEditor['format.large']).toBe('Grande')
    expect(enEditor['format.large']).toBe('Large')
    expect(ptTutorial['tutorial.step.3.text']).toContain('Trecho — Pequeno, Normal, Grande, Maior')
    expect(enTutorial['tutorial.step.3.text']).toContain('Selection buttons')
  })

  it('versão 1.0.30 no pacote, no lock (só campos do app) e no README', () => {
    const pkg = JSON.parse(read('package.json'))
    const lock = JSON.parse(read('package-lock.json'))
    expect(pkg.version).toBe('1.0.36')
    expect(lock.version).toBe('1.0.36')
    expect(lock.packages[''].version).toBe('1.0.36')
    expect(read('README.md')).toContain('Versão atual: **1.0.36**')
    expect(read('README.md')).toContain('Current version: **1.0.36**')
  })
})
