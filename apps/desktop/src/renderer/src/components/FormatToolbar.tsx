import {
  applyHeading,
  applySpanSize,
  headingLevelAt,
  spanSizeAt,
  type HeadingLevel,
  type SpanSize,
} from '@atlas/core/browser'
import { useT } from '../store/locale'
import type { RichEditorHandle } from './RichTextEditor'

/**
 * Barra de tamanho do trecho (1.0.30, pedido do laderic): selecionar
 * um pedaço do texto e deixar só ele pequeno/grande/maior — o resto
 * fica como estava. "Normal" tira o tamanho do trecho. O Aa de tela
 * inteira (1.0.26) continua ao lado, os dois convivem.
 *
 * Títulos de verdade (1.0.31): Parágrafo/H1/H2/H3 valem para a linha
 * do cursor (ou as linhas da seleção), com visual de título enquanto
 * escreve e na leitura.
 */
export function FormatToolbar({
  editorRef,
  text,
  selection,
}: {
  editorRef: React.RefObject<RichEditorHandle | null>
  text: string
  selection: { start: number; end: number }
}) {
  const t = useT()
  const current = spanSizeAt(text, selection.start, selection.end)
  const currentHeading = headingLevelAt(text, selection.start)
  const apply = (size: SpanSize | null) => {
    const editor = editorRef.current
    if (!editor) return
    const { start, end } = editor.getSelection()
    editor.applyTextEdit(applySpanSize(text, start, end, size))
  }
  const applyHeadingLevel = (level: HeadingLevel | null) => {
    const editor = editorRef.current
    if (!editor) return
    const { start, end } = editor.getSelection()
    editor.applyTextEdit(applyHeading(text, start, end, level))
  }
  const headingButton = (level: HeadingLevel | null, label: string, title: string, fontSize: string) => (
    <button
      key={level ?? 'paragraph'}
      type="button"
      data-format-heading={level ?? 'paragraph'}
      aria-pressed={currentHeading === level}
      title={title}
      className={`rounded-full border px-2.5 py-1 leading-none ${
        currentHeading === level ? 'border-accent bg-raised font-semibold' : 'border-line hover:bg-raised'
      }`}
      style={{ fontSize, fontWeight: level ? 600 : undefined }}
      onMouseDown={(e) => {
        e.preventDefault()
        applyHeadingLevel(level)
      }}
    >
      {label}
    </button>
  )
  const button = (size: SpanSize | null, label: string, title: string, fontSize: string) => (
    <button
      key={size ?? 'normal'}
      type="button"
      data-format-size={size ?? 'normal'}
      aria-pressed={current === size}
      title={title}
      className={`rounded-full border px-2.5 py-1 leading-none ${
        current === size ? 'border-accent bg-raised font-semibold' : 'border-line hover:bg-raised'
      }`}
      style={{ fontSize }}
      onMouseDown={(e) => {
        e.preventDefault()
        apply(size)
      }}
    >
      {label}
    </button>
  )
  return (
    <span className="inline-flex flex-wrap items-center gap-1" data-format-toolbar title={t('format.title')}>
      <span className="text-xs text-muted">{t('format.span')}</span>
      {button('pequeno', t('format.small'), t('format.small.title'), '11px')}
      {button(null, t('format.normal'), t('format.normal.title'), '13px')}
      {button('grande', t('format.large'), t('format.large.title'), '15px')}
      {button('maior', t('format.bigger'), t('format.bigger.title'), '17px')}
      <span className="ml-2 text-xs text-muted">{t('format.heading')}</span>
      {headingButton(null, t('format.paragraph'), t('format.paragraph.title'), '13px')}
      {headingButton(1, 'H1', t('format.h1.title'), '16px')}
      {headingButton(2, 'H2', t('format.h2.title'), '14px')}
      {headingButton(3, 'H3', t('format.h3.title'), '13px')}
    </span>
  )
}
