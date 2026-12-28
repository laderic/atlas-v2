import type { Dispatch, SetStateAction } from 'react'
import type { MapScale, MapScaleUnit, WorldMap } from '@atlas/core'
import { formatDistance, formatTravelTime, mapScaleUnitLabel, measureDistance, travelTimes } from '@atlas/core/browser'
import type { Locale } from '@atlas/core/locales'
import type { useT } from '../../store/locale'
import type { ScaleDraft } from './mapsTypes'

type Point = { x: number; y: number }

/**
 * Painel de tamanho do mapa, régua e tempo de viagem (0.6.47),
 * extraído da tela de Mapas na 1.0.20 (Fase 5, item 33) sem mudar
 * comportamento nem textos.
 */
export function MapScalePanel({
  t,
  locale,
  readOnly,
  activeMap,
  effectiveScale,
  scaleDraft,
  setScaleDraft,
  commitScaleDraft,
  changeScaleUnit,
  measureMode,
  measurePoints,
  setMeasurePoints,
  calibrateKnown,
  setCalibrateKnown,
  toggleRuler,
  toggleCalibrate,
  applyCalibration,
}: {
  t: ReturnType<typeof useT>
  locale: Locale
  readOnly: boolean
  activeMap: WorldMap
  effectiveScale: MapScale | null
  scaleDraft: ScaleDraft
  setScaleDraft: Dispatch<SetStateAction<ScaleDraft>>
  commitScaleDraft: () => void
  changeScaleUnit: (unit: MapScaleUnit) => void
  measureMode: 'ruler' | 'calibrate' | null
  measurePoints: Point[]
  setMeasurePoints: Dispatch<SetStateAction<Point[]>>
  calibrateKnown: string
  setCalibrateKnown: Dispatch<SetStateAction<string>>
  toggleRuler: () => void
  toggleCalibrate: () => void
  applyCalibration: () => void
}) {
  return (
    <>
    {/* Tamanho do mapa, régua e tempo de viagem (0.6.47) */}
    {effectiveScale && (() => {
      const aspect = activeMap.height / activeMap.width
      const distance = measureDistance(measurePoints, effectiveScale, aspect)
      const times = travelTimes(distance, effectiveScale)
      const unitLabel = mapScaleUnitLabel(effectiveScale, locale)
      const numberField = (
        label: string,
        value: string,
        onChange: (v: string) => void,
        dataAttr: string,
      ) => (
        <label className="flex items-center gap-1.5">
          {label}
          <input
            type="number"
            min={0}
            step="any"
            className="w-20 rounded bg-raised px-2 py-1.5 outline-none disabled:opacity-60"
            value={value}
            disabled={readOnly}
            aria-label={label}
            {...{ [dataAttr]: true }}
            onChange={(e) => onChange(e.target.value)}
            onBlur={commitScaleDraft}
            onKeyDown={(e) => {
              if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
            }}
          />
        </label>
      )
      return (
        <div data-map-scale-panel className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-panel px-3 py-2 text-sm">
          <span className="font-medium">{t('maps.scale.title')}</span>
          {numberField(t('maps.scale.width'), scaleDraft.width, (v) => setScaleDraft({ ...scaleDraft, width: v }), 'data-scale-width')}
          <select
            className="rounded bg-raised px-2 py-1.5 outline-none disabled:opacity-60"
            value={effectiveScale.unit}
            disabled={readOnly}
            aria-label={t('maps.scale.unit')}
            data-scale-unit
            onChange={(e) => changeScaleUnit(e.target.value as MapScaleUnit)}
          >
            <option value="km">{t('maps.scale.unit.km')}</option>
            <option value="leagues">{t('maps.scale.unit.leagues')}</option>
            <option value="miles">{t('maps.scale.unit.miles')}</option>
            <option value="custom">{t('maps.scale.unit.custom')}</option>
          </select>
          {effectiveScale.unit === 'custom' && (
            <input
              className="w-44 rounded bg-raised px-2 py-1.5 outline-none disabled:opacity-60"
              value={scaleDraft.unitName}
              disabled={readOnly}
              placeholder={t('maps.scale.unitNamePlaceholder')}
              aria-label={t('maps.scale.unitName')}
              data-scale-unit-name
              onChange={(e) => setScaleDraft({ ...scaleDraft, unitName: e.target.value })}
              onBlur={commitScaleDraft}
              onKeyDown={(e) => {
                if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
              }}
            />
          )}
          <span className="mx-1 h-5 w-px bg-line" aria-hidden />
          <button
            className={`rounded px-3 py-1.5 ${measureMode === 'ruler' ? 'bg-accent text-accent-ink' : 'bg-raised hover:text-accent'}`}
            aria-pressed={measureMode === 'ruler'}
            data-scale-ruler
            onClick={toggleRuler}
          >
            {t('maps.scale.ruler')}
          </button>
          {!readOnly && (
            <button
              className={`rounded px-3 py-1.5 ${measureMode === 'calibrate' ? 'bg-accent text-accent-ink' : 'bg-raised hover:text-accent'}`}
              aria-pressed={measureMode === 'calibrate'}
              data-scale-calibrate
              onClick={toggleCalibrate}
            >
              {t('maps.scale.calibrate')}
            </button>
          )}
          <button
            className="rounded bg-raised px-3 py-1.5 disabled:opacity-50"
            disabled={measurePoints.length === 0}
            data-scale-clear
            onClick={() => setMeasurePoints([])}
          >
            {t('maps.scale.clear')}
          </button>
          {measureMode === 'calibrate' && measurePoints.length === 2 && (
            <span className="flex items-center gap-1.5">
              <label className="flex items-center gap-1.5">
                {t('maps.scale.calibrateKnown')}
                <input
                  type="number"
                  min={0}
                  step="any"
                  className="w-20 rounded bg-raised px-2 py-1.5 outline-none"
                  value={calibrateKnown}
                  aria-label={t('maps.scale.calibrateKnown')}
                  data-scale-calibrate-known
                  onChange={(e) => setCalibrateKnown(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') applyCalibration()
                  }}
                />
                {unitLabel}
              </label>
              <button
                className="rounded bg-accent px-3 py-1.5 text-accent-ink disabled:opacity-50"
                disabled={!(Number(calibrateKnown.replace(',', '.')) > 0)}
                data-scale-calibrate-apply
                onClick={applyCalibration}
              >
                {t('maps.scale.calibrateApply')}
              </button>
            </span>
          )}
          <span className="w-full text-xs text-muted">
            {measureMode === 'calibrate'
              ? t('maps.scale.calibrateHint')
              : measureMode === 'ruler'
                ? t('maps.scale.rulerHint')
                : readOnly
                  ? t('maps.scale.readOnlyHint')
                  : t('maps.scale.widthHint')}
          </span>
          <span className="flex w-full flex-wrap items-center gap-x-4 gap-y-1">
            <span className="font-medium">{t('maps.scale.travel')}</span>
            {numberField(t('maps.scale.walk'), scaleDraft.walk, (v) => setScaleDraft({ ...scaleDraft, walk: v }), 'data-scale-walk')}
            {numberField(t('maps.scale.horse'), scaleDraft.horse, (v) => setScaleDraft({ ...scaleDraft, horse: v }), 'data-scale-horse')}
            {numberField(t('maps.scale.boatCart'), scaleDraft.boat, (v) => setScaleDraft({ ...scaleDraft, boat: v }), 'data-scale-boat')}
            <span className="text-xs text-muted">{t('maps.scale.speedHint', { unit: unitLabel })}</span>
          </span>
          {measurePoints.length >= 2 && (
            <span className="flex w-full flex-wrap items-center gap-x-4 gap-y-1" data-measure-result>
              <span className="font-medium">
                {t('maps.scale.distance')}:{' '}
                <span data-measure-distance>{formatDistance(distance, effectiveScale, locale)}</span>
              </span>
              <span>
                {t('maps.scale.walk')}: <span data-travel-walk>{formatTravelTime(times.walkDays, locale)}</span>
              </span>
              <span>
                {t('maps.scale.horse')}: <span data-travel-horse>{formatTravelTime(times.horseDays, locale)}</span>
              </span>
              <span>
                {t('maps.scale.boatCart')}: <span data-travel-boat>{formatTravelTime(times.boatCartDays, locale)}</span>
              </span>
            </span>
          )}
        </div>
      )
    })()}
    </>
  )
}
