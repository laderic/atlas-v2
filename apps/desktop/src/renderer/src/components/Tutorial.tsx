import { useCallback, useEffect, useRef, useState } from 'react'
import { useT } from '../store/locale'
import { useUi } from '../store/ui'
import type { OpenSection } from './IconNav'

interface TutorialStep {
  n: number
  title: string
  text: string
  /** A seção que o app abre ao chegar neste passo. */
  section?: OpenSection
  /** O botão da barra lateral destacado (atributo `data-nav` do IconNav). */
  nav?: string
}

/**
 * Tutorial guiado (0.6.1, item já combinado com o laderic; atualizado na
 * 0.6.26 e na 0.6.35 — geradores/tabelas, modo jogador com segredos,
 * Wiki com blocos, grafo, menção com cartãozinho, linha do tempo visual,
 * aniversários em linha separada e capa por miniaturas; na 0.6.46 a
 * Mesa de RPG reuniu Fichas, Dados e Eventos em subabas, com combate/
 * iniciativa e tela do mestre — 32 passos): um passeio passo a passo pelas áreas principais do app. Cada
 * passo abre a seção que ensina e destaca o botão dela na barra lateral
 * com um spotlight (um "buraco de luz" sobre o botão, o resto
 * escurecido). Dá para voltar um passo, pular a qualquer momento (botão
 * "Pular" ou tecla Esc) e rever quando quiser, pelo botão "Ver tutorial"
 * na tela Sobre ou em Configurações — rever mostra o passeio inteiro,
 * já com os passos novos no caminho.
 *
 * Fechar, pular ou concluir marca o tutorial como visto nas configurações
 * do app (`tutorial.seen`) — depois disso ele não abre sozinho de novo.
 */
function buildSteps(t: (key: string) => string): TutorialStep[] {
  const step = (n: number, section?: OpenSection, nav?: string): TutorialStep => ({
    n,
    title: t(`tutorial.step.${n}.title`),
    text: t(`tutorial.step.${n}.text`),
    section,
    nav,
  })
  return [
    step(1),
    step(2, 'mundos', 'mundos'),
    step(3, 'cards', 'cards'),
    step(4, 'cards', 'cards'),
    step(5, 'cards', 'cards'),
    step(6, 'mapas', 'mapas'),
    step(7, 'mapas', 'mapas'),
    step(8, 'timeline', 'timeline'),
    step(9, 'timeline', 'timeline'),
    step(10, 'timeline', 'timeline'),
    step(11, 'quadros', 'quadros'),
    step(12, 'mundos', 'mundos'),
    step(13, 'retrato:geral', 'retrato'),
    step(14, 'retrato:contradicoes', 'retrato'),
    step(15, 'mapas', 'mapas'),
    step(16, 'idiomas', 'idiomas'),
    step(17, 'escrita', 'escrita'),
    step(18, 'mesa:combate', 'mesa'),
    step(19, 'mesa:fichas', 'mesa'),
    step(20, 'arquivos:documentos', 'arquivos'),
    step(21, 'mesa:dados', 'mesa'),
    step(22, 'mesa:dados', 'mesa'),
    step(23, 'mesa:dados', 'mesa'),
    step(24, 'cards:tags', 'cards'),
    step(25, 'mesa:missoes', 'mesa'),
    step(26, 'wiki', 'wiki'),
    step(27, 'foco:metas', 'foco'),
    step(28, 'foco:radio', 'foco'),
    step(29, 'configuracoes:dados', 'configuracoes'),
    step(30, 'configuracoes:dados', 'configuracoes'),
    step(31, 'configuracoes:geral', 'configuracoes'),
    step(32),
  ]
}


/** Trilhas curtas por assunto (1.0.12, item 13): números dos passos. */
const TRAILS: Record<string, number[]> = {
  start: [1, 2, 3, 31, 32],
  cards: [3, 4, 5, 12, 13, 14, 24],
  maps: [6, 7, 8, 9, 10, 15, 16],
  writing: [17, 26],
  table: [18, 19, 21, 22, 23, 25],
  files: [20, 29, 30],
  focus: [27, 28],
  settings: [29, 30, 31, 32],
}

export function Tutorial({ onOpenSection }: { onOpenSection: (section: OpenSection) => void }) {
  const t = useT()
  const trail = useUi((s) => s.tutorialTrail)
  const allSteps = buildSteps(t)
  const STEPS = TRAILS[trail] ? allSteps.filter((step) => TRAILS[trail].includes(step.n)) : allSteps
  const open = useUi((s) => s.tutorialOpen)
  const closeTutorial = useUi((s) => s.closeTutorial)
  const [index, setIndex] = useState(0)
  const [rect, setRect] = useState<{ left: number; top: number; width: number; height: number } | null>(null)
  const indexRef = useRef(0)

  const finish = useCallback(() => {
    // Visto ou pulado: não abre sozinho de novo.
    void window.atlas.appSettings.set('tutorial.seen', '1').catch(() => undefined)
    closeTutorial()
  }, [closeTutorial])

  const goTo = useCallback(
    (next: number) => {
      const clamped = Math.max(0, Math.min(STEPS.length - 1, next))
      indexRef.current = clamped
      setIndex(clamped)
      const step = STEPS[clamped]
      if (step.section) onOpenSection(step.section)
    },
    [onOpenSection, STEPS],
  )

  // Ao abrir, começa do primeiro passo — SÓ na abertura. Antes este
  // efeito dependia de `onOpenSection`, que o App recria a cada
  // renderização: trocar de seção no passo de Mundos recriava a
  // função, o efeito rodava de novo e o tutorial voltava ao início
  // em loop, sem conseguir passar (bug visto pelo laderic na 1.0.6).
  const wasOpenRef = useRef(false)
  useEffect(() => {
    if (open && !wasOpenRef.current) {
      indexRef.current = 0
      setIndex(0)
      const first = STEPS[0]
      if (first.section) onOpenSection(first.section)
    }
    wasOpenRef.current = open
  }, [open, onOpenSection])

  // Mede o elemento destacado (depois da seção trocar) e na redimensão.
  useEffect(() => {
    if (!open) return
    const measure = () => {
      const step = STEPS[indexRef.current]
      if (!step.nav) {
        setRect(null)
        return
      }
      const el = document.querySelector(`[data-nav="${step.nav}"]`)
      if (!el) {
        setRect(null)
        return
      }
      const r = el.getBoundingClientRect()
      setRect({ left: r.left - 6, top: r.top - 6, width: r.width + 12, height: r.height + 12 })
    }
    // A seção troca de forma assíncrona: mede depois de renderizar.
    const timer = window.setTimeout(() => window.requestAnimationFrame(measure), 80)
    window.addEventListener('resize', measure)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('resize', measure)
    }
  }, [open, index])

  // Esc pula o tutorial.
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') finish()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, finish])

  if (!open) return null

  const step = STEPS[index]
  const last = index === STEPS.length - 1

  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-label={t('tutorial.title')} aria-modal="true" data-tutorial data-tutorial-trail={trail}>
      {/* Sem alvo, escurece a tela toda; com alvo, só a sombra do destaque escurece o resto — o botão fica claro. */}
      {!rect && <div className="absolute inset-0 bg-black/60" onClick={finish} aria-hidden="true" />}
      {rect && (
        <div
          className="pointer-events-none absolute rounded-xl border-2 border-accent"
          style={{ left: rect.left, top: rect.top, width: rect.width, height: rect.height, boxShadow: '0 0 0 9999px rgba(0,0,0,0.6)' }}
          aria-hidden="true"
        />
      )}
      <div
        className="absolute w-[min(360px,calc(100vw-32px))] rounded-xl border border-line bg-surface p-5 shadow-xl"
        style={
          rect
            ? { left: 112, top: '50%', transform: 'translateY(-50%)' }
            : { left: '50%', top: '50%', transform: 'translate(-50%, -50%)' }
        }
      >
        <p className="text-xs uppercase tracking-wide text-muted">
          {t('tutorial.stepOf', { step: index + 1, total: STEPS.length })}
        </p>
        <h3 className="mt-1 font-serif text-xl">{step.title}</h3>
        <p className="mt-2 text-sm text-muted">{step.text}</p>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button className="btn btn-ghost btn-sm" onClick={() => goTo(index - 1)} disabled={index === 0}>
            {t('common.back')}
          </button>
          <button className="btn btn-ghost btn-sm" data-tutorial-skip onClick={finish}>
            {t('common.skip')}
          </button>
          <span className="flex-1" />
          <button className="btn btn-primary btn-sm" data-tutorial-next onClick={() => (last ? finish() : goTo(index + 1))}>
            {last ? t('tutorial.finish') : t('tutorial.next')}
          </button>
        </div>
      </div>
    </div>
  )
}
