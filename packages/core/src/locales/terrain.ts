/**
 * Rótulos dos terrenos do pincel de mapa (0.6.7).
 *
 * Os ids são os `TerrainKind` de `services/terrainMeta.ts`: o
 * `terrainLabel` traduz pelo kind — terreno desconhecido devolve o
 * próprio kind.
 */

export const ptTerrain = {
  'terrain.terra': 'Terra',
  'terrain.mar': 'Mar',
  'terrain.floresta': 'Floresta',
  'terrain.deserto': 'Deserto',
  'terrain.neve': 'Neve',
} as const

export const enTerrain = {
  'terrain.terra': 'Land',
  'terrain.mar': 'Sea',
  'terrain.floresta': 'Forest',
  'terrain.deserto': 'Desert',
  'terrain.neve': 'Snow',
} as const
