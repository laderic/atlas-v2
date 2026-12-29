import { useEffect, useRef, useState } from 'react'
import { formatCommaList, parseCommaList } from '@atlas/core/browser'

/**
 * Campo de lista separada por vírgula (dias da semana, chips do
 * card, opções da ficha). O texto fica **cru enquanto digita** —
 * vírgula no fim, espaço a mais, item vazio no meio — e a lista
 * limpa vai para o pai a cada tecla. Só ao sair do campo o texto
 * se arruma (`Deh, Ronuh, Kel`).
 *
 * Antes o campo mostrava a lista re-juntada a cada tecla, então a
 * vírgula recém-digitada sumia e não dava para escrever o próximo
 * item (bug achado pelo laderic na 1.0.36, no calendário).
 */
export function CommaListInput({
  value,
  onChange,
  maxItems,
  className,
  placeholder,
  ariaLabel,
}: {
  value: readonly string[]
  onChange: (items: string[]) => void
  maxItems?: number
  className?: string
  placeholder?: string
  ariaLabel?: string
}) {
  const [text, setText] = useState(() => formatCommaList(value))
  const focusedRef = useRef(false)

  // Mudança vinda de fora (preset do calendário, outro card/ficha)
  // entra no campo — mas nunca por cima de quem está digitando.
  const joined = formatCommaList(value)
  useEffect(() => {
    if (!focusedRef.current) setText(joined)
  }, [joined])

  return (
    <input
      className={className}
      value={text}
      placeholder={placeholder}
      aria-label={ariaLabel}
      onFocus={() => {
        focusedRef.current = true
      }}
      onChange={(e) => {
        setText(e.target.value)
        onChange(parseCommaList(e.target.value, maxItems))
      }}
      onBlur={() => {
        focusedRef.current = false
        setText(formatCommaList(parseCommaList(text, maxItems)))
      }}
    />
  )
}
