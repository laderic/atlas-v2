import { useEffect, useMemo, useRef, useState } from 'react'
import {
  docText,
  extractTags,
  findTrigger,
  formatFantasyDateShort,
  getCalendar,
  getCard,
  isValidFantasyDate,
  listBirthdays,
  cardBaseImagePath,
  listCards,
  listCardTypes,
  listWorldTags,
  normalizeTag,
  parseBirthdayValue,
  removeCard,
  setBodyText,
  updateCard,
  type Card,
  type CardBirthdayValue,
  type CardContent,
  type CardField,
  type CardStatus,
  type TextTrigger,
  type WorldCalendar,
} from '@atlas/core'
import { errorMessage, useApp } from '../lib/appContext'
import { cardLinks } from '../lib/queries'
import { currentAge, insertMentionIntoDraft, insertTagIntoDraft } from '../lib/textEdit'
import { Cover, Sheet } from '../components/ui'
import { ImagePickerSheet } from '../components/ImagePicker'
import { RichText } from '../components/RichText'

function isEmptyValue(value: unknown): boolean {
  return value === undefined || value === null || value === '' || (Array.isArray(value) && value.length === 0)
}

/**
 * Folha de editar o nascimento (0.7.1): dia/mês/ano no calendário do
 * mundo, ano opcional — o valor é o mesmo objeto `{day, month, year}`
 * que o campo Nascimento do Personagem guarda no PC (propriedade
 * `nascimento` do card), então o aniversário aparece igual dos dois lados.
 */
function BirthSheet({
  calendar,
  initial,
  onClose,
  onSave,
}: {
  calendar: WorldCalendar
  initial: CardBirthdayValue | null
  onClose: () => void
  onSave: (value: CardBirthdayValue | null) => void
}) {
  const { t, showToast } = useApp()
  const [day, setDay] = useState(String(initial?.day ?? 1))
  const [month, setMonth] = useState(initial?.month ?? 0)
  const [year, setYear] = useState(initial?.year ? String(initial.year) : '')

  const save = () => {
    const value: CardBirthdayValue = {
      day: Number(day),
      month,
      year: year.trim() === '' ? null : Number(year),
    }
    if (
      !Number.isInteger(value.day) ||
      (value.year !== null && (!Number.isInteger(value.year) || value.year < 1)) ||
      !isValidFantasyDate(calendar, { day: value.day, month: value.month, year: value.year ?? 1 })
    ) {
      showToast(t('mobile.birth.invalid'))
      return
    }
    onSave(value)
  }

  return (
    <Sheet title={t('mobile.birth.edit')} onClose={onClose}>
      <div className="date-fields">
        <label className="field">
          <span className="field-label">{t('mobile.birth.day')}</span>
          <input
            className="text-input"
            type="number"
            inputMode="numeric"
            min={1}
            value={day}
            onChange={(e) => setDay(e.target.value)}
          />
        </label>
        <label className="field">
          <span className="field-label">{t('mobile.birth.month')}</span>
          <select
            className="select-input"
            value={month}
            onChange={(e) => setMonth(Number(e.target.value))}
          >
            {calendar.months.map((m, i) => (
              <option key={i} value={i}>
                {m.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field-label">{t('mobile.birth.yearOptional')}</span>
          <input
            className="text-input"
            type="number"
            inputMode="numeric"
            min={1}
            value={year}
            onChange={(e) => setYear(e.target.value)}
            placeholder="—"
          />
        </label>
      </div>
      <div className="btn-stack">
        <button type="button" className="btn" onClick={save}>
          {t('common.save')}
        </button>
        {initial ? (
          <button type="button" className="btn btn--danger-soft" onClick={() => onSave(null)}>
            {t('mobile.birth.clear')}
          </button>
        ) : null}
        <button type="button" className="btn btn--soft" onClick={onClose}>
          {t('common.cancel')}
        </button>
      </div>
    </Sheet>
  )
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
  const [birthOpen, setBirthOpen] = useState(false)
  const [coverOpen, setCoverOpen] = useState(false)

  const card = useMemo(() => getCard(db, cardId), [db, cardId, rev])
  const types = useMemo(() => listCardTypes(db, worldId), [db, worldId, rev])
  const links = useMemo(() => (card ? cardLinks(db, card.id) : []), [db, card, rev])
  const calendar = useMemo(() => getCalendar(db, worldId), [db, worldId, rev])
  const worldCards = useMemo(() => listCards(db, worldId), [db, worldId, rev])
  const worldTags = useMemo(() => listWorldTags(db, worldId).map((x) => x.tag), [db, worldId, rev])
  const birthday = useMemo(
    () => listBirthdays(db, worldId).find((b) => b.cardId === cardId) ?? null,
    [db, worldId, cardId, rev],
  )

  // Rascunho da edição (só entra no banco ao salvar). O documento do
  // rascunho anda junto do texto: é nele que as menções/tags escolhidas
  // na sugestão viram nós de verdade antes do salvar.
  const [draftTitle, setDraftTitle] = useState('')
  const [draftTypeId, setDraftTypeId] = useState<string | null>(null)
  const [draftStatus, setDraftStatus] = useState<CardStatus>('rascunho')
  const [draftText, setDraftText] = useState('')
  const [draftContent, setDraftContent] = useState<CardContent>({})
  const [draftProps, setDraftProps] = useState<Record<string, unknown>>({})
  const [trigger, setTrigger] = useState<TextTrigger | null>(null)
  const textRef = useRef<HTMLTextAreaElement>(null)

  const startEdit = (from: Card) => {
    setDraftTitle(from.title)
    setDraftTypeId(from.typeId)
    setDraftStatus(from.status)
    setDraftText(docText(from.content))
    setDraftContent(from.content)
    setDraftProps({ ...from.properties })
    setTrigger(null)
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
  const tags = extractTags(card.content)

  // Nascimento (0.7.1): mora na propriedade `nascimento` (campo date do
  // Personagem). A seção aparece quando o tipo tem o campo ou o card já
  // guarda uma data — outros tipos não ganham seção à toa.
  const birthValue = parseBirthdayValue(
    editing ? draftProps.nascimento : card.properties.nascimento,
  )
  const hasBirthField =
    schema.some((f) => f.key === 'nascimento' && f.kind === 'date') || birthValue !== null
  const age = birthday ? currentAge(birthday) : null

  const saveBirth = (value: CardBirthdayValue | null) => {
    setBirthOpen(false)
    if (editing) {
      const next = { ...draftProps }
      if (value) next.nascimento = value
      else delete next.nascimento
      setDraftProps(next)
      return
    }
    try {
      const next = { ...card.properties }
      if (value) next.nascimento = value
      else delete next.nascimento
      updateCard(db, card.id, { properties: next })
      changed()
      showToast(t('mobile.card.saved'))
    } catch (err) {
      showToast(errorMessage(locale, err))
    }
  }

  const save = () => {
    try {
      updateCard(db, card.id, {
        title: draftTitle,
        typeId: draftTypeId,
        status: draftStatus,
        content: setBodyText(draftContent, draftText),
        properties: draftProps,
      })
      setEditing(false)
      setTrigger(null)
      changed()
      showToast(t('mobile.card.saved'))
    } catch (err) {
      showToast(errorMessage(locale, err))
    }
  }

  /* ---- sugestões ao digitar @ (card) ou # (tag), como no desktop ---- */
  const triggerCards =
    trigger?.kind === 'mention'
      ? worldCards
          .filter(
            (c) =>
              c.id !== card.id &&
              c.title.toLowerCase().includes(trigger.query.toLowerCase()),
          )
          .slice(0, 8)
      : []
  const knownTags = [...new Set([...worldTags, ...tags])]
  const triggerTags =
    trigger?.kind === 'tag'
      ? knownTags.filter((tag) => tag.includes(normalizeTag(trigger.query))).slice(0, 8)
      : []
  const triggerTagCreate =
    trigger?.kind === 'tag' &&
    normalizeTag(trigger.query) !== '' &&
    !knownTags.includes(normalizeTag(trigger.query))

  const restoreCursor = (pos: number) => {
    requestAnimationFrame(() => {
      const el = textRef.current
      if (el) {
        el.focus()
        el.setSelectionRange(pos, pos)
      }
    })
  }

  const applyInsert = (insert: { content: CardContent; text: string; cursor: number }) => {
    setDraftContent(insert.content)
    setDraftText(insert.text)
    setTrigger(null)
    restoreCursor(insert.cursor)
  }

  const onDraftTextChange = (value: string, cursor: number) => {
    setDraftText(value)
    setTrigger(findTrigger(value, cursor))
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
    if (field.kind === 'date') {
      const d = parseBirthdayValue(value)
      if (d) return formatFantasyDateShort(calendar, d, locale)
      return '—'
    }
    if (Array.isArray(value)) return value.map(String).join(', ')
    return String(value)
  }

  const visibleProps = schema.filter(
    (f) => f.key !== 'nascimento' && !isEmptyValue(card.properties[f.key]),
  )

  const birthSection = hasBirthField ? (
    <>
      <h2 className="section-title">{t('mobile.birth.title')}</h2>
      <div className="props" style={{ marginTop: 0 }}>
        <div className="prop-row">
          <span className="prop-label">🎂 {t('mobile.birth.title')}</span>
          <span className="prop-value">
            {birthValue ? (
              <>
                {formatFantasyDateShort(calendar, birthValue, locale)}
                {age !== null ? ` · ${t('mobile.birth.age', { age })}` : ''}
                {birthday && birthday.daysUntil !== null
                  ? ` · ${
                      birthday.daysUntil === 0
                        ? t('timeline.birthdays.today')
                        : birthday.daysUntil === 1
                          ? t('timeline.birthdays.oneDayLeft')
                          : t('timeline.birthdays.daysLeft', { count: birthday.daysUntil })
                    }`
                  : ''}
              </>
            ) : (
              t('mobile.birth.none')
            )}
          </span>
        </div>
      </div>
      <button type="button" className="btn btn--soft" onClick={() => setBirthOpen(true)}>
        {birthValue ? `✎ ${t('mobile.birth.edit')}` : `+ ${t('mobile.birth.add')}`}
      </button>
    </>
  ) : null

  return (
    <div className="screen screen--flush">
      <Cover db={db} mediaId={card.coverMediaId} title={card.title} variant="banner-card" baseImage={cardBaseImagePath(type)}>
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
            <div style={{ marginTop: 12 }}>
              <button type="button" className="btn btn--soft" onClick={() => setCoverOpen(true)}>
                🖼 {t('mobile.card.changeCover')}
              </button>
            </div>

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

            {birthSection}

            <RichText
              content={card.content}
              onOpenCard={(id) => {
                const target = getCard(db, id)
                navigate({ name: 'card', worldId: target?.worldId ?? worldId, cardId: id })
              }}
              onOpenTag={(tag) => navigate({ name: 'world', worldId, tag })}
            />

            {tags.length > 0 ? (
              <>
                <h2 className="section-title">{t('mobile.card.tags')}</h2>
                <div className="link-chips">
                  {tags.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      className="link-chip link-chip--tag"
                      onClick={() => navigate({ name: 'world', worldId, tag })}
                    >
                      #{tag}
                    </button>
                  ))}
                </div>
              </>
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
              if (field.key === 'nascimento' && field.kind === 'date') {
                // Editado na seção Nascimento abaixo (folha de baixo).
                return null
              }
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
              // date/card/chips: aparecem como leitura; o valor é
              // preservado no salvar (vai junto no draftProps).
              if (isEmptyValue(value)) return null
              return (
                <div key={field.key} className="prop-row">
                  <span className="prop-label">{field.label}</span>
                  <span className="prop-value">{renderValue(field, value)}</span>
                </div>
              )
            })}

            {birthSection}

            <label className="field" style={{ marginTop: 16 }}>
              <span className="field-label">{t('mobile.card.text')}</span>
              <textarea
                ref={textRef}
                className="text-area"
                value={draftText}
                onChange={(e) => onDraftTextChange(e.target.value, e.target.selectionStart ?? e.target.value.length)}
                onSelect={(e) => {
                  const el = e.currentTarget
                  setTrigger(findTrigger(el.value, el.selectionStart ?? el.value.length))
                }}
                placeholder={t('mobile.card.textPlaceholder')}
              />
            </label>

            {trigger && (triggerCards.length > 0 || triggerTags.length > 0 || triggerTagCreate) ? (
              <div className="suggest-box" role="listbox" aria-label={t('mobile.card.mentionSuggestion')}>
                <p className="suggest-title">
                  {trigger.kind === 'mention'
                    ? t('mobile.card.mentionSuggestion')
                    : t('mobile.card.tagSuggestion')}
                </p>
                {triggerCards.map((target) => (
                  <button
                    key={target.id}
                    type="button"
                    className="suggest-item"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() =>
                      applyInsert(insertMentionIntoDraft(draftContent, draftText, trigger, target))
                    }
                  >
                    @{target.title}
                  </button>
                ))}
                {triggerTags.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    className="suggest-item"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      const insert = insertTagIntoDraft(draftContent, draftText, trigger, tag)
                      if (insert) applyInsert(insert)
                    }}
                  >
                    #{tag}
                  </button>
                ))}
                {triggerTagCreate ? (
                  <button
                    type="button"
                    className="suggest-item"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      const insert = insertTagIntoDraft(
                        draftContent,
                        draftText,
                        trigger,
                        normalizeTag(trigger.query),
                      )
                      if (insert) applyInsert(insert)
                    }}
                  >
                    {t('mobile.card.createTag', { tag: normalizeTag(trigger.query) })}
                  </button>
                ) : null}
              </div>
            ) : null}

            <div className="btn-stack">
              <button type="button" className="btn" disabled={!draftTitle.trim()} onClick={save}>
                {t('mobile.card.save')}
              </button>
              <button
                type="button"
                className="btn btn--soft"
                onClick={() => {
                  setEditing(false)
                  setTrigger(null)
                }}
              >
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

      {coverOpen ? (
        <ImagePickerSheet
          worldId={worldId}
          title={t('mobile.card.cover')}
          currentMediaId={card.coverMediaId}
          removeLabel={t('mobile.card.removeCover')}
          onClose={() => setCoverOpen(false)}
          onRemove={() => {
            try {
              updateCard(db, card.id, { coverMediaId: null })
              setCoverOpen(false)
              changed()
            } catch (err) {
              showToast(errorMessage(locale, err))
            }
          }}
          onPick={(media) => {
            try {
              updateCard(db, card.id, { coverMediaId: media.id })
              setCoverOpen(false)
              changed()
              showToast(t('mobile.card.saved'))
            } catch (err) {
              showToast(errorMessage(locale, err))
            }
          }}
        />
      ) : null}

      {birthOpen ? (
        <BirthSheet
          calendar={calendar}
          initial={birthValue}
          onClose={() => setBirthOpen(false)}
          onSave={saveBirth}
        />
      ) : null}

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
