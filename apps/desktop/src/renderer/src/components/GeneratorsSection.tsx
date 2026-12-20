import { useEffect, useState } from 'react'
import { GENERATOR_KINDS, cardBaseImageKey, docFromText, generate } from '@atlas/core/browser'
import type { GeneratedResult, GeneratorKind, RollTable } from '@atlas/core'
import { safeCall } from '../lib/safeApi'
import { useDice } from '../store/dice'
import { useLocale, useT } from '../store/locale'
import { usePlayerMode } from '../store/player'
import { useUi } from '../store/ui'
import { useWorkspace } from '../store/workspace'
import { ConfirmDialog } from './ConfirmDialog'
import { LoadingState } from './LoadingState'

/**
 * Geradores e tabelas próprias (0.6.27, pedido do laderic depois da
 * pesquisa de concorrentes): seção dentro da aba Dados — perto da
 * bolinha flutuante e do histórico, sem lotar a barra lateral com
 * mais um ícone. Geradores prontos (nomes, NPC, loot, clima, rumor,
 * gancho) sorteiam na hora, com gerar de novo, copiar e criar card
 * do resultado; as tabelas próprias do mundo rolam um item e a
 * rolagem entra no mesmo histórico das jogadas de dados.
 */

async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    const area = document.createElement('textarea')
    area.value = text
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.select()
    document.execCommand('copy')
    area.remove()
  }
}

export function GeneratorsSection({ worldId }: { worldId: string }) {
  const t = useT()
  const readOnly = usePlayerMode()
  const locale = useLocale((s) => s.locale)
  const [kind, setKind] = useState<GeneratorKind>('npc')
  const [result, setResult] = useState<GeneratedResult | null>(null)
  const [tables, setTables] = useState<RollTable[] | null>(null)
  const [editing, setEditing] = useState<{ id: string | null; name: string; items: string } | null>(null)
  const [rolled, setRolled] = useState<Record<string, string>>({})
  const [confirmDelete, setConfirmDelete] = useState<RollTable | null>(null)
  const [busy, setBusy] = useState(false)

  const loadTables = async () => {
    const list = await safeCall(t('gen.loadError'), () => window.atlas.tables.list(worldId))
    setTables(list)
  }

  useEffect(() => {
    let alive = true
    void safeCall(t('gen.loadError'), () => window.atlas.tables.list(worldId))
      .then((list) => {
        if (alive) setTables(list)
      })
      .catch(() => {
        if (alive) setTables([])
      })
    return () => {
      alive = false
    }
    // `t` muda a cada render; a recarga é por mundo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [worldId])

  const runGenerate = (nextKind: GeneratorKind) => {
    setKind(nextKind)
    setResult(generate(nextKind, locale))
  }

  const copyResult = async () => {
    if (!result) return
    try {
      await copyText(result.text)
      useUi.getState().showToast(t('gen.copiedToast'))
    } catch {
      useUi.getState().showToast(t('gen.copyError'))
    }
  }

  const createCardFromResult = async () => {
    if (!result?.cardTypeKey || busy) return
    setBusy(true)
    try {
      const types = useWorkspace.getState().cardTypes
      const type = types.find((candidate) => cardBaseImageKey(candidate) === result.cardTypeKey)
      const card = await useWorkspace.getState().createCard({
        title: result.title,
        typeId: type?.id ?? null,
      })
      const content = docFromText(result.text)
      await safeCall(t('gen.cardError'), () => window.atlas.cards.update(card.id, { content }))
      useWorkspace.getState().patchCardLocal(card.id, { content })
      useUi.getState().showToast(t('gen.cardCreatedToast', { title: result.title }))
    } catch {
      useUi.getState().showToast(t('gen.cardError'))
    } finally {
      setBusy(false)
    }
  }

  const saveTable = async () => {
    if (!editing || busy) return
    setBusy(true)
    try {
      const items = editing.items.split('\n')
      if (editing.id) {
        const saved = await safeCall(t('gen.saveError'), () =>
          window.atlas.tables.update(editing.id!, { name: editing.name, items }),
        )
        useUi.getState().showToast(t('gen.tableSavedToast', { name: saved.name }))
      } else {
        const created = await safeCall(t('gen.saveError'), () =>
          window.atlas.tables.create({ worldId, name: editing.name, items }),
        )
        useUi.getState().showToast(t('gen.tableCreatedToast', { name: created.name }))
      }
      setEditing(null)
      await loadTables()
    } catch {
      // O safeCall já mostrou o erro traduzido; o formulário fica aberto.
    } finally {
      setBusy(false)
    }
  }

  const rollTable = async (table: RollTable) => {
    try {
      const outcome = await safeCall(t('gen.rollError'), () => window.atlas.tables.roll(table.id))
      setRolled((prev) => ({ ...prev, [table.id]: outcome.item }))
      useDice.getState().bumpHistory()
    } catch {
      // Erro já mostrado pelo safeCall.
    }
  }

  const duplicateTable = async (table: RollTable) => {
    try {
      await safeCall(t('gen.saveError'), () =>
        window.atlas.tables.duplicate(table.id, `${table.name}${t('gen.tableCopySuffix')}`),
      )
      await loadTables()
    } catch {
      // Erro já mostrado pelo safeCall.
    }
  }

  const deleteTable = async (table: RollTable) => {
    try {
      await safeCall(t('gen.deleteError'), () => window.atlas.tables.remove(table.id))
      useUi.getState().showToast(t('gen.tableDeletedToast', { name: table.name }))
      await loadTables()
    } catch {
      // Erro já mostrado pelo safeCall.
    }
  }

  return (
    <section className="card-surface flex flex-col gap-4 p-5" aria-label={t('gen.title')}>
      <div>
        <h3 className="font-serif text-xl">{t('gen.title')}</h3>
        <p className="mt-1 max-w-3xl text-sm text-muted">{t('gen.intro')}</p>
      </div>

      <div>
        <h4 className="mb-2 font-medium">{t('gen.ready')}</h4>
        <div className="flex flex-wrap gap-2">
          {GENERATOR_KINDS.map((candidate) => (
            <button
              key={candidate}
              data-generator-kind={candidate}
              className={`rounded-full border px-3 py-1.5 text-sm ${
                kind === candidate && result
                  ? 'border-accent bg-accent font-medium text-accent-ink'
                  : 'border-line bg-raised'
              }`}
              onClick={() => runGenerate(candidate)}
            >
              {t(`gen.kind.${candidate}`)}
            </button>
          ))}
        </div>
        <div className="mt-3 rounded-lg bg-raised p-4" data-generator-result>
          {result ? (
            <>
              <p className="font-serif text-lg">{result.title}</p>
              <pre className="mt-1 whitespace-pre-wrap font-sans text-sm text-muted">{result.text}</pre>
            </>
          ) : (
            <p className="text-sm text-muted">{t('gen.resultEmpty')}</p>
          )}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button data-generator-run className="btn btn-primary" onClick={() => runGenerate(kind)}>
            {result ? t('gen.again') : t('gen.generate')}
          </button>
          <button className="btn btn-ghost" disabled={!result} onClick={() => void copyResult()}>
            {t('gen.copy')}
          </button>
          {!readOnly && result?.cardTypeKey && (
            <button
              data-generator-create-card
              className="btn btn-ghost"
              disabled={busy}
              onClick={() => void createCardFromResult()}
            >
              {t('gen.createCard')}
            </button>
          )}
        </div>
      </div>

      <div className="border-t border-line pt-4">
        <div className="flex flex-wrap items-center gap-3">
          <h4 className="font-medium">{t('gen.tables')}</h4>
          <span className="flex-1" />
          {!readOnly && (<button
            data-table-new
            className="btn btn-ghost btn-sm"
            onClick={() => setEditing({ id: null, name: '', items: '' })}
          >
            + {t('gen.newTable')}
          </button>)}
        </div>
        <p className="mt-1 text-sm text-muted">{t('gen.tablesHint')}</p>

        {!readOnly && editing && (
          <div className="mt-3 flex flex-col gap-2 rounded-lg bg-raised p-4" data-table-form>
            <label className="text-sm font-medium" htmlFor="gen-table-name">
              {t('gen.tableName')}
            </label>
            <input
              id="gen-table-name"
              data-table-name
              className="w-full rounded bg-panel px-3 py-2 text-sm outline-none"
              value={editing.name}
              placeholder={t('gen.tableNamePlaceholder')}
              onChange={(e) => setEditing({ ...editing, name: e.target.value })}
            />
            <label className="text-sm font-medium" htmlFor="gen-table-items">
              {t('gen.tableItems')}
            </label>
            <textarea
              id="gen-table-items"
              data-table-items
              spellCheck
              lang={locale}
              className="min-h-32 w-full rounded bg-panel px-3 py-2 text-sm outline-none"
              value={editing.items}
              placeholder={t('gen.tableItemsPlaceholder')}
              onChange={(e) => setEditing({ ...editing, items: e.target.value })}
            />
            <div className="flex gap-2">
              <button data-table-save className="btn btn-primary" disabled={busy} onClick={() => void saveTable()}>
                {t('gen.tableSave')}
              </button>
              <button className="btn btn-ghost" onClick={() => setEditing(null)}>
                {t('gen.tableCancel')}
              </button>
            </div>
          </div>
        )}

        {tables === null ? (
          <LoadingState label={t('documents.loading')} lines={2} />
        ) : tables.length === 0 ? (
          <p className="mt-3 text-sm text-muted">{t('gen.tablesEmpty')}</p>
        ) : (
          <ul className="mt-3 flex flex-col gap-2">
            {tables.map((table) => (
              <li key={table.id} className="flex flex-wrap items-center gap-3 rounded-lg bg-raised px-3 py-2" data-roll-table={table.name}>
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{table.name}</p>
                  <p className="text-xs text-muted">
                    {table.items.length === 1
                      ? t('gen.tableItemsCount.one', { count: table.items.length })
                      : t('gen.tableItemsCount.other', { count: table.items.length })}
                  </p>
                  {rolled[table.id] && (
                    <p className="mt-1 text-sm" data-table-rolled>
                      {t('gen.tableRolled', { item: rolled[table.id] })}
                    </p>
                  )}
                </div>
                <button data-table-roll className="btn btn-primary btn-sm" onClick={() => void rollTable(table)}>
                  {t('gen.tableRoll')}
                </button>
                {!readOnly && (
                  <>
                    <button
                      className="btn btn-ghost btn-sm"
                      onClick={() => setEditing({ id: table.id, name: table.name, items: table.items.join('\n') })}
                    >
                      {t('gen.tableEdit')}
                    </button>
                    <button className="btn btn-ghost btn-sm" onClick={() => void duplicateTable(table)}>
                      {t('gen.tableDuplicate')}
                    </button>
                    <button className="btn btn-ghost btn-sm" onClick={() => setConfirmDelete(table)}>
                      {t('gen.tableDelete')}
                    </button>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {confirmDelete && (
        <ConfirmDialog
          title={t('gen.tableDeleteTitle', { name: confirmDelete.name })}
          message={t('gen.tableDeleteMessage')}
          confirmLabel={t('gen.tableDeleteConfirm')}
          onCancel={() => setConfirmDelete(null)}
          onConfirm={() => {
            const table = confirmDelete
            setConfirmDelete(null)
            void deleteTable(table)
          }}
        />
      )}
    </section>
  )
}
