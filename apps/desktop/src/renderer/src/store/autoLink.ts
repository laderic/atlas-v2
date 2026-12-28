import { useMemo } from 'react'
import { create } from 'zustand'
import { autoLinkSignature, buildAutoLinkIndex, type AutoLinkCardRef, type AutoLinkIndex } from '@atlas/core/browser'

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
 * Índice de ligação do mundo, pré-computado e memoizado pela
 * assinatura (id + título + apelidos): digitar troca a lista de
 * cards a cada tecla, mas a assinatura não muda — o índice do mundo
 * inteiro só reconstrói quando nome/apelido muda ou card entra/sai
 * (0.6.62, item 14). Desligar nas Configurações devolve `null` —
 * nada liga sozinho. No modo jogador a lista já vem filtrada do
 * main (card secreto fora, apelido limpo), então segredo nunca
 * entra no índice.
 */
export function useAutoLinkIndex(cards: readonly AutoLinkCardRef[]): AutoLinkIndex | null {
  const enabled = useAutoLink((s) => s.enabled)
  const signature = useMemo(() => autoLinkSignature(cards), [cards])
  // A assinatura igual garante título/apelidos iguais: reusar o
  // índice anterior é seguro mesmo com a lista nova na mão.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => (enabled ? buildAutoLinkIndex(cards) : null), [enabled, signature])
}
