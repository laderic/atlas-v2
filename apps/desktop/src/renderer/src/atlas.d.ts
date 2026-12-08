import type { AtlasApi } from '@atlas/core'

/**
 * A API exposta pelo preload via `contextBridge.exposeInMainWorld('atlas')`.
 * Declarada aqui (e não só no preload) para o renderer compilar com tipos:
 * o tsconfig web não inclui o preload.
 */
declare global {
  interface Window {
    atlas: AtlasApi
  }
}

export {}
