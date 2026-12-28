import type { CSSProperties } from 'react'
import type { CardDecor } from '@atlas/core/browser'

/**
 * Estilo da decoração do card (1.0.35): moldura e fundo em cores com
 * transparência, para funcionar no tema escuro, no claro e no
 * pergaminho sem esconder o texto. Na lista o toque é leve; no card
 * aberto, `strong` engrossa a moldura.
 */

const FRAME_COLORS: Record<string, string> = {
  pergaminho: '#b08968',
  ouro: '#c9a227',
  noite: '#4a5a8a',
  musgo: '#5a7d4f',
  vinho: '#8a3b4f',
  simples: 'var(--muted)',
}

const BACKGROUND_TINTS: Record<string, string> = {
  pergaminho: 'rgba(176, 137, 104, 0.20)',
  areia: 'rgba(214, 178, 106, 0.18)',
  ceu: 'rgba(106, 156, 214, 0.18)',
  musgo: 'rgba(90, 125, 79, 0.20)',
  vinho: 'rgba(138, 59, 79, 0.20)',
  noite: 'rgba(74, 90, 138, 0.22)',
  rosa: 'rgba(214, 130, 160, 0.18)',
}

export function decorStyle(decor: CardDecor, strong = false): CSSProperties {
  const style: CSSProperties = {}
  const frame = FRAME_COLORS[decor.frame]
  if (frame) {
    style.border = `${strong ? 3 : 2}px solid ${frame}`
    if (decor.frame === 'pergaminho' || decor.frame === 'ouro') {
      style.boxShadow = `inset 0 0 0 ${strong ? 3 : 2}px var(--panel), inset 0 0 0 ${strong ? 5 : 3}px ${frame}`
    }
  }
  const tint = BACKGROUND_TINTS[decor.background]
  if (tint) {
    style.backgroundImage = `linear-gradient(${tint}, ${tint})`
  }
  return style
}

export function decorSwatchStyle(kind: 'frame' | 'background', id: string): CSSProperties {
  if (id === 'none') return {}
  if (kind === 'frame') {
    const color = FRAME_COLORS[id]
    return color ? { border: `3px solid ${color}` } : {}
  }
  const tint = BACKGROUND_TINTS[id]
  return tint ? { backgroundImage: `linear-gradient(${tint}, ${tint})` } : {}
}
