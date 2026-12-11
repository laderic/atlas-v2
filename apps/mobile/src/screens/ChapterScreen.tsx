import { useEffect, useMemo, useRef, useState } from 'react'
import { countWords, getBook, getChapter, updateChapter } from '@atlas/core'
import { errorMessage, useApp } from '../lib/appContext'

/**
 * Capítulo no celular (0.7.1): ler e escrever na mesma tela, com
 * autosave pelo núcleo (`updateChapter` guarda as revisões do mesmo
 * jeito que o PC — no máximo 5 por capítulo). O texto mora em estado
 * local enquanto digita; grava depois de uma pausa curta e também ao
 * sair da tela, para nada se perder.
 */
export function ChapterScreen({
  worldId,
  bookId,
  chapterId,
}: {
  worldId: string
  bookId: string
  chapterId: string
}) {
  const { db, t, locale, navigate, changed, showToast } = useApp()
  const chapter = useMemo(() => getChapter(db, chapterId), [db, chapterId])
  const book = useMemo(() => getBook(db, bookId), [db, bookId])

  const [text, setText] = useState(chapter?.content ?? '')
  const [saveState, setSaveState] = useState<'saved' | 'pending' | 'saving'>('saved')
  const textRef = useRef(text)
  textRef.current = text
  const savedTextRef = useRef(chapter?.content ?? '')
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const flush = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
    if (textRef.current === savedTextRef.current) return
    try {
      updateChapter(db, chapterId, { content: textRef.current })
      savedTextRef.current = textRef.current
      setSaveState('saved')
      changed()
    } catch (err) {
      showToast(errorMessage(locale, err))
    }
  }
  const flushRef = useRef(flush)
  flushRef.current = flush

  // Ao sair da tela (voltar, trocar de aba), grava o que estiver pendente.
  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current)
      if (textRef.current !== savedTextRef.current) {
        try {
          updateChapter(db, chapterId, { content: textRef.current })
          savedTextRef.current = textRef.current
          changed()
        } catch {
          // Sem tela para avisar; o texto continua no banco como estava.
        }
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chapterId])

  if (!chapter) {
    return (
      <div className="screen">
        <p className="empty-note">{t('mobile.writing.noChapters')}</p>
        <button
          type="button"
          className="btn btn--soft"
          onClick={() => navigate({ name: 'book', worldId, bookId })}
        >
          {t('common.back')}
        </button>
      </div>
    )
  }

  const onChange = (next: string) => {
    setText(next)
    setSaveState('pending')
    if (timerRef.current) clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => {
      setSaveState('saving')
      flushRef.current()
    }, 900)
  }

  return (
    <div className="screen screen--chapter">
      <header className="app-header">
        <div>
          <h1 className="app-title app-title--small">{chapter.title}</h1>
          <p className="app-subtitle">
            {book ? `${book.title} · ` : ''}
            {t('mobile.writing.wordsCount', { count: countWords(text) })}
            {' · '}
            {saveState === 'saved'
              ? t('common.save.savedAt', {
                  time: new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'pt-BR', {
                    hour: '2-digit',
                    minute: '2-digit',
                  }).format(new Date()),
                })
              : t('common.save.saving')}
          </p>
        </div>
        <button
          type="button"
          className="icon-btn"
          aria-label={t('common.back')}
          onClick={() => {
            flush()
            navigate({ name: 'book', worldId, bookId })
          }}
        >
          ←
        </button>
      </header>

      <textarea
        className="chapter-area"
        value={text}
        onChange={(e) => onChange(e.target.value)}
        onBlur={flush}
        placeholder={t('mobile.writing.chapterPlaceholder')}
        aria-label={chapter.title}
      />
    </div>
  )
}
