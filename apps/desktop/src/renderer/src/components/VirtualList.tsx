import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'

/**
 * Lista virtual (1.0.17, Fase 4 item 18): só desenha as linhas que
 * estão na tela (mais uma margem), mesmo com milhares de itens. A
 * altura de cada linha é medida quando ela aparece e lembrada pela
 * chave — linha de altura variável (card com tags, pasta, etc.)
 * continua certa, e a barra de rolagem mostra o tamanho real.
 *
 * Antes, a Lista de cards desenhava os 3.000 cartões de uma vez
 * (30 mil nós na página); agora desenha só os visíveis.
 */
export function VirtualList<T>({
  items,
  getKey,
  estimateHeight,
  renderItem,
  className = '',
  gap = 8,
  overscan = 8,
  resetKey,
  scrollToKey,
  ariaLabel,
  dataVirtualList,
  totalOverride,
}: {
  items: T[]
  getKey: (item: T, index: number) => string
  estimateHeight: (item: T, index: number) => number
  renderItem: (item: T, index: number) => ReactNode
  className?: string
  gap?: number
  overscan?: number
  /** Mudou (filtro/busca): volta para o topo. */
  resetKey?: string
  /** Chave que deve ficar visível (ex.: card selecionado). */
  scrollToKey?: string | null
  ariaLabel?: string
  dataVirtualList?: string
  totalOverride?: number
}) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const [scrollTop, setScrollTop] = useState(0)
  const [viewport, setViewport] = useState(600)
  const heightsRef = useRef(new Map<string, number>())
  const [heightsVersion, setHeightsVersion] = useState(0)
  const rafRef = useRef(0)

  useLayoutEffect(() => {
    const el = containerRef.current
    if (!el) return
    const measure = () => setViewport(el.clientHeight || 600)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const firstReset = useRef(true)
  useEffect(() => {
    if (firstReset.current) {
      firstReset.current = false
      return
    }
    const el = containerRef.current
    if (el) el.scrollTop = 0
    setScrollTop(0)
  }, [resetKey])

  const offsets = useMemo(() => {
    const out = new Array<number>(items.length + 1)
    let y = 0
    for (let i = 0; i < items.length; i++) {
      out[i] = y
      const measured = heightsRef.current.get(getKey(items[i], i))
      y += (measured ?? estimateHeight(items[i], i)) + (i < items.length - 1 ? gap : 0)
    }
    out[items.length] = y
    return out
  }, [items, gap, heightsVersion, getKey, estimateHeight])

  // Card selecionado fora da tela: rola até ele (uma vez por troca).
  const lastScrollTo = useRef<string | null | undefined>(undefined)
  useEffect(() => {
    if (!scrollToKey || scrollToKey === lastScrollTo.current) return
    lastScrollTo.current = scrollToKey
    const index = items.findIndex((item, i) => getKey(item, i) === scrollToKey)
    const el = containerRef.current
    if (index < 0 || !el) return
    const top = offsets[index]
    if (top < el.scrollTop || top > el.scrollTop + el.clientHeight - 120) {
      el.scrollTop = Math.max(0, top - 80)
      setScrollTop(el.scrollTop)
    }
  }, [scrollToKey, items, offsets, getKey])

  const total = offsets[items.length]
  let start = 0
  let end = items.length
  if (items.length > 0) {
    // Busca binária da primeira linha visível.
    let lo = 0
    let hi = items.length - 1
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (offsets[mid + 1] <= scrollTop) lo = mid + 1
      else hi = mid
    }
    start = Math.max(0, lo - overscan)
    const limit = scrollTop + viewport
    lo = start
    hi = items.length - 1
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (offsets[mid] < limit) lo = mid + 1
      else hi = mid
    }
    end = Math.min(items.length, lo + overscan + 1)
  }

  const measureRow = (key: string) => (el: HTMLDivElement | null) => {
    if (!el) return
    const height = el.offsetHeight
    if (height > 0 && Math.abs((heightsRef.current.get(key) ?? 0) - height) > 1) {
      if (heightsRef.current.size > 20000) heightsRef.current.clear()
      heightsRef.current.set(key, height)
      setHeightsVersion((v) => v + 1)
    }
  }

  return (
    <div
      ref={containerRef}
      className={`overflow-auto ${className}`}
      aria-label={ariaLabel}
      data-virtual-list={dataVirtualList}
      data-virtual-total={totalOverride ?? items.length}
      onScroll={(e) => {
        const top = e.currentTarget.scrollTop
        cancelAnimationFrame(rafRef.current)
        rafRef.current = requestAnimationFrame(() => setScrollTop(top))
      }}
    >
      <div className="relative w-full" style={{ height: total }}>
        {items.slice(start, end).map((item, i) => {
          const index = start + i
          const key = getKey(item, index)
          return (
            <div
              key={key}
              ref={measureRow(key)}
              className="absolute left-0 right-0"
              style={{ top: offsets[index] }}
              data-virtual-row={key}
            >
              {renderItem(item, index)}
            </div>
          )
        })}
      </div>
    </div>
  )
}

/**
 * Grade virtual: agrupa os itens em linhas de N colunas e virtualiza
 * as linhas. `fixedColumns` para grade de colunas fixas (mídia, 5);
 * sem ele, as colunas saem da largura, como o `auto-fill` de antes.
 */
export function VirtualGrid<T>({
  items,
  getKey,
  renderItem,
  className = '',
  gap = 12,
  fixedColumns,
  minItemWidth = 180,
  estimateRowHeight = 260,
  resetKey,
  ariaLabel,
  dataVirtualList,
}: {
  items: T[]
  getKey: (item: T, index: number) => string
  renderItem: (item: T, index: number) => ReactNode
  className?: string
  gap?: number
  fixedColumns?: number
  minItemWidth?: number
  estimateRowHeight?: number
  resetKey?: string
  ariaLabel?: string
  dataVirtualList?: string
}) {
  const wrapRef = useRef<HTMLDivElement | null>(null)
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const measure = () => setWidth(el.clientWidth)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  const columns =
    fixedColumns ?? Math.max(1, Math.floor(((width || minItemWidth * 4) + gap) / (minItemWidth + gap)))
  const rows = useMemo(() => {
    const out: T[][] = []
    for (let i = 0; i < items.length; i += columns) out.push(items.slice(i, i + columns))
    return out
  }, [items, columns])
  return (
    <div ref={wrapRef} className="flex min-h-0 flex-1 flex-col">
      <VirtualList
        items={rows}
        getKey={(row, i) => (row.length ? getKey(row[0], i * columns) : `row-${i}`)}
        estimateHeight={() => estimateRowHeight}
        gap={gap}
        overscan={3}
        totalOverride={items.length}
        resetKey={`${resetKey ?? ''}|${columns}`}
        ariaLabel={ariaLabel}
        dataVirtualList={dataVirtualList}
        className={`min-h-0 flex-1 ${className}`}
        renderItem={(row, rowIndex) => (
          <div
            className="grid items-start"
            style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, gap }}
          >
            {row.map((item, col) => (
              <div key={getKey(item, rowIndex * columns + col)} className="min-w-0">
                {renderItem(item, rowIndex * columns + col)}
              </div>
            ))}
          </div>
        )}
      />
    </div>
  )
}
