import { create } from 'zustand'
import { DICE_KINDS, MAX_DICE_PER_KIND, MAX_DICE_PER_ROLL } from '@atlas/core/browser'
import type { DiceKind, DiceRoll, DiceSelectionEntry } from '@atlas/core'
import { safeCall } from '../lib/safeApi'
import { tNow } from './locale'

/**
 * Estado do sistema de dados (0.6.24): ligado/desligado e posição da
 * bolinha (guardados nas configurações do app), a jogada montada
 * (quantidade por dado + modificador, compartilhada entre o menu
 * radial e a aba Dados), a última jogada para repetir e o resultado
 * em exibição na tela (a animação com física lê daqui).
 */
interface DiceState {
  loaded: boolean
  enabled: boolean
  /** Som dos dados caindo/rolando (0.6.25); ligado por padrão. */
  soundEnabled: boolean
  /** Posição da bolinha (canto superior esquerdo), salva ao arrastar. */
  pos: { x: number; y: number } | null
  counts: Record<DiceKind, number>
  modifier: number
  lastSelection: { selection: DiceSelectionEntry[]; modifier: number } | null
  /** Resultado sendo mostrado na animação; some sozinho depois. */
  overlayRoll: DiceRoll | null
  /** Sobe a cada jogada/limpeza para a aba Dados recarregar o histórico. */
  historyTick: number
  rolling: boolean
  load: () => Promise<void>
  setEnabled: (enabled: boolean) => Promise<void>
  setSoundEnabled: (enabled: boolean) => Promise<void>
  setPos: (pos: { x: number; y: number }) => void
  addDie: (kind: DiceKind, delta: number) => void
  setModifier: (modifier: number) => void
  clearSelection: () => void
  selection: () => DiceSelectionEntry[]
  selectionCount: () => number
  roll: (worldId: string) => Promise<DiceRoll | null>
  repeat: (worldId: string) => Promise<DiceRoll | null>
  dismissOverlay: () => void
  bumpHistory: () => void
}

const EMPTY_COUNTS = {
  ...Object.fromEntries(DICE_KINDS.map((kind) => [kind, 0])),
  especial: 0,
} as Record<DiceKind, number>

export const useDice = create<DiceState>()((set, get) => ({
  loaded: false,
  enabled: false,
  soundEnabled: true,
  pos: null,
  counts: { ...EMPTY_COUNTS },
  modifier: 0,
  lastSelection: null,
  overlayRoll: null,
  historyTick: 0,
  rolling: false,

  load: async () => {
    try {
      const [enabled, pos, sound] = await Promise.all([
        window.atlas.appSettings.get('dice.enabled'),
        window.atlas.appSettings.get('dice.ballPos'),
        window.atlas.appSettings.get('dice.sound'),
      ])
      let parsedPos: { x: number; y: number } | null = null
      if (pos.ok && pos.data) {
        try {
          const value = JSON.parse(pos.data) as { x?: unknown; y?: unknown }
          if (Number.isFinite(value.x) && Number.isFinite(value.y)) {
            parsedPos = { x: Number(value.x), y: Number(value.y) }
          }
        } catch {
          parsedPos = null
        }
      }
      set({
        enabled: enabled.ok && enabled.data === '1',
        soundEnabled: !(sound.ok && sound.data === '0'),
        pos: parsedPos,
        loaded: true,
      })
    } catch {
      set({ loaded: true })
    }
  },

  setEnabled: async (enabled) => {
    set({ enabled, overlayRoll: enabled ? get().overlayRoll : null })
    try {
      await window.atlas.appSettings.set('dice.enabled', enabled ? '1' : '0')
    } catch {
      // Sem banco por perto, a escolha vale só nesta abertura.
    }
  },

  setSoundEnabled: async (soundEnabled) => {
    set({ soundEnabled })
    try {
      await window.atlas.appSettings.set('dice.sound', soundEnabled ? '1' : '0')
    } catch {
      // Sem banco por perto, a escolha vale só nesta abertura.
    }
  },

  setPos: (pos) => {
    set({ pos })
    void window.atlas.appSettings.set('dice.ballPos', JSON.stringify(pos)).catch(() => undefined)
  },

  addDie: (kind, delta) => {
    const counts = { ...get().counts }
    const total = DICE_KINDS.reduce((sum, k) => sum + counts[k], 0)
    const next = counts[kind] + delta
    if (next < 0 || next > MAX_DICE_PER_KIND) return
    if (delta > 0 && total >= MAX_DICE_PER_ROLL) return
    counts[kind] = next
    set({ counts })
  },

  setModifier: (modifier) => set({ modifier: Math.max(-100, Math.min(100, Math.floor(modifier) || 0)) }),

  clearSelection: () => set({ counts: { ...EMPTY_COUNTS }, modifier: 0 }),

  selection: () =>
    DICE_KINDS.filter((kind) => get().counts[kind] > 0).map((kind) => ({ kind, count: get().counts[kind] })),

  selectionCount: () => DICE_KINDS.reduce((sum, kind) => sum + get().counts[kind], 0),

  roll: async (worldId) => {
    const selection = get().selection()
    if (selection.length === 0 || get().rolling) return null
    return doRoll(worldId, selection, get().modifier, set, get)
  },

  repeat: async (worldId) => {
    const last = get().lastSelection
    if (!last || get().rolling) return null
    // Repetir também remonta a seleção na tela, para ele ver o que rolou.
    const counts = { ...EMPTY_COUNTS }
    for (const entry of last.selection) counts[entry.kind] = entry.count
    set({ counts, modifier: last.modifier })
    return doRoll(worldId, last.selection, last.modifier, set, get)
  },

  dismissOverlay: () => set({ overlayRoll: null }),

  bumpHistory: () => set((s) => ({ historyTick: s.historyTick + 1 })),
}))

async function doRoll(
  worldId: string,
  selection: DiceSelectionEntry[],
  modifier: number,
  set: (partial: Partial<DiceState>) => void,
  get: () => DiceState,
): Promise<DiceRoll | null> {
  set({ rolling: true })
  try {
    const roll = await safeCall(tNow('dice.rollError'), () =>
      window.atlas.dice.roll({ worldId, selection, modifier }),
    )
    set({
      overlayRoll: roll,
      lastSelection: { selection, modifier },
      historyTick: get().historyTick + 1,
    })
    return roll
  } catch {
    return null
  } finally {
    set({ rolling: false })
  }
}
