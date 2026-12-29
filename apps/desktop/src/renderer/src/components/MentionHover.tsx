import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Card } from '@atlas/core'
import {
  SPAN_SCALE,
  cardBaseImagePath,
  docText,
  parseInlineMentions,
  headingPrefixLength,
  parseSpanRuns,
  segmentAutoLinks,
  setBodyText,
  type SpanSize,
} from '@atlas/core/browser'
import { useCardAutosave } from '../lib/autosave'
import { isVideoMedia, mediaUrl, thumbUrl } from '../lib/media'
import { coverStyleOf } from '../lib/coverAdjustStyle'
import { useT } from '../store/locale'
import { usePlayerMode } from '../store/player'
import { useWorkspace } from '../store/workspace'
import { useAutoLinkIndex } from '../store/autoLink'
import { useCardRename } from './RenameCard'

/**
 * Menção em linha com cartãozinho no hover (0.6.31, pedido do laderic
 * a partir da referência do app "The Autor"): um texto só — nada de
 * editor em cima e leitura embaixo repetindo o mesmo texto. A menção
 * fica azul e a tag laranja no próprio texto; passar o mouse abre um
 * cartãozinho flutuante (foto ou imagem base, tipo, nome, resumo,
 * Editar aqui / Abrir card; na tag, quantos cards e a lista curta).
 *
 * - `MentionLink`: menção clicável nas superfícies de leitura (Wiki,
 *   documento de texto, card em modo jogador). Clique abre como antes.
 * - O editor de texto único mora em `RichTextEditor.tsx` (1.0.30):
 *   contenteditable com o mesmo texto pintado — menção azul, tag
 *   laranja, tamanho de trecho e título com o cursor no lugar
 *   certo. Editar continua igual (@/# com sugestão) e clicar na
 *   menção abre o card/tag como hyperlink (0.6.32).
 * - Modo jogador: card secreto não está na lista de cards da tela,
 *   então a menção não vira link nem cartão; o resumo sai limpo de
 *   trecho secreto em qualquer modo e o Editar aqui some.
 */

export type MentionTarget = { kind: 'card'; cardId: string } | { kind: 'tag'; tag: string }

const POPUP_WIDTH = 320

function popupPosition(rect: DOMRect, tall: boolean): { left: number; top: number } {
  const height = tall ? 380 : 250
  const left = Math.max(8, Math.min(rect.left, window.innerWidth - POPUP_WIDTH - 8))
  const below = rect.bottom + 6
  const top = below + height <= window.innerHeight - 8 ? below : Math.max(8, rect.top - height - 6)
  return { left, top }
}

/** Mini editor do "Editar aqui": título e texto, autosave igual ao editor. */
function QuickEdit({ card }: { card: Card }) {
  const t = useT()
  const patchCardLocal = useWorkspace((s) => s.patchCardLocal)
  const { stage, flush } = useCardAutosave(card.id)
  const [title, setTitle] = useState(card.title)
  const [savedTitle, setSavedTitle] = useState(card.title)
  const rename = useCardRename({
    cardId: card.id,
    worldId: card.worldId,
    flush,
    onRenamed: (renamed) => {
      setTitle(renamed.title)
      setSavedTitle(renamed.title)
      patchCardLocal(renamed.id, renamed)
    },
    onCancel: () => setTitle(savedTitle),
  })
  const [text, setText] = useState(() => docText(card.content))
  return (
    <div className="flex flex-col gap-2">
      <input
        className="rounded bg-raised px-2.5 py-1.5 font-serif text-base text-ink outline-none"
        value={title}
        data-quick-title
        aria-label={t('mention.editTitleAria')}
        onChange={(e) => setTitle(e.target.value)}
        onBlur={() => {
          if (title.trim() && title.trim() !== savedTitle) rename.requestRename(title)
          else setTitle(savedTitle)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
          if (e.key === 'Escape') setTitle(savedTitle)
        }}
      />
      {rename.dialog}
      <textarea
        className="min-h-28 resize-y rounded bg-raised px-2.5 py-2 font-serif text-sm leading-relaxed text-ink outline-none"
        value={text}
        aria-label={t('mention.editTextAria')}
        onChange={(e) => {
          setText(e.target.value)
          const content = setBodyText(card.content, e.target.value)
          stage({ content })
          patchCardLocal(card.id, { content })
        }}
      />
    </div>
  )
}

export function MentionPopup({
  target,
  anchorRect,
  currentCardId,
  onOpenCard,
  onOpenTag,
  onMouseEnter,
  onMouseLeave,
  onClose,
}: {
  target: MentionTarget
  anchorRect: DOMRect
  /** Card aberto na tela (se for ele mesmo, não oferece Editar aqui). */
  currentCardId?: string | null
  onOpenCard: (id: string) => void
  onOpenTag: (tag: string) => void
  onMouseEnter: () => void
  onMouseLeave: () => void
  onClose: () => void
}) {
  const t = useT()
  const readOnly = usePlayerMode()
  const cards = useWorkspace((s) => s.cards)
  const cardTypes = useWorkspace((s) => s.cardTypes)
  const media = useWorkspace((s) => s.media)
  const ensureMediaItems = useWorkspace((s) => s.ensureMediaItems)
  const tagMeta = useWorkspace((s) => s.tagMeta)
  const [editing, setEditing] = useState(false)
  // "Editar aqui" edita o texto inteiro: busca o card completo só
  // nesse clique (a lista guarda resumo, 1.0.18) — nunca edita a
  // partir do trecho, que apagaria o resto do texto.
  const [fullCard, setFullCard] = useState<Card | null>(null)

  const card = target.kind === 'card' ? cards.find((c) => c.id === target.cardId) : undefined

  useEffect(() => {
    if (card?.coverMediaId) void ensureMediaItems([card.coverMediaId])
  }, [card?.coverMediaId, ensureMediaItems])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  // Card sumiu da lista (apagado, ou secreto no modo jogador): sem cartão.
  if (target.kind === 'card' && !card) return null

  const pos = popupPosition(anchorRect, editing)
  const type = card ? cardTypes.find((ct) => ct.id === card.typeId) : undefined
  const cover = card?.coverMediaId ? media.find((m) => m.id === card.coverMediaId) : undefined
  const baseImage = card ? cardBaseImagePath(type) : null
  const summary = card ? card.excerpt : ''

  const tagCards =
    target.kind === 'tag' ? cards.filter((c) => c.tags.includes(target.tag)) : []
  const tagDescription =
    target.kind === 'tag' ? tagMeta.find((m) => m.tag === target.tag)?.description : undefined

  return createPortal(
    <div
      data-mention-popup
      role="dialog"
      aria-label={card ? card.title : `#${target.kind === 'tag' ? target.tag : ''}`}
      className="fixed z-[70] rounded-xl border border-line bg-panel p-3 shadow-lg"
      style={{ left: pos.left, top: pos.top, width: POPUP_WIDTH }}
      onMouseEnter={onMouseEnter}
      onMouseLeave={() => {
        if (!editing) onMouseLeave()
      }}
    >
      <button
        className="absolute right-2 top-2 rounded-full px-1.5 text-muted hover:text-ink"
        aria-label={t('common.close')}
        onClick={onClose}
      >
        ✕
      </button>
      {card ? (
        <div className="flex flex-col gap-2">
          <div className="flex items-start gap-3 pr-5">
            {cover ? (
              isVideoMedia(cover) ? (
                <video src={mediaUrl(cover.filePath)} className="h-16 w-16 shrink-0 rounded-lg object-cover" preload="metadata" muted />
              ) : (
                <span className="relative h-16 w-16 shrink-0 overflow-hidden rounded-lg">
                  <img src={thumbUrl(cover.filePath, 128)} alt="" className="absolute inset-0 h-full w-full object-cover" style={coverStyleOf(card?.properties)} data-card-cover />
                </span>
              )
            ) : baseImage ? (
              <img src={baseImage} alt="" data-card-base-image className="h-16 w-16 shrink-0 rounded-lg object-cover" />
            ) : (
              <span
                className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg font-serif text-3xl"
                style={{ background: type?.color ?? 'var(--raised)' }}
                aria-hidden
              >
                {card.title.trim().charAt(0).toUpperCase() || '?'}
              </span>
            )}
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-widest text-muted">
                {type?.name ?? t('common.noType')}
              </p>
              <p className="font-serif text-lg font-medium leading-tight">{card.title}</p>
              {(card.aliases ?? []).length > 0 && (
                <p className="mt-0.5 text-xs text-muted" data-mention-aliases>
                  {t('mention.aliases', { aliases: card.aliases.join(', ') })}
                </p>
              )}
              {card.secret && (
                <span className="mt-1 inline-block rounded-full bg-raised px-2 py-0.5 text-xs font-medium">
                  {t('mention.secretBadge')}
                </span>
              )}
            </div>
          </div>
          {editing && fullCard ? (
            <QuickEdit card={fullCard} />
          ) : (
            <p className="text-sm leading-relaxed text-muted">{summary || t('mention.noSummary')}</p>
          )}
          <div className="flex gap-2">
            {!readOnly && currentCardId !== card.id && (
              <button
                className="flex-1 rounded-lg border border-line px-3 py-1.5 text-sm font-medium hover:bg-raised"
                onClick={() => {
                  if (editing) {
                    setEditing(false)
                    return
                  }
                  void window.atlas.cards.get(card.id).then((result) => {
                    if (result.ok && result.data) {
                      setFullCard(result.data)
                      setEditing(true)
                    }
                  })
                }}
              >
                ✎ {t('mention.editHere')}
              </button>
            )}
            <button
              className="flex-1 rounded-lg bg-accent px-3 py-1.5 text-sm font-medium text-accent-ink"
              onClick={() => {
                onClose()
                onOpenCard(card.id)
              }}
            >
              {t('mention.openCard')} →
            </button>
          </div>
        </div>
      ) : target.kind === 'tag' ? (
        <div className="flex flex-col gap-2">
          <p className="pr-5 font-serif text-lg font-medium leading-tight text-tag">#{target.tag}</p>
          {tagDescription && <p className="text-sm leading-relaxed text-muted">{tagDescription}</p>}
          <p className="text-xs font-semibold uppercase tracking-widest text-muted">
            {tagCards.length === 0
              ? t('mention.tagNone')
              : tagCards.length === 1
                ? t('mention.tagCountOne')
                : t('mention.tagCount', { count: tagCards.length })}
          </p>
          {tagCards.length > 0 && (
            <ul className="flex flex-col">
              {tagCards.slice(0, 6).map((c) => (
                <li key={c.id}>
                  <button
                    className="w-full truncate rounded px-2 py-1 text-left text-sm hover:bg-raised"
                    onClick={() => {
                      onClose()
                      onOpenCard(c.id)
                    }}
                  >
                    {c.title}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <button
            className="rounded-lg bg-accent px-3 py-1.5 text-sm font-medium text-accent-ink"
            onClick={() => {
              onClose()
              onOpenTag(target.tag)
            }}
          >
            {t('mention.tagSeeCards')} →
          </button>
        </div>
      ) : null}
    </div>,
    document.body,
  )
}

/** Estado do cartãozinho: abre com uma pausa curta, fecha com folga. */
export function useHoverPopup() {
  const [open, setOpen] = useState<{ target: MentionTarget; rect: DOMRect } | null>(null)
  const timer = useRef<number | undefined>(undefined)
  // Alvo já agendado ou aberto: mover o mouse DENTRO da menção gera
  // vários mousemove — reagendar/cancelar a cada um fazia o cartão
  // nunca abrir no uso real (0.6.32, print do laderic). A sonda antiga
  // posicionava o mouse de uma vez e esperava parado, por isso passava.
  const pendingKey = useRef<string | null>(null)
  // Mouse dentro do cartão: o "sair da menção" pode chegar depois do
  // "entrar no cartão" (o cartão é portal, fora do texto) — sem esta
  // trava, mover o mouse para dentro do cartão fechava ele.
  const insidePopup = useRef(false)
  // Callbacks estáveis (1.0.38): o editor fecha o cartão ao desmontar
  // com useEffect(..., [closeNow]); se closeNow mudasse a cada render,
  // a limpeza rodava no render seguinte e cancelava o cartão agendado
  // — o hover no editor nunca abria.
  const clear = useCallback(() => window.clearTimeout(timer.current), [])
  const scheduleOpen = useCallback((target: MentionTarget, rect: DOMRect, delay = 160) => {
    const key = target.kind === 'card' ? target.cardId : `#${target.tag}`
    if (pendingKey.current === key) return
    pendingKey.current = key
    clear()
    timer.current = window.setTimeout(() => setOpen({ target, rect }), delay)
  }, [clear])
  const scheduleClose = useCallback((delay = 300) => {
    pendingKey.current = null
    clear()
    timer.current = window.setTimeout(() => {
      if (!insidePopup.current) setOpen(null)
    }, delay)
  }, [clear])
  const enterPopup = useCallback(() => {
    insidePopup.current = true
    clear()
  }, [clear])
  const leavePopup = useCallback(() => {
    insidePopup.current = false
    scheduleClose()
  }, [scheduleClose])
  const closeNow = useCallback(() => {
    clear()
    pendingKey.current = null
    insidePopup.current = false
    setOpen(null)
  }, [clear])
  useEffect(() => () => window.clearTimeout(timer.current), [])
  return { open, scheduleOpen, scheduleClose, closeNow, cancel: clear, enterPopup, leavePopup }
}

/**
 * Menção/tag clicável na leitura, com o cartãozinho no hover. Se o
 * card não está na lista da tela (apagado ou secreto no modo
 * jogador), vira texto comum — sem link, sem cartão.
 */
export function MentionLink({
  target,
  label,
  currentCardId,
  onOpenCard,
  onOpenTag,
  autoLink = false,
}: {
  target: MentionTarget
  label: string
  currentCardId?: string | null
  onOpenCard: (id: string) => void
  onOpenTag: (tag: string) => void
  /** Ligação automática (0.6.48): sublinhado pontilhado discreto, sem o azul da @menção. */
  autoLink?: boolean
}) {
  const cards = useWorkspace((s) => s.cards)
  const { open, scheduleOpen, scheduleClose, closeNow, enterPopup, leavePopup } = useHoverPopup()
  const exists = target.kind === 'tag' || cards.some((c) => c.id === target.cardId)
  if (!exists) return <span>{label}</span>
  return (
    <>
      <button
        type="button"
        data-mention-link={target.kind}
        data-autolink-link={autoLink ? '1' : undefined}
        className={
          autoLink
            ? 'underline decoration-dotted decoration-muted underline-offset-4 hover:brightness-125'
            : target.kind === 'card'
              ? 'font-medium text-mention underline decoration-1 underline-offset-4 hover:brightness-125'
              : 'font-medium text-tag underline decoration-dotted underline-offset-4 hover:brightness-125'
        }
        onMouseEnter={(e) => scheduleOpen(target, e.currentTarget.getBoundingClientRect())}
        onMouseLeave={() => scheduleClose()}
        onFocus={(e) => scheduleOpen(target, e.currentTarget.getBoundingClientRect(), 0)}
        onBlur={() => scheduleClose(0)}
        onClick={() => {
          closeNow()
          if (target.kind === 'card') onOpenCard(target.cardId)
          else onOpenTag(target.tag)
        }}
      >
        {label}
      </button>
      {open && (
        <MentionPopup
          target={open.target}
          anchorRect={open.rect}
          currentCardId={currentCardId}
          onOpenCard={onOpenCard}
          onOpenTag={onOpenTag}
          onMouseEnter={enterPopup}
          onMouseLeave={leavePopup}
          onClose={closeNow}
        />
      )}
    </>
  )
}

/**
 * Um nó de texto do documento na leitura (Wiki, card no modo
 * jogador): tamanho de trecho (1.0.30) sem os marcadores, trecho
 * secreto destacado com 🔒 e ligação automática — dentro de segredo
 * não liga, e o próprio card não liga nele mesmo.
 */
export function FormattedTextNode({
  text,
  currentCardId,
  onOpenCard,
  onOpenTag,
  secretTitle,
  stripHeadingPrefix = false,
}: {
  text: string
  currentCardId?: string | null
  onOpenCard: (id: string) => void
  onOpenTag: (tag: string) => void
  secretTitle?: string
  /** Tira o `# ` do começo (o parágrafo já está com cara de título). */
  stripHeadingPrefix?: boolean
}) {
  const cards = useWorkspace((s) => s.cards)
  const autoLink = useAutoLinkIndex(cards)
  const renderAutoLinked = (part: string, size: SpanSize | null, key: number) => {
    const style = size ? { fontSize: `${SPAN_SCALE[size]}em` } : undefined
    if (!autoLink) {
      return (
        <span key={key} style={style} data-span-size={size ?? undefined}>
          {part}
        </span>
      )
    }
    return (
      <span key={key} style={style} data-span-size={size ?? undefined}>
        {segmentAutoLinks(part, autoLink, { excludeCardId: currentCardId }).map((seg, j) =>
          seg.kind === 'autolink' ? (
            <MentionLink
              key={j}
              target={{ kind: 'card', cardId: seg.cardId }}
              label={seg.text}
              currentCardId={currentCardId}
              onOpenCard={onOpenCard}
              onOpenTag={onOpenTag}
              autoLink
            />
          ) : (
            <span key={j}>{seg.text}</span>
          ),
        )}
      </span>
    )
  }
  // Segredo primeiro (||…||), tamanho de trecho dentro de cada parte:
  // os marcadores de tamanho somem, o conteúdo fica no tamanho dele.
  const parts = (stripHeadingPrefix ? text.slice(headingPrefixLength(text)) : text).split('||')
  return (
    <>
      {parts.map((part, i) => {
        const runs = parseSpanRuns(part).filter((run) => !run.marker)
        const content = runs.map((run, j) => renderAutoLinked(run.text, run.size, j))
        return i % 2 === 1 ? (
          <mark key={i} className="rounded bg-raised px-1 text-ink" title={secretTitle}>
            🔒 {content}
          </mark>
        ) : (
          <span key={i}>{content}</span>
        )
      })}
    </>
  )
}

/** Texto puro com menções/tags em linha (documento de texto). */
export function InlineMentionText({
  text,
  currentCardId,
  onOpenCard,
  onOpenTag,
}: {
  text: string
  currentCardId?: string | null
  onOpenCard: (id: string) => void
  onOpenTag: (tag: string) => void
}) {
  const cards = useWorkspace((s) => s.cards)
  const autoLink = useAutoLinkIndex(cards)
  const segments = parseInlineMentions(text, cards, { autoLink, excludeCardId: currentCardId })
  // Tamanho de trecho (1.0.30): cruza com os pedaços de menção e
  // esconde os marcadores — na leitura só o tamanho fica.
  const spanRuns = parseSpanRuns(text)
  const pieces: { text: string; size: SpanSize | null; seg: (typeof segments)[number] }[] = []
  let segIndex = 0
  let segOffset = 0
  let spanIndex = 0
  let spanOffset = 0
  let pos = 0
  while (pos < text.length) {
    const seg = segments[segIndex]
    const span = spanRuns[spanIndex]
    if (!seg || !span) break
    const take = Math.min(seg.text.length - segOffset, span.text.length - spanOffset)
    if (take <= 0) break
    if (!span.marker) pieces.push({ text: text.slice(pos, pos + take), size: span.size, seg })
    pos += take
    segOffset += take
    spanOffset += take
    if (segOffset >= seg.text.length) {
      segIndex++
      segOffset = 0
    }
    if (spanOffset >= span.text.length) {
      spanIndex++
      spanOffset = 0
    }
  }
  return (
    <>
      {pieces.map((piece, i) => {
        const seg = piece.seg
        const style = piece.size ? { fontSize: `${SPAN_SCALE[piece.size]}em` } : undefined
        const inner =
          seg.kind === 'text' ? (
            piece.text
          ) : seg.kind === 'autolink' ? (
            <MentionLink
              target={{ kind: 'card', cardId: seg.cardId }}
              label={piece.text}
              currentCardId={currentCardId}
              onOpenCard={onOpenCard}
              onOpenTag={onOpenTag}
              autoLink
            />
          ) : seg.kind === 'mention' ? (
            <MentionLink
              target={{ kind: 'card', cardId: seg.cardId }}
              label={piece.text.replace(/^@/, '')}
              currentCardId={currentCardId}
              onOpenCard={onOpenCard}
              onOpenTag={onOpenTag}
            />
          ) : (
            <MentionLink
              target={{ kind: 'tag', tag: seg.tag }}
              label={piece.text}
              currentCardId={currentCardId}
              onOpenCard={onOpenCard}
              onOpenTag={onOpenTag}
            />
          )
        return (
          <span key={i} style={style} data-span-size={piece.size ?? undefined}>
            {inner}
          </span>
        )
      })}
    </>
  )
}
