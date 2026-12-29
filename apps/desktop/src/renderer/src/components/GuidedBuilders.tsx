import { useEffect, useMemo, useState } from 'react'
import { addMention, builderDateFromAnswer, docFromText, planBuilder, worldBuilders, type BuilderDef, type BuilderId, type WorldCalendar } from '@atlas/core/browser'
import { safeCall } from '../lib/safeApi'
import { useLocale, useT } from '../store/locale'
import { usePlayerMode } from '../store/player'
import { useUi } from '../store/ui'
import { useWorkspace } from '../store/workspace'
import { CardPickerField } from './CardPicker'
import { DateFieldInput } from './DateFieldInput'

/**
 * Construtores guiados (1.0.33; um para cada tipo de card na
 * 1.0.40; refeitos abrangendo tudo na 1.0.42): botão ao lado do
 * + Card abre o guia por perguntas em etapas — básico, detalhes,
 * história e ligações — cobrindo todas as propriedades do tipo e
 * as seções de texto dele, mais os temas de mundo. Um guia de cada
 * vez, pular pergunta ou etapa inteira e voltar pode; pergunta de
 * card ligado pode escolher um card que já existe (seletor com
 * busca, foto e tipo) ou escrever um nome curto e nasce um novo;
 * pergunta de data usa o calendário do mundo. No fim, revisão e os
 * cards nascem ligados por menções reais, com as propriedades do
 * tipo preenchidas. Modo jogador: o botão não aparece (criar é do
 * mestre).
 */
export function GuidedBuildersButton() {
  const t = useT()
  const readOnly = usePlayerMode()
  const [open, setOpen] = useState(false)
  if (readOnly) return null
  return (
    <>
      <button
        className="shrink-0 rounded border border-line px-3 py-2 text-sm hover:bg-raised"
        data-builder-open
        onClick={() => setOpen(true)}
      >
        {t('builder.open')}
      </button>
      {open && <GuidedBuilderModal onClose={() => setOpen(false)} />}
    </>
  )
}

interface PickedCard {
  id: string
  title: string
}

function GuidedBuilderModal({ onClose }: { onClose: () => void }) {
  const t = useT()
  const locale = useLocale((s) => s.locale)
  const builders = useMemo(() => worldBuilders(locale), [locale])
  const cards = useWorkspace((s) => s.cards)
  const cardTypes = useWorkspace((s) => s.cardTypes)
  const activeWorldId = useWorkspace((s) => s.activeWorldId)
  const [builderId, setBuilderId] = useState<BuilderId | null>(null)
  const [step, setStep] = useState(0)
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const [picked, setPicked] = useState<Record<string, PickedCard>>({})
  const [busy, setBusy] = useState(false)
  const [calendar, setCalendar] = useState<WorldCalendar | null>(null)

  // Calendário do mundo para as perguntas de data (nascimento/morte
  // do Personagem): os meses são os do mundo, como no card.
  useEffect(() => {
    if (!activeWorldId) return
    let alive = true
    safeCall(t('builder.error'), () => window.atlas.calendar.get(activeWorldId))
      .then((cal) => {
        if (alive) setCalendar(cal)
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [activeWorldId])

  const def = builders.find((b) => b.id === builderId) ?? null
  const reviewing = def !== null && step >= def.questions.length
  const question = def && !reviewing ? def.questions[step] : null
  const plan = def ? planBuilder(locale, def.id, answers) : null
  const relatedDef = def && question ? def.related.find((r) => r.questionId === question.id) ?? null : null
  const pickCandidates = relatedDef
    ? cards.filter((card) => cardTypes.find((type) => type.id === card.typeId)?.icon === relatedDef.typeIcon)
    : []

  const start = (builder: BuilderDef) => {
    setBuilderId(builder.id)
    setStep(0)
    setAnswers({})
    setPicked({})
  }

  // Pular a etapa inteira: vai para a primeira pergunta da próxima
  // etapa (ou para a revisão), sem apagar o que já foi respondido.
  const skipStage = () => {
    if (!def || !question) return
    const next = def.questions.findIndex((item, index) => index > step && item.stage !== question.stage)
    setStep(next === -1 ? def.questions.length : next)
  }
  const hasNextStage =
    def !== null &&
    question !== null &&
    def.questions.some((item, index) => index > step && item.stage !== question.stage)

  const create = async () => {
    if (!def || !plan || busy) return
    setBusy(true)
    try {
      const state = useWorkspace.getState()
      const worldId = state.activeWorldId
      if (!worldId) throw new Error('nenhum mundo ativo')
      const typeIdOf = (icon: string) => state.cardTypes.find((type) => type.icon === icon)?.id ?? null

      const main = await state.createCard({ title: plan.main.title, typeId: typeIdOf(plan.main.typeIcon) })
      const mainProperties: Record<string, unknown> = { ...plan.main.properties }
      const linkedCards: PickedCard[] = []
      let created = 1
      for (const rel of plan.related) {
        const existing = rel.questionId ? picked[rel.questionId] : undefined
        if (existing) {
          // Card que já existe: só liga — não cria outro nem mexe no
          // texto dele.
          linkedCards.push(existing)
          if (rel.propertyKey) {
            mainProperties[rel.propertyKey] = rel.propertyKind === 'card' ? existing.id : existing.title
          }
          continue
        }
        const card = await state.createCard({ title: rel.title, typeId: typeIdOf(rel.typeIcon) })
        created += 1
        const content = addMention(docFromText(rel.contentText), main.id, main.title)
        await safeCall(t('builder.error'), () =>
          window.atlas.cards.update(card.id, { content, properties: rel.properties }),
        )
        linkedCards.push(card)
        if (rel.propertyKey && rel.propertyKind === 'card') mainProperties[rel.propertyKey] = card.id
      }
      let mainContent = docFromText(plan.main.contentText)
      for (const card of linkedCards) mainContent = addMention(mainContent, card.id, card.title)
      await safeCall(t('builder.error'), () =>
        window.atlas.cards.update(main.id, { content: mainContent, properties: mainProperties }),
      )
      await state.loadWorldData(worldId)
      state.selectCard(main.id)
      useUi.getState().showToast(t('builder.created', { count: created }))
      onClose()
    } catch {
      useUi.getState().showToast(t('builder.error'))
    } finally {
      setBusy(false)
    }
  }

  const choiceGrid = (group: BuilderDef['group'], heading: string) => (
    <>
      <h3 className="mt-5 font-serif text-base text-muted" data-builder-group={group}>
        {heading}
      </h3>
      <div className="mt-2 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
        {builders
          .filter((builder) => builder.group === group)
          .map((builder) => (
            <button
              key={builder.id}
              className="rounded-xl border border-line bg-raised px-3.5 py-3 text-left hover:border-accent"
              data-builder-choice={builder.id}
              onClick={() => start(builder)}
            >
              <span className="text-xl" aria-hidden>{builder.icon}</span>
              <span className="mt-0.5 block font-serif text-base">{builder.title}</span>
              <span className="mt-0.5 block text-xs text-muted">{builder.description}</span>
            </button>
          ))}
      </div>
    </>
  )

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={t('builder.title')}
      data-builder-modal
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose()
      }}
    >
      <div className="max-h-[90vh] w-full max-w-2xl overflow-auto rounded-xl border border-line bg-panel p-5 shadow-xl">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-serif text-xl">
            {def ? `${def.icon} ${def.title}` : t('builder.title')}
          </h2>
          <button className="rounded px-2 py-1 text-muted hover:text-ink" onClick={onClose} aria-label={t('common.close')}>
            ×
          </button>
        </div>

        {!def && (
          <>
            <p className="text-sm text-muted">{t('builder.intro')}</p>
            {choiceGrid('tipo', t('builder.byType'))}
            {choiceGrid('tema', t('builder.byTheme'))}
          </>
        )}

        {def && question && (
          <div data-builder-question={question.id}>
            <p className="flex items-center gap-2 text-xs text-muted">
              <span
                className="rounded-full bg-raised px-2 py-0.5 font-medium text-ink"
                data-builder-stage={question.stage}
              >
                {t(`builder.stage.${question.stage}`)}
              </span>
              <span>{t('builder.step', { step: step + 1, total: def.questions.length })}</span>
            </p>
            <div className="mt-1 h-1.5 overflow-hidden rounded bg-raised" aria-hidden>
              <div
                className="h-full bg-accent transition-all"
                style={{ width: `${((step + 1) / def.questions.length) * 100}%` }}
              />
            </div>
            <label className="mt-4 block font-serif text-lg" htmlFor="builder-answer">
              {question.label}
            </label>
            {question.hint && <p className="mt-0.5 text-xs text-muted">{question.hint}</p>}
            {question.options && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {question.options.map((option) => (
                  <button
                    key={option}
                    className={`rounded-full px-3 py-1 text-sm ${answers[question.id] === option ? 'bg-accent text-accent-ink' : 'bg-raised'}`}
                    data-builder-option={option}
                    onClick={() => {
                      setAnswers((prev) => ({ ...prev, [question.id]: option }))
                      setPicked((prev) => {
                        const next = { ...prev }
                        delete next[question.id]
                        return next
                      })
                    }}
                  >
                    {option}
                  </button>
                ))}
              </div>
            )}
            {question.date ? (
              <div className="mt-3" data-builder-date>
                <DateFieldInput
                  calendar={calendar}
                  value={builderDateFromAnswer(answers[question.id] ?? '') ?? undefined}
                  onChange={(value) =>
                    setAnswers((prev) => ({
                      ...prev,
                      [question.id]: value ? JSON.stringify(value) : '',
                    }))
                  }
                />
              </div>
            ) : (
            <textarea
              id="builder-answer"
              className="mt-3 min-h-24 w-full rounded bg-raised px-3 py-2 outline-none"
              data-builder-answer
              inputMode={question.numeric ? 'numeric' : undefined}
              placeholder={question.placeholder ?? t('builder.answerPlaceholder')}
              value={answers[question.id] ?? ''}
              autoFocus
              onChange={(e) => {
                setAnswers((prev) => ({ ...prev, [question.id]: e.target.value }))
                // Escrever à mão desfaz a escolha de card existente:
                // nome escrito = card novo ligado.
                setPicked((prev) => {
                  if (!prev[question.id]) return prev
                  const next = { ...prev }
                  delete next[question.id]
                  return next
                })
              }}
            />
            )}
            {relatedDef && (
              <div className="mt-3 rounded-lg border border-line p-3" data-builder-pick-existing>
                <p className="text-sm font-medium">{t('builder.pickExisting')}</p>
                <p className="mt-0.5 text-xs text-muted">{t('builder.pickExistingHint')}</p>
                <div className="mt-2">
                  <CardPickerField
                    cards={pickCandidates}
                    value={picked[question.id]?.id ?? null}
                    noneLabel={t('builder.pickExisting')}
                    ariaLabel={t('builder.pickExisting')}
                    dataAttr={`builder-${question.id}`}
                    onPick={(card) => {
                      if (!card) return
                      setPicked((prev) => ({ ...prev, [question.id]: { id: card.id, title: card.title } }))
                      setAnswers((prev) => ({ ...prev, [question.id]: card.title }))
                    }}
                  />
                </div>
                {picked[question.id] && (
                  <p className="mt-2 text-xs text-muted" data-builder-picked>
                    {picked[question.id].title} · {t('builder.existing')}
                  </p>
                )}
              </div>
            )}
            <div className="mt-4 flex items-center gap-2">
              <button
                className="rounded border border-line px-4 py-2 disabled:opacity-40"
                data-builder-back
                disabled={step === 0}
                onClick={() => setStep((s) => Math.max(0, s - 1))}
              >
                {t('builder.back')}
              </button>
              <span className="flex-1" />
              {hasNextStage && (
                <button
                  className="rounded px-4 py-2 text-muted hover:text-ink"
                  data-builder-skip-stage
                  onClick={skipStage}
                >
                  {t('builder.skipStage')}
                </button>
              )}
              <button
                className="rounded px-4 py-2 text-muted hover:text-ink"
                data-builder-skip
                onClick={() => {
                  setAnswers((prev) => ({ ...prev, [question.id]: '' }))
                  setPicked((prev) => {
                    const next = { ...prev }
                    delete next[question.id]
                    return next
                  })
                  setStep((s) => s + 1)
                }}
              >
                {t('builder.skip')}
              </button>
              <button
                className="rounded bg-accent px-4 py-2 font-medium text-accent-ink"
                data-builder-next
                onClick={() => setStep((s) => s + 1)}
              >
                {step + 1 >= def.questions.length ? t('builder.review') : t('builder.next')}
              </button>
            </div>
          </div>
        )}

        {def && reviewing && plan && (
          <div data-builder-review>
            <h3 className="font-serif text-lg">{t('builder.reviewTitleAll')}</h3>
            <ul className="mt-3 flex flex-col gap-2">
              <li className="rounded-lg bg-raised px-3 py-2">
                <span className="font-serif font-medium">{plan.main.title}</span>
                <span className="text-sm text-muted"> · {def.title}</span>
              </li>
              {plan.related.map((rel) => (
                <li key={`${rel.typeIcon}-${rel.title}`} className="rounded-lg bg-raised px-3 py-2">
                  <span className="font-serif font-medium">{rel.title}</span>
                  <span className="text-sm text-muted">
                    {' '}· {rel.role}
                    {rel.questionId && picked[rel.questionId] ? ` · ${t('builder.existing')}` : ''}
                  </span>
                </li>
              ))}
            </ul>
            <div className="mt-4 flex items-center gap-2">
              <button
                className="rounded border border-line px-4 py-2"
                data-builder-back
                onClick={() => setStep(def.questions.length - 1)}
              >
                {t('builder.back')}
              </button>
              <span className="flex-1" />
              <button
                className="rounded bg-accent px-4 py-2 font-medium text-accent-ink disabled:opacity-50"
                data-builder-create
                disabled={busy}
                onClick={() => void create()}
              >
                {t('builder.create')}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
