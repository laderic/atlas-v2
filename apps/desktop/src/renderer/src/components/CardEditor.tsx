import { useEffect, useState } from 'react'
import type { Card, CardContent } from '@atlas/core'
import { addMention, docText, extractTags, removeMention, setBodyText, setTags } from '@atlas/core/browser'
import { useCardAutosave } from '../lib/autosave'
import { safeCall } from '../lib/safeApi'
import { useWorkspace } from '../store/workspace'
import { ConfirmButton } from './ConfirmDialog'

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
export function CardEditor({ card, onClose, onOpenCard }: { card: Card; onClose: () => void; onOpenCard: (id: string) => void }) {
  const { cardTypes, folders, cards, patchCardLocal, removeCard } = useWorkspace()
  const { stage, status } = useCardAutosave(card.id)

  const [title, setTitle] = useState(card.title)
  const [doc, setDoc] = useState<CardContent>(card.content)
  const [properties, setProperties] = useState<Record<string, unknown>>(card.properties)
  const [mentions, setMentions] = useState<Card[]>([])
  const [backlinks, setBacklinks] = useState<Card[]>([])
  const [mentionPicker, setMentionPicker] = useState(false)
  const [mentionQuery, setMentionQuery] = useState('')
  const [newTag, setNewTag] = useState('')
  const [newFolderName, setNewFolderName] = useState('')
  const [newTypeName, setNewTypeName] = useState('')

  const type = cardTypes.find((t) => t.id === card.typeId) ?? null
  const tags = extractTags(doc)

  const loadLinks = async () => {
    const [m, b] = await Promise.all([
      safeCall('Não foi possível carregar as menções', () => window.atlas.cards.mentions(card.id)),
      safeCall('Não foi possível carregar os backlinks', () => window.atlas.cards.backlinks(card.id)),
    ])
    setMentions(m)
    setBacklinks(b)
  }

  useEffect(() => {
    setTitle(card.title)
    setDoc(card.content)
    setProperties(card.properties)
    void loadLinks()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card.id])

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

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-auto pr-1">
      <div className="flex items-center justify-between gap-2">
        <button className="text-sm text-muted hover:text-ink" onClick={onClose}>
          ← Voltar para a home
        </button>
        <span className={status === 'error' ? 'text-sm text-danger' : 'text-sm text-muted'} aria-live="polite">
          {SAVE_LABEL[status]}
        </span>
      </div>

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
          <span className="flex gap-1">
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
            <input
              className="w-28 rounded bg-panel px-2 py-2 text-sm outline-none"
              value={newTypeName}
              onChange={(e) => setNewTypeName(e.target.value)}
              placeholder="Novo tipo…"
              aria-label="Nome do novo tipo"
              onKeyDown={async (e) => {
                if (e.key === 'Enter' && newTypeName.trim()) {
                  const created = await useWorkspace.getState().createCardType({ name: newTypeName.trim() })
                  setNewTypeName('')
                  onTypeChange(created.id)
                }
              }}
            />
          </span>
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

      <label className="flex flex-col gap-1 text-sm">
        <span className="text-muted">Texto</span>
        <textarea
          className="min-h-40 rounded-lg bg-panel px-4 py-3 font-serif text-base leading-relaxed text-ink outline-none"
          value={docText(doc)}
          onChange={(e) => onBodyChange(e.target.value)}
          placeholder="Escreva sobre este card…"
          aria-label="Texto do card"
        />
      </label>

      <div>
        <span className="text-sm text-muted">Tags</span>
        <div className="mt-1 flex flex-wrap items-center gap-1.5">
          {tags.map((t) => (
            <span key={t} className="inline-flex items-center gap-1 rounded-full bg-raised px-3 py-1 text-sm">
              #{t}
              <button className="text-muted hover:text-danger" onClick={() => onTagsChange(tags.filter((x) => x !== t))} aria-label={`Remover tag ${t}`}>
                ×
              </button>
            </span>
          ))}
          <input
            className="w-32 rounded-full bg-panel px-3 py-1 text-sm outline-none"
            value={newTag}
            onChange={(e) => setNewTag(e.target.value)}
            placeholder="+ tag (Enter)"
            aria-label="Adicionar tag"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && newTag.trim()) {
                onTagsChange([...tags, newTag.trim()])
                setNewTag('')
              }
            }}
          />
        </div>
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
    </div>
  )
}
