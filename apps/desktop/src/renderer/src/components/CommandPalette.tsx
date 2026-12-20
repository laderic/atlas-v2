import { useEffect, useMemo, useRef, useState } from 'react'
import type { Card, World } from '@atlas/core'
import { safeCall } from '../lib/safeApi'
import { useLocale, useT } from '../store/locale'
import { useUi } from '../store/ui'
import { useWorkspace } from '../store/workspace'
import { usePlayerMode } from '../store/player'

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
  const t = useT()
  const locale = useLocale((s) => s.locale)
  const open = useUi((s) => s.paletteOpen)
  const setOpen = useUi((s) => s.setPaletteOpen)
  const { worlds, activeWorldId, setActiveWorld, selectCard, createCard } = useWorkspace()
  const readOnly = usePlayerMode()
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
      safeCall(t('palette.searchError'), () => window.atlas.cards.search(activeWorldId, query))
        .then(setResults)
        .catch(() => undefined)
    }, 200)
    return () => window.clearTimeout(timerRef.current)
  }, [query, activeWorldId])

  const items: PaletteItem[] = useMemo(() => {
    const list: PaletteItem[] = readOnly ? [] : [
      {
        key: 'new-card',
        section: t('palette.sectionActions'),
        label: t('palette.newCard'),
        hint: t('palette.newCardHint'),
        run: () => {
          void createCard({ title: t('palette.newCard') }).then((c) => selectCard(c.id))
        },
      },
      {
        key: 'backup',
        section: t('palette.sectionActions'),
        label: t('palette.backupNow'),
        run: () => {
          void safeCall(t('palette.backupError'), () => window.atlas.backup.now()).then((r) =>
            useUi.getState().showToast(t('palette.backupDone', { path: r.path })),
          )
        },
      },
      {
        key: 'home',
        section: t('palette.sectionActions'),
        label: t('palette.goHome'),
        run: () => selectCard(null),
      },
    ]
    if (readOnly) {
      list.push({ key: 'home', section: t('palette.sectionActions'), label: t('palette.goHome'), run: () => selectCard(null) })
    }
    for (const card of results.slice(0, 8)) {
      list.push({ key: `card-${card.id}`, section: t('palette.sectionCards'), label: card.title, run: () => selectCard(card.id) })
    }
    for (const world of worlds) {
      list.push({
        key: `world-${world.id}`,
        section: t('palette.sectionWorlds'),
        label: t('palette.goToWorld', { name: world.name }),
        hint: world.id === activeWorldId ? t('palette.currentWorld') : undefined,
        run: () => setActiveWorld(world.id),
      })
    }
    const q = query.trim().toLowerCase()
    return q ? list.filter((i) => i.label.toLowerCase().includes(q) || i.section === t('palette.sectionActions')) : list
  }, [query, results, worlds, activeWorldId, createCard, selectCard, setActiveWorld, locale, readOnly])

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
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 p-4 pt-24" role="dialog" aria-modal="true" aria-label={t('palette.aria')} onClick={() => setOpen(false)}>
      <div className="w-full max-w-lg overflow-hidden rounded-xl border border-line bg-panel shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <input
          ref={inputRef}
          className="w-full border-b border-line bg-panel px-4 py-3 text-base outline-none"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('palette.searchPlaceholder')}
          aria-label={t('palette.searchAria')}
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
          {items.length === 0 && <li className="px-3 py-3 text-sm text-muted">{t('palette.noResults')}</li>}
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
        <p className="border-t border-line px-4 py-2 text-xs text-muted">{t('palette.footer')}</p>
      </div>
    </div>
  )
}

export function useCommandPaletteShortcut() {
  const setOpen = useUi((s) => s.setPaletteOpen)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // No modo foco da escrita (0.6.18) a paleta não abre por cima.
      if (useUi.getState().writingFocus) return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setOpen(!useUi.getState().paletteOpen)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [setOpen])
}
