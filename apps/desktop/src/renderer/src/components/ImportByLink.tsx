import { useState } from 'react'
import type { MediaItem } from '@atlas/core'
import { safeCall } from '../lib/safeApi'
import { useT } from '../store/locale'
import { useUi } from '../store/ui'

/**
 * Importar mídia por link (0.2.4): o usuário cola a URL de uma imagem,
 * GIF ou vídeo, o app baixa e salva LOCALMENTE na biblioteca — se o link
 * quebrar depois, a mídia continua lá. Erros (link inválido, falha ao
 * baixar, não é mídia, acima de 20 MB) viram toast com mensagem clara.
 */
export function ImportByLink({ worldId, onImported }: { worldId: string | null; onImported: (item: MediaItem) => void }) {
  const t = useT()
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    if (!url.trim() || !worldId || busy) return
    setBusy(true)
    try {
      const item = await safeCall(t('importlink.importError'), () =>
        window.atlas.media.importUrl({ worldId, url: url.trim() }),
      )
      onImported(item)
      setUrl('')
      useUi.getState().showToast(t('importlink.importedToast', { name: item.name }))
    } catch {
      // O safeCall já mostrou o toast de erro.
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-wrap gap-2">
      <input
        className="min-w-32 flex-1 rounded bg-panel px-3 py-2 text-sm outline-none"
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        placeholder={t('importlink.placeholder')}
        aria-label={t('importlink.aria')}
        onKeyDown={(e) => {
          if (e.key === 'Enter') void submit()
        }}
      />
      <button
        className="shrink-0 rounded bg-raised px-3 py-2 text-sm disabled:opacity-50"
        disabled={busy || !url.trim() || !worldId}
        onClick={() => void submit()}
      >
        {busy ? t('importlink.downloading') : t('importlink.import')}
      </button>
    </div>
  )
}
