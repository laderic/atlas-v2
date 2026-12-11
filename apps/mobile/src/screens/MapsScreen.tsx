import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  getMap,
  getOrCreateTerrainGrid,
  listCards,
  listMapPaths,
  listMapPins,
  listMaps,
  listMapStamps,
  type TerrainGrid,
} from '@atlas/core'
import { useApp } from '../lib/appContext'
import { getWorldById, mediaFilePath } from '../lib/queries'
import { fitBounds, screenToWorld } from '../lib/viewport'
import { usePanZoom } from '../lib/usePanZoom'
import { renderDrawnMap } from '../lib/drawnMap'
import { mediaDataUrl } from '../db/atlasDb'
import { Cover } from '../components/ui'

/**
 * Mapas no celular (0.7.3) — só VER, decisão do laderic: nada de
 * desenhar/editar mapa no mobile. Lista de mapas do mundo e o mapa em
 * tela cheia com pinça para zoom, arrastar para mover e pins tocáveis
 * (capa do card dentro do pin, como no PC) que abrem o card ligado.
 * Mapa desenhado no PC aparece com o mesmo desenho (pergaminho,
 * terreno, caminhos e carimbos) renderizado aqui.
 */

export function MapsScreen({ worldId }: { worldId: string }) {
  const { db, t, navigate, rev } = useApp()
  const world = useMemo(() => getWorldById(db, worldId), [db, worldId, rev])
  const maps = useMemo(() => listMaps(db, worldId), [db, worldId, rev])
  const pinCounts = useMemo(() => {
    const counts = new Map<string, number>()
    for (const map of maps) counts.set(map.id, listMapPins(db, map.id).length)
    return counts
  }, [db, maps, rev])

  return (
    <div className="screen">
      <header className="app-header">
        <div>
          <h1 className="app-title">{t('mobile.maps.title')}</h1>
          {world ? <p className="app-subtitle">{world.name}</p> : null}
        </div>
        <button
          type="button"
          className="icon-btn"
          aria-label={t('common.back')}
          onClick={() => navigate({ name: 'world', worldId })}
        >
          ←
        </button>
      </header>

      {maps.length === 0 ? (
        <p className="empty-note">{t('mobile.maps.empty')}</p>
      ) : (
        <div className="card-list">
          {maps.map((map) => (
            <button
              key={map.id}
              type="button"
              className="card-row"
              onClick={() => navigate({ name: 'map', worldId, mapId: map.id })}
            >
              {map.kind === 'image' && map.backgroundMediaId ? (
                <Cover db={db} mediaId={map.backgroundMediaId} title={map.name} variant="thumb" />
              ) : (
                <span className="thumb thumb--map" aria-hidden="true">
                  ✦
                </span>
              )}
              <span className="card-row-main">
                <span className="card-row-title">{map.name}</span>
                <span className="card-row-sub">
                  {t(map.kind === 'drawn' ? 'mobile.maps.drawn' : 'mobile.maps.image')}
                  {' · '}
                  {t(
                    (pinCounts.get(map.id) ?? 0) === 1
                      ? 'mobile.maps.pinsCount.one'
                      : 'mobile.maps.pinsCount.other',
                    { count: pinCounts.get(map.id) ?? 0 },
                  )}
                </span>
              </span>
              <span className="card-row-chevron" aria-hidden="true">
                ›
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export function MapScreen({ worldId, mapId }: { worldId: string; mapId: string }) {
  const { db, t, navigate, rev, persist } = useApp()
  const map = useMemo(() => getMap(db, mapId), [db, mapId, rev])
  const pins = useMemo(() => listMapPins(db, mapId), [db, mapId, rev])
  const cards = useMemo(() => listCards(db, worldId), [db, worldId, rev])
  const cardById = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards])
  const [backgroundUrl, setBackgroundUrl] = useState<string | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [pinCovers, setPinCovers] = useState<Map<string, string>>(new Map())
  const containerRef = useRef<HTMLDivElement>(null)
  const [viewSize, setViewSize] = useState<{ width: number; height: number } | null>(null)
  const fittedRef = useRef(false)

  // Fundo do mapa: imagem importada ou desenho renderizado.
  useEffect(() => {
    if (!map) return
    let alive = true
    setLoadFailed(false)
    const load = async (): Promise<string | null> => {
      if (map.kind === 'image') {
        const path = mediaFilePath(db, map.backgroundMediaId)
        return path ? mediaDataUrl(path) : null
      }
      let grid: TerrainGrid | null = null
      try {
        grid = getOrCreateTerrainGrid(db, map.id)
        // A primeira abertura pode migrar traços antigos para a grade
        // (escreve no banco, igual ao PC): agenda a gravação.
        persist()
      } catch {
        grid = null
      }
      return renderDrawnMap(map, grid, listMapPaths(db, map.id), listMapStamps(db, map.id))
    }
    load()
      .then((url) => {
        if (alive) setBackgroundUrl(url)
      })
      .catch(() => {
        if (alive) setLoadFailed(true)
      })
    return () => {
      alive = false
    }
    // rev fora daqui de propósito: o fundo não muda no celular (só ver),
    // e re-renderizar o desenho a cada mudança pesaria sem necessidade.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, map?.id, map?.kind, map?.backgroundMediaId, map?.width, map?.height])

  // Capas dos pins (capa do card dentro do círculo, como no PC).
  useEffect(() => {
    let alive = true
    const wanted = pins
      .map((pin) => cardById.get(pin.cardId))
      .filter((card) => card?.coverMediaId)
    void Promise.all(
      wanted.map(async (card) => {
        const path = mediaFilePath(db, card!.coverMediaId)
        const url = path ? await mediaDataUrl(path) : null
        return [card!.id, url] as const
      }),
    ).then((entries) => {
      if (!alive) return
      const next = new Map<string, string>()
      for (const [id, url] of entries) if (url) next.set(id, url)
      setPinCovers(next)
    })
    return () => {
      alive = false
    }
  }, [db, pins, cardById])

  const { transform, transformRef, setTransform, handlers } = usePanZoom({
    minScale: 0.05,
    maxScale: 6,
    onTap: (screen) => {
      if (!map) return
      const world = screenToWorld(transformRef.current, screen)
      const scale = transformRef.current.scale
      let best: { cardId: string; distPx: number } | null = null
      for (const pin of pins) {
        const dx = (pin.x * map.width - world.x) * scale
        const dy = (pin.y * map.height - world.y) * scale
        const distPx = Math.hypot(dx, dy)
        if (distPx <= 34 && (!best || distPx < best.distPx)) {
          best = { cardId: pin.cardId, distPx }
        }
      }
      if (best) navigate({ name: 'card', worldId, cardId: best.cardId })
    },
  })

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const measure = () => {
      const rect = el.getBoundingClientRect()
      if (rect.width > 0 && rect.height > 0) {
        setViewSize({ width: rect.width, height: rect.height })
      }
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const fitAll = useCallback(() => {
    if (!viewSize || !map) return
    setTransform(
      fitBounds(
        { minX: 0, minY: 0, maxX: map.width, maxY: map.height },
        viewSize.width,
        viewSize.height,
        12,
        6,
      ),
    )
  }, [map, setTransform, viewSize])

  useEffect(() => {
    if (viewSize && map && !fittedRef.current) {
      fittedRef.current = true
      fitAll()
    }
  }, [viewSize, map, fitAll])

  if (!map) {
    return (
      <div className="screen">
        <p className="empty-note">{t('mobile.maps.empty')}</p>
        <button
          type="button"
          className="btn btn--soft"
          onClick={() => navigate({ name: 'maps', worldId })}
        >
          {t('common.back')}
        </button>
      </div>
    )
  }

  // Pin e rótulo com tamanho de tela constante (não crescem com o zoom).
  const pinSize = 38 / transform.scale
  const labelSize = 13 / transform.scale

  return (
    <div className="canvas-screen">
      <div className="canvas-bar">
        <button
          type="button"
          className="icon-btn"
          aria-label={t('common.back')}
          onClick={() => navigate({ name: 'maps', worldId })}
        >
          ←
        </button>
        <h1 className="canvas-title">{map.name}</h1>
        <button
          type="button"
          className="icon-btn"
          aria-label={t('mobile.board.fit')}
          onClick={fitAll}
        >
          ⌖
        </button>
      </div>

      <div ref={containerRef} className="canvas-viewport canvas-viewport--map" {...handlers}>
        <div
          className="canvas-world"
          style={{
            transform: `translate(${transform.tx}px, ${transform.ty}px) scale(${transform.scale})`,
          }}
        >
          <div
            className="map-surface"
            style={{ width: map.width, height: map.height }}
          >
            {backgroundUrl ? (
              <img className="map-background" src={backgroundUrl} alt="" draggable={false} />
            ) : null}
          </div>
          {pins.map((pin) => {
            const card = cardById.get(pin.cardId)
            const cover = card ? pinCovers.get(card.id) : undefined
            return (
              <span
                key={pin.id}
                className="map-pin"
                style={{
                  left: pin.x * map.width,
                  top: pin.y * map.height,
                  width: pinSize,
                  height: pinSize,
                  borderWidth: 2 / transform.scale,
                }}
                role="button"
                aria-label={card ? t('mobile.board.openCard', { name: card.title }) : undefined}
              >
                {cover ? (
                  <img src={cover} alt="" draggable={false} />
                ) : (
                  <span className="map-pin-initial" style={{ fontSize: pinSize * 0.45 }}>
                    {card?.title.trim().charAt(0).toUpperCase() ?? '?'}
                  </span>
                )}
                {card ? (
                  <span
                    className="map-pin-label"
                    style={{ fontSize: labelSize, left: `calc(100% + ${6 / transform.scale}px)` }}
                  >
                    {card.title}
                  </span>
                ) : null}
              </span>
            )
          })}
        </div>
        {loadFailed ? <p className="canvas-empty">{t('mobile.map.loadError')}</p> : null}
        {!loadFailed && pins.length === 0 ? (
          <p className="canvas-empty canvas-empty--bottom">{t('mobile.map.noPins')}</p>
        ) : null}
      </div>
      <p className="canvas-hint">{t('mobile.map.hint')}</p>
    </div>
  )
}
