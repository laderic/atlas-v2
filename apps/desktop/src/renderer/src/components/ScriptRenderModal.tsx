import { useEffect, useMemo, useState } from 'react'
import { missingGlyphCount, renderScriptTokens, type ScriptToken } from '@atlas/core/browser'
import type { LanguageLetter, LanguageWord } from '@atlas/core'
import { mediaUrl, thumbUrl } from '../lib/media'
import { safeCall } from '../lib/safeApi'
import { useT } from '../store/locale'
import { useUi } from '../store/ui'
import { useWorkspace } from '../store/workspace'
import { CardPickerField } from './CardPicker'

/**
 * Texto na escrita inventada (1.0.34): modal que desenha o texto do
 * card/capítulo com os símbolos da língua do mundo (alfabeto e
 * símbolo de palavra que já existem), com exportar PNG para handout.
 * Modo jogador: a língua secreta já vem filtrada da origem, e o
 * texto mostrado é o que a tela já mostrava — nada novo vaza.
 */
export function ScriptRenderButton({
  worldId,
  text,
  className = 'shrink-0 rounded border border-line px-3 py-1.5 text-sm hover:bg-raised',
}: {
  worldId: string
  text: string
  className?: string
}) {
  const t = useT()
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        type="button"
        className={className}
        data-script-open
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setOpen(true)}
      >
        {t('script.open')}
      </button>
      {open && <ScriptRenderModal worldId={worldId} initialText={text} onClose={() => setOpen(false)} />}
    </>
  )
}

function ScriptRenderModal({
  worldId,
  initialText,
  onClose,
}: {
  worldId: string
  initialText: string
  onClose: () => void
}) {
  const t = useT()
  const { cards, cardTypes, media, loadMedia } = useWorkspace()
  // Busca direto também (1.0.36, sonda): língua criada em outra tela
  // pode não estar na lista em memória ainda.
  const [freshCards, setFreshCards] = useState<typeof cards>([])
  useEffect(() => {
    let alive = true
    void safeCall(t('script.error'), () => window.atlas.cards.list(worldId))
      .then((list) => {
        if (alive) setFreshCards(list)
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [worldId])
  const languageType = cardTypes.find((type) => type.icon === 'languages')
  const languageCards = useMemo(() => {
    const byId = new Map([...cards, ...freshCards].map((c) => [c.id, c]))
    return [...byId.values()].filter((c) => languageType && c.typeId === languageType.id)
  }, [cards, freshCards, languageType])
  const [cardId, setCardId] = useState<string | null>(languageCards[0]?.id ?? null)
  const [words, setWords] = useState<LanguageWord[]>([])
  const [letters, setLetters] = useState<LanguageLetter[]>([])
  const [text, setText] = useState(initialText)
  const [exporting, setExporting] = useState(false)

  useEffect(() => {
    if (!cardId && languageCards.length > 0) setCardId(languageCards[0].id)
  }, [cardId, languageCards])

  useEffect(() => {
    void loadMedia(worldId)
    if (!cardId) return
    let alive = true
    void Promise.all([
      safeCall(t('script.error'), () => window.atlas.language.words(worldId, cardId)),
      safeCall(t('script.error'), () => window.atlas.language.letters(worldId, cardId)),
    ])
      .then(([w, l]) => {
        if (!alive) return
        setWords(w)
        setLetters(l)
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [worldId, cardId])

  const mediaById = useMemo(() => new Map(media.map((m) => [m.id, m])), [media])
  const tokens = useMemo(() => renderScriptTokens(text, letters, words), [text, letters, words])
  const missing = missingGlyphCount(tokens)

  const exportPng = async () => {
    if (exporting) return
    setExporting(true)
    try {
      const glyph = 54
      const space = 26
      const padding = 48
      const maxWidth = 1100
      const lineHeight = 78
      const widthOf = (token: ScriptToken) =>
        token.kind === 'glyph' ? glyph : token.kind === 'space' ? space : token.kind === 'newline' ? 0 : 22
      const lines: ScriptToken[][] = [[]]
      let lineWidth = 0
      for (const token of tokens) {
        if (token.kind === 'newline') {
          lines.push([])
          lineWidth = 0
          continue
        }
        const w = widthOf(token)
        if (lineWidth + w > maxWidth - padding * 2 && lines[lines.length - 1].length > 0) {
          lines.push([])
          lineWidth = 0
        }
        lines[lines.length - 1].push(token)
        lineWidth += w
      }
      const canvas = document.createElement('canvas')
      canvas.width = maxWidth
      canvas.height = padding * 2 + Math.max(1, lines.length) * lineHeight
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('canvas')
      ctx.fillStyle = '#f3e5c3'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.strokeStyle = '#b08968'
      ctx.lineWidth = 4
      ctx.strokeRect(14, 14, canvas.width - 28, canvas.height - 28)
      ctx.fillStyle = '#3b2a1a'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'

      const images = new Map<string, HTMLImageElement>()
      await Promise.all(
        [...new Set(tokens.flatMap((token) => (token.kind === 'glyph' && token.mediaId ? [token.mediaId] : [])))].map(
          async (mediaId) => {
            const item = mediaById.get(mediaId)
            if (!item) return
            const img = new Image()
            img.src = mediaUrl(item.filePath)
            try {
              await img.decode()
              images.set(mediaId, img)
            } catch {
              // Sem imagem, cai no símbolo digitado/letra.
            }
          },
        ),
      )

      lines.forEach((line, lineIndex) => {
        let x = padding
        const y = padding + lineIndex * lineHeight + lineHeight / 2
        for (const token of line) {
          const w = widthOf(token)
          if (token.kind === 'glyph') {
            const img = token.mediaId ? images.get(token.mediaId) : undefined
            if (img) {
              ctx.drawImage(img, x + 4, y - 24, glyph - 8, 48)
            } else {
              ctx.globalAlpha = token.missing ? 0.35 : 1
              ctx.font = '40px Georgia, serif'
              ctx.fillText(token.symbol || token.source, x + w / 2, y)
              ctx.globalAlpha = 1
            }
          } else if (token.kind === 'punct') {
            ctx.font = '30px Georgia, serif'
            ctx.fillText(token.text, x + w / 2, y)
          }
          x += w
        }
      })

      const link = document.createElement('a')
      link.download = 'escrita-inventada.png'
      link.href = canvas.toDataURL('image/png')
      link.click()
      useUi.getState().showToast(t('script.exported'))
    } catch {
      useUi.getState().showToast(t('script.error'))
    } finally {
      setExporting(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={t('script.title')}
      data-script-modal
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose()
      }}
    >
      <div className="max-h-[90vh] w-full max-w-2xl overflow-auto rounded-xl border border-line bg-panel p-5 shadow-xl">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="font-serif text-xl">{t('script.title')}</h2>
          <button className="rounded px-2 py-1 text-muted hover:text-ink" onClick={onClose} aria-label={t('common.close')}>
            ×
          </button>
        </div>
        <p className="text-sm text-muted">{t('script.intro')}</p>

        {languageCards.length === 0 ? (
          <p className="mt-4 rounded-lg bg-raised p-4 text-sm text-muted">{t('script.noLanguage')}</p>
        ) : (
          <>
            <label className="mt-4 flex items-center gap-2 text-sm">
              <span className="text-muted">{t('script.chooseLanguage')}</span>
              <CardPickerField
                cards={languageCards}
                value={cardId}
                ariaLabel={t('script.chooseLanguage')}
                dataAttr="script-language"
                onPick={(picked) => {
                  if (picked) setCardId(picked.id)
                }}
              />
            </label>
            <label className="mt-3 block text-sm">
              <span className="text-muted">{t('script.textLabel')}</span>
              <textarea
                className="mt-1 min-h-20 w-full rounded bg-raised px-3 py-2 outline-none"
                data-script-text
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
            </label>
            <div
              className="mt-3 min-h-28 rounded-lg border-2 border-[#b08968] bg-[#f3e5c3] px-5 py-4 text-[#3b2a1a]"
              data-script-render
            >
              <p className="flex flex-wrap items-center gap-y-2 leading-none">
                {tokens.map((token, i) => {
                  if (token.kind === 'newline') return <span key={i} className="basis-full" />
                  if (token.kind === 'space') return <span key={i} className="w-4" />
                  if (token.kind === 'punct')
                    return (
                      <span key={i} className="font-serif text-2xl">
                        {token.text}
                      </span>
                    )
                  if (token.kind !== 'glyph') return null
                  const item = token.mediaId ? mediaById.get(token.mediaId) : undefined
                  return item ? (
                    <img
                      key={i}
                      src={thumbUrl(item.filePath, 128)}
                      alt={token.source}
                      title={token.source}
                      className="h-11 w-11 object-contain"
                      data-script-glyph
                    />
                  ) : (
                    <span
                      key={i}
                      title={token.source}
                      className={`flex h-11 w-9 items-center justify-center font-serif text-4xl ${token.missing ? 'opacity-35' : ''}`}
                      data-script-glyph
                      data-script-missing={token.missing || undefined}
                    >
                      {token.symbol || token.source}
                    </span>
                  )
                })}
              </p>
            </div>
            {missing > 0 && <p className="mt-2 text-sm text-muted">{t('script.missing', { count: missing })}</p>}
            <div className="mt-4 flex justify-end">
              <button
                className="rounded bg-accent px-4 py-2 font-medium text-accent-ink disabled:opacity-50"
                data-script-export
                disabled={exporting || tokens.length === 0}
                onClick={() => void exportPng()}
              >
                {t('script.exportPng')}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
