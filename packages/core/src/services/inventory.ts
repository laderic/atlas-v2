/**
 * Inventário de um card (0.2.2) — funções puras, seguras para o renderer.
 *
 * O inventário de um card é a lista de ids de cards Item guardada em
 * `properties.inventario`. Regras do laderic:
 * - só entram cards do tipo Item;
 * - um Item único (quantidade "Único" ou 1) não pode estar no inventário
 *   de dois cards ao mesmo tempo — quando já foi escolhido por outro card,
 *   ele some da lista de opções.
 */
import type { CardLike, CardType } from '../types'

/** `true` quando o card é um Item único (quantidade "Único" ou 1). */
export function isUniqueItem(properties: Record<string, unknown> | undefined | null): boolean {
  const q = properties?.quantidade
  if (typeof q === 'number') return q === 1
  if (typeof q === 'string') return q.trim().toLowerCase() === 'único' || q.trim() === '1'
  return false
}

/** IDs dos itens no inventário de um card (`properties.inventario`). */
export function inventoryOf(card: CardLike | null | undefined): string[] {
  const inv = card?.properties?.inventario
  if (!Array.isArray(inv)) return []
  return inv.filter((x): x is string => typeof x === 'string')
}

/**
 * Itens que podem entrar no inventário de um card: só cards do tipo Item —
 * e um Item único some da lista quando já está no inventário de OUTRO card.
 */
export function inventoryCandidates<T extends CardLike>(
  cards: T[],
  types: CardType[],
  ownerCardId: string,
): T[] {
  const itemTypeIds = new Set(types.filter((t) => t.name.trim().toLowerCase() === 'item').map((t) => t.id))
  const usedUnique = new Set<string>()
  for (const c of cards) {
    if (c.id === ownerCardId) continue
    for (const id of inventoryOf(c)) {
      const item = cards.find((x) => x.id === id)
      if (item && isUniqueItem(item.properties)) usedUnique.add(id)
    }
  }
  return cards.filter(
    (c) => c.id !== ownerCardId && c.typeId !== null && itemTypeIds.has(c.typeId) && !usedUnique.has(c.id),
  )
}
