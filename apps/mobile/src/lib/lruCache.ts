/**
 * Cache pequeno com teto (0.7.2): guarda no máximo `max` itens e
 * descarta o menos usado recentemente. O cache de imagens do app
 * guardava a data URL de toda capa já vista, para sempre — numa sessão
 * longa isso só cresce, e memória é o que faz o Android encerrar o
 * WebView sem avisar.
 */
export class LruCache<K, V> {
  private readonly map = new Map<K, V>()

  constructor(private readonly max: number) {}

  get(key: K): V | undefined {
    const value = this.map.get(key)
    if (value === undefined) return undefined
    this.map.delete(key)
    this.map.set(key, value) // vira o mais recente
    return value
  }

  set(key: K, value: V): void {
    this.map.delete(key)
    this.map.set(key, value)
    while (this.map.size > this.max) {
      const oldest = this.map.keys().next().value as K
      this.map.delete(oldest)
    }
  }

  delete(key: K): void {
    this.map.delete(key)
  }

  get size(): number {
    return this.map.size
  }
}
