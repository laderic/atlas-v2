import type { IpcResult } from '@atlas/core'
import { useUi } from '../store/ui'

/**
 * Envolve chamadas `window.atlas.*` (revisão, item 5): em erro, mostra o
 * toast com a mensagem e repassa o erro — nunca deixa a falha silenciosa.
 */
export async function safeCall<T>(label: string, fn: () => Promise<IpcResult<T>>): Promise<T> {
  const result = await fn()
  if (!result.ok) {
    useUi.getState().showToast(`${label}: ${result.error.message}`)
    throw new Error(result.error.message)
  }
  return result.data
}
