import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import type { Card, RenamePreview } from '@atlas/core'
import { safeCall } from '../lib/safeApi'
import { useT } from '../store/locale'
import { useUi } from '../store/ui'
import { useWorkspace } from '../store/workspace'

/**
 * Renomear propagando (1.0.32): editar o título do card não salva
 * direto — ao sair do campo (ou Enter), a prévia mostra em quantos
 * lugares o nome muda (menções @ e nome no texto de cards, capítulos
 * e Wiki) e a pessoa confirma ou cancela (cancelar volta o título).
 * Depois de renomear, o aviso traz Desfazer, que volta tudo ao
 * retrato anterior. Usado no editor do card e no "Editar aqui".
 */
export function useCardRename(options: {
  cardId: string
  worldId: string
  /** Grava o que estiver pendente antes da prévia (autosave). */
  flush: () => Promise<void>
  onRenamed: (card: Card) => void
  onCancel: () => void
}): { requestRename: (newTitle: string) => void; dialog: ReactNode } {
  const t = useT()
  const [preview, setPreview] = useState<RenamePreview | null>(null)
  const [busy, setBusy] = useState(false)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const { cardId, worldId, flush, onRenamed, onCancel } = options

  useEffect(() => {
    if (preview) cancelRef.current?.focus()
  }, [preview])

  const requestRename = useCallback(
    (newTitle: string) => {
      void (async () => {
        await flush()
        try {
          const next = await safeCall(t('rename.error'), () =>
            window.atlas.cards.renamePreview(cardId, newTitle),
          )
          if (next.oldTitle === next.newTitle) {
            onCancel()
            return
          }
          setPreview(next)
        } catch {
          onCancel()
        }
      })()
    },
    // `t` muda a cada render; o pedido é pelo card.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cardId, flush, onCancel],
  )

  const cancel = useCallback(() => {
    setPreview(null)
    onCancel()
  }, [onCancel])

  const confirm = async () => {
    if (!preview || busy) return
    setBusy(true)
    try {
      const result = await safeCall(t('rename.error'), () =>
        window.atlas.cards.rename(cardId, preview.newTitle),
      )
      setPreview(null)
      onRenamed(result.card)
      await useWorkspace.getState().loadWorldData(worldId)
      useUi.getState().showToast(
        t('rename.done', { title: result.card.title, places: result.preview.placeCount }),
        {
          label: t('rename.undo'),
          onAction: () => {
            void (async () => {
              const restored = await safeCall(t('rename.error'), () =>
                window.atlas.cards.renameUndo(result.undo),
              )
              onRenamed(restored)
              await useWorkspace.getState().loadWorldData(worldId)
              useUi.getState().showToast(t('rename.undone', { title: restored.title }))
            })()
          },
        },
      )
    } catch {
      setPreview(null)
      onCancel()
    } finally {
      setBusy(false)
    }
  }

  const dialog = preview ? (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={t('rename.title')}
      data-rename-dialog
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) cancel()
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') cancel()
      }}
    >
      <div className="w-full max-w-md rounded-lg bg-panel p-5 shadow-xl">
        <h2 className="font-serif text-xl">{t('rename.title')}</h2>
        <p className="mt-2 text-sm text-muted">
          {preview.placeCount > 0
            ? t('rename.message', {
                old: preview.oldTitle,
                new: preview.newTitle,
                places: preview.placeCount,
                mentions: preview.mentionCount,
                text: preview.textCount,
              })
            : t('rename.messageNone', { old: preview.oldTitle, new: preview.newTitle })}
        </p>
        {preview.keepOldAsAlias && (
          <p className="mt-2 text-sm text-muted">{t('rename.aliasKept')}</p>
        )}
        {preview.ambiguous && (
          <p className="mt-2 text-sm text-muted">{t('rename.ambiguous')}</p>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <button
            ref={cancelRef}
            className="rounded border border-line px-4 py-2"
            onClick={cancel}
            data-rename-cancel
          >
            {t('common.cancel')}
          </button>
          <button
            className="rounded bg-accent px-4 py-2 font-medium text-accent-ink disabled:opacity-50"
            disabled={busy}
            onClick={() => void confirm()}
            data-rename-confirm
          >
            {t('rename.confirm')}
          </button>
        </div>
      </div>
    </div>
  ) : null

  return { requestRename, dialog }
}
