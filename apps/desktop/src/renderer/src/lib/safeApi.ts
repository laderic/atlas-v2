import type { IpcResult } from '@atlas/core'
import { translateError } from '@atlas/core/locales'
import { useLocale } from '../store/locale'
import { useUi } from '../store/ui'

/**
 * Envolve chamadas `window.atlas.*` (revisão, item 5): em erro, mostra o
 * toast com a mensagem e repassa o erro — nunca deixa a falha silenciosa.
 * A mensagem do erro vem traduzida pelo código (0.6.7): o núcleo lança
 * `codigo: mensagem em português` e aqui ela vira o texto no idioma.
 */
export async function safeCall<T>(label: string, fn: () => Promise<IpcResult<T>>): Promise<T> {
  const result = await fn()
  if (!result.ok) {
    const message = translateError(useLocale.getState().locale, result.error.message)
    useUi.getState().showToast(`${label}: ${message}`)
    throw new Error(message)
  }
  return result.data
}
