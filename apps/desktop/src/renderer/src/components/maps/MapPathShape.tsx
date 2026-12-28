import type { MapPath } from '@atlas/core'
import { pathStyleMeta } from '@atlas/core/browser'
import { pathSvgD } from '../../lib/mapPathsCanvas'

/**
 * Traço de um caminho no SVG do mapa (0.3.4): o mesmo estilo do PNG —
 * trilha pontilhada de tinta, estrada com o meio claro, rio azul suave.
 */
export function MapPathShape({
  path,
  mapWidth,
  mapHeight,
  selected,
  ghost,
  onSelect,
}: {
  path: MapPath
  mapWidth: number
  mapHeight: number
  selected?: boolean
  ghost?: boolean
  onSelect?: () => void
}) {
  const d = pathSvgD(path, mapWidth, mapHeight)
  const meta = pathStyleMeta(path.style)
  const w = path.width
  const selectProps = onSelect
    ? {
        pointerEvents: 'stroke' as const,
        onPointerDown: (e: React.PointerEvent) => {
          // Só o botão esquerdo seleciona o caminho: o botão do meio
          // deixa o evento subir até o mapa, para mover o mapa (0.3.5).
          if (e.button !== 0) return
          e.stopPropagation()
          onSelect()
        },
      }
    : { pointerEvents: 'none' as const }
  return (
    <g opacity={ghost ? 0.6 : 1}>
      {selected && (
        <path d={d} fill="none" stroke="#b3541e" strokeWidth={w + 5} strokeLinecap="round" strokeLinejoin="round" opacity={0.45} />
      )}
      {meta.id === 'estrada' ? (
        <>
          <path d={d} fill="none" stroke={meta.color} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" {...selectProps} />
          {meta.innerColor && meta.innerRatio && (
            <path d={d} fill="none" stroke={meta.innerColor} strokeWidth={w * meta.innerRatio} strokeLinecap="round" strokeLinejoin="round" pointerEvents="none" />
          )}
        </>
      ) : (
        <path
          d={d}
          fill="none"
          stroke={meta.color}
          strokeWidth={w}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray={meta.dash ? `${w * meta.dash[0]} ${w * meta.dash[1]}` : undefined}
          opacity={meta.alpha ?? 1}
          {...selectProps}
        />
      )}
    </g>
  )
}
