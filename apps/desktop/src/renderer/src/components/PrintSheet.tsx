import { useEffect, useMemo, useState } from 'react'
import type { Card, CardSheet, MediaItem } from '@atlas/core'
import { displayCellValue, docText, evaluateSheet, extractTags } from '@atlas/core/browser'
import { isVideoMedia, mediaUrl } from '../lib/media'
import { safeCall } from '../lib/safeApi'
import { useWorkspace } from '../store/workspace'

/**
 * Imprimir ficha (Fase 3, 0.4.0): prévia limpa da ficha do card — nome,
 * capa, tipo, propriedades, texto, inventário e relações — mais a planilha
 * com os valores calculados. O botão Imprimir chama window.print(); o CSS
 * de impressão (globals.css) só deixa a ficha sair no papel, sem a
 * interface do app.
 */

function formatProperty(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—'
  if (Array.isArray(value)) return value.map((v) => String(v)).join(', ')
  return String(value)
}

/** Limites da planilha que têm conteúdo, para imprimir só o usado. */
function sheetBounds(cells: Record<string, string>): { cols: number; rows: number } | null {
  let maxCol = -1
  let maxRow = -1
  for (const ref of Object.keys(cells)) {
    const m = /^([A-Z]{1,2})([0-9]+)$/.exec(ref)
    if (!m) continue
    let col = 0
    for (const ch of m[1]) col = col * 26 + (ch.charCodeAt(0) - 64)
    maxCol = Math.max(maxCol, col)
    maxRow = Math.max(maxRow, Number(m[2]))
  }
  if (maxCol < 0 || maxRow < 0) return null
  return { cols: maxCol, rows: maxRow }
}

function colLetter(col: number): string {
  let n = col
  let out = ''
  while (n > 0) {
    const rem = (n - 1) % 26
    out = String.fromCharCode(65 + rem) + out
    n = Math.floor((n - 1) / 26)
  }
  return out
}

export function PrintSheet({ card, onClose }: { card: Card; onClose: () => void }) {
  const { cardTypes, cards } = useWorkspace()
  const [coverItem, setCoverItem] = useState<MediaItem | null>(null)
  const [mentions, setMentions] = useState<Card[]>([])
  const [backlinks, setBacklinks] = useState<Card[]>([])
  const [sheet, setSheet] = useState<CardSheet | null>(null)

  const type = cardTypes.find((t) => t.id === card.typeId) ?? null
  const tags = extractTags(card.content)
  const inventoryIds = Array.isArray((card.properties as Record<string, unknown>)?.inventario)
    ? ((card.properties as Record<string, unknown>).inventario as string[])
    : []
  const inventoryItems = inventoryIds
    .map((id) => cards.find((c) => c.id === id))
    .filter((c): c is Card => !!c)

  useEffect(() => {
    let alive = true
    void (async () => {
      const [cover, m, b, s] = await Promise.all([
        card.coverMediaId
          ? safeCall('Não foi possível carregar a capa', () => window.atlas.media.get(card.coverMediaId!))
          : Promise.resolve(null),
        safeCall('Não foi possível carregar as menções', () => window.atlas.cards.mentions(card.id)),
        safeCall('Não foi possível carregar os backlinks', () => window.atlas.cards.backlinks(card.id)),
        safeCall('Não foi possível carregar a planilha', () => window.atlas.sheets.get(card.id)),
      ])
      if (!alive) return
      setCoverItem(cover)
      setMentions(m)
      setBacklinks(b)
      setSheet(s)
    })()
    return () => {
      alive = false
    }
  }, [card.id, card.coverMediaId])

  const sheetResults = useMemo(() => (sheet ? evaluateSheet(sheet.cells) : {}), [sheet])
  const bounds = useMemo(() => (sheet ? sheetBounds(sheet.cells) : null), [sheet])
  const text = docText(card.content)

  return (
    <div id="print-overlay" className="fixed inset-0 z-50 flex flex-col items-center overflow-auto bg-black/70 p-6" role="dialog" aria-modal="true" aria-label={`Prévia da ficha de ${card.title}`}>
      <div className="mb-4 flex w-full max-w-3xl items-center justify-between">
        <h2 className="font-serif text-xl text-white">Prévia da ficha — {card.title}</h2>
        <div className="flex gap-2">
          <button className="rounded bg-accent px-4 py-2 text-sm font-medium text-accent-ink" onClick={() => window.print()}>
            Imprimir
          </button>
          <button className="rounded border border-line bg-panel px-4 py-2 text-sm" onClick={onClose}>
            Fechar
          </button>
        </div>
      </div>

      <div id="print-sheet" className="w-full max-w-3xl rounded-lg bg-white p-8 text-black shadow-xl">
        <header className="border-b-2 border-black pb-4">
          <p className="text-sm uppercase tracking-wide text-neutral-500">{type?.name ?? 'Sem tipo'}</p>
          <h1 className="mt-1 font-serif text-3xl font-bold">{card.title}</h1>
        </header>

        {coverItem && !isVideoMedia(coverItem) && (
          <img src={mediaUrl(coverItem.filePath)} alt={`Capa de ${card.title}`} className="mt-4 max-h-72 w-full rounded object-cover" />
        )}

        {type && type.schema.length > 0 && (
          <section className="mt-6">
            <h2 className="font-serif text-lg font-bold">Propriedades</h2>
            <dl className="mt-2 grid grid-cols-2 gap-x-6 gap-y-2">
              {type.schema.map((field) => (
                <div key={field.key} className="flex flex-col">
                  <dt className="text-sm text-neutral-500">{field.label}</dt>
                  <dd className="font-medium">{formatProperty((card.properties as Record<string, unknown>)[field.key])}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}

        {text && (
          <section className="mt-6">
            <h2 className="font-serif text-lg font-bold">Texto</h2>
            <p className="mt-2 whitespace-pre-wrap leading-relaxed">{text}</p>
          </section>
        )}

        {tags.length > 0 && (
          <section className="mt-6">
            <h2 className="font-serif text-lg font-bold">Tags</h2>
            <p className="mt-1">{tags.map((t) => `#${t}`).join('  ')}</p>
          </section>
        )}

        {inventoryItems.length > 0 && (
          <section className="mt-6">
            <h2 className="font-serif text-lg font-bold">Inventário</h2>
            <ul className="mt-1 list-disc pl-5">
              {inventoryItems.map((item) => (
                <li key={item.id}>{item.title}</li>
              ))}
            </ul>
          </section>
        )}

        {mentions.length > 0 && (
          <section className="mt-6">
            <h2 className="font-serif text-lg font-bold">Menções</h2>
            <ul className="mt-1 list-disc pl-5">
              {mentions.map((m) => (
                <li key={m.id}>{m.title}</li>
              ))}
            </ul>
          </section>
        )}

        {backlinks.length > 0 && (
          <section className="mt-6">
            <h2 className="font-serif text-lg font-bold">Mencionado por</h2>
            <ul className="mt-1 list-disc pl-5">
              {backlinks.map((b) => (
                <li key={b.id}>{b.title}</li>
              ))}
            </ul>
          </section>
        )}

        {sheet && bounds && (
          <section className="mt-6">
            <h2 className="font-serif text-lg font-bold">Planilha</h2>
            <table className="mt-2 w-full border-collapse text-sm">
              <thead>
                <tr>
                  <th className="border border-neutral-300 bg-neutral-100 px-2 py-1" />
                  {Array.from({ length: bounds.cols }, (_, c) => (
                    <th key={c} className="border border-neutral-300 bg-neutral-100 px-2 py-1 font-medium">
                      {colLetter(c + 1)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: bounds.rows }, (_, r) => (
                  <tr key={r}>
                    <th className="border border-neutral-300 bg-neutral-100 px-2 py-1 font-medium">{r + 1}</th>
                    {Array.from({ length: bounds.cols }, (_, c) => {
                      const ref = `${colLetter(c + 1)}${r + 1}`
                      const raw = sheet.cells[ref] ?? ''
                      return (
                        <td key={ref} className="border border-neutral-300 px-2 py-1">
                          {displayCellValue(sheetResults[ref], raw)}
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
      </div>
    </div>
  )
}
