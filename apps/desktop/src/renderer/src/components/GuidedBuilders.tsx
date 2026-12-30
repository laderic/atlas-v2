import { useEffect, useMemo, useState } from 'react'
import type { Card, CardContent } from '@atlas/core'
import {
  addMention,
  applyBuilderUpdate,
  builderDateFromAnswer,
  builderForTypeIcon,
  builderPrefillFromCard,
  docFromText,
  docText,
  planBuilder,
  planBuilderUpdate,
  setBodyText,
  worldBuilders,
  type BuilderCardSnapshot,
  type BuilderDef,
  type BuilderId,
  type BuilderPrefill,
  type WorldCalendar,
} from '@atlas/core/browser'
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
 *
 * Na 1.0.43, card já criado passa pelo construtor de novo pelo
 * botão no card aberto: o guia do tipo abre preenchido com o que o
 * card tem hoje e, na revisão, cada mudança proposta (nome,
 * propriedade, seção de texto, ligação) é marcável por si — nada
 * entra direto, só o que a pessoa marcar, no mesmo card (pedido
 * do laderic: "coloca para poder escolher ta, n ser direto").
 *
 * Na 1.0.44, correção achada por ele testando: resposta de
 * propriedade estava indo também para o textão, criando e
 * refazendo. Agora propriedade vai só para a ficha; card antigo
 * com a seção duplicada ganha a remoção dela como item marcável
 * na revisão.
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

interface BuilderRerunContext {
  cardId: string
  worldId: string
  builderId: BuilderId
  snapshot: BuilderCardSnapshot
  doc: CardContent
  baseline: BuilderPrefill
  onApplied: (card: Card) => void
}

/**
 * Botão no card aberto para passar o card existente pelo
 * construtor do tipo dele de novo (1.0.43). Só aparece quando o
 * tipo tem construtor e fora do modo jogador.
 */
export function GuidedBuilderForCardButton({
  cardId,
  worldId,
  title,
  doc,
  properties,
  typeIcon,
  onBeforeOpen,
  onApplied,
}: {
  cardId: string
  worldId: string
  title: string
  doc: CardContent
  properties: Record<string, unknown>
  typeIcon: string | null
  /** Grava o que estiver pendente no editor antes de abrir o guia. */
  onBeforeOpen: () => Promise<void>
  onApplied: (card: Card) => void
}) {
  const t = useT()
  const locale = useLocale((s) => s.locale)
  const readOnly = usePlayerMode()
  const cards = useWorkspace((s) => s.cards)
  const cardTypes = useWorkspace((s) => s.cardTypes)
  const [open, setOpen] = useState(false)
  const def = builderForTypeIcon(locale, typeIcon)
  if (readOnly || !def) return null

  const snapshot: BuilderCardSnapshot = { title, contentText: docText(doc), properties }
  const existing = cards
    .filter((card) => card.id !== cardId)
    .map((card) => ({
      id: card.id,
      title: card.title,
      typeIcon: cardTypes.find((type) => type.id === card.typeId)?.icon ?? null,
    }))
  const baseline = builderPrefillFromCard(locale, def.id, snapshot, existing)

  return (
    <>
      <button
        className="rounded border border-line px-3 py-1.5 text-sm hover:bg-raised"
        data-builder-rerun-open
        onClick={() => {
          void onBeforeOpen().then(() => setOpen(true))
        }}
      >
        {t('builder.rerun.open')}
      </button>
      {open && (
        <GuidedBuilderModal
          onClose={() => setOpen(false)}
          rerun={{
            cardId,
            worldId,
            builderId: def.id,
            snapshot,
            doc,
            baseline,
            onApplied,
          }}
        />
      )}
    </>
  )
}

interface PickedCard {
  id: string
  title: string
}

function GuidedBuilderModal({
  onClose,
  rerun,
}: {
  onClose: () => void
  rerun?: BuilderRerunContext
}) {
  const t = useT()
  const locale = useLocale((s) => s.locale)
  const builders = useMemo(() => worldBuilders(locale), [locale])
  const cards = useWorkspace((s) => s.cards)
  const cardTypes = useWorkspace((s) => s.cardTypes)
  const activeWorldId = useWorkspace((s) => s.activeWorldId)
  const [builderId, setBuilderId] = useState<BuilderId | null>(rerun?.builderId ?? null)
  const [step, setStep] = useState(0)
  const [answers, setAnswers] = useState<Record<string, string>>(rerun?.baseline.answers ?? {})
  const [picked, setPicked] = useState<Record<string, PickedCard>>(rerun?.baseline.picked ?? {})
  const [busy, setBusy] = useState(false)
  const [calendar, setCalendar] = useState<WorldCalendar | null>(null)
  // Revisão do card existente (1.0.43): nada marcado de saída — só
  // entra o que a pessoa marcar, mudança por mudança.
  const [accepted, setAccepted] = useState<string[]>([])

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
    ? cards.filter(
        (card) =>
          card.id !== rerun?.cardId &&
          cardTypes.find((type) => type.id === card.typeId)?.icon === relatedDef.typeIcon,
      )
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

  // Mudanças propostas para o card existente, comparando com o que
  // ele tem hoje (baseline): pergunta pulada ou igual não propõe nada.
  const changes =
    rerun && def
      ? planBuilderUpdate(locale, def.id, {
          current: rerun.snapshot,
          baseline: rerun.baseline,
          answers,
          picked,
        })
      : []
  const changesKey = changes.map((change) => change.id).join('|')
  useEffect(() => {
    // Voltou e mudou resposta: marcação de mudança que sumiu sai;
    // mudança nova nasce desmarcada, para a pessoa escolher.
    setAccepted((prev) => prev.filter((id) => changesKey.split('|').includes(id)))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [changesKey])

  const applyRerun = async () => {
    if (!rerun || !def || busy || accepted.length === 0) return
    setBusy(true)
    try {
      const state = useWorkspace.getState()
      const typeIdOf = (icon: string) => state.cardTypes.find((type) => type.icon === icon)?.id ?? null
      const chosen = changes.filter((change) => accepted.includes(change.id))
      const titleChange = chosen.find((change) => change.kind === 'title')
      const finalTitle = titleChange?.after ?? rerun.snapshot.title

      // Ligações marcadas: escolhida liga no existente; nome escrito
      // nasce um card novo ligado. Desmarcada não cria nem liga nada.
      const resolvedLinks: Record<string, { id: string; title: string }> = {}
      for (const change of chosen.filter((item) => item.kind === 'link')) {
        if (change.pickedId) {
          resolvedLinks[change.questionId] = { id: change.pickedId, title: change.after }
          continue
        }
        if (!change.related) continue
        const card = await state.createCard({
          title: change.related.title,
          typeId: typeIdOf(change.related.typeIcon),
        })
        const content = addMention(docFromText(change.related.contentText), rerun.cardId, finalTitle)
        await safeCall(t('builder.rerun.error'), () =>
          window.atlas.cards.update(card.id, { content, properties: change.related!.properties }),
        )
        resolvedLinks[change.questionId] = { id: card.id, title: card.title }
      }

      const applied = applyBuilderUpdate(
        locale,
        def.id,
        rerun.snapshot,
        changes,
        accepted,
        resolvedLinks,
      )
      let doc = setBodyText(rerun.doc, applied.contentText)
      // Menções dos ligados atuais voltam junto (a troca de seção
      // pode ter tirado o @ do fim do texto), sem duplicar; as
      // ligações marcadas entram também.
      for (const [questionId, current] of Object.entries(rerun.baseline.picked)) {
        const swapped = chosen.some(
          (item) =>
            item.kind === 'link' &&
            item.questionId === questionId &&
            resolvedLinks[questionId] &&
            resolvedLinks[questionId].id !== current.id,
        )
        if (!swapped) doc = addMention(doc, current.id, current.title)
      }
      for (const change of chosen.filter((item) => item.kind === 'link')) {
        const resolved = resolvedLinks[change.questionId]
        if (resolved) doc = addMention(doc, resolved.id, resolved.title)
      }
      let updated = await safeCall(t('builder.rerun.error'), () =>
        window.atlas.cards.update(rerun.cardId, { content: doc, properties: applied.properties }),
      )
      if (titleChange) {
        // Nome novo entra pelo renomear que propaga às menções e
        // guarda o antigo como apelido — a marcação na revisão é a
        // confirmação da pessoa.
        const renamed = await safeCall(t('builder.rerun.error'), () =>
          window.atlas.cards.rename(rerun.cardId, applied.title),
        )
        updated = renamed.card
      }
      await state.loadWorldData(rerun.worldId)
      state.selectCard(rerun.cardId)
      rerun.onApplied(updated)
      useUi.getState().showToast(t('builder.rerun.applied', { count: chosen.length }))
      onClose()
    } catch {
      useUi.getState().showToast(t('builder.rerun.error'))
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
            {def
              ? rerun
                ? `${def.icon} ${def.title} · ${rerun.snapshot.title}`
                : `${def.icon} ${def.title}`
              : t('builder.title')}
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
            {rerun && step === 0 && (
              <p className="mb-3 rounded-lg bg-raised px-3 py-2 text-sm text-muted" data-builder-rerun-intro>
                {t('builder.rerun.intro')}
              </p>
            )}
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
            {rerun && <p className="mt-3 text-xs text-muted">{t('builder.rerun.keepHint')}</p>}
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
                  // Card existente: pular mantém o que ele já tem,
                  // sem apagar resposta nem ligação (1.0.43).
                  if (!rerun) {
                    setAnswers((prev) => ({ ...prev, [question.id]: '' }))
                    setPicked((prev) => {
                      const next = { ...prev }
                      delete next[question.id]
                      return next
                    })
                  }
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
                {step + 1 >= def.questions.length
                  ? rerun
                    ? t('builder.rerun.reviewTitle')
                    : t('builder.review')
                  : t('builder.next')}
              </button>
            </div>
          </div>
        )}

        {def && reviewing && rerun && (
          <div data-builder-review data-builder-rerun-review>
            <h3 className="font-serif text-lg">{t('builder.rerun.reviewTitle')}</h3>
            <p className="mt-1 text-sm text-muted">{t('builder.rerun.reviewHint')}</p>
            {changes.length === 0 ? (
              <p className="mt-3 rounded-lg bg-raised px-3 py-2 text-sm" data-builder-rerun-none>
                {t('builder.rerun.none')}
              </p>
            ) : (
              <>
                <div className="mt-3 flex items-center gap-2">
                  <button
                    className="rounded border border-line px-3 py-1.5 text-sm hover:bg-raised"
                    data-builder-mark-all
                    onClick={() => setAccepted(changes.map((change) => change.id))}
                  >
                    {t('builder.rerun.markAll')}
                  </button>
                  <button
                    className="rounded border border-line px-3 py-1.5 text-sm hover:bg-raised"
                    data-builder-unmark-all
                    onClick={() => setAccepted([])}
                  >
                    {t('builder.rerun.unmarkAll')}
                  </button>
                  <span className="text-sm text-muted" data-builder-accepted-count>
                    {accepted.length}/{changes.length}
                  </span>
                </div>
                <ul className="mt-3 flex flex-col gap-2">
                  {changes.map((change) => {
                    const marked = accepted.includes(change.id)
                    const clip = (value: string) =>
                      value.length > 240 ? `${value.slice(0, 240)}…` : value
                    return (
                      <li key={change.id}>
                        <label
                          className={`flex cursor-pointer items-start gap-3 rounded-lg border px-3 py-2.5 ${marked ? 'border-accent bg-raised' : 'border-line'}`}
                          data-builder-change={change.id}
                        >
                          <input
                            type="checkbox"
                            className="mt-1 h-4 w-4 shrink-0 accent-[var(--accent)]"
                            checked={marked}
                            data-builder-change-check={change.id}
                            onChange={(e) =>
                              setAccepted((prev) =>
                                e.target.checked
                                  ? [...prev, change.id]
                                  : prev.filter((id) => id !== change.id),
                              )
                            }
                          />
                          <span className="min-w-0 flex-1">
                            <span className="flex flex-wrap items-center gap-2">
                              <span className="font-serif font-medium">{change.label}</span>
                              <span className="rounded-full bg-panel px-2 py-0.5 text-xs text-muted">
                                {t(`builder.rerun.kind.${change.kind}`)}
                              </span>
                              {change.kind === 'link' && !change.pickedId && (
                                <span className="text-xs text-muted">{t('builder.rerun.newCard')}</span>
                              )}
                              {change.kind === 'link' && change.pickedId && (
                                <span className="text-xs text-muted">{t('builder.existing')}</span>
                              )}
                              {!change.after && (
                                <span className="text-xs text-muted">{t('builder.rerun.remove')}</span>
                              )}
                            </span>
                            <span className="mt-1 block text-sm text-muted">
                              {t('builder.rerun.before')}: {clip(change.before) || t('builder.rerun.empty')}
                            </span>
                            <span className="block text-sm">
                              {t('builder.rerun.after')}: {clip(change.after) || t('builder.rerun.empty')}
                            </span>
                          </span>
                        </label>
                      </li>
                    )
                  })}
                </ul>
              </>
            )}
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
                className="rounded px-4 py-2 text-muted hover:text-ink"
                data-builder-rerun-cancel
                onClick={onClose}
              >
                {t('common.close')}
              </button>
              <button
                className="rounded bg-accent px-4 py-2 font-medium text-accent-ink disabled:opacity-50"
                data-builder-apply
                disabled={busy || accepted.length === 0}
                onClick={() => void applyRerun()}
              >
                {t('builder.rerun.apply', { count: accepted.length })}
              </button>
            </div>
          </div>
        )}

        {def && reviewing && !rerun && plan && (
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
