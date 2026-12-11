import type { MediaItem } from '../types'

/**
 * Listas de mídia sem Node (0.6.6): lógica pura sobre a lista de mídias
 * do mundo, para o renderer poder usar (`@atlas/core/browser`) sem
 * puxar o `services/media` — que importa `node:fs` e `better-sqlite3`
 * e quebraria o bundle do Vite.
 */

/**
 * Ids de mídia que ainda não estão na lista carregada: a capa de um
 * card pode apontar para uma mídia que não veio na lista do mundo —
 * importada por link antes da lista recarregar, ou gravada com outro
 * mundo — e sem ela o pin, os Destaques e a lista mostram só a letra
 * ou o ícone. Quem chama busca esses ids por `getMedia` e soma à
 * lista, em vez de deixar a capa sumida.
 */
export function missingMediaIds(media: MediaItem[], ids: (string | null | undefined)[]): string[] {
  const have = new Set(media.map((m) => m.id))
  const missing: string[] = []
  for (const id of ids) {
    if (id && !have.has(id) && !missing.includes(id)) missing.push(id)
  }
  return missing
}
