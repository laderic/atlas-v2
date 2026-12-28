import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { useT } from '../store/locale'

interface ConfirmDialogProps {
  title: string
  message: string
  confirmLabel: string
  onConfirm: () => void
  onCancel: () => void
}

/**
 * Confirmação explícita para ações destrutivas — nunca excluir sem
 * avisar. É a caixinha do app (0.6.61): Esc e clique fora cancelam,
 * o foco começa no Cancelar (Enter sem querer não apaga nada).
 */
export function ConfirmDialog({ title, message, confirmLabel, onConfirm, onCancel }: ConfirmDialogProps) {
  const t = useT()
  const cancelRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    cancelRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onCancel()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onCancel])
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      data-confirm-dialog
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCancel()
      }}
    >
      <div className="w-full max-w-md rounded-lg bg-panel p-5 shadow-xl">
        <h2 className="font-serif text-xl">{title}</h2>
        <p className="mt-2 text-sm text-muted">{message}</p>
        <div className="mt-5 flex justify-end gap-2">
          <button ref={cancelRef} className="rounded border border-line px-4 py-2" onClick={onCancel}>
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

export interface ConfirmAsk {
  title: string
  message: string
  confirmLabel: string
}

/**
 * Confirmação em promessa (0.6.61), para trocar o `window.confirm`
 * cinza do sistema sem reescrever o fluxo: `if (!(await ask(...)))`
 * e renderizar o `dialog` devolvido em qualquer lugar da tela.
 */
export function useConfirm(): [(ask: ConfirmAsk) => Promise<boolean>, ReactNode] {
  const [pending, setPending] = useState<(ConfirmAsk & { resolve: (ok: boolean) => void }) | null>(null)
  const ask = useCallback(
    (options: ConfirmAsk) =>
      new Promise<boolean>((resolve) => {
        setPending({ ...options, resolve })
      }),
    [],
  )
  const dialog = pending ? (
    <ConfirmDialog
      title={pending.title}
      message={pending.message}
      confirmLabel={pending.confirmLabel}
      onConfirm={() => {
        pending.resolve(true)
        setPending(null)
      }}
      onCancel={() => {
        pending.resolve(false)
        setPending(null)
      }}
    />
  ) : null
  return [ask, dialog]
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
