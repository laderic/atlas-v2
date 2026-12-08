import { useRef, useState } from 'react'
import type { MediaItem } from '@atlas/core'
import { safeCall } from '../lib/safeApi'
import { formatMediaSize, isVideoMedia, mediaUrl } from '../lib/media'
import { useWorkspace } from '../store/workspace'
import { useUi } from '../store/ui'

const ACCEPT = 'image/png,image/jpeg,image/gif,image/webp,image/avif,video/mp4,video/webm,video/quicktime,video/x-m4v'

/**
 * Biblioteca de mídia (0.2.2): as imagens, gifs e vídeos já enviados para o
 * mundo ativo. Dá para enviar novos, reutilizar um como capa de card e
 * excluir os que não estão em uso (a exclusão falha, com aviso, se a mídia
 * for capa de um mundo ou de um card).
 *
 * Em modo `pick`, clicar numa mídia escolhe ela (para a capa do card) em
 * vez de só mostrar os detalhes.
 */
export function MediaLibrary({ onPick }: { onPick?: (item: MediaItem) => void }) {
  const { media, loadMedia, removeMediaItem, activeWorldId } = useWorkspace()
  const [uploading, setUploading] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const upload = async (file: File) => {
    if (!activeWorldId) return
    setUploading(true)
    try {
      const path = window.atlas.media.getPathForFile(file)
      const item = await safeCall('Não foi possível importar a mídia', () =>
        window.atlas.media.store({ worldId: activeWorldId, filePath: path }),
      )
      useWorkspace.getState().addMediaItem(item)
      await loadMedia(activeWorldId)
      useUi.getState().showToast(`"${item.name}" importada para a biblioteca`)
    } catch {
      // O safeCall já mostrou o toast de erro.
    } finally {
      setUploading(false)
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-serif text-2xl">Biblioteca de mídia</h2>
        <span className="text-sm text-muted">
          {media.length} {media.length === 1 ? 'arquivo' : 'arquivos'}
        </span>
        <span className="flex-1" />
        <input
          ref={fileRef}
          type="file"
          accept={ACCEPT}
          className="hidden"
          aria-label="Enviar imagem ou vídeo"
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) void upload(file)
            e.target.value = ''
          }}
        />
        <button
          className="rounded bg-accent px-4 py-2 text-sm font-medium text-accent-ink disabled:opacity-50"
          disabled={uploading || !activeWorldId}
          onClick={() => fileRef.current?.click()}
        >
          {uploading ? 'Enviando…' : '+ Enviar imagem ou vídeo'}
        </button>
      </div>
      <p className="text-sm text-muted">
        Imagens, gifs e vídeos (até 20 MB cada). Arquivos iguais são guardados uma só vez. Clique numa mídia para{' '}
        {onPick ? 'usá-la como capa.' : 'ver o nome e o tamanho — e excluí-la, se não estiver em uso.'}
      </p>
      {media.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted">Nenhuma mídia ainda. Envie a primeira imagem ou vídeo do mundo.</p>
      ) : (
        <ul className="grid min-h-0 flex-1 grid-cols-[repeat(auto-fill,minmax(160px,1fr))] content-start gap-3 overflow-auto pr-1">
          {media.map((item) => {
            const video = isVideoMedia(item)
            return (
              <li key={item.id} className="overflow-hidden rounded-xl border border-line bg-panel">
                <button
                  className="block w-full text-left"
                  title={onPick ? `Usar "${item.name}" como capa` : item.name}
                  onClick={() => onPick?.(item)}
                >
                  <span className="relative block aspect-[4/3] w-full overflow-hidden bg-raised">
                    {video ? (
                      <video src={mediaUrl(item.filePath)} className="h-full w-full object-cover" preload="metadata" muted />
                    ) : (
                      <img src={mediaUrl(item.filePath)} alt={item.name} className="h-full w-full object-cover" loading="lazy" />
                    )}
                    <span className="absolute left-2 top-2 rounded bg-black/60 px-2 py-0.5 text-xs text-white">
                      {video ? 'Vídeo' : 'Imagem'}
                    </span>
                  </span>
                  <span className="block px-3 pt-2 text-sm font-medium leading-tight">
                    <span className="block truncate">{item.name}</span>
                    <span className="mt-0.5 block text-xs text-muted">{formatMediaSize(item.size)}</span>
                  </span>
                </button>
                <span className="block px-3 pb-3 pt-1">
                  {confirmDelete === item.id ? (
                    <span className="flex gap-1">
                      <button
                        className="rounded bg-danger px-2 py-1 text-xs text-white"
                        onClick={() => {
                          setConfirmDelete(null)
                          void removeMediaItem(item.id).catch(() => undefined)
                        }}
                      >
                        Excluir mesmo
                      </button>
                      <button className="rounded border border-line px-2 py-1 text-xs" onClick={() => setConfirmDelete(null)}>
                        Cancelar
                      </button>
                    </span>
                  ) : (
                    <button
                      className="rounded border border-line px-2 py-1 text-xs text-muted hover:text-danger"
                      onClick={() => setConfirmDelete(item.id)}
                    >
                      Excluir
                    </button>
                  )}
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
