import { useCallback, useEffect, useMemo, useState } from 'react'
import type { WorldDocument } from '@atlas/core'
import { safeCall } from '../lib/safeApi'
import { formatMediaSize, mediaUrl, thumbUrl } from '../lib/media'
import { tNow, useLocale, useT } from '../store/locale'
import { usePlayerMode } from '../store/player'
import { useUi } from '../store/ui'
import { ConfirmDialog } from './ConfirmDialog'
import { PdfViewer } from './PdfViewer'
import { InlineMentionText } from './MentionHover'
import { VirtualGrid, VirtualList } from './VirtualList'

/**
 * Documentos do mundo (0.6.21, pedido do laderic): ferramenta na barra
 * lateral para colocar documentos para consultar — PDF, Word, texto
 * e imagens — sem sair do Atlas.
 *
 * - Adicionar pelo seletor de arquivos (vários de uma vez) ou
 *   arrastando os arquivos para a tela. O mesmo arquivo duas vezes não
 *   duplica (dedup por conteúdo no núcleo).
 * - Dois modos de ver, como nos Cards e nas Tags (0.6.53): **Lista**
 *   enxuta (linhas fininhas com nome, tipo, tamanho e ações) e
 *   **Grade** de cartõezinhos (miniatura da imagem quando houver,
 *   nome, tipo e tamanho). O botão alterna e o app lembra a escolha.
 *   Busca por nome; renomear e apagar (com confirmação) nos dois.
 * - Consultar dentro do app: PDF página a página com zoom (o mesmo
 *   visualizador das fichas), imagem com zoom, texto e Word com o
 *   texto extraído e legível. O botão de abrir no programa do sistema
 *   fica para quem quiser o original.
 */

type DocumentsViewMode = 'list' | 'grid'

function loadMode(): DocumentsViewMode {
  try {
    return window.localStorage.getItem('atlas-documents-view') === 'grid' ? 'grid' : 'list'
  } catch {
    return 'list'
  }
}
export function DocumentsView({ worldId, onOpenCard, onOpenTag }: { worldId: string; onOpenCard: (id: string) => void; onOpenTag: (tag: string) => void }) {
  const t = useT()
  const readOnly = usePlayerMode()
  const locale = useLocale((s) => s.locale)
  const [documents, setDocuments] = useState<WorldDocument[]>([])
  const [loading, setLoading] = useState(true)
  const [adding, setAdding] = useState(false)
  const [query, setQuery] = useState('')
  const [openId, setOpenId] = useState<string | null>(null)
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameDraft, setRenameDraft] = useState('')
  const [confirmDelete, setConfirmDelete] = useState<WorldDocument | null>(null)
  const [dragging, setDragging] = useState(false)
  const [mode, setMode] = useState<DocumentsViewMode>(loadMode)

  const setViewMode = (next: DocumentsViewMode) => {
    setMode(next)
    try {
      window.localStorage.setItem('atlas-documents-view', next)
    } catch {
      // Sem localStorage, o modo só vale nesta sessão.
    }
  }

  // Sem `t` nas dependências: o useT devolve uma função nova a cada
  // render e o efeito abaixo recarregaria a lista sem parar (a tela
  // ficava presa em "Carregando…"). O tNow lê o idioma atual.
  const load = useCallback(async () => {
    try {
      const list = await safeCall(tNow('documents.loadError'), () => window.atlas.documents.list(worldId))
      setDocuments(list)
    } catch {
      // O safeCall já mostrou o toast de erro.
    } finally {
      setLoading(false)
    }
  }, [worldId])

  useEffect(() => {
    setLoading(true)
    setOpenId(null)
    void load()
  }, [load])

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return documents
    return documents.filter((d) => d.name.toLowerCase().includes(q))
  }, [documents, query])

  const open = documents.find((d) => d.id === openId) ?? null

  const addByPick = async () => {
    setAdding(true)
    try {
      const before = new Set(documents.map((d) => d.id))
      const result = await safeCall(t('documents.addError'), () => window.atlas.documents.pick(worldId))
      if (!result.cancelled) {
        const fresh = result.added.filter((d) => !before.has(d.id))
        if (fresh.length === 1) useUi.getState().showToast(t('documents.addedToast', { name: fresh[0].name }))
        else if (fresh.length > 1) useUi.getState().showToast(t('documents.addedManyToast', { count: fresh.length }))
        else if (result.added.length > 0) useUi.getState().showToast(t('documents.alreadyToast', { name: result.added[0].name }))
        await load()
      }
    } catch {
      // O safeCall já mostrou o toast de erro.
    } finally {
      setAdding(false)
    }
  }

  const addFiles = async (files: File[]) => {
    if (files.length === 0) return
    setAdding(true)
    let added = 0
    const known = new Set(documents.map((d) => d.id))
    try {
      for (const file of files) {
        const path = window.atlas.media.getPathForFile(file)
        if (!path) continue
        const doc = await safeCall(t('documents.addError'), () =>
          window.atlas.documents.add({ worldId, filePath: path }),
        )
        if (!known.has(doc.id)) {
          known.add(doc.id)
          added++
        } else useUi.getState().showToast(t('documents.alreadyToast', { name: doc.name }))
      }
      if (added === 1) useUi.getState().showToast(t('documents.addedToast', { name: files[0].name }))
      else if (added > 1) useUi.getState().showToast(t('documents.addedManyToast', { count: added }))
      await load()
    } catch {
      // O safeCall já mostrou o toast de erro; o que entrou, entrou.
      await load()
    } finally {
      setAdding(false)
    }
  }

  const submitRename = async (id: string) => {
    const name = renameDraft.trim()
    if (!name) return
    try {
      const updated = await safeCall(t('documents.addError'), () => window.atlas.documents.rename(id, name))
      setDocuments((list) => list.map((d) => (d.id === id ? updated : d)))
      setRenamingId(null)
    } catch {
      // O safeCall já mostrou o toast de erro.
    }
  }

  const doDelete = async (doc: WorldDocument) => {
    setConfirmDelete(null)
    try {
      await safeCall(t('documents.addError'), () => window.atlas.documents.remove(doc.id))
      if (openId === doc.id) setOpenId(null)
      useUi.getState().showToast(t('documents.deletedToast'))
      await load()
    } catch {
      // O safeCall já mostrou o toast de erro.
    }
  }

  const openExternal = async (doc: WorldDocument) => {
    try {
      await safeCall(t('documents.openExternalError'), () => window.atlas.documents.openExternal(doc.id))
    } catch {
      // O safeCall já mostrou o toast de erro.
    }
  }

  const metaOf = (doc: WorldDocument) =>
    `${t(`documents.kind.${doc.kind}`)} · ${formatMediaSize(doc.size)} · ${t('documents.addedOn', {
      date: new Date(doc.createdAt).toLocaleDateString(locale, { day: '2-digit', month: '2-digit', year: 'numeric' }),
    })}`

  const renameForm = (doc: WorldDocument) => (
    <form
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        void submitRename(doc.id)
      }}
    >
      <input
        className="min-w-0 flex-1 rounded bg-raised px-2 py-1 text-sm outline-none"
        value={renameDraft}
        onChange={(e) => setRenameDraft(e.target.value)}
        aria-label={t('documents.renameAria')}
        autoFocus
      />
      <button className="rounded bg-accent px-3 py-1 text-sm text-accent-ink" type="submit">
        {t('common.save')}
      </button>
      <button className="rounded border border-line px-3 py-1 text-sm" type="button" onClick={() => setRenamingId(null)}>
        {t('common.cancel')}
      </button>
    </form>
  )

  const actions = (doc: WorldDocument) => (
    <>
      <button className="shrink-0 rounded bg-accent px-3 py-1.5 text-sm font-medium text-accent-ink" onClick={() => setOpenId(doc.id)}>
        {t('documents.open')}
      </button>
      {!readOnly && (
        <>
          <button
            className="shrink-0 rounded border border-line px-3 py-1.5 text-sm"
            onClick={() => {
              setRenamingId(doc.id)
              setRenameDraft(doc.name)
            }}
          >
            {t('documents.rename')}
          </button>
          <button className="shrink-0 rounded border border-line px-3 py-1.5 text-sm text-danger" onClick={() => setConfirmDelete(doc)}>
            {t('documents.delete')}
          </button>
        </>
      )}
    </>
  )

  if (open) {
    return (
      <div className="flex min-h-0 flex-1 flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button className="rounded border border-line px-3 py-1.5 text-sm" onClick={() => setOpenId(null)}>
            ← {t('documents.back')}
          </button>
          <h2 className="min-w-0 flex-1 truncate font-serif text-xl" title={open.name}>
            {open.name}
          </h2>
          <span className="text-sm text-muted">
            {t(`documents.kind.${open.kind}`)} · {formatMediaSize(open.size)}
          </span>
          {!readOnly && (
            <button className="rounded border border-line px-3 py-1.5 text-sm" onClick={() => void openExternal(open)}>
              {t('documents.openExternal')}
            </button>
          )}
        </div>
        {open.kind === 'pdf' && <PdfViewer filePath={open.filePath} onOpenExternal={() => void openExternal(open)} />}
        {open.kind === 'image' && <DocumentImage doc={open} />}
        {(open.kind === 'text' || open.kind === 'word') && <DocumentText doc={open} onOpenCard={onOpenCard} onOpenTag={onOpenTag} />}
      </div>
    )
  }

  return (
    <div
      className="relative flex min-h-0 flex-1 flex-col gap-4"
      onDragOver={(e) => {
        e.preventDefault()
        setDragging(true)
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault()
        setDragging(false)
        if (!readOnly) void addFiles(Array.from(e.dataTransfer.files))
      }}
    >
      {dragging && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center rounded-xl border-2 border-dashed border-accent bg-bg/80">
          <p className="font-serif text-xl">{t('documents.dropHint')}</p>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-serif text-2xl">{t('documents.title')}</h2>
        <span className="text-sm text-muted">
          {t(documents.length === 1 ? 'documents.count.one' : 'documents.count.other', { count: documents.length })}
        </span>
        <span className="flex-1" />
        <input
          className="min-w-40 flex-1 rounded bg-panel px-3 py-2 text-sm outline-none sm:max-w-xs"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('documents.searchPlaceholder')}
          aria-label={t('documents.searchAria')}
        />
        {!readOnly && (<button
          className="rounded bg-accent px-4 py-2 text-sm font-medium text-accent-ink disabled:opacity-50"
          disabled={adding}
          aria-label={t('documents.addAria')}
          onClick={() => void addByPick()}
        >
          {adding ? t('documents.adding') : t('documents.add')}
        </button>)}
        <div className="flex rounded-lg border border-line p-0.5" role="group" aria-label={t('documents.viewModeAria')}>
          <button
            className={`rounded-md px-3 py-1.5 text-sm ${mode === 'list' ? 'bg-accent font-medium text-accent-ink' : 'text-muted hover:text-ink'}`}
            aria-pressed={mode === 'list'}
            onClick={() => setViewMode('list')}
          >
            {t('documents.list')}
          </button>
          <button
            className={`rounded-md px-3 py-1.5 text-sm ${mode === 'grid' ? 'bg-accent font-medium text-accent-ink' : 'text-muted hover:text-ink'}`}
            aria-pressed={mode === 'grid'}
            onClick={() => setViewMode('grid')}
          >
            {t('documents.grid')}
          </button>
        </div>
      </div>
      <p className="text-sm text-muted">{t('documents.intro')}</p>

      {loading ? (
        <p className="text-sm text-muted">{t('documents.loading')}</p>
      ) : visible.length === 0 ? (
        <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-line p-8 text-center">
          <p className="max-w-md text-muted">{query.trim() ? t('documents.emptySearch') : t('documents.empty')}</p>
        </div>
      ) : (
        mode === 'grid' ? (
          // Grade de cartõezinhos: miniatura (imagem) ou selo do tipo,
          // nome, tipo/tamanho/data e as mesmas ações da lista.
          <VirtualGrid
            items={visible}
            getKey={(doc) => doc.id}
            minItemWidth={220}
            estimateRowHeight={220}
            gap={12}
            ariaLabel={t('documents.title')}
            dataVirtualList="documents-grid"
            resetKey={query}
            renderItem={(doc) => (
              <div className="flex flex-col gap-2 rounded-xl border border-line bg-panel p-3.5 hover:border-accent">
                <button
                  className="flex h-28 items-center justify-center overflow-hidden rounded-lg bg-raised"
                  title={doc.name}
                  aria-label={`${t('documents.open')} — ${doc.name}`}
                  onClick={() => setOpenId(doc.id)}
                >
                  {doc.kind === 'image' ? (
                    <img src={thumbUrl(doc.filePath, 512)} alt="" className="h-full w-full object-cover" draggable={false} loading="lazy" />
                  ) : (
                    <span className="font-serif text-lg font-bold text-accent" aria-hidden>
                      {doc.ext.replace('.', '').toUpperCase().slice(0, 4)}
                    </span>
                  )}
                </button>
                {renamingId === doc.id ? (
                  renameForm(doc)
                ) : (
                  <button className="line-clamp-2 text-left font-medium hover:text-accent" title={doc.name} onClick={() => setOpenId(doc.id)}>
                    {doc.name}
                  </button>
                )}
                <p className="text-xs text-muted">{metaOf(doc)}</p>
                <div className="mt-auto flex flex-wrap gap-2">{actions(doc)}</div>
              </div>
            )}
          />
        ) : (
          // Lista enxuta: linhas fininhas com nome, tipo, tamanho,
          // data e ações na mesma linha.
          <VirtualList
            items={visible}
            getKey={(doc) => doc.id}
            estimateHeight={() => 58}
            gap={6}
            className="min-h-0 flex-1"
            ariaLabel={t('documents.title')}
            dataVirtualList="documents-list"
            resetKey={query}
            renderItem={(doc) => (
              <div className="flex items-center gap-3 rounded-xl border border-line bg-panel px-3.5 py-2 hover:border-accent">
                <span
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-raised font-serif text-[11px] font-bold text-accent"
                  aria-hidden
                >
                  {doc.ext.replace('.', '').toUpperCase().slice(0, 4)}
                </span>
                <div className="min-w-0 flex-1">
                  {renamingId === doc.id ? (
                    renameForm(doc)
                  ) : (
                    <button className="block max-w-full truncate text-left font-medium hover:text-accent" title={doc.name} onClick={() => setOpenId(doc.id)}>
                      {doc.name}
                    </button>
                  )}
                  <p className="text-xs text-muted">{metaOf(doc)}</p>
                </div>
                {actions(doc)}
              </div>
            )}
          />
        )
      )}

      {confirmDelete && (
        <ConfirmDialog
          title={t('documents.deleteTitle')}
          message={t('documents.deleteMessage', { name: confirmDelete.name })}
          confirmLabel={t('documents.deleteConfirm')}
          onConfirm={() => void doDelete(confirmDelete)}
          onCancel={() => setConfirmDelete(null)}
        />
      )}
    </div>
  )
}

/** Imagem do documento, com zoom por botões e rolagem quando amplia. */
function DocumentImage({ doc }: { doc: WorldDocument }) {
  const t = useT()
  const [scale, setScale] = useState(1)
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex items-center gap-2">
        <span className="flex-1" />
        <button className="rounded border border-line px-2 py-1 text-xs" onClick={() => setScale((v) => Math.max(0.25, v - 0.25))} aria-label={t('documents.zoomOut')}>
          −
        </button>
        <span className="text-xs text-muted">{Math.round(scale * 100)}%</span>
        <button className="rounded border border-line px-2 py-1 text-xs" onClick={() => setScale((v) => Math.min(4, v + 0.25))} aria-label={t('documents.zoomIn')}>
          +
        </button>
      </div>
      <div className="flex min-h-0 flex-1 items-start justify-center overflow-auto rounded-lg border border-line bg-raised p-4">
        <img
          src={mediaUrl(doc.filePath)}
          alt={t('documents.imageAlt', { name: doc.name })}
          className="rounded shadow"
          style={{ width: `${scale * 100}%`, maxWidth: scale <= 1 ? '100%' : 'none' }}
          draggable={false}
        />
      </div>
    </div>
  )
}

/** Texto do documento (.txt/.md/.docx), legível, com títulos do Word. */
function DocumentText({ doc, onOpenCard, onOpenTag }: { doc: WorldDocument; onOpenCard: (id: string) => void; onOpenTag: (tag: string) => void }) {
  const t = useT()
  const [text, setText] = useState<string | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    let alive = true
    setText(null)
    setError(false)
    void window.atlas.documents
      .text(doc.id)
      .then((result) => {
        if (!alive) return
        if (result.ok) setText(result.data)
        else setError(true)
      })
      .catch(() => {
        if (alive) setError(true)
      })
    return () => {
      alive = false
    }
  }, [doc.id])

  if (error) return <p className="text-sm text-danger">{t('documents.textError')}</p>
  if (text === null) return <p className="text-sm text-muted">{t('documents.loading')}</p>

  const blocks = text.split(/\n{2,}/).filter((b) => b.trim().length > 0)
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      {doc.kind === 'word' && <p className="text-xs text-muted">{t('documents.wordNote')}</p>}
      <div className="min-h-0 flex-1 overflow-auto rounded-lg border border-line bg-panel p-6">
        {blocks.length === 0 ? (
          <p className="text-muted">{t('documents.textEmpty')}</p>
        ) : (
          <div className="mx-auto max-w-3xl">
            {blocks.map((block, i) => {
              const heading = /^(#{1,6})\s+(.*)$/.exec(block.trim())
              if (heading) {
                const level = heading[1].length
                const cls = level === 1 ? 'text-2xl' : level === 2 ? 'text-xl' : 'text-lg'
                return (
                  <h3 key={i} className={`mb-3 mt-6 font-serif font-semibold first:mt-0 ${cls}`}>
                    {heading[2]}
                  </h3>
                )
              }
              return (
                <p key={i} className="mb-3 whitespace-pre-wrap leading-relaxed">
                  {/* Menção azul e tag laranja em linha, com cartãozinho
                      no hover (0.6.31) — igual ao resto do Atlas. */}
                  <InlineMentionText text={block} onOpenCard={onOpenCard} onOpenTag={onOpenTag} />
                </p>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
