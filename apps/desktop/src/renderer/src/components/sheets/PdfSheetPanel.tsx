import { useEffect, useState } from 'react'
import { PdfViewer } from '../PdfViewer'
import { safeCall } from '../../lib/safeApi'
import { useLocale, useT } from '../../store/locale'
import type { CharacterSheet, MediaItem, PdfFormField } from '@atlas/core'
import { translateError } from '@atlas/core/locales'

/** Visualizador e campos do PDF da ficha, extraído da tela de Fichas na 1.0.20 (Fase 5, item 33) sem mudar comportamento. */

/* ---------------- visualizador e campos do PDF ---------------- */

export function PdfSheetPanel({ sheet, onSaved }: { sheet: CharacterSheet; onSaved: (updated: CharacterSheet) => void }) {
  const t = useT()
  const locale = useLocale((s) => s.locale)
  const [mediaItem, setMediaItem] = useState<MediaItem | null>(null)
  const [fields, setFields] = useState<PdfFormField[]>([])
  const [fillable, setFillable] = useState(false)
  const [fieldsError, setFieldsError] = useState<string | null>(null)
  const [values, setValues] = useState<Record<string, string | boolean>>({})
  const [saving, setSaving] = useState(false)
  const [savedAt, setSavedAt] = useState<number | null>(null)

  useEffect(() => {
    let alive = true
    setMediaItem(null)
    setFields([])
    setValues({})
    setSavedAt(null)
    if (!sheet.fileMediaId) return
    void (async () => {
      const item = await safeCall(t('sheets.pdf.loadError'), () => window.atlas.media.get(sheet.fileMediaId!))
      if (!alive) return
      setMediaItem(item)
      const info = await safeCall(t('sheets.pdf.fieldsError'), () => window.atlas.fichas.pdfFields(sheet.id))
      if (!alive) return
      setFields(info.fields)
      setFillable(info.fillable)
      setFieldsError(info.error)
      const next: Record<string, string | boolean> = {}
      for (const f of info.fields) next[f.name] = f.value
      setValues(next)
    })()
    return () => {
      alive = false
    }
  }, [sheet.id, sheet.fileMediaId, sheet.updatedAt])

  const saveFill = async () => {
    setSaving(true)
    try {
      const updated = await safeCall(t('sheets.pdf.saveError'), () => window.atlas.fichas.fillPdf(sheet.id, values))
      setSavedAt(updated.updatedAt)
      onSaved(updated)
    } finally {
      setSaving(false)
    }
  }

  if (!mediaItem) {
    return <p className="text-sm text-muted">{t('sheets.pdf.loading')}</p>
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      {fieldsError && <p className="text-sm text-danger">{translateError(locale, fieldsError)}</p>}
      <PdfViewer
        filePath={mediaItem.filePath}
        fields={fields}
        values={values}
        onChange={(name, value) => setValues((prev) => ({ ...prev, [name]: value }))}
        onSave={() => void saveFill()}
        saving={saving}
        savedAt={savedAt}
      />
      {!fillable && <p className="text-sm text-muted">{t('sheets.pdf.noFields')}</p>}
    </div>
  )
}
