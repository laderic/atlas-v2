import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Contradiction, FamilyNode, FamilyTree } from '@atlas/core'
import { thumbUrl } from '../lib/media'
import { safeCall } from '../lib/safeApi'
import { coverAdjustStyle } from '../lib/coverAdjustStyle'
import { useT } from '../store/locale'
import { usePlayerMode } from '../store/player'
import { useWorkspace } from '../store/workspace'
import { LoadingState } from './LoadingState'
import { Tabs } from './Fields'

/**
 * Revisão do mundo (0.6.39): contradições prováveis sem IA (regras do
 * núcleo, `services/review.ts`) com dispensa "foi de propósito", e a
 * árvore de família desenhada a partir dos campos Pai/Mãe/Cônjuge do
 * Personagem — gerações empilhadas, foto+nome, clique abre o card,
 * arrastar/zoom para navegar. Modo jogador: tudo já vem filtrado.
 */
export function ReviewView({
  worldId,
  onOpenCard,
  tab: controlledTab,
  onTabChange,
}: {
  worldId: string
  onOpenCard: (id: string) => void
  /** No Retrato do mundo (1.0.4), a aba vem de fora e o cabeçalho some. */
  tab?: 'contradictions' | 'family'
  onTabChange?: (tab: 'contradictions' | 'family') => void
}) {
  const t = useT()
  const readOnly = usePlayerMode()
  const [ownTab, setOwnTab] = useState<'contradictions' | 'family'>('contradictions')
  const tab = controlledTab ?? ownTab
  const setTab = (next: 'contradictions' | 'family') => {
    setOwnTab(next)
    onTabChange?.(next)
  }
  const [items, setItems] = useState<Contradiction[] | null>(null)
  const [tree, setTree] = useState<FamilyTree | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)

  const load = useCallback(async () => {
    try {
      const [contradictions, family] = await Promise.all([
        safeCall(t('review.loadError'), () => window.atlas.review.contradictions(worldId)),
        safeCall(t('review.loadError'), () => window.atlas.review.family(worldId)),
      ])
      setItems(contradictions)
      setTree(family)
    } catch {
      setLoadFailed(true)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [worldId])

  useEffect(() => {
    setItems(null)
    setTree(null)
    setLoadFailed(false)
    void load()
  }, [load])

  const dismiss = async (item: Contradiction) => {
    await safeCall(t('review.loadError'), () => window.atlas.review.dismiss(worldId, item.key))
    setItems((prev) => (prev ? prev.filter((c) => c.key !== item.key) : prev))
  }

  const message = (item: Contradiction): string => {
    const detail: Record<string, string | number> = { ...item.detail, title: item.cardTitle }
    if (item.kind === 'appearance-mismatch') {
      detail.part = t(item.detail.part === 'cabelo' ? 'review.part.cabelo' : 'review.part.olhos')
    }
    return t(`review.kind.${item.kind}`, detail)
  }

  return (
    <div className="flex flex-col gap-4" data-review>
      {!controlledTab && (
        <div>
          <h2 className="font-serif text-2xl">{t('review.title')}</h2>
          <p className="mt-1 max-w-3xl text-sm text-muted">{t('review.subtitle')}</p>
        </div>
      )}
      {!controlledTab && (
        <Tabs
        ariaLabel={t('review.title')}
        value={tab}
        onChange={setTab}
        items={[
          { id: 'contradictions', label: `${t('review.tab.contradictions')}${items && items.length > 0 ? ` (${items.length})` : ''}` },
          { id: 'family', label: t('review.tab.family') },
        ]}
        />
      )}

      {loadFailed ? (
        <div className="rounded-xl border border-line bg-panel p-6 text-danger">{t('review.loadError')}</div>
      ) : !items || !tree ? (
        <LoadingState label={t('review.title')} lines={4} />
      ) : tab === 'contradictions' ? (
        items.length === 0 ? (
          <div className="rounded-xl border border-line bg-panel p-6 text-muted">{t('review.empty')}</div>
        ) : (
          <div className="flex flex-col gap-2">
            <p className="text-sm text-muted">{t('review.count', { count: items.length })}</p>
            {items.map((item) => (
              <div key={item.key} className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-panel p-4">
                <span className="text-lg" aria-hidden>⚠</span>
                <p className="min-w-0 flex-1">{message(item)}</p>
                <button
                  className="rounded bg-raised px-3 py-1.5 text-sm hover:text-accent"
                  onClick={() => onOpenCard(item.cardId)}
                >
                  {t('review.openCard')}
                </button>
                {item.targetCardId && (
                  <button
                    className="rounded bg-raised px-3 py-1.5 text-sm hover:text-accent"
                    onClick={() => onOpenCard(item.targetCardId as string)}
                  >
                    {t('review.openWhere')}
                  </button>
                )}
                {!readOnly && (
                  <button
                    className="rounded px-3 py-1.5 text-sm text-muted hover:bg-raised hover:text-ink"
                    onClick={() => void dismiss(item)}
                  >
                    {t('review.dismiss')}
                  </button>
                )}
              </div>
            ))}
          </div>
        )
      ) : (
        <FamilyTreeView tree={tree} onOpenCard={onOpenCard} />
      )}
    </div>
  )
}

const NODE_W = 150
const NODE_H = 64
const GAP_X = 36
const GAP_Y = 84

function FamilyTreeView({ tree, onOpenCard }: { tree: FamilyTree; onOpenCard: (id: string) => void }) {
  const t = useT()
  const media = useWorkspace((s) => s.media)
  const ensureMediaItems = useWorkspace((s) => s.ensureMediaItems)
  const [view, setView] = useState({ x: 24, y: 24, k: 1 })
  const dragRef = useRef<{ x: number; y: number; viewX: number; viewY: number; moved: boolean } | null>(null)

  useEffect(() => {
    void ensureMediaItems(tree.nodes.map((n) => n.coverMediaId))
  }, [tree, media, ensureMediaItems])

  const layout = useMemo(() => {
    const byGeneration = new Map<number, FamilyNode[]>()
    for (const node of tree.nodes) {
      const list = byGeneration.get(node.generation) ?? []
      list.push(node)
      byGeneration.set(node.generation, list)
    }
    const pos = new Map<string, { x: number; y: number }>()
    let maxX = 0
    let maxY = 0
    for (const [generation, nodes] of [...byGeneration.entries()].sort((a, b) => a[0] - b[0])) {
      nodes.sort((a, b) => a.order - b.order)
      nodes.forEach((node, i) => {
        const x = i * (NODE_W + GAP_X)
        const y = generation * (NODE_H + GAP_Y)
        pos.set(node.cardId, { x, y })
        maxX = Math.max(maxX, x + NODE_W)
        maxY = Math.max(maxY, y + NODE_H)
      })
    }
    return { pos, width: Math.max(maxX, NODE_W), height: Math.max(maxY, NODE_H) }
  }, [tree])

  if (tree.nodes.length === 0) {
    return <div className="rounded-xl border border-line bg-panel p-6 text-muted">{t('review.family.empty')}</div>
  }

  const mediaById = new Map(media.map((m) => [m.id, m]))
  const center = (id: string) => {
    const p = layout.pos.get(id)
    return p ? { x: p.x + NODE_W / 2, y: p.y + NODE_H / 2 } : null
  }
  const lines: { key: string; d: string; spouse?: boolean }[] = []
  for (const node of tree.nodes) {
    const child = center(node.cardId)
    if (!child) continue
    const parents = [node.fatherId, node.motherId].filter((id): id is string => !!id && layout.pos.has(id))
    if (parents.length > 0) {
      const parentCenters = parents.map((id) => center(id)).filter(Boolean) as { x: number; y: number }[]
      const midX = parentCenters.reduce((sum, p) => sum + p.x, 0) / parentCenters.length
      const parentY = Math.max(...parentCenters.map((p) => p.y)) + NODE_H / 2
      const childTop = child.y - NODE_H / 2
      const midY = (parentY + childTop) / 2
      lines.push({
        key: `parent-${node.cardId}`,
        d: `M ${midX} ${parentY} V ${midY} H ${child.x} V ${childTop}`,
      })
    }
    if (node.spouseId && layout.pos.has(node.spouseId)) {
      const spouse = center(node.spouseId)
      if (spouse) {
        lines.push({
          key: `spouse-${[node.cardId, node.spouseId].sort().join('-')}`,
          d: `M ${child.x + NODE_W / 2} ${child.y} H ${spouse.x - NODE_W / 2}`,
          spouse: true,
        })
      }
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <p className="flex-1 text-sm text-muted">{t('review.family.hint')}</p>
        <button className="rounded bg-raised px-3 py-1 text-sm" aria-label={t('review.family.zoomOut')} onClick={() => setView((v) => ({ ...v, k: Math.max(0.3, v.k / 1.2) }))}>−</button>
        <button className="rounded bg-raised px-3 py-1 text-sm" aria-label={t('review.family.zoomIn')} onClick={() => setView((v) => ({ ...v, k: Math.min(2.5, v.k * 1.2) }))}>+</button>
        <button className="rounded bg-raised px-3 py-1 text-sm" onClick={() => setView({ x: 24, y: 24, k: 1 })}>{t('review.family.fit')}</button>
      </div>
      <div
        className="relative h-[560px] overflow-hidden rounded-xl border border-line bg-panel"
        data-family-tree
        onPointerDown={(e) => {
          dragRef.current = { x: e.clientX, y: e.clientY, viewX: view.x, viewY: view.y, moved: false }
        }}
        onPointerMove={(e) => {
          const drag = dragRef.current
          if (!drag) return
          const dx = e.clientX - drag.x
          const dy = e.clientY - drag.y
          if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true
          if (drag.moved) setView((v) => ({ ...v, x: drag.viewX + dx, y: drag.viewY + dy }))
        }}
        onPointerUp={() => {
          dragRef.current = null
        }}
        onWheel={(e) => {
          setView((v) => ({ ...v, k: Math.max(0.3, Math.min(2.5, v.k * (e.deltaY < 0 ? 1.1 : 0.9))) }))
        }}
      >
        <div
          className="absolute left-0 top-0 origin-top-left"
          style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})`, width: layout.width, height: layout.height }}
        >
          <svg className="absolute left-0 top-0" width={layout.width} height={layout.height} aria-hidden>
            {[...new Map(lines.map((l) => [l.key, l])).values()].map((line) => (
              <path
                key={line.key}
                d={line.d}
                fill="none"
                stroke="var(--muted)"
                strokeWidth={1.6}
                strokeDasharray={line.spouse ? '5 4' : undefined}
              />
            ))}
          </svg>
          {tree.nodes.map((node) => {
            const p = layout.pos.get(node.cardId)
            if (!p) return null
            const cover = node.coverMediaId ? mediaById.get(node.coverMediaId) : undefined
            const years =
              node.birthYear !== null
                ? `${node.birthYear}${node.deathYear !== null ? ` – ${node.deathYear}` : ''}`
                : ''
            return (
              <button
                key={node.cardId}
                className="absolute flex items-center gap-2 rounded-xl border border-line bg-raised p-2 text-left shadow-sm hover:border-accent"
                style={{ left: p.x, top: p.y, width: NODE_W, height: NODE_H }}
                onClick={() => onOpenCard(node.cardId)}
                title={node.title}
              >
                {cover ? (
                  <span className="relative h-11 w-11 shrink-0 overflow-hidden rounded-full">
                    <img src={thumbUrl(cover.filePath, 128)} alt="" className="absolute inset-0 h-full w-full object-cover" style={coverAdjustStyle(node.coverAdjust)} data-card-cover />
                  </span>
                ) : (
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-panel font-serif text-lg text-accent" aria-hidden>
                    {node.title.charAt(0).toUpperCase()}
                  </span>
                )}
                <span className="min-w-0">
                  <span className="block truncate font-medium leading-tight">{node.title}</span>
                  {years && <span className="block text-xs text-muted">{years}</span>}
                </span>
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
