import type { ReactNode } from 'react'
import { useT } from '../store/locale'
import { useUi } from '../store/ui'
import { AboutView } from './AboutView'
import { ChangelogSection, CurrentVersionNews } from './ChangelogSection'
import { Tabs } from './Fields'
import { Import } from './Import'
import { TrashPanel } from './TrashPanel'
import { SettingsView } from './SettingsView'
import { Pomodoro } from './Pomodoro'
import { DailyGoalsView } from './DailyGoalsView'
import { RadioView } from './RadioView'
import type { OpenSection } from './IconNav'
import { StatisticsView } from './StatisticsView'
import { ReviewView } from './ReviewView'
import { MediaLibrary } from './MediaLibrary'
import { DocumentsView } from './DocumentsView'

/**
 * Seções juntadas da Fase 2 da otimização: telas afins moram numa
 * seção só da barra lateral, com sub-abas — como a Mesa (0.6.46) e
 * os Cards. Nada muda nos dados: cada sub-aba é a tela de sempre.
 */

export type SettingsTab = 'geral' | 'dados' | 'sobre'

function GroupedShell<T extends string>({
  title,
  tabs,
  tab,
  onTabChange,
  dataAttr,
  children,
}: {
  title: string
  tabs: { id: T; label: string }[]
  tab: T
  onTabChange: (tab: T) => void
  dataAttr: string
  children: ReactNode
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="font-serif text-2xl">{title}</h2>
        <Tabs variant="boxed" ariaLabel={title} value={tab} onChange={onTabChange} dataAttr={dataAttr} items={tabs} />
      </div>
      {children}
    </div>
  )
}

/**
 * Configurações (1.0.2, item 1): Geral | Dados e backup | Sobre e
 * novidades numa seção só — Sobre e Importar/Exportar saíram da
 * barra lateral. Novidades e tutorial moram só em Sobre e
 * novidades (antes estavam duplicados em Configurações e Sobre).
 */
export function SettingsSection({ tab, onTabChange }: { tab: SettingsTab; onTabChange: (tab: SettingsTab) => void }) {
  const t = useT()
  const startTutorial = useUi((s) => s.startTutorial)
  return (
    <GroupedShell
      title={t('nav.configuracoes')}
      tab={tab}
      onTabChange={onTabChange}
      dataAttr="data-settings-tab"
      tabs={[
        { id: 'geral', label: t('nav.settings.geral') },
        { id: 'dados', label: t('nav.settings.dados') },
        { id: 'sobre', label: t('nav.settings.sobre') },
      ]}
    >
      {tab === 'geral' ? (
        <SettingsView />
      ) : tab === 'dados' ? (
        <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-auto">
          <Import />
          <TrashPanel />
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-auto">
          <AboutView />
          <CurrentVersionNews />
          <section className="card-surface flex flex-col gap-2 p-5" aria-label={t('settings.tutorial.title')}>
            <h3 className="font-serif text-lg">{t('settings.tutorial.title')}</h3>
            <p className="text-sm text-muted">{t('settings.tutorial.description')}</p>
            <p className="text-xs font-medium uppercase tracking-wide text-muted">{t('settings.tutorial.trails')}</p>
            <div className="flex flex-wrap gap-2">
              {(['start', 'cards', 'maps', 'writing', 'table', 'files', 'focus', 'settings'] as const).map((trail) => (
                <button key={trail} className="btn btn-ghost btn-sm" data-tutorial-trail-button={trail} onClick={() => startTutorial(trail)}>
                  {t(`settings.tutorial.trail.${trail}`)}
                </button>
              ))}
              <button className="btn btn-primary btn-sm" data-tutorial-full onClick={() => startTutorial('full')}>
                {t('settings.tutorial.view')}
              </button>
            </div>
          </section>
          <ChangelogSection />
        </div>
      )}
    </GroupedShell>
  )
}

export type FocusTab = 'pomodoro' | 'metas' | 'radio'

/**
 * Foco (1.0.3, item 2): Pomodoro, Metas diárias e Rádio numa seção
 * só — o uso diário continua pelo mini Pomodoro e pela barrinha do
 * Rádio no topo; aqui ficam as telas cheias de configurar.
 */
export function FocusSection({ tab, onTabChange, onOpenSection }: { tab: FocusTab; onTabChange: (tab: FocusTab) => void; onOpenSection: (section: OpenSection) => void }) {
  const t = useT()
  return (
    <GroupedShell
      title={t('nav.foco')}
      tab={tab}
      onTabChange={onTabChange}
      dataAttr="data-focus-tab"
      tabs={[
        { id: 'pomodoro', label: t('nav.pomodoro') },
        { id: 'metas', label: t('nav.metas') },
        { id: 'radio', label: t('nav.radio') },
      ]}
    >
      {tab === 'pomodoro' ? <Pomodoro /> : tab === 'metas' ? <DailyGoalsView onOpenSection={onOpenSection} /> : <RadioView />}
    </GroupedShell>
  )
}

export type PortraitTab = 'geral' | 'contradicoes' | 'familia'

/**
 * Retrato do mundo (1.0.4, item 3): Estatísticas e Revisão numa
 * seção só — Visão geral | Contradições | Família. Leitura e
 * diagnóstico de uso ocasional, sem dois ícones na barra.
 */
export function PortraitSection({
  worldId,
  tab,
  onTabChange,
  onOpenCard,
  onOpenTag,
}: {
  worldId: string
  tab: PortraitTab
  onTabChange: (tab: PortraitTab) => void
  onOpenCard: (id: string) => void
  onOpenTag: (tag: string) => void
}) {
  const t = useT()
  return (
    <GroupedShell
      title={t('nav.retrato')}
      tab={tab}
      onTabChange={onTabChange}
      dataAttr="data-portrait-tab"
      tabs={[
        { id: 'geral', label: t('nav.portrait.geral') },
        { id: 'contradicoes', label: t('nav.portrait.contradicoes') },
        { id: 'familia', label: t('nav.portrait.familia') },
      ]}
    >
      {tab === 'geral' ? (
        <StatisticsView worldId={worldId} onOpenCard={onOpenCard} onOpenTag={onOpenTag} />
      ) : (
        <ReviewView worldId={worldId} onOpenCard={onOpenCard} tab={tab === 'familia' ? 'family' : 'contradictions'} />
      )}
    </GroupedShell>
  )
}

export type FilesTab = 'midia' | 'documentos'

/**
 * Arquivos (1.0.5, item 4): Biblioteca de mídia e Documentos numa
 * seção só — Mídia | Documentos, sem juntar os dados: cada sub-aba
 * é a tela de sempre, com as regras dela (apagar mídia em uso
 * bloqueado, documentos só leitura no modo jogador).
 */
export function FilesSection({
  worldId,
  tab,
  onTabChange,
  onOpenCard,
  onOpenTag,
}: {
  worldId: string
  tab: FilesTab
  onTabChange: (tab: FilesTab) => void
  onOpenCard: (id: string) => void
  onOpenTag: (tag: string) => void
}) {
  const t = useT()
  return (
    <GroupedShell
      title={t('nav.arquivos')}
      tab={tab}
      onTabChange={onTabChange}
      dataAttr="data-files-tab"
      tabs={[
        { id: 'midia', label: t('nav.files.midia') },
        { id: 'documentos', label: t('nav.files.documentos') },
      ]}
    >
      {tab === 'midia' ? <MediaLibrary /> : <DocumentsView worldId={worldId} onOpenCard={onOpenCard} onOpenTag={onOpenTag} />}
    </GroupedShell>
  )
}
