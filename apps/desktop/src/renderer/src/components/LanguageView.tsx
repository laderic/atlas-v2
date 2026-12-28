import { useCallback, useEffect, useMemo, useState } from 'react'
import { generateLanguageNames, translatePhrase } from '@atlas/core/browser'
import type { LanguageLetter, LanguageWord } from '@atlas/core'
import { thumbUrl } from '../lib/media'
import { safeCall } from '../lib/safeApi'
import { useT } from '../store/locale'
import { usePlayerMode } from '../store/player'
import { useWorkspace } from '../store/workspace'
import { LoadingState } from './LoadingState'
import { SymbolEditorModal } from './SymbolEditorModal'
import { ScriptRenderButton } from './ScriptRenderModal'
import { CardPickerField } from './CardPicker'

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')

/**
 * Língua inventada (0.6.39): dicionário, alfabeto próprio, tradutor
 * simples e gerador de nomes, ligados ao card de tipo Idioma do mundo.
 * A tradução e os nomes são do núcleo puro (`languageTools.ts`) —
 * palavra sem tradução fica marcada, nunca inventada. Modo jogador:
 * só leitura e língua secreta fora (filtro na origem).
 */
export function LanguageView({ worldId }: { worldId: string }) {
  const t = useT()
  const readOnly = usePlayerMode()
  const { cards, cardTypes, media, createCard, loadWorldData, loadMedia } = useWorkspace()
  const languageType = cardTypes.find((type) => type.icon === 'languages')
  const languageCards = useMemo(
    () => cards.filter((c) => languageType && c.typeId === languageType.id),
    [cards, languageType],
  )
  const [cardId, setCardId] = useState<string | null>(null)
  const [words, setWords] = useState<LanguageWord[] | null>(null)
  const [letters, setLetters] = useState<LanguageLetter[]>([])
  const [search, setSearch] = useState('')
  const [draft, setDraft] = useState({ word: '', meaning: '', pronunciation: '', wordClass: '' })
  const [phrase, setPhrase] = useState('')
  const [toInvented, setToInvented] = useState(true)
  const [names, setNames] = useState<string[]>([])
  const [loadFailed, setLoadFailed] = useState(false)
  // Editor de símbolo (0.6.42): letra do alfabeto, palavra nova ou
  // palavra que já está no dicionário.
  const [symbolTarget, setSymbolTarget] = useState<
    { kind: 'letter'; letter: string } | { kind: 'word'; word: LanguageWord } | { kind: 'draft' } | null
  >(null)
  const [draftSymbolId, setDraftSymbolId] = useState<string | null>(null)

  useEffect(() => {
    if (!cardId && languageCards.length > 0) setCardId(languageCards[0].id)
    if (cardId && !languageCards.some((c) => c.id === cardId)) setCardId(languageCards[0]?.id ?? null)
  }, [languageCards, cardId])

  const load = useCallback(async () => {
    if (!cardId) {
      setWords([])
      setLetters([])
      return
    }
    try {
      const [w, l] = await Promise.all([
        safeCall(t('language.loadError'), () => window.atlas.language.words(worldId, cardId)),
        safeCall(t('language.loadError'), () => window.atlas.language.letters(worldId, cardId)),
      ])
      setWords(w)
      setLetters(l)
    } catch {
      setLoadFailed(true)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [worldId, cardId])

  useEffect(() => {
    setWords(null)
    setLoadFailed(false)
    void load()
  }, [load])

  const createLanguageCard = async () => {
    const card = await createCard({ title: t('language.newCardName'), typeId: languageType?.id ?? null })
    await loadWorldData(worldId)
    setCardId(card.id)
  }

  const addWord = async () => {
    if (!cardId || !draft.word.trim()) return
    await safeCall(t('language.loadError'), () =>
      window.atlas.language.createWord({ worldId, cardId, ...draft, symbolMediaId: draftSymbolId }),
    )
    setDraft({ word: '', meaning: '', pronunciation: '', wordClass: '' })
    setDraftSymbolId(null)
    await load()
  }

  const letterOf = (letter: string) => letters.find((l) => l.letter.toUpperCase() === letter)
  const mediaById = new Map(media.map((m) => [m.id, m]))

  const visibleWords = (words ?? []).filter((w) => {
    const q = search.trim().toLowerCase()
    return !q || w.word.toLowerCase().includes(q) || w.meaning.toLowerCase().includes(q)
  })
  const translation = phrase.trim() ? translatePhrase(words ?? [], phrase, toInvented) : []

  return (
    <div className="flex flex-col gap-4" data-language>
      <div>
        <h2 className="font-serif text-2xl">{t('language.title')}</h2>
        <p className="mt-1 max-w-3xl text-sm text-muted">{t('language.subtitle')}</p>
      </div>

      {languageCards.length === 0 ? (
        <div className="rounded-xl border border-line bg-panel p-6">
          <p className="text-muted">{t('language.noCard')}</p>
          {!readOnly && (
            <button className="mt-3 rounded bg-accent px-4 py-2 text-accent-ink" onClick={() => void createLanguageCard()}>
              {t('language.createCard')}
            </button>
          )}
        </div>
      ) : (
        <>
          <label className="flex items-center gap-2 text-sm">
            <span className="text-muted">{t('language.choose')}</span>
            <CardPickerField
              cards={languageCards}
              value={cardId}
              ariaLabel={t('language.choose')}
              dataAttr="language"
              onPick={(picked) => { if (picked) setCardId(picked.id) }}
            />
          </label>

          {loadFailed ? (
            <div className="rounded-xl border border-line bg-panel p-6 text-danger">{t('language.loadError')}</div>
          ) : !words ? (
            <LoadingState label={t('language.title')} lines={4} />
          ) : (
            <div className="grid gap-4 xl:grid-cols-2">
              <section className="rounded-xl border border-line bg-panel p-4" aria-label={t('language.dictionary')}>
                <div className="flex items-center gap-2">
                  <h3 className="flex-1 font-serif text-lg">{t('language.dictionary')} ({words.length})</h3>
                  <input
                    className="w-48 rounded bg-raised px-3 py-1.5 text-sm outline-none"
                    placeholder={t('language.searchPlaceholder')}
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>
                {!readOnly && (
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <input className="rounded bg-raised px-3 py-2 text-sm outline-none" placeholder={t('language.word')} aria-label={t('language.word')} value={draft.word} onChange={(e) => setDraft({ ...draft, word: e.target.value })} />
                    <input className="rounded bg-raised px-3 py-2 text-sm outline-none" placeholder={t('language.meaning')} aria-label={t('language.meaning')} value={draft.meaning} onChange={(e) => setDraft({ ...draft, meaning: e.target.value })} />
                    <input className="rounded bg-raised px-3 py-2 text-sm outline-none" placeholder={t('language.pronunciation')} aria-label={t('language.pronunciation')} value={draft.pronunciation} onChange={(e) => setDraft({ ...draft, pronunciation: e.target.value })} />
                    <input className="rounded bg-raised px-3 py-2 text-sm outline-none" placeholder={t('language.wordClass')} aria-label={t('language.wordClass')} value={draft.wordClass} onChange={(e) => setDraft({ ...draft, wordClass: e.target.value })} />
                    <button
                      className="col-span-2 flex items-center justify-center gap-2 rounded bg-raised px-4 py-2 text-sm"
                      onClick={() => setSymbolTarget({ kind: 'draft' })}
                      data-word-symbol-draft
                    >
                      {draftSymbolId && mediaById.get(draftSymbolId) && (
                        <img src={thumbUrl(mediaById.get(draftSymbolId)!.filePath, 128)} alt="" className="h-6 w-6 object-contain" />
                      )}
                      {draftSymbolId ? t('language.symbol.change') : t('language.symbol.choose')}
                    </button>
                    <button className="col-span-2 rounded bg-accent px-4 py-2 text-sm text-accent-ink disabled:opacity-50" disabled={!draft.word.trim()} onClick={() => void addWord()}>
                      {t('language.addWord')}
                    </button>
                  </div>
                )}
                <div className="mt-3 flex max-h-[420px] flex-col overflow-auto">
                  {visibleWords.length === 0 && <p className="text-sm text-muted">{t('language.emptyWords')}</p>}
                  {visibleWords.map((w) => (
                    <div key={w.id} className="flex items-center gap-2 border-b border-line/60 py-1.5 text-sm" data-language-word={w.word}>
                      {w.symbolMediaId && mediaById.get(w.symbolMediaId) && (
                        <img
                          src={thumbUrl(mediaById.get(w.symbolMediaId)!.filePath, 128)}
                          alt=""
                          className="h-8 w-8 shrink-0 object-contain"
                          data-word-symbol
                        />
                      )}
                      <span className="font-serif text-base font-medium">{w.word}</span>
                      {w.pronunciation && <span className="text-muted">/{w.pronunciation}/</span>}
                      {w.wordClass && <span className="rounded-full bg-raised px-2 py-0.5 text-xs text-muted">{w.wordClass}</span>}
                      <span className="min-w-0 flex-1 truncate text-muted">{w.meaning}</span>
                      {!readOnly && (
                        <button
                          className="shrink-0 rounded bg-raised px-2 py-0.5 text-xs"
                          onClick={() => setSymbolTarget({ kind: 'word', word: w })}
                          data-word-symbol-button
                        >
                          {w.symbolMediaId ? t('language.symbol.change') : t('language.symbol.choose')}
                        </button>
                      )}
                      {!readOnly && (
                        <button
                          className="text-muted hover:text-danger"
                          aria-label={t('language.deleteWord')}
                          title={t('language.deleteWord')}
                          onClick={async () => {
                            await safeCall(t('language.loadError'), () => window.atlas.language.removeWord(w.id))
                            await load()
                          }}
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </section>

              <div className="flex flex-col gap-4">
                <section className="rounded-xl border border-line bg-panel p-4" aria-label={t('language.translator')}>
                  <h3 className="font-serif text-lg">{t('language.translator')}</h3>
                  <div className="mt-2 flex gap-2">
                    <button className={`rounded-full px-3 py-1 text-sm ${toInvented ? 'bg-accent text-accent-ink' : 'bg-raised'}`} onClick={() => setToInvented(true)}>
                      {t('language.toInvented')}
                    </button>
                    <button className={`rounded-full px-3 py-1 text-sm ${!toInvented ? 'bg-accent text-accent-ink' : 'bg-raised'}`} onClick={() => setToInvented(false)}>
                      {t('language.toPortuguese')}
                    </button>
                  </div>
                  <input
                    className="mt-3 w-full rounded bg-raised px-3 py-2 outline-none"
                    placeholder={t('language.phrasePlaceholder')}
                    aria-label={t('language.translator')}
                    value={phrase}
                    onChange={(e) => setPhrase(e.target.value)}
                  />
                  {translation.length > 0 && (
                    <p className="mt-3 font-serif text-xl leading-relaxed" data-translation>
                      {translation.map((token, i) => {
                        const entry = (words ?? []).find(
                          (w) =>
                            w.word.toLowerCase() === (toInvented ? token.translated : token.original)?.toLowerCase() ||
                            w.meaning.toLowerCase() === (toInvented ? token.original : token.translated)?.toLowerCase(),
                        )
                        const symbol = entry?.symbolMediaId ? mediaById.get(entry.symbolMediaId) : undefined
                        return token.translated !== null ? (
                          <span key={i} className="inline-flex items-center gap-1 align-middle">
                            {symbol && <img src={thumbUrl(symbol.filePath, 128)} alt="" className="inline h-7 w-7 object-contain" data-translation-symbol />}
                            {token.translated}{' '}
                          </span>
                        ) : (
                          <span key={i} className="text-danger" title={t('language.unknown')}>
                            [{token.original}]{' '}
                          </span>
                        )
                      })}
                    </p>
                  )}
                  <div className="mt-3">
                    <ScriptRenderButton worldId={worldId} text={phrase} />
                  </div>
                  <div className="mt-4 border-t border-line pt-3">
                    <div className="flex items-center gap-3">
                      <h4 className="font-serif">{t('language.names')}</h4>
                      <button
                        className="rounded bg-raised px-3 py-1 text-sm hover:text-accent"
                        onClick={() => setNames(generateLanguageNames(words, 8))}
                      >
                        {t('language.generateNames')}
                      </button>
                    </div>
                    <p className="mt-1 text-sm text-muted">{t('language.namesHint')}</p>
                    {names.length > 0 && (
                      <p className="mt-2 flex flex-wrap gap-1.5" data-generated-names>
                        {names.map((name) => (
                          <span key={name} className="rounded-full bg-raised px-3 py-1 font-serif">{name}</span>
                        ))}
                      </p>
                    )}
                  </div>
                </section>

                <section className="rounded-xl border border-line bg-panel p-4" aria-label={t('language.alphabet')}>
                  <h3 className="font-serif text-lg">{t('language.alphabet')}</h3>
                  <p className="mt-1 text-sm text-muted">{t('language.alphabetHint')}</p>
                  <div className="mt-3 grid grid-cols-4 gap-2 sm:grid-cols-6">
                    {LETTERS.map((letter) => {
                      const entry = letterOf(letter)
                      const symbolMedia = entry?.mediaId ? mediaById.get(entry.mediaId) : undefined
                      return (
                        <div key={letter} className="flex flex-col items-center gap-1 rounded-lg bg-raised p-2">
                          <span className="text-xs font-medium text-muted">{letter}</span>
                          {symbolMedia ? (
                            <img src={thumbUrl(symbolMedia.filePath, 128)} alt="" className="h-9 w-9 object-contain" />
                          ) : (
                            <span className="flex h-9 items-center font-serif text-2xl leading-none">{entry?.symbol || '·'}</span>
                          )}
                          {!readOnly && (
                            <>
                              <input
                                className="w-full rounded bg-panel px-1 py-0.5 text-center text-sm outline-none"
                                placeholder={t('language.symbolPlaceholder')}
                                aria-label={`${t('language.alphabet')} ${letter}`}
                                defaultValue={entry?.symbol ?? ''}
                                onBlur={async (e) => {
                                  if (!cardId || e.target.value === (entry?.symbol ?? '')) return
                                  await safeCall(t('language.loadError'), () =>
                                    window.atlas.language.setLetter({ worldId, cardId, letter, symbol: e.target.value, mediaId: entry?.mediaId ?? null }),
                                  )
                                  await load()
                                }}
                              />
                              <button
                                className="w-full rounded bg-panel px-1 py-1 text-xs"
                                aria-label={`${t('language.symbolImage')} ${letter}`}
                                onClick={() => setSymbolTarget({ kind: 'letter', letter })}
                                data-letter-symbol-button={letter}
                              >
                                {entry?.mediaId ? t('language.symbol.change') : t('language.symbol.choose')}
                              </button>
                            </>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </section>
              </div>
            </div>
          )}
        </>
      )}

      {symbolTarget && cardId && (
        <SymbolEditorModal
          worldId={worldId}
          title={
            symbolTarget.kind === 'letter'
              ? t('language.symbol.forLetter', { letter: symbolTarget.letter })
              : symbolTarget.kind === 'word'
                ? t('language.symbol.forWord', { word: symbolTarget.word.word })
                : t('language.symbol.choose')
          }
          currentId={
            symbolTarget.kind === 'letter'
              ? (letterOf(symbolTarget.letter)?.mediaId ?? null)
              : symbolTarget.kind === 'word'
                ? symbolTarget.word.symbolMediaId
                : draftSymbolId
          }
          onClose={() => setSymbolTarget(null)}
          onPick={async (mediaId) => {
            const target = symbolTarget
            setSymbolTarget(null)
            // Símbolo recortado/desenhado entrou na biblioteca agora:
            // recarrega a lista para a miniatura aparecer na tela.
            await loadMedia(worldId)
            if (target.kind === 'draft') {
              setDraftSymbolId(mediaId)
              return
            }
            if (target.kind === 'letter') {
              const entry = letterOf(target.letter)
              await safeCall(t('language.loadError'), () =>
                window.atlas.language.setLetter({
                  worldId,
                  cardId,
                  letter: target.letter,
                  symbol: entry?.symbol ?? '',
                  mediaId,
                }),
              )
            } else {
              await safeCall(t('language.loadError'), () =>
                window.atlas.language.updateWord(target.word.id, { symbolMediaId: mediaId }),
              )
            }
            await load()
          }}
        />
      )}
    </div>
  )
}
