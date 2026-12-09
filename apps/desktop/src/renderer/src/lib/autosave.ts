import { useCallback, useEffect, useRef, useState } from 'react'
import { AutosaveBuffer, type SaveStatus } from '@atlas/core/browser'
import type { CardPatch } from '@atlas/core'
import { useUi } from '../store/ui'

/**
 * Autosave de card no renderer (revisão, item 1).
 * - Debounce de 700 ms; o buffer só limpa o pendente depois do await com sucesso.
 * - Em erro, o status vira `error` (não salvo) e o texto continua na tela.
 * - `beforeunload` + `visibilitychange` + `blur` disparam o flush — o flush
 *   síncrono (`cards:updateSync`) é a última chance ao fechar o app rápido.
 */
export function useCardAutosave(cardId: string) {
  const bufferRef = useRef<AutosaveBuffer<CardPatch> | null>(null)
  if (!bufferRef.current) bufferRef.current = new AutosaveBuffer<CardPatch>()
  const timerRef = useRef<number | undefined>(undefined)
  const [status, setStatus] = useState<SaveStatus>('idle')

  useEffect(() => {
    const buffer = bufferRef.current!
    const off = buffer.onStatus((s) => {
      setStatus(s)
      // Espelha no status global (0.6.0): a pílula do App mostra o estado.
      if (s === 'saving' || s === 'saved' || s === 'error') useUi.getState().setSaveStatus(s)
    })
    return off
  }, [])

  const flush = useCallback(async () => {
    window.clearTimeout(timerRef.current)
    const buffer = bufferRef.current!
    const next = await buffer.flush(async (patch) => {
      const result = await window.atlas.cards.update(cardId, patch)
      if (!result.ok) throw new Error(result.error.message)
    })
    if (next === 'error') {
      useUi.getState().showToast('Não foi possível salvar: a edição continua pendente')
    }
  }, [cardId])

  const stage = useCallback(
    (patch: CardPatch) => {
      bufferRef.current!.stage(patch)
      window.clearTimeout(timerRef.current)
      timerRef.current = window.setTimeout(() => void flush(), 700)
    },
    [flush],
  )

  useEffect(() => {
    const flushSync = () => {
      const buffer = bufferRef.current!
      if (!buffer.hasPending()) return
      const ok = buffer.flushSync((patch) => {
        window.atlas.cards.updateSync(cardId, patch)
      })
      if (!ok) useUi.getState().showToast('Não foi possível salvar a última edição')
    }
    const onVisibility = () => {
      if (document.hidden) void flush()
    }
    const onBlur = () => void flush()
    window.addEventListener('beforeunload', flushSync)
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('beforeunload', flushSync)
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('blur', onBlur)
    }
  }, [cardId, flush])

  // Ao desmontar, tenta o flush assíncrono (o síncrono do beforeunload cobre o fechamento).
  useEffect(() => () => void flush(), [flush])

  return { stage, flush, status }
}

/**
 * Autosave de capítulo (Fase 3, 0.4.0) — o mesmo padrão do card: debounce
 * de 700 ms, buffer que só limpa o pendente depois do await com sucesso,
 * flush síncrono no beforeunload para não perder o texto ao fechar.
 */
export function useChapterAutosave(chapterId: string) {
  const bufferRef = useRef<AutosaveBuffer<{ content: string }> | null>(null)
  if (!bufferRef.current) bufferRef.current = new AutosaveBuffer<{ content: string }>()
  const timerRef = useRef<number | undefined>(undefined)
  const [status, setStatus] = useState<SaveStatus>('idle')

  useEffect(() => {
    const buffer = bufferRef.current!
    const off = buffer.onStatus((s) => {
      setStatus(s)
      // Espelha no status global (0.6.0): a pílula do App mostra o estado.
      if (s === 'saving' || s === 'saved' || s === 'error') useUi.getState().setSaveStatus(s)
    })
    return off
  }, [])

  const flush = useCallback(async () => {
    window.clearTimeout(timerRef.current)
    const buffer = bufferRef.current!
    const next = await buffer.flush(async (patch) => {
      const result = await window.atlas.books.updateChapter(chapterId, patch)
      if (!result.ok) throw new Error(result.error.message)
    })
    if (next === 'error') {
      useUi.getState().showToast('Não foi possível salvar o capítulo: o texto continua pendente')
    }
  }, [chapterId])

  const stage = useCallback(
    (content: string) => {
      bufferRef.current!.stage({ content })
      window.clearTimeout(timerRef.current)
      timerRef.current = window.setTimeout(() => void flush(), 700)
    },
    [flush],
  )

  useEffect(() => {
    const flushSync = () => {
      const buffer = bufferRef.current!
      if (!buffer.hasPending()) return
      const ok = buffer.flushSync((patch) => {
        window.atlas.books.updateChapterSync(chapterId, patch)
      })
      if (!ok) useUi.getState().showToast('Não foi possível salvar a última edição do capítulo')
    }
    const onVisibility = () => {
      if (document.hidden) void flush()
    }
    const onBlur = () => void flush()
    window.addEventListener('beforeunload', flushSync)
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('beforeunload', flushSync)
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('blur', onBlur)
    }
  }, [chapterId, flush])

  useEffect(() => () => void flush(), [flush])

  return { stage, flush, status }
}
