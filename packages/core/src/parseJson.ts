/**
 * Um único helper de JSON com fallback — o antigo tinha um `parse()` duplicado
 * em cards.ipc, wiki/generator, search.service e workshop (revisão, item 10).
 */
export function parseJson<T>(value: string | null | undefined, fallback: T): T {
  if (!value) return fallback
  try {
    return JSON.parse(value) as T
  } catch {
    return fallback
  }
}

export function toJson(value: unknown): string {
  return JSON.stringify(value ?? {})
}
