/**
 * Barra lateral de ícones (0.2.1) — navegação por seção, como no Atlas
 * antigo: uma coluna estreita à esquerda, um ícone por área do app.
 * Só Mundos e Cards existem na 0.2; o resto aparece desabilitado com
 * tooltip "Em breve" e não quebra nada.
 */
export type NavSection = 'mundos' | 'cards'

interface NavItem {
  id: NavSection | string
  label: string
  available: boolean
  icon: React.ReactNode
}

function icon(paths: string, extra?: React.ReactNode) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {extra}
      {paths.split('|').map((d, i) => (
        <path key={i} d={d} />
      ))}
    </svg>
  )
}

const ITEMS: NavItem[] = [
  {
    id: 'mundos',
    label: 'Mundos',
    available: true,
    icon: icon('M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z|M3 12h18|M12 3c2.5 2.6 3.9 5.7 3.9 9S14.5 18.4 12 21c-2.5-2.6-3.9-5.7-3.9-9S9.5 5.6 12 3Z'),
  },
  {
    id: 'cards',
    label: 'Cards',
    available: true,
    icon: icon('M6 2h9l5 5v15H6V2Z|M14 2v6h6|M9 13h6|M9 17h6'),
  },
  {
    id: 'mapas',
    label: 'Mapas',
    available: false,
    icon: icon('M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2Z|M9 4v14|M15 6v14'),
  },
  {
    id: 'timeline',
    label: 'Linha do tempo',
    available: false,
    icon: icon('M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z|M12 7v5l3 2'),
  },
  {
    id: 'quadros',
    label: 'Quadro (canvas)',
    available: false,
    icon: icon('M6 6h0|M18 6h0|M12 18h0|M7.5 7.5 10.5 16.5|M16.5 7.5 13.5 16.5|M6 6v0'),
  },
  {
    id: 'escrita',
    label: 'Escrever livros',
    available: false,
    icon: icon('M4 19V5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2Z|M4 19a2 2 0 0 0 2 2h13|M9 7h6'),
  },
  {
    id: 'tags',
    label: 'Tags',
    available: false,
    icon: icon('M20 12 12 20H4v-8l8-8h8v8Z|M7.5 7.5h0'),
  },
  {
    id: 'eventos',
    label: 'Eventos',
    available: false,
    icon: icon('M6 2h9l5 5v15H6V2Z|M14 2v6h6|M9 13h6|M9 17h4'),
  },
]

export function IconNav({ section, onSelect }: { section: NavSection; onSelect: (s: NavSection) => void }) {
  return (
    <nav className="flex w-14 shrink-0 flex-col items-center gap-1 border-r border-line bg-panel py-3" aria-label="Seções do Atlas">
      {ITEMS.map((item) => {
        const active = item.available && item.id === section
        return (
          <button
            key={item.id}
            className={`flex h-11 w-11 items-center justify-center rounded-lg ${
              active ? 'bg-raised text-accent' : item.available ? 'text-muted hover:bg-raised hover:text-ink' : 'cursor-not-allowed text-muted opacity-40'
            }`}
            title={item.available ? item.label : `${item.label} — Em breve`}
            aria-label={item.available ? item.label : `${item.label} (em breve)`}
            aria-current={active ? 'page' : undefined}
            disabled={!item.available}
            onClick={() => item.available && onSelect(item.id as NavSection)}
          >
            {item.icon}
          </button>
        )
      })}
    </nav>
  )
}
