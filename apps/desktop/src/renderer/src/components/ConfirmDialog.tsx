import { useState } from 'react'
import { useT } from '../store/locale'

interface ConfirmDialogProps {
  title: string
  message: string
  confirmLabel: string
  onConfirm: () => void
  onCancel: () => void
}

/** Confirmação explícita para ações destrutivas — nunca excluir sem avisar. */
export function ConfirmDialog({ title, message, confirmLabel, onConfirm, onCancel }: ConfirmDialogProps) {
  const t = useT()
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className="w-full max-w-md rounded-lg bg-panel p-5 shadow-xl">
        <h2 className="font-serif text-xl">{title}</h2>
        <p className="mt-2 text-sm text-muted">{message}</p>
        <div className="mt-5 flex justify-end gap-2">
          <button className="rounded border border-line px-4 py-2" onClick={onCancel}>
            {t('common.cancel')}
          </button>
          <button className="rounded bg-danger px-4 py-2 font-medium text-white" onClick={onConfirm}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}

/** Botão de dois passos: o primeiro clique pede confirmação, o segundo executa. */
export function ConfirmButton({ label, confirmLabel, onConfirm, className }: { label: string; confirmLabel: string; onConfirm: () => void; className?: string }) {
  const t = useT()
  const [arming, setArming] = useState(false)
  if (arming) {
    return (
      <span className="inline-flex gap-2">
        <button className="rounded bg-danger px-3 py-1.5 text-sm font-medium text-white" onClick={onConfirm}>
          {confirmLabel}
        </button>
        <button className="rounded border border-line px-3 py-1.5 text-sm" onClick={() => setArming(false)}>
          {t('common.back')}
        </button>
      </span>
    )
  }
  return (
    <button className={className} onClick={() => setArming(true)}>
      {label}
    </button>
  )
}
