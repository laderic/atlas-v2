import { useCallback, useEffect, useRef, useState } from 'react'
import { useUi } from '../store/ui'
import type { NavSection } from './IconNav'

interface TutorialStep {
  title: string
  text: string
  /** A seção que o app abre ao chegar neste passo. */
  section?: NavSection
  /** O botão da barra lateral destacado (atributo `data-nav` do IconNav). */
  nav?: string
}

/**
 * Tutorial guiado (0.6.1, item já combinado com o laderic): um passeio
 * passo a passo pelas áreas principais do app. Cada passo abre a seção
 * que ensina e destaca o botão dela na barra lateral com um spotlight
 * (um "buraco de luz" sobre o botão, o resto escurecido). Dá para voltar
 * um passo, pular a qualquer momento (botão "Pular" ou tecla Esc) e rever
 * quando quiser, pelo botão "Ver tutorial" na tela Sobre ou em
 * Configurações.
 *
 * Fechar, pular ou concluir marca o tutorial como visto nas configurações
 * do app (`tutorial.seen`) — depois disso ele não abre sozinho de novo.
 */
const STEPS: TutorialStep[] = [
  {
    title: 'Bem-vindo ao Atlas',
    text: 'Este é um passeio rápido pelas áreas do app. Cada passo destaca onde apertar. Dá para pular a qualquer momento — o tutorial fica sempre disponível na tela Sobre.',
  },
  { title: 'Mundos', text: 'Aqui ficam os seus mundos. Cada mundo tem seus próprios cards, mapas, escrita e fichas.', section: 'mundos', nav: 'mundos' },
  { title: 'Cards', text: 'As fichas do mundo: personagens, lugares, magias, criaturas… Clique num card para abrir e editar; use @ para mencionar outro card e # para marcar uma tag.', section: 'cards', nav: 'cards' },
  { title: 'Mapas', text: 'Coloque pins sobre a imagem do mapa e desenhe com carimbos no editor de pergaminho.', section: 'mapas', nav: 'mapas' },
  { title: 'Linha do tempo', text: 'Os eventos do mundo no calendário de fantasia — com meses, luas e os aniversários dos personagens.', section: 'timeline', nav: 'timeline' },
  { title: 'Quadro', text: 'Um canvas livre: puxe cards para cá e ligue uns aos outros para ver as relações do mundo.', section: 'quadros', nav: 'quadros' },
  { title: 'Escrever', text: 'Livros e capítulos com salvamento automático — e exportação do livro em PDF e EPUB.', section: 'escrita', nav: 'escrita' },
  { title: 'Fichas', text: 'Fichas de personagem, NPC e criatura, com planilha de fórmulas em português e importação de PDF e Excel.', section: 'fichas', nav: 'fichas' },
  { title: 'Tags', text: 'Todas as #tags do mundo, com descrição e os cards que usam cada uma.', section: 'tags', nav: 'tags' },
  { title: 'Eventos', text: 'Quests e o registro das sessões da campanha, com o que aconteceu em cada uma.', section: 'eventos', nav: 'eventos' },
  { title: 'Wiki', text: 'A enciclopédia do mundo, gerada a partir dos cards — dá para exportar em PDF, a “bíblia do mundo”.', section: 'wiki', nav: 'wiki' },
  { title: 'Metas diárias', text: 'Todo dia uma meta diferente para fazer no app — criar cards, escrever, colocar pins… — valendo até a meia-noite.', section: 'metas', nav: 'metas' },
  { title: 'Rádio', text: 'Suas músicas do PC ou uma playlist do YouTube, tocando dentro do Atlas sem deixar o YouTube aberto.', section: 'radio', nav: 'radio' },
  { title: 'Importar / Exportar', text: 'Traga mundos do Atlas antigo, faça backup de tudo e exporte o save de um mundo em .zip.', section: 'importar', nav: 'importar' },
  { title: 'Configurações', text: 'Aqui dá para trocar o tema (Escuro, Claro ou Pergaminho), escolher a pasta de dados e rever este tutorial.', section: 'configuracoes', nav: 'configuracoes' },
  {
    title: 'Pronto!',
    text: 'É isso — o Atlas é seu. Dá para rever este tutorial quando quiser, na tela Sobre ou em Configurações.',
  },
]

export function Tutorial({ onOpenSection }: { onOpenSection: (section: NavSection) => void }) {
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
    [onOpenSection],
  )

  // Ao abrir, começa do primeiro passo.
  useEffect(() => {
    if (open) {
      indexRef.current = 0
      setIndex(0)
      const first = STEPS[0]
      if (first.section) onOpenSection(first.section)
    }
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
    <div className="fixed inset-0 z-50" role="dialog" aria-label="Tutorial guiado" aria-modal="true">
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
            ? { left: 92, top: '50%', transform: 'translateY(-50%)' }
            : { left: '50%', top: '50%', transform: 'translate(-50%, -50%)' }
        }
      >
        <p className="text-xs uppercase tracking-wide text-muted">
          Tutorial · passo {index + 1} de {STEPS.length}
        </p>
        <h3 className="mt-1 font-serif text-xl">{step.title}</h3>
        <p className="mt-2 text-sm text-muted">{step.text}</p>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button className="btn btn-ghost btn-sm" onClick={() => goTo(index - 1)} disabled={index === 0}>
            Voltar
          </button>
          <button className="btn btn-ghost btn-sm" onClick={finish}>
            Pular
          </button>
          <span className="flex-1" />
          <button className="btn btn-primary btn-sm" onClick={() => (last ? finish() : goTo(index + 1))}>
            {last ? 'Concluir' : 'Próximo'}
          </button>
        </div>
      </div>
    </div>
  )
}
