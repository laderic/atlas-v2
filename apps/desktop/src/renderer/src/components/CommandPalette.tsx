import { useEffect, useMemo, useRef, useState } from 'react'
import type { Card, World } from '@atlas/core'
import { safeCall } from '../lib/safeApi'
import { useUi } from '../store/ui'
import { useWorkspace } from '../store/workspace'

interface PaletteItem {
  key: string
  section: string
  label: string
  hint?: string
  run: () => void
}

/**
 * Paleta de comandos (Ctrl+K, plano Fase 1): busca cards, troca de mundo,
 * cria card e faz backup — sem tirar a mão do teclado.
 */
export function CommandPalette() {
  const open = useUi((s) => s.paletteOpen)
  const setOpen = useUi((s) => s.setPaletteOpen)
  const { worlds, activeWorldId, setActiveWorld, selectCard, createCard } = useWorkspace()
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<Card[]>([])
  const [active, setActive] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const timerRef = useRef<number | undefined>(undefined)

  useEffect(() => {
    if (open) {
      setQuery('')
      setResults([])
      setActive(0)
      window.setTimeout(() => inputRef.current?.focus(), 0)
    }
  }, [open ])

  useEffect(() => {
    window.clearTimeout(timerRef.current)
    if (!query.trim() || !activeWorldId) {
      setResults([])
      return
    }
    timerRef.current = window.setTimeout(() => {
      safeCall('Não foi possível buscar', () => window.atlas.cards.search(activeWorldId, query))
        .then(setResults)
        .catch(() => undefined)
    }, 200)
    return () => window.clearTimeout(timerRef.current)
  }, [query, activeWorldId])

  const items: PaletteItem[] = useMemo(() => {
    const list: PaletteItem[] = [
      {
        key: 'new-card',
        section: 'Ações',
        label: 'Novo card',
        hint: 'cria e abre para editar',
        run: () => {
          void createCard({ title: 'Novo card' }).then((c) => selectCard(c.id))
        },
      },
      {
        key: 'backup',
        section: 'Ações',
        label: 'Fazer backup agora',
        run: () => {
          void safeCall('Não foi possível fazer o backup', () => window.atlas.backup.now()).then((r) =>
            useUi.getState().showToast(`Backup feito em ${r.path}`),
          )
        },
      },
      {
        key: 'home',
        section: 'Ações',
        label: 'Ir para a home do mundo',
        run: () => selectCard(null),
      },
    ]
    for (const card of results.slice(0, 8)) {
      list.push({ key: `card-${card.id}`, section: 'Cards', label: card.title, run: () => selectCard(card.id) })
    }
    for (const world of worlds) {
      list.push({
        key: `world-${world.id}`,
        section: 'Mundos',
        label: `Ir para ${world.name}`,
        hint: world.id === activeWorldId ? 'atual' : undefined,
        run: () => setActiveWorld(world.id),
      })
    }
    const q = query.trim().toLowerCase()
    return q ? list.filter((i) => i.label.toLowerCase().includes(q) || i.section === 'Ações') : list
  }, [query, results, worlds, activeWorldId, createCard, selectCard, setActiveWorld])

  useEffect(() => {
    setActive(0)
  }, [items.length])

  if (!open) return null

  const runItem = (item: PaletteItem) => {
    setOpen(false)
    item.run()
  }

  let lastSection = ''
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 p-4 pt-24" role="dialog" aria-modal="true" aria-label="Paleta de comandos" onClick={() => setOpen(false)}>
      <div className="w-full max-w-lg overflow-hidden rounded-xl border border-line bg-panel shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <input
          ref={inputRef}
          className="w-full border-b border-line bg-panel px-4 py-3 text-base outline-none"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar cards, mundos, ações…"
          aria-label="Buscar na paleta de comandos"
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault()
              setActive((a) => Math.min(a + 1, items.length - 1))
            } else if (e.key === 'ArrowUp') {
              e.preventDefault()
              setActive((a) => Math.max(a - 1, 0))
            } else if (e.key === 'Enter' && items[active]) {
              runItem(items[active])
            } else if (e.key === 'Escape') {
              setOpen(false)
            }
          }}
        />
        <ul className="max-h-80 overflow-auto p-2">
          {items.length === 0 && <li className="px-3 py-3 text-sm text-muted">Nada encontrado.</li>}
          {items.map((item, i) => {
            const header = item.section !== lastSection ? item.section : null
            lastSection = item.section
            return (
              <li key={item.key}>
                {header && <p className="px-3 pb-1 pt-2 text-xs font-medium uppercase tracking-wide text-muted">{header}</p>}
                <button
                  className={`flex w-full items-center justify-between rounded px-3 py-2 text-left text-sm ${i === active ? 'bg-raised' : ''}`}
                  onClick={() => runItem(item)}
                  onMouseEnter={() => setActive(i)}
                >
                  <span>{item.label}</span>
                  {item.hint && <span className="text-xs text-muted">{item.hint}</span>}
                </button>
              </li>
            )
          })}
        </ul>
        <p className="border-t border-line px-4 py-2 text-xs text-muted">↑↓ navegar · Enter abrir · Esc fechar</p>
      </div>
    </div>
  )
}

export function useCommandPaletteShortcut() {
  const setOpen = useUi((s) => s.setPaletteOpen)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setOpen(!useUi.getState().paletteOpen)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [setOpen])
}
