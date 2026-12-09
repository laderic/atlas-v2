/**
 * Estados de carregamento e vazio do sistema de design (0.6.0): em vez
 * de "Carregando…" solto ou tela branca, blocos com brilho; em vez de
 * lista vazia sem explicação, título, motivo e (se houver) ação.
 */

export function LoadingState({ label, lines = 3 }: { label: string; lines?: number }) {
  return (
    <div className="flex flex-col gap-3" role="status" aria-label={label}>
      {Array.from({ length: lines }, (_, i) => (
        <div key={i} className="skeleton h-4" style={{ width: `${92 - i * 14}%` }} aria-hidden />
      ))}
      <p className="text-sm text-muted">{label}</p>
    </div>
  )
}

export function EmptyState({
  title,
  hint,
  action,
}: {
  title: string
  hint?: string
  action?: React.ReactNode
}) {
  return (
    <div className="empty-state">
      <h3>{title}</h3>
      {hint && <p className="max-w-md text-sm">{hint}</p>}
      {action}
    </div>
  )
}
