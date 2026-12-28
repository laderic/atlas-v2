import type { Book, Chapter } from '../types'
import { defaultBookDesign } from './bookDesign'
import { countWords } from './calendar'
import type { LastOpened } from './lastOpened'

/**
 * Prateleira "Seus livros" na home do mundo (1.0.29, pedido do laderic
 * com print de referência): as lombadas dos livros do mundo lado a
 * lado, um "+" para criar livro novo dali e, embaixo, a faixa
 * "Continuar [livro] · [capítulo]" com a contagem de palavras.
 *
 * A conta pura mora aqui. O ponto delicado é o modo jogador: a faixa
 * de continuar só aparece se o capítulo do registro (1.0.27) estiver
 * nas listas que a tela recebeu — e essas listas já vêm filtradas na
 * origem no modo jogador. Capítulo secreto, apagado ou de outro livro
 * não resolve, e o nome mostrado é sempre o do capítulo/livro
 * filtrado, nunca o título guardado no registro (que foi anotado no
 * modo mestre e poderia ser segredo).
 */

/** Um livro na prateleira, com os capítulos e o total de palavras. */
export interface ShelfBook {
  book: Book
  chapters: Chapter[]
  wordCount: number
}

/** Palavras do livro inteiro (soma dos capítulos recebidos). */
export function bookWordCount(chapters: Chapter[]): number {
  return chapters.reduce((sum, chapter) => sum + countWords(chapter.content), 0)
}

/** Monta a prateleira na ordem dos livros recebidos (criação). */
export function shelfBooks(books: Book[], chaptersByBook: Record<string, Chapter[]>): ShelfBook[] {
  return books.map((book) => {
    const chapters = chaptersByBook[book.id] ?? []
    return { book, chapters, wordCount: bookWordCount(chapters) }
  })
}

/** Alvo da faixa "Continuar [livro] · [capítulo]". */
export interface ShelfContinue {
  book: Book
  chapter: Chapter
  wordCount: number
}

/**
 * Resolve a faixa de continuar a partir do registro da 1.0.27: só
 * capítulo, e só se ele existir nas listas recebidas (filtradas no
 * modo jogador). Qualquer outra coisa — card, mapa, capítulo apagado
 * ou secreto fora da lista — devolve null e a faixa não aparece.
 */
export function resolveShelfContinue(
  shelf: ShelfBook[],
  lastOpened: LastOpened | null | undefined,
): ShelfContinue | null {
  if (!lastOpened || lastOpened.kind !== 'chapter') return null
  for (const entry of shelf) {
    const chapter = entry.chapters.find((c) => c.id === lastOpened.id)
    if (chapter) return { book: entry.book, chapter, wordCount: entry.wordCount }
  }
  return null
}

/**
 * Cores de lombada quando o livro ainda não tem cor de capa escolhida
 * (a cor padrão da capa é a mesma para todo livro novo, então ela
 * conta como "sem cor escolhida" e a paleta varia a prateleira):
 * tons de couro/tinta que combinam com o pergaminho e com o tema
 * escuro. A escolha é estável por livro (hash do id), então a
 * prateleira não muda de cor a cada abertura.
 */
export const SPINE_PALETTE = [
  '#7a3b2e',
  '#5d4a7a',
  '#2e5d4b',
  '#8a6d2f',
  '#3b4a7a',
  '#6e2f45',
  '#4a5d23',
  '#7a5230',
] as const

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/

/** Cor da lombada: a cor da capa do livro, ou uma da paleta pelo id. */
export function spineColor(book: Book): string {
  const cover = book.design?.cover?.bgColor
  const isDefault = cover?.toLowerCase() === defaultBookDesign().cover.bgColor.toLowerCase()
  if (cover && HEX_COLOR.test(cover) && !isDefault) return cover
  let hash = 0
  for (const ch of book.id) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0
  return SPINE_PALETTE[hash % SPINE_PALETTE.length]
}

/** Cor do título na lombada: a do texto da capa, ou pergaminho claro. */
export function spineTextColor(book: Book): string {
  const text = book.design?.cover?.textColor
  return text && HEX_COLOR.test(text) ? text : '#f3e9d2'
}

/**
 * Grossura da lombada pela contagem de palavras: livro curto é fino,
 * livro grosso é largo — preso entre 52 e 88 px para a prateleira não
 * deformar com um livro gigante ou vazio.
 */
export function spineWidth(wordCount: number): number {
  const width = 52 + Math.round(Math.sqrt(Math.max(0, wordCount)) / 4)
  return Math.min(88, Math.max(52, width))
}
