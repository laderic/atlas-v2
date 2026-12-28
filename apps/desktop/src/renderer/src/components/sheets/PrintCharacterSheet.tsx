import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { safeCall } from '../../lib/safeApi'
import { useLocale, useT } from '../../store/locale'
import { useWorkspace } from '../../store/workspace'
import type { CharacterSheet, SheetField, SimpleSheetData, SpreadsheetSheetData } from '@atlas/core'
import { cellRefName, displayCellValue, evaluateSheet, evaluateSheetFormula, formatSheetNumber, spreadsheetBounds, spreadsheetMergeMap } from '@atlas/core/browser'
import { translateError } from '@atlas/core/locales'
import { kindLabel } from './sheetFieldInputs'

/** Impressão da ficha, extraída da tela de Fichas na 1.0.20 (Fase 5, item 33) sem mudar comportamento. */

/* ---------------- impressão da ficha ---------------- */

function fieldPrintValue(field: SheetField, t: ReturnType<typeof useT>, allFields: SheetField[] = []): string {
  const kind = field.kind ?? 'text'
  if (kind === 'dots') {
    const total = field.dots ?? 5
    const marked = Number(field.value) || 0
    return Array.from({ length: total }, (_, i) => (i < marked ? '●' : '○')).join(' ')
  }
  if (kind === 'resource') {
    const temp = field.temp ?? 0
    return `${field.value === '' ? '0' : field.value}/${field.max ?? 10}${temp > 0 ? ` (+${temp} ${t('sheets.simple.resource.tempLabel')})` : ''}`
  }
  if (kind === 'uses') {
    const total = field.uses ?? 6
    const marked = Math.min(Number(field.value) || 0, total)
    return Array.from({ length: total }, (_, i) => (i < marked ? '☑' : '☐')).join(' ')
  }
  if (kind === 'calculated') {
    const result = evaluateSheetFormula(field.formula ?? '', allFields)
    return result.value !== null ? formatSheetNumber(result.value) : '—'
  }
  if (kind === 'checkbox') return field.value === 'true' ? t('common.yes') : t('common.no')
  return field.value === '' ? '—' : field.value
}

export function PrintCharacterSheet({ sheet, onClose }: { sheet: CharacterSheet; onClose: () => void }) {
  const t = useT()
  const locale = useLocale((s) => s.locale)
  // Os dados da ficha no estado do pai ficam desatualizados quando o
  // editor salva (a planilha e a ficha simples salvam direto no banco) —
  // a prévia busca os dados frescos ao abrir, senão imprimiria vazio.
  const [fresh, setFresh] = useState<CharacterSheet>(sheet)
  const linkedCard = useWorkspace((s) => s.cards.find((c) => c.id === fresh.cardId)) ?? null
  useEffect(() => {
    let alive = true
    void (async () => {
      const latest = await safeCall(t('sheets.print.loadError'), () => window.atlas.fichas.get(sheet.id))
      if (alive && latest) setFresh(latest)
    })()
    return () => {
      alive = false
    }
  }, [sheet.id])
  const simple = fresh.kind === 'simples' ? ((fresh.data as SimpleSheetData).sections ?? []) : []
  const sheetData = fresh.kind === 'planilha' ? ((fresh.data as SpreadsheetSheetData) ?? { cells: {} }) : { cells: {} }
  const cells = sheetData.cells
  const results = useMemo(() => evaluateSheet(cells), [cells])
  const bounds = useMemo(() => spreadsheetBounds(sheetData), [sheetData])
  const mergeMap = useMemo(() => spreadsheetMergeMap(sheetData), [sheetData])

  // Portal no <body> (0.6.2): igual à ficha do card — ver PrintSheet.
  return createPortal(
    <div id="print-overlay" className="fixed inset-0 z-50 flex flex-col items-center overflow-auto bg-black/70 p-6" role="dialog" aria-modal="true" aria-label={t('sheets.print.previewAria', { name: fresh.name })}>
      <div className="print-controls mb-4 flex w-full max-w-3xl items-center justify-between">
        <h2 className="font-serif text-xl text-white">{t('sheets.print.previewTitle', { name: fresh.name })}</h2>
        <div className="flex gap-2">
          <button className="rounded bg-accent px-4 py-2 text-sm font-medium text-accent-ink" onClick={() => window.print()}>
            {t('sheets.print.print')}
          </button>
          <button className="rounded border border-line bg-panel px-4 py-2 text-sm" onClick={onClose}>
            {t('common.close')}
          </button>
        </div>
      </div>
      <div id="print-sheet" className="w-full max-w-3xl rounded-lg bg-white p-8 text-black shadow-xl">
        <header className="border-b-2 border-black pb-4">
          <p className="text-sm uppercase tracking-wide text-neutral-500">{kindLabel(t, fresh.kind)}</p>
          <h1 className="mt-1 font-serif text-3xl font-bold">{fresh.name}</h1>
          {linkedCard && <p className="mt-1 text-sm text-neutral-500">{t('sheets.print.linkedCard', { title: linkedCard.title })}</p>}
        </header>
        {fresh.kind === 'simples' &&
          simple.map((section) => (
            <section key={section.id} className="mt-6">
              <h2 className="font-serif text-lg font-bold">{section.title}</h2>
              <dl className="mt-2 grid grid-cols-2 gap-x-6 gap-y-2">
                {section.fields.map((field) =>
                  field.kind === 'table' ? (
                    <div key={field.id} className="col-span-2 flex flex-col">
                      <dt className="text-sm text-neutral-500">{field.label}</dt>
                      <dd>
                        <table className="mt-1 w-full border-collapse text-sm">
                          <thead>
                            <tr>
                              {(field.columns ?? []).map((col) => (
                                <th key={col.id} className="border border-neutral-300 bg-neutral-100 px-2 py-1 text-left font-medium">
                                  {col.label}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {(field.rows ?? []).map((row) => (
                              <tr key={row.id}>
                                {(field.columns ?? []).map((col) => (
                                  <td key={col.id} className="border border-neutral-300 px-2 py-1">
                                    {col.kind === 'checkbox' ? (row.cells[col.id] === 'true' ? '☑' : '☐') : row.cells[col.id] || '—'}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </dd>
                    </div>
                  ) : (
                    <div key={field.id} className="flex flex-col">
                      <dt className="text-sm text-neutral-500">{field.label}</dt>
                      <dd className={`font-medium ${(field.kind ?? 'text') === 'notes' ? 'whitespace-pre-wrap font-normal' : ''}`}>{fieldPrintValue(field, t, simple.flatMap((s) => s.fields))}</dd>
                    </div>
                  ),
                )}
              </dl>
            </section>
          ))}
        {fresh.kind === 'planilha' && bounds.cols > 0 && bounds.rows > 0 && (
          <section className="mt-6">
            <h2 className="font-serif text-lg font-bold">{t('sheets.print.spreadsheetTitle')}</h2>
            <table className="mt-2 w-full border-collapse text-sm">
              <thead>
                <tr>
                  <th className="border border-neutral-300 bg-neutral-100 px-2 py-1" />
                  {Array.from({ length: bounds.cols }, (_, c) => (
                    <th key={c} className="border border-neutral-300 bg-neutral-100 px-2 py-1 font-medium">
                      {cellRefName(c, 0).replace(/[0-9]/g, '')}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: bounds.rows }, (_, r) => (
                  <tr key={r}>
                    <th className="border border-neutral-300 bg-neutral-100 px-2 py-1 font-medium">{r + 1}</th>
                    {Array.from({ length: bounds.cols }, (_, c) => {
                      const ref = cellRefName(c, r)
                      const merged = mergeMap.get(ref)
                      if (merged && 'covered' in merged) return null
                      const raw = cells[ref] ?? ''
                      const style = sheetData.styles?.[ref]
                      return (
                        <td
                          key={ref}
                          className="border border-neutral-300 px-2 py-1"
                          colSpan={merged && !('covered' in merged) ? merged.colSpan : undefined}
                          rowSpan={merged && !('covered' in merged) ? merged.rowSpan : undefined}
                          style={{ fontWeight: style?.bold ? 700 : undefined, backgroundColor: style?.fill, color: style?.fontColor, textAlign: style?.align }}
                        >
                          {translateError(locale, displayCellValue(results[ref], raw))}
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
        {fresh.kind === 'pdf' && (
          <section className="mt-6">
            <p className="text-sm">{t('sheets.print.pdfNote')}</p>
          </section>
        )}
      </div>
    </div>,
    document.body,
  )
}
