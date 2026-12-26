import { useCallback, useEffect, useRef, useState } from 'react'
import type { CombatState, Combatant, GameTableTab, QuickMonster } from '@atlas/core'
import { GAME_TABLE_TABS, matchesCardQuery } from '@atlas/core/browser'
import { safeCall } from '../lib/safeApi'
import { useDice } from '../store/dice'
import { useT } from '../store/locale'
import { useUi } from '../store/ui'
import { useWorkspace } from '../store/workspace'
import { CharacterSheetsView } from './CharacterSheetsView'
import { ConfirmDialog } from './ConfirmDialog'
import { DiceView } from './DiceSystem'
import { LoadingState } from './LoadingState'
import { QuestsView } from './QuestsView'

/**
 * Mesa de RPG (0.6.46, pedido do laderic: ferramentas de mesa numa aba
 * só, porque há abas demais). A seção lateral única **Mesa** reúne em
 * subabas internas: Combate/Iniciativa e Tela do mestre (novos) e
 * Dados e geradores, Missões e sessões e Fichas (movidos — as seções
 * próprias Dados/Eventos/Fichas saíram da barra lateral).
 *
 * No modo jogador a Mesa é do mestre: combate e tela do mestre somem
 * (o main também recusa os canais), e ficam dados (rolando como
 * sempre), missões/sessões filtradas e fichas só leitura.
 */

const PLAYER_TABS: GameTableTab[] = ['dados', 'missoes', 'fichas']

export function MesaView({
  worldId,
  tab,
  onTabChange,
  openSheetId,
  onOpenCard,
  playerMode,
}: {
  worldId: string
  tab: GameTableTab
  onTabChange: (tab: GameTableTab) => void
  openSheetId: string | null
  onOpenCard: (id: string) => void
  playerMode: boolean
}) {
  const t = useT()
  const tabs = playerMode ? PLAYER_TABS : GAME_TABLE_TABS
  const effectiveTab = tabs.includes(tab) ? tab : 'dados'
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <div>
        <h2 className="font-serif text-2xl">{t('mesa.title')}</h2>
        <p className="mt-1 max-w-3xl text-sm text-muted">{playerMode ? t('mesa.playerHint') : t('mesa.intro')}</p>
      </div>
      <div className="flex flex-wrap gap-1 border-b border-line pb-2" role="tablist" aria-label={t('mesa.title')}>
        {tabs.map((id) => (
          <button
            key={id}
            role="tab"
            aria-selected={effectiveTab === id}
            data-mesa-tab={id}
            className={`rounded-full px-4 py-1.5 text-sm ${
              effectiveTab === id ? 'bg-accent font-medium text-accent-ink' : 'text-muted hover:bg-raised hover:text-ink'
            }`}
            onClick={() => onTabChange(id)}
          >
            {t(`mesa.tab.${id}`)}
          </button>
        ))}
      </div>
      {effectiveTab === 'combate' && !playerMode ? (
        <CombatPanel worldId={worldId} />
      ) : effectiveTab === 'mestre' && !playerMode ? (
        <GmScreenPanel worldId={worldId} onOpenTab={onTabChange} />
      ) : effectiveTab === 'dados' ? (
        <DiceView worldId={worldId} />
      ) : effectiveTab === 'missoes' ? (
        <QuestsView worldId={worldId} onOpenCard={onOpenCard} />
      ) : (
        <CharacterSheetsView worldId={worldId} openSheetId={openSheetId} />
      )}
    </div>
  )
}

/* ---------------- Combate / Iniciativa ---------------- */

function CombatPanel({ worldId }: { worldId: string }) {
  const t = useT()
  const cards = useWorkspace((s) => s.cards)
  const [state, setState] = useState<CombatState | null>(null)
  const [confirmClear, setConfirmClear] = useState(false)
  const [name, setName] = useState('')
  const [initiative, setInitiative] = useState('')
  const [bonus, setBonus] = useState('0')
  const [hp, setHp] = useState('10')
  const [condition, setCondition] = useState('')
  const [cardSearch, setCardSearch] = useState('')

  useEffect(() => {
    let alive = true
    setState(null)
    void safeCall(t('mesa.loadError'), () => window.atlas.mesa.combat(worldId))
      .then((loaded) => {
        if (alive) setState(loaded)
      })
      .catch(() => {
        if (alive) setState({ worldId, combatants: [], round: 1, currentCombatantId: null, updatedAt: 0 })
      })
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [worldId])

  const run = useCallback(
    async (fn: () => Promise<{ ok: true; data: CombatState } | { ok: false; error: { code: string; message: string } }>) => {
      try {
        const next = await safeCall(t('mesa.saveError'), fn)
        setState(next)
        return next
      } catch {
        return null
      }
    },
    [t],
  )

  if (!state) return <LoadingState label={t('mesa.combat.title')} lines={4} />

  const current = state.combatants.find((c) => c.id === state.currentCombatantId) ?? null
  const matchingCards = cards
    .filter((c) => matchesCardQuery(c, cardSearch))
    .slice(0, 8)

  const addManual = async () => {
    if (!name.trim()) return
    const next = await run(() =>
      window.atlas.mesa.addCombatant(worldId, {
        name: name.trim(),
        initiative: initiative.trim() === '' ? null : Number(initiative),
        initiativeBonus: Number(bonus) || 0,
        hpCurrent: Number(hp) || 0,
        hpMax: Number(hp) || 0,
        condition: condition.trim(),
      }),
    )
    if (next) {
      useUi.getState().showToast(t('mesa.combat.addedToast', { name: name.trim() }))
      setName('')
      setInitiative('')
      setCondition('')
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-auto pr-1">
      <section className="card-surface flex flex-col gap-3 p-5" aria-label={t('mesa.combat.title')}>
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-serif text-xl">{t('mesa.combat.title')}</h3>
          <span className="rounded-full bg-raised px-3 py-1 text-sm font-medium">{t('mesa.combat.round', { round: state.round })}</span>
          <span className="text-sm text-muted">
            {current ? t('mesa.combat.currentTurn', { name: current.name }) : t('mesa.combat.noTurn')}
          </span>
          <span className="flex-1" />
          <button
            className="btn btn-ghost btn-sm"
            disabled={state.combatants.length === 0}
            onClick={() => void run(() => window.atlas.mesa.rollInitiative(worldId, null))}
          >
            {t('mesa.combat.rollAll')}
          </button>
          <button
            className="btn btn-primary btn-sm"
            disabled={state.combatants.length === 0}
            onClick={() => void run(() => window.atlas.mesa.nextTurn(worldId))}
          >
            {t('mesa.combat.nextTurn')}
          </button>
          <button className="btn btn-ghost btn-sm" disabled={state.combatants.length === 0} onClick={() => setConfirmClear(true)}>
            {t('mesa.combat.clear')}
          </button>
        </div>
        <p className="text-sm text-muted">{t('mesa.combat.intro')}</p>
        {state.combatants.length === 0 ? (
          <p className="text-sm text-muted">{t('mesa.combat.empty')}</p>
        ) : (
          <ol className="flex flex-col gap-2">
            {state.combatants.map((combatant) => (
              <CombatantRow
                key={combatant.id}
                combatant={combatant}
                isCurrent={combatant.id === state.currentCombatantId}
                onRun={run}
                worldId={worldId}
              />
            ))}
          </ol>
        )}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card-surface flex flex-col gap-3 p-5" aria-label={t('mesa.combat.addManual')}>
          <h3 className="font-serif text-lg">{t('mesa.combat.addManual')}</h3>
          <label className="flex flex-col gap-1 text-sm">
            {t('mesa.combat.name')}
            <input
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t('mesa.combat.namePlaceholder')}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void addManual()
              }}
            />
          </label>
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-sm">
              {t('mesa.combat.initiative')}
              <input className="input" type="number" value={initiative} onChange={(e) => setInitiative(e.target.value)} />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              {t('mesa.combat.bonus')}
              <input className="input" type="number" value={bonus} onChange={(e) => setBonus(e.target.value)} title={t('mesa.combat.bonusHint')} />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              {t('mesa.combat.hp')}
              <input className="input" type="number" value={hp} onChange={(e) => setHp(e.target.value)} />
            </label>
          </div>
          <label className="flex flex-col gap-1 text-sm">
            {t('mesa.combat.condition')}
            <input
              className="input"
              value={condition}
              onChange={(e) => setCondition(e.target.value)}
              placeholder={t('mesa.combat.conditionPlaceholder')}
            />
          </label>
          <button className="btn btn-primary btn-sm self-start" disabled={!name.trim()} onClick={() => void addManual()}>
            {t('mesa.combat.add')}
          </button>
        </section>

        <section className="card-surface flex flex-col gap-3 p-5" aria-label={t('mesa.combat.addFromCard')}>
          <h3 className="font-serif text-lg">{t('mesa.combat.addFromCard')}</h3>
          <input
            className="input"
            value={cardSearch}
            onChange={(e) => setCardSearch(e.target.value)}
            placeholder={t('mesa.combat.cardSearch')}
            aria-label={t('mesa.combat.cardSearch')}
          />
          {matchingCards.length === 0 ? (
            <p className="text-sm text-muted">{t('mesa.combat.noCards')}</p>
          ) : (
            <div className="flex flex-col gap-1">
              {matchingCards.map((card) => (
                <button
                  key={card.id}
                  className="rounded px-3 py-2 text-left text-sm hover:bg-raised"
                  onClick={async () => {
                    const next = await run(() => window.atlas.mesa.addCombatantFromCard(worldId, card.id))
                    if (next) useUi.getState().showToast(t('mesa.combat.addedToast', { name: card.title }))
                  }}
                >
                  {card.title}
                </button>
              ))}
            </div>
          )}
        </section>
      </div>

      {confirmClear && (
        <ConfirmDialog
          title={t('mesa.combat.clearTitle')}
          message={t('mesa.combat.clearMessage')}
          confirmLabel={t('mesa.combat.clearConfirm')}
          onCancel={() => setConfirmClear(false)}
          onConfirm={async () => {
            setConfirmClear(false)
            const next = await run(() => window.atlas.mesa.clearCombat(worldId))
            if (next) useUi.getState().showToast(t('mesa.combat.clearedToast'))
          }}
        />
      )}
    </div>
  )
}

function CombatantRow({
  combatant,
  isCurrent,
  onRun,
  worldId,
}: {
  combatant: Combatant
  isCurrent: boolean
  onRun: (fn: () => Promise<{ ok: true; data: CombatState } | { ok: false; error: { code: string; message: string } }>) => Promise<CombatState | null>
  worldId: string
}) {
  const t = useT()
  const [amount, setAmount] = useState('1')
  const [draft, setDraft] = useState({
    name: combatant.name,
    initiative: combatant.initiative === null ? '' : String(combatant.initiative),
    bonus: String(combatant.initiativeBonus),
    hpCurrent: String(combatant.hpCurrent),
    hpMax: String(combatant.hpMax),
    condition: combatant.condition,
  })
  // Sincroniza o rascunho quando o estado salvo muda por fora (dano,
  // cura, rolagem) — sem apagar o que está sendo digitado neste campo:
  // o commit é no blur, então o rascunho local manda até sair do campo.
  const savedKey = `${combatant.updatedAt}:${combatant.initiative}:${combatant.hpCurrent}`
  const lastSaved = useRef(savedKey)
  useEffect(() => {
    if (lastSaved.current !== savedKey) {
      lastSaved.current = savedKey
      setDraft({
        name: combatant.name,
        initiative: combatant.initiative === null ? '' : String(combatant.initiative),
        bonus: String(combatant.initiativeBonus),
        hpCurrent: String(combatant.hpCurrent),
        hpMax: String(combatant.hpMax),
        condition: combatant.condition,
      })
    }
  }, [savedKey, combatant])

  const commit = () => {
    const patch = {
      name: draft.name.trim() || combatant.name,
      initiative: draft.initiative.trim() === '' ? null : Number(draft.initiative),
      initiativeBonus: Number(draft.bonus) || 0,
      hpCurrent: Number(draft.hpCurrent) || 0,
      hpMax: Number(draft.hpMax) || 0,
      condition: draft.condition.trim(),
    }
    if (
      patch.name === combatant.name &&
      patch.initiative === combatant.initiative &&
      patch.initiativeBonus === combatant.initiativeBonus &&
      patch.hpCurrent === combatant.hpCurrent &&
      patch.hpMax === combatant.hpMax &&
      patch.condition === combatant.condition
    ) {
      return
    }
    void onRun(() => window.atlas.mesa.updateCombatant(combatant.id, patch))
  }

  const down = combatant.hpCurrent <= 0
  const amountValue = Math.max(0, Math.floor(Number(amount)) || 0)
  const smallInput = 'input px-2 py-1 text-sm'

  return (
    <li
      data-combatant={combatant.name}
      className={`flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2 ${
        isCurrent ? 'border-accent bg-raised shadow-sm' : 'border-line bg-panel'
      }`}
    >
      <span
        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full font-serif text-lg ${
          isCurrent ? 'bg-accent text-accent-ink' : 'bg-raised text-muted'
        }`}
        title={t('mesa.combat.initiative')}
      >
        {combatant.initiative ?? '—'}
      </span>
      <span className="flex min-w-36 flex-1 flex-col">
        <input
          className="bg-transparent font-medium outline-none"
          value={draft.name}
          aria-label={t('mesa.combat.nameOf', { name: combatant.name })}
          onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
          }}
        />
        {isCurrent && <span className="text-xs font-medium text-accent">{t('mesa.combat.currentTurn', { name: combatant.name })}</span>}
        {down && <span className="text-xs font-medium text-danger">{t('mesa.combat.down')}</span>}
      </span>
      <label className="flex items-center gap-1 text-xs text-muted">
        {t('mesa.combat.initiative')}
        <input
          className={smallInput} style={{ width: 64 }}
          type="number"
          value={draft.initiative}
          aria-label={t('mesa.combat.initiativeOf', { name: combatant.name })}
          onChange={(e) => setDraft({ ...draft, initiative: e.target.value })}
          onBlur={commit}
        />
      </label>
      <label className="flex items-center gap-1 text-xs text-muted">
        {t('mesa.combat.bonus')}
        <input
          className={smallInput} style={{ width: 64 }}
          type="number"
          value={draft.bonus}
          aria-label={t('mesa.combat.bonusOf', { name: combatant.name })}
          onChange={(e) => setDraft({ ...draft, bonus: e.target.value })}
          onBlur={commit}
        />
      </label>
      <button
        className="btn btn-ghost btn-sm"
        aria-label={t('mesa.combat.rollOne', { name: combatant.name })}
        title={t('mesa.combat.rollOne', { name: combatant.name })}
        onClick={() => void onRun(() => window.atlas.mesa.rollInitiative(worldId, combatant.id))}
      >
        d20
      </button>
      <label className="flex items-center gap-1 text-xs text-muted">
        {t('mesa.combat.hp')}
        <input
          className={`${smallInput} ${down ? 'text-danger' : ''}`} style={{ width: 64 }}
          type="number"
          value={draft.hpCurrent}
          aria-label={t('mesa.combat.hpCurrent', { name: combatant.name })}
          onChange={(e) => setDraft({ ...draft, hpCurrent: e.target.value })}
          onBlur={commit}
        />
        /
        <input
          className={smallInput} style={{ width: 64 }}
          type="number"
          value={draft.hpMax}
          aria-label={t('mesa.combat.hpMax', { name: combatant.name })}
          onChange={(e) => setDraft({ ...draft, hpMax: e.target.value })}
          onBlur={commit}
        />
      </label>
      <label className="flex items-center gap-1 text-xs text-muted">
        {t('mesa.combat.amount')}
        <input
          className={smallInput} style={{ width: 64 }}
          type="number"
          min={0}
          value={amount}
          aria-label={t('mesa.combat.amountOf', { name: combatant.name })}
          onChange={(e) => setAmount(e.target.value)}
        />
      </label>
      <button
        className="btn btn-ghost btn-sm"
        disabled={amountValue === 0}
        onClick={() => void onRun(() => window.atlas.mesa.combatantHp(combatant.id, -amountValue))}
      >
        {t('mesa.combat.damage')}
      </button>
      <button
        className="btn btn-ghost btn-sm"
        disabled={amountValue === 0}
        onClick={() => void onRun(() => window.atlas.mesa.combatantHp(combatant.id, amountValue))}
      >
        {t('mesa.combat.heal')}
      </button>
      <input
        className={`${smallInput} min-w-32 flex-1`}
        value={draft.condition}
        placeholder={t('mesa.combat.conditionPlaceholder')}
        aria-label={t('mesa.combat.conditionOf', { name: combatant.name })}
        onChange={(e) => setDraft({ ...draft, condition: e.target.value })}
        onBlur={commit}
      />
      <button
        className="btn btn-ghost btn-sm"
        aria-label={t('mesa.combat.remove', { name: combatant.name })}
        title={t('mesa.combat.remove', { name: combatant.name })}
        onClick={() => void onRun(() => window.atlas.mesa.removeCombatant(combatant.id))}
      >
        ×
      </button>
    </li>
  )
}

/* ---------------- Tela do mestre ---------------- */

const QUICK_DICE = ['d20', 'd12', 'd10', 'd8', 'd6', 'd4', 'd100'] as const

function GmScreenPanel({ worldId, onOpenTab }: { worldId: string; onOpenTab: (tab: GameTableTab) => void }) {
  const t = useT()
  const [diceResult, setDiceResult] = useState<string | null>(null)
  const [notes, setNotes] = useState<string | null>(null)
  const [notesSaved, setNotesSaved] = useState(false)
  const [monsters, setMonsters] = useState<QuickMonster[] | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [monsterToDelete, setMonsterToDelete] = useState<QuickMonster | null>(null)
  const [form, setForm] = useState({ name: '', hp: '10', defense: '', attack: '', notes: '' })
  const notesTimer = useRef<number | undefined>(undefined)

  const loadMonsters = useCallback(async () => {
    try {
      setMonsters(await safeCall(t('mesa.loadError'), () => window.atlas.mesa.monsters(worldId)))
    } catch {
      setMonsters([])
    }
  }, [t, worldId])

  useEffect(() => {
    let alive = true
    setNotes(null)
    setMonsters(null)
    void safeCall(t('mesa.loadError'), () => window.atlas.mesa.notes(worldId))
      .then((loaded) => {
        if (alive) setNotes(loaded.text)
      })
      .catch(() => {
        if (alive) setNotes('')
      })
    void loadMonsters()
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [worldId])

  const onNotesChange = (text: string) => {
    setNotes(text)
    setNotesSaved(false)
    window.clearTimeout(notesTimer.current)
    notesTimer.current = window.setTimeout(() => {
      void safeCall(t('mesa.saveError'), () => window.atlas.mesa.saveNotes(worldId, text))
        .then(() => setNotesSaved(true))
        .catch(() => undefined)
    }, 600)
  }

  const rollQuick = async (kind: (typeof QUICK_DICE)[number]) => {
    try {
      const roll = await safeCall(t('mesa.saveError'), () =>
        window.atlas.dice.roll({ worldId, selection: [{ kind, count: 1 }], modifier: 0 }),
      )
      useDice.getState().bumpHistory()
      setDiceResult(t('mesa.gm.diceResult', { die: kind, value: roll.total ?? roll.items[0]?.value ?? '—' }))
    } catch {
      // safeCall já mostrou o toast.
    }
  }

  const saveMonster = async () => {
    if (!form.name.trim()) return
    const input = {
      name: form.name.trim(),
      hp: Number(form.hp) || 0,
      defense: form.defense.trim(),
      attack: form.attack.trim(),
      notes: form.notes.trim(),
    }
    try {
      if (editingId) {
        await safeCall(t('mesa.saveError'), () => window.atlas.mesa.updateMonster(editingId, input))
      } else {
        await safeCall(t('mesa.saveError'), () => window.atlas.mesa.createMonster(worldId, input))
      }
      setForm({ name: '', hp: '10', defense: '', attack: '', notes: '' })
      setEditingId(null)
      await loadMonsters()
    } catch {
      // safeCall já mostrou o toast.
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-auto pr-1">
      <div>
        <h3 className="font-serif text-xl">{t('mesa.gm.title')}</h3>
        <p className="mt-1 max-w-3xl text-sm text-muted">{t('mesa.gm.intro')}</p>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card-surface flex flex-col gap-3 p-5" aria-label={t('mesa.gm.diceTitle')}>
          <h4 className="font-serif text-lg">{t('mesa.gm.diceTitle')}</h4>
          <p className="text-sm text-muted">{t('mesa.gm.diceHint')}</p>
          <div className="flex flex-wrap gap-2">
            {QUICK_DICE.map((kind) => (
              <button key={kind} className="btn btn-ghost btn-sm" onClick={() => void rollQuick(kind)}>
                {kind}
              </button>
            ))}
          </div>
          {diceResult && (
            <p className="font-serif text-2xl" role="status">
              {diceResult}
            </p>
          )}
          <div className="border-t border-line pt-3">
            <h4 className="font-serif text-lg">{t('mesa.gm.generatorsTitle')}</h4>
            <p className="mt-1 text-sm text-muted">{t('mesa.gm.generatorsHint')}</p>
            <button className="btn btn-primary btn-sm mt-2" onClick={() => onOpenTab('dados')}>
              {t('mesa.gm.openGenerators')}
            </button>
          </div>
        </section>

        <section className="card-surface flex flex-col gap-3 p-5" aria-label={t('mesa.gm.notesTitle')}>
          <h4 className="font-serif text-lg">{t('mesa.gm.notesTitle')}</h4>
          <p className="text-sm text-muted">{t('mesa.gm.notesHint')}</p>
          {notes === null ? (
            <LoadingState label={t('mesa.gm.notesTitle')} lines={3} />
          ) : (
            <textarea
              className="input min-h-40 flex-1"
              value={notes}
              placeholder={t('mesa.gm.notesPlaceholder')}
              aria-label={t('mesa.gm.notesTitle')}
              onChange={(e) => onNotesChange(e.target.value)}
              onBlur={() => {
                window.clearTimeout(notesTimer.current)
                void safeCall(t('mesa.saveError'), () => window.atlas.mesa.saveNotes(worldId, notes))
                  .then(() => setNotesSaved(true))
                  .catch(() => undefined)
              }}
            />
          )}
          {notesSaved && <p className="text-xs text-muted">{t('mesa.gm.notesSaved')}</p>}
        </section>
      </div>

      <section className="card-surface flex flex-col gap-3 p-5" aria-label={t('mesa.gm.monstersTitle')}>
        <h4 className="font-serif text-lg">{t('mesa.gm.monstersTitle')}</h4>
        <p className="text-sm text-muted">{t('mesa.gm.monstersHint')}</p>
        <div className="grid gap-2 md:grid-cols-2 lg:grid-cols-4">
          <label className="flex flex-col gap-1 text-sm">
            {t('mesa.gm.monsterName')}
            <input
              className="input"
              value={form.name}
              placeholder={t('mesa.gm.monsterNamePlaceholder')}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            {t('mesa.gm.monsterHp')}
            <input className="input" type="number" value={form.hp} onChange={(e) => setForm({ ...form, hp: e.target.value })} />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            {t('mesa.gm.monsterDefense')}
            <input
              className="input"
              value={form.defense}
              placeholder={t('mesa.gm.monsterDefensePlaceholder')}
              onChange={(e) => setForm({ ...form, defense: e.target.value })}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            {t('mesa.gm.monsterAttack')}
            <input
              className="input"
              value={form.attack}
              placeholder={t('mesa.gm.monsterAttackPlaceholder')}
              onChange={(e) => setForm({ ...form, attack: e.target.value })}
            />
          </label>
        </div>
        <label className="flex flex-col gap-1 text-sm">
          {t('mesa.gm.monsterNotes')}
          <textarea
            className="input min-h-16"
            value={form.notes}
            placeholder={t('mesa.gm.monsterNotesPlaceholder')}
            onChange={(e) => setForm({ ...form, notes: e.target.value })}
          />
        </label>
        <div className="flex gap-2">
          <button className="btn btn-primary btn-sm" disabled={!form.name.trim()} onClick={() => void saveMonster()}>
            {editingId ? t('mesa.gm.monsterSaveEdit') : t('mesa.gm.monsterAdd')}
          </button>
          {editingId && (
            <button
              className="btn btn-ghost btn-sm"
              onClick={() => {
                setEditingId(null)
                setForm({ name: '', hp: '10', defense: '', attack: '', notes: '' })
              }}
            >
              {t('mesa.gm.monsterCancelEdit')}
            </button>
          )}
        </div>
        {monsters === null ? (
          <LoadingState label={t('mesa.gm.monstersTitle')} lines={2} />
        ) : monsters.length === 0 ? (
          <p className="text-sm text-muted">{t('mesa.gm.monsterEmpty')}</p>
        ) : (
          <ul className="grid gap-2 md:grid-cols-2">
            {monsters.map((monster) => (
              <li key={monster.id} data-monster={monster.name} className="flex flex-col gap-1 rounded-lg border border-line bg-panel px-3 py-2">
                <span className="flex flex-wrap items-baseline gap-2">
                  <strong className="font-serif">{monster.name}</strong>
                  <span className="text-xs text-muted">{t('mesa.gm.hpLabel', { hp: monster.hp })}</span>
                  {monster.defense && <span className="text-xs text-muted">{t('mesa.gm.defenseLabel', { defense: monster.defense })}</span>}
                </span>
                {monster.attack && <span className="text-sm">{monster.attack}</span>}
                {monster.notes && <span className="whitespace-pre-wrap text-sm text-muted">{monster.notes}</span>}
                <span className="mt-1 flex flex-wrap gap-2">
                  <button
                    className="btn btn-primary btn-sm"
                    onClick={async () => {
                      try {
                        await safeCall(t('mesa.saveError'), () => window.atlas.mesa.sendMonsterToCombat(monster.id))
                        useUi.getState().showToast(t('mesa.gm.sentToast', { name: monster.name }))
                        onOpenTab('combate')
                      } catch {
                        // safeCall já mostrou o toast.
                      }
                    }}
                  >
                    {t('mesa.gm.sendToCombat')}
                  </button>
                  <button
                    className="btn btn-ghost btn-sm"
                    aria-label={t('mesa.gm.monsterEdit', { name: monster.name })}
                    onClick={() => {
                      setEditingId(monster.id)
                      setForm({
                        name: monster.name,
                        hp: String(monster.hp),
                        defense: monster.defense,
                        attack: monster.attack,
                        notes: monster.notes,
                      })
                    }}
                  >
                    {t('common.edit')}
                  </button>
                  <button
                    className="btn btn-ghost btn-sm"
                    aria-label={t('mesa.gm.monsterRemove', { name: monster.name })}
                    onClick={() => setMonsterToDelete(monster)}
                  >
                    {t('common.delete')}
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {monsterToDelete && (
        <ConfirmDialog
          title={t('mesa.gm.monsterRemoveTitle')}
          message={t('mesa.gm.monsterRemoveMessage', { name: monsterToDelete.name })}
          confirmLabel={t('mesa.gm.monsterRemoveConfirm')}
          onCancel={() => setMonsterToDelete(null)}
          onConfirm={async () => {
            const target = monsterToDelete
            setMonsterToDelete(null)
            try {
              await safeCall(t('mesa.saveError'), () => window.atlas.mesa.removeMonster(target.id))
              await loadMonsters()
            } catch {
              // safeCall já mostrou o toast.
            }
          }}
        />
      )}
    </div>
  )
}
