import { useRef, useState } from 'react'
import type { ImportV1Summary } from '@atlas/core'
import { useUi } from '../store/ui'
import { useWorkspace } from '../store/workspace'

/**
 * Tela "Importar do Atlas antigo" (0.2.3, pedido 2): importa mundos do Atlas
 * v1 para a v2, sem apagar os mundos que já existem aqui. Aceita:
 * (a) arquivo de backup JSON da v1 (o exportar da v1); e
 * (b) o banco atlas.db da v1 (o arquivo de dados do Atlas antigo).
 * Antes de importar, o app faz um backup automático de segurança — o
 * caminho do checkpoint aparece no resumo.
 */
export function Import() {
  const load = useWorkspace((s) => s.load)
  const showToast = useUi((s) => s.showToast)
  const [busy, setBusy] = useState<'json' | 'db' | null>(null)
  const [summary, setSummary] = useState<ImportV1Summary | null>(null)
  const [error, setError] = useState<string | null>(null)
  const jsonInput = useRef<HTMLInputElement>(null)
  const dbInput = useRef<HTMLInputElement>(null)

  const runImport = async (kind: 'json' | 'db', file: File) => {
    setBusy(kind)
    setError(null)
    setSummary(null)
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

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h2 className="font-serif text-2xl">Importar do Atlas antigo</h2>
        <p className="text-sm text-muted">
          Traga seus mundos da versão 1 do Atlas para cá. Os mundos que já existem na v2 não são apagados — mundos
          com o mesmo nome/id são pulados. Antes de importar, o Atlas faz um backup automático de segurança.
        </p>
      </div>

      <div className="flex flex-col gap-3 rounded-xl border border-line bg-panel p-4">
        <h3 className="font-medium">1. Backup JSON da v1</h3>
        <p className="text-sm text-muted">
          No Atlas antigo: faça o backup (exportar) e salve o arquivo .json. Depois escolha o arquivo aqui.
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
        <h3 className="font-medium">2. Banco de dados atlas.db da v1</h3>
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
          <p className="font-medium text-danger">Não foi possível importar</p>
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
          </ul>
          <p className="mt-2 text-xs text-muted">Backup de segurança feito antes da importação: {summary.checkpoint}</p>
        </div>
      )}
    </div>
  )
}
