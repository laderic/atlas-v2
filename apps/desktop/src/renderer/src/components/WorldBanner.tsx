import { useEffect, useRef, useState } from 'react'
import type { World } from '@atlas/core'
import { safeCall } from '../lib/safeApi'
import { mediaUrl } from '../lib/media'
import { useT } from '../store/locale'
import { useWorkspace } from '../store/workspace'
import { usePlayerMode } from '../store/player'
import { MediaPickerModal } from './MediaPickerModal'

/**
 * Banner da home do mundo (direção Campfire): imagem de capa quando há uma,
 * gradiente do tema quando não há. Trocar a capa importa a imagem para a
 * mídia do mundo (dedup por hash) e grava como `coverMediaId`.
 */
export function WorldBanner({ world }: { world: World }) {
  const t = useT()
  const readOnly = usePlayerMode()
  const updateWorld = useWorkspace((s) => s.updateWorld)
  const [coverUrl, setCoverUrl] = useState<string | null>(null)
  const [showLibrary, setShowLibrary] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let alive = true
    if (!world.coverMediaId) {
      setCoverUrl(null)
      return
    }
    safeCall(t('home.banner.loadError'), () => window.atlas.media.get(world.coverMediaId!))
      .then((item) => {
        if (alive) setCoverUrl(item ? mediaUrl(item.filePath) : null)
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [world.coverMediaId])

  const onPickCover = async (file: File) => {
    const path = window.atlas.media.getPathForFile(file)
    const item = await safeCall(t('home.banner.importError'), () =>
      window.atlas.media.store({ worldId: world.id, filePath: path }),
    )
    await updateWorld(world.id, { coverMediaId: item.id })
  }

  return (
    <div className="relative overflow-hidden rounded-xl border border-line">
      {coverUrl ? (
        <img src={coverUrl} alt="" className="h-44 w-full object-cover" />
      ) : (
        <div className="h-44 w-full bg-gradient-to-br from-raised via-panel to-bg" aria-hidden />
      )}
      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent p-5 pt-10">
        <h2 className="font-serif text-3xl text-white drop-shadow">{world.name}</h2>
        {world.description && <p className="mt-1 max-w-2xl text-sm text-white/85">{world.description}</p>}
      </div>
      {!readOnly && (<div className="absolute right-3 top-3 flex gap-2">
        <input
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg,image/gif,image/webp,image/avif"
          className="hidden"
          aria-label={t('home.banner.coverAria')}
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) void onPickCover(file)
            e.target.value = ''
          }}
        />
        <button
          className="rounded bg-black/50 px-3 py-1.5 text-sm text-white backdrop-blur hover:bg-black/70"
          onClick={() => fileRef.current?.click()}
        >
          {coverUrl ? t('home.banner.changeCover') : t('home.banner.addCover')}
        </button>
        <button
          className="rounded bg-black/50 px-3 py-1.5 text-sm text-white backdrop-blur hover:bg-black/70"
          onClick={() => setShowLibrary(true)}
        >
          {t('home.banner.chooseFromLibrary')}
        </button>
        {coverUrl && (
          <button
            className="rounded bg-black/50 px-3 py-1.5 text-sm text-white backdrop-blur hover:bg-black/70"
            onClick={() => void updateWorld(world.id, { coverMediaId: null })}
          >
            {t('home.banner.removeCover')}
          </button>
        )}
      </div>)}
      {showLibrary && (
        <MediaPickerModal
          title={t('home.banner.libraryTitle')}
          currentId={world.coverMediaId}
          noneLabel={world.coverMediaId ? t('home.banner.removeCover') : undefined}
          onPick={(item) => {
            setShowLibrary(false)
            void updateWorld(world.id, { coverMediaId: item ? item.id : null })
          }}
          onClose={() => setShowLibrary(false)}
        />
      )}
    </div>
  )
}
