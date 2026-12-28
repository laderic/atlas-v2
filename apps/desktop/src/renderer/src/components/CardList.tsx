import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { CardSummary, Folder } from '@atlas/core'
import { safeCall } from '../lib/safeApi'
import { useT } from '../store/locale'
import { useWorkspace } from '../store/workspace'
import { usePlayerMode } from '../store/player'
import { CardObject } from './CardObject'
import { CreateCardButton } from './CreateCardButton'
import { EmptyState } from './LoadingState'
import { VirtualList } from './VirtualList'

/**
 * Lista de cards do mundo ativo: busca (FTS5), filtros por tipo, pasta e
 * tag, e criação rápida. Clicar num card abre o editor.
 *
 * `hideCreateButton`: dentro da seção Cards o botão "+ Card" mora no
 * topo da seção, ao lado das abas de visão, igual nas quatro visões
 * (1.0.1) — a Lista não repete o botão. Fora da seção (Mundos com um
 * card aberto) a Lista mostra o botão dela, como sempre.
 */
export function CardList({ hideCreateButton = false }: { hideCreateButton?: boolean }) {
  const {
    cards,
    cardTypes,
    folders,
    tags,
    searchQuery,
    setSearchQuery,
    searchResults,
    runSearch,
    typeFilter,
    folderFilter,
    tagFilter,
    setTypeFilter,
    setFolderFilter,
    setTagFilter,
    statusFilter,
    setStatusFilter,
    clearCardFilters,
    selectedCardId,
    selectCard,
    patchCardLocal,
    media,
    ensureMediaItems,
  } = useWorkspace()
  const t = useT()
  const readOnly = usePlayerMode()
  const timerRef = useRef<number | undefined>(undefined)
  const mediaById = useMemo(() => new Map(media.map((m) => [m.id, m])), [media])

  // Capas fora da lista do mundo (0.6.6): a lista mostra a foto da capa —
  // se a mídia não veio na lista do mundo, busca por id. O `media` está
  // nas dependências de propósito: se o `loadMedia` resolver depois e
  // repor a lista, o efeito roda de novo e busca as que faltam.
  useEffect(() => {
    void ensureMediaItems(cards.map((c) => c.coverMediaId))
  }, [cards, media, ensureMediaItems])

  useEffect(() => {
    window.clearTimeout(timerRef.current)
    if (!searchQuery.trim()) return
    timerRef.current = window.setTimeout(() => void runSearch(searchQuery), 300)
    return () => window.clearTimeout(timerRef.current)
  }, [searchQuery, runSearch])

  const visible = useMemo(() => {
    let list: CardSummary[] = searchResults ?? cards
    if (typeFilter) list = list.filter((c) => c.typeId === typeFilter)
    else if (typeFilter === '') list = list.filter((c) => c.typeId === null)
    if (folderFilter) list = list.filter((c) => c.folderId === folderFilter)
    else if (folderFilter === '') list = list.filter((c) => c.folderId === null)
    if (tagFilter) list = list.filter((c) => c.tags.includes(tagFilter))
    if (statusFilter) list = list.filter((c) => c.status === statusFilter)
    return list
  }, [searchResults, cards, typeFilter, folderFilter, tagFilter, statusFilter])

  const typeOf = (card: CardSummary) => cardTypes.find((t) => t.id === card.typeId)

  /* ---- árvore de pastas (0.2.1): pastas primeiro, cards dentro ---- */

  // Sem busca nem filtro, a lista é a árvore: pastas (com subpastas) e, no
  // fim, os cards sem pasta. Com busca/filtro, achata a lista (o filtro
  // manda) — é o comportamento esperado.
  const filtering = searchQuery.trim() !== '' || searchResults !== null || typeFilter !== null || folderFilter !== null || tagFilter !== null || statusFilter !== null
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const [newFolderParent, setNewFolderParent] = useState<string | null | undefined>(undefined)
  const [newFolderName, setNewFolderName] = useState('')
  const { createFolder, moveFolder } = useWorkspace()

  const toggleCollapsed = (id: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  interface FolderNode extends Folder {
    children: FolderNode[]
  }
  const folderTree = useMemo(() => {
    const byParent = new Map<string | null, Folder[]>()
    for (const f of folders) {
      const list = byParent.get(f.parentId) ?? []
      list.push(f)
      byParent.set(f.parentId, list)
    }
    const build = (parentId: string | null): FolderNode[] =>
      (byParent.get(parentId) ?? []).map((f) => ({ ...f, children: build(f.id) }))
    return build(null)
  }, [folders])

  /** Irmãs de uma pasta (mesmo pai): a lista do nível dela, na ordem. */
  const folderTreeForParent = (parentId: string | null): FolderNode[] => {
    if (parentId === null) return folderTree
    const find = (nodes: FolderNode[]): FolderNode[] | null => {
      for (const n of nodes) {
        if (n.id === parentId) return n.children
        const found = find(n.children)
        if (found) return found
      }
      return null
    }
    return find(folderTree) ?? []
  }

  const cardsByFolder = useMemo(() => {
    const map = new Map<string | null, CardSummary[]>()
    for (const c of cards) {
      const list = map.get(c.folderId) ?? []
      list.push(c)
      map.set(c.folderId, list)
    }
    return map
  }, [cards])

  const subtreeCounts = useMemo(() => {
    const counts = new Map<string, number>()
    const count = (node: FolderNode): number => {
      let n = (cardsByFolder.get(node.id) ?? []).length
      for (const child of node.children) n += count(child)
      counts.set(node.id, n)
      return n
    }
    folderTree.forEach(count)
    return counts
  }, [folderTree, cardsByFolder])

  const cardRow = (card: CardSummary) => {
    const type = typeOf(card)
    const excerpt = card.excerpt
    const cardTags = card.tags
    const cover = card.coverMediaId ? mediaById.get(card.coverMediaId) : undefined
    return (
      <CardObject
        key={card.id}
        card={card}
        type={type}
        cover={cover}
        tags={cardTags}
        excerpt={excerpt.slice(0, 120) || undefined}
        selected={card.id === selectedCardId}
        onOpen={() => selectCard(card.id)}
        onTogglePin={readOnly ? undefined : () => void togglePin(card)}
        onOpenTag={(tag) => setTagFilter(tag)}
      />
    )
  }

  /** Fixar/desafixar um card na home do mundo (0.6.0). */
  const togglePin = async (card: CardSummary) => {
    const updated = await safeCall(t('cards.pinError'), () =>
      window.atlas.cards.update(card.id, { pinned: !card.pinned }),
    )
    patchCardLocal(card.id, { pinned: updated.pinned })
  }

  const folderHeader = (node: FolderNode): ReactNode => {
    const isCollapsed = collapsed.has(node.id)
    const total = subtreeCounts.get(node.id) ?? 0
    // Posição entre as irmãs (mesmo pai): para as setas de subir/descer.
    const siblings = folderTreeForParent(node.parentId)
    const index = siblings.findIndex((s) => s.id === node.id)
    return (
        <div className="flex items-center gap-1">
          <button
            className="flex min-w-0 flex-1 items-center gap-2 rounded px-1 py-1.5 text-left hover:bg-raised"
            onClick={() => toggleCollapsed(node.id)}
            aria-expanded={!isCollapsed}
          >
            <span className="w-4 shrink-0 text-center text-muted" aria-hidden>
              {isCollapsed ? '▸' : '▾'}
            </span>
            <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: node.color ?? '#c9a86a' }} aria-hidden />
            <span className="min-w-0 flex-1 truncate font-medium">{node.name}</span>
            <span className="shrink-0 text-xs text-muted">{total}</span>
          </button>
          {/* Mover a pasta para cima/baixo dentro do mesmo nível (0.2.3). */}
          {!readOnly && (<>
          <button
            className="shrink-0 rounded px-1.5 py-1 text-xs text-muted hover:bg-raised hover:text-ink disabled:opacity-30"
            title={t('cards.folder.moveUp')}
            aria-label={t('cards.folder.moveUpAria', { name: node.name })}
            disabled={index <= 0}
            onClick={() => void moveFolder(node.id, 'up')}
          >
            ↑
          </button>
          <button
            className="shrink-0 rounded px-1.5 py-1 text-xs text-muted hover:bg-raised hover:text-ink disabled:opacity-30"
            title={t('cards.folder.moveDown')}
            aria-label={t('cards.folder.moveDownAria', { name: node.name })}
            disabled={index < 0 || index >= siblings.length - 1}
            onClick={() => void moveFolder(node.id, 'down')}
          >
            ↓
          </button>
          <button
            className="shrink-0 rounded px-2 py-1 text-xs text-muted hover:bg-raised hover:text-ink"
            title={t('cards.folder.createSub', { name: node.name })}
            aria-label={t('cards.folder.createSub', { name: node.name })}
            onClick={() => {
              setNewFolderParent(node.id)
              setNewFolderName('')
            }}
          >
            +
          </button>
          </>)}
        </div>
    )
  }

  const noFolderCards = cardsByFolder.get(null) ?? []


  /* ---- linhas achatadas para a lista virtual (1.0.17, item 18) ----
   * A árvore de pastas vira uma lista de linhas (cabeçalho de pasta,
   * card, pasta vazia) com a profundidade guardada em cada uma — a
   * VirtualList desenha só as visíveis, mesmo com milhares de cards. */
  type ListRow =
    | { kind: 'folder'; key: string; node: FolderNode; depth: number }
    | { kind: 'card'; key: string; card: CardSummary; depth: number }
    | { kind: 'empty-folder'; key: string; depth: number }
    | { kind: 'none-header'; key: string }
  const listRows = useMemo<ListRow[]>(() => {
    if (filtering) return visible.map((card) => ({ kind: 'card', key: card.id, card, depth: 0 }))
    const rows: ListRow[] = []
    const walk = (node: FolderNode, depth: number) => {
      rows.push({ kind: 'folder', key: `folder-${node.id}`, node, depth })
      if (collapsed.has(node.id)) return
      for (const card of cardsByFolder.get(node.id) ?? []) {
        rows.push({ kind: 'card', key: card.id, card, depth: depth + 1 })
      }
      for (const child of node.children) walk(child, depth + 1)
      if ((subtreeCounts.get(node.id) ?? 0) === 0) {
        rows.push({ kind: 'empty-folder', key: `empty-${node.id}`, depth: depth + 1 })
      }
    }
    folderTree.forEach((node) => walk(node, 0))
    if (noFolderCards.length > 0) {
      rows.push({ kind: 'none-header', key: '__none__' })
      if (!collapsed.has('__none__')) {
        for (const card of noFolderCards) rows.push({ kind: 'card', key: card.id, card, depth: 1 })
      }
    }
    return rows
  }, [filtering, visible, folderTree, collapsed, cardsByFolder, subtreeCounts, noFolderCards])

  const submitNewFolder = async () => {
    if (!newFolderName.trim()) return
    await createFolder(newFolderName.trim(), newFolderParent === '' ? null : newFolderParent)
    setNewFolderParent(undefined)
    setNewFolderName('')
  }

  return (
    <div className="flex min-h-0 flex-col gap-3">
      <div className="flex gap-2">
        <input
          className="min-w-0 flex-1 rounded bg-panel px-3 py-2 text-ink outline-none"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder={t('cards.search.placeholder')}
          aria-label={t('cards.search.aria')}
          data-card-list-search
        />
        {!hideCreateButton && <CreateCardButton folderId={folderFilter || undefined} />}
        {!readOnly && (
        <button
          className="shrink-0 rounded border border-line px-3 py-2 text-sm"
          title={t('cards.createFolder.title')}
          onClick={() => {
            setNewFolderParent('')
            setNewFolderName('')
          }}
        >
          {t('cards.createFolder')}
        </button>
        )}
      </div>

      {!readOnly && newFolderParent !== undefined && (
        <div className="flex gap-2">
          <input
            className="min-w-0 flex-1 rounded bg-panel px-3 py-2 text-sm outline-none"
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
            placeholder={newFolderParent ? t('cards.newFolder.subPlaceholder') : t('cards.newFolder.placeholder')}
            aria-label={t('cards.newFolder.aria')}
            autoFocus
            onKeyDown={(e) => {
              if (e.key === 'Enter') void submitNewFolder()
              if (e.key === 'Escape') setNewFolderParent(undefined)
            }}
          />
          <button className="shrink-0 rounded bg-accent px-3 py-2 text-sm text-accent-ink" onClick={() => void submitNewFolder()}>
            {t('common.create')}
          </button>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <select
          className="rounded bg-panel px-2 py-1.5 text-sm outline-none"
          value={typeFilter === null ? 'todos' : typeFilter === '' ? 'sem-tipo' : typeFilter}
          onChange={(e) => setTypeFilter(e.target.value === 'todos' ? null : e.target.value === 'sem-tipo' ? '' : e.target.value)}
          aria-label={t('cards.type.filterAria')}
        >
          <option value="todos">{t('cards.type.all')}</option>
          <option value="sem-tipo">{t('common.noType')}</option>
          {cardTypes.map((ct) => (
            <option key={ct.id} value={ct.id}>
              {ct.name}
            </option>
          ))}
        </select>
        <select
          className="rounded bg-panel px-2 py-1.5 text-sm outline-none"
          value={folderFilter === null ? 'todas' : folderFilter === '' ? 'sem-pasta' : folderFilter}
          onChange={(e) => setFolderFilter(e.target.value === 'todas' ? null : e.target.value === 'sem-pasta' ? '' : e.target.value)}
          aria-label={t('cards.folder.filterAria')}
        >
          <option value="todas">{t('cards.folder.all')}</option>
          <option value="sem-pasta">{t('cards.folder.none')}</option>
          {folders.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
        </select>
        <select
          className="rounded bg-panel px-2 py-1.5 text-sm outline-none"
          value={tagFilter ?? 'todas'}
          onChange={(e) => setTagFilter(e.target.value === 'todas' ? null : e.target.value)}
          aria-label={t('cards.tag.filterAria')}
        >
          <option value="todas">{t('cards.tag.all')}</option>
          {tags.map((tg) => (
            <option key={tg.tag} value={tg.tag}>
              #{tg.tag} ({tg.count})
            </option>
          ))}
        </select>
        <select
          className="rounded bg-panel px-2 py-1.5 text-sm outline-none"
          data-card-list-status
          value={statusFilter ?? 'todos'}
          onChange={(e) => setStatusFilter(e.target.value === 'todos' ? null : (e.target.value as 'canon' | 'rascunho'))}
          aria-label={t('cards.status.filterAria')}
        >
          <option value="todos">{t('cards.status.all')}</option>
          <option value="canon">{t('cards.status.canon')}</option>
          <option value="rascunho">{t('cards.status.draft')}</option>
        </select>
      </div>

      {filtering && (
        <div className="flex items-center gap-2 text-xs text-muted">
          <span>{t('cards.view.filtersKept')}</span>
          <button className="btn btn-ghost btn-sm" data-card-list-clear onClick={clearCardFilters}>
            {t('cards.view.clearFilters')}
          </button>
        </div>
      )}

      {listRows.length === 0 ? (
        filtering ? (
          <EmptyState title={t('cards.empty.title')} hint={t('cards.empty.hint')} />
        ) : (
          <EmptyState
            title={t('cards.emptyFirst.title')}
            hint={t('cards.emptyFirst.hint')}
            action={
              readOnly || hideCreateButton ? undefined : (
                <CreateCardButton
                  folderId={folderFilter || undefined}
                  className="btn btn-primary btn-sm"
                  label={t('cards.emptyFirst.action')}
                />
              )
            }
          />
        )
      ) : (
        <VirtualList
          items={listRows}
          getKey={(row) => row.key}
          estimateHeight={(row) => (row.kind === 'card' ? 88 : 36)}
          gap={8}
          className="min-h-0 flex-1 pr-1"
          dataVirtualList="cards"
          resetKey={`${filtering}|${searchQuery}|${typeFilter}|${folderFilter}|${tagFilter}|${statusFilter}`}
          scrollToKey={selectedCardId}
          renderItem={(row) => {
            if (row.kind === 'folder') {
              return <div style={{ paddingLeft: row.depth * 16 }}>{folderHeader(row.node)}</div>
            }
            if (row.kind === 'empty-folder') {
              return (
                <p className="px-2 py-1 text-xs text-muted" style={{ paddingLeft: 20 + row.depth * 16 }}>
                  {t('cards.folder.empty')}
                </p>
              )
            }
            if (row.kind === 'none-header') {
              return (
                <div className="flex items-center gap-1">
                  <button
                    className="flex min-w-0 flex-1 items-center gap-2 rounded px-1 py-1.5 text-left hover:bg-raised"
                    onClick={() => toggleCollapsed('__none__')}
                    aria-expanded={!collapsed.has('__none__')}
                  >
                    <span className="w-4 shrink-0 text-center text-muted" aria-hidden>
                      {collapsed.has('__none__') ? '▸' : '▾'}
                    </span>
                    <span className="min-w-0 flex-1 truncate font-medium text-muted">{t('cards.folder.none')}</span>
                    <span className="shrink-0 text-xs text-muted">{noFolderCards.length}</span>
                  </button>
                </div>
              )
            }
            return <div style={{ paddingLeft: row.depth * 20 }}>{cardRow(row.card)}</div>
          }}
        />
      )}
    </div>
  )
}
