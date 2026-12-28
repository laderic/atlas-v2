/**
 * Texto na escrita inventada (1.0.34, ideia da análise de
 * concorrentes do X — LoreOS ScriptForge): mostrar um texto do card
 * ou do capítulo desenhado com os símbolos da língua inventada do
 * mundo, para ver como ficaria escrito lá (handout, capa, inscrição).
 *
 * Regra pura: palavra do dicionário com símbolo próprio vira um
 * glifo só; o resto vai letra a letra pelo alfabeto (símbolo digitado
 * ou imagem). Letra sem símbolo aparece como ela mesma, marcada como
 * faltante — nunca inventada. Acento cai na letra-base (Ã usa o A) se
 * não houver símbolo próprio. Espaço, quebra e pontuação ficam.
 */
import type { LanguageLetter, LanguageWord } from '../types'
import { foldAutoLinkText } from './autoLink'

export type ScriptToken =
  | { kind: 'glyph'; source: string; symbol: string; mediaId: string | null; missing: boolean }
  | { kind: 'space' | 'newline' | 'punct'; text: string }

function baseLetter(char: string): string {
  return char
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
}

/** Quebra o texto em glifos da escrita inventada. */
export function renderScriptTokens(
  text: string,
  letters: readonly LanguageLetter[],
  words: readonly LanguageWord[] = [],
): ScriptToken[] {
  const letterByKey = new Map<string, LanguageLetter>()
  for (const letter of letters) {
    letterByKey.set(letter.letter.toUpperCase(), letter)
    const base = baseLetter(letter.letter)
    if (!letterByKey.has(base)) letterByKey.set(base, letter)
  }
  const wordByFolded = new Map<string, LanguageWord>()
  for (const word of words) {
    if (word.symbolMediaId) wordByFolded.set(foldAutoLinkText(word.word), word)
  }

  const tokens: ScriptToken[] = []
  const parts = text.split(/(\s+|[^\p{L}\p{N}\s]+)/u).filter((part) => part !== '')
  for (const part of parts) {
    if (/^\s+$/.test(part)) {
      for (const char of part) tokens.push({ kind: char === '\n' ? 'newline' : 'space', text: char })
      continue
    }
    if (!/^[\p{L}\p{N}]+$/u.test(part)) {
      tokens.push({ kind: 'punct', text: part })
      continue
    }
    const wordEntry = wordByFolded.get(foldAutoLinkText(part))
    if (wordEntry?.symbolMediaId) {
      tokens.push({ kind: 'glyph', source: part, symbol: '', mediaId: wordEntry.symbolMediaId, missing: false })
      continue
    }
    for (const char of part) {
      if (/^\p{N}$/u.test(char)) {
        tokens.push({ kind: 'punct', text: char })
        continue
      }
      const entry = letterByKey.get(char.toUpperCase()) ?? letterByKey.get(baseLetter(char))
      if (entry && (entry.symbol || entry.mediaId)) {
        tokens.push({ kind: 'glyph', source: char, symbol: entry.symbol, mediaId: entry.mediaId, missing: false })
      } else {
        tokens.push({ kind: 'glyph', source: char, symbol: char, mediaId: null, missing: true })
      }
    }
  }
  return tokens
}

/** Quantos glifos faltam símbolo (para avisar na tela). */
export function missingGlyphCount(tokens: readonly ScriptToken[]): number {
  return tokens.filter((token) => token.kind === 'glyph' && token.missing).length
}
