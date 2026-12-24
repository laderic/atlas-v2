import { useEffect } from 'react'
import type { MediaItem } from '@atlas/core'
import { isPdfMedia } from '../lib/media'
import { useT } from '../store/locale'
import { MediaLibrary } from './MediaLibrary'

/** O que pode virar capa: imagem, gif ou vídeo — nunca PDF nem documento. */
export function isCoverMedia(item: MediaItem): boolean {
  return !isPdfMedia(item) && item.type !== 'document'
}

/**
 * Escolher imagem pela biblioteca (0.6.35): modal grande com a grade de
 * miniaturas, busca e filtro — o mesmo seletor para a capa do card, a
 * capa do evento da linha do tempo e o banner do mundo. Escolher pelo
 * título numa lista era ruim (pedido do laderic); aqui se vê a imagem.
 * Dentro do modal dá para enviar imagem nova ou importar por link.
 */
export function MediaPickerModal({
  title,
  currentId,
  noneLabel,
  onPick,
  onClose,
}: {
  title: string
  /** Imagem já escolhida, destacada na grade. */
  currentId?: string | null
  /** Quando presente, mostra o botão de ficar sem imagem. */
  noneLabel?: string
  onPick: (item: MediaItem | null) => void
  onClose: () => void
}) {
  const t = useT()
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-6"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
    >
      <div
        className="flex h-[85vh] w-[min(1024px,94vw)] flex-col gap-4 overflow-hidden rounded-xl border border-line bg-panel p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3">
          <h2 className="font-serif text-xl">{title}</h2>
          <div className="flex gap-2">
            {noneLabel && (
              <button
                className="rounded border border-line px-3 py-1.5 text-sm"
                onClick={() => onPick(null)}
              >
                {noneLabel}
              </button>
            )}
            <button className="rounded border border-line px-3 py-1.5 text-sm" onClick={onClose}>
              {t('common.close')}
            </button>
          </div>
        </div>
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <MediaLibrary onPick={(item) => onPick(item)} pickable={isCoverMedia} currentId={currentId} />
        </div>
      </div>
    </div>
  )
}
