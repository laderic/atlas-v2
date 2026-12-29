import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import {
  HEADING_SCALE,
  SPAN_SCALE,
  headingLevelOfLine,
  parseSpanRuns,
  type FormatEdit,
  type HeadingLevel,
  type InlineSegment,
  type SpanSize,
} from '@atlas/core/browser'
import { MentionPopup, useHoverPopup, type MentionTarget } from './MentionHover'

/**
 * Editor de texto rico (1.0.30): substitui o textarea transparente
 * sobre fundo pintado (0.6.31) porque tamanho de letra por trecho e
 * título de verdade mudam a altura da linha — num textarea o cursor
 * desalinharia do texto pintado. Aqui o texto editável é o próprio
 * texto pintado (contenteditable): menção azul, tag laranja, trecho
 * secreto destacado e trecho com tamanho maior/menor, com o cursor
 * sempre no lugar certo.
 *
 * O valor continua sendo TEXTO PURO (marcadores `{+…+}`, `||…||`,
 * `@Título`, `#tag` no próprio texto) — save antigo abre igual.
 *
 * Desfazer/refazer é do próprio editor (pilha de textos): reconstruir
 * o DOM a cada tecla para repintar menção/tamanho apagaria o desfazer
 * nativo do Chromium. A pilha guarda texto + seleção; digitar seguido
 * vira um passo só, e formatar/procurar-e-substituir/marcar segredo
 * são um passo cada — um Ctrl+Z desfaz a aplicação inteira.
 */

export interface RichEditorHandle {
  focus: () => void
  getSelection: () => { start: number; end: number }
  setSelection: (start: number, end: number) => void
  /** Troca um pedaço do texto (um passo de desfazer) e posiciona a seleção. */
  replaceRange: (start: number, end: number, text: string, select?: { start: number; end: number }) => void
  /** Aplica uma edição já calculada no núcleo (formatar trecho/título). */
  applyTextEdit: (edit: FormatEdit) => void
  getScrollTop: () => number
  setScrollTop: (value: number) => void
  /** Rola até a seleção ficar visível (procurar e substituir). */
  scrollToSelection: () => void
}

interface RenderRun {
  text: string
  kind: InlineSegment['kind']
  cardId?: string
  tag?: string
  size: SpanSize | null
  marker: boolean
  secret: boolean
  heading: HeadingLevel | null
}

/**
 * Cruza os pedaços de menção/tag com os de tamanho de trecho e com o
 * segredo `||…||`: cada pedaço final tem um estilo só, e juntando os
 * textos volta o texto cru inteiro, caractere a caractere.
 */
function renderRuns(value: string, segments: InlineSegment[]): RenderRun[] {
  const spanRuns = parseSpanRuns(value)
  // Título (1.0.31): prefixo discreto, linha inteira com cara de título.
  const headingRanges: { start: number; prefixEnd: number; end: number; level: HeadingLevel }[] = []
  {
    let offset = 0
    for (const line of value.split('\n')) {
      const level = headingLevelOfLine(line)
      if (level) {
        headingRanges.push({ start: offset, prefixEnd: offset + level + 1, end: offset + line.length, level })
      }
      offset += line.length + 1
    }
  }
  const headingAt = (pos: number) => headingRanges.find((h) => pos >= h.start && pos < h.end) ?? null
  const runs: RenderRun[] = []
  let segIndex = 0
  let segOffset = 0
  let spanIndex = 0
  let spanOffset = 0
  let secret = false
  let pos = 0
  while (pos < value.length) {
    const seg = segments[segIndex]
    const span = spanRuns[spanIndex]
    if (!seg || !span) break
    const segLeft = seg.text.length - segOffset
    const spanLeft = span.text.length - spanOffset
    let take = Math.min(segLeft, spanLeft)
    const heading = headingAt(pos)
    let headingMarker = false
    if (heading) {
      if (pos < heading.prefixEnd) {
        take = Math.min(take, heading.prefixEnd - pos)
        headingMarker = true
      } else {
        take = Math.min(take, heading.end - pos)
      }
    }
    // O marcador de segredo é um pedaço próprio (discreto na tela).
    const secretAt = seg.kind === 'text' ? value.indexOf('||', pos) : -1
    let secretMarker = false
    if (secretAt === pos) {
      take = Math.min(take, 2)
      secretMarker = true
    } else if (secretAt > pos && secretAt < pos + take) {
      take = secretAt - pos
    }
    if (take <= 0) break
    const text = value.slice(pos, pos + take)
    runs.push({
      text,
      kind: seg.kind,
      cardId: seg.kind === 'mention' || seg.kind === 'autolink' ? seg.cardId : undefined,
      tag: seg.kind === 'tag' ? seg.tag : undefined,
      size: span.size,
      marker: span.marker || secretMarker || headingMarker,
      secret: secret && !secretMarker,
      heading: heading && !headingMarker ? heading.level : null,
    })
    if (secretMarker) secret = !secret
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
  if (pos < value.length) {
    runs.push({ text: value.slice(pos), kind: 'text', size: null, marker: false, secret, heading: null })
  }
  return runs
}

function plainTextOf(root: HTMLElement): string {
  let out = ''
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      out += node.textContent ?? ''
    } else if (node.nodeName === 'BR') {
      // O <br> final é só apoio visual da última quebra (1.0.38):
      // sem ele o Chromium digita ANTES da quebra final e a linha
      // nova gruda na anterior. Ele não é uma quebra a mais.
      if (!(node as HTMLElement).dataset?.trailingBreak) out += '\n'
    } else if (node.nodeName === 'DIV' || node.nodeName === 'P') {
      if (out !== '' && !out.endsWith('\n')) out += '\n'
      node.childNodes.forEach(walk)
    } else {
      node.childNodes.forEach(walk)
    }
  }
  root.childNodes.forEach(walk)
  return out
}

function textNodesOf(root: HTMLElement): Text[] {
  const nodes: Text[] = []
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) nodes.push(node as Text)
    else node.childNodes.forEach(walk)
  }
  root.childNodes.forEach(walk)
  return nodes
}

interface Snapshot {
  text: string
  start: number
  end: number
}

export interface RichTextEditorProps {
  value: string
  segments: InlineSegment[]
  currentCardId?: string | null
  onOpenCard: (id: string) => void
  onOpenTag: (tag: string) => void
  onTextChange: (text: string, cursor: number) => void
  /** Devolve `true` se tratou a tecla (sugestão do @/#, Ctrl+F…). */
  onKeyDown?: (e: React.KeyboardEvent) => boolean | void
  onBlur?: () => void
  onFocus?: () => void
  onSelect?: (start: number, end: number) => void
  onScroll?: () => void
  placeholder?: string
  /** Só leitura (modo jogador): sem editar e sem marcadores na tela. */
  readOnly?: boolean
  'aria-label'?: string
  spellCheck?: boolean
  lang?: string
  className?: string
  boxClassName?: string
  style?: React.CSSProperties
}

export const RichTextEditor = forwardRef<RichEditorHandle, RichTextEditorProps>(function RichTextEditor(
  {
    value,
    segments,
    currentCardId,
    onOpenCard,
    onOpenTag,
    onTextChange,
    onKeyDown,
    onBlur,
    onFocus,
    onSelect,
    onScroll,
    placeholder,
    readOnly = false,
    'aria-label': ariaLabel,
    spellCheck,
    lang,
    className = '',
    boxClassName = '',
    style,
  },
  ref,
) {
  const rootRef = useRef<HTMLDivElement | null>(null)
  const { open, scheduleOpen, scheduleClose, closeNow, enterPopup, leavePopup } = useHoverPopup()
  const hoverKey = useRef<string | null>(null)
  const pressRef = useRef<{ x: number; y: number; time: number; key: string; target: MentionTarget } | null>(null)
  const [overMention, setOverMention] = useState(false)

  const valueRef = useRef(value)
  const lastSelection = useRef({ start: 0, end: 0 })
  const lastNotified = useRef({ start: -1, end: -1 })
  const renderedSignature = useRef('')
  const notifySelect = (start: number, end: number) => {
    if (lastNotified.current.start === start && lastNotified.current.end === end) return
    lastNotified.current = { start, end }
    onSelect?.(start, end)
  }
  const pendingSelection = useRef<{ start: number; end: number } | null>(null)
  const internalValue = useRef<string | null>(null)
  const applyingHistory = useRef(false)
  const composing = useRef(false)
  const undoStack = useRef<Snapshot[]>([])
  const redoStack = useRef<Snapshot[]>([])
  const lastTypingAt = useRef(0)

  const getSelectionOffsets = (): { start: number; end: number } => {
    const root = rootRef.current
    const selection = window.getSelection()
    if (!root || !selection || selection.rangeCount === 0) return lastSelection.current
    const range = selection.getRangeAt(0)
    if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) {
      return lastSelection.current
    }
    const offsetOf = (node: Node, offset: number): number => {
      let total = 0
      for (const textNode of textNodesOf(root)) {
        if (textNode === node) return total + offset
        total += textNode.length
      }
      // Nó elemento (ex.: o próprio editor vazio): soma o que vem antes.
      const before = document.createRange()
      before.setStart(root, 0)
      before.setEnd(node, offset)
      return plainTextOfRange(before)
    }
    const start = offsetOf(range.startContainer, range.startOffset)
    const end = offsetOf(range.endContainer, range.endOffset)
    return { start: Math.min(start, end), end: Math.max(start, end) }
  }

  const plainTextOfRange = (range: Range): number => {
    const fragment = range.cloneContents()
    const holder = document.createElement('div')
    holder.appendChild(fragment)
    return plainTextOf(holder).length
  }

  const setSelectionOffsets = (start: number, end: number) => {
    const root = rootRef.current
    if (!root) return
    const nodes = textNodesOf(root)
    const locate = (offset: number): { node: Node; offset: number } => {
      let total = 0
      for (const node of nodes) {
        if (offset <= total + node.length) return { node, offset: offset - total }
        total += node.length
      }
      const last = nodes[nodes.length - 1]
      return last ? { node: last, offset: last.length } : { node: root, offset: 0 }
    }
    const from = locate(start)
    const to = locate(end)
    const range = document.createRange()
    range.setStart(from.node, from.offset)
    range.setEnd(to.node, to.offset)
    const selection = window.getSelection()
    selection?.removeAllRanges()
    selection?.addRange(range)
    lastSelection.current = { start, end }
    notifySelect(start, end)
  }

  const recordHistory = (prevText: string, kind: 'typing' | 'step') => {
    const now = Date.now()
    if (kind === 'typing' && now - lastTypingAt.current < 1000 && undoStack.current.length > 0) {
      // Digitar seguido é um passo só de desfazer.
    } else {
      undoStack.current.push({ text: prevText, ...lastSelection.current })
      if (undoStack.current.length > 200) undoStack.current.shift()
    }
    if (kind === 'typing') lastTypingAt.current = now
    else lastTypingAt.current = 0
    redoStack.current = []
  }

  const emitChange = (next: string, cursor: number) => {
    internalValue.current = next
    valueRef.current = next
    onTextChange(next, cursor)
  }

  const applyEdit = (edit: FormatEdit, kind: 'typing' | 'step' = 'step') => {
    if (edit.text === valueRef.current) {
      rootRef.current?.focus({ preventScroll: true })
      setSelectionOffsets(edit.start, edit.end)
      return
    }
    recordHistory(valueRef.current, kind)
    pendingSelection.current = { start: edit.start, end: edit.end }
    rootRef.current?.focus({ preventScroll: true })
    emitChange(edit.text, edit.end)
  }

  const undo = () => {
    const snap = undoStack.current.pop()
    if (!snap) return
    redoStack.current.push({ text: valueRef.current, ...getSelectionOffsets() })
    applyingHistory.current = true
    pendingSelection.current = { start: snap.start, end: snap.end }
    emitChange(snap.text, snap.end)
  }

  const redo = () => {
    const snap = redoStack.current.pop()
    if (!snap) return
    undoStack.current.push({ text: valueRef.current, ...getSelectionOffsets() })
    applyingHistory.current = true
    pendingSelection.current = { start: snap.start, end: snap.end }
    emitChange(snap.text, snap.end)
  }

  useImperativeHandle(ref, () => ({
    focus: () => rootRef.current?.focus({ preventScroll: true }),
    getSelection: () => getSelectionOffsets(),
    setSelection: (start, end) => {
      rootRef.current?.focus({ preventScroll: true })
      setSelectionOffsets(start, end)
    },
    replaceRange: (start, end, text, select) => {
      const current = valueRef.current
      const next = current.slice(0, start) + text + current.slice(end)
      const cursor = start + text.length
      applyEdit({ text: next, start: select?.start ?? cursor, end: select?.end ?? cursor })
    },
    applyTextEdit: (edit) => applyEdit(edit),
    getScrollTop: () => rootRef.current?.scrollTop ?? 0,
    setScrollTop: (scrollTop) => {
      if (rootRef.current) rootRef.current.scrollTop = scrollTop
    },
    scrollToSelection: () => {
      const root = rootRef.current
      const selection = window.getSelection()
      if (!root || !selection || selection.rangeCount === 0) return
      const rect = selection.getRangeAt(0).getBoundingClientRect()
      const box = root.getBoundingClientRect()
      if (rect.top < box.top + 8 || rect.bottom > box.bottom - 8) {
        root.scrollTop += rect.top - box.top - box.height / 3
      }
    },
  }))

  // Repinta o DOM a partir do valor (menção/tamanho/segredo) e devolve
  // a seleção para o mesmo lugar, em caracteres.
  useLayoutEffect(() => {
    const root = rootRef.current
    if (!root || composing.current) return
    const isInternal = internalValue.current === value
    if (!isInternal && value !== valueRef.current && !applyingHistory.current) {
      // Mudança vinda de fora (sugestão do @, restaurar revisão…):
      // entra na pilha, um Ctrl+Z volta ao texto de antes.
      recordHistory(valueRef.current, 'step')
    }
    internalValue.current = null
    applyingHistory.current = false
    valueRef.current = value

    const signature = JSON.stringify([value, segments])
    if (signature === renderedSignature.current && (readOnly || plainTextOf(root) === value)) return
    renderedSignature.current = signature
    const focused = document.activeElement === root
    const selectionBefore = focused ? getSelectionOffsets() : lastSelection.current
    const runs = renderRuns(value, segments)
    const children: Node[] = []
    for (const run of runs) {
      if (readOnly && run.marker) continue
      const span = document.createElement('span')
      span.textContent = run.text
      if (run.heading && !run.marker) {
        span.dataset.heading = String(run.heading)
        span.style.fontSize = `${HEADING_SCALE[run.heading] * (run.size ? SPAN_SCALE[run.size] : 1)}em`
        span.style.fontWeight = '600'
        span.style.lineHeight = '1.25'
      } else if (run.size && !run.marker) span.style.fontSize = `${SPAN_SCALE[run.size]}em`
      if (run.size) span.dataset.spanSize = run.size
      if (run.marker) {
        span.dataset.formatMarker = '1'
        span.className = 'text-muted opacity-60'
        span.style.fontSize = '0.72em'
      } else if (run.kind === 'mention') {
        span.className = 'text-mention underline decoration-1 underline-offset-4'
        span.dataset.backdropMention = '1'
        span.dataset.cardId = run.cardId ?? ''
      } else if (run.kind === 'autolink') {
        span.className = 'underline decoration-dotted decoration-muted underline-offset-4'
        span.dataset.backdropMention = '1'
        span.dataset.autolink = '1'
        span.dataset.cardId = run.cardId ?? ''
      } else if (run.kind === 'tag') {
        span.className = 'text-tag underline decoration-dotted underline-offset-4'
        span.dataset.backdropMention = '1'
        span.dataset.tag = run.tag ?? ''
      }
      if (run.secret) span.classList.add('rounded-sm', 'bg-raised')
      children.push(span)
    }
    if (value.endsWith('\n')) {
      const br = document.createElement('br')
      br.dataset.trailingBreak = '1'
      children.push(br)
    }
    root.replaceChildren(...children)
    root.dataset.empty = value === '' ? 'true' : 'false'
    if (focused) {
      const pending = pendingSelection.current
      pendingSelection.current = null
      const target = pending ?? selectionBefore
      setSelectionOffsets(
        Math.min(target.start, value.length),
        Math.min(target.end, value.length),
      )
    } else {
      pendingSelection.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, segments])

  useEffect(() => () => closeNow(), [closeNow])

  const mentionAt = (target: EventTarget | null): { target: MentionTarget; rect: DOMRect; key: string } | null => {
    const el = target instanceof Element ? target.closest<HTMLElement>('[data-backdrop-mention]') : null
    if (!el || !rootRef.current?.contains(el)) return null
    const cardId = el.dataset.cardId
    const tag = el.dataset.tag
    // Menção dentro de segredo não abre cartão (o segredo não denuncia).
    if (el.classList.contains('bg-raised')) return null
    return {
      target: cardId ? { kind: 'card', cardId } : { kind: 'tag', tag: tag ?? '' },
      rect: el.getBoundingClientRect(),
      key: cardId ?? `#${tag}`,
    }
  }

  return (
    <div className={`relative ${boxClassName}`}>
      <div
        ref={rootRef}
        contentEditable={!readOnly}
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label={ariaLabel}
        spellCheck={spellCheck}
        lang={lang}
        data-rich-editor
        data-placeholder={placeholder ?? ''}
        style={{ ...style, cursor: overMention ? 'pointer' : undefined }}
        className={`rich-editor relative block h-full w-full overflow-auto whitespace-pre-wrap break-words bg-transparent text-ink outline-none ${className}`}
        onBeforeInput={(e) => {
          // Quebra de linha inserida de uma vez (colar, ditar, IME)
          // viraria <div>/<br> do navegador e colapsaria no texto
          // puro: entra como texto, igual ao Enter.
          const native = e.nativeEvent as InputEvent
          const data = native.data ?? ''
          if (native.inputType === 'insertParagraph' || native.inputType === 'insertLineBreak') {
            e.preventDefault()
            const { start, end } = getSelectionOffsets()
            const current = valueRef.current
            applyEdit(
              { text: current.slice(0, start) + '\n' + current.slice(end), start: start + 1, end: start + 1 },
              'typing',
            )
          } else if (native.inputType === 'insertText' && data.includes('\n')) {
            e.preventDefault()
            const { start, end } = getSelectionOffsets()
            const current = valueRef.current
            applyEdit(
              {
                text: current.slice(0, start) + data + current.slice(end),
                start: start + data.length,
                end: start + data.length,
              },
              'typing',
            )
          }
        }}
        onInput={() => {
          const root = rootRef.current
          if (!root) return
          const next = plainTextOf(root)
          if (next === valueRef.current) return
          closeNow()
          recordHistory(valueRef.current, 'typing')
          const selection = getSelectionOffsets()
          lastSelection.current = selection
          emitChange(next, selection.end)
        }}
        onCompositionStart={() => {
          composing.current = true
        }}
        onCompositionEnd={() => {
          composing.current = false
          const root = rootRef.current
          if (!root) return
          const next = plainTextOf(root)
          if (next !== valueRef.current) {
            recordHistory(valueRef.current, 'typing')
            emitChange(next, getSelectionOffsets().end)
          }
        }}
        onKeyDown={(e) => {
          if (onKeyDown?.(e)) return
          const mod = e.ctrlKey || e.metaKey
          if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) {
            e.preventDefault()
            undo()
          } else if (mod && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) {
            e.preventDefault()
            redo()
          } else if (e.key === 'Enter') {
            // Quebra de linha é texto puro, nunca <div>/<br> do navegador.
            e.preventDefault()
            const { start, end } = getSelectionOffsets()
            const current = valueRef.current
            applyEdit(
              { text: current.slice(0, start) + '\n' + current.slice(end), start: start + 1, end: start + 1 },
              'typing',
            )
          }
        }}
        onPaste={(e) => {
          e.preventDefault()
          const pasted = e.clipboardData.getData('text/plain')
          if (!pasted) return
          const { start, end } = getSelectionOffsets()
          const current = valueRef.current
          applyEdit({
            text: current.slice(0, start) + pasted + current.slice(end),
            start: start + pasted.length,
            end: start + pasted.length,
          })
        }}
        onMouseMove={(e) => {
          const hit = mentionAt(e.target)
          setOverMention(!!hit)
          if (hit) {
            if (hoverKey.current !== hit.key) {
              hoverKey.current = hit.key
              scheduleOpen(hit.target, hit.rect)
            }
          } else if (hoverKey.current !== null) {
            hoverKey.current = null
            scheduleClose()
          }
        }}
        onMouseLeave={() => {
          hoverKey.current = null
          setOverMention(false)
          scheduleClose()
        }}
        onMouseDown={(e) => {
          pressRef.current = null
          if (e.button === 0) {
            const hit = mentionAt(e.target)
            if (hit) pressRef.current = { x: e.clientX, y: e.clientY, time: Date.now(), key: hit.key, target: hit.target }
          }
        }}
        onMouseUp={(e) => {
          const press = pressRef.current
          pressRef.current = null
          const selection = getSelectionOffsets()
          lastSelection.current = selection
          notifySelect(selection.start, selection.end)
          // Clique (sem arrastar) na menção = hyperlink, como antes.
          if (!press || e.button !== 0) return
          if (Math.hypot(e.clientX - press.x, e.clientY - press.y) > 6) return
          if (Date.now() - press.time > 600) return
          if (selection.start !== selection.end) return
          const hit = mentionAt(e.target)
          if (!hit || hit.key !== press.key) return
          hoverKey.current = null
          setOverMention(false)
          closeNow()
          if (press.target.kind === 'card') onOpenCard(press.target.cardId)
          else onOpenTag(press.target.tag)
        }}
        onKeyUp={() => {
          const selection = getSelectionOffsets()
          lastSelection.current = selection
          notifySelect(selection.start, selection.end)
        }}
        onScroll={() => {
          closeNow()
          onScroll?.()
        }}
        onFocus={() => onFocus?.()}
        onBlur={() => onBlur?.()}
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
})
