import { useCallback, useEffect, useRef, useState } from 'react'
import { safeCall } from '../../lib/safeApi'
import { useLocale, useT } from '../../store/locale'
import type { CharacterSheet, SheetField, SheetFieldKind, SheetTableColumnKind, SimpleSheetData } from '@atlas/core'
import { evaluateSheetFormula, formatSheetNumber, sheetFieldNumericValue } from '@atlas/core/browser'
import { DotsInput, FIELD_KINDS, ROLL_DICE, ResourceInput, TableInput, UsesInput, fieldKindLabel } from './sheetFieldInputs'

/** Editor da ficha simples, extraído da tela de Fichas na 1.0.20 (Fase 5, item 33) sem mudar comportamento. */

/* ---------------- editor da ficha simples ---------------- */

export function SimpleSheetEditor({ sheet }: { sheet: CharacterSheet }) {
  const t = useT()
  const locale = useLocale((s) => s.locale)
  const initial = (sheet.data as SimpleSheetData).sections ?? []
  const [sections, setSections] = useState(initial)
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [addingTo, setAddingTo] = useState<number | null>(null)
  const [newFieldLabel, setNewFieldLabel] = useState('')
  const [newFieldKind, setNewFieldKind] = useState<SheetFieldKind>('text')
  const [newFieldDots, setNewFieldDots] = useState(5)
  const [newFieldOptions, setNewFieldOptions] = useState('')
  const [newFieldMax, setNewFieldMax] = useState(10)
  const [newFieldUses, setNewFieldUses] = useState(6)
  const [newFieldFormula, setNewFieldFormula] = useState('')
  const [rollResult, setRollResult] = useState<{ key: string; text: string } | null>(null)
  const timerRef = useRef<number | undefined>(undefined)
  const sheetIdRef = useRef(sheet.id)

  // Trocar de ficha recarrega as seções.
  useEffect(() => {
    if (sheetIdRef.current !== sheet.id) {
      sheetIdRef.current = sheet.id
      setSections((sheet.data as SimpleSheetData).sections ?? [])
      setAddingTo(null)
    }
  }, [sheet.id, sheet.data])

  const scheduleSave = useCallback(
    (next: SimpleSheetData['sections']) => {
      window.clearTimeout(timerRef.current)
      setSaveState('saving')
      timerRef.current = window.setTimeout(() => {
        void (async () => {
          try {
            await safeCall(t('sheets.simple.saveError'), () => window.atlas.fichas.update(sheet.id, { data: { sections: next } }))
            setSaveState('saved')
          } catch {
            setSaveState('error')
          }
        })()
      }, 700)
    },
    [sheet.id],
  )

  const setNext = (next: SimpleSheetData['sections']) => {
    setSections(next)
    scheduleSave(next)
  }

  const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`

  const allFields = sections.flatMap((s) => s.fields)

  /**
   * Rolar da ficha (0.6.56): o dado configurado no campo, com o valor
   * dele (ou da coluna de bônus da linha) somado, usando os dados da
   * Mesa — a jogada entra no histórico com o nome da ficha e do campo.
   */
  const rollFromSheet = async (key: string, field: SheetField, bonus: number, label: string) => {
    if (!field.rollDie) return
    const modifier = Math.max(-100, Math.min(100, Math.floor(bonus) || 0))
    try {
      const roll = await safeCall(t('sheets.simple.roll.error'), () =>
        window.atlas.dice.roll({
          worldId: sheet.worldId,
          selection: [{ kind: field.rollDie!, count: 1 }],
          modifier,
          label: `${sheet.name}: ${label}`,
        }),
      )
      const face = roll.items[0]?.value ?? 0
      const text =
        modifier === 0
          ? t('sheets.simple.roll.resultNoBonus', { die: field.rollDie, total: roll.total ?? face })
          : t('sheets.simple.roll.result', {
              die: field.rollDie,
              face,
              bonus: modifier > 0 ? `+ ${modifier}` : `− ${Math.abs(modifier)}`,
              total: roll.total ?? face + modifier,
            })
      setRollResult({ key, text })
    } catch {
      setRollResult(null)
    }
  }

  const updateField = (si: number, fi: number, patch: Partial<SheetField>) => {
    const next = sections.map((s, i) => (i === si ? { ...s, fields: s.fields.map((f, j) => (j === fi ? { ...f, ...patch } : f)) } : s))
    setNext(next)
  }

  const addField = (si: number) => {
    if (!newFieldLabel.trim()) return
    const field: SheetField = { id: newId(), label: newFieldLabel.trim(), kind: newFieldKind, value: '' }
    if (newFieldKind === 'dots') field.dots = Math.max(1, Math.min(10, newFieldDots))
    if (newFieldKind === 'resource') {
      field.max = Math.max(0, Math.min(9999, newFieldMax))
      field.temp = 0
      field.value = String(field.max)
    }
    if (newFieldKind === 'calculated') field.formula = newFieldFormula.trim()
    if (newFieldKind === 'table') {
      const nameCol = { id: newId(), label: t('sheets.simple.table.defaultNameColumn'), kind: 'text' as SheetTableColumnKind }
      const valueCol = { id: newId(), label: t('sheets.simple.table.defaultValueColumn'), kind: 'number' as SheetTableColumnKind }
      field.columns = [nameCol, valueCol]
      field.rows = [{ id: newId(), cells: { [nameCol.id]: '', [valueCol.id]: '' } }]
    }
    if (newFieldKind === 'uses') {
      field.uses = Math.max(1, Math.min(60, newFieldUses))
      field.value = '0'
    }
    if (newFieldKind === 'select') {
      field.options = newFieldOptions
        .split(',')
        .map((o) => o.trim())
        .filter((o) => o !== '')
        .slice(0, 20)
    }
    const next = sections.map((s, i) => (i === si ? { ...s, fields: [...s.fields, field] } : s))
    setNext(next)
    setNewFieldLabel('')
    setNewFieldOptions('')
    setNewFieldFormula('')
    setAddingTo(null)
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-xs text-muted">
        {saveState === 'saving' ? t('common.save.saving') : saveState === 'saved' ? t('sheets.saved') : saveState === 'error' ? t('sheets.simple.notSaved') : t('sheets.simple.autosaveHint')}
      </p>
      {sections.map((section, si) => (
        <section key={section.id} className="flex flex-col gap-2 rounded-xl border border-line bg-panel p-4" aria-label={t('sheets.simple.sectionAria', { title: section.title })}>
          <div className="flex items-center gap-2">
            <input
              className="min-w-0 flex-1 rounded bg-raised px-3 py-1.5 font-serif text-lg outline-none"
              value={section.title}
              onChange={(e) => {
                const next = sections.map((s, i) => (i === si ? { ...s, title: e.target.value } : s))
                setNext(next)
              }}
              aria-label={t('sheets.simple.sectionTitleAria')}
            />
            <button
              className="shrink-0 rounded border border-line px-2 py-1 text-xs text-danger"
              onClick={() => setNext(sections.filter((_, i) => i !== si))}
              aria-label={t('sheets.simple.removeSectionAria', { title: section.title })}
            >
              {t('sheets.simple.removeSection')}
            </button>
          </div>
          {section.fields.map((field, fi) => {
            const kind: SheetFieldKind = field.kind ?? 'text'
            return (
              <div key={field.id} className="flex flex-col gap-1">
                <div className="flex items-center gap-2">
                  <input
                    className="w-44 shrink-0 rounded bg-raised px-3 py-2 text-sm outline-none"
                    value={field.label}
                    onChange={(e) => updateField(si, fi, { label: e.target.value })}
                    placeholder={t('sheets.simple.fieldLabelPlaceholder')}
                    aria-label={t('sheets.simple.fieldLabelAria')}
                  />
                  {kind === 'notes' ? (
                    <textarea
                      spellCheck
                      lang={locale}
                      className="min-w-0 flex-1 resize-y rounded bg-raised px-3 py-2 text-sm outline-none"
                      rows={4}
                      value={field.value}
                      onChange={(e) => updateField(si, fi, { value: e.target.value })}
                      placeholder={t('sheets.simple.notesPlaceholder')}
                      aria-label={t('sheets.simple.notesAria', { label: field.label || t('sheets.simple.unnamedField') })}
                    />
                  ) : kind === 'dots' ? (
                    <DotsInput field={field} onChange={(value) => updateField(si, fi, { value })} />
                  ) : kind === 'resource' ? (
                    <ResourceInput field={field} onChange={(patch) => updateField(si, fi, patch)} />
                  ) : kind === 'uses' ? (
                    <UsesInput field={field} onChange={(value) => updateField(si, fi, { value })} />
                  ) : kind === 'table' ? (
                    <TableInput
                      field={field}
                      onChange={(patch) => updateField(si, fi, patch)}
                      onRollRow={(row) => {
                        const bonusCol = (field.columns ?? []).find((c) => c.id === field.rollBonusColumnId)
                        const bonus = bonusCol ? Number(String(row.cells[bonusCol.id] ?? '').replace(',', '.')) || 0 : 0
                        const name = row.cells[(field.columns ?? [])[0]?.id ?? ''] || field.label
                        void rollFromSheet(`${field.id}:${row.id}`, field, bonus, name)
                      }}
                    />
                  ) : kind === 'calculated' ? (
                    <span className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                      {(() => {
                        const result = evaluateSheetFormula(field.formula ?? '', allFields)
                        return (
                          <>
                            <span className="min-w-16 rounded bg-raised px-3 py-2 text-center text-lg font-semibold" aria-label={field.label}>
                              {result.value !== null ? formatSheetNumber(result.value) : '—'}
                            </span>
                            <input
                              className="min-w-40 flex-1 rounded bg-raised px-3 py-2 text-sm outline-none"
                              value={field.formula ?? ''}
                              onChange={(e) => updateField(si, fi, { formula: e.target.value })}
                              placeholder={t('sheets.simple.calculated.formulaPlaceholder')}
                              aria-label={t('sheets.simple.calculated.formulaAria', { label: field.label })}
                            />
                            {result.error && (
                              <span className="w-full text-xs text-danger">
                                {t(
                                  result.error === 'formula-campo'
                                    ? 'sheets.simple.calculated.errorField'
                                    : result.error === 'formula-ciclo'
                                      ? 'sheets.simple.calculated.errorCycle'
                                      : result.error === 'formula-divisao'
                                        ? 'sheets.simple.calculated.errorDivision'
                                        : 'sheets.simple.calculated.errorSyntax',
                                )}
                              </span>
                            )}
                          </>
                        )
                      })()}
                    </span>
                  ) : kind === 'checkbox' ? (
                    <label className="flex min-w-0 flex-1 items-center gap-2 text-sm">
                      <input type="checkbox" checked={field.value === 'true'} onChange={(e) => updateField(si, fi, { value: e.target.checked ? 'true' : 'false' })} aria-label={field.label || t('sheets.fieldKind.checkbox.label')} />
                      {field.value === 'true' ? t('common.yes') : t('common.no')}
                    </label>
                  ) : kind === 'select' ? (
                    <select
                      className="min-w-0 flex-1 rounded bg-raised px-3 py-2 text-sm outline-none"
                      value={field.value}
                      onChange={(e) => updateField(si, fi, { value: e.target.value })}
                      aria-label={t('sheets.simple.valueAria', { label: field.label || t('sheets.simple.unnamedField') })}
                    >
                      <option value="">—</option>
                      {(field.options ?? []).map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  ) : kind === 'date' ? (
                    <input
                      type="date"
                      className="min-w-0 flex-1 rounded bg-raised px-3 py-2 text-sm outline-none"
                      value={field.value}
                      onChange={(e) => updateField(si, fi, { value: e.target.value })}
                      aria-label={t('sheets.simple.dateAria', { label: field.label || t('sheets.simple.unnamedField') })}
                    />
                  ) : kind === 'number' ? (
                    <input
                      type="number"
                      className="min-w-0 flex-1 rounded bg-raised px-3 py-2 text-sm outline-none"
                      value={field.value}
                      onChange={(e) => updateField(si, fi, { value: e.target.value })}
                      placeholder="0"
                      aria-label={t('sheets.simple.numberAria', { label: field.label || t('sheets.simple.unnamedField') })}
                    />
                  ) : (
                    <input
                      className="min-w-0 flex-1 rounded bg-raised px-3 py-2 text-sm outline-none"
                      value={field.value}
                      onChange={(e) => updateField(si, fi, { value: e.target.value })}
                      placeholder={t('sheets.simple.valuePlaceholder')}
                      aria-label={t('sheets.simple.valueAria', { label: field.label || t('sheets.simple.unnamedField') })}
                    />
                  )}
                  {(kind === 'number' || kind === 'calculated') && field.rollDie && (
                    <button
                      type="button"
                      className="shrink-0 rounded border border-line px-2 py-1 text-sm"
                      onClick={() => void rollFromSheet(field.id, field, sheetFieldNumericValue(field, allFields) ?? 0, field.label)}
                      aria-label={t('sheets.simple.roll.buttonAria', { label: field.label })}
                    >
                      🎲 {field.rollDie}
                    </button>
                  )}
                  <button
                    className="shrink-0 rounded border border-line px-2 py-1 text-xs text-danger"
                    onClick={() => {
                      const next = sections.map((s, i) => (i === si ? { ...s, fields: s.fields.filter((_, j) => j !== fi) } : s))
                      setNext(next)
                    }}
                    aria-label={t('sheets.simple.removeFieldAria', { label: field.label })}
                  >
                    ×
                  </button>
                </div>
                <div className="flex items-center gap-2 pl-48 text-xs text-muted">
                  <span>{fieldKindLabel(t, kind)}</span>
                  {(kind === 'number' || kind === 'calculated' || kind === 'table') && (
                    <label className="flex items-center gap-1">
                      {t('sheets.simple.roll.label')}
                      <select
                        className="rounded bg-raised px-1 py-1 text-xs outline-none"
                        value={field.rollDie ?? ''}
                        onChange={(e) => updateField(si, fi, { rollDie: e.target.value === '' ? undefined : (e.target.value as SheetField['rollDie']) })}
                        aria-label={t('sheets.simple.roll.dieAria', { label: field.label })}
                      >
                        <option value="">{t('sheets.simple.roll.none')}</option>
                        {ROLL_DICE.map((die) => (
                          <option key={die} value={die}>
                            {die}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  {kind === 'table' && field.rollDie && (
                    <label className="flex items-center gap-1">
                      {t('sheets.simple.roll.bonusColumnLabel')}
                      <select
                        className="rounded bg-raised px-1 py-1 text-xs outline-none"
                        value={field.rollBonusColumnId ?? ''}
                        onChange={(e) => updateField(si, fi, { rollBonusColumnId: e.target.value === '' ? undefined : e.target.value })}
                        aria-label={t('sheets.simple.roll.bonusColumnAria', { label: field.label })}
                      >
                        <option value="">—</option>
                        {(field.columns ?? [])
                          .filter((c) => c.kind === 'number')
                          .map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.label}
                            </option>
                          ))}
                      </select>
                    </label>
                  )}
                  {kind === 'calculated' && <span>{t('sheets.simple.calculated.hint')}</span>}
                  {kind === 'dots' && (
                    <label className="flex items-center gap-1">
                      {t('sheets.simple.dotsLabel')}
                      <input
                        type="number"
                        min={1}
                        max={10}
                        className="w-14 rounded bg-raised px-2 py-1 text-xs outline-none"
                        value={field.dots ?? 5}
                        onChange={(e) => {
                          const dots = Math.max(1, Math.min(10, Number(e.target.value) || 5))
                          // Diminuir a quantidade não deixa marcado além do total.
                          updateField(si, fi, { dots, value: String(Math.min(Number(field.value) || 0, dots)) })
                        }}
                        aria-label={t('sheets.simple.dotsCountAria', { label: field.label })}
                      />
                    </label>
                  )}
                  {kind === 'uses' && (
                    <label className="flex items-center gap-1">
                      {t('sheets.simple.usesCountLabel')}
                      <input
                        type="number"
                        min={1}
                        max={60}
                        className="w-14 rounded bg-raised px-2 py-1 text-xs outline-none"
                        value={field.uses ?? 6}
                        onChange={(e) => {
                          const uses = Math.max(1, Math.min(60, Number(e.target.value) || 6))
                          updateField(si, fi, { uses, value: String(Math.min(Number(field.value) || 0, uses)) })
                        }}
                        aria-label={t('sheets.simple.usesCountAria', { label: field.label })}
                      />
                    </label>
                  )}
                  {kind === 'select' && (
                    <label className="flex min-w-0 flex-1 items-center gap-1">
                      {t('sheets.simple.optionsLabel')}
                      <input
                        className="min-w-0 flex-1 rounded bg-raised px-2 py-1 text-xs outline-none"
                        value={(field.options ?? []).join(', ')}
                        onChange={(e) =>
                          updateField(si, fi, {
                            options: e.target.value
                              .split(',')
                              .map((o) => o.trim())
                              .filter((o) => o !== '')
                              .slice(0, 20),
                          })
                        }
                        placeholder={t('sheets.simple.optionsPlaceholder')}
                        aria-label={t('sheets.simple.optionsAria', { label: field.label })}
                      />
                    </label>
                  )}
                </div>
                {rollResult && (rollResult.key === field.id || rollResult.key.startsWith(`${field.id}:`)) && (
                  <p className="pl-48 text-sm font-medium text-accent" role="status">
                    🎲 {rollResult.text}
                  </p>
                )}
              </div>
            )
          })}
          {addingTo === si ? (
            <div className="flex flex-col gap-2 rounded-lg border border-line bg-raised p-3" role="group" aria-label={t('sheets.simple.newFieldGroupAria')}>
              <p className="text-sm font-medium">{t('sheets.simple.newFieldTitle')}</p>
              <input
                className="rounded bg-panel px-3 py-2 text-sm outline-none"
                value={newFieldLabel}
                onChange={(e) => setNewFieldLabel(e.target.value)}
                placeholder={t('sheets.simple.newFieldNamePlaceholder')}
                aria-label={t('sheets.simple.newFieldNameAria')}
              />
              <div className="flex flex-col gap-1">
                {FIELD_KINDS.map((k) => (
                  <label key={k.kind} className="flex cursor-pointer items-center gap-2 text-sm">
                    <input type="radio" name={`field-kind-${section.id}`} checked={newFieldKind === k.kind} onChange={() => setNewFieldKind(k.kind)} />
                    <span className="font-medium">{t(k.labelKey)}</span>
                    <span className="text-muted">{t(k.hintKey)}</span>
                  </label>
                ))}
              </div>
              {newFieldKind === 'dots' && (
                <label className="flex items-center gap-2 text-sm">
                  {t('sheets.simple.newFieldDotsLabel')}
                  <input
                    type="number"
                    min={1}
                    max={10}
                    className="w-16 rounded bg-panel px-2 py-1 text-sm outline-none"
                    value={newFieldDots}
                    onChange={(e) => setNewFieldDots(Math.max(1, Math.min(10, Number(e.target.value) || 5)))}
                    aria-label={t('sheets.simple.newFieldDotsAria')}
                  />
                </label>
              )}
              {newFieldKind === 'calculated' && (
                <label className="flex flex-col gap-1 text-sm">
                  {t('sheets.simple.newFieldFormulaLabel')}
                  <input
                    className="rounded bg-panel px-3 py-2 text-sm outline-none"
                    value={newFieldFormula}
                    onChange={(e) => setNewFieldFormula(e.target.value)}
                    placeholder={t('sheets.simple.calculated.formulaPlaceholder')}
                    aria-label={t('sheets.simple.newFieldFormulaAria')}
                  />
                  <span className="text-xs text-muted">{t('sheets.simple.calculated.hint')}</span>
                </label>
              )}
              {newFieldKind === 'resource' && (
                <label className="flex items-center gap-2 text-sm">
                  {t('sheets.simple.newFieldMaxLabel')}
                  <input
                    type="number"
                    min={0}
                    className="w-20 rounded bg-panel px-2 py-1 text-sm outline-none"
                    value={newFieldMax}
                    onChange={(e) => setNewFieldMax(Math.max(0, Math.min(9999, Number(e.target.value) || 0)))}
                    aria-label={t('sheets.simple.newFieldMaxAria')}
                  />
                </label>
              )}
              {newFieldKind === 'uses' && (
                <label className="flex items-center gap-2 text-sm">
                  {t('sheets.simple.newFieldUsesLabel')}
                  <input
                    type="number"
                    min={1}
                    max={60}
                    className="w-16 rounded bg-panel px-2 py-1 text-sm outline-none"
                    value={newFieldUses}
                    onChange={(e) => setNewFieldUses(Math.max(1, Math.min(60, Number(e.target.value) || 6)))}
                    aria-label={t('sheets.simple.newFieldUsesAria')}
                  />
                </label>
              )}
              {newFieldKind === 'select' && (
                <input
                  className="rounded bg-panel px-3 py-2 text-sm outline-none"
                  value={newFieldOptions}
                  onChange={(e) => setNewFieldOptions(e.target.value)}
                  placeholder={t('sheets.simple.newFieldOptionsPlaceholder')}
                  aria-label={t('sheets.simple.newFieldOptionsAria')}
                />
              )}
              <div className="flex gap-2">
                <button
                  className="rounded bg-accent px-3 py-1.5 text-sm font-medium text-accent-ink disabled:opacity-40"
                  disabled={!newFieldLabel.trim()}
                  onClick={() => addField(si)}
                >
                  {t('sheets.simple.createField')}
                </button>
                <button className="rounded border border-line px-3 py-1.5 text-sm" onClick={() => setAddingTo(null)}>
                  {t('common.cancel')}
                </button>
              </div>
            </div>
          ) : (
            <button
              className="self-start rounded border border-line px-3 py-1.5 text-sm"
              onClick={() => {
                setNewFieldLabel('')
                setNewFieldKind('text')
                setAddingTo(si)
              }}
            >
              {t('sheets.simple.addField')}
            </button>
          )}
        </section>
      ))}
      <button
        className="self-start rounded border border-line px-3 py-2 text-sm"
        onClick={() => setNext([...sections, { id: newId(), title: t('sheets.simple.newSectionTitle'), fields: [] }])}
      >
        {t('sheets.simple.addSection')}
      </button>
    </div>
  )
}
