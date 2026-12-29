import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  CARD_VIEW_MODES,
  CARD_VIEW_SETTING_KEY,
  cardBoardGroupFields,
  cardBoardMovePatch,
  cardBaseImagePath,
  cardColumnText,
  cardShortDetail,
  cardTableColumnKey,
  cardTableColumns,
  filterCardsForView,
  groupCardsForBoard,
  groupCardsForCustomBoard,
  nextCardSort,
  parseCardViewMode,
  sortCardsForView,
  stripSecretText,
  type CardBoardGrouping,
  type CardSort,
  type CardTableColumn,
  type CardViewMode,
} from '@atlas/core/browser'
import type { CardSummary, CardStatus, CardType, CustomBoardsData, IpcResult } from '@atlas/core'
import { isVideoMedia, mediaUrl, thumbUrl } from '../lib/media'
import { safeCall } from '../lib/safeApi'
import { TypeFallback } from '../lib/typeGlyphs'
import { coverStyleOf } from '../lib/coverAdjustStyle'
import { useLocale, useT } from '../store/locale'
import { usePlayerMode } from '../store/player'
import { useWorkspace } from '../store/workspace'
import { useConfirm } from './ConfirmDialog'
import { CreateCardButton } from './CreateCardButton'
import { GuidedBuildersButton } from './GuidedBuilders'
import { TagsView } from './TagsView'
import { Tabs } from './Fields'
import { VirtualGrid } from './VirtualList'

/**
 * Visões dos cards (0.6.49, item 1 aprovado pelo laderic vendo a
 * imagem de referência): na seção de Cards, abas **Lista** (a de
 * sempre, com pastas e o editor ao lado) | **Tabela** (foto circular,
 * nome, colunas das propriedades do tipo e selo Canon/Rascunho,
 * ordenando pelo título da coluna) | **Quadro** (colunas Canon/
 * Rascunho — ou por propriedade de escolha do tipo — com arrastar
 * salvando; desde a 0.6.52 também quadros livres criados pela
 * pessoa, com colunas dela, ao lado dos automáticos) | **Galeria** (grade de fotos). A escolha de visão fica
 * lembrada nas configurações do app; abrir um card mostra a Lista com
 * o editor (sem apagar a visão lembrada). No modo jogador a lista já
 * vem sem secretos e o Quadro não arrasta (a escrita também é
 * recusada no main). A lógica de filtrar/ordenar/agrupar/mover é pura
 * e testável em `@atlas/core` (`services/cardViews.ts`).
 */

const VIEW_ICONS: Record<CardViewMode, string> = {
  lista: '☰',
  tabela: '▦',
  quadro: '▥',
  galeria: '▧',
  tags: '#',
}

export function CardsSection({ children, selectedTag, openTagsSignal }: { children: ReactNode; selectedTag?: string | null; openTagsSignal?: number }) {
  const t = useT()
  const selectedCardId = useWorkspace((s) => s.selectedCardId)
  const setTagFilter = useWorkspace((s) => s.setTagFilter)
  const [view, setView] = useState<CardViewMode>('lista')
  // Abrir um card (daqui ou de outra seção) mostra a Lista com o
  // editor, sem apagar a visão lembrada: a aba continua valendo para
  // a próxima vez que a pessoa escolher uma visão.
  const [forcedList, setForcedList] = useState(() => selectedCardId !== null)
  // Clicar numa tag fora daqui abre os Cards já na visão Tags
  // (1.0.6), sem apagar a visão lembrada.
  const [forcedTags, setForcedTags] = useState(false)
  const effective: CardViewMode = forcedTags ? 'tags' : forcedList ? 'lista' : view

  useEffect(() => {
    let alive = true
    window.atlas.appSettings
      .get(CARD_VIEW_SETTING_KEY)
      .then((result) => {
        if (alive && result.ok) setView(parseCardViewMode(result.data))
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [])

  // Card selecionado de fora (Ctrl+K, outra seção) com uma visão
  // aberta: volta para a Lista para o editor aparecer.
  const prevSelected = useRef(selectedCardId)
  useEffect(() => {
    if (selectedCardId !== prevSelected.current) {
      prevSelected.current = selectedCardId
      if (selectedCardId !== null) {
        setForcedList(true)
        setForcedTags(false)
      }
    }
  }, [selectedCardId])

  useEffect(() => {
    if (openTagsSignal) {
      setForcedTags(true)
      setForcedList(false)
    }
  }, [openTagsSignal])

  const pickView = (next: CardViewMode) => {
    setView(next)
    setForcedList(false)
    setForcedTags(false)
    void window.atlas.appSettings.set(CARD_VIEW_SETTING_KEY, next).catch(() => undefined)
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      {/* Criar card é a ação principal da seção: o botão fica no topo,
          ao lado das abas, igual nas quatro visões (1.0.1 — antes só
          a Lista tinha, e nas outras não dava para criar). */}
      <div className="flex flex-wrap items-center gap-2">
        <Tabs
          variant="boxed"
          ariaLabel={t('cards.view.aria')}
          value={effective}
          onChange={pickView}
          dataAttr="data-card-view-tab"
          items={CARD_VIEW_MODES.map((mode) => ({
            id: mode,
            label: (
              <>
                <span aria-hidden>{VIEW_ICONS[mode]} </span>
                {t(`cards.view.${mode}`)}
              </>
            ),
          }))}
        />
        <span className="flex-1" />
        <GuidedBuildersButton />
        <CreateCardButton />
      </div>
      {effective === 'lista' ? (
        children
      ) : effective === 'tags' ? (
        <TagsView
          selectedTag={selectedTag}
          onOpenTag={(tag) => {
            // Ver cards filtra e volta para a Lista, sem sair dos Cards.
            setTagFilter(tag)
            pickView('lista')
          }}
        />
      ) : (
        <CardViewsBody view={effective} onOpenCard={() => setForcedList(true)} />
      )}
    </div>
  )
}

/* ---------------- peças compartilhadas ---------------- */

/** Foto circular do card: capa, imagem base do tipo ou a letra inicial. */
function CardPhoto({ card, type, size = 44 }: { card: CardSummary; type?: CardType | null; size?: number }) {
  const media = useWorkspace((s) => s.media)
  const cover = card.coverMediaId ? media.find((m) => m.id === card.coverMediaId) : undefined
  const style = { width: size, height: size }
  const ring = 'shrink-0 rounded-full border-2 border-line object-cover'
  if (cover) {
    return isVideoMedia(cover) ? (
      <video src={mediaUrl(cover.filePath)} className={ring} style={style} preload="metadata" muted draggable={false} />
    ) : (
      <span className="relative shrink-0 overflow-hidden rounded-full border-2 border-line" style={style}>
        <img src={thumbUrl(cover.filePath, 128)} alt="" className="absolute inset-0 h-full w-full object-cover" style={coverStyleOf(card.properties)} loading="lazy" draggable={false} data-card-cover />
      </span>
    )
  }
  const base = cardBaseImagePath(type)
  if (base) return <img src={base} alt="" data-card-base-image className={ring} style={style} loading="lazy" draggable={false} />
  return (
    <span
      className="flex shrink-0 items-center justify-center rounded-full border-2 border-line font-serif"
      style={{ ...style, background: type?.color ?? 'var(--raised)', color: 'var(--text)', fontSize: size * 0.42 }}
      aria-hidden
    >
      <TypeFallback icon={type?.icon} initial={card.title.trim().charAt(0).toUpperCase() || '?'} size={Math.round(size * 0.55)} />
    </span>
  )
}

/** Selo Canon (verde) / Rascunho (âmbar), como na referência. */
function StatusBadge({ status }: { status: CardStatus }) {
  const t = useT()
  return (
    <span
      data-card-status-badge={status}
      className={`inline-block shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
        status === 'canon' ? 'bg-emerald-600/20 text-emerald-800 dark:text-emerald-300' : 'bg-amber-500/25 text-amber-900 dark:text-amber-300'
      }`}
    >
      {status === 'canon' ? t('cards.view.status.canon') : t('cards.view.status.draft')}
    </span>
  )
}

/* ---------------- corpo: filtros + Tabela/Quadro/Galeria ---------------- */

function CardViewsBody({ view, onOpenCard }: { view: Exclude<CardViewMode, 'lista' | 'tags'>; onOpenCard: () => void }) {
  const t = useT()
  const locale = useLocale((s) => s.locale)
  const readOnly = usePlayerMode()
  const {
    cards, cardTypes, folders, tags, selectCard, patchCardLocal, ensureMediaItems, media, activeWorldId,
    searchQuery: query, setSearchQuery: setQuery, searchResults, runSearch,
    typeFilter, setTypeFilter, folderFilter, setFolderFilter, tagFilter, setTagFilter,
    statusFilter, setStatusFilter, clearCardFilters,
  } = useWorkspace()
  // Busca e filtros são os mesmos da Lista (1.0.10, item 10): trocar
  // de visão não perde nada. 'todos' | 'sem-tipo' | id do tipo.
  const typeChoice = typeFilter === null ? 'todos' : typeFilter === '' ? 'sem-tipo' : typeFilter
  const setTypeChoice = (value: string) => setTypeFilter(value === 'todos' ? null : value === 'sem-tipo' ? '' : value)
  const filtersActive = query.trim() !== '' || typeFilter !== null || folderFilter !== null || tagFilter !== null || statusFilter !== null
  const [sort, setSort] = useState<CardSort>({ key: 'title', direction: 'asc' })
  const [groupFieldKey, setGroupFieldKey] = useState<string | null>(null)
  // Janela virtual da Tabela (1.0.17, item 18): só as linhas visíveis
  // são desenhadas, com espaçadores segurando a altura total.
  const [tableScroll, setTableScroll] = useState(0)
  const [tableViewport, setTableViewport] = useState(600)
  const tableRaf = useRef(0)
  // Quadros livres (0.6.52): os quadros da pessoa, ao lado dos
  // automáticos. `selectedBoardId` null = quadro automático.
  const [customBoards, setCustomBoards] = useState<CustomBoardsData | null>(null)
  const [selectedBoardId, setSelectedBoardId] = useState<string | null>(null)
  const [boardForm, setBoardForm] = useState<
    | { kind: 'new-board' | 'rename-board' | 'new-column'; name: string }
    | { kind: 'rename-column'; columnId: string; name: string }
    | null
  >(null)

  // Carrega os quadros livres ao abrir o Quadro (e recarrega ao
  // trocar de mundo ou ligar/desligar o modo jogador, para a leitura
  // vir filtrada na origem).
  useEffect(() => {
    if (view !== 'quadro' || !activeWorldId) return
    let alive = true
    window.atlas.cardBoards
      .list(activeWorldId)
      .then((result) => {
        if (alive && result.ok) setCustomBoards(result.data)
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [view, activeWorldId, readOnly])

  // O quadro escolhido fica lembrado (como a visão): ligar o modo
  // jogador remonta a seção, e o quadro não pode "sumir" para o
  // automático bem na hora de mostrar aos jogadores.
  useEffect(() => {
    let alive = true
    window.atlas.appSettings
      .get('cards.board')
      .then((result) => {
        if (alive && result.ok && result.data) setSelectedBoardId(result.data)
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [])

  const pickBoard = (boardId: string | null) => {
    setSelectedBoardId(boardId)
    void window.atlas.appSettings.set('cards.board', boardId ?? '').catch(() => undefined)
  }

  useEffect(() => {
    void ensureMediaItems(cards.map((c) => c.coverMediaId))
  }, [cards, media, ensureMediaItems])

  // A busca é a mesma da Lista (texto inteiro): roda o FTS também
  // daqui, para o resultado acompanhar a troca de visão.
  useEffect(() => {
    if (!query.trim()) return
    const timer = window.setTimeout(() => void runSearch(query), 300)
    return () => window.clearTimeout(timer)
  }, [query, runSearch])

  // Filtro novo volta a Tabela para o topo (mundo grande).
  useEffect(() => {
    setTableScroll(0)
  }, [view, query, typeChoice, folderFilter, tagFilter, statusFilter, sort])

  const selectedType = useMemo(
    () => (typeChoice !== 'todos' && typeChoice !== 'sem-tipo' ? cardTypes.find((ct) => ct.id === typeChoice) ?? null : null),
    [cardTypes, typeChoice],
  )
  const typeOf = (card: CardSummary) => cardTypes.find((ct) => ct.id === card.typeId) ?? null
  const cardsById = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards])
  const ctx = useMemo(() => ({ types: cardTypes, cardsById }), [cardTypes, cardsById])

  const filtered = useMemo(() => {
    // Com resultado do FTS (busca da Lista), a base é ele; sem ele,
    // nome/apelido na hora, como antes.
    const base = query.trim() && searchResults ? searchResults : cards
    return filterCardsForView(base, {
      query: query.trim() && searchResults ? '' : query,
      typeId: typeFilter === null ? undefined : typeFilter === '' ? null : typeFilter,
      tag: tagFilter,
      status: statusFilter,
      folderId: folderFilter === null ? undefined : folderFilter === '' ? null : folderFilter,
    })
  }, [cards, searchResults, query, typeFilter, folderFilter, tagFilter, statusFilter])

  const columns = useMemo(() => cardTableColumns(selectedType), [selectedType])
  const sorted = useMemo(
    () => sortCardsForView(filtered, sort, columns, ctx, locale),
    [filtered, sort, columns, ctx, locale],
  )

  const groupFields = useMemo(() => cardBoardGroupFields(selectedType), [selectedType])
  const grouping: CardBoardGrouping = useMemo(() => {
    const field = groupFieldKey ? groupFields.find((f) => f.key === groupFieldKey) : undefined
    return field ? { kind: 'property', field } : { kind: 'status' }
  }, [groupFields, groupFieldKey])
  const boardColumns = useMemo(() => groupCardsForBoard(sorted, grouping), [sorted, grouping])

  // Quadro livre selecionado (se ele ainda existe) e as colunas dele
  // com os cards dentro — "Sem coluna" primeiro.
  const selectedBoard = useMemo(
    () => customBoards?.boards.find((b) => b.id === selectedBoardId) ?? null,
    [customBoards, selectedBoardId],
  )
  const customColumns = useMemo(() => {
    if (!selectedBoard || !customBoards) return []
    return groupCardsForCustomBoard(
      sorted,
      customBoards.columns.filter((c) => c.boardId === selectedBoard.id),
      customBoards.placements.filter((p) => p.boardId === selectedBoard.id),
    )
  }, [selectedBoard, customBoards, sorted])

  const runBoardAction = async (action: () => Promise<IpcResult<CustomBoardsData>>) => {
    try {
      const data = await safeCall(t('cards.view.board.error'), action)
      setCustomBoards(data)
      return data
    } catch {
      return null
    }
  }

  const submitBoardForm = async () => {
    if (!boardForm || readOnly) return
    const name = boardForm.name.trim()
    if (!name) return
    if (boardForm.kind === 'new-board') {
      if (!activeWorldId) return
      const data = await runBoardAction(() => window.atlas.cardBoards.create(activeWorldId, name))
      const created = data?.boards[data.boards.length - 1]
      if (created) pickBoard(created.id)
    } else if (boardForm.kind === 'rename-board' && selectedBoard) {
      await runBoardAction(() => window.atlas.cardBoards.rename(selectedBoard.id, name))
    } else if (boardForm.kind === 'new-column' && selectedBoard) {
      await runBoardAction(() => window.atlas.cardBoards.createColumn(selectedBoard.id, name))
    } else if (boardForm.kind === 'rename-column') {
      await runBoardAction(() => window.atlas.cardBoards.renameColumn(boardForm.columnId, name))
    }
    setBoardForm(null)
  }

  const [askConfirm, confirmDialog] = useConfirm()
  const removeBoard = async () => {
    if (!selectedBoard || readOnly) return
    if (!(await askConfirm({ title: t('common.delete'), message: t('cards.view.board.removeConfirm', { name: stripSecretText(selectedBoard.name) }), confirmLabel: t('common.delete') }))) return
    const data = await runBoardAction(() => window.atlas.cardBoards.remove(selectedBoard.id))
    if (data) pickBoard(null)
  }

  const removeColumn = async (columnId: string, name: string) => {
    if (readOnly) return
    if (!(await askConfirm({ title: t('common.delete'), message: t('cards.view.board.columnRemoveConfirm', { name }), confirmLabel: t('common.delete') }))) return
    await runBoardAction(() => window.atlas.cardBoards.removeColumn(columnId))
  }

  const moveCustomCard = async (card: CardSummary, targetKey: string) => {
    if (!selectedBoard || readOnly || !customBoards) return
    // Otimista: a posição muda na tela e o banco confirma; se falhar,
    // volta ao que era (o toast do safeCall avisa).
    const before = customBoards
    const placements = customBoards.placements.filter(
      (p) => !(p.boardId === selectedBoard.id && p.cardId === card.id),
    )
    if (targetKey !== '') {
      placements.push({
        boardId: selectedBoard.id,
        cardId: card.id,
        columnId: targetKey,
        seq: Number.MAX_SAFE_INTEGER,
        updatedAt: Date.now(),
      })
    }
    setCustomBoards({ ...customBoards, placements })
    const data = await runBoardAction(() =>
      window.atlas.cardBoards.moveCard(selectedBoard.id, card.id, targetKey === '' ? null : targetKey),
    )
    if (!data) setCustomBoards(before)
  }

  const openCard = (id: string) => {
    onOpenCard()
    selectCard(id)
  }

  const moveCard = async (card: CardSummary, targetKey: string) => {
    if (readOnly) return
    const patch = cardBoardMovePatch(card, grouping, targetKey)
    if (!patch) return
    const before = { status: card.status, properties: card.properties }
    patchCardLocal(card.id, patch)
    try {
      const updated = await safeCall(t('cards.view.moveError'), () => window.atlas.cards.update(card.id, patch))
      patchCardLocal(card.id, { status: updated.status, properties: updated.properties, updatedAt: updated.updatedAt })
    } catch {
      patchCardLocal(card.id, before)
    }
  }

  const columnLabel = (column: CardTableColumn): string =>
    column.kind === 'property' ? column.field.label : t(`cards.view.column.${column.kind}`)

  const sortHeader = (key: string, label: string) => (
    <button
      className="inline-flex items-center gap-1 font-semibold uppercase tracking-wide hover:text-accent-text"
      data-card-sort={key}
      aria-label={t('cards.view.sortAria', { column: label })}
      onClick={() => setSort((current) => nextCardSort(current, key))}
    >
      {label}
      <span aria-hidden className={sort.key === key ? '' : 'opacity-30'}>
        {sort.key === key ? (sort.direction === 'asc' ? '▲' : '▼') : '↕'}
      </span>
    </button>
  )

  const countText = t(filtered.length === 1 ? 'cards.view.count.one' : 'cards.view.count.other', { count: filtered.length })

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3" data-card-view={view}>
      {confirmDialog}
      {/* Filtros compartilhados com a Lista (1.0.10): busca, tipo, pasta, tag e status. */}
      <div className="flex flex-wrap items-center gap-2">
        <input
          className="min-w-52 flex-1 rounded bg-panel px-3 py-2 text-ink outline-none sm:max-w-72"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('cards.view.searchPlaceholder')}
          aria-label={t('cards.view.searchAria')}
          data-card-view-search
        />
        <select
          className="rounded bg-panel px-2 py-2 text-sm outline-none"
          value={typeChoice}
          onChange={(e) => setTypeChoice(e.target.value)}
          aria-label={t('cards.type.filterAria')}
          data-card-view-type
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
          className="rounded bg-panel px-2 py-2 text-sm outline-none"
          value={tagFilter ?? 'todas'}
          onChange={(e) => setTagFilter(e.target.value === 'todas' ? null : e.target.value)}
          aria-label={t('cards.tag.filterAria')}
          data-card-view-tag
        >
          <option value="todas">{t('cards.tag.all')}</option>
          {tags.map((tg) => (
            <option key={tg.tag} value={tg.tag}>
              #{tg.tag} ({tg.count})
            </option>
          ))}
        </select>
        <select
          className="rounded bg-panel px-2 py-2 text-sm outline-none"
          value={statusFilter ?? 'todos'}
          onChange={(e) => setStatusFilter(e.target.value === 'todos' ? null : (e.target.value as CardStatus))}
          aria-label={t('cards.status.filterAria')}
          data-card-view-status
        >
          <option value="todos">{t('cards.status.all')}</option>
          <option value="canon">{t('cards.status.canon')}</option>
          <option value="rascunho">{t('cards.status.draft')}</option>
        </select>
        <select
          className="rounded bg-panel px-2 py-2 text-sm outline-none"
          value={folderFilter === null ? 'todas' : folderFilter === '' ? 'sem-pasta' : folderFilter}
          onChange={(e) => setFolderFilter(e.target.value === 'todas' ? null : e.target.value === 'sem-pasta' ? '' : e.target.value)}
          aria-label={t('cards.folder.filterAria')}
          data-card-view-folder
        >
          <option value="todas">{t('cards.folder.all')}</option>
          <option value="sem-pasta">{t('cards.folder.none')}</option>
          {folders.map((f) => (
            <option key={f.id} value={f.id}>{f.name}</option>
          ))}
        </select>
        {filtersActive && (
          <button className="btn btn-ghost btn-sm" data-card-view-clear onClick={clearCardFilters}>
            {t('cards.view.clearFilters')}
          </button>
        )}
        {view === 'quadro' && (
          <>
            <label className="flex items-center gap-2 text-sm text-muted">
              {t('cards.view.board.pick')}
              <select
                className="rounded bg-panel px-2 py-2 text-sm text-ink outline-none"
                value={selectedBoard ? `board:${selectedBoard.id}` : grouping.kind === 'property' ? `prop:${grouping.field.key}` : 'status'}
                onChange={(e) => {
                  const value = e.target.value
                  setBoardForm(null)
                  if (value.startsWith('board:')) {
                    pickBoard(value.slice('board:'.length))
                  } else {
                    pickBoard(null)
                    setGroupFieldKey(value.startsWith('prop:') ? value.slice('prop:'.length) : null)
                  }
                }}
                aria-label={t('cards.view.board.pickAria')}
                data-card-board-pick
              >
                <option value="status">
                  {t('cards.view.board.automatic', { group: t('cards.view.groupBy.status') })}
                </option>
                {groupFields.map((field) => (
                  <option key={field.key} value={`prop:${field.key}`}>
                    {t('cards.view.board.automatic', { group: field.label })}
                  </option>
                ))}
                {(customBoards?.boards ?? []).map((board) => (
                  <option key={board.id} value={`board:${board.id}`}>
                    {stripSecretText(board.name)}
                  </option>
                ))}
              </select>
            </label>
            {!readOnly && (
              <button
                className="btn btn-ghost btn-sm"
                data-card-board-new
                onClick={() => setBoardForm({ kind: 'new-board', name: '' })}
              >
                {t('cards.view.board.new')}
              </button>
            )}
          </>
        )}
        <span className="ml-auto text-sm text-muted" data-card-view-count>
          {countText}
        </span>
      </div>

      {view === 'quadro' && boardForm && !readOnly && (
        <form
          className="flex flex-wrap items-center gap-2"
          data-card-board-form={boardForm.kind}
          onSubmit={(e) => {
            e.preventDefault()
            void submitBoardForm()
          }}
        >
          <input
            autoFocus
            className="min-w-64 rounded bg-panel px-3 py-2 text-ink outline-none"
            value={boardForm.name}
            onChange={(e) => setBoardForm({ ...boardForm, name: e.target.value })}
            placeholder={t(
              boardForm.kind === 'new-board'
                ? 'cards.view.board.newPlaceholder'
                : boardForm.kind === 'new-column'
                  ? 'cards.view.board.columnNewPlaceholder'
                  : 'cards.view.board.newPlaceholder',
            )}
            aria-label={t(
              boardForm.kind === 'new-board'
                ? 'cards.view.board.newAria'
                : boardForm.kind === 'rename-board'
                  ? 'cards.view.board.renameAria'
                  : boardForm.kind === 'new-column'
                    ? 'cards.view.board.columnNewAria'
                    : 'cards.view.board.columnRenameAria',
            )}
            data-card-board-form-input
          />
          <button type="submit" className="btn btn-sm" disabled={!boardForm.name.trim()}>
            {t(
              boardForm.kind === 'new-board'
                ? 'cards.view.board.create'
                : boardForm.kind === 'new-column'
                  ? 'cards.view.board.columnCreate'
                  : 'cards.view.board.save',
            )}
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setBoardForm(null)}>
            {t('cards.view.board.cancel')}
          </button>
        </form>
      )}

      {filtered.length === 0 && !(view === 'quadro' && selectedBoard) ? (
        <p className="py-10 text-center text-sm text-muted">{t('cards.view.empty')}</p>
      ) : view === 'tabela' ? (
        <>
          <div
            className="min-h-0 flex-1 overflow-auto rounded-xl border border-line bg-panel"
            data-virtual-list="cards-table"
            data-virtual-total={sorted.length}
            ref={(el) => {
              if (el && el.clientHeight && el.clientHeight !== tableViewport) setTableViewport(el.clientHeight)
            }}
            onScroll={(e) => {
              const top = e.currentTarget.scrollTop
              cancelAnimationFrame(tableRaf.current)
              tableRaf.current = requestAnimationFrame(() => setTableScroll(top))
            }}
          >
            <table className="w-full border-collapse text-left text-sm">
              <thead className="sticky top-0 bg-raised">
                <tr>
                  <th className="min-w-72 px-4 py-2.5">{sortHeader('title', t('cards.view.column.name'))}</th>
                  {columns.map((column) => (
                    <th key={cardTableColumnKey(column)} className="whitespace-nowrap px-4 py-2.5">
                      {sortHeader(cardTableColumnKey(column), columnLabel(column))}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(() => {
                  const ROW = 61
                  const start = Math.max(0, Math.floor(tableScroll / ROW) - 8)
                  const end = Math.min(sorted.length, Math.ceil((tableScroll + tableViewport) / ROW) + 8)
                  return (
                    <>
                      {start > 0 && (
                        <tr aria-hidden>
                          <td colSpan={columns.length + 1} style={{ height: start * ROW, padding: 0 }} />
                        </tr>
                      )}
                      {sorted.slice(start, end).map((card) => {
                  const type = typeOf(card)
                  const detail = [type?.name, ...card.aliases].filter(Boolean).join(' · ')
                  return (
                    <tr
                      key={card.id}
                      data-card-table-row={card.id}
                      className="cursor-pointer border-t border-line hover:bg-raised/60"
                      onClick={() => openCard(card.id)}
                    >
                      <td className="px-4 py-2">
                        <span className="flex items-center gap-3">
                          <CardPhoto card={card} type={type} />
                          <span className="min-w-0">
                            <span className="block truncate font-serif text-base font-medium" data-card-table-title>
                              {stripSecretText(card.title)}
                              {card.secret && <span className="ml-2 align-middle font-sans text-xs">{t('cardobject.secret')}</span>}
                            </span>
                            {detail && <span className="block truncate text-xs text-muted">{stripSecretText(detail)}</span>}
                          </span>
                        </span>
                      </td>
                      {columns.map((column) => (
                        <td key={cardTableColumnKey(column)} className="whitespace-nowrap px-4 py-2 align-middle">
                          {column.kind === 'status' ? (
                            <StatusBadge status={card.status} />
                          ) : column.kind === 'updated' ? (
                            new Date(card.updatedAt).toLocaleDateString(locale)
                          ) : (
                            cardColumnText(card, column, ctx) || <span className="text-muted">—</span>
                          )}
                        </td>
                      ))}
                    </tr>
                  )
                      })}
                      {end < sorted.length && (
                        <tr aria-hidden>
                          <td colSpan={columns.length + 1} style={{ height: (sorted.length - end) * ROW, padding: 0 }} />
                        </tr>
                      )}
                    </>
                  )
                })()}
              </tbody>
            </table>
          </div>
        </>
      ) : view === 'quadro' ? (
        selectedBoard ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <p className="min-w-0 flex-1 text-sm text-muted">
                {readOnly ? t('cards.view.boardHintPlayer') : t('cards.view.board.hint')}
              </p>
              {!readOnly && (
                <>
                  <button
                    className="btn btn-ghost btn-sm"
                    data-card-board-rename
                    onClick={() => setBoardForm({ kind: 'rename-board', name: selectedBoard.name })}
                  >
                    {t('cards.view.board.rename')}
                  </button>
                  <button className="btn btn-ghost btn-sm" data-card-board-remove onClick={() => void removeBoard()}>
                    {t('cards.view.board.remove')}
                  </button>
                </>
              )}
            </div>
            <BoardColumns
              columns={customColumns}
              readOnly={readOnly}
              typeOf={typeOf}
              detailOf={(card) => cardShortDetail(card, typeOf(card), ctx)}
              onOpenCard={openCard}
              onMoveCard={(card, targetKey) => void moveCustomCard(card, targetKey)}
              showStatusBadge
              columnLabel={(column) => (column.key === '' ? t('cards.view.board.noColumn') : column.label)}
              dotClass={() => 'bg-accent'}
              headerActions={(column) =>
                readOnly || column.key === '' ? null : (
                  <span className="flex shrink-0 items-center gap-0.5">
                    <button
                      className="rounded px-1 text-muted hover:bg-raised hover:text-ink"
                      aria-label={t('cards.view.board.columnMoveLeft', { name: column.label })}
                      data-card-board-column-left={column.key}
                      onClick={() => void runBoardAction(() => window.atlas.cardBoards.moveColumn(column.key, 'left'))}
                    >
                      ←
                    </button>
                    <button
                      className="rounded px-1 text-muted hover:bg-raised hover:text-ink"
                      aria-label={t('cards.view.board.columnMoveRight', { name: column.label })}
                      data-card-board-column-right={column.key}
                      onClick={() => void runBoardAction(() => window.atlas.cardBoards.moveColumn(column.key, 'right'))}
                    >
                      →
                    </button>
                    <button
                      className="rounded px-1 text-muted hover:bg-raised hover:text-ink"
                      aria-label={t('cards.view.board.columnRename', { name: column.label })}
                      data-card-board-column-rename={column.key}
                      onClick={() => setBoardForm({ kind: 'rename-column', columnId: column.key, name: column.label })}
                    >
                      ✎
                    </button>
                    <button
                      className="rounded px-1 text-muted hover:bg-raised hover:text-ink"
                      aria-label={t('cards.view.board.columnRemove', { name: column.label })}
                      data-card-board-column-remove={column.key}
                      onClick={() => void removeColumn(column.key, column.label)}
                    >
                      🗑
                    </button>
                  </span>
                )
              }
              footer={
                readOnly ? null : (
                  <section className="flex w-80 shrink-0 flex-col rounded-xl border border-dashed border-line bg-panel/40 p-3">
                    <button
                      className="btn btn-ghost btn-sm self-start"
                      data-card-board-column-new
                      onClick={() => setBoardForm({ kind: 'new-column', name: '' })}
                    >
                      {t('cards.view.board.columnNew')}
                    </button>
                  </section>
                )
              }
            />
          </>
        ) : (
          <>
            <p className="text-sm text-muted">{readOnly ? t('cards.view.boardHintPlayer') : t('cards.view.boardHint')}</p>
            <BoardColumns
              columns={boardColumns}
              readOnly={readOnly}
              typeOf={typeOf}
              detailOf={(card) => cardShortDetail(card, typeOf(card), ctx)}
              onOpenCard={openCard}
              onMoveCard={(card, targetKey) => void moveCard(card, targetKey)}
              showStatusBadge={grouping.kind !== 'status'}
              columnLabel={(column) =>
                grouping.kind === 'status'
                  ? column.key === 'canon'
                    ? t('cards.view.status.canon')
                    : t('cards.view.status.draft')
                  : column.key === ''
                    ? t('cards.view.noValue')
                    : column.label
              }
              dotClass={(column) =>
                grouping.kind === 'status'
                  ? column.key === 'canon'
                    ? 'bg-emerald-600'
                    : 'bg-amber-500'
                  : 'bg-accent'
              }
            />
          </>
        )
      ) : (
        <>
          <VirtualGrid
            items={sorted}
            getKey={(card) => card.id}
            minItemWidth={180}
            estimateRowHeight={270}
            gap={12}
            className="pr-1"
            dataVirtualList="cards-gallery"
            resetKey={`${query}|${typeChoice}|${folderFilter}|${tagFilter}|${statusFilter}|${sort.key}|${sort.direction}`}
            renderItem={(card) => {
              const type = typeOf(card)
              const cover = card.coverMediaId ? media.find((m) => m.id === card.coverMediaId) : undefined
              const excerpt = card.excerpt
              return (
                <div>
                  <button
                    className="block w-full overflow-hidden rounded-xl border border-line bg-panel text-left hover:border-accent"
                    data-card-gallery-item={card.id}
                    aria-label={t('cards.view.openAria', { title: card.title })}
                    onClick={() => openCard(card.id)}
                  >
                    <span className="relative block h-44 w-full overflow-hidden bg-raised">
                      {cover ? (
                        isVideoMedia(cover) ? (
                          <video src={mediaUrl(cover.filePath)} className="absolute inset-0 h-full w-full object-cover" preload="metadata" muted />
                        ) : (
                          <img src={thumbUrl(cover.filePath, 512)} alt="" className="absolute inset-0 h-full w-full object-cover" style={coverStyleOf(card.properties)} loading="lazy" data-card-cover />
                        )
                      ) : cardBaseImagePath(type) ? (
                        <img src={cardBaseImagePath(type)!} alt="" data-card-base-image className="absolute inset-0 h-full w-full object-cover" loading="lazy" />
                      ) : (
                        <span className="flex h-full w-full items-center justify-center font-serif text-6xl text-muted" aria-hidden>
                          {card.title.trim().charAt(0).toUpperCase() || '?'}
                        </span>
                      )}
                      <span className="absolute right-2 top-2 rounded-full bg-panel/90 shadow-sm">
                        <StatusBadge status={card.status} />
                      </span>
                      {card.tags.length > 0 && (
                        <span className="absolute left-2 top-2 flex max-w-[70%] flex-wrap gap-1">
                          {card.tags.slice(0, 3).map((tag) => (
                            <span key={tag} className="rounded-full bg-black/60 px-2 py-0.5 text-xs text-white">
                              #{tag}
                            </span>
                          ))}
                        </span>
                      )}
                    </span>
                    <span className="block px-3 py-2">
                      <span className="block text-xs uppercase tracking-wide text-muted">{type?.name ?? t('common.noType')}</span>
                      <span className="block truncate font-serif text-lg leading-tight">
                        {stripSecretText(card.title)}
                        {card.secret && <span className="ml-2 align-middle font-sans text-xs">{t('cardobject.secret')}</span>}
                      </span>
                      {excerpt && <span className="mt-0.5 block truncate text-xs text-muted">{excerpt.slice(0, 80)}</span>}
                    </span>
                  </button>
                </div>
              )
            }}
          />
        </>
      )}
    </div>
  )
}

/* ---------------- Quadro: colunas com arrastar de verdade ---------------- */

interface DragState {
  cardId: string
  x: number
  y: number
  overKey: string | null
}

function BoardColumns({
  columns,
  readOnly,
  typeOf,
  detailOf,
  onOpenCard,
  onMoveCard,
  showStatusBadge,
  columnLabel,
  dotClass,
  headerActions,
  footer,
}: {
  columns: ReturnType<typeof groupCardsForBoard<CardSummary>>
  readOnly: boolean
  typeOf: (card: CardSummary) => CardType | null
  detailOf: (card: CardSummary) => string
  onOpenCard: (id: string) => void
  onMoveCard: (card: CardSummary, targetKey: string) => void
  /** Selo Canon/Rascunho no cartão (fora do quadro por status). */
  showStatusBadge: boolean
  columnLabel: (column: ReturnType<typeof groupCardsForBoard<CardSummary>>[number]) => string
  dotClass: (column: ReturnType<typeof groupCardsForBoard<CardSummary>>[number]) => string
  /** Botões no cabeçalho da coluna (quadro livre: mover/renomear/apagar). */
  headerActions?: (column: ReturnType<typeof groupCardsForBoard>[number]) => ReactNode
  /** Bloco depois da última coluna (quadro livre: "+ Nova coluna"). */
  footer?: ReactNode
}) {
  const t = useT()
  const [drag, setDrag] = useState<DragState | null>(null)
  const pressRef = useRef<{ card: CardSummary; startX: number; startY: number; active: boolean; moved: boolean; cancelled: boolean } | null>(null)

  // Esc cancela o arrasto no meio: soltar depois não muda nada.
  useEffect(() => {
    if (!drag) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && pressRef.current) {
        pressRef.current.cancelled = true
        setDrag(null)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [drag])

  const onPointerDown = (card: CardSummary) => (e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0) return
    pressRef.current = { card, startX: e.clientX, startY: e.clientY, active: false, moved: false, cancelled: false }
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const onPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const press = pressRef.current
    if (!press || press.cancelled) return
    if (Math.hypot(e.clientX - press.startX, e.clientY - press.startY) >= 6) press.moved = true
    // No modo jogador arrastar não move — e também não vira clique
    // ao soltar longe: só toque curto abre o card.
    if (readOnly) return
    if (!press.active && !press.moved) return
    press.active = true
    const over = document
      .elementFromPoint(e.clientX, e.clientY)
      ?.closest<HTMLElement>('[data-board-column]')
    setDrag({ cardId: press.card.id, x: e.clientX, y: e.clientY, overKey: over?.dataset.boardColumn ?? null })
  }

  const finishPress = (cancelled: boolean) => {
    const press = pressRef.current
    pressRef.current = null
    const current = drag
    setDrag(null)
    if (!press || cancelled || press.cancelled) return
    if (!press.active) {
      if (!press.moved) onOpenCard(press.card.id)
      return
    }
    if (current && current.overKey !== null) onMoveCard(press.card, current.overKey)
  }

  const draggedCard = drag ? columns.flatMap((c) => c.cards).find((c) => c.id === drag.cardId) : undefined

  return (
    <div className="flex min-h-0 flex-1 items-start gap-3 overflow-x-auto pb-1" data-card-board>
      {columns.map((column) => (
        <section
          key={column.key || '__sem-valor__'}
          data-board-column={column.key}
          aria-label={columnLabel(column)}
          className={`flex max-h-full w-80 shrink-0 flex-col rounded-xl border bg-panel/70 ${
            drag && drag.overKey === column.key ? 'border-accent ring-2 ring-accent' : 'border-line'
          }`}
        >
          <header className="flex items-center gap-2 px-3 py-2.5">
            <span aria-hidden className={`h-2.5 w-2.5 shrink-0 rounded-full ${dotClass(column)}`} />
            <h3 className="min-w-0 flex-1 truncate font-serif text-lg">{columnLabel(column)}</h3>
            {headerActions?.(column)}
            <span className="shrink-0 rounded-full bg-raised px-2 py-0.5 text-xs text-muted">{column.cards.length}</span>
          </header>
          <ul className="flex min-h-24 flex-col gap-2 overflow-y-auto px-2 pb-2">
            {column.cards.map((card) => {
              const type = typeOf(card)
              const detail = detailOf(card)
              return (
                <li key={card.id} style={{ contentVisibility: 'auto', containIntrinsicSize: 'auto 68px' }}>
                  <article
                    data-board-card={card.id}
                    role="button"
                    tabIndex={0}
                    aria-label={t('cards.view.openAria', { title: card.title })}
                    className={`flex select-none items-center gap-3 rounded-lg border border-line bg-panel p-2.5 text-left shadow-sm ${
                      readOnly ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing'
                    } ${drag?.cardId === card.id ? 'opacity-40' : ''}`}
                    onPointerDown={onPointerDown(card)}
                    onPointerMove={onPointerMove}
                    onPointerUp={() => finishPress(false)}
                    onPointerCancel={() => finishPress(true)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        onOpenCard(card.id)
                      }
                    }}
                  >
                    <CardPhoto card={card} type={type} size={48} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-serif text-base font-medium leading-tight">
                        {stripSecretText(card.title)}
                        {card.secret && <span className="ml-1 align-middle font-sans text-xs">{t('cardobject.secret')}</span>}
                      </span>
                      {(detail || type) && (
                        <span className="block truncate text-xs text-muted">
                          {stripSecretText(detail || type?.name || '')}
                        </span>
                      )}
                    </span>
                    {showStatusBadge && <StatusBadge status={card.status} />}
                    {!readOnly && columns.length > 1 && (
                      <select
                        className="shrink-0 rounded bg-raised px-1.5 py-1 text-xs outline-none"
                        aria-label={t('common.moveTo')}
                        data-card-move-to={card.id}
                        value=""
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => { if (e.target.value !== '__stay__') onMoveCard(card, e.target.value) }}
                      >
                        <option value="">{t('common.moveTo')}</option>
                        {columns.filter((c) => c.key !== column.key).map((c) => (
                          <option key={c.key || '__sem__'} value={c.key}>{columnLabel(c)}</option>
                        ))}
                      </select>
                    )}
                  </article>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
      {footer}
      {drag && draggedCard && (
        <div
          aria-hidden
          data-board-ghost
          className="pointer-events-none fixed z-50 flex w-64 items-center gap-3 rounded-lg border border-accent bg-panel p-2.5 shadow-xl"
          style={{ left: drag.x - 40, top: drag.y - 24 }}
        >
          <CardPhoto card={draggedCard} type={typeOf(draggedCard)} size={40} />
          <span className="min-w-0 truncate font-serif text-base font-medium">{stripSecretText(draggedCard.title)}</span>
        </div>
      )}
    </div>
  )
}
