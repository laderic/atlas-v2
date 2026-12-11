import { useEffect, useState } from 'react'
import type { WorldTheme } from '@atlas/core'
import { LOCALES, translateError, type Locale } from '@atlas/core/locales'
import { safeCall } from '../lib/safeApi'
import { useLocale, useT } from '../store/locale'
import { useUi } from '../store/ui'
import { useWorkspace } from '../store/workspace'
import { LoadingState } from './LoadingState'

/**
 * Configurações (Fase 4, 0.5.0): por enquanto, a pasta de dados. O Atlas
 * guarda tudo — banco, mídia e backups — numa pasta só; por padrão ela
 * fica dentro dos dados do app, mas o usuário pode escolher outra, por
 * exemplo dentro do Dropbox ou do Google Drive, e o app migra os dados e
 * reinicia nela. Se a pasta escolhida sumir, o app volta para a padrão e
 * avisa (o aviso aparece aqui e no toast da abertura).
 *
 * Tema (0.6.1): o tema é do mundo ativo (Escuro, Claro ou Pergaminho) e
 * vale para o app inteiro — trocar aqui aplica na hora e grava no mundo,
 * então vale ao reabrir o app. O mesmo seletor existe na home do mundo.
 *
 * Idioma (0.6.7): Português ou English — troca na hora, sem reiniciar,
 * e vale para o app inteiro. Só a interface muda de idioma; o que o
 * usuário escreveu continua como está.
 */

const THEMES: { id: WorldTheme; labelKey: 'settings.theme.dark' | 'settings.theme.light' | 'settings.theme.parchment' }[] = [
  { id: 'dark', labelKey: 'settings.theme.dark' },
  { id: 'light', labelKey: 'settings.theme.light' },
  { id: 'parchment', labelKey: 'settings.theme.parchment' },
]

interface DataDirInfo {
  dataDir: string
  isDefault: boolean
  sizeBytes: number
  notice: string | null
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`
  return `${bytes} B`
}

export function SettingsView() {
  const t = useT()
  const locale = useLocale((s) => s.locale)
  const setLocale = useLocale((s) => s.setLocale)
  const [info, setInfo] = useState<DataDirInfo | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  // Reconstruir o índice de busca (0.6.1).
  const [rebuilding, setRebuilding] = useState(false)
  const [rebuildResult, setRebuildResult] = useState<string | null>(null)
  // Tema do mundo ativo (0.6.1): trocar aqui aplica no app inteiro na
  // hora (o App espelha o tema do mundo ativo) e grava no banco.
  const activeWorld = useWorkspace((s) => s.worlds.find((w) => w.id === s.activeWorldId) ?? null)
  const updateWorld = useWorkspace((s) => s.updateWorld)

  const load = async () => {
    setLoading(true)
    try {
      const data = await safeCall(t('settings.dataDir.loadError'), () => window.atlas.dataDir.get())
      setInfo(data)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  const choose = async () => {
    if (busy) return
    setBusy(true)
    try {
      const result = await safeCall(t('settings.dataDir.chooseError'), () => window.atlas.dataDir.choose())
      if (result.cancelled) return
      if (result.error) {
        useUi.getState().showToast(translateError(locale, result.error))
        return
      }
      useUi.getState().showToast(t('settings.dataDir.migrated', { count: result.filesCopied ?? 0 }))
    } finally {
      setBusy(false)
    }
  }

  const reset = async () => {
    if (busy) return
    setBusy(true)
    try {
      const result = await safeCall(t('settings.dataDir.resetError'), () => window.atlas.dataDir.reset())
      if (result.cancelled) return
      if (result.error) {
        useUi.getState().showToast(translateError(locale, result.error))
        return
      }
      useUi.getState().showToast(t('settings.dataDir.migratedBack', { count: result.filesCopied ?? 0 }))
    } finally {
      setBusy(false)
    }
  }

  const rebuildIndex = async () => {
    if (rebuilding) return
    setRebuilding(true)
    setRebuildResult(null)
    try {
      const result = await safeCall(t('settings.search.rebuildError'), () => window.atlas.search.rebuild())
      setRebuildResult(
        result.indexed === 1
          ? t('settings.search.rebuiltOne')
          : t('settings.search.rebuiltOther', { count: result.indexed }),
      )
    } finally {
      setRebuilding(false)
    }
  }

  const changeLocale = (next: Locale) => {
    if (next !== locale) void setLocale(next)
  }

  if (loading || !info) {
    return <LoadingState label={t('settings.loading')} lines={3} />
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-auto">
      <h2 className="font-serif text-2xl">{t('settings.title')}</h2>

      <section className="card-surface flex flex-col gap-3 p-5" aria-label={t('settings.language.title')}>
        <h3 className="font-serif text-lg">{t('settings.language.title')}</h3>
        <p className="text-sm text-muted">{t('settings.language.description')}</p>
        <div className="flex flex-wrap gap-2" role="group" aria-label={t('settings.language.choose')}>
          {LOCALES.map((l) => (
            <button
              key={l.id}
              className={`btn btn-sm ${locale === l.id ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => changeLocale(l.id)}
              aria-pressed={locale === l.id}
            >
              {l.label}
            </button>
          ))}
        </div>
      </section>

      <section className="card-surface flex flex-col gap-3 p-5" aria-label={t('settings.theme.title')}>
        <h3 className="font-serif text-lg">{t('settings.theme.title')}</h3>
        <p className="text-sm text-muted">{t('settings.theme.description')}</p>
        {activeWorld ? (
          <div className="flex flex-wrap gap-2" role="group" aria-label={t('settings.theme.choose')}>
            {THEMES.map((theme) => (
              <button
                key={theme.id}
                className={`btn btn-sm ${activeWorld.theme === theme.id ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => void updateWorld(activeWorld.id, { theme: theme.id })}
                aria-pressed={activeWorld.theme === theme.id}
              >
                {t(theme.labelKey)}
              </button>
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted">{t('settings.theme.noWorld')}</p>
        )}
      </section>

      {info.notice && (
        <div className="rounded-lg border border-line bg-raised p-4" role="alert">
          <p className="font-medium">{t('settings.dataDir.attention')}</p>
          <p className="mt-1 text-sm text-muted">
            {info.notice.startsWith('pasta-dados-nao-encontrada:')
              ? t('settings.dataDir.noticeMissing', { path: info.notice.slice('pasta-dados-nao-encontrada:'.length) })
              : info.notice}
          </p>
        </div>
      )}

      <section className="card-surface flex flex-col gap-3 p-5" aria-label={t('settings.dataDir.title')}>
        <h3 className="font-serif text-lg">{t('settings.dataDir.title')}</h3>
        <p className="text-sm text-muted">{t('settings.dataDir.description')}</p>
        <div className="rounded-lg bg-raised px-3 py-2">
          <p className="break-all text-sm">{info.dataDir}</p>
          <p className="mt-1 text-xs text-muted">
            {info.isDefault ? t('settings.dataDir.default') : t('settings.dataDir.custom')} · {formatBytes(info.sizeBytes)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-primary btn-sm" onClick={() => void choose()} disabled={busy}>
            {t('settings.dataDir.choose')}
          </button>
          {!info.isDefault && (
            <button className="btn btn-ghost btn-sm" onClick={() => void reset()} disabled={busy}>
              {t('settings.dataDir.reset')}
            </button>
          )}
        </div>
        <p className="text-sm text-muted">{t('settings.dataDir.syncHint')}</p>
      </section>

      <section className="card-surface flex flex-col gap-3 p-5" aria-label={t('settings.search.title')}>
        <h3 className="font-serif text-lg">{t('settings.search.title')}</h3>
        <p className="text-sm text-muted">{t('settings.search.description')}</p>
        <div>
          <button className="btn btn-primary btn-sm" onClick={() => void rebuildIndex()} disabled={rebuilding}>
            {rebuilding ? t('settings.search.rebuilding') : t('settings.search.rebuild')}
          </button>
        </div>
        {rebuildResult && <p className="text-sm text-muted">{rebuildResult}</p>}
      </section>

      <section className="card-surface flex flex-col gap-3 p-5" aria-label={t('settings.tutorial.title')}>
        <h3 className="font-serif text-lg">{t('settings.tutorial.title')}</h3>
        <p className="text-sm text-muted">{t('settings.tutorial.description')}</p>
        <div>
          <button className="btn btn-primary btn-sm" onClick={() => useUi.getState().startTutorial()}>
            {t('settings.tutorial.view')}
          </button>
        </div>
      </section>

      <section className="card-surface flex flex-col gap-3 p-5" aria-label={t('settings.exports.title')}>
        <h3 className="font-serif text-lg">{t('settings.exports.title')}</h3>
        <ul className="flex flex-col gap-2 text-sm text-muted">
          <li>
            <span className="font-medium text-ink">{t('settings.exports.book')}</span> — {t('settings.exports.bookHint')}
          </li>
          <li>
            <span className="font-medium text-ink">{t('settings.exports.wiki')}</span> — {t('settings.exports.wikiHint')}
          </li>
          <li>
            <span className="font-medium text-ink">{t('settings.exports.map')}</span> — {t('settings.exports.mapHint')}
          </li>
          <li>
            <span className="font-medium text-ink">{t('settings.exports.save')}</span> — {t('settings.exports.saveHint')}
          </li>
        </ul>
      </section>
    </div>
  )
}
