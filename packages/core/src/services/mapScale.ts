/**
 * Escala customizável, régua e tempo de viagem do mapa (0.6.47).
 *
 * Pedido do laderic: "a régua deixe para poder customizar o tamanho do
 * mapa para assim a régua mudar também". Ou seja, nada de escala fixa
 * escondida: o usuário diz quanto a LARGURA inteira do mapa mede
 * (ex.: 800 km, 120 léguas, 300 passos de gigante) e tudo o resto —
 * régua, barra de escala e tempos de viagem — deriva disso na hora.
 *
 * Este arquivo é só cálculo puro (sem banco, sem Node): a tela usa no
 * navegador e os testes conferem direto. A persistência mora em
 * `services/maps.ts` (`getMapScale`/`saveMapScale`, tabela
 * `map_scales`).
 */
import type { Locale } from '../locales'
import type { MapScale, MapScaleUnit } from '../types'

/** Padrão de um mapa que nunca teve o tamanho definido. */
export const DEFAULT_MAP_SCALE: Omit<MapScale, 'mapId'> = {
  widthValue: 1000,
  unit: 'km',
  unitName: '',
  walkPerDay: 30,
  horsePerDay: 60,
  boatCartPerDay: 40,
}

/**
 * Quantos km vale 1 unidade conhecida — só para CONVERTER quando o
 * usuário troca km ↔ léguas ↔ milhas (o mapa continua do mesmo
 * tamanho de verdade, só muda a unidade de leitura). Légua = 5,556 km
 * (a légua métrica; quem usa outra define o tamanho na mão, que é
 * justamente a ideia da escala customizável). Unidade própria não tem
 * conversão: trocar para ela mantém os números e só muda o nome.
 */
const KM_PER_UNIT: Record<Exclude<MapScaleUnit, 'custom'>, number> = {
  km: 1,
  leagues: 5.556,
  miles: 1.609344,
}

export function isMapScaleUnit(value: unknown): value is MapScaleUnit {
  return value === 'km' || value === 'leagues' || value === 'miles' || value === 'custom'
}

function positive(value: unknown, fallback: number, max: number): number {
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? Math.min(n, max) : fallback
}

/**
 * Limpa uma escala vinda da tela, do banco antigo ou de um save:
 * número inválido volta ao padrão em vez de quebrar a régua.
 */
export function normalizeMapScale(mapId: string, input: Partial<MapScale> | null | undefined): MapScale {
  const raw = input ?? {}
  return {
    mapId,
    widthValue: positive(raw.widthValue, DEFAULT_MAP_SCALE.widthValue, 1_000_000_000),
    unit: isMapScaleUnit(raw.unit) ? raw.unit : DEFAULT_MAP_SCALE.unit,
    unitName: typeof raw.unitName === 'string' ? raw.unitName.trim().slice(0, 60) : '',
    walkPerDay: positive(raw.walkPerDay, DEFAULT_MAP_SCALE.walkPerDay, 1_000_000),
    horsePerDay: positive(raw.horsePerDay, DEFAULT_MAP_SCALE.horsePerDay, 1_000_000),
    boatCartPerDay: positive(raw.boatCartPerDay, DEFAULT_MAP_SCALE.boatCartPerDay, 1_000_000),
  }
}

/** Valida para SALVAR: aqui número errado é erro, não padrão silencioso. */
export function assertValidMapScale(scale: MapScale): void {
  if (!Number.isFinite(scale.widthValue) || scale.widthValue <= 0) {
    throw new Error('map-scale-width-invalid: o tamanho do mapa tem que ser maior que zero')
  }
  for (const speed of [scale.walkPerDay, scale.horsePerDay, scale.boatCartPerDay]) {
    if (!Number.isFinite(speed) || speed <= 0) {
      throw new Error('map-scale-speed-invalid: a velocidade tem que ser maior que zero')
    }
  }
  if (!isMapScaleUnit(scale.unit)) throw new Error('map-scale-unit-invalid')
}

/** Nome da unidade para escrever ao lado do número ("km", "léguas", "passos de gigante"). */
export function mapScaleUnitLabel(scale: Pick<MapScale, 'unit' | 'unitName'>, locale: Locale): string {
  if (scale.unit === 'km') return 'km'
  if (scale.unit === 'leagues') return locale === 'en' ? 'leagues' : 'léguas'
  if (scale.unit === 'miles') return locale === 'en' ? 'miles' : 'milhas'
  return scale.unitName.trim() || (locale === 'en' ? 'units' : 'unidades')
}

/**
 * Troca a unidade mantendo o tamanho de verdade do mapa: entre
 * unidades conhecidas, largura e velocidades convertem (800 km viram
 * ≈497 milhas, e a régua continua medindo o mesmo chão). Para/de
 * unidade própria não há conversão conhecida — os números ficam e só
 * o nome muda, para o usuário ajustar na mão.
 */
export function convertMapScaleUnit(scale: MapScale, unit: MapScaleUnit): MapScale {
  if (unit === scale.unit) return { ...scale }
  if (unit === 'custom' || scale.unit === 'custom') return { ...scale, unit }
  const factor = KM_PER_UNIT[scale.unit] / KM_PER_UNIT[unit]
  const round = (n: number) => Math.round(n * 100) / 100
  return {
    ...scale,
    unit,
    widthValue: round(scale.widthValue * factor),
    walkPerDay: round(scale.walkPerDay * factor),
    horsePerDay: round(scale.horsePerDay * factor),
    boatCartPerDay: round(scale.boatCartPerDay * factor),
  }
}

export interface MapPoint {
  x: number
  y: number
}

/**
 * Distância entre dois pontos relativos (0..1) como FRAÇÃO da largura
 * do mapa. A altura entra pela proporção do mapa (`height / width`):
 * um mapa 1600×1200 com 800 km de largura tem 600 km de altura, então
 * descer o mapa inteiro mede 600, não 800.
 */
export function relativeDistance(a: MapPoint, b: MapPoint, aspect: number): number {
  const safeAspect = Number.isFinite(aspect) && aspect > 0 ? aspect : 1
  return Math.hypot(b.x - a.x, (b.y - a.y) * safeAspect)
}

/**
 * Distância de uma rota (2+ pontos somando os trechos) na unidade do
 * mapa: fração da largura × tamanho customizado. Mudou o tamanho,
 * a medida muda junto — é o pedido do laderic.
 */
export function measureDistance(points: MapPoint[], scale: Pick<MapScale, 'widthValue'>, aspect: number): number {
  let total = 0
  for (let i = 1; i < points.length; i++) {
    total += relativeDistance(points[i - 1], points[i], aspect)
  }
  return total * scale.widthValue
}

/**
 * Calibração por trecho conhecido: o usuário marca dois pontos e diz
 * quanto aquele trecho mede; daí sai o tamanho da largura inteira.
 * Ex.: trecho de 1/4 da largura medindo 50 km → mapa de 200 km.
 */
export function calibrateMapWidth(a: MapPoint, b: MapPoint, knownDistance: number, aspect: number): number {
  const fraction = relativeDistance(a, b, aspect)
  if (!(fraction > 0) || !Number.isFinite(knownDistance) || knownDistance <= 0) {
    throw new Error('map-scale-calibrate-invalid: marque dois pontos diferentes e diga quanto o trecho mede')
  }
  return knownDistance / fraction
}

export interface TravelTimes {
  /** Dias de viagem em cada meio (velocidade em unidade/dia). */
  walkDays: number
  horseDays: number
  boatCartDays: number
}

export function travelTimes(distance: number, scale: Pick<MapScale, 'walkPerDay' | 'horsePerDay' | 'boatCartPerDay'>): TravelTimes {
  const days = (perDay: number) => (perDay > 0 && distance > 0 ? distance / perDay : 0)
  return {
    walkDays: days(scale.walkPerDay),
    horseDays: days(scale.horsePerDay),
    boatCartDays: days(scale.boatCartPerDay),
  }
}

function formatNumber(value: number, locale: Locale): string {
  const decimals = value >= 100 ? 0 : value >= 10 ? 1 : 2
  return new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'pt-BR', {
    minimumFractionDigits: 0,
    maximumFractionDigits: decimals,
  }).format(value)
}

/** "320 km", "12,5 léguas", "40 passos de gigante". */
export function formatDistance(distance: number, scale: Pick<MapScale, 'unit' | 'unitName'>, locale: Locale): string {
  return `${formatNumber(Math.max(0, distance), locale)} ${mapScaleUnitLabel(scale, locale)}`
}

/**
 * Tempo de viagem legível a partir dos dias: minutos para trecho
 * curto, horas dentro do dia, "X dias e Y h" para viagem longa.
 */
export function formatTravelTime(days: number, locale: Locale): string {
  const en = locale === 'en'
  if (!(days > 0)) return en ? '0 min' : '0 min'
  const totalMinutes = days * 24 * 60
  if (totalMinutes < 60) {
    const minutes = Math.max(1, Math.round(totalMinutes))
    return `${minutes} min`
  }
  if (days < 1) {
    const hours = Math.round(days * 24 * 10) / 10
    const text = new Intl.NumberFormat(en ? 'en-US' : 'pt-BR', { maximumFractionDigits: 1 }).format(hours)
    return en ? `${text} h` : `${text} h`
  }
  const wholeDays = Math.floor(days)
  const restHours = Math.round((days - wholeDays) * 24)
  const dayWord = en ? (wholeDays === 1 ? 'day' : 'days') : wholeDays === 1 ? 'dia' : 'dias'
  if (restHours === 0) return `${wholeDays} ${dayWord}`
  if (restHours === 24) {
    const bumped = wholeDays + 1
    return `${bumped} ${en ? (bumped === 1 ? 'day' : 'days') : bumped === 1 ? 'dia' : 'dias'}`
  }
  return en ? `${wholeDays} ${dayWord} ${restHours} h` : `${wholeDays} ${dayWord} e ${restHours} h`
}

/**
 * Barra de escala visual: escolhe um segmento "redondo" (1/2/5 ×
 * potência de 10) que ocupe entre ~60 e ~160 px na tela, dado quanto
 * a largura do mapa está ocupando em px (zoom incluído). Muda com o
 * zoom e com o tamanho customizado.
 */
export function niceScaleBar(widthValue: number, mapDisplayWidthPx: number): { value: number; px: number } {
  if (!(widthValue > 0) || !(mapDisplayWidthPx > 0)) return { value: 0, px: 0 }
  const pxPerUnit = mapDisplayWidthPx / widthValue
  const targetUnits = 110 / pxPerUnit
  const magnitude = Math.pow(10, Math.floor(Math.log10(targetUnits)))
  let best = magnitude
  for (const step of [1, 2, 5, 10]) {
    const candidate = step * magnitude
    if (Math.abs(candidate * pxPerUnit - 110) < Math.abs(best * pxPerUnit - 110)) best = candidate
  }
  return { value: best, px: best * pxPerUnit }
}
