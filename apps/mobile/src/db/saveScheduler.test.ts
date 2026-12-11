import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createSaveScheduler } from './saveScheduler'
import { LruCache } from '../lib/lruCache'

/**
 * 0.7.2 — o app fechou sozinho escrevendo um capítulo: cada autosave
 * serializava o banco inteiro. A agenda limita a frequência das
 * gravações durante o uso, sem atrasar o flush (pausar/sair).
 */
describe('createSaveScheduler', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('mudanças seguidas viram uma gravação só, com intervalo mínimo', async () => {
    const write = vi.fn(async () => {})
    const scheduler = createSaveScheduler({ write, debounceMs: 400, minIntervalMs: 4000 })

    // Escrevendo: autosave a cada ~1,3s por 13 segundos.
    for (let i = 0; i < 10; i++) {
      scheduler.schedule()
      await vi.advanceTimersByTimeAsync(1300)
    }
    await vi.advanceTimersByTimeAsync(5000)
    // Sem o limite seriam ~10 serializações do banco inteiro.
    expect(write.mock.calls.length).toBeLessThanOrEqual(4)
    expect(write.mock.calls.length).toBeGreaterThanOrEqual(2)
    expect(scheduler.dirty).toBe(false)
  })

  it('flush grava na hora, ignorando o intervalo (pausar/sair)', async () => {
    const write = vi.fn(async () => {})
    const scheduler = createSaveScheduler({ write, debounceMs: 400, minIntervalMs: 4000 })
    scheduler.schedule()
    await vi.advanceTimersByTimeAsync(400)
    expect(write).toHaveBeenCalledTimes(1)

    scheduler.schedule()
    await scheduler.flush()
    expect(write).toHaveBeenCalledTimes(2)
    expect(scheduler.dirty).toBe(false)
  })

  it('sem mudança não serializa de novo', async () => {
    const write = vi.fn(async () => {})
    const scheduler = createSaveScheduler({ write })
    await scheduler.flush()
    await vi.advanceTimersByTimeAsync(10000)
    expect(write).not.toHaveBeenCalled()
  })

  it('falha na gravação mantém sujo e tenta de novo', async () => {
    const write = vi
      .fn<() => Promise<void>>()
      .mockRejectedValueOnce(new Error('disco'))
      .mockResolvedValue(undefined)
    const onError = vi.fn()
    const scheduler = createSaveScheduler({ write, onError })
    scheduler.schedule()
    await scheduler.flush()
    expect(onError).toHaveBeenCalledTimes(1)
    expect(scheduler.dirty).toBe(true)

    await scheduler.flush()
    expect(write).toHaveBeenCalledTimes(2)
    expect(scheduler.dirty).toBe(false)
  })
})

describe('LruCache', () => {
  it('respeita o teto e descarta o menos usado', () => {
    const cache = new LruCache<string, string>(3)
    cache.set('a', '1')
    cache.set('b', '2')
    cache.set('c', '3')
    expect(cache.get('a')).toBe('1') // a vira o mais recente
    cache.set('d', '4')
    expect(cache.size).toBe(3)
    expect(cache.get('b')).toBeUndefined()
    expect(cache.get('a')).toBe('1')
    expect(cache.get('d')).toBe('4')
  })
})
