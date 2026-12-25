/**
 * Palavra repetida (0.6.39): contagem no texto com lista própria de
 * sinônimos em português — aviso discreto, sem IA e sem popup sozinho.
 * Módulo puro (roda no renderer): quem chama decide onde mostrar.
 */
import type { RepeatedWord } from '../types'

function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
}

const STOPWORDS = new Set(
  (
    'a o e de do da dos das em no na nos nas um uma uns umas que com por para se ao aos à às ele ela eles elas ' +
    'seu sua seus suas meu minha foi era ser ter está estava como mais muito já não sim ou mas quando onde quem ' +
    'isso esse essa este esta aquele aquela lhe lhes me te nos vos eu você vocês nós sobre entre até depois antes ' +
    'também só apenas ainda assim então porque pois nem sem sob trás diante durante contra desde pelo pela pelos pelas ' +
    'the and of to in is was he she it they his her their with for on at by an be this that from or as were are had'
  ).split(' '),
)

/** Sinônimos próprios (lista pequena, sem IA) para as palavras que mais se repetem. */
export const SYNONYMS: Record<string, string[]> = {
  disse: ['falou', 'respondeu', 'murmurou', 'exclamou', 'sussurrou'],
  falou: ['disse', 'contou', 'respondeu', 'comentou'],
  olhou: ['encarou', 'observou', 'fitou', 'espiou', 'mirou'],
  viu: ['notou', 'percebeu', 'avistou', 'enxergou'],
  foi: ['seguiu', 'partiu', 'dirigiu-se', 'caminhou'],
  grande: ['enorme', 'imenso', 'vasto', 'colossal'],
  pequeno: ['miúdo', 'minúsculo', 'reduzido', 'singelo'],
  velho: ['antigo', 'idoso', 'ancião', 'gasto'],
  novo: ['recente', 'jovem', 'inédito'],
  medo: ['receio', 'pavor', 'temor', 'pânico'],
  casa: ['lar', 'moradia', 'residência', 'cabana'],
  cidade: ['vila', 'povoado', 'metrópole'],
  homem: ['sujeito', 'indivíduo', 'cidadão'],
  mulher: ['senhora', 'dama', 'moça'],
  olhos: ['olhar', 'vista', 'pupilas'],
  coração: ['peito', 'alma', 'íntimo'],
  noite: ['madrugada', 'escuridão', 'trevas'],
  dia: ['manhã', 'tarde', 'jornada'],
  caminho: ['estrada', 'trilha', 'rota', 'vereda'],
  porta: ['portão', 'entrada', 'soleira'],
  mão: ['palma', 'dedos', 'punho'],
  cabeça: ['mente', 'crânio', 'testa'],
  voz: ['tom', 'timbre', 'sussurro'],
  sorriso: ['risinho', 'sorriso largo', 'expressão'],
  corpo: ['tronco', 'figura', 'silhueta'],
  força: ['vigor', 'potência', 'energia'],
  luz: ['brilho', 'clarão', 'resplendor'],
  sombra: ['penumbra', 'escuridão', 'vulto'],
  vento: ['brisa', 'ventania', 'rajada'],
  água: ['rio', 'correnteza', 'lago'],
  fogo: ['chama', 'labareda', 'brasa'],
  terra: ['chão', 'solo', 'reino'],
  rei: ['monarca', 'soberano', 'majestade'],
  espada: ['lâmina', 'aço', 'arma'],
  cavalo: ['montaria', 'corcel', 'égua'],
  floresta: ['mata', 'bosque', 'selva'],
  montanha: ['pico', 'serra', 'cume'],
  repente: ['súbito', 'inesperado'],
  muito: ['bastante', 'demais', 'imensamente'],
  pouco: ['quase nada', 'escasso', 'raro'],
  sempre: ['toda vez', 'constantemente'],
  nunca: ['jamais', 'em tempo algum'],
  agora: ['neste instante', 'já'],
  depois: ['em seguida', 'mais tarde', 'logo após'],
  antes: ['anteriormente', 'outrora'],
  bonito: ['belo', 'formoso', 'encantador'],
  feio: ['horrendo', 'desagradável'],
  forte: ['robusto', 'poderoso', 'vigoroso'],
  fraco: ['frágil', 'débil', 'cansado'],
  rápido: ['veloz', 'ligeiro', 'apressado'],
  lento: ['devagar', 'pausado', 'moroso'],
  escuro: ['sombrio', 'tenebroso', 'nebuloso'],
  claro: ['luminoso', 'claro', 'nítido'],
  triste: ['melancólico', 'abatido', 'sombrio'],
  feliz: ['alegre', 'contente', 'radiante'],
  angry: ['furious', 'irate'],
  said: ['replied', 'murmured', 'exclaimed'],
  looked: ['gazed', 'stared', 'glanced'],
  big: ['huge', 'vast', 'enormous'],
  small: ['tiny', 'little', 'slight'],
}

/**
 * Palavras de conteúdo repetidas muitas vezes no texto: pelo menos
 * `minCount` vezes (padrão 4) e acima do esperado pelo tamanho.
 * Devolve as piores primeiro, com sinônimos quando a lista conhece.
 */
export function repeatedWords(text: string, minCount = 4, limit = 12): RepeatedWord[] {
  const clean = text.replace(/\|\|/g, ' ')
  const tokens = [...clean.matchAll(/[\p{L}][\p{L}'-]*/gu)].map((m) => ({
    raw: m[0],
    norm: normalize(m[0]),
    index: m.index ?? 0,
  }))
  const counts = new Map<string, { count: number; indexes: number[] }>()
  for (const token of tokens) {
    if (token.norm.length < 3 || STOPWORDS.has(token.norm)) continue
    const entry = counts.get(token.norm) ?? { count: 0, indexes: [] }
    entry.count += 1
    entry.indexes.push(token.index)
    counts.set(token.norm, entry)
  }
  // Texto curto: 4 repetições já chamam atenção. Texto longo: o limite
  // sobe com o tamanho para não virar lista de ruído.
  const threshold = Math.max(minCount, Math.floor(tokens.length / 400) + minCount - 1)
  const out: RepeatedWord[] = []
  for (const [word, entry] of counts) {
    if (entry.count < threshold) continue
    const snippets = entry.indexes.slice(0, 5).map((index) => {
      const start = Math.max(0, index - 40)
      const end = Math.min(clean.length, index + word.length + 40)
      return `${start > 0 ? '…' : ''}${clean.slice(start, end).replace(/\s+/g, ' ').trim()}${end < clean.length ? '…' : ''}`
    })
    out.push({ word, count: entry.count, synonyms: SYNONYMS[word] ?? [], snippets })
  }
  out.sort((a, b) => b.count - a.count || a.word.localeCompare(b.word))
  return out.slice(0, limit)
}
