import { useEffect, useState } from 'react'
import { safeCall } from '../lib/safeApi'
import { useUi } from '../store/ui'

/**
 * Configurações (Fase 4, 0.5.0): por enquanto, a pasta de dados. O Atlas
 * guarda tudo — banco, mídia e backups — numa pasta só; por padrão ela
 * fica dentro dos dados do app, mas o usuário pode escolher outra, por
 * exemplo dentro do Dropbox ou do Google Drive, e o app migra os dados e
 * reinicia nela. Se a pasta escolhida sumir, o app volta para a padrão e
 * avisa (o aviso aparece aqui e no toast da abertura).
 */

interface DataDirInfo {
  dataDir: string
  isDefault: boolean
  sizeBytes: number
  notice: string | null
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`
  return `${bytes} B`
}

export function SettingsView() {
  const [info, setInfo] = useState<DataDirInfo | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)

  const load = async () => {
    setLoading(true)
    try {
      const data = await safeCall('Não foi possível carregar as configurações', () => window.atlas.dataDir.get())
      setInfo(data)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  const choose = async () => {
    if (busy) return
    setBusy(true)
    try {
      const result = await safeCall('Não foi possível trocar a pasta de dados', () => window.atlas.dataDir.choose())
      if (result.cancelled) return
      if (result.error) {
        useUi.getState().showToast(result.error)
        return
      }
      useUi.getState().showToast(`Dados migrados (${result.filesCopied ?? 0} arquivos) — reiniciando o app na nova pasta…`)
    } finally {
      setBusy(false)
    }
  }

  const reset = async () => {
    if (busy) return
    setBusy(true)
    try {
      const result = await safeCall('Não foi possível voltar para a pasta padrão', () => window.atlas.dataDir.reset())
      if (result.cancelled) return
      if (result.error) {
        useUi.getState().showToast(result.error)
        return
      }
      useUi.getState().showToast(`Dados migrados de volta (${result.filesCopied ?? 0} arquivos) — reiniciando o app…`)
    } finally {
      setBusy(false)
    }
  }

  if (loading || !info) {
    return <p className="text-muted">Carregando as configurações…</p>
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-auto">
      <h2 className="font-serif text-2xl">Configurações</h2>

      {info.notice && (
        <div className="rounded-lg border border-line bg-raised p-4" role="alert">
          <p className="font-medium">Atenção à pasta de dados</p>
          <p className="mt-1 text-sm text-muted">{info.notice}</p>
        </div>
      )}

      <section className="flex flex-col gap-3 rounded-xl border border-line bg-panel p-5" aria-label="Pasta de dados">
        <h3 className="font-serif text-lg">Pasta de dados</h3>
        <p className="text-sm text-muted">
          É aqui que ficam o banco de dados, as imagens e os backups automáticos — tudo no seu computador, sem conta e sem servidor.
        </p>
        <div className="rounded-lg bg-raised px-3 py-2">
          <p className="break-all text-sm">{info.dataDir}</p>
          <p className="mt-1 text-xs text-muted">
            {info.isDefault ? 'Pasta padrão do Atlas' : 'Pasta escolhida por você'} · {formatBytes(info.sizeBytes)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="rounded bg-accent px-4 py-2 text-sm font-medium text-accent-ink disabled:opacity-50" onClick={() => void choose()} disabled={busy}>
            Escolher pasta de dados…
          </button>
          {!info.isDefault && (
            <button className="rounded border border-line px-4 py-2 text-sm disabled:opacity-50" onClick={() => void reset()} disabled={busy}>
              Voltar para a pasta padrão
            </button>
          )}
        </div>
        <p className="text-sm text-muted">
          Ao trocar, o Atlas faz um backup de segurança, copia tudo para a nova pasta e reinicia nela. A pasta antiga fica intacta como reserva. Para
          sincronizar entre computadores, escolha uma pasta dentro do Dropbox ou do Google Drive — o banco usa WAL, que aguenta a sincronização, mas
          se a nuvem travar o arquivo no meio de uma escrita o app pode falhar ao abrir: nesse caso, pause a sincronização e reabra o Atlas.
        </p>
      </section>

      <section className="flex flex-col gap-3 rounded-xl border border-line bg-panel p-5" aria-label="Exportações">
        <h3 className="font-serif text-lg">Exportações</h3>
        <ul className="flex flex-col gap-2 text-sm text-muted">
          <li>
            <span className="font-medium text-ink">Livro em PDF ou EPUB</span> — na tela Escrever livros, escolha o livro e use “Exportar PDF” ou “Exportar EPUB”.
          </li>
          <li>
            <span className="font-medium text-ink">Wiki em PDF (bíblia do mundo)</span> — na tela Wiki, use “Exportar wiki em PDF”.
          </li>
          <li>
            <span className="font-medium text-ink">Mapa em PNG</span> — na tela Mapas, use “Exportar PNG”.
          </li>
          <li>
            <span className="font-medium text-ink">Save de um mundo (.zip)</span> — na tela Importar/Exportar, use “Exportar save de um mundo”.
          </li>
        </ul>
      </section>
    </div>
  )
}
