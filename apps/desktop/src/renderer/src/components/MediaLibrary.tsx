import { useEffect, useMemo, useRef, useState } from 'react'
import type { MediaItem } from '@atlas/core'
import { safeCall } from '../lib/safeApi'
import { formatMediaSize, isPdfMedia, isVideoMedia, mediaKind, mediaUrl, thumbUrl } from '../lib/media'
import { ImportByLink } from './ImportByLink'
import { useT } from '../store/locale'
import { useWorkspace } from '../store/workspace'
import { useUi } from '../store/ui'
import { VirtualGrid } from './VirtualList'

const ACCEPT = 'image/png,image/jpeg,image/gif,image/webp,image/avif,video/mp4,video/webm,video/quicktime,video/x-m4v'

type TypeFilter = 'all' | 'image' | 'gif' | 'video' | 'pdf'

const TYPE_FILTERS: TypeFilter[] = ['all', 'image', 'gif', 'video', 'pdf']

/**
 * Biblioteca de mídia (0.2.2, ampliada na 0.2.3): as imagens, gifs e vídeos
 * já enviados para o mundo ativo.
 *
 * - Grade com 5 colunas (antes eram 10 miniaturas esticadas por linha).
 * - Filtro por tipo: Todos / Imagens / GIF / Vídeo.
 * - Pastas: dá para criar pastas e mover as mídias para dentro delas —
 *   imagens que já foram usadas (capa de card ou de mundo) também podem
 *   ir para uma pasta. Filtrar por pasta: Todas / Sem pasta / uma pasta.
 * - Dá para enviar novos, reutilizar um como capa de card e excluir os
 *   que não estão em uso (a exclusão falha, com aviso, se a mídia for
 *   capa de um mundo ou de um card).
 *
 * Em modo `pick`, clicar numa mídia escolhe ela (para a capa do card) em
 * vez de só mostrar os detalhes.
 */
export function MediaLibrary({
  onPick,
  pickable,
  currentId,
}: {
  onPick?: (item: MediaItem) => void
  /** No modo escolher (0.6.35), só mostra o que pode virar capa aqui. */
  pickable?: (item: MediaItem) => boolean
  /** Imagem já escolhida, destacada na grade. */
  currentId?: string | null
}) {
  const t = useT()
  const { media, mediaFolders, loadMedia, loadMediaFolders, createMediaFolder, moveMediaItem, removeMediaItem, renameMediaItem, activeWorldId } = useWorkspace()
  const [uploading, setUploading] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all')
  const [folderFilter, setFolderFilter] = useState<string | null>(null)
  // Busca por nome (0.6.2): no modal de escolher capa, achar a imagem
  // pelo nome sem rolar a grade inteira.
  const [nameQuery, setNameQuery] = useState('')
  const [newFolderName, setNewFolderName] = useState('')
  const [moveFor, setMoveFor] = useState<string | null>(null)
  // Renomear (0.4.2): qual item está com o campo de nome aberto e o rascunho.
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameDraft, setRenameDraft] = useState('')
  const submitRename = async (id: string) => {
    const name = renameDraft.trim()
    if (!name) return
    await renameMediaItem(id, name)
    setRenamingId(null)
  }
  const fileRef = useRef<HTMLInputElement>(null)
  // A Biblioteca recarrega a lista do mundo ao abrir (0.4.2): a mídia pode
  // ter entrado por outro lugar no meio da sessão (ex.: PDF importado na
  // seção Fichas) e a lista do store ficaria desatualizada.
  useEffect(() => {
    if (activeWorldId) void loadMedia(activeWorldId)
  }, [activeWorldId, loadMedia])
  // Mídia selecionada (0.2.5): clicar numa mídia mostra a prévia dela no
  // painel do canto inferior esquerdo; clicar de novo desmarca.
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const selected = media.find((m) => m.id === selectedId) ?? null
  const selectedFolder = selected ? mediaFolders.find((f) => f.id === selected.folderId) : undefined
  // A prévia rola para dentro da vista quando é selecionada (0.2.6).
  const previewRef = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    if (selectedId) previewRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [selectedId])

  const upload = async (file: File) => {
    if (!activeWorldId) return
    setUploading(true)
    try {
      const path = window.atlas.media.getPathForFile(file)
      const item = await safeCall(t('media.importError'), () =>
        window.atlas.media.store({ worldId: activeWorldId, filePath: path }),
      )
      useWorkspace.getState().addMediaItem(item)
      await loadMedia(activeWorldId)
      useUi.getState().showToast(t('media.importedToast', { name: item.name }))
    } catch {
      // O safeCall já mostrou o toast de erro.
    } finally {
      setUploading(false)
    }
  }

  const shownMedia = useMemo(() => (pickable ? media.filter(pickable) : media), [media, pickable])
  const countsByFolder = useMemo(() => {
    const map = new Map<string | null, number>()
    for (const m of shownMedia) map.set(m.folderId ?? null, (map.get(m.folderId ?? null) ?? 0) + 1)
    return map
  }, [shownMedia])

  const visible = useMemo(() => {
    let list = shownMedia
    if (folderFilter === '') list = list.filter((m) => !m.folderId)
    else if (folderFilter) list = list.filter((m) => m.folderId === folderFilter)
    if (typeFilter !== 'all') list = list.filter((m) => (typeFilter === 'pdf' ? isPdfMedia(m) : !isPdfMedia(m) && mediaKind(m) === typeFilter))
    const q = nameQuery.trim().toLowerCase()
    if (q) list = list.filter((m) => m.name.toLowerCase().includes(q))
    return list
  }, [shownMedia, folderFilter, typeFilter, nameQuery])

  const submitNewFolder = async () => {
    if (!newFolderName.trim() || !activeWorldId) return
    await createMediaFolder(newFolderName.trim())
    setNewFolderName('')
    await loadMediaFolders(activeWorldId)
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-serif text-2xl">{t('media.title')}</h2>
        <span className="text-sm text-muted">
          {t(shownMedia.length === 1 ? 'media.files.one' : 'media.files.other', { shown: visible.length, total: shownMedia.length })}
        </span>
        <span className="flex-1" />
        <input
          ref={fileRef}
          type="file"
          accept={ACCEPT}
          className="hidden"
          aria-label={t('media.uploadAria')}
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
          {uploading ? t('media.uploading') : t('media.upload')}
        </button>
      </div>
      <p className="text-sm text-muted">
        {t('media.intro')} {onPick ? t('media.introPick') : t('media.introPreview')}
      </p>
      <ImportByLink
        worldId={activeWorldId}
        onImported={(item) => {
          useWorkspace.getState().addMediaItem(item)
          if (activeWorldId) void loadMedia(activeWorldId)
        }}
      />

      {/* Filtro por tipo + busca por nome */}
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t('media.filterByType')}>
        {TYPE_FILTERS.filter((f) => !pickable || f !== 'pdf').map((f) => (
          <button
            key={f}
            className={`rounded-full px-3 py-1.5 text-sm ${typeFilter === f ? 'bg-accent text-accent-ink' : 'bg-raised'}`}
            onClick={() => setTypeFilter(f)}
          >
            {t(`media.filter.${f}`)}
          </button>
        ))}
        <input
          className="min-w-40 flex-1 rounded bg-panel px-3 py-1.5 text-sm outline-none sm:max-w-xs"
          value={nameQuery}
          onChange={(e) => setNameQuery(e.target.value)}
          placeholder={t('media.searchPlaceholder')}
          aria-label={t('media.searchAria')}
        />
      </div>

      <div className="flex min-h-0 flex-1 gap-4">
        {/* Pastas da biblioteca + prévia da mídia selecionada (0.2.5):
            a coluna da esquerda é mais larga (w-72) e tem dois blocos: as
            pastas em cima e, embaixo, a prévia da mídia clicada — antes
            esse espaço embaixo ficava vazio.
            (0.2.6) A coluna rola por conta própria (`overflow-y-auto`): em
            janelas baixas a prévia (~260px) não cabe na altura da linha
            junto com as pastas e era cortada no fim da tela — agora a
            coluna rola e a prévia rola para dentro da vista ao clicar.
            (0.3.2) As pastas NÃO crescem mais (`flex-1` removido): com
            poucas pastas o bloco ficava com um espaço vazio enorme em cima
            da prévia, e a imagem da prévia (h-40) acabava menor que a da
            grade. Agora as pastas têm só a altura do conteúdo (com rolagem
            própria se passar de max-h-64) e a prévia cresce (`flex-1`) para
            ocupar todo o resto da coluna. */}
        <aside className="flex min-h-0 w-72 shrink-0 flex-col gap-1 overflow-y-auto" aria-label={t('media.folders')}>
          <div className="flex max-h-64 shrink-0 flex-col gap-1 overflow-auto">
          <button
            className={`rounded px-3 py-2 text-left text-sm ${folderFilter === null ? 'bg-raised font-medium' : 'hover:bg-raised'}`}
            onClick={() => setFolderFilter(null)}
          >
            {t('media.allFolders', { count: shownMedia.length })}
          </button>
          <button
            className={`rounded px-3 py-2 text-left text-sm ${folderFilter === '' ? 'bg-raised font-medium' : 'hover:bg-raised'}`}
            onClick={() => setFolderFilter('')}
          >
            {t('media.noFolderCount', { count: countsByFolder.get(null) ?? 0 })}
          </button>
          {mediaFolders.map((f) => (
            <button
              key={f.id}
              className={`rounded px-3 py-2 text-left text-sm ${folderFilter === f.id ? 'bg-raised font-medium' : 'hover:bg-raised'}`}
              onClick={() => setFolderFilter(f.id)}
            >
              {f.name} · {countsByFolder.get(f.id) ?? 0}
            </button>
          ))}
          <div className="mt-2 flex gap-1">
            <input
              className="min-w-0 flex-1 rounded bg-panel px-2 py-1.5 text-sm outline-none"
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              placeholder={t('media.newFolderPlaceholder')}
              aria-label={t('media.newFolderAria')}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void submitNewFolder()
              }}
            />
            <button className="shrink-0 rounded bg-accent px-2 py-1.5 text-sm text-accent-ink" onClick={() => void submitNewFolder()}>
              +
            </button>
          </div>
          <p className="mt-2 text-xs text-muted">{t('media.moveHint')}</p>
          </div>

          {/* Prévia da mídia selecionada, no canto inferior esquerdo: imagem
              maior, nome, tipo, tamanho, pasta e botões. Só no modo normal —
              ao escolher capa (onPick), o clique já usa a mídia direto.
              (0.3.2) A prévia cresce para ocupar todo o espaço vertical que
              sobra na coluna (`flex-1` + `min-h-0`): a imagem preenche essa
              área com `object-contain` (sem cortar e sem distorcer) e fica
              maior que as miniaturas da grade; nome, tamanho e botões ficam
              embaixo, sem encolher. Não há mais espaço vazio em cima dela. */}
          {selected && !onPick && (
            <div
              ref={previewRef}
              className="mt-2 flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-accent bg-panel"
              aria-label={t('media.previewOf', { name: selected.name })}
            >
              <span className="relative block min-h-0 w-full flex-1 overflow-hidden bg-raised">
                {isPdfMedia(selected) ? (
                  <span className="absolute inset-0 flex flex-col items-center justify-center gap-1 p-4 text-center text-muted">
                    <svg width="56" height="56" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                      <path d="M6 2h9l5 5v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Z" />
                      <path d="M14 2v6h6" />
                      <path d="M8 13h8M8 17h5" />
                    </svg>
                    <span className="text-sm">{t('media.pdfSheetHint')}</span>
                  </span>
                ) : isVideoMedia(selected) ? (
                  <video src={mediaUrl(selected.filePath)} className="absolute inset-0 h-full w-full object-contain" preload="metadata" muted controls />
                ) : (
                  <img src={mediaUrl(selected.filePath)} alt={selected.name} className="absolute inset-0 h-full w-full object-contain" />
                )}
                <span className="absolute left-2 top-2 rounded bg-black/60 px-2 py-0.5 text-xs text-white">
                  {isPdfMedia(selected) ? t('media.kind.pdf') : mediaKind(selected) === 'video' ? t('media.kind.video') : mediaKind(selected) === 'gif' ? t('media.kind.gif') : t('media.kind.image')}
                </span>
              </span>
              <span className="block shrink-0 p-3">
                <span className="block break-words text-sm font-medium leading-tight">{selected.name}</span>
                <span className="mt-0.5 block text-xs text-muted">
                  {formatMediaSize(selected.size)}
                  {selectedFolder ? ` · ${selectedFolder.name}` : ` · ${t('media.noFolder')}`}
                </span>
                {/* Renomear (0.4.2): mesmo editor da grade, na prévia. */}
                {renamingId === selected.id ? (
                  <span className="mt-2 flex gap-1">
                    <input
                      className="min-w-0 flex-1 rounded bg-raised px-2 py-1.5 text-xs outline-none"
                      value={renameDraft}
                      autoFocus
                      aria-label={t('media.newName', { name: selected.name })}
                      onChange={(e) => setRenameDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void submitRename(selected.id)
                        if (e.key === 'Escape') setRenamingId(null)
                      }}
                    />
                    <button className="shrink-0 rounded bg-accent px-2 py-1.5 text-xs text-accent-ink" onClick={() => void submitRename(selected.id)}>
                      {t('common.save')}
                    </button>
                    <button className="shrink-0 rounded border border-line px-2 py-1.5 text-xs" onClick={() => setRenamingId(null)}>
                      ×
                    </button>
                  </span>
                ) : (
                  <button
                    className="mt-2 rounded border border-line px-2 py-1.5 text-xs text-muted hover:text-ink"
                    onClick={() => {
                      setRenamingId(selected.id)
                      setRenameDraft(selected.name)
                    }}
                  >
                    {t('media.rename')}
                  </button>
                )}
                <span className="mt-2 flex flex-wrap items-center gap-1">
                  <select
                    className="min-w-0 flex-1 rounded bg-raised px-2 py-1.5 text-xs outline-none"
                    value={selected.folderId ?? ''}
                    aria-label={t('media.folderOf', { name: selected.name })}
                    onChange={(e) => void moveMediaItem(selected.id, e.target.value === '' ? null : e.target.value)}
                  >
                    <option value="">{t('media.noFolder')}</option>
                    {mediaFolders.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                  {confirmDelete === selected.id ? (
                    <>
                      <button
                        className="rounded bg-danger px-2 py-1.5 text-xs text-white"
                        onClick={() => {
                          setConfirmDelete(null)
                          setSelectedId(null)
                          void removeMediaItem(selected.id).catch(() => undefined)
                        }}
                      >
                        {t('media.deleteAnyway')}
                      </button>
                      <button className="rounded border border-line px-2 py-1.5 text-xs" onClick={() => setConfirmDelete(null)}>
                        {t('common.cancel')}
                      </button>
                    </>
                  ) : (
                    <button
                      className="rounded border border-line px-2 py-1.5 text-xs text-muted hover:text-danger"
                      onClick={() => setConfirmDelete(selected.id)}
                    >
                      {t('common.delete')}
                    </button>
                  )}
                </span>
              </span>
            </div>
          )}
        </aside>

        {visible.length === 0 ? (
          <p className="flex-1 py-8 text-center text-sm text-muted">
            {shownMedia.length === 0 ? t('media.empty') : t('media.emptyFilter')}
          </p>
        ) : (
          <VirtualGrid
            items={visible}
            getKey={(item) => item.id}
            fixedColumns={5}
            estimateRowHeight={290}
            gap={12}
            className="pr-1"
            dataVirtualList="media"
            resetKey={`${folderFilter}|${typeFilter}|${nameQuery}`}
            renderItem={(item) => {
              const video = isVideoMedia(item)
              const kind = mediaKind(item)
              const folder = mediaFolders.find((f) => f.id === item.folderId)
              return (
                <div
                  className={`overflow-hidden rounded-xl border bg-panel ${selectedId === item.id || currentId === item.id ? 'border-accent ring-2 ring-accent' : 'border-line'}`}
                >
                  <button
                    className="block w-full text-left"
                    title={onPick ? t('media.useAsCover', { name: item.name }) : item.name}
                    aria-pressed={selectedId === item.id || currentId === item.id}
                    onClick={() => {
                      if (onPick) onPick(item)
                      else setSelectedId((cur) => (cur === item.id ? null : item.id))
                    }}
                  >
                    {/* Altura FIXA (h-44) em vez de aspect-ratio (0.2.4): com
                        85 itens a grade rolava e as linhas colapsavam para
                        ~12px — as miniaturas 4:3 se sobrepunham e só uma
                        tira de ~25px de cada imagem aparecia. Altura fixa
                        + auto-rows-max deixa a altura da linha definida,
                        e a imagem preenche o quadro em posição absoluta. */}
                    <span className="relative block h-44 w-full overflow-hidden bg-raised">
                      {isPdfMedia(item) ? (
                        <span className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-muted">
                          <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                            <path d="M6 2h9l5 5v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Z" />
                            <path d="M14 2v6h6" />
                            <path d="M8 13h8M8 17h5" />
                          </svg>
                          <span className="text-xs">{t('media.pdfSheet')}</span>
                        </span>
                      ) : video ? (
                        <video src={mediaUrl(item.filePath)} className="absolute inset-0 h-full w-full object-cover" preload="metadata" muted />
                      ) : (
                        <img src={thumbUrl(item.filePath, 512)} alt={item.name} className="absolute inset-0 h-full w-full object-cover" loading="lazy" />
                      )}
                      <span className="absolute left-2 top-2 rounded bg-black/60 px-2 py-0.5 text-xs text-white">
                        {isPdfMedia(item) ? t('media.kind.pdf') : kind === 'video' ? t('media.kind.video') : kind === 'gif' ? t('media.kind.gif') : t('media.kind.image')}
                      </span>
                    </span>
                    <span className="block px-3 pt-2 text-sm font-medium leading-tight">
                      <span className="block truncate">{item.name}</span>
                      <span className="mt-0.5 block text-xs text-muted">
                        {formatMediaSize(item.size)}
                        {folder ? ` · ${folder.name}` : ''}
                      </span>
                    </span>
                  </button>
                  <span className="flex flex-wrap gap-1 px-3 pb-3 pt-1">
                    {/* Renomear (0.4.2): muda só o nome exibido — o arquivo
                        continua com o nome interno por hash. */}
                    {renamingId === item.id ? (
                      <span className="flex w-full gap-1">
                        <input
                          className="min-w-0 flex-1 rounded bg-raised px-2 py-1 text-xs outline-none"
                          value={renameDraft}
                          autoFocus
                          aria-label={t('media.newName', { name: item.name })}
                          onChange={(e) => setRenameDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') void submitRename(item.id)
                            if (e.key === 'Escape') setRenamingId(null)
                          }}
                        />
                        <button className="shrink-0 rounded bg-accent px-2 py-1 text-xs text-accent-ink" onClick={() => void submitRename(item.id)}>
                          {t('common.save')}
                        </button>
                        <button className="shrink-0 rounded border border-line px-2 py-1 text-xs" onClick={() => setRenamingId(null)}>
                          ×
                        </button>
                      </span>
                    ) : (
                      <>
                        <button
                          className="rounded border border-line px-2 py-1 text-xs text-muted hover:text-ink"
                          onClick={() => {
                            setRenamingId(item.id)
                            setRenameDraft(item.name)
                          }}
                        >
                          {t('media.rename')}
                        </button>
                        {moveFor === item.id ? (
                      <span className="flex w-full gap-1">
                        <select
                          className="min-w-0 flex-1 rounded bg-raised px-2 py-1 text-xs outline-none"
                          value={item.folderId ?? ''}
                          aria-label={t('media.folderOf', { name: item.name })}
                          onChange={async (e) => {
                            setMoveFor(null)
                            await moveMediaItem(item.id, e.target.value === '' ? null : e.target.value)
                          }}
                        >
                          <option value="">{t('media.noFolder')}</option>
                          {mediaFolders.map((f) => (
                            <option key={f.id} value={f.id}>
                              {f.name}
                            </option>
                          ))}
                        </select>
                        <button className="rounded border border-line px-2 py-1 text-xs" onClick={() => setMoveFor(null)}>
                          ×
                        </button>
                      </span>
                    ) : (
                      <button className="rounded border border-line px-2 py-1 text-xs text-muted hover:text-ink" onClick={() => setMoveFor(item.id)}>
                        {t('media.move')}
                      </button>
                    )}
                    {confirmDelete === item.id ? (
                      <span className="flex gap-1">
                        <button
                          className="rounded bg-danger px-2 py-1 text-xs text-white"
                          onClick={() => {
                            setConfirmDelete(null)
                            void removeMediaItem(item.id).catch(() => undefined)
                          }}
                        >
                          {t('media.deleteAnyway')}
                        </button>
                        <button className="rounded border border-line px-2 py-1 text-xs" onClick={() => setConfirmDelete(null)}>
                          {t('common.cancel')}
                        </button>
                      </span>
                    ) : (
                      <button
                        className="rounded border border-line px-2 py-1 text-xs text-muted hover:text-danger"
                        onClick={() => setConfirmDelete(item.id)}
                      >
                        {t('common.delete')}
                      </button>
                    )}
                      </>
                    )}
                  </span>
                </div>
              )
            }}
          />
        )}
      </div>
    </div>
  )
}
