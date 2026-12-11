/**
 * Corretor ortográfico (0.6.6): a lógica pura do menu de contexto do
 * botão direito — sem Electron aqui, para o Vitest conseguir testar.
 * O processo principal (`apps/desktop/src/main/index.ts`) só traduz a
 * lista devolvida por `buildSpellcheckMenuItems` para itens de `Menu`
 * do Electron (com os cliques em `replaceMisspelling` e
 * `addWordToSpellCheckerDictionary`).
 */

/** Idioma do corretor: o app é em português e o dicionário é pt-BR. */
export const SPELLCHECK_LANGUAGE = 'pt-BR'

/** Quantas sugestões, no máximo, o menu mostra para a palavra errada. */
export const MAX_SPELLCHECK_SUGGESTIONS = 5

export type SpellcheckEditFlags = {
  canCut: boolean
  canCopy: boolean
  canPaste: boolean
  canSelectAll: boolean
}

export type SpellcheckMenuItem =
  | { kind: 'suggestion'; label: string; suggestion: string }
  | { kind: 'add-word'; label: string; word: string }
  | { kind: 'separator' }
  | { kind: 'cut' | 'copy' | 'paste' | 'select-all'; label: string; enabled: boolean }

/**
 * Monta os itens do menu de contexto de um campo editável, a partir do
 * que o Chromium apurou no clique direito (`context-menu` do Electron):
 * - palavra errada com sugestões → uma entrada por sugestão (no máximo
 *   5, sem repetidas e sem a própria palavra) e "Adicionar ao
 *   dicionário" para ensinar o corretor (nome próprio de fantasia, por
 *   exemplo);
 * - sempre as ações de edição (Recortar/Copiar/Colar/Selecionar tudo),
 *   ligadas ou desligadas conforme o que dá para fazer ali.
 * Sem palavra errada, só saem as ações de edição — sem separador solto.
 */
export function buildSpellcheckMenuItems(params: {
  misspelledWord: string
  dictionarySuggestions: string[]
  editFlags: SpellcheckEditFlags
}): SpellcheckMenuItem[] {
  const word = params.misspelledWord.trim()
  const seen = new Set<string>()
  const suggestions: string[] = []
  if (word) {
    for (const raw of params.dictionarySuggestions) {
      const suggestion = raw.trim()
      if (!suggestion || suggestion === word || seen.has(suggestion)) continue
      seen.add(suggestion)
      suggestions.push(suggestion)
      if (suggestions.length >= MAX_SPELLCHECK_SUGGESTIONS) break
    }
  }
  const items: SpellcheckMenuItem[] = suggestions.map((suggestion) => ({
    kind: 'suggestion',
    label: suggestion,
    suggestion,
  }))
  if (word) {
    items.push({ kind: 'add-word', label: `Adicionar "${word}" ao dicionário`, word })
  }
  const editItems: SpellcheckMenuItem[] = [
    { kind: 'cut', label: 'Recortar', enabled: params.editFlags.canCut },
    { kind: 'copy', label: 'Copiar', enabled: params.editFlags.canCopy },
    { kind: 'paste', label: 'Colar', enabled: params.editFlags.canPaste },
    { kind: 'select-all', label: 'Selecionar tudo', enabled: params.editFlags.canSelectAll },
  ]
  if (items.length > 0) items.push({ kind: 'separator' })
  items.push(...editItems)
  return items
}
