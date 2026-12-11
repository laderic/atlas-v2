import { useEffect, useRef, useState } from 'react'
import type { Card, CardContent, CardVersion, CharacterSheet, MediaItem, WorldCalendar } from '@atlas/core'
import { addMention, asDoc, docText, extractTags, findTrigger, inventoryCandidates, inventoryOf, normalizeTag, removeMention, replaceRange, setBodyText, setTags, SHEET_TEMPLATES, type TextTrigger, type TiptapNode } from '@atlas/core/browser'
import { useCardAutosave } from '../lib/autosave'
import { isVideoMedia, mediaUrl } from '../lib/media'
import { safeCall } from '../lib/safeApi'
import { useUi } from '../store/ui'
import { useWorkspace } from '../store/workspace'
import { ConfirmButton, ConfirmDialog } from './ConfirmDialog'
import { DateFieldInput } from './DateFieldInput'
import { ImportByLink } from './ImportByLink'
import { MediaLibrary } from './MediaLibrary'
import { PrintSheet } from './PrintSheet'

const SAVE_LABEL: Record<string, string> = {
  idle: '',
  dirty: 'Editando…',
  saving: 'Salvando…',
  saved: 'Salvo',
  error: 'Não salvo — tente de novo',
}

/**
 * Editor de card — Fase 1.
 * Título, tipo, pasta, campos do tipo, tags, texto e menções, tudo com o
 * autosave seguro da Fase 0 (status visível, nada se perde em silêncio).
 * O texto é editado num textarea simples; o documento Tiptap por baixo
 * preserva as menções e as tags.
 */
export function CardEditor({ card, onClose, onOpenCard, onOpenTag, onOpenSheet }: { card: Card; onClose: () => void; onOpenCard: (id: string) => void; onOpenTag: (tag: string) => void; onOpenSheet: (sheetId: string) => void }) {
  const { cardTypes, folders, cards, tags: worldTags, tagMeta, patchCardLocal, removeCard, addMediaItem } = useWorkspace()
  const { stage, flush, status } = useCardAutosave(card.id)
  const textRef = useRef<HTMLTextAreaElement | null>(null)

  const [title, setTitle] = useState(card.title)
  const [doc, setDoc] = useState<CardContent>(card.content)
  const [properties, setProperties] = useState<Record<string, unknown>>(card.properties)
  const [mentions, setMentions] = useState<Card[]>([])
  const [backlinks, setBacklinks] = useState<Card[]>([])
  const [mentionPicker, setMentionPicker] = useState(false)
  const [mentionQuery, setMentionQuery] = useState('')
  const [newTag, setNewTag] = useState('')
  const [newFolderName, setNewFolderName] = useState('')
  // Sugestão ao digitar @ ou # dentro do texto (0.2.1).
  const [trigger, setTrigger] = useState<TextTrigger | null>(null)
  const [triggerIndex, setTriggerIndex] = useState(0)
  // Capa do card (0.2.2): imagem, gif ou vídeo da biblioteca de mídia.
  const [coverItem, setCoverItem] = useState<MediaItem | null>(null)
  const [showCoverLibrary, setShowCoverLibrary] = useState(false)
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
    const list = await safeCall('Não foi possível carregar as versões', () => window.atlas.cards.versions(card.id))
    setVersions(list)
  }

  /** Restaura uma versão: grava a edição pendente antes, para não perder nada. */
  const restoreVersion = async (version: CardVersion) => {
    await flush()
    const restored = await safeCall('Não foi possível restaurar a versão', () => window.atlas.cards.restoreVersion(version.id))
    setTitle(restored.title)
    setDoc(restored.content)
    setProperties(restored.properties)
    patchCardLocal(restored.id, restored)
    setViewingVersion(null)
    await loadVersions()
    useUi.getState().showToast('Versão restaurada — o estado anterior foi guardado como versão.')
  }

  const deleteVersion = async () => {
    if (!versionToDelete) return
    await safeCall('Não foi possível apagar a versão', () => window.atlas.cards.removeVersion(versionToDelete.id))
    setVersions((prev) => prev.filter((v) => v.id !== versionToDelete.id))
    setVersionToDelete(null)
  }

  const type = cardTypes.find((t) => t.id === card.typeId) ?? null
  const tags = extractTags(doc)
  const inventory = inventoryOf({ properties } as Card)
  const candidates = inventoryCandidates(cards, cardTypes, card.id).filter((c) => !inventory.includes(c.id))

  const loadLinks = async () => {
    const [m, b] = await Promise.all([
      safeCall('Não foi possível carregar as menções', () => window.atlas.cards.mentions(card.id)),
      safeCall('Não foi possível carregar os backlinks', () => window.atlas.cards.backlinks(card.id)),
    ])
    setMentions(m)
    setBacklinks(b)
  }

  /** Fichas ligadas a este card e as bases que servem para ele (0.4.2). */
  const loadSheets = async () => {
    const list = await safeCall('Não foi possível carregar as fichas', () => window.atlas.fichas.list(card.worldId))
    setCardSheets(list.filter((s) => s.cardId === card.id))
    const typeName = type?.name ?? null
    setSheetBases(
      list.filter((s) => {
        if (s.cardId !== null) return false
        if (!s.templateId) return true // PDF/Excel importado serve para qualquer card
        const template = SHEET_TEMPLATES.find((t) => t.id === s.templateId)
        if (!template) return true
        return typeName !== null && (template.cardTypes ?? []).includes(typeName)
      }),
    )
  }

  const chooseSheetBase = async (base: CharacterSheet) => {
    const copy = await safeCall('Não foi possível criar a cópia da ficha', () => window.atlas.fichas.copy(base.id, { name: `Ficha de ${card.title}`, cardId: card.id }))
    setCardSheets((prev) => [...prev, copy])
    setSheetPickerOpen(false)
    onOpenSheet(copy.id)
  }

  useEffect(() => {
    setTitle(card.title)
    setDoc(card.content)
    setProperties(card.properties)
    setShowCoverLibrary(false)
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
    safeCall('Não foi possível carregar a capa', () => window.atlas.media.get(card.coverMediaId!))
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
    safeCall('Não foi possível carregar o calendário', () => window.atlas.calendar.get(card.worldId))
      .then((cal) => {
        if (alive) setCalendar(cal)
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [card.worldId, hasDateField])

  const setCover = (mediaId: string | null) => {
    stage({ coverMediaId: mediaId })
    patchCardLocal(card.id, { coverMediaId: mediaId })
    setShowCoverLibrary(false)
  }

  const uploadCover = async (file: File) => {
    const path = window.atlas.media.getPathForFile(file)
    const item = await safeCall('Não foi possível importar a mídia', () =>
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

  const addMentionTo = async (target: Card) => {
    stageContent(addMention(doc, target.id, target.title))
    setMentionPicker(false)
    setMentionQuery('')
    await loadLinks()
  }

  const removeMentionOf = async (targetId: string) => {
    stageContent(removeMention(doc, targetId))
    await loadLinks()
  }

  const otherCards = cards.filter((c) => c.id !== card.id && c.title.toLowerCase().includes(mentionQuery.toLowerCase()))

  /* ---- sugestão ao digitar @ (card) ou # (tag) dentro do texto ---- */

  // Cards do mundo filtrados pelo que foi digitado depois do @.
  const triggerCards = trigger?.kind === 'mention' ? cards.filter((c) => c.id !== card.id && c.title.toLowerCase().includes(trigger.query.toLowerCase())).slice(0, 8) : []
  // Tags existentes filtradas + opção de criar a tag digitada.
  const knownTags = [...new Set([...worldTags.map((t) => t.tag), ...tags])]
  const triggerTags = trigger?.kind === 'tag' ? knownTags.filter((t) => t.toLowerCase().includes(trigger.query.toLowerCase())).slice(0, 8) : []
  const triggerTagCreate = trigger?.kind === 'tag' && normalizeTag(trigger.query) !== '' && !knownTags.includes(normalizeTag(trigger.query))
  const triggerCount = trigger?.kind === 'mention' ? triggerCards.length : triggerTags.length + (triggerTagCreate ? 1 : 0)

  const restoreCursor = (pos: number) => {
    requestAnimationFrame(() => {
      const el = textRef.current
      if (el) {
        el.focus()
        el.setSelectionRange(pos, pos)
      }
    })
  }

  const insertTriggerMention = async (target: Card) => {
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

  const onTextKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (!trigger) return
    if (e.key === 'Escape') {
      e.preventDefault()
      setTrigger(null)
      return
    }
    if (triggerCount === 0) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setTriggerIndex((i) => (i + 1) % triggerCount)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setTriggerIndex((i) => (i - 1 + triggerCount) % triggerCount)
    } else if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault()
      if (trigger.kind === 'mention') {
        const target = triggerCards[triggerIndex]
        if (target) void insertTriggerMention(target)
      } else {
        if (triggerIndex < triggerTags.length) insertTriggerTag(triggerTags[triggerIndex])
        else if (triggerTagCreate) insertTriggerTag(trigger.query)
      }
    }
  }

  /* ---- leitura do texto: @ azul e # laranja, clicáveis (0.2.3) ---- */

  // O textarea não aceita cor nem link, então o texto aparece colorido
  // logo abaixo dele: menção azul (abre o card) e tag laranja (filtra os
  // cards pela tag), como um hyperlink.
  const renderPreviewNode = (node: TiptapNode, key: number) => {
    if (node.type === 'mention') {
      const id = String(node.attrs?.id ?? '')
      const label = String(node.attrs?.label ?? '')
      return (
        <button key={key} className="font-medium text-blue-400 underline hover:text-blue-300" title={`Abrir o card ${label}`} onClick={() => id && onOpenCard(id)}>
          @{label}
        </button>
      )
    }
    if (node.type === 'tagMention') {
      const label = normalizeTag(String(node.attrs?.label ?? ''))
      if (!label) return null
      const description = tagMeta.find((m) => m.tag === label)?.description
      return (
        <button
          key={key}
          className="font-medium text-orange-400 underline hover:text-orange-300"
          title={description ? `#${label} — ${description}` : `Ver os cards com a tag #${label}`}
          onClick={() => onOpenTag(label)}
        >
          #{label}
        </button>
      )
    }
    if (node.type === 'text') return <span key={key}>{node.text ?? ''}</span>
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

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-auto pr-1">
      <div className="flex items-center justify-between gap-2">
        <button className="text-sm text-muted hover:text-ink" onClick={onClose}>
          ← Voltar para a home
        </button>
        <span className="flex items-center gap-3">
          <button className="rounded border border-line px-3 py-1.5 text-sm" onClick={() => setShowPrint(true)}>
            Imprimir ficha
          </button>
          <span className={status === 'error' ? 'text-sm text-danger' : 'text-sm text-muted'} aria-live="polite">
            {SAVE_LABEL[status]}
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
            onChange={(e) => {
              setTitle(e.target.value)
              if (e.target.value.trim()) {
                stage({ title: e.target.value })
                patchCardLocal(card.id, { title: e.target.value })
              }
            }}
            aria-label="Título do card"
          />
          <div className="flex flex-wrap gap-3">
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-muted">Tipo</span>
            <select
              className="rounded bg-panel px-3 py-2 outline-none"
              value={card.typeId ?? ''}
              onChange={(e) => onTypeChange(e.target.value)}
              aria-label="Tipo do card"
            >
              <option value="">Sem tipo</option>
              {cardTypes.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-muted">Pasta</span>
          <span className="flex gap-1">
            <select
              className="rounded bg-panel px-3 py-2 outline-none"
              value={card.folderId ?? ''}
              onChange={(e) => {
                const folderId = e.target.value === '' ? null : e.target.value
                stage({ folderId })
                patchCardLocal(card.id, { folderId })
              }}
              aria-label="Pasta do card"
            >
              <option value="">Sem pasta</option>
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
              placeholder="Nova pasta…"
              aria-label="Nome da nova pasta"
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
          <span className="text-muted">Status</span>
          <select
            className="rounded bg-panel px-3 py-2 outline-none"
            value={card.status}
            onChange={(e) => {
              const status = e.target.value === 'rascunho' ? 'rascunho' : 'canon'
              stage({ status })
              patchCardLocal(card.id, { status })
            }}
            aria-label="Status do card"
          >
            <option value="canon">Canon — oficial no mundo</option>
            <option value="rascunho">Rascunho — ainda é ideia</option>
          </select>
        </label>
        </div>
      {type && type.schema.length > 0 && (
        <fieldset className="rounded-lg border border-line p-4">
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
                  <select
                    className="rounded bg-panel px-3 py-2 outline-none"
                    value={typeof properties[field.key] === 'string' ? String(properties[field.key]) : ''}
                    onChange={(e) => onPropertyChange(field.key, e.target.value || undefined)}
                  >
                    <option value="">—</option>
                    {cards
                      .filter((c) => c.id !== card.id)
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.title}
                        </option>
                      ))}
                  </select>
                ) : field.kind === 'chips' ? (
                  <input
                    className="rounded bg-panel px-3 py-2 outline-none"
                    value={Array.isArray(properties[field.key]) ? (properties[field.key] as string[]).join(', ') : String(properties[field.key] ?? '')}
                    placeholder="Separados por vírgula"
                    onChange={(e) =>
                      onPropertyChange(
                        field.key,
                        e.target.value.split(',').map((s) => s.trim()).filter(Boolean),
                      )
                    }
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
          <span className="text-sm text-muted">Imagem de capa</span>
          <div className="mt-1 overflow-hidden rounded-lg border border-line bg-panel">
            {coverItem ? (
              isVideoMedia(coverItem) ? (
                <video src={mediaUrl(coverItem.filePath)} className="h-72 w-full object-cover" controls preload="metadata" />
              ) : (
                <img src={mediaUrl(coverItem.filePath)} alt={`Capa de ${card.title}`} className="h-72 w-full object-cover" />
              )
            ) : (
              <div className="flex h-72 w-full items-center justify-center px-3 text-center text-sm text-muted">Sem capa — o card mostra a letra inicial na galeria.</div>
            )}
          </div>
        <div className="mt-2 flex flex-wrap gap-2">
          <input
            ref={coverFileRef}
            type="file"
            accept="image/png,image/jpeg,image/gif,image/webp,image/avif,video/mp4,video/webm,video/quicktime,video/x-m4v"
            className="hidden"
            aria-label="Enviar imagem ou vídeo de capa"
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file) void uploadCover(file)
              e.target.value = ''
            }}
          />
          <button className="rounded bg-raised px-3 py-1.5 text-sm" onClick={() => coverFileRef.current?.click()}>
            Enviar imagem ou vídeo
          </button>
          <button className="rounded bg-raised px-3 py-1.5 text-sm" onClick={() => setShowCoverLibrary((v) => !v)}>
            Escolher da biblioteca
          </button>
          {coverItem && (
            <button className="rounded border border-line px-3 py-1.5 text-sm text-muted hover:text-danger" onClick={() => setCover(null)}>
              Remover capa
            </button>
          )}
        </div>
        <div className="mt-2">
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
        </div>
        </div>
      </div>
      {/* Escolher capa da biblioteca (0.6.2): abre um MODAL GRANDE com a
          biblioteca inteira (grade, busca e filtro) — antes a biblioteca
          era renderizada espremida numa faixinha de 320px dentro do
          editor (a grade de 5 colunas, a barra de pastas de 288px e o
          importar-por-link não cabiam e ficavam cortados). */}
      {showCoverLibrary && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-6"
          role="dialog"
          aria-modal="true"
          aria-label="Escolher capa da biblioteca"
          onClick={() => setShowCoverLibrary(false)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setShowCoverLibrary(false)
          }}
        >
          <div
            className="flex h-[85vh] w-[min(1024px,94vw)] flex-col gap-4 overflow-hidden rounded-xl border border-line bg-panel p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex shrink-0 items-center justify-between gap-3">
              <h2 className="font-serif text-xl">Escolher capa da biblioteca</h2>
              <button className="rounded border border-line px-3 py-1.5 text-sm" onClick={() => setShowCoverLibrary(false)}>
                Fechar
              </button>
            </div>
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
              <MediaLibrary
                onPick={(item) => {
                  setCover(item.id)
                  setShowCoverLibrary(false)
                }}
              />
            </div>
          </div>
        </div>
      )}

      <label className="relative flex flex-col gap-1 text-sm">
        <span className="text-muted">Texto</span>
        <textarea
          ref={textRef}
          spellCheck
          lang="pt-BR"
          className="min-h-40 rounded-lg bg-panel px-4 py-3 font-serif text-base leading-relaxed text-ink outline-none"
          value={docText(doc)}
          onChange={(e) => {
            onBodyChange(e.target.value)
            const cursor = e.target.selectionStart ?? e.target.value.length
            const found = findTrigger(e.target.value, cursor)
            setTrigger(found)
            setTriggerIndex(0)
          }}
          onKeyDown={onTextKeyDown}
          onBlur={() => {
            // Deixa o clique na sugestão acontecer antes de fechar.
            window.setTimeout(() => setTrigger(null), 150)
          }}
          placeholder="Escreva sobre este card… (digite @ para mencionar um card, # para uma tag)"
          aria-label="Texto do card"
        />
        {trigger && triggerCount > 0 && (
          <div className="absolute left-0 top-full z-20 mt-1 max-h-48 w-full overflow-auto rounded-lg border border-line bg-raised shadow-lg">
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
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <ul>
                {triggerTags.map((t, i) => (
                  <li key={t}>
                    <button
                      className={`w-full px-3 py-2 text-left text-sm ${i === triggerIndex ? 'bg-accent text-accent-ink' : 'hover:bg-panel'}`}
                      onMouseDown={(e) => {
                        e.preventDefault()
                        insertTriggerTag(t)
                      }}
                    >
                      #{t}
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
                      Criar tag #{normalizeTag(trigger.query)}
                    </button>
                  </li>
                )}
              </ul>
            )}
          </div>
        )}
      </label>

      {/* Leitura (0.2.3): o texto com @ em azul e # em laranja, clicáveis. */}
      <div>
        <span className="text-sm text-muted">Leitura</span>
        <div className="mt-1 whitespace-pre-wrap rounded-lg bg-panel px-4 py-3 font-serif text-base leading-relaxed">
          {previewParagraphs.length === 0 || previewParagraphs.every((p) => (p.content ?? []).length === 0) ? (
            <span className="text-muted">Nada escrito ainda.</span>
          ) : (
            previewParagraphs.map((p, i) => (
              <p key={i} className="min-h-6">
                {(p.content ?? []).map((n, j) => renderPreviewNode(n, j))}
              </p>
            ))
          )}
        </div>
        <p className="mt-1 text-xs text-muted">Clique numa menção azul para abrir o card, ou numa tag laranja para ir para a tela de Tags.</p>
      </div>

      <div>
        <span className="text-sm text-muted">Tags</span>
        <div className="relative mt-1 flex flex-wrap items-center gap-1.5">
          {tags.map((t) => {
            const description = tagMeta.find((m) => m.tag === t)?.description
            return (
              <span key={t} className="inline-flex items-center gap-1 rounded-full bg-raised px-3 py-1 text-sm" title={description ? `#${t} — ${description}` : undefined}>
                <button className="font-medium text-tag hover:underline" onClick={() => onOpenTag(t)} title="Ir para a tela de Tags">
                  #{t}
                </button>
                <button className="text-muted hover:text-danger" onClick={() => onTagsChange(tags.filter((x) => x !== t))} aria-label={`Remover tag ${t}`}>
                  ×
                </button>
              </span>
            )
          })}
          <input
            className="w-32 rounded-full bg-panel px-3 py-1 text-sm outline-none"
            value={newTag}
            onChange={(e) => {
              setNewTag(e.target.value)
              setTagSuggestIndex(0)
            }}
            placeholder="+ tag (Enter)"
            aria-label="Adicionar tag"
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
          {tagSuggestions.length > 0 && newTag.trim() && (
            <div className="absolute left-0 top-full z-20 mt-1 max-h-48 w-56 overflow-auto rounded-lg border border-line bg-raised shadow-lg">
              <ul>
                {tagSuggestions.map((t, i) => (
                  <li key={t}>
                    <button
                      className={`w-full px-3 py-2 text-left text-sm ${i === tagSuggestIndex ? 'bg-accent text-accent-ink' : 'hover:bg-panel'}`}
                      onMouseDown={(e) => {
                        e.preventDefault()
                        addTagInput(t)
                      }}
                    >
                      #{t}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
        <p className="mt-1 text-xs text-muted">Digite e veja as tags que já existem — se não houver, o Enter cria a tag nova.</p>
      </div>

      <div>
        <span className="text-sm text-muted">Menções</span>
        <div className="mt-1 flex flex-wrap items-center gap-1.5">
          {mentions.map((m) => (
            <span key={m.id} className="inline-flex items-center gap-1 rounded-full bg-raised px-3 py-1 text-sm">
              <button className="hover:underline" onClick={() => onOpenCard(m.id)}>
                @{m.title}
              </button>
              <button className="text-muted hover:text-danger" onClick={() => void removeMentionOf(m.id)} aria-label={`Remover menção a ${m.title}`}>
                ×
              </button>
            </span>
          ))}
          <button className="rounded-full border border-line px-3 py-1 text-sm" onClick={() => setMentionPicker((v) => !v)}>
            + Mencionar card
          </button>
        </div>
        {mentionPicker && (
          <div className="mt-2 rounded-lg border border-line bg-panel p-2">
            <input
              className="w-full rounded bg-raised px-3 py-2 text-sm outline-none"
              value={mentionQuery}
              onChange={(e) => setMentionQuery(e.target.value)}
              placeholder="Buscar card para mencionar…"
              aria-label="Buscar card para mencionar"
              autoFocus
            />
            <ul className="mt-1 max-h-40 overflow-auto">
              {otherCards.slice(0, 8).map((c) => (
                <li key={c.id}>
                  <button className="w-full rounded px-3 py-2 text-left text-sm hover:bg-raised" onClick={() => void addMentionTo(c)}>
                    {c.title}
                  </button>
                </li>
              ))}
              {otherCards.length === 0 && <li className="px-3 py-2 text-sm text-muted">Nenhum card encontrado.</li>}
            </ul>
          </div>
        )}
      </div>

      {backlinks.length > 0 && (
        <div>
          <span className="text-sm text-muted">Mencionado por</span>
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
        <span className="text-sm text-muted">Inventário</span>
        <div className="mt-1 flex flex-wrap items-center gap-1.5">
          {inventory.length === 0 && <span className="text-sm text-muted">Nenhum item. Adicione itens do tipo Item.</span>}
          {inventory.map((id) => {
            const item = cards.find((c) => c.id === id)
            if (!item) return null
            return (
              <span key={id} className="inline-flex items-center gap-1 rounded-full bg-raised px-3 py-1 text-sm">
                <button className="hover:underline" onClick={() => onOpenCard(id)}>
                  {item.title}
                </button>
                <button
                  className="text-muted hover:text-danger"
                  onClick={() => setInventory(inventory.filter((x) => x !== id))}
                  aria-label={`Remover ${item.title} do inventário`}
                >
                  ×
                </button>
              </span>
            )
          })}
          <button className="rounded-full border border-line px-3 py-1 text-sm" onClick={() => setInventoryPickerOpen((v) => !v)}>
            + Adicionar item
          </button>
        </div>
        {inventoryPickerOpen && (
          <div className="mt-2 rounded-lg border border-line bg-panel p-2">
            {candidates.length === 0 ? (
              <p className="px-3 py-2 text-sm text-muted">
                Nenhum item disponível — crie cards do tipo Item. Itens únicos que já estão no inventário de outro card não aparecem aqui.
              </p>
            ) : (
              <ul className="max-h-40 overflow-auto">
                {candidates.map((c) => (
                  <li key={c.id}>
                    <button
                      className="w-full rounded px-3 py-2 text-left text-sm hover:bg-raised"
                      onClick={() => {
                        setInventory([...inventory, c.id])
                        setInventoryPickerOpen(false)
                      }}
                    >
                      {c.title}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      {/* Ficha do card (0.4.2): a base não é editada direto — "Escolher
          ficha" cria uma cópia com o nome do card, vinculada a ele, e é
          a cópia que se edita. A base continua intacta na seção Fichas. */}
      <div>
        <span className="text-sm text-muted">Ficha</span>
        <div className="mt-1 flex flex-col gap-1.5">
          {cardSheets.length === 0 && <span className="text-sm text-muted">Nenhuma ficha ligada a este card ainda.</span>}
          {cardSheets.map((sheet) => (
            <button key={sheet.id} className="w-fit rounded-lg border border-line bg-panel px-3 py-2 text-left text-sm hover:bg-raised" onClick={() => onOpenSheet(sheet.id)}>
              <span className="block font-medium">{sheet.name}</span>
              <span className="block text-xs text-muted">
                {sheet.kind === 'simples' ? 'Ficha simples' : sheet.kind === 'planilha' ? 'Planilha' : 'PDF importado'} · Abrir ficha
              </span>
            </button>
          ))}
          <button className="w-fit rounded-full border border-line px-3 py-1 text-sm" onClick={() => setSheetPickerOpen((v) => !v)}>
            + Escolher ficha
          </button>
        </div>
        {sheetPickerOpen && (
          <div className="mt-2 rounded-lg border border-line bg-panel p-2">
            {sheetBases.length === 0 ? (
              <p className="px-3 py-2 text-sm text-muted">
                Nenhuma ficha-base serve para este card
                {type ? ` (card de ${type.name})` : ''} — crie uma na seção Fichas ou importe um PDF/Excel.
              </p>
            ) : (
              <>
                <p className="px-3 py-2 text-sm text-muted">
                  {type
                    ? `Fichas para card de ${type.name} — a base continua intacta: o Atlas cria uma cópia com o nome do card, e é a cópia que você edita.`
                    : 'Fichas importadas (PDF/Excel) — este card não tem tipo, então só elas servem; a base continua intacta: o Atlas cria uma cópia com o nome do card.'}
                </p>
                <ul className="max-h-40 overflow-auto">
                  {sheetBases.map((base) => {
                    const template = base.templateId ? SHEET_TEMPLATES.find((t) => t.id === base.templateId) : null
                    return (
                      <li key={base.id}>
                        <button
                          className="w-full rounded px-3 py-2 text-left text-sm hover:bg-raised"
                          onClick={() => void chooseSheetBase(base)}
                          aria-label={`Usar ${base.name} como base da ficha deste card`}
                        >
                          <span className="block font-medium">{base.name}</span>
                          <span className="block text-xs text-muted">
                            {base.kind === 'simples' ? 'Ficha simples' : base.kind === 'planilha' ? 'Planilha' : 'PDF importado'}
                            {template?.cardTypes?.length ? ` · Para card de ${template.cardTypes.join(' ou ')}` : ''}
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
      <div>
        <span className="text-sm text-muted">Versões</span>
        <div className="mt-1">
          <button
            className="rounded border border-line px-3 py-1.5 text-sm"
            onClick={() => void (async () => { await loadVersions(); setShowVersions((v) => !v) })()}
          >
            {showVersions ? 'Esconder versões' : `Ver versões (${versions.length})`}
          </button>
        </div>
        {showVersions && (
          <div className="mt-2 flex flex-col gap-2 rounded-xl border border-line bg-panel p-3">
            {versions.length === 0 ? (
              <p className="text-sm text-muted">Nenhuma versão ainda — elas aparecem quando você edita e salva uma mudança maior.</p>
            ) : (
              versions.map((v) => (
                <div key={v.id} className="rounded bg-raised px-3 py-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm">
                        {new Date(v.createdAt).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                        {v.title ? ` · ${v.title}` : ''}
                      </p>
                      <p className="truncate text-xs text-muted">
                        {docText(v.content).slice(0, 80)}
                        {docText(v.content).length > 80 ? '…' : ''}
                      </p>
                    </div>
                    <span className="flex shrink-0 gap-2">
                      <button className="rounded border border-line px-3 py-1 text-sm" onClick={() => setViewingVersion(viewingVersion?.id === v.id ? null : v)}>
                        {viewingVersion?.id === v.id ? 'Fechar' : 'Ver'}
                      </button>
                      <button className="rounded border border-line px-3 py-1 text-sm" onClick={() => void restoreVersion(v)}>
                        Restaurar
                      </button>
                      <button
                        className="rounded border border-line px-3 py-1 text-sm text-danger"
                        onClick={() => setVersionToDelete(v)}
                        aria-label={`Apagar versão de ${new Date(v.createdAt).toLocaleString('pt-BR')}`}
                      >
                        Excluir
                      </button>
                    </span>
                  </div>
                  {viewingVersion?.id === v.id && (
                    <div className="mt-2 border-t border-line pt-2">
                      <p className="whitespace-pre-wrap text-sm">{docText(v.content) || '(sem texto)'}</p>
                      {Object.keys(v.properties).length > 0 && (
                        <ul className="mt-2 flex flex-col gap-1 text-xs text-muted">
                          {Object.entries(v.properties).map(([key, value]) => (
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
      </div>
      {versionToDelete !== null && (
        <ConfirmDialog
          title="Apagar versão?"
          message={`A versão de ${new Date(versionToDelete.createdAt).toLocaleString('pt-BR')} será apagada. O card não muda.`}
          confirmLabel="Apagar"
          onCancel={() => setVersionToDelete(null)}
          onConfirm={() => void deleteVersion()}
        />
      )}

      <div className="mt-auto border-t border-line pt-4">
        <ConfirmButton
          label="Excluir card"
          confirmLabel="Confirmar exclusão"
          className="rounded border border-danger px-3 py-2 text-sm text-danger"
          onConfirm={() => {
            void removeCard(card.id)
            onClose()
          }}
        />
      </div>

      {showPrint && (
        <PrintSheet
          card={{ ...card, title, content: doc, properties }}
          onClose={() => setShowPrint(false)}
        />
      )}
    </div>
  )
}
