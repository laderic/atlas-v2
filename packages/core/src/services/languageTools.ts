/**
 * Tradutor simples e gerador de nomes da língua inventada (0.6.39) —
 * módulos puros (rodam no renderer): frase a frase pelo dicionário,
 * palavra sem tradução marcada, nomes com as sílabas da língua.
 */
import type { LanguageWord } from '../types'

function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

export interface TranslationToken {
  original: string
  translated: string | null
}

/**
 * Traduz frase a frase pelo dicionário. `toInvented`: significado ->
 * palavra da língua; senão palavra da língua -> significado. Casa sem
 * acento nem maiúscula, tenta a expressão mais longa primeiro
 * (significado com várias palavras) e marca o que não conhece com
 * `translated: null` — nunca inventa tradução.
 */
export function translatePhrase(
  words: LanguageWord[],
  phrase: string,
  toInvented: boolean,
): TranslationToken[] {
  const entries = words
    .map((w) => ({
      from: normalize(toInvented ? w.meaning : w.word),
      to: toInvented ? w.word : w.meaning,
    }))
    .filter((e) => e.from && e.to)
    .sort((a, b) => b.from.split(' ').length - a.from.split(' ').length)
  const tokens = phrase.split(/\s+/).filter(Boolean)
  const out: TranslationToken[] = []
  let i = 0
  while (i < tokens.length) {
    const clean = (t: string) => normalize(t.replace(/[^\p{L}\p{N}'-]/gu, ''))
    let matched: { entry: (typeof entries)[number]; length: number } | null = null
    for (const entry of entries) {
      const parts = entry.from.split(' ')
      if (i + parts.length > tokens.length) continue
      const slice = tokens.slice(i, i + parts.length).map(clean).join(' ')
      if (slice === entry.from) {
        matched = { entry, length: parts.length }
        break
      }
    }
    if (matched) {
      out.push({ original: tokens.slice(i, i + matched.length).join(' '), translated: matched.entry.to })
      i += matched.length
    } else {
      out.push({ original: tokens[i], translated: null })
      i += 1
    }
  }
  return out
}

/** Sílabas simples de uma palavra (consoantes + vogal), para o gerador. */
export function syllablesOf(word: string): string[] {
  const clean = normalize(word).replace(/[^a-z]/g, '')
  const parts = clean.match(/[^aeiou]*[aeiou]+(?:[^aeiou](?![aeiou]))?/g) ?? []
  return parts.filter((p) => p.length >= 2)
}

/**
 * Gera nomes com os sons da língua: sílabas tiradas das palavras do
 * dicionário (sem dicionário, sílabas genéricas de fantasia).
 * `random` injetável para teste.
 */
export function generateLanguageNames(
  words: LanguageWord[],
  count = 8,
  random: () => number = Math.random,
): string[] {
  const pool = [...new Set(words.flatMap((w) => syllablesOf(w.word)))]
  const syllables = pool.length >= 4 ? pool : ['ka', 'ren', 'tha', 'mor', 'sel', 'vi', 'an', 'dor', 'lia', 'fen', 'gar', 'ith']
  const pick = () => syllables[Math.floor(random() * syllables.length)]
  const names = new Set<string>()
  let guard = 0
  while (names.size < count && guard < count * 30) {
    guard += 1
    const parts = 2 + Math.floor(random() * 2)
    const raw = Array.from({ length: parts }, pick).join('')
    const name = raw.charAt(0).toUpperCase() + raw.slice(1)
    if (name.length >= 3) names.add(name)
  }
  return [...names]
}
