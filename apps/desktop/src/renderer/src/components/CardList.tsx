import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { extractTags, plainText } from '@atlas/core/browser'
import type { Card, Folder } from '@atlas/core'
import { safeCall } from '../lib/safeApi'
import { useWorkspace } from '../store/workspace'
import { CardObject } from './CardObject'
import { EmptyState } from './LoadingState'
import { TypePicker } from './TypePicker'

/**
 * Lista de cards do mundo ativo: busca (FTS5), filtros por tipo, pasta e
 * tag, e criação rápida. Clicar num card abre o editor.
 */
export function CardList() {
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
    selectedCardId,
    selectCard,
    createCard,
    patchCardLocal,
    media,
    ensureMediaItems,
  } = useWorkspace()
  const timerRef = useRef<number | undefined>(undefined)
  // Escolha do tipo ao criar um card (0.2.2): grade visual, um cartão por tipo.
  const [showTypePicker, setShowTypePicker] = useState(false)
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
    let list: Card[] = searchResults ?? cards
    if (typeFilter) list = list.filter((c) => c.typeId === typeFilter)
    else if (typeFilter === '') list = list.filter((c) => c.typeId === null)
    if (folderFilter) list = list.filter((c) => c.folderId === folderFilter)
    else if (folderFilter === '') list = list.filter((c) => c.folderId === null)
    if (tagFilter) list = list.filter((c) => extractTags(c.content).includes(tagFilter))
    if (statusFilter) list = list.filter((c) => c.status === statusFilter)
    return list
  }, [searchResults, cards, typeFilter, folderFilter, tagFilter, statusFilter])

  const typeOf = (card: Card) => cardTypes.find((t) => t.id === card.typeId)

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
    const map = new Map<string | null, Card[]>()
    for (const c of cards) {
      const list = map.get(c.folderId) ?? []
      list.push(c)
      map.set(c.folderId, list)
    }
    return map
  }, [cards])

  const subtreeCount = (node: FolderNode): number => {
    let n = (cardsByFolder.get(node.id) ?? []).length
    for (const child of node.children) n += subtreeCount(child)
    return n
  }

  const cardRow = (card: Card) => {
    const type = typeOf(card)
    const excerpt = plainText(card.content).replace(/\s+/g, ' ').trim()
    const cardTags = extractTags(card.content)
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
        onTogglePin={() => void togglePin(card)}
        onOpenTag={(tag) => setTagFilter(tag)}
      />
    )
  }

  /** Fixar/desafixar um card na home do mundo (0.6.0). */
  const togglePin = async (card: Card) => {
    const updated = await safeCall('Não foi possível fixar o card', () =>
      window.atlas.cards.update(card.id, { pinned: !card.pinned }),
    )
    patchCardLocal(card.id, { pinned: updated.pinned })
  }

  const folderNode = (node: FolderNode, depth: number): ReactNode => {
    const isCollapsed = collapsed.has(node.id)
    const direct = cardsByFolder.get(node.id) ?? []
    const total = subtreeCount(node)
    // Posição entre as irmãs (mesmo pai): para as setas de subir/descer.
    const siblings = folderTreeForParent(node.parentId)
    const index = siblings.findIndex((s) => s.id === node.id)
    return (
      <li key={node.id}>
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
          <button
            className="shrink-0 rounded px-1.5 py-1 text-xs text-muted hover:bg-raised hover:text-ink disabled:opacity-30"
            title="Mover pasta para cima"
            aria-label={`Mover pasta ${node.name} para cima`}
            disabled={index <= 0}
            onClick={() => void moveFolder(node.id, 'up')}
          >
            ↑
          </button>
          <button
            className="shrink-0 rounded px-1.5 py-1 text-xs text-muted hover:bg-raised hover:text-ink disabled:opacity-30"
            title="Mover pasta para baixo"
            aria-label={`Mover pasta ${node.name} para baixo`}
            disabled={index < 0 || index >= siblings.length - 1}
            onClick={() => void moveFolder(node.id, 'down')}
          >
            ↓
          </button>
          <button
            className="shrink-0 rounded px-2 py-1 text-xs text-muted hover:bg-raised hover:text-ink"
            title={`Criar subpasta em ${node.name}`}
            aria-label={`Criar subpasta em ${node.name}`}
            onClick={() => {
              setNewFolderParent(node.id)
              setNewFolderName('')
            }}
          >
            +
          </button>
        </div>
        {!isCollapsed && (
          <ul className="flex flex-col gap-2 py-1" style={{ paddingLeft: depth === 0 ? 20 : 16 }}>
            {direct.map(cardRow)}
            {node.children.map((child) => folderNode(child, depth + 1))}
            {total === 0 && <li className="px-2 py-1 text-xs text-muted">Pasta vazia.</li>}
          </ul>
        )}
      </li>
    )
  }

  const noFolderCards = cardsByFolder.get(null) ?? []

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
          placeholder="Buscar cards… (Ctrl+K)"
          aria-label="Buscar cards"
        />
        <button
          className="shrink-0 rounded bg-accent px-4 py-2 font-medium text-accent-ink"
          onClick={() => setShowTypePicker(true)}
        >
          + Card
        </button>
        <button
          className="shrink-0 rounded border border-line px-3 py-2 text-sm"
          title="Criar pasta"
          onClick={() => {
            setNewFolderParent('')
            setNewFolderName('')
          }}
        >
          + Pasta
        </button>
      </div>

      {newFolderParent !== undefined && (
        <div className="flex gap-2">
          <input
            className="min-w-0 flex-1 rounded bg-panel px-3 py-2 text-sm outline-none"
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
            placeholder={newFolderParent ? 'Nome da subpasta… (Enter cria)' : 'Nome da pasta… (Enter cria)'}
            aria-label="Nome da nova pasta"
            autoFocus
            onKeyDown={(e) => {
              if (e.key === 'Enter') void submitNewFolder()
              if (e.key === 'Escape') setNewFolderParent(undefined)
            }}
          />
          <button className="shrink-0 rounded bg-accent px-3 py-2 text-sm text-accent-ink" onClick={() => void submitNewFolder()}>
            Criar
          </button>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <select
          className="rounded bg-panel px-2 py-1.5 text-sm outline-none"
          value={typeFilter === null ? 'todos' : typeFilter === '' ? 'sem-tipo' : typeFilter}
          onChange={(e) => setTypeFilter(e.target.value === 'todos' ? null : e.target.value === 'sem-tipo' ? '' : e.target.value)}
          aria-label="Filtrar por tipo"
        >
          <option value="todos">Todos os tipos</option>
          <option value="sem-tipo">Sem tipo</option>
          {cardTypes.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
        <select
          className="rounded bg-panel px-2 py-1.5 text-sm outline-none"
          value={folderFilter === null ? 'todas' : folderFilter === '' ? 'sem-pasta' : folderFilter}
          onChange={(e) => setFolderFilter(e.target.value === 'todas' ? null : e.target.value === 'sem-pasta' ? '' : e.target.value)}
          aria-label="Filtrar por pasta"
        >
          <option value="todas">Todas as pastas</option>
          <option value="sem-pasta">Sem pasta</option>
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
          aria-label="Filtrar por tag"
        >
          <option value="todas">Todas as tags</option>
          {tags.map((t) => (
            <option key={t.tag} value={t.tag}>
              #{t.tag} ({t.count})
            </option>
          ))}
        </select>
        <select
          className="rounded bg-panel px-2 py-1.5 text-sm outline-none"
          value={statusFilter ?? 'todos'}
          onChange={(e) => setStatusFilter(e.target.value === 'todos' ? null : (e.target.value as 'canon' | 'rascunho'))}
          aria-label="Filtrar por status"
        >
          <option value="todos">Canon e rascunhos</option>
          <option value="canon">Só Canon</option>
          <option value="rascunho">Só Rascunhos</option>
        </select>
      </div>

      {filtering ? (
        <ul className="flex min-h-0 flex-1 flex-col gap-2 overflow-auto pr-1">
          {visible.length === 0 && (
            <li>
              <EmptyState title="Nenhum card encontrado" hint="Tente outra busca ou limpe os filtros de tipo, pasta e tag." />
            </li>
          )}
          {visible.map((card) => (
            <li key={card.id}>{cardRow(card)}</li>
          ))}
        </ul>
      ) : (
        <ul className="flex min-h-0 flex-1 flex-col gap-2 overflow-auto pr-1">
          {folderTree.length === 0 && noFolderCards.length === 0 && (
            <li>
              <EmptyState
                title="Nenhum card ainda"
                hint="Cards são o coração do Atlas: personagens, lugares, magia, tudo vira um card com capa, tipo e tags."
                action={
                  <button className="btn btn-primary btn-sm" onClick={() => setShowTypePicker(true)}>
                    + Criar o primeiro card
                  </button>
                }
              />
            </li>
          )}
          {folderTree.map((node) => folderNode(node, 0))}
          {noFolderCards.length > 0 && (
            <li>
              <div className="flex items-center gap-1">
                <button
                  className="flex min-w-0 flex-1 items-center gap-2 rounded px-1 py-1.5 text-left hover:bg-raised"
                  onClick={() => toggleCollapsed('__none__')}
                  aria-expanded={!collapsed.has('__none__')}
                >
                  <span className="w-4 shrink-0 text-center text-muted" aria-hidden>
                    {collapsed.has('__none__') ? '▸' : '▾'}
                  </span>
                  <span className="min-w-0 flex-1 truncate font-medium text-muted">Sem pasta</span>
                  <span className="shrink-0 text-xs text-muted">{noFolderCards.length}</span>
                </button>
              </div>
              {!collapsed.has('__none__') && (
                <ul className="flex flex-col gap-2 py-1 pl-5">{noFolderCards.map(cardRow)}</ul>
              )}
            </li>
          )}
        </ul>
      )}
      {showTypePicker && (
        <TypePicker
          types={cardTypes}
          onClose={() => setShowTypePicker(false)}
          onPick={async (typeId) => {
            setShowTypePicker(false)
            const card = await createCard({ title: 'Novo card', typeId: typeId ?? undefined, folderId: folderFilter || undefined })
            selectCard(card.id)
          }}
        />
      )}
    </div>
  )
}
