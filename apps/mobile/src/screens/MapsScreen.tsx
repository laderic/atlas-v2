import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  addMapPin,
  createMap,
  getMap,
  getOrCreateTerrainGrid,
  listCards,
  listMapPaths,
  listMapPins,
  listMaps,
  listMapStamps,
  moveMapPin,
  removeMap,
  removeMapPin,
  searchCards,
  updateMap,
  type MapPin,
  type MediaItem,
  type TerrainGrid,
  type WorldMap,
} from '@atlas/core'
import { errorMessage, useApp } from '../lib/appContext'
import { getWorldById, mediaFilePath } from '../lib/queries'
import { fitBounds, screenToWorld, type ViewPoint } from '../lib/viewport'
import { usePanZoom } from '../lib/usePanZoom'
import { renderDrawnMap } from '../lib/drawnMap'
import { mediaDataUrl } from '../db/atlasDb'
import { ImagePickerSheet, MediaThumb } from '../components/ImagePicker'
import { Cover, Sheet, SheetAction } from '../components/ui'

/**
 * Mapas no celular (0.7.3 ver; 0.7.5 nascer aqui): o mobile funciona
 * sozinho, então mapa de imagem nasce no celular — criar a partir de
 * uma imagem da galeria/câmera/biblioteca, renomear, apagar e
 * colocar/mover/tirar pins ligados a cards, com modo "Colocar pin"
 * claro para o toque não brigar com arrastar/pinça (gestos da 0.7.4).
 * Mapa desenhado (editor de pergaminho) continua nascendo no PC nesta
 * fase, mas aparece aqui com o mesmo desenho e aceita pins igual.
 */

/** Tamanho natural de uma imagem da biblioteca (proporção do mapa). */
async function mediaNaturalSize(media: MediaItem): Promise<{ width: number; height: number } | null> {
  const url = await mediaDataUrl(media.filePath)
  if (!url) return null
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () =>
      resolve(img.naturalWidth > 0 ? { width: img.naturalWidth, height: img.naturalHeight } : null)
    img.onerror = () => resolve(null)
    img.src = url
  })
}

export function MapsScreen({ worldId }: { worldId: string }) {
  const { db, t, locale, navigate, rev, changed, showToast } = useApp()
  const world = useMemo(() => getWorldById(db, worldId), [db, worldId, rev])
  const maps = useMemo(() => listMaps(db, worldId), [db, worldId, rev])
  const pinCounts = useMemo(() => {
    const counts = new Map<string, number>()
    for (const map of maps) counts.set(map.id, listMapPins(db, map.id).length)
    return counts
  }, [db, maps, rev])

  const [createOpen, setCreateOpen] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [newName, setNewName] = useState('')
  const [newMedia, setNewMedia] = useState<MediaItem | null>(null)
  const [newSize, setNewSize] = useState<{ width: number; height: number } | null>(null)
  const [menuMap, setMenuMap] = useState<WorldMap | null>(null)
  const [renameName, setRenameName] = useState('')
  const [confirmDelete, setConfirmDelete] = useState<WorldMap | null>(null)

  const doCreate = async () => {
    const name = newName.trim()
    if (!name || !newMedia) return
    try {
      const size = newSize ?? (await mediaNaturalSize(newMedia)) ?? { width: 1600, height: 1200 }
      const map = createMap(db, {
        worldId,
        name,
        kind: 'image',
        backgroundMediaId: newMedia.id,
        width: size.width,
        height: size.height,
      })
      setCreateOpen(false)
      setNewName('')
      setNewMedia(null)
      setNewSize(null)
      changed()
      showToast(t('mobile.maps.created'))
      navigate({ name: 'map', worldId, mapId: map.id })
    } catch (err) {
      showToast(errorMessage(locale, err))
    }
  }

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
            <div key={map.id} className="card-row board-row">
              <button
                type="button"
                className="board-row-main"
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
              <button
                type="button"
                className="icon-btn icon-btn--ghost"
                aria-label={t('mobile.nav.more')}
                onClick={() => {
                  setMenuMap(map)
                  setRenameName(map.name)
                }}
              >
                ⋯
              </button>
            </div>
          ))}
        </div>
      )}

      <button
        type="button"
        className="fab"
        aria-label={t('mobile.maps.newMap')}
        onClick={() => setCreateOpen(true)}
      >
        +
      </button>

      {createOpen ? (
        <Sheet title={t('mobile.maps.newMap')} onClose={() => setCreateOpen(false)}>
          <label className="field">
            <span className="field-label">{t('mobile.maps.mapName')}</span>
            <input
              className="text-input"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder={t('mobile.maps.mapNamePlaceholder')}
              autoFocus
              enterKeyHint="next"
            />
          </label>
          <span className="field-label">{t('mobile.maps.chooseImage')}</span>
          {newMedia ? (
            <div className="sheet-image sheet-image--tall">
              <MediaThumb media={newMedia} className="media-preview-img" />
            </div>
          ) : null}
          <div className="btn-stack">
            <button type="button" className="btn btn--soft" onClick={() => setPickerOpen(true)}>
              🖼 {newMedia ? newMedia.name : t('mobile.maps.chooseImage')}
            </button>
            <button
              type="button"
              className="btn"
              disabled={!newName.trim() || !newMedia}
              onClick={() => void doCreate()}
            >
              {t('mobile.maps.create')}
            </button>
          </div>
        </Sheet>
      ) : null}

      {pickerOpen ? (
        <ImagePickerSheet
          worldId={worldId}
          title={t('mobile.maps.chooseImage')}
          currentMediaId={newMedia?.id}
          onClose={() => setPickerOpen(false)}
          onPick={(media, imported) => {
            setNewMedia(media)
            setNewSize(
              imported?.width && imported.height
                ? { width: imported.width, height: imported.height }
                : null,
            )
            if (!newName.trim()) {
              setNewName(media.name.replace(/\.[^.]+$/, ''))
            }
            setPickerOpen(false)
          }}
        />
      ) : null}

      {menuMap ? (
        <Sheet title={menuMap.name} onClose={() => setMenuMap(null)}>
          <label className="field">
            <span className="field-label">{t('mobile.maps.rename')}</span>
            <input
              className="text-input"
              value={renameName}
              onChange={(e) => setRenameName(e.target.value)}
              enterKeyHint="done"
            />
          </label>
          <div className="btn-stack">
            <button
              type="button"
              className="btn"
              disabled={!renameName.trim() || renameName.trim() === menuMap.name}
              onClick={() => {
                try {
                  updateMap(db, menuMap.id, { name: renameName.trim() })
                  setMenuMap(null)
                  changed()
                } catch (err) {
                  showToast(errorMessage(locale, err))
                }
              }}
            >
              {t('common.save')}
            </button>
            <button
              type="button"
              className="btn btn--danger-soft"
              onClick={() => {
                setConfirmDelete(menuMap)
                setMenuMap(null)
              }}
            >
              {t('common.delete')}
            </button>
          </div>
        </Sheet>
      ) : null}

      {confirmDelete ? (
        <Sheet
          title={t('mobile.maps.deleteTitle', { name: confirmDelete.name })}
          onClose={() => setConfirmDelete(null)}
        >
          <p className="sheet-text">{t('mobile.maps.deleteMessage')}</p>
          <div className="btn-stack">
            <button
              type="button"
              className="btn btn--danger"
              onClick={() => {
                removeMap(db, confirmDelete.id)
                setConfirmDelete(null)
                changed()
              }}
            >
              {t('common.delete')}
            </button>
            <button type="button" className="btn btn--soft" onClick={() => setConfirmDelete(null)}>
              {t('common.cancel')}
            </button>
          </div>
        </Sheet>
      ) : null}
    </div>
  )
}

export function MapScreen({ worldId, mapId }: { worldId: string; mapId: string }) {
  const { db, t, locale, navigate, rev, changed, persist, showToast } = useApp()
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

  // Colocar pin (0.7.5): modo claro na tela — com ele ligado, o toque
  // curto no mapa marca o lugar e abre a escolha do card; arrastar e
  // pinça continuam movendo a vista, nunca colocam pin sem querer.
  const [placing, setPlacing] = useState(false)
  const placingRef = useRef(false)
  placingRef.current = placing
  const [pendingPoint, setPendingPoint] = useState<{ x: number; y: number } | null>(null)
  const [cardQuery, setCardQuery] = useState('')
  const [menuPin, setMenuPin] = useState<MapPin | null>(null)
  const [confirmRemovePin, setConfirmRemovePin] = useState<MapPin | null>(null)
  const [mapMenuOpen, setMapMenuOpen] = useState(false)
  const [renameName, setRenameName] = useState('')
  const [confirmDeleteMap, setConfirmDeleteMap] = useState(false)

  // Arrastar um pin: prévia em px do mundo, salva ao soltar (0.7.4).
  const [pinDrag, setPinDragState] = useState<{ pinId: string; dx: number; dy: number } | null>(null)
  const pinDragRef = useRef<{ pinId: string; dx: number; dy: number } | null>(null)
  const setPinDrag = (next: { pinId: string; dx: number; dy: number } | null) => {
    pinDragRef.current = next
    setPinDragState(next)
  }
  const dragPinRef = useRef<MapPin | null>(null)

  // Fundo do mapa: imagem ou desenho renderizado.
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

  const pinAt = useCallback(
    (screen: ViewPoint, transform: { scale: number; tx: number; ty: number }): MapPin | null => {
      if (!map) return null
      const world = screenToWorld(transform, screen)
      let best: { pin: MapPin; distPx: number } | null = null
      for (const pin of pins) {
        const dx = (pin.x * map.width - world.x) * transform.scale
        const dy = (pin.y * map.height - world.y) * transform.scale
        const distPx = Math.hypot(dx, dy)
        if (distPx <= 34 && (!best || distPx < best.distPx)) best = { pin, distPx }
      }
      return best?.pin ?? null
    },
    [map, pins],
  )

  const { transform, transformRef, setTransform, handlers } = usePanZoom({
    minScale: 0.05,
    maxScale: 6,
    onDragStart: (screen, target) => {
      // No modo colocar pin, o dedo sempre move a vista: pin só nasce
      // do toque curto, nunca de um arrasto que começou num pin.
      if (placingRef.current) return false
      const el = (target as HTMLElement | null)?.closest?.('[data-pin-id]')
      const pinId = el?.getAttribute('data-pin-id')
      const pin = pinId ? pins.find((p) => p.id === pinId) : pinAt(screen, transformRef.current)
      dragPinRef.current = pin ?? null
      return Boolean(pin)
    },
    onDragMove: (delta) => {
      const pin = dragPinRef.current
      if (pin) setPinDrag({ pinId: pin.id, dx: delta.x, dy: delta.y })
    },
    onDragEnd: (moved) => {
      const pin = dragPinRef.current
      const current = pinDragRef.current
      dragPinRef.current = null
      setPinDrag(null)
      if (!pin || !map) return
      if (!moved) {
        navigate({ name: 'card', worldId, cardId: pin.cardId })
        return
      }
      if (current && current.pinId === pin.id) {
        const x = Math.min(1, Math.max(0, pin.x + current.dx / map.width))
        const y = Math.min(1, Math.max(0, pin.y + current.dy / map.height))
        try {
          moveMapPin(db, pin.id, x, y)
          changed()
          const card = cardById.get(pin.cardId)
          if (card) showToast(t('mobile.map.pinMoved', { name: card.title }))
        } catch (err) {
          showToast(errorMessage(locale, err))
        }
      }
    },
    onDragCancel: () => {
      dragPinRef.current = null
      setPinDrag(null)
    },
    onLongPress: () => {
      const pin = dragPinRef.current
      if (pin) setMenuPin(pin)
    },
    onTap: (screen) => {
      if (!map) return
      if (placingRef.current) {
        const world = screenToWorld(transformRef.current, screen)
        const x = world.x / map.width
        const y = world.y / map.height
        if (x < 0 || x > 1 || y < 0 || y > 1) return
        setPendingPoint({ x, y })
        setCardQuery('')
        return
      }
      const pin = pinAt(screen, transformRef.current)
      if (pin) navigate({ name: 'card', worldId, cardId: pin.cardId })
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

  const pinSize = 38 / transform.scale
  const labelSize = 13 / transform.scale
  const pinPosition = (pin: MapPin): ViewPoint =>
    pinDrag && pinDrag.pinId === pin.id
      ? { x: pin.x * map.width + pinDrag.dx, y: pin.y * map.height + pinDrag.dy }
      : { x: pin.x * map.width, y: pin.y * map.height }

  const chooseCandidates = cardQuery.trim()
    ? searchCards(db, worldId, cardQuery).slice(0, 60)
    : cards.slice(0, 60)
  const menuCard = menuPin ? cardById.get(menuPin.cardId) : undefined

  const placePinOn = (cardId: string, title: string) => {
    if (!pendingPoint) return
    try {
      addMapPin(db, { mapId: map.id, cardId, x: pendingPoint.x, y: pendingPoint.y })
      setPendingPoint(null)
      setPlacing(false)
      changed()
      showToast(t('mobile.map.pinPlaced', { name: title }))
    } catch (err) {
      showToast(errorMessage(locale, err))
    }
  }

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
          className={`chip chip--small${placing ? ' chip--active' : ''}`}
          aria-pressed={placing}
          onClick={() => setPlacing(!placing)}
        >
          📍 {placing ? t('mobile.map.placingPin') : t('mobile.map.placePin')}
        </button>
        <button
          type="button"
          className="icon-btn"
          aria-label={t('mobile.board.fit')}
          onClick={fitAll}
        >
          ⌖
        </button>
        <button
          type="button"
          className="icon-btn"
          aria-label={t('mobile.nav.more')}
          onClick={() => {
            setRenameName(map.name)
            setMapMenuOpen(true)
          }}
        >
          ⋯
        </button>
      </div>

      <div ref={containerRef} className="canvas-viewport canvas-viewport--map" {...handlers}>
        <div
          className="canvas-world"
          style={{
            transform: `translate(${transform.tx}px, ${transform.ty}px) scale(${transform.scale})`,
          }}
        >
          <div className="map-surface" style={{ width: map.width, height: map.height }}>
            {backgroundUrl ? (
              <img className="map-background" src={backgroundUrl} alt="" draggable={false} />
            ) : null}
          </div>
          {pendingPoint ? (
            <span
              className="map-pin map-pin--pending"
              style={{
                left: pendingPoint.x * map.width,
                top: pendingPoint.y * map.height,
                width: pinSize,
                height: pinSize,
                borderWidth: 2 / transform.scale,
              }}
              aria-hidden="true"
            >
              <span className="map-pin-initial" style={{ fontSize: pinSize * 0.45 }}>
                📍
              </span>
            </span>
          ) : null}
          {pins.map((pin) => {
            const card = cardById.get(pin.cardId)
            const cover = card ? pinCovers.get(card.id) : undefined
            const pos = pinPosition(pin)
            return (
              <span
                key={pin.id}
                data-pin-id={pin.id}
                className={`map-pin${pinDrag?.pinId === pin.id ? ' map-pin--dragging' : ''}`}
                style={{
                  left: pos.x,
                  top: pos.y,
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
        {!loadFailed && pins.length === 0 && !placing ? (
          <p className="canvas-empty canvas-empty--bottom">{t('mobile.map.noPins')}</p>
        ) : null}
      </div>
      <p className="canvas-hint">{placing ? t('mobile.map.placingHint') : t('mobile.map.hint')}</p>

      {pendingPoint ? (
        <Sheet title={t('mobile.map.chooseCard')} onClose={() => setPendingPoint(null)}>
          <label className="search-box" style={{ marginTop: 0 }}>
            <span aria-hidden="true">⌕</span>
            <input
              value={cardQuery}
              onChange={(e) => setCardQuery(e.target.value)}
              placeholder={t('mobile.map.searchCard')}
              type="search"
              autoFocus
              enterKeyHint="search"
            />
          </label>
          {cards.length === 0 ? (
            <p className="empty-note">{t('mobile.map.noCards')}</p>
          ) : chooseCandidates.length === 0 ? (
            <p className="empty-note">{t('mobile.board.noCardsToAdd')}</p>
          ) : (
            <div className="sheet-card-list">
              {chooseCandidates.map((card) => (
                <button
                  key={card.id}
                  type="button"
                  className="sheet-card-row"
                  onClick={() => placePinOn(card.id, card.title)}
                >
                  <Cover db={db} mediaId={card.coverMediaId} title={card.title} variant="thumb" />
                  <span className="card-row-main">
                    <span className="card-row-title">{card.title}</span>
                    {pins.some((pin) => pin.cardId === card.id) ? (
                      <span className="card-row-sub">{t('mobile.board.alreadyHere')}</span>
                    ) : null}
                  </span>
                </button>
              ))}
            </div>
          )}
        </Sheet>
      ) : null}

      {menuPin ? (
        <Sheet title={menuCard?.title ?? map.name} onClose={() => setMenuPin(null)}>
          {menuCard ? (
            <SheetAction
              icon="▤"
              label={t('mobile.map.openCard', { name: menuCard.title })}
              onClick={() => {
                setMenuPin(null)
                navigate({ name: 'card', worldId, cardId: menuCard.id })
              }}
            />
          ) : null}
          <SheetAction
            icon="🗑"
            label={t('mobile.map.removePin')}
            hint={t('mobile.map.removePinMessage')}
            danger
            onClick={() => setConfirmRemovePin(menuPin)}
          />
        </Sheet>
      ) : null}

      {confirmRemovePin ? (
        <Sheet title={t('mobile.map.removePin')} onClose={() => setConfirmRemovePin(null)}>
          <p className="sheet-text">{t('mobile.map.removePinMessage')}</p>
          <div className="btn-stack">
            <button
              type="button"
              className="btn btn--danger"
              onClick={() => {
                removeMapPin(db, confirmRemovePin.id)
                setConfirmRemovePin(null)
                setMenuPin(null)
                changed()
              }}
            >
              {t('mobile.map.removePin')}
            </button>
            <button
              type="button"
              className="btn btn--soft"
              onClick={() => setConfirmRemovePin(null)}
            >
              {t('common.cancel')}
            </button>
          </div>
        </Sheet>
      ) : null}

      {mapMenuOpen ? (
        <Sheet title={map.name} onClose={() => setMapMenuOpen(false)}>
          <label className="field">
            <span className="field-label">{t('mobile.maps.rename')}</span>
            <input
              className="text-input"
              value={renameName}
              onChange={(e) => setRenameName(e.target.value)}
              enterKeyHint="done"
            />
          </label>
          <div className="btn-stack">
            <button
              type="button"
              className="btn"
              disabled={!renameName.trim() || renameName.trim() === map.name}
              onClick={() => {
                try {
                  updateMap(db, map.id, { name: renameName.trim() })
                  setMapMenuOpen(false)
                  changed()
                } catch (err) {
                  showToast(errorMessage(locale, err))
                }
              }}
            >
              {t('common.save')}
            </button>
            <button
              type="button"
              className="btn btn--danger-soft"
              onClick={() => {
                setMapMenuOpen(false)
                setConfirmDeleteMap(true)
              }}
            >
              {t('common.delete')}
            </button>
          </div>
        </Sheet>
      ) : null}

      {confirmDeleteMap ? (
        <Sheet
          title={t('mobile.maps.deleteTitle', { name: map.name })}
          onClose={() => setConfirmDeleteMap(false)}
        >
          <p className="sheet-text">{t('mobile.maps.deleteMessage')}</p>
          <div className="btn-stack">
            <button
              type="button"
              className="btn btn--danger"
              onClick={() => {
                removeMap(db, map.id)
                setConfirmDeleteMap(false)
                changed()
                navigate({ name: 'maps', worldId })
              }}
            >
              {t('common.delete')}
            </button>
            <button
              type="button"
              className="btn btn--soft"
              onClick={() => setConfirmDeleteMap(false)}
            >
              {t('common.cancel')}
            </button>
          </div>
        </Sheet>
      ) : null}
    </div>
  )
}
