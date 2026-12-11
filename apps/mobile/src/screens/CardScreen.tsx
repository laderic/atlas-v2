import { useEffect, useMemo, useRef, useState } from 'react'
import {
  docText,
  getCard,
  listCardTypes,
  removeCard,
  setBodyText,
  updateCard,
  type Card,
  type CardField,
  type CardStatus,
} from '@atlas/core'
import { errorMessage, useApp } from '../lib/appContext'
import { cardLinks } from '../lib/queries'
import { Cover, Sheet } from '../components/ui'

function isEmptyValue(value: unknown): boolean {
  return value === undefined || value === null || value === '' || (Array.isArray(value) && value.length === 0)
}

export function CardScreen({
  worldId,
  cardId,
  initialEdit,
}: {
  worldId: string
  cardId: string
  initialEdit?: boolean
}) {
  const { db, t, locale, navigate, rev, changed, showToast } = useApp()
  const [editing, setEditing] = useState(Boolean(initialEdit))
  const [confirmDelete, setConfirmDelete] = useState(false)

  const card = useMemo(() => getCard(db, cardId), [db, cardId, rev])
  const types = useMemo(() => listCardTypes(db, worldId), [db, worldId, rev])
  const links = useMemo(() => (card ? cardLinks(db, card.id) : []), [db, card, rev])

  // Rascunho da edição (só entra no banco ao salvar).
  const [draftTitle, setDraftTitle] = useState('')
  const [draftTypeId, setDraftTypeId] = useState<string | null>(null)
  const [draftStatus, setDraftStatus] = useState<CardStatus>('rascunho')
  const [draftText, setDraftText] = useState('')
  const [draftProps, setDraftProps] = useState<Record<string, unknown>>({})

  const startEdit = (from: Card) => {
    setDraftTitle(from.title)
    setDraftTypeId(from.typeId)
    setDraftStatus(from.status)
    setDraftText(docText(from.content))
    setDraftProps({ ...from.properties })
    setEditing(true)
  }

  // Ao abrir direto em edição (card recém-criado), preenche o rascunho
  // uma única vez a partir do card guardado.
  const draftStarted = useRef(false)
  useEffect(() => {
    if (initialEdit && !draftStarted.current) {
      draftStarted.current = true
      if (card) startEdit(card)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialEdit])

  if (!card) {
    return (
      <div className="screen">
        <p className="empty-note">{t('mobile.search.noResults')}</p>
        <button type="button" className="btn btn--soft" onClick={() => navigate({ name: 'world', worldId })}>
          {t('common.back')}
        </button>
      </div>
    )
  }

  const type = types.find((ty) => ty.id === (editing ? draftTypeId : card.typeId)) ?? null
  const schema: CardField[] = type?.schema ?? []

  const save = () => {
    try {
      updateCard(db, card.id, {
        title: draftTitle,
        typeId: draftTypeId,
        status: draftStatus,
        content: setBodyText(card.content, draftText),
        properties: draftProps,
      })
      setEditing(false)
      changed()
      showToast(t('mobile.card.saved'))
    } catch (err) {
      showToast(errorMessage(locale, err))
    }
  }

  const renderValue = (field: CardField, value: unknown) => {
    if (field.kind === 'card' && typeof value === 'string') {
      const target = getCard(db, value)
      if (target) {
        return (
          <button
            type="button"
            onClick={() => navigate({ name: 'card', worldId: target.worldId, cardId: target.id })}
          >
            {target.title}
          </button>
        )
      }
      return '—'
    }
    if (field.kind === 'date' && typeof value === 'object' && value !== null) {
      const d = value as { day?: number; month?: number; year?: number }
      return [d.day, d.month, d.year].filter((n) => n !== undefined).join('/')
    }
    if (Array.isArray(value)) return value.map(String).join(', ')
    return String(value)
  }

  const visibleProps = schema.filter((f) => !isEmptyValue(card.properties[f.key]))

  return (
    <div className="screen screen--flush">
      <Cover db={db} mediaId={card.coverMediaId} title={card.title} variant="banner-card">
        <div className="banner-bar banner-bar--top">
          <button
            type="button"
            className="icon-btn icon-btn--on-banner"
            aria-label={t('common.back')}
            onClick={() => navigate({ name: 'world', worldId })}
          >
            ←
          </button>
          {!editing ? (
            <button type="button" className="chip chip--small" onClick={() => startEdit(card)}>
              ✎ {t('mobile.card.edit')}
            </button>
          ) : null}
        </div>
      </Cover>

      <div className="screen-pad">
        {!editing ? (
          <>
            <h1 className="card-title">{card.title}</h1>
            <span className="type-chip">
              {type ? type.name : t('mobile.card.noType')}
              {' · '}
              {card.status === 'canon' ? t('mobile.card.statusCanon') : t('mobile.card.statusDraft')}
            </span>

            {visibleProps.length > 0 ? (
              <div className="props">
                {visibleProps.map((field) => (
                  <div key={field.key} className="prop-row">
                    <span className="prop-label">{field.label}</span>
                    <span className="prop-value">{renderValue(field, card.properties[field.key])}</span>
                  </div>
                ))}
              </div>
            ) : null}

            {docText(card.content).trim() ? (
              <p className="card-text">{docText(card.content)}</p>
            ) : null}

            <h2 className="section-title">{t('mobile.card.links')}</h2>
            {links.length === 0 ? (
              <p className="sheet-text">{t('mobile.card.noLinks')}</p>
            ) : (
              <div className="link-chips">
                {links.map((linked) => (
                  <button
                    key={linked.id}
                    type="button"
                    className="link-chip"
                    onClick={() =>
                      navigate({ name: 'card', worldId: linked.worldId, cardId: linked.id })
                    }
                  >
                    {linked.title}
                  </button>
                ))}
              </div>
            )}
          </>
        ) : (
          <div style={{ marginTop: 16 }}>
            <label className="field">
              <span className="field-label">{t('mobile.card.title')}</span>
              <input
                className="text-input"
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                placeholder={t('mobile.card.titlePlaceholder')}
              />
            </label>

            <label className="field">
              <span className="field-label">{t('mobile.card.type')}</span>
              <select
                className="select-input"
                value={draftTypeId ?? ''}
                onChange={(e) => setDraftTypeId(e.target.value || null)}
              >
                <option value="">{t('mobile.card.noType')}</option>
                {types.map((ty) => (
                  <option key={ty.id} value={ty.id}>
                    {ty.name}
                  </option>
                ))}
              </select>
            </label>

            <div className="field">
              <span className="field-label">{t('mobile.card.status')}</span>
              <div className="segmented">
                <button
                  type="button"
                  className={draftStatus === 'canon' ? 'seg-active' : ''}
                  onClick={() => setDraftStatus('canon')}
                >
                  {t('mobile.card.statusCanon')}
                </button>
                <button
                  type="button"
                  className={draftStatus === 'rascunho' ? 'seg-active' : ''}
                  onClick={() => setDraftStatus('rascunho')}
                >
                  {t('mobile.card.statusDraft')}
                </button>
              </div>
            </div>

            {schema.map((field) => {
              const value = draftProps[field.key]
              if (field.kind === 'text') {
                return (
                  <label key={field.key} className="field">
                    <span className="field-label">{field.label}</span>
                    <input
                      className="text-input"
                      value={typeof value === 'string' ? value : ''}
                      onChange={(e) => setDraftProps({ ...draftProps, [field.key]: e.target.value })}
                    />
                  </label>
                )
              }
              if (field.kind === 'number') {
                return (
                  <label key={field.key} className="field">
                    <span className="field-label">{field.label}</span>
                    <input
                      className="text-input"
                      type="number"
                      inputMode="decimal"
                      value={typeof value === 'number' ? value : ''}
                      onChange={(e) =>
                        setDraftProps({
                          ...draftProps,
                          [field.key]: e.target.value === '' ? undefined : Number(e.target.value),
                        })
                      }
                    />
                  </label>
                )
              }
              if (field.kind === 'select') {
                return (
                  <label key={field.key} className="field">
                    <span className="field-label">{field.label}</span>
                    <select
                      className="select-input"
                      value={typeof value === 'string' ? value : ''}
                      onChange={(e) => setDraftProps({ ...draftProps, [field.key]: e.target.value })}
                    >
                      <option value="">—</option>
                      {(field.options ?? []).map((option) => (
                        <option key={option} value={option}>
                          {option}
                        </option>
                      ))}
                    </select>
                  </label>
                )
              }
              // date/card/chips: nesta fundação aparecem como leitura; o
              // valor é preservado no salvar (vai junto no draftProps).
              if (isEmptyValue(value)) return null
              return (
                <div key={field.key} className="prop-row">
                  <span className="prop-label">{field.label}</span>
                  <span className="prop-value">{renderValue(field, value)}</span>
                </div>
              )
            })}

            <label className="field">
              <span className="field-label">{t('mobile.card.text')}</span>
              <textarea
                className="text-area"
                value={draftText}
                onChange={(e) => setDraftText(e.target.value)}
                placeholder={t('mobile.card.textPlaceholder')}
              />
            </label>

            <div className="btn-stack">
              <button type="button" className="btn" disabled={!draftTitle.trim()} onClick={save}>
                {t('mobile.card.save')}
              </button>
              <button type="button" className="btn btn--soft" onClick={() => setEditing(false)}>
                {t('common.cancel')}
              </button>
              <button
                type="button"
                className="btn btn--danger-soft"
                onClick={() => setConfirmDelete(true)}
              >
                {t('mobile.card.delete')}
              </button>
            </div>
          </div>
        )}
      </div>

      {confirmDelete ? (
        <Sheet
          title={t('mobile.card.deleteTitle', { name: card.title })}
          onClose={() => setConfirmDelete(false)}
        >
          <p className="sheet-text">{t('mobile.card.deleteMessage')}</p>
          <div className="btn-stack">
            <button
              type="button"
              className="btn btn--danger"
              onClick={() => {
                removeCard(db, card.id)
                setConfirmDelete(false)
                changed()
                navigate({ name: 'world', worldId })
              }}
            >
              {t('mobile.card.deleteConfirm')}
            </button>
            <button type="button" className="btn btn--soft" onClick={() => setConfirmDelete(false)}>
              {t('common.cancel')}
            </button>
          </div>
        </Sheet>
      ) : null}
    </div>
  )
}
