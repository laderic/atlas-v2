import type { Dispatch, SetStateAction } from 'react'
import type { MapPath, PathStyle, TerrainKind, TerrainPoint, WorldMap } from '@atlas/core'
import {
  PATH_STYLES,
  SCATTER_BRUSH_PX_MAX,
  SCATTER_BRUSH_PX_MIN,
  SCATTER_DENSITY_MAX,
  SCATTER_DENSITY_MIN,
  TERRAIN_KINDS,
  stampCategoryLabel,
  terrainLabel,
  type ScatterBrushKind,
} from '@atlas/core/browser'
import type { Locale } from '@atlas/core/locales'
import { MAP_STAMP_CATEGORIES, stampUrl } from '../../lib/mapStamps'
import type { useT } from '../../store/locale'
import type { MapUndoAction, MarkShape } from './mapsTypes'

type Point = { x: number; y: number }

/**
 * Seções da barra lateral de Mapas (paleta de carimbos, pincel de
 * terreno e caminhos), extraídas da tela na 1.0.20 (Fase 5, item 33)
 * sem mudar comportamento nem textos.
 */

/**
 * Pincéis de espalhar floresta e montanha (1.0.23): arrastar espalha
 * os carimbos de pergaminho variando desenho, tamanho e posição.
 * Só em mapa desenhado e fora do modo jogador (só leitura).
 */
export function ScatterBrushPanel({
  t,
  activeMap,
  readOnly,
  scatterBrush,
  onSelectScatterBrush,
  scatterBrushPx,
  setScatterBrushPx,
  scatterDensity,
  setScatterDensity,
}: {
  t: ReturnType<typeof useT>
  activeMap: WorldMap | null
  readOnly: boolean
  scatterBrush: ScatterBrushKind | null
  onSelectScatterBrush: (kind: ScatterBrushKind) => void
  scatterBrushPx: number
  setScatterBrushPx: Dispatch<SetStateAction<number>>
  scatterDensity: number
  setScatterDensity: Dispatch<SetStateAction<number>>
}) {
  if (activeMap?.kind !== 'drawn' || readOnly) return null
  const brushes: { kind: ScatterBrushKind; asset: string; label: string; aria: string }[] = [
    { kind: 'forest', asset: 'floresta/pinheiro', label: t('maps.scatter.forest'), aria: t('maps.scatter.forestAria') },
    { kind: 'mountain', asset: 'montanhas/montanha-media', label: t('maps.scatter.mountain'), aria: t('maps.scatter.mountainAria') },
  ]
  return (
    <div className="flex flex-col gap-2 border-t border-line pt-3">
      <p className="text-sm font-medium">{t('maps.scatter.title')}</p>
      <p className="text-xs text-muted">{t('maps.scatter.hint')}</p>
      <div className="flex gap-2" role="group" aria-label={t('maps.scatter.title')}>
        {brushes.map((brush) => (
          <button
            key={brush.kind}
            data-scatter-brush={brush.kind}
            className={`flex flex-1 flex-col items-center gap-1 rounded-lg border p-2 text-sm ${
              scatterBrush === brush.kind
                ? 'border-accent bg-accent font-medium text-accent-ink ring-2 ring-accent'
                : 'border-line bg-raised hover:border-accent'
            }`}
            aria-pressed={scatterBrush === brush.kind}
            aria-label={brush.aria}
            onClick={() => onSelectScatterBrush(brush.kind)}
          >
            <span
              className="flex h-12 w-full items-center justify-center rounded"
              style={{ background: 'linear-gradient(160deg, #f3e8cb, #e7d7ae)' }}
              aria-hidden
            >
              <img src={stampUrl(brush.asset)} alt="" className="h-11 w-11 object-contain" draggable={false} />
            </span>
            {brush.label}
          </button>
        ))}
      </div>
      {scatterBrush && (
        <div className="flex flex-col gap-2 rounded-lg border border-line bg-panel p-2">
          <label className="flex items-center gap-2 text-xs">
            {t('maps.scatter.size')}
            <input
              type="range"
              min={SCATTER_BRUSH_PX_MIN}
              max={SCATTER_BRUSH_PX_MAX}
              step={10}
              value={scatterBrushPx}
              onChange={(e) => setScatterBrushPx(Number(e.target.value))}
              className="min-w-0 flex-1"
              aria-label={t('maps.scatter.sizeAria')}
            />
            <span className="w-10 shrink-0 text-right text-xs text-muted">{scatterBrushPx}px</span>
          </label>
          <label className="flex items-center gap-2 text-xs">
            {t('maps.scatter.density')}
            <input
              type="range"
              min={SCATTER_DENSITY_MIN}
              max={SCATTER_DENSITY_MAX}
              step={1}
              value={scatterDensity}
              onChange={(e) => setScatterDensity(Number(e.target.value))}
              className="min-w-0 flex-1"
              aria-label={t('maps.scatter.densityAria')}
            />
            <span className="w-10 shrink-0 text-right text-xs text-muted">{scatterDensity}</span>
          </label>
        </div>
      )}
    </div>
  )
}

/**
 * Prévias que seguem o mouse no mapa desenhado: anel do pincel de
 * terreno (0.6.19) e anel do pincel de floresta/montanha (1.0.23),
 * do tamanho exato da área que vai pintar/espalhar.
 */
export function MapBrushPreviews({
  hoverPoint,
  terrainKind,
  terrainEraser,
  terrainTool,
  brushPx,
  scatterBrush,
  scatterBrushPx,
  readOnly,
}: {
  hoverPoint: Point | null
  terrainKind: TerrainKind | null
  terrainEraser: boolean
  terrainTool: 'brush' | 'bucket' | 'mark'
  brushPx: number
  scatterBrush: ScatterBrushKind | null
  scatterBrushPx: number
  readOnly: boolean
}) {
  if (!hoverPoint) return null
  return (
    <>
      {(terrainKind || terrainEraser) && terrainTool === 'brush' && (
        <div
          className="pointer-events-none absolute z-[7] rounded-full border-2 border-[#4a3428]/70 bg-white/20"
          style={{
            left: `${hoverPoint.x * 100}%`,
            top: `${hoverPoint.y * 100}%`,
            width: brushPx,
            height: brushPx,
            transform: 'translate(-50%, -50%)',
          }}
          aria-hidden
        />
      )}
      {scatterBrush && !readOnly && (
        <div
          className="pointer-events-none absolute z-[7] flex items-center justify-center rounded-full border-2 border-dashed border-[#4a3428]/70 bg-white/15"
          data-scatter-preview={scatterBrush}
          style={{
            left: `${hoverPoint.x * 100}%`,
            top: `${hoverPoint.y * 100}%`,
            width: scatterBrushPx,
            height: scatterBrushPx,
            transform: 'translate(-50%, -50%)',
          }}
          aria-hidden
        >
          <img
            src={stampUrl(scatterBrush === 'forest' ? 'floresta/pinheiro' : 'montanhas/montanha-media')}
            alt=""
            draggable={false}
            className="select-none opacity-50"
            style={{
              width: scatterBrushPx * (scatterBrush === 'forest' ? 0.57 : 0.77),
              height: scatterBrushPx * (scatterBrush === 'forest' ? 0.57 : 0.77),
              objectFit: 'contain',
            }}
          />
        </div>
      )}
    </>
  )
}

export function StampPalettePanel({
  t,
  locale,
  activeMap,
  stampsOpen,
  setStampsOpen,
  stampCategory,
  setStampCategory,
  stampMultiSelect,
  setStampMultiSelect,
  selectedStampAsset,
  setSelectedStampAsset,
  stampBrushScale,
  setStampBrushScale,
  stampBrushRotation,
  setStampBrushRotation,
  setAddPinMode,
  setPendingPin,
  setTerrainKind,
  setTerrainEraser,
}: {
  t: ReturnType<typeof useT>
  locale: Locale
  activeMap: WorldMap | null
  stampsOpen: boolean
  setStampsOpen: Dispatch<SetStateAction<boolean>>
  stampCategory: string
  setStampCategory: Dispatch<SetStateAction<string>>
  stampMultiSelect: boolean
  setStampMultiSelect: Dispatch<SetStateAction<boolean>>
  selectedStampAsset: string | null
  setSelectedStampAsset: Dispatch<SetStateAction<string | null>>
  stampBrushScale: number
  setStampBrushScale: Dispatch<SetStateAction<number>>
  stampBrushRotation: number
  setStampBrushRotation: Dispatch<SetStateAction<number>>
  setAddPinMode: Dispatch<SetStateAction<boolean>>
  setPendingPin: Dispatch<SetStateAction<Point | null>>
  setTerrainKind: Dispatch<SetStateAction<TerrainKind | null>>
  setTerrainEraser: Dispatch<SetStateAction<boolean>>
}) {
  return (
    <>
    {/* Paleta de carimbos (só em mapa desenhado) — seção recolhível
        (0.3.3): a grade de carimbos tem altura máxima e rola por conta
        própria, e a seção inteira recolhe, para os terrenos abaixo
        nunca ficarem inacessíveis. */}
    {activeMap?.kind === 'drawn' && (
      <div className="flex flex-col gap-2 border-t border-line pt-3">
        <button
          className="flex items-center justify-between text-sm font-medium"
          onClick={() => setStampsOpen(!stampsOpen)}
          aria-expanded={stampsOpen}
          aria-label={stampsOpen ? t('maps.stamps.collapse') : t('maps.stamps.expand')}
        >
          <span>{t('maps.stamps.title')}</span>
          <span aria-hidden>{stampsOpen ? '▾' : '▸'}</span>
        </button>
        {stampsOpen && (
          <>
            <div className="flex flex-wrap gap-1">
              {MAP_STAMP_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  className={`rounded-full px-2 py-1 text-xs ${stampCategory === cat.id ? 'bg-accent text-accent-ink' : 'bg-raised'}`}
                  onClick={() => setStampCategory(cat.id)}
                >
                  {stampCategoryLabel(locale, cat.id)}
                </button>
              ))}
            </div>
            <button
              className={`self-start rounded-full px-3 py-1.5 text-xs ${stampMultiSelect ? 'bg-accent font-medium text-accent-ink' : 'bg-raised text-muted hover:text-ink'}`}
              aria-pressed={stampMultiSelect}
              data-stamp-select-many
              onClick={() => setStampMultiSelect((v) => !v)}
            >
              {t('maps.stamps.selectMany')}
            </button>
            {stampMultiSelect && <p className="text-xs text-muted">{t('maps.stamps.selectManyHint')}</p>}
            <div className="grid max-h-72 grid-cols-3 content-start gap-1 overflow-y-auto pr-1">
              {MAP_STAMP_CATEGORIES.find((c) => c.id === stampCategory)?.files.map((file) => {
                const asset = `${stampCategory}/${file}`
                return (
                  <button
                    key={file}
                    data-stamp-thumb
                    className={`rounded-lg border p-1 ${
                      selectedStampAsset === asset
                        ? 'border-accent ring-2 ring-accent'
                        : 'border-[#cbb98f] hover:border-accent'
                    }`}
                    style={{ background: 'linear-gradient(160deg, #f3e8cb, #e7d7ae)' }}
                    title={file}
                    onClick={() => {
                      setSelectedStampAsset(selectedStampAsset === asset ? null : asset)
                      setAddPinMode(false)
                      setPendingPin(null)
                      setTerrainKind(null)
                      setTerrainEraser(false)
                    }}
                  >
                    <img src={stampUrl(asset)} alt={file} className="h-12 w-full object-contain" loading="lazy" />
                  </button>
                )
              })}
            </div>
            {selectedStampAsset && (
              <div className="flex flex-col gap-2 rounded-lg border border-line bg-panel p-2">
                <p className="text-xs text-muted">{t('maps.stamps.selectedHint')}</p>
                <label className="flex items-center gap-2 text-xs">
                  {t('maps.stampBrush.size')}
                  <input
                    type="range"
                    min={0.5}
                    max={2.5}
                    step={0.1}
                    value={stampBrushScale}
                    onChange={(e) => setStampBrushScale(Number(e.target.value))}
                    aria-label={t('maps.stampBrush.sizeAria')}
                  />
                  <span className="w-8 text-xs text-muted">{stampBrushScale.toFixed(1)}×</span>
                </label>
                <label className="flex items-center gap-2 text-xs">
                  {t('maps.stampBrush.rotation')}
                  <input
                    type="range"
                    min={-180}
                    max={180}
                    step={1}
                    value={stampBrushRotation}
                    onChange={(e) => setStampBrushRotation(Number(e.target.value))}
                    aria-label={t('maps.stampBrush.rotationAria')}
                  />
                  <span className="w-10 text-xs text-muted">{stampBrushRotation}°</span>
                </label>
              </div>
            )}
          </>
        )}
      </div>
    )}
    </>
  )
}

export function TerrainPanel({
  t,
  locale,
  activeMap,
  terrainOpen,
  setTerrainOpen,
  terrainKind,
  setTerrainKind,
  terrainEraser,
  setTerrainEraser,
  brushPx,
  setBrushPx,
  terrainTool,
  setTerrainTool,
  markShape,
  setMarkShape,
  markPoints,
  markUndone,
  areaTerrainLabel,
  undoMarkPoint,
  redoMarkPoint,
  mapUndo,
  undoMap,
  setSelectedStampAsset,
  setAddPinMode,
  setPendingPin,
  setMarkPoints,
  setMarkUndone,
  setPathStyle,
}: {
  t: ReturnType<typeof useT>
  locale: Locale
  activeMap: WorldMap | null
  terrainOpen: boolean
  setTerrainOpen: Dispatch<SetStateAction<boolean>>
  terrainKind: TerrainKind | null
  setTerrainKind: Dispatch<SetStateAction<TerrainKind | null>>
  terrainEraser: boolean
  setTerrainEraser: Dispatch<SetStateAction<boolean>>
  brushPx: number
  setBrushPx: Dispatch<SetStateAction<number>>
  terrainTool: 'brush' | 'bucket' | 'mark'
  setTerrainTool: Dispatch<SetStateAction<'brush' | 'bucket' | 'mark'>>
  markShape: MarkShape
  setMarkShape: Dispatch<SetStateAction<MarkShape>>
  markPoints: TerrainPoint[]
  markUndone: TerrainPoint[]
  areaTerrainLabel: string
  undoMarkPoint: () => void
  redoMarkPoint: () => void
  mapUndo: MapUndoAction[]
  undoMap: () => Promise<void>
  setSelectedStampAsset: Dispatch<SetStateAction<string | null>>
  setAddPinMode: Dispatch<SetStateAction<boolean>>
  setPendingPin: Dispatch<SetStateAction<Point | null>>
  setMarkPoints: Dispatch<SetStateAction<TerrainPoint[]>>
  setMarkUndone: Dispatch<SetStateAction<TerrainPoint[]>>
  setPathStyle: Dispatch<SetStateAction<PathStyle | null>>
}) {
  return (
    <>
    {/* Pincel de terreno (só em mapa desenhado, 0.3.3) — seção recolhível. */}
    {activeMap?.kind === 'drawn' && (
      <div className="flex flex-col gap-2 border-t border-line pt-3">
        <button
          className="flex items-center justify-between text-sm font-medium"
          onClick={() => setTerrainOpen(!terrainOpen)}
          aria-expanded={terrainOpen}
          aria-label={terrainOpen ? t('maps.terrain.collapse') : t('maps.terrain.expand')}
        >
          <span>{t('maps.terrain.title')}</span>
          <span aria-hidden>{terrainOpen ? '▾' : '▸'}</span>
        </button>
        {terrainOpen && (
          <>
            <p className="text-xs text-muted">{t('maps.terrain.hint')}</p>
            <div className="flex flex-wrap gap-1">
              {TERRAIN_KINDS.map((tk) => (
                <button
                  key={tk.kind}
                  className={`flex items-center gap-1.5 rounded-full px-2 py-1 text-xs ${
                    terrainKind === tk.kind ? 'bg-accent text-accent-ink' : 'bg-raised'
                  }`}
                  aria-pressed={terrainKind === tk.kind}
                  aria-label={t('maps.terrain.paintAria', { terrain: terrainLabel(locale, tk.kind) })}
                  onClick={() => {
                    setTerrainKind(terrainKind === tk.kind ? null : tk.kind)
                    setTerrainEraser(false)
                    setSelectedStampAsset(null)
                    setAddPinMode(false)
                    setPendingPin(null)
                  }}
                >
                  <span
                    className="inline-block h-3 w-3 rounded-full border border-line"
                    style={{ backgroundColor: tk.color }}
                    aria-hidden
                  />
                  {terrainLabel(locale, tk.kind)}
                </button>
              ))}
              <button
                className={`rounded-full px-2 py-1 text-xs ${terrainEraser ? 'bg-accent text-accent-ink' : 'bg-raised'}`}
                aria-pressed={terrainEraser}
                aria-label={t('maps.terrain.eraserAria')}
                onClick={() => {
                  setTerrainEraser(!terrainEraser)
                  setTerrainKind(null)
                  setSelectedStampAsset(null)
                  setAddPinMode(false)
                  setPendingPin(null)
                }}
              >
                {t('maps.terrain.eraser')}
              </button>
            </div>
            <label className="flex items-center gap-2 text-xs text-muted">
              {t('maps.terrain.brushSize')}
              <input
                type="range"
                min={10}
                max={240}
                step={5}
                value={brushPx}
                onChange={(e) => setBrushPx(Number(e.target.value))}
                aria-label={t('maps.terrain.brushSizeAria')}
              />
              <span className="w-10 text-xs">{brushPx}px</span>
            </label>
            {/* Ferramentas de terreno (0.3.4): pincel, balde e marcação. */}
            <div className="flex flex-wrap gap-1" role="group" aria-label={t('maps.terrain.tool')}>
              {(
                [
                  ['brush', t('maps.terrain.tool.brush')],
                  ['bucket', t('maps.terrain.tool.bucket')],
                  ['mark', t('maps.terrain.tool.mark')],
                ] as const
              ).map(([tool, label]) => (
                <button
                  key={tool}
                  className={`rounded-full px-2 py-1 text-xs ${terrainTool === tool ? 'bg-accent text-accent-ink' : 'bg-raised'}`}
                  aria-pressed={terrainTool === tool}
                  aria-label={t('maps.terrain.toolAria', { label })}
                  onClick={() => {
                    setTerrainTool(tool)
                    setMarkPoints([])
                    setMarkUndone([])
                    setSelectedStampAsset(null)
                    setAddPinMode(false)
                    setPendingPin(null)
                    setPathStyle(null)
                    // Marcação e balde sem terreno escolhido ficavam
                    // mudos (0.3.6): o usuário clicava na ferramenta,
                    // clicava no mapa e nada acontecia. Sem terreno e
                    // sem borracha, a ferramenta já nasce com Terra.
                    if ((tool === 'bucket' || tool === 'mark') && !terrainKind && !terrainEraser) {
                      setTerrainKind('terra')
                    }
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
            {terrainTool === 'mark' && (
              <div className="flex flex-wrap gap-1" role="group" aria-label={t('maps.mark.shape')}>
                {(
                  [
                    ['polygon', t('maps.mark.polygon')],
                    ['rect', t('maps.mark.rect')],
                    ['circle', t('maps.mark.circle')],
                  ] as const
                ).map(([shape, label]) => (
                  <button
                    key={shape}
                    className={`rounded-full px-2 py-1 text-xs ${markShape === shape ? 'bg-accent text-accent-ink' : 'bg-raised'}`}
                    aria-pressed={markShape === shape}
                    aria-label={t('maps.mark.shapeAria', { label })}
                    onClick={() => {
                      setMarkShape(shape)
                      setMarkPoints([])
                      setMarkUndone([])
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
            {terrainTool === 'bucket' && (
              <p className="text-xs text-muted">{t('maps.bucket.hint', { terrain: areaTerrainLabel })}</p>
            )}
            {terrainTool === 'mark' && markShape === 'polygon' && (
              <p className="text-xs text-muted">{t('maps.mark.polygonHint', { terrain: areaTerrainLabel })}</p>
            )}
            {terrainTool === 'mark' && markShape !== 'polygon' && (
              <p className="text-xs text-muted">
                {t('maps.mark.shapeHint', {
                  shape: markShape === 'rect' ? t('maps.mark.rect') : t('maps.mark.circle'),
                  terrain: areaTerrainLabel,
                })}
              </p>
            )}
            {terrainTool === 'mark' && (markPoints.length > 0 || markUndone.length > 0) && (
              <div className="flex flex-wrap gap-1">
                <button
                  className="rounded-full bg-raised px-2 py-1 text-xs disabled:opacity-50"
                  disabled={markPoints.length === 0}
                  onClick={undoMarkPoint}
                >
                  {t('maps.mark.undoPoint')}
                </button>
                <button
                  className="rounded-full bg-raised px-2 py-1 text-xs disabled:opacity-50"
                  disabled={markUndone.length === 0}
                  onClick={redoMarkPoint}
                >
                  {t('maps.mark.redoPoint')}
                </button>
              </div>
            )}
            <button
              className="self-start rounded bg-raised px-3 py-1.5 text-sm disabled:opacity-50"
              disabled={mapUndo.length === 0}
              onClick={() => void undoMap()}
            >
              {t('maps.terrain.undo')}
            </button>
            {terrainKind && (
              <p className="text-xs text-muted">
                {t('maps.terrain.painting', { terrain: terrainKind ? terrainLabel(locale, terrainKind) : '' })}
              </p>
            )}
            {terrainEraser && (
              <p className="text-xs text-muted">{t('maps.terrain.eraserActive')}</p>
            )}
          </>
        )}
      </div>
    )}
    </>
  )
}

export function PathsPanel({
  t,
  activeMap,
  pathStyle,
  setPathStyle,
  pathWidth,
  setPathWidth,
  paths,
  selectedPathId,
  setSelectedPathId,
  deletePath,
  setAddPinMode,
  setPendingPin,
  setSelectedStampAsset,
  setTerrainKind,
  setTerrainEraser,
}: {
  t: ReturnType<typeof useT>
  activeMap: WorldMap | null
  pathStyle: PathStyle | null
  setPathStyle: Dispatch<SetStateAction<PathStyle | null>>
  pathWidth: number
  setPathWidth: Dispatch<SetStateAction<number>>
  paths: MapPath[]
  selectedPathId: string | null
  setSelectedPathId: Dispatch<SetStateAction<string | null>>
  deletePath: (path: MapPath) => Promise<void>
  setAddPinMode: Dispatch<SetStateAction<boolean>>
  setPendingPin: Dispatch<SetStateAction<Point | null>>
  setSelectedStampAsset: Dispatch<SetStateAction<string | null>>
  setTerrainKind: Dispatch<SetStateAction<TerrainKind | null>>
  setTerrainEraser: Dispatch<SetStateAction<boolean>>
}) {
  return (
    <>
    {/* Caminhos (0.3.4): traçados à mão livre, em mapas desenhados e de imagem. */}
    {activeMap && (
      <div className="flex flex-col gap-2 border-t border-line pt-3">
        <p className="text-sm font-medium">{t('maps.paths.title')}</p>
        <p className="text-xs text-muted">{t('maps.paths.hint')}</p>
        <div className="flex flex-wrap gap-1" role="group" aria-label={t('maps.paths.style')}>
          {PATH_STYLES.map((s) => (
            <button
              key={s.id}
              className={`rounded-full px-2 py-1 text-xs ${pathStyle === s.id ? 'bg-accent text-accent-ink' : 'bg-raised'}`}
              aria-pressed={pathStyle === s.id}
              aria-label={t('maps.pathStyle.draw', { label: t(`maps.pathStyle.${s.id}`) })}
              title={t(`maps.pathStyle.${s.id}.hint`)}
              onClick={() => {
                setPathStyle(pathStyle === s.id ? null : s.id)
                setAddPinMode(false)
                setPendingPin(null)
                setSelectedStampAsset(null)
                setTerrainKind(null)
                setTerrainEraser(false)
              }}
            >
              {t(`maps.pathStyle.${s.id}`)}
            </button>
          ))}
        </div>
        {pathStyle && (
          <label className="flex items-center gap-2 text-xs text-muted">
            {t('maps.path.width')}
            <input
              type="range"
              min={2}
              max={20}
              step={1}
              value={pathWidth}
              onChange={(e) => setPathWidth(Number(e.target.value))}
              aria-label={t('maps.path.widthAria')}
            />
            <span className="w-8 text-xs">{pathWidth}px</span>
          </label>
        )}
        {paths.length > 0 && (
          <ul className="flex max-h-32 flex-col gap-1 overflow-y-auto" aria-label={t('maps.paths.list')}>
            {paths.map((p) => (
              <li
                key={p.id}
                className={`flex items-center justify-between gap-2 rounded px-2 py-1 text-xs ${
                  selectedPathId === p.id ? 'bg-accent text-accent-ink' : 'bg-raised'
                }`}
              >
                <button
                  className="min-w-0 flex-1 truncate text-left"
                  onClick={() => setSelectedPathId(selectedPathId === p.id ? null : p.id)}
                  aria-label={t('maps.path.select', { label: t(`maps.pathStyle.${p.style}`) })}
                >
                  {t(p.points.length === 1 ? 'maps.path.points.one' : 'maps.path.points.other', { label: t(`maps.pathStyle.${p.style}`), count: p.points.length })}
                </button>
                <button
                  className="shrink-0 rounded px-1 text-danger hover:underline"
                  onClick={() => void deletePath(p)}
                  aria-label={t('maps.path.delete', { label: t(`maps.pathStyle.${p.style}`) })}
                >
                  {t('common.delete')}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    )}
    </>
  )
}
