import { useEffect, useRef, useState } from 'react'
import type { Card, CardSummary, CardContent, CardVersion, CharacterSheet, MediaItem, WorldCalendar } from '@atlas/core'
import { addMention, asDoc, cleanAliases, docInlineSegments, formatAliases, HEADING_SCALE, headingLevelOfLine, matchesCardQuery, matchingAlias, cardBaseImagePath, docText, extractTags, findTrigger, inventoryCandidates, inventoryOf, normalizeTag, removeMention, replaceRange, setBodyText, setTags, SHEET_TEMPLATES, templateAppliesToCardType, templateCardTypeNames, type TextTrigger, type TiptapNode } from '@atlas/core/browser'
import { useCardAutosave } from '../lib/autosave'
import { isVideoMedia, mediaUrl } from '../lib/media'
import { safeCall } from '../lib/safeApi'
import { useLocale, useT } from '../store/locale'
import { useUi } from '../store/ui'
import { usePlayerMode } from '../store/player'
import { useWorkspace } from '../store/workspace'
import { useAutoLinkIndex } from '../store/autoLink'
import { ConfirmButton, ConfirmDialog } from './ConfirmDialog'
import { DateFieldInput } from './DateFieldInput'
import { ImportByLink } from './ImportByLink'
import { MediaPickerModal } from './MediaPickerModal'
import { RepeatedWordsPanel } from './RepeatedWordsPanel'
import { FormattedTextNode, MentionLink } from './MentionHover'
import { RichTextEditor, type RichEditorHandle } from './RichTextEditor'
import { FormatToolbar } from './FormatToolbar'
import { PrintSheet } from './PrintSheet'
import { CardPicker, CardPickerField } from './CardPicker'
import { CommaListInput } from './CommaListInput'
import { FindReplaceBar } from './FindReplaceBar'
import { FontSizeControl } from './FontSizeControl'
import { useScreenFontSize } from '../store/fontSize'
import { useCardRename } from './RenameCard'
import { ScriptRenderButton } from './ScriptRenderModal'
import { CardDecorButton } from './CardDecorPicker'
import { cardDecorOf, coverAdjustOf, decorStickerPath, hasCoverAdjust, hasDecor, type CoverAdjust } from '@atlas/core/browser'
import { decorStyle } from '../lib/cardDecorStyle'
import { coverStyleOf } from '../lib/coverAdjustStyle'
import { CoverAdjustModal } from './CoverAdjustModal'
import { GuidedBuilderForCardButton } from './GuidedBuilders'

/**
 * Editor de card — Fase 1.
 * Título, tipo, pasta, campos do tipo, tags, texto e menções, tudo com o
 * autosave seguro da Fase 0 (status visível, nada se perde em silêncio).
 * O texto é editado num textarea simples; o documento Tiptap por baixo
 * preserva as menções e as tags.
 */
export function CardEditor({ card, onClose, onOpenCard, onOpenTag, onOpenSheet }: { card: Card; onClose: () => void; onOpenCard: (id: string) => void; onOpenTag: (tag: string) => void; onOpenSheet: (sheetId: string) => void }) {
  const t = useT()
  // Modo jogador (0.6.28): só leitura — os dados já vêm filtrados do
  // main, e editar aqui gravaria o texto limpo por cima do segredo.
  const readOnly = usePlayerMode()
  const locale = useLocale((s) => s.locale)
  const { cardTypes, folders, cards, tags: worldTags, tagMeta, patchCardLocal, removeCard, addMediaItem } = useWorkspace()
  const saveLabel: Record<string, string> = {
    idle: '',
    dirty: t('cardeditor.save.editing'),
    saving: t('common.save.saving'),
    saved: t('cardeditor.save.saved'),
    error: t('cardeditor.save.error'),
  }
  const { stage, flush, status } = useCardAutosave(card.id)
  const textRef = useRef<RichEditorHandle | null>(null)
  const [textSelection, setTextSelection] = useState({ start: 0, end: 0 })

  const [title, setTitle] = useState(card.title)
  // Título gravado (1.0.32): editar o campo não salva direto — sair
  // do campo pede a confirmação do renomear propagando.
  const [savedTitle, setSavedTitle] = useState(card.title)
  const rename = useCardRename({
    cardId: card.id,
    worldId: card.worldId,
    flush,
    onRenamed: (renamed) => {
      setTitle(renamed.title)
      setSavedTitle(renamed.title)
      setAliasesText(formatAliases(renamed.aliases))
      setDoc(renamed.content)
      patchCardLocal(renamed.id, renamed)
    },
    onCancel: () => setTitle(savedTitle),
  })
  // Apelidos (0.6.48): texto do campo como foi digitado; o que salva
  // é a lista limpa (separada por vírgula).
  const [aliasesText, setAliasesText] = useState(() => formatAliases(card.aliases))
  const [doc, setDoc] = useState<CardContent>(card.content)
  const [properties, setProperties] = useState<Record<string, unknown>>(card.properties)
  const [mentions, setMentions] = useState<CardSummary[]>([])
  const [backlinks, setBacklinks] = useState<CardSummary[]>([])
  const [mentionPicker, setMentionPicker] = useState(false)
  const [newTag, setNewTag] = useState('')
  const [newFolderName, setNewFolderName] = useState('')
  // Sugestão ao digitar @ ou # dentro do texto (0.2.1).
  const [trigger, setTrigger] = useState<TextTrigger | null>(null)
  // Procurar e substituir neste texto (1.0.24): botão ou Ctrl+F.
  const [findOpen, setFindOpen] = useState(false)
  const cardFontSize = useScreenFontSize('card')
  const [triggerIndex, setTriggerIndex] = useState(0)
  // Capa do card (0.2.2): imagem, gif ou vídeo da biblioteca de mídia.
  const [coverItem, setCoverItem] = useState<MediaItem | null>(null)
  const [showCoverLibrary, setShowCoverLibrary] = useState(false)
  // Ajustar o enquadramento da capa (1.0.41): arrastar o foco e zoom.
  const [showCoverAdjust, setShowCoverAdjust] = useState(false)
  const coverFileRef = useRef<HTMLInputElement>(null)
  // Esc fecha o modal de escolher capa (0.6.2).
  useEffect(() => {
    if (!showCoverLibrary) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowCoverLibrary(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [showCoverLibrary])
  // Inventário do card (0.2.2): só cards do tipo Item.
  const [inventoryPickerOpen, setInventoryPickerOpen] = useState(false)
  // Imprimir ficha (0.4.0): prévia limpa da ficha do card.
  const [showPrint, setShowPrint] = useState(false)
  // Ficha do card (0.4.2): cópias ligadas a este card + bases para escolher.
  const [cardSheets, setCardSheets] = useState<CharacterSheet[]>([])
  const [sheetPickerOpen, setSheetPickerOpen] = useState(false)
  const [sheetBases, setSheetBases] = useState<CharacterSheet[]>([])
  // Calendário do mundo (0.4.4): o campo de data (ex.: Nascimento) usa os
  // meses do calendário; sem ele, o campo vira dia/mês/ano simples.
  const [calendar, setCalendar] = useState<WorldCalendar | null>(null)
  // Histórico de versões (0.6.1): snapshots do estado anterior a cada edição.
  const [versions, setVersions] = useState<CardVersion[]>([])
  const [showVersions, setShowVersions] = useState(false)
  const [viewingVersion, setViewingVersion] = useState<CardVersion | null>(null)
  const [versionToDelete, setVersionToDelete] = useState<CardVersion | null>(null)

  const loadVersions = async () => {
    const list = await safeCall(t('cardeditor.error.versionsLoad'), () => window.atlas.cards.versions(card.id))
    setVersions(list)
  }

  /** Restaura uma versão: grava a edição pendente antes, para não perder nada. */
  const restoreVersion = async (version: CardVersion) => {
    await flush()
    const restored = await safeCall(t('cardeditor.error.versionRestore'), () => window.atlas.cards.restoreVersion(version.id))
    setTitle(restored.title)
    setDoc(restored.content)
    setProperties(restored.properties)
    patchCardLocal(restored.id, restored)
    setViewingVersion(null)
    await loadVersions()
    useUi.getState().showToast(t('cardeditor.version.restored'))
  }

  const deleteVersion = async () => {
    if (!versionToDelete) return
    await safeCall(t('cardeditor.error.versionDelete'), () => window.atlas.cards.removeVersion(versionToDelete.id))
    setVersions((prev) => prev.filter((v) => v.id !== versionToDelete.id))
    setVersionToDelete(null)
  }

  const type = cardTypes.find((t) => t.id === card.typeId) ?? null
  const autoLink = useAutoLinkIndex(cards)
  const tags = extractTags(doc)
  const inventory = inventoryOf({ properties } as Card)
  const candidates = inventoryCandidates(cards, cardTypes, card.id).filter((c) => !inventory.includes(c.id))

  const loadLinks = async () => {
    const [m, b] = await Promise.all([
      safeCall(t('cardeditor.error.mentionsLoad'), () => window.atlas.cards.mentions(card.id)),
      safeCall(t('cardeditor.error.backlinksLoad'), () => window.atlas.cards.backlinks(card.id)),
    ])
    setMentions(m)
    setBacklinks(b)
  }

  /** Fichas ligadas a este card e as bases que servem para ele (0.4.2). */
  const loadSheets = async () => {
    const list = await safeCall(t('cardeditor.error.sheetsLoad'), () => window.atlas.fichas.list(card.worldId))
    setCardSheets(list.filter((s) => s.cardId === card.id))
    const typeName = type?.name ?? null
    setSheetBases(
      list.filter((s) => {
        if (s.cardId !== null) return false
        if (!s.templateId) return true // PDF/Excel importado serve para qualquer card
        const template = SHEET_TEMPLATES.find((tpl) => tpl.id === s.templateId)
        if (!template) return true
        return typeName !== null && templateAppliesToCardType(template, typeName)
      }),
    )
  }

  const chooseSheetBase = async (base: CharacterSheet) => {
    const copy = await safeCall(t('cardeditor.error.sheetCopy'), () => window.atlas.fichas.copy(base.id, { name: `Ficha de ${card.title}`, cardId: card.id }))
    setCardSheets((prev) => [...prev, copy])
    setSheetPickerOpen(false)
    onOpenSheet(copy.id)
  }

  useEffect(() => {
    setTitle(card.title)
    setSavedTitle(card.title)
    setAliasesText(formatAliases(card.aliases))
    setDoc(card.content)
    setProperties(card.properties)
    setShowCoverLibrary(false)
    setShowCoverAdjust(false)
    setInventoryPickerOpen(false)
    setSheetPickerOpen(false)
    setShowVersions(false)
    setViewingVersion(null)
    void loadLinks()
    void loadSheets()
    void loadVersions()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card.id])

  // Carrega a mídia da capa quando ela muda (ou some, ao remover).
  useEffect(() => {
    let alive = true
    if (!card.coverMediaId) {
      setCoverItem(null)
      return
    }
    safeCall(t('cardeditor.error.coverLoad'), () => window.atlas.media.get(card.coverMediaId!))
      .then((item) => {
        if (alive) setCoverItem(item)
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [card.coverMediaId])

  // Carrega o calendário do mundo quando o tipo tem campo de data (0.4.4).
  const hasDateField = type?.schema.some((f) => f.kind === 'date') ?? false
  useEffect(() => {
    if (!hasDateField) {
      setCalendar(null)
      return
    }
    let alive = true
    safeCall(t('cardeditor.error.calendarLoad'), () => window.atlas.calendar.get(card.worldId))
      .then((cal) => {
        if (alive) setCalendar(cal)
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [card.worldId, hasDateField])

  const setCover = (mediaId: string | null) => {
    // Foto nova (ou nenhuma): o enquadramento antigo não vale mais.
    const props = { ...properties }
    delete props.coverAdjust
    setProperties(props)
    stage({ coverMediaId: mediaId, properties: props })
    patchCardLocal(card.id, { coverMediaId: mediaId, properties: props })
    setShowCoverLibrary(false)
  }

  const saveCoverAdjust = (adjust: CoverAdjust) => {
    const props = { ...properties }
    if (hasCoverAdjust(adjust)) props.coverAdjust = adjust
    else delete props.coverAdjust
    setProperties(props)
    stage({ properties: props })
    patchCardLocal(card.id, { properties: props })
    setShowCoverAdjust(false)
  }

  const uploadCover = async (file: File) => {
    const path = window.atlas.media.getPathForFile(file)
    const item = await safeCall(t('cardeditor.error.mediaImport'), () =>
      window.atlas.media.store({ worldId: card.worldId, filePath: path }),
    )
    useWorkspace.getState().addMediaItem(item)
    setCover(item.id)
  }

  const setInventory = (next: string[]) => {
    const props = { ...properties, inventario: next }
    setProperties(props)
    stage({ properties: props })
    patchCardLocal(card.id, { properties: props })
  }

  const stageContent = (next: CardContent) => {
    setDoc(next)
    stage({ content: next })
    patchCardLocal(card.id, { content: next })
  }

  const onBodyChange = (text: string) => {
    stageContent(setBodyText(doc, text))
  }

  const onTagsChange = (nextTags: string[]) => {
    stageContent(setTags(doc, nextTags))
  }

  const onTypeChange = (typeId: string) => {
    const nextTypeId = typeId === '' ? null : typeId
    // Trocar o tipo descarta as propriedades do tipo antigo (a validação no
    // banco faria o mesmo); o editor já mostra os campos do tipo novo.
    const nextProps: Record<string, unknown> = {}
    // Decoração e enquadramento da capa não são do tipo: ficam.
    if (properties.decor !== undefined) nextProps.decor = properties.decor
    if (properties.coverAdjust !== undefined) nextProps.coverAdjust = properties.coverAdjust
    setProperties(nextProps)
    stage({ typeId: nextTypeId, properties: nextProps })
    patchCardLocal(card.id, { typeId: nextTypeId, properties: nextProps })
  }

  const onPropertyChange = (key: string, value: unknown) => {
    const next = { ...properties, [key]: value }
    setProperties(next)
    stage({ properties: next })
    patchCardLocal(card.id, { properties: next })
  }

  const addMentionTo = async (target: Pick<CardSummary, 'id' | 'title'>) => {
    stageContent(addMention(doc, target.id, target.title))
    setMentionPicker(false)
    await loadLinks()
  }

  const removeMentionOf = async (targetId: string) => {
    stageContent(removeMention(doc, targetId))
    await loadLinks()
  }

  const otherCardsAll = cards.filter((c) => c.id !== card.id)

  /* ---- sugestão ao digitar @ (card) ou # (tag) dentro do texto ---- */

  // Cards do mundo filtrados pelo que foi digitado depois do @.
  const triggerCards = trigger?.kind === 'mention' ? cards.filter((c) => c.id !== card.id && matchesCardQuery(c, trigger.query)).slice(0, 8) : []
  // Tags existentes filtradas + opção de criar a tag digitada.
  const knownTags = [...new Set([...worldTags.map((t) => t.tag), ...tags])]
  const triggerTags = trigger?.kind === 'tag' ? knownTags.filter((t) => t.toLowerCase().includes(trigger.query.toLowerCase())).slice(0, 8) : []
  const triggerTagCreate = trigger?.kind === 'tag' && normalizeTag(trigger.query) !== '' && !knownTags.includes(normalizeTag(trigger.query))
  // Criar card novo a partir do @ (1.0.13, item 24): só quando o nome
  // digitado ainda não é título nem apelido de card existente.
  const triggerCardCreate = trigger?.kind === 'mention' && trigger.query.trim() !== '' && !cards.some((c) => c.title.toLowerCase() === trigger.query.trim().toLowerCase() || (c.aliases ?? []).some((a) => a.toLowerCase() === trigger.query.trim().toLowerCase()))
  const triggerCount = trigger?.kind === 'mention' ? triggerCards.length + (triggerCardCreate ? 1 : 0) : triggerTags.length + (triggerTagCreate ? 1 : 0)

  const restoreCursor = (pos: number) => {
    requestAnimationFrame(() => {
      textRef.current?.setSelection(pos, pos)
    })
  }

  const insertTriggerMention = async (target: Pick<CardSummary, 'id' | 'title'>) => {
    if (!trigger) return
    // A menção entra NO TEXTO como `@Título` (0.2.2): o `setBodyText`
    // reconhece o `@rótulo` de volta e guarda o nó em linha, então o
    // textarea mostra `@Mago` e o backlink continua funcionando. Antes, o
    // nó ia para um parágrafo separado que o `docText` não mostrava — a
    // menção existia no banco, mas sumia do texto na tela.
    const body = docText(doc)
    // Se depois do cursor já há um espaço (a menção está no meio da frase),
    // não põe outro — senão ficariam dois espaços.
    const after = body[trigger.end]
    const replacement = after === ' ' || after === '\n' ? `@${target.title}` : `@${target.title} `
    const text = replaceRange(body, trigger.start, trigger.end, replacement)
    const next = setBodyText(addMention(doc, target.id, target.title), text)
    stageContent(next)
    const pos = trigger.start + target.title.length + 2
    setTrigger(null)
    restoreCursor(pos)
    await loadLinks()
  }

  const createAndLinkTriggerCard = async () => {
    if (!trigger || trigger.kind !== 'mention') return
    const title = trigger.query.trim()
    if (!title) return
    const created = await useWorkspace.getState().createCard({ title })
    await insertTriggerMention(created)
  }

  const insertTriggerTag = (tag: string) => {
    if (!trigger) return
    const clean = normalizeTag(tag)
    if (!clean) return
    // A tag entra NO TEXTO como `#tag` (0.2.2): o `setBodyText` reconhece
    // o `#rótulo` de volta e guarda o nó em linha, então o textarea mostra
    // `#vivo` e a tag aparece nos chips sem duplicar. Antes, o `#vivo`
    // digitado era apagado do texto e a tag ia só para o parágrafo final,
    // que o textarea não mostra — a tag existia, mas sumia do texto.
    const body = docText(doc)
    // Se depois do cursor já há um espaço (a tag está no meio da frase),
    // não põe outro — senão ficariam dois espaços.
    const after = body[trigger.end]
    const addedSpace = after !== ' ' && after !== '\n'
    const replacement = addedSpace ? `#${clean} ` : `#${clean}`
    const text = replaceRange(body, trigger.start, trigger.end, replacement)
    const next = setBodyText(doc, text, [clean])
    stageContent(next)
    const pos = trigger.start + clean.length + 1 + (addedSpace ? 1 : 0)
    setTrigger(null)
    restoreCursor(pos)
  }

  /**
   * Marca a seleção como trecho secreto `||…||` (0.6.28). Entra pela
   * API do editor rico (1.0.30): um Ctrl+Z desfaz a marcação inteira
   * e o Ctrl+Y refaz, como antes.
   */
  const markSecretExcerpt = () => {
    const el = textRef.current
    const body = docText(doc)
    const { start, end } = el ? el.getSelection() : { start: body.length, end: body.length }
    const selected = body.slice(start, end)
    const wrapped = selected ? `||${selected}||` : '||  ||'
    if (el) {
      el.replaceRange(start, end, wrapped, selected ? undefined : { start: start + 3, end: start + 3 })
      return
    }
    stageContent(setBodyText(doc, replaceRange(body, start, end, wrapped)))
    restoreCursor(selected ? end + 4 : start + 3)
  }

  const onTextKeyDown = (e: React.KeyboardEvent): boolean => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
      e.preventDefault()
      setFindOpen(true)
      return true
    }
    if (!trigger) return false
    if (e.key === 'Escape') {
      e.preventDefault()
      setTrigger(null)
      return true
    }
    if (triggerCount === 0) return false
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setTriggerIndex((i) => (i + 1) % triggerCount)
      return true
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setTriggerIndex((i) => (i - 1 + triggerCount) % triggerCount)
      return true
    } else if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault()
      if (trigger.kind === 'mention') {
        const target = triggerCards[triggerIndex]
        if (target) void insertTriggerMention(target)
        else if (triggerCardCreate) void createAndLinkTriggerCard()
      } else {
        if (triggerIndex < triggerTags.length) insertTriggerTag(triggerTags[triggerIndex])
        else if (triggerTagCreate) insertTriggerTag(trigger.query)
      }
      return true
    }
    return false
  }

  /* ---- texto único: @ azul e # laranja no próprio texto (0.6.31) ---- */

  // Antes eram dois textos: o textarea em cima e a "Leitura" colorida
  // embaixo repetindo tudo. Agora é um texto só — o editor pinta a
  // menção azul e a tag laranja no lugar, e passar o mouse abre o
  // cartãozinho. A leitura separada só continua no modo jogador
  // (só leitura, sem textarea).
  const renderPreviewNode = (node: TiptapNode, key: number, stripHeadingPrefix = false) => {
    if (node.type === 'mention') {
      const id = String(node.attrs?.id ?? '')
      const label = String(node.attrs?.label ?? '')
      return (
        <MentionLink
          key={key}
          target={{ kind: 'card', cardId: id }}
          label={label}
          currentCardId={card.id}
          onOpenCard={onOpenCard}
          onOpenTag={onOpenTag}
        />
      )
    }
    if (node.type === 'tagMention') {
      const label = normalizeTag(String(node.attrs?.label ?? ''))
      if (!label) return null
      return (
        <MentionLink
          key={key}
          target={{ kind: 'tag', tag: label }}
          label={`#${label}`}
          currentCardId={card.id}
          onOpenCard={onOpenCard}
          onOpenTag={onOpenTag}
        />
      )
    }
    if (node.type === 'text') {
      // Tamanho de trecho (1.0.30), segredo destacado e ligação
      // automática na leitura — os marcadores somem.
      return (
        <FormattedTextNode
          key={key}
          text={node.text ?? ''}
          currentCardId={card.id}
          onOpenCard={onOpenCard}
          onOpenTag={onOpenTag}
          secretTitle={t('cardeditor.secretExcerpt.hint')}
          stripHeadingPrefix={stripHeadingPrefix}
        />
      )
    }
    return null
  }

  const previewParagraphs = asDoc(doc).content ?? []

  /* ---- sugestão de tags no campo de tags (0.2.3) ---- */

  const [tagSuggestIndex, setTagSuggestIndex] = useState(0)
  // Tags existentes que começam com o que está sendo digitado (ex.: "hum"
  // sugere "humano"); se não houver nenhuma, o Enter cria a tag nova.
  const tagSuggestions = newTag.trim()
    ? knownTags.filter((t) => t.toLowerCase().startsWith(normalizeTag(newTag).toLowerCase()) && !tags.includes(t)).slice(0, 6)
    : []
  const addTagInput = (value: string) => {
    const clean = normalizeTag(value)
    if (!clean || tags.includes(clean)) return
    onTagsChange([...tags, clean])
    setNewTag('')
    setTagSuggestIndex(0)
  }

  const decor = cardDecorOf(properties)
  const decorSticker = decorStickerPath(decor.sticker)
  return (
    <div
      className="relative flex min-h-0 flex-1 flex-col gap-4 overflow-auto rounded-xl p-3 pr-1"
      style={decorStyle(decor, true)}
      data-card-editor-decor={hasDecor(decor) ? '' : undefined}
    >
      {decorSticker && (
        <img
          src={decorSticker}
          alt=""
          aria-hidden
          data-card-sticker
          className="pointer-events-none absolute right-3 top-10 z-10 h-16 w-16 object-contain opacity-90"
        />
      )}
      <div className="flex items-center justify-between gap-2">
        <button className="text-sm text-muted hover:text-ink" onClick={onClose}>
          {t('cardeditor.backHome')}
        </button>
        <span className="flex items-center gap-3">
          {!readOnly && (
            <CardDecorButton
              decor={cardDecorOf(properties)}
              onChange={(decor) => {
                const next = { ...properties }
                if (hasDecor(decor)) next.decor = decor
                else delete next.decor
                setProperties(next)
                stage({ properties: next })
                patchCardLocal(card.id, { properties: next })
              }}
            />
          )}
          {!readOnly && (
            <GuidedBuilderForCardButton
              key={card.id}
              cardId={card.id}
              worldId={card.worldId}
              title={savedTitle}
              doc={doc}
              properties={properties}
              typeIcon={type?.icon ?? null}
              onBeforeOpen={flush}
              onApplied={(updated) => {
                setTitle(updated.title)
                setSavedTitle(updated.title)
                setAliasesText(formatAliases(updated.aliases))
                setDoc(updated.content)
                setProperties(updated.properties)
                patchCardLocal(updated.id, updated)
                void loadLinks()
              }}
            />
          )}
          <ScriptRenderButton worldId={card.worldId} text={`${title}\n${docText(doc)}`} />
          <button className="rounded border border-line px-3 py-1.5 text-sm" onClick={() => setShowPrint(true)}>
            {t('cardeditor.printSheet')}
          </button>
          <span className={status === 'error' ? 'text-sm text-danger' : 'text-sm text-muted'} aria-live="polite">
            {readOnly ? t('player.readonly') : saveLabel[status]}
          </span>
        </span>
      </div>

      {/* Título, informações e capa (0.2.6): o título fica DENTRO da coluna
          da esquerda e termina antes da capa — antes ele ia até o fim da
          tela, passando por cima da área da capa. A capa pega o espaço
          liberado e fica mais larga e mais alta. */}
      <div className="flex items-start gap-4">
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <input
            className="rounded-lg bg-panel px-4 py-3 font-serif text-2xl text-ink outline-none"
            value={title}
            data-card-title
            onChange={(e) => setTitle(e.target.value)}
            onBlur={() => {
              if (readOnly) return
              if (title.trim() && title.trim() !== savedTitle) rename.requestRename(title)
              else setTitle(savedTitle)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur()
              if (e.key === 'Escape') setTitle(savedTitle)
            }}
            aria-label={t('cardeditor.titleAria')}
            readOnly={readOnly}
          />
          <div className="flex flex-wrap gap-3">
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-muted">{t('cardeditor.type')}</span>
            <select
              className="rounded bg-panel px-3 py-2 outline-none"
              value={card.typeId ?? ''}
              onChange={(e) => onTypeChange(e.target.value)}
              aria-label={t('cardeditor.type')}
              disabled={readOnly}
            >
              <option value="">{t('common.noType')}</option>
              {cardTypes.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-muted">{t('cardeditor.folder')}</span>
          <span className="flex gap-1">
            <select
              className="rounded bg-panel px-3 py-2 outline-none"
              value={card.folderId ?? ''}
              onChange={(e) => {
                const folderId = e.target.value === '' ? null : e.target.value
                stage({ folderId })
                patchCardLocal(card.id, { folderId })
              }}
              aria-label={t('cardeditor.folder')}
              disabled={readOnly}
            >
              <option value="">{t('cards.folder.none')}</option>
              {folders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
            <input
              className="w-28 rounded bg-panel px-2 py-2 text-sm outline-none"
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              placeholder={t('cardeditor.newFolderPlaceholder')}
              aria-label={t('cardeditor.newFolderAria')}
              disabled={readOnly}
              onKeyDown={async (e) => {
                if (e.key === 'Enter' && newFolderName.trim()) {
                  const created = await useWorkspace.getState().createFolder(newFolderName.trim())
                  setNewFolderName('')
                  stage({ folderId: created.id })
                  patchCardLocal(card.id, { folderId: created.id })
                }
              }}
            />
          </span>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-muted">{t('cardeditor.status')}</span>
          <select
            className="rounded bg-panel px-3 py-2 outline-none"
            value={card.status}
            onChange={(e) => {
              const status = e.target.value === 'rascunho' ? 'rascunho' : 'canon'
              stage({ status })
              patchCardLocal(card.id, { status })
            }}
            aria-label={t('cardeditor.status')}
            disabled={readOnly}
          >
            <option value="canon">{t('cardeditor.status.canon')}</option>
            <option value="rascunho">{t('cardeditor.status.draft')}</option>
          </select>
        </label>
        {!readOnly && (
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-muted">{t('cardobject.secret')}</span>
            <button
              type="button"
              aria-pressed={card.secret}
              title={t('cardeditor.secret.title')}
              className={`rounded px-3 py-2 text-sm ${card.secret ? 'bg-accent text-accent-ink' : 'bg-panel hover:bg-raised'}`}
              onClick={() => {
                stage({ secret: !card.secret })
                patchCardLocal(card.id, { secret: !card.secret })
              }}
            >
              {card.secret ? t('cardeditor.secret.on') : t('cardeditor.secret.off')}
            </button>
          </label>
        )}
        </div>
        {(!readOnly || aliasesText.trim() !== '') && (
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-muted">{t('cardeditor.aliases')}</span>
          <input
            data-card-aliases
            className="rounded bg-panel px-3 py-2 outline-none"
            value={aliasesText}
            onChange={(e) => {
              setAliasesText(e.target.value)
              const aliases = cleanAliases(e.target.value)
              stage({ aliases })
              patchCardLocal(card.id, { aliases })
            }}
            placeholder={t('cardeditor.aliasesPlaceholder')}
            aria-label={t('cardeditor.aliases')}
            readOnly={readOnly}
          />
          {!readOnly && <span className="text-xs text-muted">{t('cardeditor.aliasesHint')}</span>}
        </label>
        )}
      {type && type.schema.length > 0 && (
        <fieldset className="rounded-lg border border-line p-4" disabled={readOnly}>
          <legend className="px-2 text-sm text-muted">{type.name}</legend>
          <div className="flex flex-col gap-3">
            {type.schema.map((field) => (
              <label key={field.key} className="flex flex-col gap-1 text-sm">
                <span className="text-muted">{field.label}</span>
                {field.kind === 'select' ? (
                  <select
                    className="rounded bg-panel px-3 py-2 outline-none"
                    value={String(properties[field.key] ?? '')}
                    onChange={(e) => onPropertyChange(field.key, e.target.value || undefined)}
                  >
                    <option value="">—</option>
                    {(field.options ?? []).map((o) => (
                      <option key={o} value={o}>
                        {o}
                      </option>
                    ))}
                  </select>
                ) : field.kind === 'number' ? (
                  <input
                    type="number"
                    className="rounded bg-panel px-3 py-2 outline-none"
                    value={properties[field.key] == null ? '' : String(properties[field.key])}
                    onChange={(e) => onPropertyChange(field.key, e.target.value === '' ? undefined : Number(e.target.value))}
                  />
                ) : field.kind === 'card' ? (
                  <CardPickerField
                    cards={cards.filter((c) => c.id !== card.id)}
                    value={typeof properties[field.key] === 'string' ? String(properties[field.key]) : null}
                    noneLabel="—"
                    ariaLabel={field.label}
                    dataAttr={`field-${field.key}`}
                    onPick={(picked) => onPropertyChange(field.key, picked?.id)}
                  />
                ) : field.kind === 'chips' ? (
                  <CommaListInput
                    className="rounded bg-panel px-3 py-2 outline-none"
                    value={
                      Array.isArray(properties[field.key])
                        ? (properties[field.key] as string[])
                        : properties[field.key]
                          ? [String(properties[field.key])]
                          : []
                    }
                    placeholder={t('cardeditor.chipsPlaceholder')}
                    onChange={(items) => onPropertyChange(field.key, items)}
                  />
                ) : field.kind === 'date' ? (
                  <DateFieldInput calendar={calendar} value={properties[field.key]} onChange={(v) => onPropertyChange(field.key, v)} />
                ) : (
                  <input
                    className="rounded bg-panel px-3 py-2 outline-none"
                    value={String(properties[field.key] ?? '')}
                    onChange={(e) => onPropertyChange(field.key, e.target.value || undefined)}
                  />
                )}
              </label>
            ))}
          </div>
        </fieldset>
      )}
        </div>
        {/* Capa à direita (0.2.4, maior na 0.2.6): imagem de verdade ao lado
            das informações, não uma faixa larga em cima do editor. A largura
            é proporcional ao painel (38%, entre 224 e 384px): com largura
            fixa de 384px, em janelas de 1280px o painel de detalhes só tem
            ~560px e a coluna da esquerda ficava espremida a ~130px — o
            título mostrava só "Pati". */}
        <div className="w-[38%] min-w-56 max-w-96 shrink-0">
          <span className="text-sm text-muted">{t('cardeditor.cover')}</span>
          <div className="mt-1 overflow-hidden rounded-lg border border-line bg-panel">
            {coverItem ? (
              isVideoMedia(coverItem) ? (
                <video src={mediaUrl(coverItem.filePath)} className="h-72 w-full object-cover" controls preload="metadata" />
              ) : (
                <img src={mediaUrl(coverItem.filePath)} alt={`Capa de ${card.title}`} className="h-72 w-full object-cover" style={coverStyleOf(properties)} data-card-cover />
              )
            ) : cardBaseImagePath(type) ? (
              /* Sem foto: a imagem base do tipo (0.6.25); colocar foto troca. */
              <img src={cardBaseImagePath(type)!} alt="" data-card-base-image className="h-72 w-full object-cover" />
            ) : (
              <div className="flex h-72 w-full items-center justify-center px-3 text-center text-sm text-muted">{t('cardeditor.noCover')}</div>
            )}
          </div>
        {!readOnly && (<div className="mt-2 flex flex-wrap gap-2">
          <input
            ref={coverFileRef}
            type="file"
            accept="image/png,image/jpeg,image/gif,image/webp,image/avif,video/mp4,video/webm,video/quicktime,video/x-m4v"
            className="hidden"
            aria-label={t('cardeditor.uploadCoverAria')}
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file) void uploadCover(file)
              e.target.value = ''
            }}
          />
          <button className="rounded bg-raised px-3 py-1.5 text-sm" onClick={() => coverFileRef.current?.click()}>
            {t('cardeditor.uploadCover')}
          </button>
          <button className="rounded bg-raised px-3 py-1.5 text-sm" onClick={() => setShowCoverLibrary((v) => !v)}>
            {t('cardeditor.chooseFromLibrary')}
          </button>
          {coverItem && !isVideoMedia(coverItem) && (
            <button className="rounded bg-raised px-3 py-1.5 text-sm" data-adjust-cover onClick={() => setShowCoverAdjust(true)}>
              {t('cardeditor.adjustCover')}
            </button>
          )}
          {coverItem && (
            <button className="rounded border border-line px-3 py-1.5 text-sm text-muted hover:text-danger" onClick={() => setCover(null)}>
              {t('cardeditor.removeCover')}
            </button>
          )}
        </div>)}
        {!readOnly && (<div className="mt-2">
          {/* Capa importada por link (0.6.6): a mídia nova entra na lista
              do mundo antes de virar capa — sem isso, o pin, os
              Destaques e a lista não achavam a capa (ela só aparecia na
              tela do card, que carrega por id) até o mundo recarregar. O
              mesmo vale para o envio de arquivo (`uploadCover`). */}
          <ImportByLink
            worldId={card.worldId}
            onImported={(item) => {
              addMediaItem(item)
              setCover(item.id)
            }}
          />
        </div>)}
        </div>
      </div>
      {/* Escolher capa da biblioteca (0.6.2): abre um MODAL GRANDE com a
          biblioteca inteira (grade, busca e filtro) — antes a biblioteca
          era renderizada espremida numa faixinha de 320px dentro do
          editor (a grade de 5 colunas, a barra de pastas de 288px e o
          importar-por-link não cabiam e ficavam cortados). */}
      {showCoverAdjust && coverItem && !isVideoMedia(coverItem) && (
        <CoverAdjustModal
          src={mediaUrl(coverItem.filePath)}
          initial={coverAdjustOf(properties)}
          onSave={saveCoverAdjust}
          onClose={() => setShowCoverAdjust(false)}
        />
      )}
      {showCoverLibrary && (
        <MediaPickerModal
          title={t('cardeditor.coverLibraryTitle')}
          currentId={card.coverMediaId}
          onPick={(item) => {
            if (item) setCover(item.id)
            setShowCoverLibrary(false)
          }}
          onClose={() => setShowCoverLibrary(false)}
        />
      )}
      {!readOnly && findOpen && (
        <FindReplaceBar textareaRef={textRef} text={docText(doc)} onClose={() => setFindOpen(false)} />
      )}
      {!readOnly && (
      // Não é <label> (1.0.38): com botões e editor dentro, soltar o
      // clique no texto entregava o foco ao primeiro botão do label
      // (Marcar trecho secreto) e só dava para escrever segurando o
      // mouse. O editor já tem aria-label próprio.
      <div className="relative flex flex-col gap-1 text-sm">
        <span className="flex flex-wrap items-center gap-2">
          <span className="text-muted">{t('cardeditor.text')}</span>
          <button
            type="button"
            className="rounded-full border border-line px-3 py-1 text-xs"
            title={t('cardeditor.secretExcerpt.title')}
            onMouseDown={(e) => {
              e.preventDefault()
              markSecretExcerpt()
            }}
          >
            {t('cardeditor.secretExcerpt')}
          </button>
          <span className="text-xs text-muted">{t('cardeditor.secretExcerpt.hint')}</span>
          <button
            type="button"
            className="rounded-full border border-line px-3 py-1 text-xs"
            title={t('find.open.title')}
            onMouseDown={(e) => {
              e.preventDefault()
              setFindOpen((open) => !open)
            }}
          >
            {t('find.open')}
          </button>
          <FormatToolbar editorRef={textRef} text={docText(doc)} selection={textSelection} />
          <FontSizeControl screen="card" />
        </span>
        <RichTextEditor
          ref={textRef}
          spellCheck
          lang={locale}
          segments={docInlineSegments(doc, { autoLink, excludeCardId: card.id })}
          currentCardId={card.id}
          onOpenCard={onOpenCard}
          onOpenTag={onOpenTag}
          boxClassName="rounded-lg bg-panel"
          className="h-64 min-h-40 resize-y px-4 py-3 font-serif leading-relaxed"
          style={{ fontSize: cardFontSize }}
          value={docText(doc)}
          onTextChange={(text, cursor) => {
            onBodyChange(text)
            // Sugestão fechada + menção completa no texto: continuar
            // escrevendo é frase comum e não reabre o @ (1.0.39).
            // Com a sugestão aberta, digitando nome novo com espaços,
            // criar card pelo @ continua possível.
            const knownMentions = trigger
              ? undefined
              : cards.flatMap((c) => [c.title, ...(c.aliases ?? [])])
            const found = findTrigger(text, cursor, knownMentions)
            setTrigger(found)
            setTriggerIndex(0)
          }}
          onKeyDown={onTextKeyDown}
          onSelect={(start, end) => setTextSelection({ start, end })}
          onBlur={() => {
            // Deixa o clique na sugestão acontecer antes de fechar.
            window.setTimeout(() => setTrigger(null), 150)
          }}
          placeholder={t('cardeditor.textPlaceholder')}
          aria-label={t('cardeditor.textAria')}
        />
        {trigger && triggerCount > 0 && (
          <div data-trigger-suggestions className="absolute left-0 top-full z-20 mt-1 max-h-48 w-full overflow-auto rounded-lg border border-line bg-raised shadow-lg">
            {trigger.kind === 'mention' ? (
              <ul>
                {triggerCards.map((c, i) => (
                  <li key={c.id}>
                    <button
                      className={`w-full px-3 py-2 text-left text-sm ${i === triggerIndex ? 'bg-accent text-accent-ink' : 'hover:bg-panel'}`}
                      onMouseDown={(e) => {
                        e.preventDefault()
                        void insertTriggerMention(c)
                      }}
                    >
                      @{c.title}
                      {matchingAlias(c, trigger.query) && (
                        <span className="opacity-70"> · {t('cardeditor.aliases')}: {matchingAlias(c, trigger.query)}</span>
                      )}
                    </button>
                  </li>
                ))}
                {triggerCardCreate && (
                  <li>
                    <button
                      className={`w-full px-3 py-2 text-left text-sm font-medium ${triggerCards.length === triggerIndex ? 'bg-accent text-accent-ink' : 'hover:bg-panel'}`}
                      data-create-link-card
                      onMouseDown={(e) => {
                        e.preventDefault()
                        void createAndLinkTriggerCard()
                      }}
                    >
                      {t('common.createAndLinkCard', { title: trigger.query.trim() })}
                    </button>
                  </li>
                )}
              </ul>
            ) : (
              <ul>
                {triggerTags.map((tag, i) => (
                  <li key={tag}>
                    <button
                      className={`w-full px-3 py-2 text-left text-sm ${i === triggerIndex ? 'bg-accent text-accent-ink' : 'hover:bg-panel'}`}
                      onMouseDown={(e) => {
                        e.preventDefault()
                        insertTriggerTag(tag)
                      }}
                    >
                      #{tag}
                    </button>
                  </li>
                ))}
                {triggerTagCreate && (
                  <li>
                    <button
                      className={`w-full px-3 py-2 text-left text-sm ${triggerTags.length === triggerIndex ? 'bg-accent text-accent-ink' : 'hover:bg-panel'}`}
                      onMouseDown={(e) => {
                        e.preventDefault()
                        insertTriggerTag(trigger.query)
                      }}
                    >
                      {t('cardeditor.createTag', { tag: normalizeTag(trigger.query) })}
                    </button>
                  </li>
                )}
              </ul>
            )}
          </div>
        )}
      </div>
      )}

      {!readOnly && <p className="-mt-2 text-xs text-muted">{t('cardeditor.readingHint')}</p>}
      {!readOnly && <RepeatedWordsPanel text={docText(doc)} />}

      {/* Modo jogador: sem textarea, o texto único é a leitura — menção
          azul e tag laranja em linha, com cartãozinho no hover. */}
      {readOnly && (
      <div>
        <span className="text-sm text-muted">{t('cardeditor.reading')}</span>
        <div className="mt-1 whitespace-pre-wrap rounded-lg bg-panel px-4 py-3 font-serif leading-relaxed" style={{ fontSize: cardFontSize }}>
          {previewParagraphs.length === 0 || previewParagraphs.every((p) => (p.content ?? []).length === 0) ? (
            <span className="text-muted">{t('cardeditor.nothingWritten')}</span>
          ) : (
            previewParagraphs.map((p, i) => {
              const firstText = (p.content ?? []).find((n) => n.type === 'text')?.text ?? ''
              const heading = headingLevelOfLine(firstText)
              return (
                <p
                  key={i}
                  className="min-h-6"
                  data-heading={heading ?? undefined}
                  style={
                    heading
                      ? { fontSize: `${HEADING_SCALE[heading]}em`, fontWeight: 600, lineHeight: 1.3 }
                      : undefined
                  }
                >
                  {(p.content ?? []).map((n, j) => renderPreviewNode(n, j, heading !== null && j === 0))}
                </p>
              )
            })
          )}
        </div>
        <p className="mt-1 text-xs text-muted">{t('cardeditor.readingHint')}</p>
      </div>
      )}

      <div>
        <span className="text-sm text-muted">{t('cardeditor.tags')}</span>
        <div className="relative mt-1 flex flex-wrap items-center gap-1.5">
          {tags.map((tag) => {
            const description = tagMeta.find((m) => m.tag === tag)?.description
            return (
              <span key={tag} className="inline-flex items-center gap-1 rounded-full bg-raised px-3 py-1 text-sm" title={description ? `#${tag} — ${description}` : undefined}>
                <button className="font-medium text-tag hover:underline" onClick={() => onOpenTag(tag)} title={t('cardeditor.goToTags')}>
                  #{tag}
                </button>
                {!readOnly && (
                  <button className="text-muted hover:text-danger" onClick={() => onTagsChange(tags.filter((x) => x !== tag))} aria-label={t('cardeditor.removeTag', { tag })}>
                    ×
                  </button>
                )}
              </span>
            )
          })}
          {!readOnly && (<input
            className="w-32 rounded-full bg-panel px-3 py-1 text-sm outline-none"
            value={newTag}
            onChange={(e) => {
              setNewTag(e.target.value)
              setTagSuggestIndex(0)
            }}
            placeholder={t('cardeditor.addTagPlaceholder')}
            aria-label={t('cardeditor.addTagAria')}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setNewTag('')
                return
              }
              if (e.key === 'ArrowDown' && tagSuggestions.length > 0) {
                e.preventDefault()
                setTagSuggestIndex((i) => (i + 1) % tagSuggestions.length)
                return
              }
              if (e.key === 'ArrowUp' && tagSuggestions.length > 0) {
                e.preventDefault()
                setTagSuggestIndex((i) => (i - 1 + tagSuggestions.length) % tagSuggestions.length)
                return
              }
              if (e.key === 'Enter' && newTag.trim()) {
                e.preventDefault()
                if (tagSuggestions.length > 0) addTagInput(tagSuggestions[tagSuggestIndex])
                else addTagInput(newTag)
              }
            }}
            onBlur={() => {
              // Deixa o clique na sugestão acontecer antes de fechar.
              window.setTimeout(() => setNewTag(''), 150)
            }}
          />
          )}
          {!readOnly && tagSuggestions.length > 0 && newTag.trim() && (
            <div className="absolute left-0 top-full z-20 mt-1 max-h-48 w-56 overflow-auto rounded-lg border border-line bg-raised shadow-lg">
              <ul>
                {tagSuggestions.map((tag, i) => (
                  <li key={tag}>
                    <button
                      className={`w-full px-3 py-2 text-left text-sm ${i === tagSuggestIndex ? 'bg-accent text-accent-ink' : 'hover:bg-panel'}`}
                      onMouseDown={(e) => {
                        e.preventDefault()
                        addTagInput(tag)
                      }}
                    >
                      #{tag}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
        <p className="mt-1 text-xs text-muted">{t('cardeditor.tagsHint')}</p>
      </div>

      <div>
        <span className="text-sm text-muted">{t('cardeditor.mentions')}</span>
        <div className="mt-1 flex flex-wrap items-center gap-1.5">
          {mentions.map((m) => (
            <span key={m.id} className="inline-flex items-center gap-1 rounded-full bg-raised px-3 py-1 text-sm">
              <button className="hover:underline" onClick={() => onOpenCard(m.id)}>
                @{m.title}
              </button>
              {!readOnly && (
                <button className="text-muted hover:text-danger" onClick={() => void removeMentionOf(m.id)} aria-label={t('cardeditor.removeMention', { title: m.title })}>
                  ×
                </button>
              )}
            </span>
          ))}
          {!readOnly && (
            <button className="rounded-full border border-line px-3 py-1 text-sm" data-link-card-button onClick={() => setMentionPicker((v) => !v)}>
              {t('cardeditor.addMention')}
            </button>
          )}
        </div>
        {!readOnly && mentionPicker && (
          <div className="mt-2">
            <CardPicker
              cards={otherCardsAll}
              placeholder={t('cardeditor.mentionSearchPlaceholder')}
              ariaLabel={t('cardeditor.mentionSearchAria')}
              limit={8}
              autoFocus
              dataAttr="mention"
              onPick={(picked) => { if (picked) void addMentionTo(picked) }}
            />
          </div>
        )}
      </div>

      {backlinks.length > 0 && (
        <div>
          <span className="text-sm text-muted">{t('cardeditor.mentionedBy')}</span>
          <ul className="mt-1 flex flex-col gap-1">
            {backlinks.map((b) => (
              <li key={b.id}>
                <button className="rounded px-3 py-1.5 text-sm hover:bg-raised" onClick={() => onOpenCard(b.id)}>
                  ← {b.title}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Inventário do card (0.2.2): só entram cards do tipo Item. Um Item
          único que já está no inventário de outro card não aparece nas
          opções — item único não pode estar em dois inventários. */}
      <div>
        <span className="text-sm text-muted">{t('cardeditor.inventory')}</span>
        <div className="mt-1 flex flex-wrap items-center gap-1.5">
          {inventory.length === 0 && <span className="text-sm text-muted">{t('cardeditor.inventoryEmpty')}</span>}
          {inventory.map((id) => {
            const item = cards.find((c) => c.id === id)
            if (!item) return null
            return (
              <span key={id} className="inline-flex items-center gap-1 rounded-full bg-raised px-3 py-1 text-sm">
                <button className="hover:underline" onClick={() => onOpenCard(id)}>
                  {item.title}
                </button>
                {!readOnly && (<button
                  className="text-muted hover:text-danger"
                  onClick={() => setInventory(inventory.filter((x) => x !== id))}
                  aria-label={t('cardeditor.removeFromInventory', { title: item.title })}
                >
                  ×
                </button>)}
              </span>
            )
          })}
          {!readOnly && (
            <button className="rounded-full border border-line px-3 py-1 text-sm" onClick={() => setInventoryPickerOpen((v) => !v)}>
              {t('cardeditor.addItem')}
            </button>
          )}
        </div>
        {!readOnly && inventoryPickerOpen && (
          <div className="mt-2">
            {candidates.length === 0 ? (
              <p className="rounded-lg border border-line bg-panel px-3 py-2 text-sm text-muted">{t('cardeditor.noItemsAvailable')}</p>
            ) : (
              <CardPicker
                cards={candidates}
                dataAttr="inventory"
                onPick={(picked) => {
                  if (!picked) return
                  setInventory([...inventory, picked.id])
                  setInventoryPickerOpen(false)
                }}
              />
            )}
          </div>
        )}
      </div>

      {/* Ficha do card (0.4.2): a base não é editada direto — "Escolher
          ficha" cria uma cópia com o nome do card, vinculada a ele, e é
          a cópia que se edita. A base continua intacta na seção Fichas. */}
      <div>
        <span className="text-sm text-muted">{t('cardeditor.sheet')}</span>
        <div className="mt-1 flex flex-col gap-1.5">
          {cardSheets.length === 0 && <span className="text-sm text-muted">{t('cardeditor.noSheets')}</span>}
          {cardSheets.map((sheet) => (
            <button key={sheet.id} className="w-fit rounded-lg border border-line bg-panel px-3 py-2 text-left text-sm hover:bg-raised" onClick={() => onOpenSheet(sheet.id)}>
              <span className="block font-medium">{sheet.name}</span>
              <span className="block text-xs text-muted">
                {sheet.kind === 'simples' ? t('cardeditor.sheetKind.simple') : sheet.kind === 'planilha' ? t('cardeditor.sheetKind.spreadsheet') : t('cardeditor.sheetKind.pdf')} · {t('cardeditor.sheetOpen')}
              </span>
            </button>
          ))}
          {!readOnly && (
            <button className="w-fit rounded-full border border-line px-3 py-1 text-sm" onClick={() => setSheetPickerOpen((v) => !v)}>
              {t('cardeditor.chooseSheet')}
            </button>
          )}
        </div>
        {!readOnly && sheetPickerOpen && (
          <div className="mt-2 rounded-lg border border-line bg-panel p-2">
            {sheetBases.length === 0 ? (
              <p className="px-3 py-2 text-sm text-muted">
                {type ? t('cardeditor.noSheetBasesTyped', { name: type.name }) : t('cardeditor.noSheetBases')}
              </p>
            ) : (
              <>
                <p className="px-3 py-2 text-sm text-muted">
                  {type
                    ? t('cardeditor.sheetPickerTyped', { name: type.name })
                    : t('cardeditor.sheetPickerNoType')}
                </p>
                <ul className="max-h-40 overflow-auto">
                  {sheetBases.map((base) => {
                    const template = base.templateId ? SHEET_TEMPLATES.find((t) => t.id === base.templateId) : null
                    return (
                      <li key={base.id}>
                        <button
                          className="w-full rounded px-3 py-2 text-left text-sm hover:bg-raised"
                          onClick={() => void chooseSheetBase(base)}
                          aria-label={t('cardeditor.useSheetBase', { name: base.name })}
                        >
                          <span className="block font-medium">{base.name}</span>
                          <span className="block text-xs text-muted">
                            {base.kind === 'simples' ? t('cardeditor.sheetKind.simple') : base.kind === 'planilha' ? t('cardeditor.sheetKind.spreadsheet') : t('cardeditor.sheetKind.pdf')}
                            {template?.cardTypes?.length ? t('cardeditor.sheetForTypes', { types: templateCardTypeNames(locale, template).join(locale === 'en' ? ' or ' : ' ou ') }) : ''}
                          </span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </>
            )}
          </div>
        )}
      </div>

      {/* Histórico de versões (0.6.1): o estado do card antes de cada
          edição relevante. Ver mostra o texto e as propriedades da versão;
          Restaurar volta o card para ela (e guarda o estado atual como
          versão, para dar para voltar atrás); Excluir apaga só a versão. */}
      {!readOnly && (<div>
        <span className="text-sm text-muted">{t('cardeditor.versions')}</span>
        <div className="mt-1">
          <button
            className="rounded border border-line px-3 py-1.5 text-sm"
            onClick={() => void (async () => { await loadVersions(); setShowVersions((v) => !v) })()}
          >
            {showVersions ? t('cardeditor.versionsHide') : t('cardeditor.versionsShow', { count: versions.length })}
          </button>
        </div>
        {showVersions && (
          <div className="mt-2 flex flex-col gap-2 rounded-xl border border-line bg-panel p-3">
            {versions.length === 0 ? (
              <p className="text-sm text-muted">{t('cardeditor.noVersions')}</p>
            ) : (
              versions.map((v) => (
                <div key={v.id} className="rounded bg-raised px-3 py-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm">
                        {new Date(v.createdAt).toLocaleString(locale, { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                        {v.title ? ` · ${v.title}` : ''}
                      </p>
                      <p className="truncate text-xs text-muted">
                        {docText(v.content).slice(0, 80)}
                        {docText(v.content).length > 80 ? '…' : ''}
                      </p>
                    </div>
                    <span className="flex shrink-0 gap-2">
                      <button className="rounded border border-line px-3 py-1 text-sm" onClick={() => setViewingVersion(viewingVersion?.id === v.id ? null : v)}>
                        {viewingVersion?.id === v.id ? t('common.close') : t('cardeditor.versionView')}
                      </button>
                      <button className="rounded border border-line px-3 py-1 text-sm" onClick={() => void restoreVersion(v)}>
                        {t('cardeditor.versionRestore')}
                      </button>
                      <button
                        className="rounded border border-line px-3 py-1 text-sm text-danger"
                        onClick={() => setVersionToDelete(v)}
                        aria-label={t('cardeditor.deleteVersionAria', { date: new Date(v.createdAt).toLocaleString(locale) })}
                      >
                        {t('common.delete')}
                      </button>
                    </span>
                  </div>
                  {viewingVersion?.id === v.id && (
                    <div className="mt-2 border-t border-line pt-2">
                      <p className="whitespace-pre-wrap text-sm">{docText(v.content) || t('cardeditor.noText')}</p>
                      {Object.keys(v.properties).length > 0 && (
                        <ul className="mt-2 flex flex-col gap-1 text-xs text-muted">
                          {Object.entries(v.properties).filter(([key]) => key !== 'decor').map(([key, value]) => (
                            <li key={key}>
                              {key}: {String(value ?? '')}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}
      </div>)}
      {!readOnly && versionToDelete !== null && (
        <ConfirmDialog
          title={t('cardeditor.deleteVersionTitle')}
          message={t('cardeditor.deleteVersionMessage', { date: new Date(versionToDelete.createdAt).toLocaleString(locale) })}
          confirmLabel={t('cardeditor.deleteVersionConfirm')}
          onCancel={() => setVersionToDelete(null)}
          onConfirm={() => void deleteVersion()}
        />
      )}

      {!readOnly && (<div className="mt-auto border-t border-line pt-4">
        <ConfirmButton
          label={t('cardeditor.deleteCard')}
          confirmLabel={t('cardeditor.confirmDeleteCard')}
          className="rounded border border-danger px-3 py-2 text-sm text-danger"
          onConfirm={() => {
            void removeCard(card.id)
            onClose()
          }}
        />
      </div>)}

      {rename.dialog}
      {showPrint && (
        <PrintSheet
          card={{ ...card, title, content: doc, properties }}
          onClose={() => setShowPrint(false)}
        />
      )}
    </div>
  )
}
