import { forwardRef, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Card } from '@atlas/core'
import {
  cardBaseImagePath,
  docText,
  parseInlineMentions,
  type InlineAutoLinkOptions,
  type InlineSegment,
  setBodyText,
} from '@atlas/core/browser'
import { useCardAutosave } from '../lib/autosave'
import { isVideoMedia, mediaUrl, thumbUrl } from '../lib/media'
import { useT } from '../store/locale'
import { usePlayerMode } from '../store/player'
import { useWorkspace } from '../store/workspace'
import { useAutoLinkIndex } from '../store/autoLink'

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
 * - `MentionTextarea`: o editor de texto único — um textarea
 *   transparente sobre um fundo que pinta o MESMO texto com as cores
 *   no mesmo lugar (mesma fonte, respiro e quebra de linha). Editar
 *   continua igual (@/# com sugestão), a cor e o hover já estão no
 *   texto que se está escrevendo e clicar na menção abre o card/tag
 *   como hyperlink (0.6.32).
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
  const { stage } = useCardAutosave(card.id)
  const [title, setTitle] = useState(card.title)
  const [text, setText] = useState(() => docText(card.content))
  return (
    <div className="flex flex-col gap-2">
      <input
        className="rounded bg-raised px-2.5 py-1.5 font-serif text-base text-ink outline-none"
        value={title}
        aria-label={t('mention.editTitleAria')}
        onChange={(e) => {
          setTitle(e.target.value)
          if (e.target.value.trim()) {
            stage({ title: e.target.value })
            patchCardLocal(card.id, { title: e.target.value })
          }
        }}
      />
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
                <img src={thumbUrl(cover.filePath, 128)} alt="" className="h-16 w-16 shrink-0 rounded-lg object-cover" />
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
function useHoverPopup() {
  const [open, setOpen] = useState<{ target: MentionTarget; rect: DOMRect } | null>(null)
  const timer = useRef<number | undefined>(undefined)
  // Alvo já agendado ou aberto: mover o mouse DENTRO da menção gera
  // vários mousemove — reagendar/cancelar a cada um fazia o cartão
  // nunca abrir no uso real (0.6.32, print do laderic). A sonda antiga
  // posicionava o mouse de uma vez e esperava parado, por isso passava.
  const pendingKey = useRef<string | null>(null)
  const targetKey = (target: MentionTarget) => (target.kind === 'card' ? target.cardId : `#${target.tag}`)
  // Mouse dentro do cartão: o "sair da menção" pode chegar depois do
  // "entrar no cartão" (o cartão é portal, fora do texto) — sem esta
  // trava, mover o mouse para dentro do cartão fechava ele.
  const insidePopup = useRef(false)
  const clear = () => window.clearTimeout(timer.current)
  const scheduleOpen = (target: MentionTarget, rect: DOMRect, delay = 160) => {
    const key = targetKey(target)
    if (pendingKey.current === key) return
    pendingKey.current = key
    clear()
    timer.current = window.setTimeout(() => setOpen({ target, rect }), delay)
  }
  const scheduleClose = (delay = 300) => {
    pendingKey.current = null
    clear()
    timer.current = window.setTimeout(() => {
      if (!insidePopup.current) setOpen(null)
    }, delay)
  }
  const enterPopup = () => {
    insidePopup.current = true
    clear()
  }
  const leavePopup = () => {
    insidePopup.current = false
    scheduleClose()
  }
  const closeNow = () => {
    clear()
    pendingKey.current = null
    insidePopup.current = false
    setOpen(null)
  }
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

/** Texto puro com menções/tags em linha (capítulo, documento de texto). */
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
  return (
    <>
      {segments.map((seg, i) =>
        seg.kind === 'text' ? (
          <span key={i}>{seg.text}</span>
        ) : seg.kind === 'autolink' ? (
          <MentionLink
            key={i}
            target={{ kind: 'card', cardId: seg.cardId }}
            label={seg.text}
            currentCardId={currentCardId}
            onOpenCard={onOpenCard}
            onOpenTag={onOpenTag}
            autoLink
          />
        ) : seg.kind === 'mention' ? (
          <MentionLink
            key={i}
            target={{ kind: 'card', cardId: seg.cardId }}
            label={seg.label}
            currentCardId={currentCardId}
            onOpenCard={onOpenCard}
            onOpenTag={onOpenTag}
          />
        ) : (
          <MentionLink
            key={i}
            target={{ kind: 'tag', tag: seg.tag }}
            label={seg.text}
            currentCardId={currentCardId}
            onOpenCard={onOpenCard}
            onOpenTag={onOpenTag}
          />
        ),
      )}
    </>
  )
}

/**
 * O fundo pintado do editor de texto único: o mesmo texto, com menção
 * azul e tag laranja. `segments` vem de quem chama (nós do documento
 * do card, preservando o id; ou texto puro do capítulo). Trecho
 * secreto `||…||` ganha destaque sem mudar a largura (sem respiro
 * extra), para não desalinhar do textarea.
 */
export type BackdropSegment = InlineSegment

export function backdropFromPlainText(
  text: string,
  cards: readonly { id: string; title: string; aliases?: readonly string[] }[],
  opts?: InlineAutoLinkOptions,
): BackdropSegment[] {
  return parseInlineMentions(text, cards, opts)
}

function BackdropText({ text }: { text: string }) {
  const parts = text.split('||')
  if (parts.length === 1) return <>{text}</>
  return (
    <>
      {parts.map((part, i) =>
        i % 2 === 1 ? (
          <mark key={i} className="rounded-sm bg-raised text-ink">
            {part}
          </mark>
        ) : (
          <span key={i}>{part}</span>
        ),
      )}
    </>
  )
}

interface MentionTextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  segments: BackdropSegment[]
  /** Classes da caixa (fundo, cantos, altura) — o texto usa as do textarea. */
  boxClassName?: string
  currentCardId?: string | null
  onOpenCard: (id: string) => void
  onOpenTag: (tag: string) => void
}

/**
 * Editor de texto único (0.6.31): textarea transparente sobre o fundo
 * pintado. Passar o mouse sobre uma menção/tag no texto abre o
 * cartãozinho (o acerto é pela posição do trecho pintado) e clicar
 * nela funciona como hyperlink: vai para o card/tag (0.6.32, pedido
 * do laderic). Clicar fora da menção continua colocando o cursor para
 * editar, e arrastar para selecionar texto não navega.
 */
export const MentionTextarea = forwardRef<HTMLTextAreaElement, MentionTextareaProps>(
  function MentionTextarea(
    { segments, boxClassName = '', currentCardId, onOpenCard, onOpenTag, className = '', onScroll, onChange, onMouseDown, onMouseUp, ...rest },
    ref,
  ) {
    const backdropRef = useRef<HTMLDivElement | null>(null)
    const { open, scheduleOpen, scheduleClose, closeNow, enterPopup, leavePopup } = useHoverPopup()
    const hoverKey = useRef<string | null>(null)
    const [overMention, setOverMention] = useState(false)
    const raf = useRef<number | undefined>(undefined)
    // Última posição do mouse: o rAF processa a MAIS RECENTE, nunca
    // descarta o evento final do movimento (descartar fazia o hover
    // não disparar quando o mouse parava sobre a menção — 0.6.32).
    const latestPos = useRef<{ x: number; y: number } | null>(null)
    const pressRef = useRef<{ x: number; y: number; time: number; key: string; target: MentionTarget } | null>(null)

    const hitAt = (
      clientX: number,
      clientY: number,
    ): { target: MentionTarget; rect: DOMRect; key: string } | null => {
      const spans = backdropRef.current?.querySelectorAll<HTMLElement>('[data-backdrop-mention]')
      let found: { target: MentionTarget; rect: DOMRect; key: string } | null = null
      spans?.forEach((span) => {
        if (found) return
        for (const rect of span.getClientRects()) {
          if (clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom) {
            const cardId = span.dataset.cardId
            const tag = span.dataset.tag
            found = {
              target: cardId ? { kind: 'card', cardId } : { kind: 'tag', tag: tag ?? '' },
              rect,
              key: cardId ?? `#${tag}`,
            }
            break
          }
        }
      })
      return found
    }

    const onMouseMove = (e: React.MouseEvent) => {
      latestPos.current = { x: e.clientX, y: e.clientY }
      if (raf.current) return
      raf.current = window.requestAnimationFrame(() => {
        raf.current = undefined
        const pos = latestPos.current
        if (!pos) return
        const found = hitAt(pos.x, pos.y)
        setOverMention(!!found)
        if (found) {
          if (hoverKey.current !== found.key) {
            hoverKey.current = found.key
            scheduleOpen(found.target, found.rect)
          }
          // Mesmo alvo: não cancela nem reagenda — o cartão abre na
          // pausa curta mesmo com o mouse se mexendo dentro da menção.
        } else if (hoverKey.current !== null) {
          hoverKey.current = null
          scheduleClose()
        }
      })
    }

    return (
      <div className={`relative ${boxClassName}`} onMouseMove={onMouseMove} onMouseLeave={() => { hoverKey.current = null; setOverMention(false); scheduleClose() }}>
        <div
          ref={backdropRef}
          aria-hidden
          style={rest.style}
          className={`pointer-events-none absolute inset-0 overflow-hidden whitespace-pre-wrap break-words text-ink ${className}`}
        >
          {segments.map((seg, i) =>
            seg.kind === 'text' ? (
              <span key={i}>
                <BackdropText text={seg.text} />
              </span>
            ) : seg.kind === 'mention' ? (
              <span
                key={i}
                data-backdrop-mention
                data-card-id={seg.cardId}
                className="text-mention underline decoration-1 underline-offset-4"
              >
                {seg.text}
              </span>
            ) : seg.kind === 'autolink' ? (
              <span
                key={i}
                data-backdrop-mention
                data-autolink
                data-card-id={seg.cardId}
                className="underline decoration-dotted decoration-muted underline-offset-4"
              >
                {seg.text}
              </span>
            ) : (
              <span
                key={i}
                data-backdrop-mention
                data-tag={seg.tag}
                className="text-tag underline decoration-dotted underline-offset-4"
              >
                {seg.text}
              </span>
            ),
          )}
          {/* Linha final vazia: o fundo acompanha a altura do texto. */}
          {'\n'}
        </div>
        <textarea
          ref={ref}
          {...rest}
          style={{ ...(rest.style ?? {}), cursor: overMention ? 'pointer' : undefined }}
          className={`mention-editor-textarea relative block h-full w-full bg-transparent outline-none ${className}`}
          onMouseDown={(e) => {
            pressRef.current = null
            if (e.button === 0) {
              const hit = hitAt(e.clientX, e.clientY)
              if (hit) pressRef.current = { x: e.clientX, y: e.clientY, time: Date.now(), key: hit.key, target: hit.target }
            }
            onMouseDown?.(e)
          }}
          onMouseUp={(e) => {
            const press = pressRef.current
            pressRef.current = null
            onMouseUp?.(e)
            // Clique (sem arrastar) na menção = hyperlink. Arrastar
            // para selecionar, clique longo ou soltar fora não navega.
            if (!press || e.button !== 0) return
            if (Math.hypot(e.clientX - press.x, e.clientY - press.y) > 6) return
            if (Date.now() - press.time > 600) return
            const hit = hitAt(e.clientX, e.clientY)
            if (!hit || hit.key !== press.key) return
            hoverKey.current = null
            setOverMention(false)
            closeNow()
            if (press.target.kind === 'card') onOpenCard(press.target.cardId)
            else onOpenTag(press.target.tag)
          }}
          onScroll={(e) => {
            const el = e.currentTarget
            if (backdropRef.current) {
              backdropRef.current.scrollTop = el.scrollTop
              backdropRef.current.scrollLeft = el.scrollLeft
            }
            closeNow()
            onScroll?.(e)
          }}
          onChange={(e) => {
            closeNow()
            onChange?.(e)
          }}
        />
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
      </div>
    )
  },
)
