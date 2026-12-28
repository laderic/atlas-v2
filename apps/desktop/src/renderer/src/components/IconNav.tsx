import type { GameTableTab } from '@atlas/core'
import { useT } from '../store/locale'

/**
 * Barra lateral de ícones (0.2.1, ampliada na 0.2.2) — navegação por seção,
 * como no Atlas antigo: uma coluna estreita à esquerda, um ícone por área.
 *
 * Acima do traço fino ficam as áreas do mundo (Mundos, Cards, Mapas, Linha
 * do tempo, Quadro, Escrever livros, Tags, Eventos). Abaixo do traço ficam
 * as ferramentas (0.2.2): Pomodoro (funciona), Galeria (funciona) e
 * Biblioteca de mídia (funciona); na 0.2.3 entram Tags e Importar
 * (importar do Atlas antigo). Metas, Rádio, Wiki e Configurações aparecem
 * desabilitados com "Em breve". Tradução e Oficina não entram na barra —
 * o laderic pediu para ignorá-los. Na 0.4.0 entram Linha do tempo,
 * Escrever livros, Eventos (quests/sessões) e Wiki. Na 0.6.1 entram Metas
 * diárias e Rádio (antes desabilitados). Na 0.6.46 as ferramentas de
 * mesa de RPG (Fichas, Dados e Eventos) saíram da barra e viraram
 * subabas da seção única Mesa — barra visivelmente menor. Na 0.6.51
 * a Galeria também saiu da barra: ela é a visão Galeria dentro da
 * seção Cards (Lista | Tabela | Quadro | Galeria); gerenciar mídia
 * continua na Biblioteca.
 */
export type NavSection = 'mundos' | 'cards' | 'mapas' | 'timeline' | 'quadros' | 'escrita' | 'mesa' | 'documentos' | 'pomodoro' | 'metas' | 'radio' | 'biblioteca' | 'tags' | 'wiki' | 'estatisticas' | 'revisao' | 'idiomas' | 'importar' | 'configuracoes' | 'sobre'

/**
 * Atalho de navegação interno: uma seção da barra ou uma subaba da
 * Mesa (`'mesa:dados'`, `'mesa:fichas'`, `'mesa:missoes'`…) — metas,
 * tutorial e o "abrir ficha" do card apontam para a subaba certa.
 */
export type OpenSection = NavSection | `mesa:${GameTableTab}`

interface NavItem {
  id: NavSection | string
  /** Chave `nav.*` do dicionário (o nome da seção, traduzido). */
  labelKey: string
  available: boolean
  icon: React.ReactNode
}

function icon(paths: string, extra?: React.ReactNode) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {extra}
      {paths.split('|').map((d, i) => (
        <path key={i} d={d} />
      ))}
    </svg>
  )
}

const WORLD_ITEMS: NavItem[] = [
  {
    id: 'mundos',
    labelKey: 'nav.mundos',
    available: true,
    icon: icon('M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z|M3 12h18|M12 3c2.5 2.6 3.9 5.7 3.9 9S14.5 18.4 12 21c-2.5-2.6-3.9-5.7-3.9-9S9.5 5.6 12 3Z'),
  },
  {
    id: 'cards',
    labelKey: 'nav.cards',
    available: true,
    icon: icon('M6 2h9l5 5v15H6V2Z|M14 2v6h6|M9 13h6|M9 17h6'),
  },
  {
    id: 'mapas',
    labelKey: 'nav.mapas',
    available: true,
    icon: icon('M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2Z|M9 4v14|M15 6v14'),
  },
  {
    id: 'timeline',
    labelKey: 'nav.timeline',
    available: true,
    icon: icon('M3 12h18|M6 12h0|M12 12h0|M18 12h0|M6 12V7|M12 12v5|M18 12V8'),
  },
  {
    id: 'quadros',
    labelKey: 'nav.quadros',
    available: true,
    icon: icon('M6 6h0|M18 6h0|M12 18h0|M7.5 7.5 10.5 16.5|M16.5 7.5 13.5 16.5|M6 6v0'),
  },
  {
    id: 'escrita',
    labelKey: 'nav.escrita',
    available: true,
    icon: icon('M20 4c-6 0-12 6-13 13l-1 3 3-1C16 18 20 12 20 4Z|M7 17C10 12 14 8 18 6'),
  },
  {
    // Mesa de RPG (0.6.46): combate/iniciativa, tela do mestre, dados
    // e geradores, missões e sessões e fichas em subabas internas —
    // Fichas, Dados e Eventos saíram da barra lateral.
    id: 'mesa',
    labelKey: 'nav.mesa',
    available: true,
    icon: icon('M12 2.5 15.5 6 12 9.5 8.5 6 12 2.5Z|M3 13h18|M5.5 13v7|M18.5 13v7|M3 20h18'),
  },
  {
    // Documentos do mundo para consultar (0.6.21): PDF, Word, texto e imagens.
    id: 'documentos',
    labelKey: 'nav.documentos',
    available: true,
    icon: icon('M8 3h8l4 4v14H8V3Z|M15 3v5h5|M4 7v14h12|M11 12h6|M11 16h6'),
  },
  {
    id: 'tags',
    labelKey: 'nav.tags',
    available: true,
    icon: icon('M20 12 12 20H4v-8l8-8h8v8Z|M7.5 7.5h0'),
  },
  {
    // Estatísticas do mundo (0.6.38): o retrato do que já foi feito.
    id: 'estatisticas',
    labelKey: 'nav.estatisticas',
    available: true,
    icon: icon('M4 20V10|M10 20V4|M16 20v-7|M22 20H2'),
  },
  {
    // Revisão do mundo (0.6.39): contradições e árvore de família.
    id: 'revisao',
    labelKey: 'nav.revisao',
    available: true,
    icon: icon('M12 3v3|M12 18v3|M5.6 5.6l2.2 2.2|M16.2 16.2l2.2 2.2|M3 12h3|M18 12h3|M5.6 18.4l2.2-2.2|M16.2 7.8l2.2-2.2|M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z'),
  },
  {
    // Língua inventada (0.6.39): dicionário, alfabeto e tradutor.
    id: 'idiomas',
    labelKey: 'nav.idiomas',
    available: true,
    icon: icon('M4 5h9|M8.5 3v2c0 4-2.5 7.5-5.5 9|M5.5 8.5c1.5 3 4.5 5.5 7.5 6.5|M13 21l4.5-10L22 21|M14.8 17h5.4'),
  },
]

const TOOL_ITEMS: NavItem[] = [
  {
    id: 'pomodoro',
    labelKey: 'nav.pomodoro',
    available: true,
    icon: icon('M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z|M12 7v5l3 2|M9 2h6'),
  },
  {
    id: 'metas',
    labelKey: 'nav.metas',
    available: true,
    icon: icon('M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z|M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10Z|M12 13h0'),
  },
  {
    id: 'radio',
    labelKey: 'nav.radio',
    available: true,
    icon: icon('M4 10a8 8 0 0 1 16 0v4a2 2 0 0 1-2 2h-2v3h-4v-3H6a2 2 0 0 1-2-2v-4Z|M12 2v2'),
  },
  {
    id: 'biblioteca',
    labelKey: 'nav.biblioteca',
    available: true,
    icon: icon('M3 5h18v14H3V5Z|M3 16l5-5 4 4 3-3 6 6|M8.5 9h0'),
  },
  {
    id: 'wiki',
    labelKey: 'nav.wiki',
    available: true,
    icon: icon('M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1.5 1.5|M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7L12.5 18.5'),
  },
  {
    id: 'configuracoes',
    labelKey: 'nav.configuracoes',
    available: true,
    icon: icon('M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z|M12 2v3|M12 19v3|M2 12h3|M19 12h3|M4.9 4.9l2.1 2.1|M17 17l2.1 2.1|M19.1 4.9 17 7|M7 17l-2.1 2.1'),
  },
  {
    id: 'sobre',
    labelKey: 'nav.sobre',
    available: true,
    icon: icon('M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z|M12 11v5|M12 8h0'),
  },
  {
    id: 'importar',
    labelKey: 'nav.importar',
    available: true,
    icon: icon('M12 3v12|M6 11l6 6 6-6|M4 21h16'),
  },
]

function NavButton({ item, section, onSelect }: { item: NavItem; section: NavSection; onSelect: (s: NavSection) => void }) {
  const t = useT()
  const label = t(item.labelKey)
  const active = item.available && item.id === section
  return (
    <button
      key={item.id}
      data-nav={item.id}
      className={`flex h-12 w-16 shrink-0 flex-col items-center justify-center gap-0.5 rounded-lg px-0.5 ${
        active ? 'bg-raised text-accent' : item.available ? 'text-muted hover:bg-raised hover:text-ink' : 'cursor-not-allowed text-muted opacity-40'
      }`}
      title={item.available ? label : t('nav.comingSoon', { label })}
      aria-label={item.available ? label : t('nav.comingSoonAria', { label })}
      aria-current={active ? 'page' : undefined}
      disabled={!item.available}
      onClick={() => item.available && onSelect(item.id as NavSection)}
    >
      {item.icon}
      <span className="max-w-full truncate text-[10px] leading-none">{t(`nav.short.${item.id}`)}</span>
    </button>
  )
}

export function IconNav({ section, onSelect }: { section: NavSection; onSelect: (s: NavSection) => void }) {
  const t = useT()
  return (
    <nav className="flex w-[76px] shrink-0 flex-col items-center gap-0.5 overflow-y-auto border-r border-line bg-panel py-2" aria-label={t('nav.sections')}>
      {WORLD_ITEMS.map((item) => (
        <NavButton key={item.id} item={item} section={section} onSelect={onSelect} />
      ))}
      <span className="my-1 h-px w-8 shrink-0 bg-line" role="separator" aria-hidden />
      {TOOL_ITEMS.map((item) => (
        <NavButton key={item.id} item={item} section={section} onSelect={onSelect} />
      ))}
    </nav>
  )
}
