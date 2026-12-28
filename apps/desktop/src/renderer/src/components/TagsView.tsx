import { useEffect, useRef, useState } from 'react'
import { normalizeTag } from '@atlas/core/browser'
import { useLocale, useT } from '../store/locale'
import { usePlayerMode } from '../store/player'
import { useWorkspace } from '../store/workspace'

type TagsViewMode = 'list' | 'grid'

function loadMode(): TagsViewMode {
  try {
    return window.localStorage.getItem('atlas-tags-view') === 'grid' ? 'grid' : 'list'
  } catch {
    return 'list'
  }
}

/**
 * Tela de Tags (0.2.3, com grade/lista na 0.2.4; refeita compacta na
 * 0.6.53, das imagens que o laderic aprovou): lista as tags do mundo
 * ativo com a quantidade de cards que usam cada uma e um campo para
 * descrever o que a tag significa.
 *
 * - Clicar numa tag (na lista, na grade ou no texto do card) vem para
 *   ESTA tela, com a tag selecionada — antes, o clique saía daqui e
 *   filtrava os cards direto. O botão "Ver cards" é quem filtra.
 * - Dois modos de ver, como nos Cards: **Grade** (cartõezinhos em
 *   colunas, tag + quantidade + descrição curta + Ver cards) e
 *   **Lista** (linhas fininhas em duas colunas, tudo na mesma linha).
 *   O botão alterna e o app lembra a escolha. Sem o blocozão vazio
 *   de antes (cada tag ocupava a largura toda).
 * - Botão **"+ Tag"** no topo (1.0.7, pedido do laderic), no mesmo
 *   estilo do "+ Card" e valendo nas duas formas: cria a tag nova
 *   sozinha (nome + descrição opcional), ela já aparece na grade/
 *   lista com 0 cards e fica pronta para usar num card. Nome
 *   repetido avisa na caixinha em vez de duplicar. No modo jogador
 *   o botão não aparece (e o main recusa a escrita).
 */
export function TagsView({ onOpenTag, selectedTag }: { onOpenTag: (tag: string) => void; selectedTag?: string | null }) {
  const t = useT()
  const locale = useLocale((s) => s.locale)
  const tags = useWorkspace((s) => s.tags)
  const tagMeta = useWorkspace((s) => s.tagMeta)
  const setTagDescription = useWorkspace((s) => s.setTagDescription)
  const createTag = useWorkspace((s) => s.createTag)
  const searchQuery = useWorkspace((s) => s.searchQuery)
  const setSearchQuery = useWorkspace((s) => s.setSearchQuery)
  const clearCardFilters = useWorkspace((s) => s.clearCardFilters)
  const readOnly = usePlayerMode()
  const [editing, setEditing] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState<string | null>(null)
  const [mode, setMode] = useState<TagsViewMode>(loadMode)
  const [selected, setSelected] = useState<string | null>(selectedTag ?? null)
  const [creating, setCreating] = useState(false)
  const [newName, setNewName] = useState('')
  const [newDescription, setNewDescription] = useState('')
  const [createError, setCreateError] = useState<string | null>(null)
  const [createSaving, setCreateSaving] = useState(false)
  const nameInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (creating) nameInputRef.current?.focus()
  }, [creating])

  useEffect(() => {
    if (!creating) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        setCreating(false)
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [creating])

  const openCreate = () => {
    setNewName('')
    setNewDescription('')
    setCreateError(null)
    setCreating(true)
  }

  const submitCreate = async () => {
    const clean = normalizeTag(newName)
    if (!clean) {
      setCreateError(t('tags.nameRequired'))
      return
    }
    // Repetido avisa aqui mesmo, sem fechar a caixinha nem duplicar.
    if (tags.some((item) => item.tag === clean) || tagMeta.some((m) => m.tag === clean)) {
      setCreateError(t('tags.duplicate', { tag: clean }))
      return
    }
    setCreateSaving(true)
    try {
      const meta = await createTag(clean, newDescription)
      setCreating(false)
      setSelected(meta.tag)
    } catch {
      // O toast já contou; aqui fica o aviso na caixinha (ex.: a tag
      // nasceu num card enquanto a caixinha estava aberta).
      setCreateError(t('tags.duplicate', { tag: clean }))
    } finally {
      setCreateSaving(false)
    }
  }

  useEffect(() => {
    if (selectedTag) setSelected(selectedTag)
  }, [selectedTag])

  const setViewMode = (next: TagsViewMode) => {
    setMode(next)
    try {
      window.localStorage.setItem('atlas-tags-view', next)
    } catch {
      // Sem localStorage, o modo só vale nesta sessão.
    }
  }

  const descriptionOf = (tag: string) => tagMeta.find((m) => m.tag === tag)?.description ?? null

  const save = async (tag: string) => {
    const value = editing[tag] ?? ''
    setSaving(tag)
    try {
      await setTagDescription(tag, value)
      setEditing((e) => {
        const next = { ...e }
        delete next[tag]
        return next
      })
    } finally {
      setSaving(null)
    }
  }

  const descriptionEditor = (tag: string) => {
    const desc = descriptionOf(tag)
    const draft = editing[tag]
    if (draft === undefined) {
      return (
        <p className="mt-2 text-sm text-muted">
          {desc ?? t('tags.noDescription')}{' '}
          <button
            className="text-accent hover:underline"
            onClick={() => setEditing((e) => ({ ...e, [tag]: desc ?? '' }))}
          >
            {desc ? t('tags.editDescription') : t('tags.addDescription')}
          </button>
        </p>
      )
    }
    return (
      <div className="mt-2 flex flex-col gap-2">
        <textarea
          spellCheck
          lang={locale}
          className="min-h-16 w-full rounded bg-raised px-3 py-2 text-sm outline-none"
          value={draft}
          onChange={(e) => setEditing((prev) => ({ ...prev, [tag]: e.target.value }))}
          placeholder={t('tags.descriptionPlaceholder')}
          aria-label={t('tags.descriptionAria', { tag })}
        />
        <div className="flex gap-2">
          <button
            className="rounded bg-accent px-3 py-1.5 text-sm font-medium text-accent-ink disabled:opacity-50"
            disabled={saving === tag}
            onClick={() => void save(tag)}
          >
            {t('common.save')}
          </button>
          <button
            className="rounded border border-line px-3 py-1.5 text-sm"
            onClick={() =>
              setEditing((e) => {
                const next = { ...e }
                delete next[tag]
                return next
              })
            }
          >
            {t('common.cancel')}
          </button>
        </div>
      </div>
    )
  }

  const selectedInfo = selected ? tags.find((item) => item.tag === selected) : undefined
  // A busca dos Cards vale aqui também (1.0.10): filtra as tags pelo
  // nome (com ou sem #) e continua valendo ao voltar para as outras visões.
  const tagQuery = searchQuery.trim().replace(/^#/, '').toLowerCase()
  const visibleTags = tagQuery ? tags.filter(({ tag }) => tag.toLowerCase().includes(tagQuery)) : tags

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex-1">
          <h2 className="font-serif text-2xl">{t('nav.tags')}</h2>
          <p className="text-sm text-muted">
            {t('tags.intro')}
          </p>
        </div>
        <input
          className="min-w-44 rounded bg-panel px-3 py-2 text-sm text-ink outline-none"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder={t('cards.view.searchPlaceholder')}
          aria-label={t('cards.view.searchAria')}
          data-tags-search
        />
        {searchQuery.trim() !== '' && (
          <button className="btn btn-ghost btn-sm" data-tags-clear onClick={clearCardFilters}>
            {t('cards.view.clearFilters')}
          </button>
        )}
        {!readOnly && (
          <button
            className="shrink-0 rounded bg-accent px-4 py-2 font-medium text-accent-ink"
            data-create-tag
            onClick={openCreate}
          >
            {t('tags.create')}
          </button>
        )}
        <div className="flex rounded-lg border border-line p-0.5" role="group" aria-label={t('tags.viewModeAria')}>
          <button
            className={`rounded-md px-3 py-1.5 text-sm ${mode === 'list' ? 'bg-accent font-medium text-accent-ink' : 'text-muted hover:text-ink'}`}
            aria-pressed={mode === 'list'}
            onClick={() => setViewMode('list')}
          >
            {t('tags.list')}
          </button>
          <button
            className={`rounded-md px-3 py-1.5 text-sm ${mode === 'grid' ? 'bg-accent font-medium text-accent-ink' : 'text-muted hover:text-ink'}`}
            aria-pressed={mode === 'grid'}
            onClick={() => setViewMode('grid')}
          >
            {t('tags.grid')}
          </button>
        </div>
      </div>

      {selectedInfo && (
        <div className="rounded-xl border border-accent bg-panel p-4" aria-label={t('tags.selectedAria', { tag: selectedInfo.tag })}>
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-medium text-tag">#{selectedInfo.tag}</span>
            <span className="text-sm text-muted">
              {t(selectedInfo.count === 1 ? 'tags.count.one' : 'tags.count.other', { count: selectedInfo.count })}
            </span>
            <span className="flex-1" />
            <button
              className="rounded bg-accent px-3 py-1.5 text-sm font-medium text-accent-ink"
              onClick={() => onOpenTag(selectedInfo.tag)}
            >
              {t('tags.viewCards')}
            </button>
            <button className="rounded border border-line px-3 py-1.5 text-sm" onClick={() => setSelected(null)}>
              {t('common.close')}
            </button>
          </div>
          {descriptionEditor(selectedInfo.tag)}
        </div>
      )}

      {visibleTags.length === 0 && <p className="text-muted">{t('tags.empty')}</p>}

      {mode === 'grid' ? (
        // Grade de cartõezinhos (opção 2 aprovada): colunas de cartões
        // baixos — tag, quantidade, descrição curta e Ver cards.
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(230px,1fr))] gap-3">
          {visibleTags.map(({ tag, count }) => {
            const desc = descriptionOf(tag)
            const active = selected === tag
            return (
              <li key={tag} style={{ contentVisibility: 'auto', containIntrinsicSize: 'auto 120px' }}>
                <div
                  className={`flex h-full cursor-pointer flex-col gap-1.5 rounded-xl border bg-panel p-3.5 hover:border-accent ${
                    active ? 'border-accent ring-1 ring-accent' : 'border-line'
                  }`}
                  onClick={() => setSelected(tag)}
                >
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      className="rounded bg-raised px-2.5 py-1 font-medium text-tag hover:underline"
                      aria-pressed={active}
                      title={t(count === 1 ? 'tags.gridTitle.one' : 'tags.gridTitle.other', { tag, count })}
                      onClick={() => setSelected(tag)}
                    >
                      #{tag}
                    </button>
                    <span className="text-sm text-muted">
                      {t(count === 1 ? 'tags.count.one' : 'tags.count.other', { count })}
                    </span>
                  </div>
                  <p className="line-clamp-2 flex-1 text-sm text-muted" title={desc ?? undefined}>
                    {desc ?? t('tags.noDescription')}
                  </p>
                  <div>
                    <button
                      className="rounded border border-line px-3 py-1 text-sm"
                      onClick={(e) => {
                        e.stopPropagation()
                        onOpenTag(tag)
                      }}
                    >
                      {t('tags.viewCardsShort')}
                    </button>
                  </div>
                </div>
              </li>
            )
          })}
        </ul>
      ) : (
        // Lista enxuta em duas colunas (opção 3 aprovada): linhas
        // fininhas com tag, quantidade, descrição e Ver cards na
        // mesma linha — a descrição completa fica no painel de cima
        // ao clicar. Em tela estreita vira uma coluna só.
        <ul className="grid grid-cols-1 gap-2 xl:grid-cols-2">
          {visibleTags.map(({ tag, count }) => {
            const desc = descriptionOf(tag)
            const active = selected === tag
            return (
              <li
                key={tag}
                style={{ contentVisibility: 'auto', containIntrinsicSize: 'auto 52px' }}
                className={`flex cursor-pointer items-center gap-3 rounded-xl border bg-panel px-3.5 py-2 hover:border-accent ${active ? 'border-accent ring-1 ring-accent' : 'border-line'}`}
                onClick={() => setSelected(tag)}
              >
                <button
                  className="shrink-0 rounded bg-raised px-2.5 py-1 font-medium text-tag hover:underline"
                  aria-pressed={active}
                  onClick={() => setSelected(tag)}
                  title={t('tags.viewDescription')}
                >
                  #{tag}
                </button>
                <span className="shrink-0 text-sm text-muted">
                  {t(count === 1 ? 'tags.count.one' : 'tags.count.other', { count })}
                </span>
                <span className="min-w-0 flex-1 truncate text-sm text-muted" title={desc ?? undefined}>
                  {desc ?? t('tags.noDescription')}
                </span>
                <button
                  className="shrink-0 rounded border border-line px-3 py-1 text-sm"
                  onClick={(e) => {
                    e.stopPropagation()
                    onOpenTag(tag)
                  }}
                >
                  {t('tags.viewCardsShort')}
                </button>
              </li>
            )
          })}
        </ul>
      )}

      {creating && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={t('tags.createTitle')}
          data-create-tag-dialog
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setCreating(false)
          }}
        >
          <div className="w-full max-w-md rounded-lg bg-panel p-5 shadow-xl">
            <h2 className="font-serif text-xl">{t('tags.createTitle')}</h2>
            <p className="mt-1 text-sm text-muted">{t('tags.createHint')}</p>
            <label className="mt-4 block text-sm font-medium" htmlFor="atlas-new-tag-name">
              {t('tags.nameLabel')}
            </label>
            <div className="mt-1 flex items-center gap-1 rounded bg-raised px-3 py-2">
              <span className="font-medium text-tag">#</span>
              <input
                id="atlas-new-tag-name"
                ref={nameInputRef}
                className="w-full bg-transparent outline-none"
                value={newName}
                onChange={(e) => {
                  setNewName(e.target.value)
                  setCreateError(null)
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void submitCreate()
                }}
                placeholder={t('tags.namePlaceholder')}
                aria-label={t('tags.nameLabel')}
              />
            </div>
            <label className="mt-3 block text-sm font-medium" htmlFor="atlas-new-tag-description">
              {t('tags.descriptionLabel')}
            </label>
            <textarea
              id="atlas-new-tag-description"
              spellCheck
              lang={locale}
              className="mt-1 min-h-16 w-full rounded bg-raised px-3 py-2 text-sm outline-none"
              value={newDescription}
              onChange={(e) => setNewDescription(e.target.value)}
              placeholder={t('tags.descriptionPlaceholder')}
              aria-label={t('tags.descriptionLabel')}
            />
            {createError && (
              <p className="mt-3 text-sm text-danger" role="alert">
                {createError}
              </p>
            )}
            <div className="mt-5 flex justify-end gap-2">
              <button className="rounded border border-line px-4 py-2" onClick={() => setCreating(false)}>
                {t('common.cancel')}
              </button>
              <button
                className="rounded bg-accent px-4 py-2 font-medium text-accent-ink disabled:opacity-50"
                disabled={createSaving}
                onClick={() => void submitCreate()}
              >
                {t('tags.createConfirm')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
