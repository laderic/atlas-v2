import { useCallback, useEffect, useState } from 'react'
import type { TrashItem } from '@atlas/core'
import { safeCall } from '../lib/safeApi'
import { useLocale, useT } from '../store/locale'
import { useUi } from '../store/ui'
import { useWorkspace } from '../store/workspace'
import { usePlayerMode } from '../store/player'
import { useConfirm } from './ConfirmDialog'

/**
 * Lixeira do mundo (1.0.25, ideia da análise do Cythera): card, pasta
 * e mapa apagados ficam aqui — em Configurações → Dados e backup,
 * junto das outras coisas de dado — com restaurar, apagar de vez e
 * esvaziar (com confirmação). No modo jogador nem aparece: os canais
 * são recusados no main e o painel some.
 */
export function TrashPanel() {
  const t = useT()
  const locale = useLocale((s) => s.locale)
  const worlds = useWorkspace((s) => s.worlds)
  const activeWorldId = useWorkspace((s) => s.activeWorldId)
  const loadWorldData = useWorkspace((s) => s.loadWorldData)
  const showToast = useUi((s) => s.showToast)
  const [askConfirm, confirmDialog] = useConfirm()
  const [worldId, setWorldId] = useState<string>('')
  const [items, setItems] = useState<TrashItem[] | null>(null)
  const readOnly = usePlayerMode()

  const effectiveWorldId = worldId || activeWorldId || worlds[0]?.id || ''

  const load = useCallback(async () => {
    if (!effectiveWorldId) {
      setItems([])
      return
    }
    try {
      setItems(await safeCall(t('trash.error'), () => window.atlas.trash.list(effectiveWorldId)))
    } catch {
      setItems([])
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveWorldId])

  useEffect(() => {
    void load()
  }, [load])

  const restore = async (item: TrashItem) => {
    try {
      await safeCall(t('trash.error'), () => window.atlas.trash.restore(item.id))
      showToast(t('trash.restored', { name: item.name }))
      await load()
      if (activeWorldId === effectiveWorldId) await loadWorldData(effectiveWorldId)
    } catch {
      // safeCall já mostrou o toast.
    }
  }

  const removeForever = async (item: TrashItem) => {
    if (
      !(await askConfirm({
        title: t('trash.removeConfirm.title'),
        message: t('trash.removeConfirm.message', { name: item.name }),
        confirmLabel: t('trash.removeForever'),
      }))
    )
      return
    try {
      await safeCall(t('trash.error'), () => window.atlas.trash.remove(item.id))
      await load()
    } catch {
      // safeCall já mostrou o toast.
    }
  }

  const emptyAll = async () => {
    if (!items || items.length === 0) return
    if (
      !(await askConfirm({
        title: t('trash.emptyConfirm.title'),
        message: t('trash.emptyConfirm.message', { count: items.length }),
        confirmLabel: t('trash.emptyAll'),
      }))
    )
      return
    try {
      await safeCall(t('trash.error'), () => window.atlas.trash.empty(effectiveWorldId))
      await load()
    } catch {
      // safeCall já mostrou o toast.
    }
  }

  if (readOnly) return null
  return (
    <section className="card-surface flex flex-col gap-3 p-5" aria-label={t('trash.title')} data-trash-panel>
      <div className="flex flex-wrap items-center gap-3">
        <h3 className="font-serif text-lg">{t('trash.title')}</h3>
        {worlds.length > 1 && (
          <select
            className="rounded bg-panel px-2 py-1 text-sm"
            value={effectiveWorldId}
            aria-label={t('trash.world')}
            onChange={(e) => setWorldId(e.target.value)}
          >
            {worlds.map((world) => (
              <option key={world.id} value={world.id}>
                {world.name}
              </option>
            ))}
          </select>
        )}
        {items && items.length > 0 && (
          <button className="btn btn-ghost btn-sm ml-auto text-danger" onClick={() => void emptyAll()}>
            {t('trash.emptyAll')}
          </button>
        )}
      </div>
      <p className="text-sm text-muted">{t('trash.hint')}</p>
      {items === null ? null : items.length === 0 ? (
        <p className="text-sm text-muted">{t('trash.empty')}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-line">
          {items.map((item) => (
            <li key={item.id} className="flex flex-wrap items-center gap-3 py-2.5" data-trash-item={item.kind}>
              <span className="rounded-full bg-raised px-2.5 py-0.5 text-xs font-medium">
                {t(`trash.kind.${item.kind}`)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{item.name}</span>
                <span className="block text-xs text-muted">
                  {t('trash.deletedAt', { date: new Date(item.deletedAt).toLocaleString(locale) })}
                </span>
              </span>
              <button className="btn btn-primary btn-sm" onClick={() => void restore(item)}>
                {t('trash.restore')}
              </button>
              <button className="btn btn-ghost btn-sm text-danger" onClick={() => void removeForever(item)}>
                {t('trash.removeForever')}
              </button>
            </li>
          ))}
        </ul>
      )}
      {confirmDialog}
    </section>
  )
}
