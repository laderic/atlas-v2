import { useRef, useState } from 'react'
import type { ImportV1Summary, SaveImportSummary } from '@atlas/core'
import { translateError } from '@atlas/core/locales'
import { useLocale, useT } from '../store/locale'
import { useUi } from '../store/ui'
import { useWorkspace } from '../store/workspace'

/**
 * Tela "Importar ou Exportar" (0.2.3, ampliada na 0.2.6): os "saves" dos
 * mundos do app.
 *
 * EXPORTAR (0.2.6): guarda os mundos num arquivo .zip que o usuário
 * escolhe onde salvar (diálogo "Salvar como"):
 * - Save completo: todos os mundos do app.
 * - Save de um mundo só: só aquele mundo (tipos, pastas, cards, tags e
 *   mídia dele).
 * IMPORTAR (0.2.6): traz de volta um .zip de save da v2. O save completo
 * substitui todos os mundos atuais (com backup de segurança antes); o save
 * de um mundo só mescla — entra sem apagar nada, e se o mundo já existe
 * ele é pulado.
 * IMPORTAR DA V1 (0.2.3): os mundos do Atlas antigo, sem apagar nada.
 */
export function Import() {
  const t = useT()
  const locale = useLocale((s) => s.locale)
  const load = useWorkspace((s) => s.load)
  const worlds = useWorkspace((s) => s.worlds)
  const showToast = useUi((s) => s.showToast)
  const [busy, setBusy] = useState<'json' | 'db' | 'save' | 'export' | 'export-world' | 'export-player' | null>(null)
  const [summary, setSummary] = useState<ImportV1Summary | null>(null)
  const [saveSummary, setSaveSummary] = useState<SaveImportSummary | null>(null)
  const [exportedPath, setExportedPath] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [exportWorldId, setExportWorldId] = useState('')
  const jsonInput = useRef<HTMLInputElement>(null)
  const dbInput = useRef<HTMLInputElement>(null)
  const saveInput = useRef<HTMLInputElement>(null)

  const runImport = async (kind: 'json' | 'db', file: File) => {
    setBusy(kind)
    setError(null)
    setSummary(null)
    setSaveSummary(null)
    try {
      const result =
        kind === 'json'
          ? await window.atlas.backup.importLegacyJson(await file.text())
          : await window.atlas.backup.importLegacyDb(window.atlas.media.getPathForFile(file))
      if (!result.ok) throw new Error(result.error.message)
      setSummary(result.data)
      showToast(
        t(result.data.worldsImported === 1 ? 'import.legacy.toast.one' : 'import.legacy.toast.other', {
          worlds: result.data.worldsImported,
          cards: result.data.cardsImported,
        }),
      )
      await load()
    } catch (err) {
      const message = translateError(locale, err instanceof Error ? err.message : String(err))
      setError(message)
      showToast(t('import.legacy.failed', { message }))
    } finally {
      setBusy(null)
    }
  }

  const runExport = async (worldId: string | null) => {
    setBusy(worldId ? 'export-world' : 'export')
    setError(null)
    setExportedPath(null)
    try {
      const result = worldId
        ? await window.atlas.backup.exportWorldDialog(worldId)
        : await window.atlas.backup.exportDialog()
      if (!result.ok) throw new Error(result.error.message)
      if (result.data.cancelled) return
      setExportedPath(result.data.path ?? null)
      showToast(t('import.exportedToast', { path: result.data.path ?? '' }))
    } catch (err) {
      const message = translateError(locale, err instanceof Error ? err.message : String(err))
      setError(message)
      showToast(t('import.exportFailed', { message }))
    } finally {
      setBusy(null)
    }
  }

  /** Cópia do jogador (0.6.28): o mundo sem segredos, para os jogadores. */
  const runExportPlayer = async (worldId: string) => {
    setBusy('export-player')
    setError(null)
    setExportedPath(null)
    try {
      const result = await window.atlas.backup.exportPlayerWorldDialog(worldId)
      if (!result.ok) throw new Error(result.error.message)
      if (result.data.cancelled) return
      setExportedPath(result.data.path ?? null)
      showToast(t('import.exportedToast', { path: result.data.path ?? '' }))
    } catch (err) {
      const message = translateError(locale, err instanceof Error ? err.message : String(err))
      setError(message)
      showToast(t('import.exportFailed', { message }))
    } finally {
      setBusy(null)
    }
  }

  const runImportSave = async (file: File) => {
    setBusy('save')
    setError(null)
    setSaveSummary(null)
    try {
      const result = await window.atlas.backup.importZip(window.atlas.media.getPathForFile(file))
      if (!result.ok) throw new Error(result.error.message)
      setSaveSummary(result.data)
      showToast(
        result.data.scope === 'full'
          ? t('import.save.toastFull', { worlds: result.data.worldsImported })
          : t('import.save.toastSingle', { worlds: result.data.worldsImported, cards: result.data.cardsImported }),
      )
      await load()
    } catch (err) {
      const message = translateError(locale, err instanceof Error ? err.message : String(err))
      setError(message)
      showToast(t('import.save.failed', { message }))
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h2 className="font-serif text-2xl">{t('import.title')}</h2>
        <p className="text-sm text-muted">{t('import.intro')}</p>
      </div>

      <div className="flex flex-col gap-3 rounded-xl border border-line bg-panel p-4">
        <h3 className="font-medium">{t('import.exportTitle')}</h3>
        <p className="text-sm text-muted">{t('import.exportDescription')}</p>
        <div className="flex flex-wrap items-center gap-2">
          <button
            className="rounded bg-accent px-4 py-2 font-medium text-accent-ink disabled:opacity-50"
            disabled={busy !== null}
            onClick={() => void runExport(null)}
          >
            {busy === 'export' ? t('import.exporting') : t('import.exportAll')}
          </button>
          <select
            className="rounded bg-raised px-3 py-2 text-sm outline-none"
            value={exportWorldId}
            onChange={(e) => setExportWorldId(e.target.value)}
            aria-label={t('import.exportWorldAria')}
          >
            <option value="">{t('import.chooseWorld')}</option>
            {worlds.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
          <button
            className="rounded bg-raised px-4 py-2 text-sm disabled:opacity-50"
            disabled={busy !== null || !exportWorldId}
            onClick={() => void runExport(exportWorldId)}
          >
            {busy === 'export-world' ? t('import.exporting') : t('import.exportOneWorld')}
          </button>
          <button
            className="rounded border border-accent px-4 py-2 text-sm font-medium disabled:opacity-50"
            disabled={busy !== null || !exportWorldId}
            onClick={() => void runExportPlayer(exportWorldId)}
          >
            {busy === 'export-player' ? t('import.exporting') : t('import.exportPlayerCopy')}
          </button>
        </div>
        <p className="text-sm text-muted">{t('import.exportPlayerCopy.description')}</p>
        {exportedPath && <p className="text-sm text-accent">{t('import.savedAt', { path: exportedPath })}</p>}
      </div>

      <div className="flex flex-col gap-3 rounded-xl border border-line bg-panel p-4">
        <h3 className="font-medium">{t('import.importSaveTitle')}</h3>
        <p className="text-sm text-muted">
          {t('import.importSaveIntro')} <strong>{t('import.importSaveFullLabel')}</strong> {t('import.importSaveFullText')}{' '}
          <strong>{t('import.importSaveSingleLabel')}</strong> {t('import.importSaveSingleText')}
        </p>
        <div>
          <input
            ref={saveInput}
            type="file"
            accept=".zip,application/zip"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file) void runImportSave(file)
              e.target.value = ''
            }}
          />
          <button
            className="rounded bg-accent px-4 py-2 font-medium text-accent-ink disabled:opacity-50"
            disabled={busy !== null}
            onClick={() => saveInput.current?.click()}
          >
            {busy === 'save' ? t('import.importing') : t('import.chooseSave')}
          </button>
        </div>
      </div>

      {saveSummary && (
        <div className="rounded-xl border border-line bg-panel p-4">
          <h3 className="font-medium">{t('import.saveSummaryTitle')}</h3>
          <ul className="mt-2 list-disc pl-5 text-sm">
            <li>
              {saveSummary.scope === 'full'
                ? t('import.saveSummary.full', { worlds: saveSummary.worldsImported })
                : saveSummary.worldsSkipped > 0
                  ? t('import.saveSummary.singleSkipped', { worlds: saveSummary.worldsImported, skipped: saveSummary.worldsSkipped })
                  : t('import.saveSummary.single', { worlds: saveSummary.worldsImported })}
            </li>
            <li>{t('import.summary.cards', { count: saveSummary.cardsImported })}</li>
            <li>{t('import.summary.types', { count: saveSummary.typesImported })}</li>
            <li>{t('import.summary.folders', { count: saveSummary.foldersImported })}</li>
            <li>{t('import.summary.tags', { count: saveSummary.tagsImported })}</li>
            <li>{t('import.summary.media', { count: saveSummary.mediaImported })}</li>
          </ul>
          <p className="mt-2 text-xs text-muted">{t('import.summary.checkpoint', { checkpoint: saveSummary.checkpoint })}</p>
        </div>
      )}

      <div className="flex flex-col gap-3 rounded-xl border border-line bg-panel p-4">
        <h3 className="font-medium">{t('import.importJsonTitle')}</h3>
        <p className="text-sm text-muted">{t('import.importJsonDescription')}</p>
        <div>
          <input
            ref={jsonInput}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file) void runImport('json', file)
              e.target.value = ''
            }}
          />
          <button
            className="rounded bg-accent px-4 py-2 font-medium text-accent-ink disabled:opacity-50"
            disabled={busy !== null}
            onClick={() => jsonInput.current?.click()}
          >
            {busy === 'json' ? t('import.importing') : t('import.chooseJson')}
          </button>
        </div>
      </div>

      <div className="flex flex-col gap-3 rounded-xl border border-line bg-panel p-4">
        <h3 className="font-medium">{t('import.importDbTitle')}</h3>
        <p className="text-sm text-muted">{t('import.importDbDescription')}</p>
        <div>
          <input
            ref={dbInput}
            type="file"
            accept=".db"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file) void runImport('db', file)
              e.target.value = ''
            }}
          />
          <button
            className="rounded bg-accent px-4 py-2 font-medium text-accent-ink disabled:opacity-50"
            disabled={busy !== null}
            onClick={() => dbInput.current?.click()}
          >
            {busy === 'db' ? t('import.importing') : t('import.chooseDb')}
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-danger bg-raised p-4">
          <p className="font-medium text-danger">{t('import.errorTitle')}</p>
          <p className="text-sm">{error}</p>
        </div>
      )}

      {summary && (
        <div className="rounded-xl border border-line bg-panel p-4">
          <h3 className="font-medium">{t('import.summaryTitle')}</h3>
          <ul className="mt-2 list-disc pl-5 text-sm">
            <li>
              {summary.worldsSkipped > 0
                ? t('import.summary.worldsSkipped', { count: summary.worldsImported, skipped: summary.worldsSkipped })
                : t('import.summary.worlds', { count: summary.worldsImported })}
            </li>
            <li>{t('import.summary.cards', { count: summary.cardsImported })}</li>
            <li>{t('import.summary.types', { count: summary.typesImported })}</li>
            <li>{t('import.summary.folders', { count: summary.foldersImported })}</li>
            <li>{t('import.summary.tags', { count: summary.tagsImported })}</li>
            <li>{t('import.summary.media', { count: summary.mediaImported })}</li>
            {summary.ignoredTables.length > 0 && (
              <li>{t('import.summary.ignoredTables', { tables: summary.ignoredTables.join(', ') })}</li>
            )}
            {summary.skippedMedia.length > 0 && (
              <li>
                {t('import.summary.skippedMedia', { count: summary.skippedMedia.length })}
                <ul className="mt-1 list-disc pl-5">
                  {summary.skippedMedia.map((s) => (
                    <li key={s.path}>
                      {s.path} — {translateError(locale, s.reason)}
                    </li>
                  ))}
                </ul>
              </li>
            )}
          </ul>
          <p className="mt-2 text-xs text-muted">{t('import.summary.checkpoint', { checkpoint: summary.checkpoint })}</p>
        </div>
      )}
    </div>
  )
}
