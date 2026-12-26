import { useMemo } from 'react'
import { create } from 'zustand'
import { buildAutoLinkIndex, type AutoLinkCardRef, type AutoLinkIndex } from '@atlas/core/browser'

/**
 * Ligação automática de nomes/apelidos (0.6.48): ligada por padrão,
 * desligável nas Configurações (appSettings `autolink.enabled`, o
 * mesmo mecanismo do som dos dados). Desligar vale na hora em todas
 * as superfícies — card, capítulo e Wiki leem daqui. A busca e a
 * sugestão do `@` pelo apelido continuam valendo desligada.
 */
interface AutoLinkState {
  loaded: boolean
  enabled: boolean
  load: () => Promise<void>
  setEnabled: (enabled: boolean) => Promise<void>
}

export const useAutoLink = create<AutoLinkState>()((set) => ({
  loaded: false,
  enabled: true,

  load: async () => {
    try {
      const result = await window.atlas.appSettings.get('autolink.enabled')
      set({ enabled: !(result.ok && result.data === '0'), loaded: true })
    } catch {
      set({ loaded: true })
    }
  },

  setEnabled: async (enabled) => {
    set({ enabled })
    try {
      await window.atlas.appSettings.set('autolink.enabled', enabled ? '1' : '0')
    } catch {
      // Sem banco por perto, a escolha vale só nesta abertura.
    }
  },
}))

/**
 * Índice de ligação do mundo, pré-computado e memoizado pela lista de
 * cards: digitar não reconstrói o índice (só segmenta o texto), e
 * desligar nas Configurações devolve `null` — nada liga sozinho.
 * No modo jogador a lista já vem filtrada do main (card secreto
 * fora, apelido limpo), então segredo nunca entra no índice.
 */
export function useAutoLinkIndex(cards: readonly AutoLinkCardRef[]): AutoLinkIndex | null {
  const enabled = useAutoLink((s) => s.enabled)
  return useMemo(() => (enabled ? buildAutoLinkIndex(cards) : null), [enabled, cards])
}
