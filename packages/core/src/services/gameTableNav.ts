import type { GameTableTab } from '../types'

/**
 * Navegação da Mesa de RPG (0.6.46) — parte pura, sem banco, para o
 * renderer usar: as subabas internas da seção única **Mesa** e o
 * atalho interno de cada uma (`'mesa:dados'`, `'mesa:fichas'`…).
 * As seções antigas (`'dados'`, `'fichas'`, `'eventos'`) viram o
 * atalho da subaba certa — metas diárias, tutorial e o "abrir ficha"
 * do card usam isto e ninguém cai numa seção que não existe mais.
 */

/** Subabas internas da Mesa, na ordem da tela. */
export const GAME_TABLE_TABS: GameTableTab[] = ['combate', 'mestre', 'dados', 'missoes', 'fichas']

export function isGameTableTab(value: unknown): value is GameTableTab {
  return typeof value === 'string' && (GAME_TABLE_TABS as string[]).includes(value)
}

/** Atalho interno para uma subaba da Mesa: `'mesa:dados'` etc. */
export function gameTableSection(tab: GameTableTab): string {
  return `mesa:${tab}`
}

/** A subaba da Mesa de um atalho/seção antiga, ou null se não é da Mesa. */
export function gameTableTabForSection(section: string): GameTableTab | null {
  if (section === 'dados') return 'dados'
  if (section === 'fichas') return 'fichas'
  if (section === 'eventos') return 'missoes'
  if (section.startsWith('mesa:')) {
    const tab = section.slice('mesa:'.length)
    return isGameTableTab(tab) ? tab : null
  }
  return null
}
