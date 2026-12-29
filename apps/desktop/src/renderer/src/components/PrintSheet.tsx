import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Card, CardSummary, MediaItem } from '@atlas/core'
import { docText, extractTags, isFantasyDateValue } from '@atlas/core/browser'
import { isVideoMedia, mediaUrl } from '../lib/media'
import { safeCall } from '../lib/safeApi'
import { coverStyleOf } from '../lib/coverAdjustStyle'
import { useT } from '../store/locale'
import { useWorkspace } from '../store/workspace'

/**
 * Imprimir ficha (Fase 3, 0.4.0): prévia limpa da ficha do card — nome,
 * capa, tipo, propriedades, texto, inventário e relações. O botão Imprimir
 * chama window.print(); o CSS de impressão (globals.css) só deixa a ficha
 * sair no papel, sem a interface do app.
 *
 * A planilha NÃO entra mais aqui (0.4.3): ela saiu do card e só existe
 * como ficha importada de .xlsx na seção Fichas — é lá que a ficha em
 * planilha é impressa. Planilhas antigas salvas em cards continuam no
 * banco, intactas; só não aparecem mais na impressão do card.
 */

function formatProperty(value: unknown, t: ReturnType<typeof useT>): string {
  if (value === null || value === undefined || value === '') return '—'
  if (Array.isArray(value)) return value.map((v) => String(v)).join(', ')
  // Data de fantasia (ex.: o Nascimento do Personagem, 0.4.4): sem o
  // calendário aqui, mostra "dia 15 do mês 3, ano 320" em vez de objeto.
  if (isFantasyDateValue(value)) {
    const month = value.month + 1
    return typeof value.year === 'number'
      ? t('print.fantasyDateYear', { day: value.day, month, year: value.year })
      : t('print.fantasyDate', { day: value.day, month })
  }
  return String(value)
}

export function PrintSheet({ card, onClose }: { card: Card; onClose: () => void }) {
  const t = useT()
  const { cardTypes, cards } = useWorkspace()
  const [coverItem, setCoverItem] = useState<MediaItem | null>(null)
  const [mentions, setMentions] = useState<CardSummary[]>([])
  const [backlinks, setBacklinks] = useState<CardSummary[]>([])

  const type = cardTypes.find((t) => t.id === card.typeId) ?? null
  const tags = extractTags(card.content)
  const inventoryIds = Array.isArray((card.properties as Record<string, unknown>)?.inventario)
    ? ((card.properties as Record<string, unknown>).inventario as string[])
    : []
  const inventoryItems = inventoryIds
    .map((id) => cards.find((c) => c.id === id))
    .filter((c): c is CardSummary => !!c)

  useEffect(() => {
    let alive = true
    void (async () => {
      const [cover, m, b] = await Promise.all([
        card.coverMediaId
          ? safeCall(t('print.coverError'), () => window.atlas.media.get(card.coverMediaId!))
          : Promise.resolve(null),
        safeCall(t('print.mentionsError'), () => window.atlas.cards.mentions(card.id)),
        safeCall(t('print.backlinksError'), () => window.atlas.cards.backlinks(card.id)),
      ])
      if (!alive) return
      setCoverItem(cover)
      setMentions(m)
      setBacklinks(b)
    })()
    return () => {
      alive = false
    }
  }, [card.id, card.coverMediaId])

  const text = docText(card.content).replace(/\|\|([^|]*)\|\|/g, '🔒 $1')

  // Portal no <body> (0.6.2): a ficha sai do fluxo do app — o CSS de
  // impressão esconde o app inteiro (`#root { display: none }`) e só a
  // ficha fica no papel. Antes ela era aninhada no fim do editor e o
  // `visibility: hidden` do resto do app continuava ocupando páginas:
  // o PDF saía com páginas em branco antes da ficha e com o texto
  // cortado nas quebras (os painéis com `overflow` cortavam o fluxo).
  return createPortal(
    <div id="print-overlay" className="fixed inset-0 z-50 flex flex-col items-center overflow-auto bg-black/70 p-6" role="dialog" aria-modal="true" aria-label={t('print.previewAria', { title: card.title })}>
      <div className="print-controls mb-4 flex w-full max-w-3xl items-center justify-between">
        <h2 className="font-serif text-xl text-white">{t('print.previewTitle', { title: card.title })}</h2>
        <div className="flex gap-2">
          <button className="rounded bg-accent px-4 py-2 text-sm font-medium text-accent-ink" onClick={() => window.print()}>
            {t('print.print')}
          </button>
          <button className="rounded border border-line bg-panel px-4 py-2 text-sm" onClick={onClose}>
            {t('common.close')}
          </button>
        </div>
      </div>

      <div id="print-sheet" className="w-full max-w-3xl rounded-lg bg-white p-8 text-black shadow-xl">
        <header className="border-b-2 border-black pb-4">
          <p className="text-sm uppercase tracking-wide text-neutral-500">{type?.name ?? t('common.noType')}</p>
          <h1 className="mt-1 font-serif text-3xl font-bold">{card.title}</h1>
        </header>

        {coverItem && !isVideoMedia(coverItem) && (
          <span className="relative mt-4 block max-h-72 w-full overflow-hidden rounded">
            <img src={mediaUrl(coverItem.filePath)} alt={t('print.coverAlt', { title: card.title })} className="h-72 w-full object-cover" style={coverStyleOf(card.properties)} data-card-cover />
          </span>
        )}

        {type && type.schema.length > 0 && (
          <section className="mt-6">
            <h2 className="font-serif text-lg font-bold">{t('print.properties')}</h2>
            <dl className="mt-2 grid grid-cols-2 gap-x-6 gap-y-2">
              {type.schema.map((field) => (
                <div key={field.key} className="flex flex-col">
                  <dt className="text-sm text-neutral-500">{field.label}</dt>
                  <dd className="font-medium">{formatProperty((card.properties as Record<string, unknown>)[field.key], t)}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}

        {text && (
          <section className="mt-6">
            <h2 className="font-serif text-lg font-bold">{t('print.text')}</h2>
            <p className="mt-2 whitespace-pre-wrap leading-relaxed">{text}</p>
          </section>
        )}

        {tags.length > 0 && (
          <section className="mt-6">
            <h2 className="font-serif text-lg font-bold">{t('print.tags')}</h2>
            <p className="mt-1">{tags.map((t) => `#${t}`).join('  ')}</p>
          </section>
        )}

        {inventoryItems.length > 0 && (
          <section className="mt-6">
            <h2 className="font-serif text-lg font-bold">{t('print.inventory')}</h2>
            <ul className="mt-1 list-disc pl-5">
              {inventoryItems.map((item) => (
                <li key={item.id}>{item.title}</li>
              ))}
            </ul>
          </section>
        )}

        {mentions.length > 0 && (
          <section className="mt-6">
            <h2 className="font-serif text-lg font-bold">{t('print.mentions')}</h2>
            <ul className="mt-1 list-disc pl-5">
              {mentions.map((m) => (
                <li key={m.id}>{m.title}</li>
              ))}
            </ul>
          </section>
        )}

        {backlinks.length > 0 && (
          <section className="mt-6">
            <h2 className="font-serif text-lg font-bold">{t('print.mentionedBy')}</h2>
            <ul className="mt-1 list-disc pl-5">
              {backlinks.map((b) => (
                <li key={b.id}>{b.title}</li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>,
    document.body,
  )
}
