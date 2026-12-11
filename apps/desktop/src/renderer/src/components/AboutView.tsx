import { useEffect, useState } from 'react'
import { safeCall } from '../lib/safeApi'
import { useT } from '../store/locale'
import { useUi } from '../store/ui'
import { LoadingState } from './LoadingState'

/**
 * Sobre o Atlas (0.6.0, Fase 5): versão, licença do código, licença das
 * imagens e o que o app é — offline, sem conta, com os dados no computador
 * do usuário. O detalhe completo vive em `LICENSES.md`, na raiz do repo.
 */
export function AboutView() {
  const t = useT()
  const [version, setVersion] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const startTutorial = useUi((s) => s.startTutorial)

  useEffect(() => {
    let alive = true
    safeCall(t('about.versionError'), () => window.atlas.app.version())
      .then((v) => {
        if (alive) setVersion(v)
      })
      .catch((err: unknown) => {
        if (alive) setError(err instanceof Error ? err.message : String(err))
      })
    return () => {
      alive = false
    }
  }, [])

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-auto">
      <div className="flex items-center gap-4">
        <img src="atlas-icon.png" alt={t('about.iconAlt')} className="h-20 w-20 rounded-xl shadow-md" />
        <div>
          <h2 className="font-serif text-3xl">Atlas</h2>
          {error ? (
            <p className="text-sm text-danger">{t('about.versionLoadFailed', { error })}</p>
          ) : !version ? (
            <p className="text-sm text-muted">{t('about.loadingVersion')}</p>
          ) : (
            <p className="text-sm text-muted">{t('about.versionLine', { version })}</p>
          )}
        </div>
      </div>

      <section className="card-surface flex flex-col gap-2 p-5" aria-label={t('about.codeLicenseAria')}>
        <h3 className="font-serif text-lg">{t('about.codeLicenseTitle')}</h3>
        <p className="text-sm text-muted">
          {t('about.codeLicenseText.before')}{' '}
          <span className="font-medium text-ink">LICENSE</span> {t('about.codeLicenseText.after')}
        </p>
      </section>

      <section className="card-surface flex flex-col gap-2 p-5" aria-label={t('about.imagesAria')}>
        <h3 className="font-serif text-lg">{t('about.imagesTitle')}</h3>
        <p className="text-sm text-muted">{t('about.imagesText')}</p>
      </section>

      <section className="card-surface flex flex-col gap-2 p-5" aria-label={t('about.fontsAria')}>
        <h3 className="font-serif text-lg">{t('about.fontsTitle')}</h3>
        <p className="text-sm text-muted">{t('about.fontsText')}</p>
      </section>

      <section className="card-surface flex flex-col gap-2 p-5" aria-label={t('settings.tutorial.title')}>
        <h3 className="font-serif text-lg">{t('settings.tutorial.title')}</h3>
        <p className="text-sm text-muted">{t('settings.tutorial.description')}</p>
        <div>
          <button className="btn btn-primary btn-sm mt-1" onClick={startTutorial}>
            {t('settings.tutorial.view')}
          </button>
        </div>
      </section>

      <section className="card-surface flex flex-col gap-2 p-5" aria-label={t('about.installerAria')}>
        <h3 className="font-serif text-lg">{t('about.installerTitle')}</h3>
        <p className="text-sm text-muted">{t('about.installerText')}</p>
      </section>

      <p className="text-xs text-muted">
        {t('about.licensesFooter.before')} <span className="font-medium text-ink">LICENSE</span> {t('about.licensesFooter.middle')}{' '}
        <span className="font-medium text-ink">LICENSES.md</span> {t('about.licensesFooter.after')}
      </p>
      {version === null && !error && <LoadingState label={t('about.loadingVersion')} lines={1} />}
    </div>
  )
}
