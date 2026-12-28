import { useMemo, useState } from 'react'
import { addMention, docFromText, planBuilder, worldBuilders, type BuilderId } from '@atlas/core/browser'
import { safeCall } from '../lib/safeApi'
import { useLocale, useT } from '../store/locale'
import { usePlayerMode } from '../store/player'
import { useUi } from '../store/ui'
import { useWorkspace } from '../store/workspace'

/**
 * Construtores guiados (1.0.33): botão ao lado do + Card abre o guia
 * por perguntas (ecossistema, cultura, panteão, facções). Um guia de
 * cada vez, pular e voltar pode; no fim, revisão e os cards nascem
 * ligados por menções reais, nos tipos fixos que já existem.
 * Modo jogador: o botão não aparece (criar é do mestre).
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

function GuidedBuilderModal({ onClose }: { onClose: () => void }) {
  const t = useT()
  const locale = useLocale((s) => s.locale)
  const builders = useMemo(() => worldBuilders(locale), [locale])
  const [builderId, setBuilderId] = useState<BuilderId | null>(null)
  const [step, setStep] = useState(0)
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)

  const def = builders.find((b) => b.id === builderId) ?? null
  const reviewing = def !== null && step >= def.questions.length
  const question = def && !reviewing ? def.questions[step] : null
  const plan = def ? planBuilder(locale, def.id, answers) : null

  const create = async () => {
    if (!def || !plan || busy) return
    setBusy(true)
    try {
      const state = useWorkspace.getState()
      const worldId = state.activeWorldId
      if (!worldId) throw new Error('nenhum mundo ativo')
      const typeIdOf = (icon: string) => state.cardTypes.find((type) => type.icon === icon)?.id ?? null

      const main = await state.createCard({ title: plan.main.title, typeId: typeIdOf(plan.main.typeIcon) })
      const relatedCards = []
      for (const rel of plan.related) {
        const card = await state.createCard({ title: rel.title, typeId: typeIdOf(rel.typeIcon) })
        const content = addMention(docFromText(rel.contentText), main.id, main.title)
        await safeCall(t('builder.error'), () =>
          window.atlas.cards.update(card.id, { content, properties: rel.properties }),
        )
        relatedCards.push(card)
      }
      let mainContent = docFromText(plan.main.contentText)
      for (const card of relatedCards) mainContent = addMention(mainContent, card.id, card.title)
      await safeCall(t('builder.error'), () =>
        window.atlas.cards.update(main.id, { content: mainContent, properties: plan.main.properties }),
      )
      await state.loadWorldData(worldId)
      state.selectCard(main.id)
      useUi.getState().showToast(t('builder.created', { count: 1 + relatedCards.length }))
      onClose()
    } catch {
      useUi.getState().showToast(t('builder.error'))
    } finally {
      setBusy(false)
    }
  }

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
      <div className="max-h-[90vh] w-full max-w-lg overflow-auto rounded-xl border border-line bg-panel p-5 shadow-xl">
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
            <div className="mt-4 grid grid-cols-2 gap-3">
              {builders.map((builder) => (
                <button
                  key={builder.id}
                  className="rounded-xl border border-line bg-raised px-4 py-4 text-left hover:border-accent"
                  data-builder-choice={builder.id}
                  onClick={() => {
                    setBuilderId(builder.id)
                    setStep(0)
                    setAnswers({})
                  }}
                >
                  <span className="text-2xl" aria-hidden>{builder.icon}</span>
                  <span className="mt-1 block font-serif text-lg">{builder.title}</span>
                  <span className="mt-1 block text-sm text-muted">{builder.description}</span>
                </button>
              ))}
            </div>
          </>
        )}

        {def && question && (
          <div data-builder-question={question.id}>
            <p className="text-xs text-muted">
              {t('builder.step', { step: step + 1, total: def.questions.length })}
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
            {question.options && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {question.options.map((option) => (
                  <button
                    key={option}
                    className={`rounded-full px-3 py-1 text-sm ${answers[question.id] === option ? 'bg-accent text-accent-ink' : 'bg-raised'}`}
                    data-builder-option={option}
                    onClick={() => setAnswers((prev) => ({ ...prev, [question.id]: option }))}
                  >
                    {option}
                  </button>
                ))}
              </div>
            )}
            <textarea
              id="builder-answer"
              className="mt-3 min-h-24 w-full rounded bg-raised px-3 py-2 outline-none"
              data-builder-answer
              placeholder={question.placeholder ?? t('builder.answerPlaceholder')}
              value={answers[question.id] ?? ''}
              autoFocus
              onChange={(e) => setAnswers((prev) => ({ ...prev, [question.id]: e.target.value }))}
            />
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
              <button
                className="rounded px-4 py-2 text-muted hover:text-ink"
                data-builder-skip
                onClick={() => {
                  setAnswers((prev) => ({ ...prev, [question.id]: '' }))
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
            <h3 className="font-serif text-lg">{t('builder.reviewTitle')}</h3>
            <ul className="mt-3 flex flex-col gap-2">
              <li className="rounded-lg bg-raised px-3 py-2">
                <span className="font-serif font-medium">{plan.main.title}</span>
                <span className="text-sm text-muted"> · {def.title}</span>
              </li>
              {plan.related.map((rel) => (
                <li key={`${rel.typeIcon}-${rel.title}`} className="rounded-lg bg-raised px-3 py-2">
                  <span className="font-serif font-medium">{rel.title}</span>
                  <span className="text-sm text-muted"> · {rel.role}</span>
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
