import { useEffect, useMemo, useRef, useState } from 'react'
import {
  findMatches,
  nextMatchIndex,
  prevMatchIndex,
  replaceAllInRange,
  type FindRange,
} from '@atlas/core/browser'
import { useT } from '../store/locale'
import { useUi } from '../store/ui'

/**
 * Barra de procurar e substituir (1.0.24, ideia da análise do
 * Cythera): fica sobre o editor do card e do capítulo, com
 * próximo/anterior, substituir um e substituir todos, diferenciar
 * maiúsculas e a **trava de trecho selecionado** — ligada, só mexe
 * dentro do trecho que estava selecionado ao ligar.
 *
 * A troca entra como edição nativa do textarea
 * (`execCommand('insertText')`), igual à marcação de trecho secreto:
 * dispara o onChange normal (autosave igual) e **um Ctrl+Z desfaz**
 * a troca inteira, inclusive o "substituir todos".
 */
export function FindReplaceBar({
  textareaRef,
  text,
  onClose,
}: {
  textareaRef: React.RefObject<HTMLTextAreaElement | null>
  text: string
  onClose: () => void
}) {
  const t = useT()
  const showToast = useUi((s) => s.showToast)
  const [query, setQuery] = useState('')
  const [replacement, setReplacement] = useState('')
  const [caseSensitive, setCaseSensitive] = useState(false)
  const [lockRange, setLockRange] = useState<FindRange | null>(null)
  const [current, setCurrent] = useState(-1)
  const queryRef = useRef<HTMLInputElement | null>(null)

  const matches = useMemo(
    () => findMatches(text, query, { caseSensitive, range: lockRange }),
    [text, query, caseSensitive, lockRange],
  )

  useEffect(() => {
    queryRef.current?.focus()
    queryRef.current?.select()
  }, [])

  const selectMatch = (index: number, sourceText = text) => {
    const list = findMatches(sourceText, query, { caseSensitive, range: lockRange })
    const match = list[index]
    const el = textareaRef.current
    if (!match || !el) return
    setCurrent(index)
    el.focus({ preventScroll: true })
    el.setSelectionRange(match.start, match.end)
    // Rola até a ocorrência: posição aproximada pela linha dela.
    const before = sourceText.slice(0, match.start)
    const line = before.split('\n').length - 1
    const lineHeight = parseFloat(getComputedStyle(el).lineHeight) || 24
    el.scrollTop = Math.max(0, line * lineHeight - el.clientHeight / 3)
    el.dispatchEvent(new Event('scroll'))
  }

  const goNext = () => {
    const el = textareaRef.current
    const cursor = el ? (el.selectionEnd ?? 0) : 0
    const index = nextMatchIndex(matches, cursor)
    if (index >= 0) selectMatch(index)
  }

  const goPrev = () => {
    const el = textareaRef.current
    const cursor = el ? (el.selectionStart ?? 0) : 0
    const index = prevMatchIndex(matches, cursor)
    if (index >= 0) selectMatch(index)
  }

  const insertNative = (range: FindRange, value: string): boolean => {
    const el = textareaRef.current
    if (!el) return false
    el.focus({ preventScroll: true })
    el.setSelectionRange(range.start, range.end)
    return document.execCommand('insertText', false, value)
  }

  const replaceOne = () => {
    if (matches.length === 0) return
    const el = textareaRef.current
    const cursor = el ? (el.selectionStart ?? 0) : 0
    const index = current >= 0 && matches[current] ? current : nextMatchIndex(matches, cursor)
    const match = matches[index]
    if (!match) return
    if (!insertNative(match, replacement)) return
    // Depois da troca, já aponta para a próxima ocorrência do texto novo.
    const newText = text.slice(0, match.start) + replacement + text.slice(match.end)
    const next = nextMatchIndex(
      findMatches(newText, query, { caseSensitive, range: lockRange }),
      match.start + replacement.length,
    )
    if (next >= 0) requestAnimationFrame(() => selectMatch(next, newText))
    else setCurrent(-1)
  }

  const replaceAll = () => {
    const result = replaceAllInRange(text, query, replacement, { caseSensitive, range: lockRange })
    if (result.count === 0) return
    const range = lockRange ?? { start: 0, end: text.length }
    if (!insertNative(range, result.segment)) return
    setCurrent(-1)
    showToast(t('find.replaced', { count: result.count }))
  }

  const toggleLock = (on: boolean) => {
    if (!on) {
      setLockRange(null)
      return
    }
    const el = textareaRef.current
    const start = el?.selectionStart ?? 0
    const end = el?.selectionEnd ?? 0
    // Sem trecho selecionado não há o que travar: continua desligada.
    if (end > start) setLockRange({ start, end })
  }

  const close = () => {
    onClose()
    textareaRef.current?.focus({ preventScroll: true })
  }

  return (
    <div
      data-find-bar
      className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-raised px-3 py-2 shadow-sm"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault()
          close()
        }
      }}
    >
      <input
        ref={queryRef}
        className="min-w-36 flex-1 rounded bg-panel px-2.5 py-1.5 text-sm text-ink outline-none"
        value={query}
        placeholder={t('find.query.placeholder')}
        aria-label={t('find.query.aria')}
        onChange={(e) => {
          setQuery(e.target.value)
          setCurrent(-1)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            if (e.shiftKey) goPrev()
            else goNext()
          }
        }}
      />
      <span className="min-w-20 text-center text-xs text-muted" aria-live="polite">
        {query ? (matches.length > 0 ? t('find.count', { current: current >= 0 ? current + 1 : '–', total: matches.length }) : t('find.none')) : ''}
      </span>
      <button type="button" className="btn btn-ghost btn-sm" onClick={goPrev} disabled={matches.length === 0}>
        ↑ {t('find.prev')}
      </button>
      <button type="button" className="btn btn-ghost btn-sm" onClick={goNext} disabled={matches.length === 0}>
        ↓ {t('find.next')}
      </button>
      <input
        className="min-w-36 flex-1 rounded bg-panel px-2.5 py-1.5 text-sm text-ink outline-none"
        value={replacement}
        placeholder={t('find.replacement.placeholder')}
        aria-label={t('find.replacement.aria')}
        onChange={(e) => setReplacement(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            replaceOne()
          }
        }}
      />
      <button type="button" className="btn btn-ghost btn-sm" onClick={replaceOne} disabled={matches.length === 0}>
        {t('find.replaceOne')}
      </button>
      <button type="button" className="btn btn-primary btn-sm" onClick={replaceAll} disabled={matches.length === 0}>
        {t('find.replaceAll')}
      </button>
      <label className="flex items-center gap-1.5 text-xs text-muted">
        <input type="checkbox" checked={caseSensitive} onChange={(e) => setCaseSensitive(e.target.checked)} />
        {t('find.caseSensitive')}
      </label>
      <label className="flex items-center gap-1.5 text-xs text-muted" title={t('find.inSelection.title')}>
        <input type="checkbox" checked={lockRange !== null} onChange={(e) => toggleLock(e.target.checked)} />
        {t('find.inSelection')}
      </label>
      <button
        type="button"
        className="rounded px-2 py-1 text-sm text-muted hover:text-ink"
        aria-label={t('find.close')}
        title={t('find.close')}
        onClick={close}
      >
        ✕
      </button>
    </div>
  )
}
