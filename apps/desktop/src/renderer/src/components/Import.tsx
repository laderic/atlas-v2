import { useRef, useState } from 'react'
import type { MarkdownDuplicateMode, MarkdownImportSummary, SaveImportSummary } from '@atlas/core'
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
 * (A importação do Atlas v1 saiu na 0.6.31: o app antigo foi
 * apagado e ninguém mais tem acesso a ele.)
 */
export function Import() {
  const t = useT()
  const locale = useLocale((s) => s.locale)
  const load = useWorkspace((s) => s.load)
  const worlds = useWorkspace((s) => s.worlds)
  const showToast = useUi((s) => s.showToast)
  const [busy, setBusy] = useState<'save' | 'export' | 'export-world' | 'export-player' | 'md-export' | 'md-import' | null>(null)
  const [saveSummary, setSaveSummary] = useState<SaveImportSummary | null>(null)
  const [exportedPath, setExportedPath] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [exportWorldId, setExportWorldId] = useState('')
  const [mdWorldId, setMdWorldId] = useState('')
  const [mdDuplicate, setMdDuplicate] = useState<MarkdownDuplicateMode>('skip')
  const [mdSummary, setMdSummary] = useState<MarkdownImportSummary | null>(null)
  const saveInput = useRef<HTMLInputElement>(null)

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

  /** Markdown (0.6.36): exportar cards como .md e importar notas. */
  const runExportMarkdown = async (worldId: string) => {
    setBusy('md-export')
    setError(null)
    setExportedPath(null)
    try {
      const result = await window.atlas.markdown.exportDialog(worldId)
      if (!result.ok) throw new Error(result.error.message)
      if (result.data.cancelled || !result.data.summary) return
      setExportedPath(result.data.summary.path)
      showToast(t('import.markdown.exportedToast', { cards: result.data.summary.cards, path: result.data.summary.path }))
    } catch (err) {
      const message = translateError(locale, err instanceof Error ? err.message : String(err))
      setError(message)
      showToast(t('import.exportFailed', { message }))
    } finally {
      setBusy(null)
    }
  }

  const runImportMarkdown = async (worldId: string, fromFolder: boolean) => {
    setBusy('md-import')
    setError(null)
    setMdSummary(null)
    try {
      const result = fromFolder
        ? await window.atlas.markdown.importFolderDialog(worldId, mdDuplicate)
        : await window.atlas.markdown.importFilesDialog(worldId, mdDuplicate)
      if (!result.ok) throw new Error(result.error.message)
      if (result.data.cancelled || !result.data.summary) return
      setMdSummary(result.data.summary)
      showToast(
        t('import.markdown.importedToast', {
          created: result.data.summary.created,
          updated: result.data.summary.updated,
          skipped: result.data.summary.skipped,
        }),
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


      <div className="flex flex-col gap-3 rounded-xl border border-line bg-panel p-4">
        <h3 className="font-medium">{t('import.markdown.title')}</h3>
        <p className="text-sm text-muted">{t('import.markdown.description')}</p>
        <div className="flex flex-wrap items-center gap-2">
          <select
            className="rounded bg-raised px-3 py-2 text-sm outline-none"
            value={mdWorldId}
            onChange={(e) => setMdWorldId(e.target.value)}
            aria-label={t('import.markdown.worldAria')}
          >
            <option value="">{t('import.chooseWorld')}</option>
            {worlds.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
          <button
            className="rounded bg-accent px-4 py-2 font-medium text-accent-ink disabled:opacity-50"
            disabled={busy !== null || !mdWorldId}
            onClick={() => void runExportMarkdown(mdWorldId)}
          >
            {busy === 'md-export' ? t('import.exporting') : t('import.markdown.export')}
          </button>
          <button
            className="rounded bg-raised px-4 py-2 text-sm disabled:opacity-50"
            disabled={busy !== null || !mdWorldId}
            onClick={() => void runImportMarkdown(mdWorldId, false)}
          >
            {busy === 'md-import' ? t('import.markdown.importing') : t('import.markdown.importFiles')}
          </button>
          <button
            className="rounded bg-raised px-4 py-2 text-sm disabled:opacity-50"
            disabled={busy !== null || !mdWorldId}
            onClick={() => void runImportMarkdown(mdWorldId, true)}
          >
            {t('import.markdown.importFolder')}
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span className="text-muted">{t('import.markdown.duplicateLabel')}</span>
          {(['skip', 'update', 'create'] as MarkdownDuplicateMode[]).map((mode) => (
            <label key={mode} className="flex items-center gap-1.5">
              <input
                type="radio"
                name="md-duplicate"
                checked={mdDuplicate === mode}
                onChange={() => setMdDuplicate(mode)}
              />
              {t(`import.markdown.duplicate.${mode}`)}
            </label>
          ))}
        </div>
        {mdSummary && (
          <div>
            <h4 className="text-sm font-medium">{t('import.markdown.summaryTitle')}</h4>
            <ul className="mt-1 list-disc pl-5 text-sm">
              <li>{t('import.markdown.summary.created', { count: mdSummary.created })}</li>
              <li>{t('import.markdown.summary.updated', { count: mdSummary.updated })}</li>
              <li>{t('import.markdown.summary.skipped', { count: mdSummary.skipped })}</li>
              <li>{t('import.markdown.summary.mentions', { count: mdSummary.mentionsLinked })}</li>
              {mdSummary.failed.map((f, i) => (
                <li key={i} className="text-danger">
                  {t('import.markdown.summary.failed', { name: f.name, error: f.error })}
                </li>
              ))}
            </ul>
          </div>
        )}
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

      {error && (
        <div className="rounded-xl border border-danger bg-raised p-4">
          <p className="font-medium text-danger">{t('import.errorTitle')}</p>
          <p className="text-sm">{error}</p>
        </div>
      )}

    </div>
  )
}
