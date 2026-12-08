/**
 * Autosave seguro (revisão, item 1).
 *
 * Regras, testadas:
 * 1. O patch pendente SÓ é limpo depois do `await` com sucesso — e só as
 *    chaves enviadas que não mudaram durante o `await`.
 * 2. Se a gravação falhar, o patch continua pendente, o status vira `error`
 *    e nada se perde.
 * 3. `flushSync` existe para o `beforeunload`: o salvamento síncrono é a
 *    última chance de não perder a edição ao fechar o app rápido.
 */
import type { SaveStatus } from '../types'

export type SaveFn<T extends Record<string, unknown>> = (patch: T) => Promise<void>
export type SaveSyncFn<T extends Record<string, unknown>> = (patch: T) => void

export class AutosaveBuffer<T extends Record<string, unknown>> {
  private pending: Partial<T> = {}
  private status: SaveStatus = 'idle'
  private listeners = new Set<(status: SaveStatus) => void>()

  getStatus(): SaveStatus {
    return this.status
  }

  onStatus(listener: (status: SaveStatus) => void): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  private setStatus(status: SaveStatus): void {
    this.status = status
    for (const l of this.listeners) l(status)
  }

  /** Acumula uma edição. Nunca apaga nada. */
  stage(patch: Partial<T>): void {
    Object.assign(this.pending, patch)
    if (this.status !== 'saving') this.setStatus('dirty')
    else this.setStatus('dirty')
  }

  hasPending(): boolean {
    return Object.keys(this.pending).length > 0
  }

  getPending(): Partial<T> {
    return { ...this.pending }
  }

  /** Salva o pendente. Em erro, mantém tudo pendente e marca `error`. */
  async flush(save: SaveFn<T>): Promise<SaveStatus> {
    if (!this.hasPending()) return this.status
    const sent = { ...this.pending } as T
    this.setStatus('saving')
    try {
      await save(sent)
      // Descarta só as chaves enviadas que não mudaram durante o await.
      for (const key of Object.keys(sent) as (keyof T)[]) {
        if (this.pending[key] === sent[key]) delete this.pending[key]
      }
      this.setStatus(this.hasPending() ? 'dirty' : 'saved')
    } catch {
      // O patch continua em pending: nada se perde.
      this.setStatus('error')
    }
    return this.status
  }

  /** Última chance no fechamento do app. Retorna `false` se falhou. */
  flushSync(saveSync: SaveSyncFn<T>): boolean {
    if (!this.hasPending()) return true
    const sent = { ...this.pending } as T
    try {
      saveSync(sent)
      for (const key of Object.keys(sent) as (keyof T)[]) {
        if (this.pending[key] === sent[key]) delete this.pending[key]
      }
      this.setStatus(this.hasPending() ? 'dirty' : 'saved')
      return true
    } catch {
      this.setStatus('error')
      return false
    }
  }
}
