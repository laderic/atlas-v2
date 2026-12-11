/**
 * Glifos dos tipos de card (0.6.6): os desenhos SVG dos ícones, um por
 * chave (`type.icon` guarda só a chave — ex. `"map-pin"` — e nunca o
 * desenho). Antes o `GLYPHS` vivia só no `TypePicker`; o `CardObject`
 * imprimia a chave crua como texto ("map-pin") quando não havia capa,
 * e a Wiki fazia o mesmo no título do artigo. Agora o desenho sai
 * daqui, e quem não tem glifo conhecido cai para a letra inicial.
 */

/** Caminhos SVG por chave de ícone (traços simples, estilo lucide). */
export const GLYPHS: Record<string, string> = {
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z|M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5',
  'map-pin': 'M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11Z|M12 12h0',
  flag: 'M5 21V4|M5 4h13l-2.5 4L18 12H5',
  gem: 'M6 3h12l4 6-10 12L2 9l4-6Z|M2 9h20|M12 21 8 9l4-6 4 6-4 12',
  'paw-print': 'M12 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z|M7 10h0|M17 10h0|M5 16h0|M19 16h0',
  'book-open': 'M12 6c-2-1.5-4.5-2-8-2v14c3.5 0 6 .5 8 2 2-1.5 4.5-2 8-2V4c-3.5 0-6 .5-8 2Z|M12 6v14',
  scroll: 'M8 3h11a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H8|M8 3a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2|M8 7h9|M8 11h9|M8 15h5',
  sparkles: 'M12 3l1.7 4.6L18.5 9l-4.8 1.7L12 15.5l-1.7-4.8L5.5 9l4.8-1.4L12 3Z|M19 14l.8 2.2L22 17l-2.2.8L19 20l-.8-2.2L16 17l2.2-.8L19 14Z',
  pill: 'M10.5 20.5 3.5 13.5a4.95 4.95 0 0 1 7-7l7 7a4.95 4.95 0 0 1-7 7Z|M8.5 8.5l7 7',
  languages: 'M4 5h9|M8.5 3v2c0 3.5-2 6.5-4.5 8|M5 8c1.5 2.5 4 5 7 6|M13 21l4-9 4 9|M14.5 17.5h5',
  leaf: 'M5 21c0-9 5-16 14-16 0 9-5 16-14 16Z|M5 21c3-6 7-10 11-12',
  shield: 'M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6l7-3Z',
  briefcase: 'M4 8h16v11H4z|M9 8V6a3 3 0 0 1 6 0v2|M4 13h16',
  temple: 'M12 3l9 5H3l9-5Z|M5 8v11|M19 8v11|M9 8v11|M15 8v11|M3 21h18',
}

/** Desenha o glifo da chave, ou nada quando a chave não tem desenho. */
export function TypeGlyphIcon({ icon, size = 24 }: { icon?: string | null; size?: number }) {
  const paths = icon ? GLYPHS[icon] : undefined
  if (!paths) return null
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {paths.split('|').map((d, i) => (
        <path key={i} d={d} />
      ))}
    </svg>
  )
}

/**
 * O que fazer com o `type.icon` de um tipo: `'glyph'` quando é uma chave
 * com desenho (`"map-pin"`), `'symbol'` quando é um símbolo próprio
 * (emoji de tipo importado da v1, ex. "🗺") e `'none'` quando não há
 * ícone ou a chave não tem desenho — nesse caso a chave nunca pode ser
 * impressa crua como texto (era o "map-pin" nos Destaques).
 */
export function typeIconKind(icon?: string | null): 'glyph' | 'symbol' | 'none' {
  if (!icon) return 'none'
  if (GLYPHS[icon]) return 'glyph'
  if (/^[a-z0-9-]+$/i.test(icon)) return 'none'
  return 'symbol'
}

/** O que mostrar no lugar da capa: o desenho, o símbolo ou a inicial. */
export function TypeFallback({ icon, initial, size = 28 }: { icon?: string | null; initial: string; size?: number }) {
  const kind = typeIconKind(icon)
  if (kind === 'glyph') return <TypeGlyphIcon icon={icon} size={size} />
  if (kind === 'symbol') return <>{icon}</>
  return <>{initial}</>
}
