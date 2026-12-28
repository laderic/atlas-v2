import { useCallback, useEffect, useRef, useState } from 'react'
import type { CharacterSheet, SpreadsheetSheetData } from '@atlas/core'
import { localizedSheetTemplates, SHEET_TEMPLATES, templateAppliesToCardType, templateCardTypeNames } from '@atlas/core/browser'
import { safeCall } from '../lib/safeApi'
import { useLocale, useT } from '../store/locale'
import { useWorkspace } from '../store/workspace'
import { ConfirmDialog } from './ConfirmDialog'
import { SheetEditor } from './SheetEditor'
import { CardPicker, CardPickerField } from './CardPicker'
import { PdfSheetPanel } from './sheets/PdfSheetPanel'
import { PrintCharacterSheet } from './sheets/PrintCharacterSheet'
import { SimpleSheetEditor } from './sheets/SimpleSheetEditor'
import { kindLabel } from './sheets/sheetFieldInputs'

/**
 * Fichas de personagem (0.4.1, revista na 0.4.2): seção própria na barra
 * lateral. A ficha BASE (modelo pronto ou importada de fora) não é
 * editada direto — no card de personagem, "Escolher ficha" cria uma
 * CÓPIA com o nome do card, vinculada a ele, e é a cópia que se edita.
 * A ficha simples é montada como uma parte de card: seções com campos
 * de rótulo + valor, com adicionar/remover campos e seções. A planilha
 * só existe importada de um .xlsx (não há mais "Planilha em branco").
 */

/* ---------------- tela principal ---------------- */

export function CharacterSheetsView({ worldId, openSheetId }: { worldId: string; openSheetId?: string | null }) {
  const t = useT()
  const locale = useLocale((s) => s.locale)
  const cards = useWorkspace((s) => s.cards)
  const cardTypes = useWorkspace((s) => s.cardTypes)
  const [sheets, setSheets] = useState<CharacterSheet[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [showTemplates, setShowTemplates] = useState(false)
  const [newName, setNewName] = useState('')
  const [sheetToDelete, setSheetToDelete] = useState<CharacterSheet | null>(null)
  const [showPrint, setShowPrint] = useState(false)
  const [importWarnings, setImportWarnings] = useState<string[] | null>(null)
  const [copySource, setCopySource] = useState<CharacterSheet | null>(null)
  // Pasta fixa "Fichas de cards" (0.4.3): nasce fechada.
  const [cardCopiesOpen, setCardCopiesOpen] = useState(false)
  const pdfInputRef = useRef<HTMLInputElement | null>(null)
  const xlsxInputRef = useRef<HTMLInputElement | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const list = await safeCall(t('sheets.loadError'), () => window.atlas.fichas.list(worldId))
      setSheets(list)
      if (list.length > 0) setSelectedId((prev) => (list.some((s) => s.id === prev) ? prev : list[0].id))
    } finally {
      setLoading(false)
    }
  }, [worldId])

  useEffect(() => {
    void load()
  }, [load])

  // Abrir uma ficha direto (ex.: "Abrir ficha" no card).
  useEffect(() => {
    if (openSheetId && sheets.some((s) => s.id === openSheetId)) setSelectedId(openSheetId)
  }, [openSheetId, sheets])

  // A pasta "Fichas de cards" nasce fechada; abrir uma cópia (ex.:
  // "Abrir ficha" no card, ou uma cópia recém-criada) abre ela para a
  // ficha aparecer na lista.
  useEffect(() => {
    if (selectedId && sheets.some((s) => s.id === selectedId && s.cardId !== null)) setCardCopiesOpen(true)
  }, [selectedId, sheets])

  const selected = sheets.find((s) => s.id === selectedId) ?? null

  /** Bases (cardId null) ficam na lista principal; cópias criadas a partir
      de um card (cardId ligado) vão para a pasta fixa "Fichas de cards".
      O agrupamento deriva do vínculo com o card — sem coluna nova no banco. */
  const bases = sheets.filter((s) => s.cardId === null)
  const cardCopies = sheets.filter((s) => s.cardId !== null)

  const renderSheetItem = (sheet: CharacterSheet) => {
    const linkedCard = sheet.cardId ? cards.find((c) => c.id === sheet.cardId) : null
    const template = sheet.templateId ? SHEET_TEMPLATES.find((t) => t.id === sheet.templateId) : null
    return (
      <li key={sheet.id} className="flex items-center gap-1">
        <button
          className={`min-w-0 flex-1 rounded-lg border px-3 py-2 text-left ${sheet.id === selectedId ? 'border-accent bg-raised font-medium' : 'border-line bg-panel hover:bg-raised'}`}
          onClick={() => setSelectedId(sheet.id)}
        >
          <span className="block truncate">{sheet.name}</span>
          <span className="block truncate text-xs text-muted">
            {kindLabel(t, sheet.kind)}
            {sheet.cardId
              ? ` · ${t('sheets.listItem.cardCopy', { title: linkedCard?.title ?? t('sheets.listItem.cardFallback') })}`
              : template?.cardTypes?.length
                ? ` · ${t('sheets.listItem.forCardTypes', { types: templateCardTypeNames(locale, template).join(` ${t('sheets.or')} `) })}`
                : ` · ${t('sheets.listItem.base')}`}
          </span>
        </button>
        <button
          className="shrink-0 rounded border border-line px-2 py-1 text-xs text-danger"
          onClick={() => setSheetToDelete(sheet)}
          aria-label={t('sheets.deleteAria', { name: sheet.name })}
        >
          ×
        </button>
      </li>
    )
  }

  /** Nome do tipo do card, para filtrar os modelos que servem para ele. */
  const cardTypeName = useCallback(
    (cardId: string): string | null => {
      const card = cards.find((c) => c.id === cardId)
      if (!card?.typeId) return null
      return cardTypes.find((t) => t.id === card.typeId)?.name ?? null
    },
    [cards, cardTypes],
  )

  /** Fichas base que servem para um card: modelos do tipo dele + importadas (qualquer card). */
  const basesForCard = useCallback(
    (cardId: string): CharacterSheet[] => {
      const typeName = cardTypeName(cardId)
      return sheets.filter((s) => {
        if (s.cardId !== null) return false
        if (!s.templateId) return true // PDF/Excel importado serve para qualquer card
        const template = SHEET_TEMPLATES.find((t) => t.id === s.templateId)
        if (!template) return true
        return typeName !== null && templateAppliesToCardType(template, typeName)
      })
    },
    [sheets, cardTypeName],
  )

  const createFromTemplate = async (templateId: string) => {
    if (!newName.trim()) return
    const created = await safeCall(t('sheets.createError'), () => window.atlas.fichas.create(worldId, { name: newName.trim(), templateId }))
    setSheets((prev) => [...prev, created])
    setSelectedId(created.id)
    setShowTemplates(false)
    setNewName('')
  }

  const deleteSheet = async () => {
    if (!sheetToDelete) return
    await safeCall(t('sheets.deleteError'), () => window.atlas.fichas.remove(sheetToDelete.id))
    setSheets((prev) => prev.filter((s) => s.id !== sheetToDelete.id))
    if (selectedId === sheetToDelete.id) setSelectedId(null)
    setSheetToDelete(null)
  }

  const copySheetForCard = async (cardId: string) => {
    if (!copySource) return
    const card = cards.find((c) => c.id === cardId)
    if (!card) return
    const copy = await safeCall(t('sheets.copyError'), () => window.atlas.fichas.copy(copySource.id, { name: t('sheets.copyName', { title: card.title }), cardId }))
    setSheets((prev) => [...prev, copy])
    setSelectedId(copy.id)
    setCopySource(null)
  }

  const importXlsxFile = async (file: File) => {
    const path = window.atlas.media.getPathForFile(file)
    const result = await safeCall(t('sheets.importXlsxError'), () => window.atlas.fichas.importXlsx(worldId, { filePath: path, name: file.name.replace(/\.xlsx$/i, '') }))
    setSheets((prev) => [...prev, result.sheet])
    setSelectedId(result.sheet.id)
    const notes: string[] = []
    if (result.sheetCount > 1) notes.push(t('sheets.importXlsx.multiSheet', { count: result.sheetCount, name: result.sheetName }))
    if (result.warnings.length > 0) {
      notes.push(
        t(result.warnings.length === 1 ? 'sheets.importXlsx.formulaValues.one' : 'sheets.importXlsx.formulaValues.other', {
          name: result.sheetName,
          count: result.warnings.length,
        }),
      )
      notes.push(...result.warnings.slice(0, 8).map((w) => `${w.ref}: ${w.reason}`))
    }
    if (notes.length > 0) setImportWarnings(notes)
  }

  const importPdfFile = async (file: File) => {
    const path = window.atlas.media.getPathForFile(file)
    const result = await safeCall(t('sheets.importPdfError'), () => window.atlas.fichas.importPdf(worldId, { filePath: path, name: file.name.replace(/\.pdf$/i, '') }))
    setSheets((prev) => [...prev, result.sheet])
    setSelectedId(result.sheet.id)
    // O PDF importado vira um item da Biblioteca de mídia — recarrega a
    // lista do mundo para ele aparecer lá (e no seletor de capa) sem
    // precisar trocar de mundo ou reiniciar.
    void useWorkspace.getState().loadMedia(worldId)
    if (!result.fillable) {
      setImportWarnings([t('sheets.importPdf.noFields')])
    }
  }

  const exportXlsx = async () => {
    if (!selected || selected.kind !== 'planilha') return
    const result = await safeCall(t('sheets.exportXlsxError'), () => window.atlas.fichas.exportXlsx(selected.id))
    if (!result.cancelled) {
      if (result.warnings.length > 0) {
        setImportWarnings([t('sheets.exportXlsx.formulaValues'), ...result.warnings.slice(0, 8).map((w) => `${w.ref}: ${w.reason}`)])
      }
    }
  }

  const spreadsheetLoadData = useCallback(async (): Promise<SpreadsheetSheetData> => {
    if (!selectedId) return { cells: {} }
    const sheet = await safeCall(t('sheets.spreadsheetLoadError'), () => window.atlas.fichas.get(selectedId))
    return (sheet?.data as SpreadsheetSheetData) ?? { cells: {} }
  }, [selectedId])

  const spreadsheetSaveData = useCallback(
    async (data: SpreadsheetSheetData): Promise<void> => {
      if (!selectedId) return
      await safeCall(t('sheets.spreadsheetSaveError'), () => window.atlas.fichas.update(selectedId, { data }))
    },
    [selectedId],
  )

  if (loading) {
    return <p className="text-muted">{t('sheets.loading')}</p>
  }

  return (
    <div className="flex min-h-0 flex-1 gap-4">
      <aside className="flex w-72 shrink-0 flex-col gap-4 overflow-auto" aria-label={t('nav.fichas')}>
        <section>
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-serif text-2xl">{t('nav.fichas')}</h2>
            <button className="rounded bg-accent px-3 py-1.5 text-sm font-medium text-accent-ink" onClick={() => setShowTemplates((v) => !v)}>
              {t('sheets.newSheet')}
            </button>
          </div>
          <p className="mt-1 text-sm text-muted">{t('sheets.intro')}</p>
          <div className="mt-3 flex flex-col gap-2">
            <button className="rounded border border-line px-3 py-2 text-sm" onClick={() => pdfInputRef.current?.click()}>
              {t('sheets.importPdf')}
            </button>
            <button className="rounded border border-line px-3 py-2 text-sm" onClick={() => xlsxInputRef.current?.click()}>
              {t('sheets.importXlsx')}
            </button>
            <input
              ref={pdfInputRef}
              type="file"
              accept=".pdf,application/pdf"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (file) void importPdfFile(file)
              }}
              aria-label={t('sheets.importPdfAria')}
            />
            <input
              ref={xlsxInputRef}
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (file) void importXlsxFile(file)
              }}
              aria-label={t('sheets.importXlsxAria')}
            />
          </div>
        </section>
        {showTemplates && (
          <section className="flex flex-col gap-2 rounded-xl border border-line bg-panel p-3" aria-label={t('sheets.chooseTemplateAria')}>
            <h3 className="font-serif text-lg">{t('sheets.chooseTemplate')}</h3>
            <input
              className="rounded bg-raised px-3 py-2 text-sm outline-none"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder={t('sheets.newNamePlaceholder')}
              aria-label={t('sheets.newNameAria')}
            />
            <div className="flex flex-col gap-2">
              {localizedSheetTemplates(locale).map((template) => (
                <button
                  key={template.id}
                  className="rounded-lg border border-line bg-raised px-3 py-2 text-left hover:bg-panel disabled:opacity-40"
                  disabled={!newName.trim()}
                  onClick={() => void createFromTemplate(template.id)}
                >
                  <span className="block font-medium">{template.name}</span>
                  <span className="block text-sm text-muted">{template.description}</span>
                  <span className="block text-xs text-muted">
                    {t('sheets.templateSimpleKind')}
                    {(template.cardTypes ?? []).length > 0 ? ` · ${t('sheets.templateForCardTypes', { types: (template.cardTypes ?? []).join(` ${t('sheets.or')} `) })}` : ''}
                  </span>
                </button>
              ))}
            </div>
            <p className="text-xs text-muted">{t('sheets.templateHint')}</p>
          </section>
        )}
        <section>
          <ul className="flex flex-col gap-1">
            {bases.map((sheet) => renderSheetItem(sheet))}
            {bases.length === 0 && <li className="text-sm text-muted">{t('sheets.noBases')}</li>}
          </ul>
        </section>
        {/* Pasta fixa "Fichas de cards" (0.4.3): toda cópia criada a partir
            de um card cai aqui dentro; as bases continuam na lista acima.
            Nasce fechada — clica para abrir e ver as fichas dos personagens. */}
        <section aria-label={t('sheets.cardCopies')}>
          <button
            className="flex w-full items-center gap-2 rounded-lg border border-line bg-panel px-3 py-2 text-left hover:bg-raised"
            onClick={() => setCardCopiesOpen((v) => !v)}
            aria-expanded={cardCopiesOpen}
            aria-label={t(cardCopies.length === 1 ? 'sheets.cardCopiesAria.one' : 'sheets.cardCopiesAria.other', {
              count: cardCopies.length,
              action: t(cardCopiesOpen ? 'sheets.cardCopiesAria.collapse' : 'sheets.cardCopiesAria.expand'),
            })}
          >
            <span aria-hidden>{cardCopiesOpen ? '▾' : '▸'}</span>
            <span className="font-medium">{t('sheets.cardCopies')}</span>
            <span className="text-xs text-muted">({cardCopies.length})</span>
          </button>
          {cardCopiesOpen && (
            <ul className="mt-1 flex flex-col gap-1 pl-3">
              {cardCopies.map((sheet) => renderSheetItem(sheet))}
              {cardCopies.length === 0 && <li className="text-sm text-muted">{t('sheets.noCardCopies')}</li>}
            </ul>
          )}
        </section>
      </aside>

      <section className="flex min-w-0 flex-1 flex-col gap-3 overflow-auto" aria-label={t('sheets.editorAria')}>
        {selected ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <input
                className="min-w-0 flex-1 rounded-lg bg-panel px-4 py-2 font-serif text-xl outline-none"
                value={selected.name}
                onChange={(e) => {
                  const name = e.target.value
                  setSheets((prev) => prev.map((s) => (s.id === selected.id ? { ...s, name } : s)))
                }}
                onBlur={(e) => {
                  // Salva ao sair do campo (o nome digitado já está no estado).
                  if (e.target.value.trim() !== '') {
                    void safeCall(t('sheets.renameError'), () => window.atlas.fichas.update(selected.id, { name: e.target.value.trim() }))
                  }
                }}
                aria-label={t('sheets.nameAria')}
              />
              <span className="shrink-0 rounded border border-line px-2 py-1 text-xs text-muted">{kindLabel(t, selected.kind)}</span>
              {selected.cardId === null && (
                <button className="shrink-0 rounded bg-accent px-3 py-1.5 text-sm font-medium text-accent-ink" onClick={() => setCopySource(selected)}>
                  {t('sheets.useAsBase')}
                </button>
              )}
              <button className="shrink-0 rounded border border-line px-3 py-1.5 text-sm" onClick={() => setShowPrint(true)}>
                {t('sheets.printSheet')}
              </button>
              {selected.kind === 'planilha' && (
                <button className="shrink-0 rounded border border-line px-3 py-1.5 text-sm" onClick={() => void exportXlsx()}>
                  {t('sheets.exportXlsx')}
                </button>
              )}
            </div>
            {selected.cardId ? (
              <p className="text-sm text-muted">
                {t('sheets.copyNote', { title: cards.find((c) => c.id === selected.cardId)?.title ?? t('sheets.listItem.cardFallback') })}
              </p>
            ) : (
              <p className="text-sm text-muted">{t('sheets.baseNote')}</p>
            )}
            <label className="flex items-center gap-2 text-sm">
              <span className="text-muted">{t('sheets.linkedCard')}</span>
              <CardPickerField
                cards={cards}
                value={selected.cardId}
                noneLabel={t('sheets.noCard')}
                ariaLabel={t('sheets.linkedCardAria')}
                dataAttr="sheet"
                onPick={(picked) => {
                  void (async () => {
                    const updated = await safeCall(t('sheets.linkCardError'), () => window.atlas.fichas.update(selected.id, { cardId: picked?.id ?? null }))
                    setSheets((prev) => prev.map((sh) => (sh.id === updated.id ? updated : sh)))
                  })()
                }}
              />
            </label>
            {selected.kind === 'simples' && <SimpleSheetEditor key={selected.id} sheet={selected} />}
            {selected.kind === 'planilha' && <SheetEditor key={selected.id} loadData={spreadsheetLoadData} saveData={spreadsheetSaveData} />}
            {selected.kind === 'pdf' && (
              <PdfSheetPanel
                key={selected.id}
                sheet={selected}
                onSaved={(updated) => setSheets((prev) => prev.map((s) => (s.id === updated.id ? updated : s)))}
              />
            )}
          </>
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
            <h3 className="font-serif text-2xl">{t('sheets.chooseSheet')}</h3>
            <p className="text-muted">{t('sheets.chooseSheetHint')}</p>
          </div>
        )}
      </section>

      {sheetToDelete !== null && (
        <ConfirmDialog
          title={t('sheets.deleteTitle')}
          message={`${t('sheets.deleteMessage', { name: sheetToDelete.name })}${sheetToDelete.kind === 'pdf' ? t('sheets.deleteMessagePdf') : ''}`}
          confirmLabel={t('sheets.deleteConfirm')}
          onCancel={() => setSheetToDelete(null)}
          onConfirm={() => void deleteSheet()}
        />
      )}
      {copySource !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-label={t('sheets.copyDialogAria', { name: copySource.name })}>
          <div className="w-full max-w-lg rounded-lg bg-panel p-5 shadow-xl">
            <h2 className="font-serif text-xl">{t('sheets.copyDialogTitle', { name: copySource.name })}</h2>
            <p className="mt-1 text-sm text-muted">{t('sheets.copyDialogHint')}</p>
            <div className="mt-3">
              {cards.length === 0 ? (
                <p className="text-sm text-muted">{t('sheets.copyDialog.noCards')}</p>
              ) : (
                <CardPicker
                  cards={cards}
                  dataAttr="sheet-copy"
                  disabledIds={new Set(cards.filter((card) => !basesForCard(card.id).some((sh) => sh.id === copySource.id)).map((card) => card.id))}
                  subtitleOf={(card) => {
                    const typeName = cardTypeName(card.id)
                    const eligible = basesForCard(card.id).some((sh) => sh.id === copySource.id)
                    return `${typeName ? t('sheets.copyDialog.cardType', { type: typeName }) : t('sheets.copyDialog.cardNoType')}${!eligible ? ` — ${t('sheets.copyDialog.notEligible')}` : ''}`
                  }}
                  onPick={(picked) => { if (picked) void copySheetForCard(picked.id) }}
                />
              )}
            </div>
            <div className="mt-5 flex justify-end">
              <button className="rounded border border-line px-4 py-2" onClick={() => setCopySource(null)}>
                {t('common.cancel')}
              </button>
            </div>
          </div>
        </div>
      )}
      {showPrint && selected && <PrintCharacterSheet sheet={selected} onClose={() => setShowPrint(false)} />}
      {importWarnings !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-label={t('sheets.warningsAria')}>
          <div className="w-full max-w-lg rounded-lg bg-panel p-5 shadow-xl">
            <h2 className="font-serif text-xl">{t('sheets.warningsTitle')}</h2>
            <ul className="mt-2 flex flex-col gap-1 text-sm text-muted">
              {importWarnings.map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
            <div className="mt-5 flex justify-end">
              <button className="rounded bg-accent px-4 py-2 font-medium text-accent-ink" onClick={() => setImportWarnings(null)}>
                {t('sheets.warningsOk')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
