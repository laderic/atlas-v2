import { create } from 'zustand'
import { safeCall } from '../lib/safeApi'
import { tNow } from './locale'
import { useWorkspace } from './workspace'

/**
 * Modo jogador com segredos (0.6.28): ligado num mundo, a tela mostra
 * só o que os jogadores podem ver — cards secretos e trechos `||…||`
 * somem de todas as superfícies e a edição trava (o main filtra as
 * leituras e recusa as escritas; aqui fica só o estado da tela).
 *
 * Não persiste entre aberturas, de propósito: reabrir o Atlas sempre
 * começa no modo do mestre, nunca filtrado sem o usuário perceber.
 * Ao trocar, os dados do mundo são recarregados (já filtrados pelo
 * main) e o App remonta a tela atual pela `epoch`.
 */
interface PlayerState {
  /** Mundo em modo jogador, ou null (modo do mestre). */
  worldId: string | null
  /** Sobe a cada troca — o App usa como `key` para remontar a tela. */
  epoch: number
  setPlayerWorld: (worldId: string | null) => Promise<void>
}

export const usePlayer = create<PlayerState>()((set, get) => ({
  worldId: null,
  epoch: 0,
  setPlayerWorld: async (worldId) => {
    if (worldId === get().worldId) return
    await safeCall(tNow('player.error'), () => window.atlas.playerMode.set(worldId))
    set({ worldId, epoch: get().epoch + 1 })
    const activeWorldId = useWorkspace.getState().activeWorldId
    if (activeWorldId) {
      // Card aberto pode ser secreto: fecha antes de recarregar.
      useWorkspace.getState().selectCard(null)
      await useWorkspace.getState().loadWorldData(activeWorldId)
    }
  },
}))

/** `true` quando o modo jogador está ligado (em qualquer mundo). */
export function usePlayerMode(): boolean {
  return usePlayer((s) => s.worldId !== null)
}
