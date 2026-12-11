import type { ReactNode } from 'react'
import { asDoc, normalizeTag, plainText, type CardContent, type TiptapNode } from '@atlas/core'

/**
 * Texto do card na leitura (0.7.1): renderiza o documento do núcleo —
 * menções viram botões tocáveis dentro da frase (abrem o card
 * mencionado) e tags em linha viram chips tocáveis (filtram o mundo
 * pela tag). O parágrafo final só de tags não entra aqui: as tags têm
 * a própria seção de chips na tela do card, sem duplicar.
 */
export function RichText({
  content,
  onOpenCard,
  onOpenTag,
}: {
  content: CardContent
  onOpenCard: (cardId: string) => void
  onOpenTag: (tag: string) => void
}) {
  const doc = asDoc(content)
  const paragraphs = doc.content ?? []
  const last = paragraphs[paragraphs.length - 1]
  const isTagParagraph =
    last?.type === 'paragraph' &&
    (last.content ?? []).length > 0 &&
    (last.content ?? []).every((n) => n.type === 'tagMention')

  const renderInline = (nodes: TiptapNode[], keyPrefix: string): ReactNode[] =>
    nodes.map((node, i) => {
      const key = `${keyPrefix}-${i}`
      if (node.type === 'text') return <span key={key}>{node.text ?? ''}</span>
      if (node.type === 'mention' && typeof node.attrs?.id === 'string') {
        const cardId = node.attrs.id
        return (
          <button
            key={key}
            type="button"
            className="mention-inline"
            onClick={() => onOpenCard(cardId)}
          >
            @{String(node.attrs?.label ?? '')}
          </button>
        )
      }
      if (node.type === 'tagMention') {
        const tag = normalizeTag(String(node.attrs?.label ?? ''))
        return (
          <button
            key={key}
            type="button"
            className="tag-inline"
            onClick={() => tag && onOpenTag(tag)}
          >
            #{String(node.attrs?.label ?? '')}
          </button>
        )
      }
      // Nó desconhecido (formatação antiga etc.): mostra o texto puro dele.
      const text = plainText(node).replace(/\n$/, '')
      return text ? <span key={key}>{text}</span> : null
    })

  const blocks = paragraphs
    .filter((p, i) => !(isTagParagraph && i === paragraphs.length - 1))
    .map((p, i) => {
      if (p.type === 'paragraph' || p.type === 'heading') {
        const inner = renderInline(p.content ?? [], `p${i}`)
        if ((p.content ?? []).length === 0) return null
        return (
          <p key={i} className="card-text">
            {inner}
          </p>
        )
      }
      const text = plainText(p).trim()
      return text ? (
        <p key={i} className="card-text">
          {text}
        </p>
      ) : null
    })
    .filter(Boolean)

  if (blocks.length === 0) return null
  return <div className="rich-text">{blocks}</div>
}
