import { useRef, useState } from 'react'
import type { ImportV1Summary, SaveImportSummary } from '@atlas/core'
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
  const load = useWorkspace((s) => s.load)
  const worlds = useWorkspace((s) => s.worlds)
  const showToast = useUi((s) => s.showToast)
  const [busy, setBusy] = useState<'json' | 'db' | 'save' | 'export' | 'export-world' | null>(null)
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
        `Importado: ${result.data.worldsImported} ${result.data.worldsImported === 1 ? 'mundo' : 'mundos'}, ${result.data.cardsImported} cards.`,
      )
      await load()
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      setError(message)
      showToast(`Importação falhou: ${message}`)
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
      showToast(`Save exportado: ${result.data.path}`)
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      setError(message)
      showToast(`Exportação falhou: ${message}`)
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
          ? `Save completo restaurado: ${result.data.worldsImported} mundos.`
          : `Mundo importado: ${result.data.worldsImported} mundo, ${result.data.cardsImported} cards.`,
      )
      await load()
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      setError(message)
      showToast(`Importação do save falhou: ${message}`)
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h2 className="font-serif text-2xl">Importar ou Exportar</h2>
        <p className="text-sm text-muted">
          Guarde os seus mundos como arquivos de save (.zip) e traga eles de volta quando quiser — para
          backup, para levar para outro computador ou para mandar para alguém.
        </p>
      </div>

      <div className="flex flex-col gap-3 rounded-xl border border-line bg-panel p-4">
        <h3 className="font-medium">Exportar — guardar os saves dos mundos</h3>
        <p className="text-sm text-muted">
          O save é um arquivo .zip com os mundos, cards, pastas, tipos, tags e imagens. Você escolhe onde
          guardar. Para restaurar, use "Importar save" abaixo.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <button
            className="rounded bg-accent px-4 py-2 font-medium text-accent-ink disabled:opacity-50"
            disabled={busy !== null}
            onClick={() => void runExport(null)}
          >
            {busy === 'export' ? 'Exportando…' : 'Exportar todos os mundos (save completo)'}
          </button>
          <select
            className="rounded bg-raised px-3 py-2 text-sm outline-none"
            value={exportWorldId}
            onChange={(e) => setExportWorldId(e.target.value)}
            aria-label="Mundo para exportar"
          >
            <option value="">Escolher um mundo…</option>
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
            {busy === 'export-world' ? 'Exportando…' : 'Exportar só este mundo'}
          </button>
        </div>
        {exportedPath && <p className="text-sm text-accent">Save guardado em: {exportedPath}</p>}
      </div>

      <div className="flex flex-col gap-3 rounded-xl border border-line bg-panel p-4">
        <h3 className="font-medium">Importar save da v2 (.zip)</h3>
        <p className="text-sm text-muted">
          Traga de volta um save exportado por esta versão. <strong>Save completo:</strong> substitui
          todos os mundos atuais — um backup de segurança é feito antes, para poder voltar atrás.{' '}
          <strong>Save de um mundo só:</strong> o mundo entra sem apagar nada; se ele já existe, é pulado.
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
            {busy === 'save' ? 'Importando…' : 'Escolher save .zip da v2'}
          </button>
        </div>
      </div>

      {saveSummary && (
        <div className="rounded-xl border border-line bg-panel p-4">
          <h3 className="font-medium">Save importado</h3>
          <ul className="mt-2 list-disc pl-5 text-sm">
            <li>
              {saveSummary.scope === 'full'
                ? `Save completo restaurado: ${saveSummary.worldsImported} mundos (os mundos antigos foram substituídos).`
                : `Mundo importado: ${saveSummary.worldsImported} mundo${saveSummary.worldsSkipped > 0 ? ` (${saveSummary.worldsSkipped} já existia e foi pulado)` : ''}.`}
            </li>
            <li>Cards importados: {saveSummary.cardsImported}</li>
            <li>Tipos importados: {saveSummary.typesImported}</li>
            <li>Pastas importadas: {saveSummary.foldersImported}</li>
            <li>Tags importadas: {saveSummary.tagsImported}</li>
            <li>Mídias importadas: {saveSummary.mediaImported}</li>
          </ul>
          <p className="mt-2 text-xs text-muted">Backup de segurança feito antes da importação: {saveSummary.checkpoint}</p>
        </div>
      )}

      <div className="flex flex-col gap-3 rounded-xl border border-line bg-panel p-4">
        <h3 className="font-medium">Importar do Atlas antigo — backup JSON da v1</h3>
        <p className="text-sm text-muted">
          No Atlas antigo: faça o backup (exportar) e salve o arquivo .json. Depois escolha o arquivo aqui.
          Os mundos que já existem na v2 não são apagados — mundos com o mesmo nome/id são pulados. Antes de
          importar, o Atlas faz um backup automático de segurança.
        </p>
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
            {busy === 'json' ? 'Importando…' : 'Escolher backup .json da v1'}
          </button>
        </div>
      </div>

      <div className="flex flex-col gap-3 rounded-xl border border-line bg-panel p-4">
        <h3 className="font-medium">Importar do Atlas antigo — banco de dados atlas.db da v1</h3>
        <p className="text-sm text-muted">
          Se você ainda tem o arquivo atlas.db do Atlas antigo (na pasta de dados do app), escolha ele aqui. As
          imagens dos cards são copiadas junto quando a pasta de mídia está ao lado do banco.
        </p>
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
            {busy === 'db' ? 'Importando…' : 'Escolher atlas.db da v1'}
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-danger bg-raised p-4">
          <p className="font-medium text-danger">Não foi possível importar ou exportar</p>
          <p className="text-sm">{error}</p>
        </div>
      )}

      {summary && (
        <div className="rounded-xl border border-line bg-panel p-4">
          <h3 className="font-medium">Importação concluída</h3>
          <ul className="mt-2 list-disc pl-5 text-sm">
            <li>
              Mundos importados: {summary.worldsImported}
              {summary.worldsSkipped > 0 && ` (${summary.worldsSkipped} já existiam e foram pulados)`}
            </li>
            <li>Cards importados: {summary.cardsImported}</li>
            <li>Tipos importados: {summary.typesImported}</li>
            <li>Pastas importadas: {summary.foldersImported}</li>
            <li>Tags importadas: {summary.tagsImported}</li>
            <li>Mídias importadas: {summary.mediaImported}</li>
            {summary.ignoredTables.length > 0 && (
              <li>Partes da v1 que a v2 ainda não tem e foram ignoradas: {summary.ignoredTables.join(', ')}</li>
            )}
            {summary.skippedMedia.length > 0 && (
              <li>
                Arquivos de mídia ignorados ({summary.skippedMedia.length}) — a importação seguiu sem eles:
                <ul className="mt-1 list-disc pl-5">
                  {summary.skippedMedia.map((s) => (
                    <li key={s.path}>
                      {s.path} — {s.reason}
                    </li>
                  ))}
                </ul>
              </li>
            )}
          </ul>
          <p className="mt-2 text-xs text-muted">Backup de segurança feito antes da importação: {summary.checkpoint}</p>
        </div>
      )}
    </div>
  )
}
