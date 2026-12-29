import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import type { Book, Chapter } from '@atlas/core/types'
import { enHome, ptHome } from '@atlas/core/locales/home'
import { enTutorial, ptTutorial } from '@atlas/core/locales/tutorial'
import { defaultBookDesign } from '@atlas/core/services/bookDesign'
import {
  bookWordCount,
  resolveShelfContinue,
  shelfBooks,
  spineColor,
  spineTextColor,
  spineWidth,
  SPINE_PALETTE,
} from '@atlas/core/services/bookShelf'

/**
 * 1.0.29 — prateleira "Seus livros" na home do mundo (pedido do
 * laderic com print de referência): lombadas lado a lado com título
 * na vertical e cor/arte da capa, "+" para criar livro novo dali e a
 * faixa "Continuar [livro] · [capítulo]" com a contagem de palavras,
 * voltando ao capítulo onde parou (registro da 1.0.27 validado contra
 * as listas filtradas — no modo jogador, capítulo secreto não
 * aparece nem pelo nome, e criar livro não aparece).
 */

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const read = (rel: string) => readFileSync(join(root, rel), 'utf8').replace(/\r\n/g, '\n')

function book(id: string, title: string, bgColor?: string): Book {
  const design = defaultBookDesign()
  if (bgColor) design.cover.bgColor = bgColor
  return {
    id,
    worldId: 'w1',
    title,
    author: '',
    synopsis: '',
    coverMediaId: null,
    backMediaId: null,
    design,
    isbn: '',
    catalog: {
      includeInBook: false, author: '', title: '', subtitle: '', city: '',
      publisher: '', year: '', pages: 0, subjects: '', cdd: '', cdu: '',
    },
    createdAt: 1,
    updatedAt: 1,
  }
}

function chapter(id: string, bookId: string, title: string, content: string): Chapter {
  return { id, bookId, title, content, position: 0, createdAt: 1, updatedAt: 1 }
}

describe('1.0.29 — prateleira: contagem e ordem', () => {
  it('palavras do livro somam os capítulos; prateleira mantém a ordem', () => {
    const a = book('b1', 'A Torre')
    const b = book('b2', 'O Rio')
    const shelf = shelfBooks([a, b], {
      b1: [chapter('c1', 'b1', 'Um', 'o mago subiu'), chapter('c2', 'b1', 'Dois', 'e desceu correndo')],
      b2: [],
    })
    expect(shelf.map((e) => e.book.id)).toEqual(['b1', 'b2'])
    expect(shelf[0].wordCount).toBe(6)
    expect(shelf[1].wordCount).toBe(0)
    expect(bookWordCount([])).toBe(0)
  })

  it('grossura da lombada cresce com as palavras, presa nos limites', () => {
    expect(spineWidth(0)).toBe(52)
    expect(spineWidth(10_000)).toBeGreaterThan(spineWidth(100))
    expect(spineWidth(10_000_000)).toBe(88)
  })
})

describe('1.0.29 — faixa de continuar validada (modo jogador)', () => {
  const shelf = shelfBooks([book('b1', 'A Torre')], {
    b1: [chapter('c1', 'b1', 'Capítulo 1', 'o mago subiu a torre')],
  })

  it('capítulo do registro resolve com livro, capítulo e palavras', () => {
    const target = resolveShelfContinue(shelf, {
      kind: 'chapter', worldId: 'w1', id: 'c1', title: 'nome velho', at: 1,
    })
    expect(target?.book.title).toBe('A Torre')
    expect(target?.chapter.title).toBe('Capítulo 1')
    expect(target?.wordCount).toBe(5)
  })

  it('capítulo fora da lista (secreto filtrado ou apagado) não aparece', () => {
    expect(
      resolveShelfContinue(shelf, { kind: 'chapter', worldId: 'w1', id: 'secreto', title: 'Segredo', at: 1 }),
    ).toBeNull()
    expect(resolveShelfContinue([], { kind: 'chapter', worldId: 'w1', id: 'c1', title: 'x', at: 1 })).toBeNull()
  })

  it('card, mapa e registro vazio não viram faixa de livro', () => {
    expect(resolveShelfContinue(shelf, { kind: 'card', worldId: 'w1', id: 'c1', title: 'x', at: 1 })).toBeNull()
    expect(resolveShelfContinue(shelf, { kind: 'map', worldId: 'w1', id: 'c1', title: 'x', at: 1 })).toBeNull()
    expect(resolveShelfContinue(shelf, undefined)).toBeNull()
    expect(resolveShelfContinue(shelf, null)).toBeNull()
  })
})

describe('1.0.29 — cor da lombada', () => {
  it('cor escolhida na capa manda; padrão ou lixo cai na paleta estável', () => {
    expect(spineColor(book('b1', 'A', '#7a3b2e'))).toBe('#7a3b2e')
    const padrao = book('b1', 'A')
    expect(SPINE_PALETTE).toContain(spineColor(padrao))
    expect(spineColor(padrao)).toBe(spineColor(book('b1', 'Outro título')))
    expect(SPINE_PALETTE).toContain(spineColor(book('b2', 'B', 'vermelho')))
    expect(spineTextColor(book('b1', 'A'))).toBe(defaultBookDesign().cover.textColor)
  })
})

describe('1.0.29 — tela, textos, tutorial e versão', () => {
  it('prateleira na home, lombada e "+" abrem na Escrita, jogador sem criar', () => {
    const shelf = read('apps/desktop/src/renderer/src/components/BooksShelf.tsx')
    expect(shelf).toContain('data-books-shelf')
    expect(shelf).toContain('data-book-spine')
    expect(shelf).toContain('data-shelf-new')
    expect(shelf).toContain('data-shelf-continue')
    expect(shelf).toContain("writingMode: 'vertical-rl'")
    expect(shelf).toContain('resolveShelfContinue')
    expect(shelf).toContain('!readOnly')
    const home = read('apps/desktop/src/renderer/src/components/WorldHome.tsx')
    expect(home).toContain('<BooksShelf')
    expect(home).toContain("lastOpened.kind !== 'chapter'")
    expect(read('apps/desktop/src/renderer/src/App.tsx')).toContain('onOpenBook={openBook}')
    expect(read('apps/desktop/src/renderer/src/components/WritingView.tsx')).toContain('focusBook')
    expect(Object.keys(enHome).sort()).toEqual(Object.keys(ptHome).sort())
    expect(ptHome['home.shelf.title']).toBe('Seus livros')
    expect(enHome['home.shelf.title']).toBe('Your books')
    expect(ptTutorial['tutorial.step.2.text']).toContain('prateleira Seus livros')
    expect(enTutorial['tutorial.step.2.text']).toContain('Your books shelf')
    expect(ptTutorial['tutorial.step.17.text']).toContain('Seus livros')
    expect(enTutorial['tutorial.step.17.text']).toContain('Your books')
  })

  it('package, lock, README e CHANGELOG na 1.0.29', () => {
    expect(JSON.parse(read('package.json')).version).toBe('1.0.38')
    const lock = JSON.parse(read('package-lock.json'))
    expect(lock.version).toBe('1.0.38')
    expect(lock.packages[''].version).toBe('1.0.38')
    expect(read('README.md')).toContain('Versão atual: **1.0.38**')
    expect(read('README.md')).toContain('Current version: **1.0.38**')
    expect(read('CHANGELOG.md')).toContain('## 1.0.29')
  })
})
