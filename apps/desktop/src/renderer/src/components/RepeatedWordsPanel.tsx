import { useMemo, useState } from 'react'
import { repeatedWords } from '@atlas/core/browser'
import { useT } from '../store/locale'

/**
 * Palavra repetida (0.6.39): aviso discreto, só quando a pessoa pede —
 * botão que abre a lista das palavras repetidas demais no texto, com
 * contagem, sinônimos próprios e os trechos onde aparecem. Nada de
 * popup sozinho atrapalhando a escrita.
 */
export function RepeatedWordsPanel({ text }: { text: string }) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const [selected, setSelected] = useState<string | null>(null)
  const words = useMemo(() => (open ? repeatedWords(text) : []), [open, text])

  return (
    <div>
      <button
        className="rounded bg-raised px-3 py-1.5 text-sm hover:text-accent"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        {t('review.repeated.button')}
      </button>
      {open && (
        <div className="mt-2 rounded-xl border border-line bg-panel p-3" data-repeated-words>
          <p className="font-serif">{t('review.repeated.title')}</p>
          {words.length === 0 ? (
            <p className="mt-1 text-sm text-muted">{t('review.repeated.empty')}</p>
          ) : (
            <div className="mt-2 flex flex-col gap-1">
              {words.map((w) => (
                <div key={w.word}>
                  <button
                    className="flex w-full items-baseline gap-2 rounded px-2 py-1 text-left text-sm hover:bg-raised"
                    onClick={() => setSelected(selected === w.word ? null : w.word)}
                  >
                    <span className="font-medium">{w.word}</span>
                    <span className="text-muted">{t('review.repeated.count', { count: w.count })}</span>
                    {w.synonyms.length > 0 && (
                      <span className="min-w-0 flex-1 truncate text-muted">
                        {t('review.repeated.synonyms', { list: w.synonyms.join(', ') })}
                      </span>
                    )}
                  </button>
                  {selected === w.word && (
                    <ul className="mb-1 ml-4 list-disc text-sm text-muted">
                      {w.snippets.map((snippet, i) => (
                        <li key={i}>{snippet}</li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
