import Database from 'better-sqlite3'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { initializeDatabase } from '@atlas/core/db/initialize'
import { LATEST_VERSION, currentVersion, ensure0647 } from '@atlas/core/db/migrations'
import { translate } from '@atlas/core/locales'
import {
  calibrateMapWidth,
  convertMapScaleUnit,
  formatDistance,
  formatTravelTime,
  mapScaleUnitLabel,
  measureDistance,
  niceScaleBar,
  normalizeMapScale,
  travelTimes,
} from '@atlas/core/services/mapScale'
import { createMap, getMapScale, saveMapScale } from '@atlas/core/services/maps'
import { createWorld } from '@atlas/core/services/store'
import {
  BACKUP_TABLES,
  buildPlayerWorldManifest,
  buildWorldManifest,
  importWorldManifest,
  readTables,
} from '@atlas/core/services/worldTransfer'

/**
 * 0.6.47 — mapa com escala customizável, régua e tempo de viagem
 * (pedido do laderic: "a régua deixe para poder customizar o tamanho
 * do mapa para assim a régua mudar também"). O usuário define quanto
 * a largura inteira do mapa mede (km, léguas, milhas ou unidade
 * própria), calibra por um trecho conhecido, mede rotas com vários
 * trechos e vê o tempo a pé/a cavalo/de barco-carroça com velocidades
 * editáveis. Migração v29 + ensure0647 idempotente; save/backup e a
 * cópia do jogador levam a escala; save antigo importa com o padrão.
 */

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')

function openTestDb() {
  const db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  initializeDatabase(db)
  return db
}

const ASPECT = 1200 / 1600 // mapa desenhado padrão 1600×1200

describe('0.6.47 — cálculo de distância e tempo', () => {
  it('distância sai do tamanho customizado: metade da largura de um mapa de 800 km mede 400 km', () => {
    const scale = normalizeMapScale('m', { widthValue: 800, unit: 'km' })
    expect(measureDistance([{ x: 0, y: 0.5 }, { x: 0.5, y: 0.5 }], scale, ASPECT)).toBeCloseTo(400)
    // Altura pela proporção: descer o mapa inteiro mede 600 (800 × 0,75).
    expect(measureDistance([{ x: 0.5, y: 0 }, { x: 0.5, y: 1 }], scale, ASPECT)).toBeCloseTo(600)
    // Diagonal 3-4-5 na fração da largura.
    expect(measureDistance([{ x: 0, y: 0 }, { x: 0.3, y: 0.4 / ASPECT }], scale, ASPECT)).toBeCloseTo(400)
  })

  it('customizar o tamanho muda a medida na hora: 800 → 400 corta a distância pela metade', () => {
    const points = [{ x: 0.1, y: 0.2 }, { x: 0.6, y: 0.2 }]
    const before = measureDistance(points, normalizeMapScale('m', { widthValue: 800 }), ASPECT)
    const after = measureDistance(points, normalizeMapScale('m', { widthValue: 400 }), ASPECT)
    expect(before).toBeCloseTo(400)
    expect(after).toBeCloseTo(before / 2)
  })

  it('rota com vários trechos soma os pedaços', () => {
    const scale = normalizeMapScale('m', { widthValue: 1000 })
    const route = [{ x: 0, y: 0 }, { x: 0.3, y: 0 }, { x: 0.3, y: 0.4 }] // 300 + 300 (0,4×0,75×1000)
    expect(measureDistance(route, scale, ASPECT)).toBeCloseTo(600)
    expect(measureDistance([{ x: 0.5, y: 0.5 }], scale, ASPECT)).toBe(0)
  })

  it('tempo de viagem pelas velocidades editáveis (unidade/dia)', () => {
    const scale = normalizeMapScale('m', { widthValue: 800, walkPerDay: 30, horsePerDay: 60, boatCartPerDay: 40 })
    const times = travelTimes(300, scale)
    expect(times.walkDays).toBeCloseTo(10)
    expect(times.horseDays).toBeCloseTo(5)
    expect(times.boatCartDays).toBeCloseTo(7.5)
    // Mudar a velocidade recalcula.
    expect(travelTimes(300, { ...scale, walkPerDay: 15 }).walkDays).toBeCloseTo(20)
  })

  it('formatos pt/en de distância e tempo', () => {
    const km = normalizeMapScale('m', { unit: 'km' })
    expect(formatDistance(400, km, 'pt-BR')).toBe('400 km')
    expect(formatDistance(12.5, normalizeMapScale('m', { unit: 'leagues' }), 'pt-BR')).toBe('12,5 léguas')
    expect(formatDistance(12.5, normalizeMapScale('m', { unit: 'leagues' }), 'en')).toBe('12.5 leagues')
    expect(formatDistance(40, normalizeMapScale('m', { unit: 'custom', unitName: 'passos de gigante' }), 'pt-BR')).toBe(
      '40 passos de gigante',
    )
    expect(formatTravelTime(10, 'pt-BR')).toBe('10 dias')
    expect(formatTravelTime(1, 'pt-BR')).toBe('1 dia')
    expect(formatTravelTime(7.5, 'pt-BR')).toBe('7 dias e 12 h')
    expect(formatTravelTime(7.5, 'en')).toBe('7 days 12 h')
    expect(formatTravelTime(0.5, 'pt-BR')).toBe('12 h')
    expect(formatTravelTime(1 / 48, 'pt-BR')).toBe('30 min')
    expect(formatTravelTime(0, 'en')).toBe('0 min')
  })

  it('barra de escala escolhe segmento redondo e muda com zoom e tamanho', () => {
    // Mapa de 800 km ocupando 1600 px: 50 km = 100 px.
    expect(niceScaleBar(800, 1600)).toEqual({ value: 50, px: 100 })
    // Zoom dobrado: o mesmo segmento ocupa o dobro, então escolhe metade.
    expect(niceScaleBar(800, 3200).value).toBe(20)
    // Mapa customizado menor (400 km): segmento menor na mesma tela.
    expect(niceScaleBar(400, 1600).value).toBe(20)
    expect(niceScaleBar(0, 1600)).toEqual({ value: 0, px: 0 })
  })
})

describe('0.6.47 — unidade, calibração e persistência', () => {
  it('trocar km ↔ milhas/léguas converte mantendo o tamanho de verdade', () => {
    const scale = normalizeMapScale('m', { widthValue: 800, unit: 'km', walkPerDay: 30 })
    const miles = convertMapScaleUnit(scale, 'miles')
    expect(miles.unit).toBe('miles')
    expect(miles.widthValue).toBeCloseTo(497.1, 0)
    expect(miles.walkPerDay).toBeCloseTo(18.64, 1)
    // E volta (quase) ao original.
    expect(convertMapScaleUnit(miles, 'km').widthValue).toBeCloseTo(800, 0)
    const leagues = convertMapScaleUnit(scale, 'leagues')
    expect(leagues.widthValue).toBeCloseTo(144, 0)
  })

  it('unidade própria mantém os números e usa o nome livre', () => {
    const scale = normalizeMapScale('m', { widthValue: 300, unit: 'km' })
    const custom = convertMapScaleUnit({ ...scale, unitName: 'passos de gigante' }, 'custom')
    expect(custom.widthValue).toBe(300)
    expect(mapScaleUnitLabel(custom, 'pt-BR')).toBe('passos de gigante')
    expect(mapScaleUnitLabel(normalizeMapScale('m', { unit: 'custom' }), 'en')).toBe('units')
  })

  it('calibração por trecho conhecido define o tamanho do mapa', () => {
    // Trecho de 1/4 da largura medindo 50 km → mapa de 200 km.
    expect(calibrateMapWidth({ x: 0.1, y: 0.5 }, { x: 0.35, y: 0.5 }, 50, ASPECT)).toBeCloseTo(200)
    // Trecho vertical: metade da altura (0,375 da largura) = 75 → 200.
    expect(calibrateMapWidth({ x: 0.5, y: 0.25 }, { x: 0.5, y: 0.75 }, 75, ASPECT)).toBeCloseTo(200)
    expect(() => calibrateMapWidth({ x: 0.5, y: 0.5 }, { x: 0.5, y: 0.5 }, 50, ASPECT)).toThrow(/map-scale-calibrate-invalid/)
    expect(() => calibrateMapWidth({ x: 0, y: 0 }, { x: 1, y: 0 }, 0, ASPECT)).toThrow(/map-scale-calibrate-invalid/)
  })

  it('salva por mapa e recarrega igual; mapa sem escala usa o padrão', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo' })
    const mapA = createMap(db, { worldId: world.id, name: 'Reino', kind: 'drawn' })
    const mapB = createMap(db, { worldId: world.id, name: 'Cidade', kind: 'drawn' })
    expect(getMapScale(db, mapA.id)).toEqual({
      mapId: mapA.id, widthValue: 1000, unit: 'km', unitName: '', walkPerDay: 30, horsePerDay: 60, boatCartPerDay: 40,
    })
    const saved = saveMapScale(db, {
      mapId: mapA.id, widthValue: 800, unit: 'custom', unitName: 'passos de gigante',
      walkPerDay: 12, horsePerDay: 25, boatCartPerDay: 18,
    })
    expect(getMapScale(db, mapA.id)).toEqual(saved)
    // O outro mapa não muda junto.
    expect(getMapScale(db, mapB.id).widthValue).toBe(1000)
    // Salvar de novo atualiza a mesma linha.
    saveMapScale(db, { ...saved, widthValue: 400 })
    expect(getMapScale(db, mapA.id).widthValue).toBe(400)
    expect((db.prepare(`SELECT COUNT(*) AS n FROM map_scales`).get() as { n: number }).n).toBe(1)
    expect(() => saveMapScale(db, { ...saved, widthValue: 0 })).toThrow(/map-scale-width-invalid/)
    expect(() => saveMapScale(db, { ...saved, walkPerDay: -1 })).toThrow(/map-scale-speed-invalid/)
    expect(() => getMapScale(db, 'nao-existe')).toThrow(/map-not-found/)
  })
})

describe('0.6.47 — migração v29 e banco antigo', () => {
  it('banco novo nasce na v29 com map_scales; ensure é idempotente', () => {
    const db = openTestDb()
    expect(LATEST_VERSION).toBe(33)
    expect(currentVersion(db)).toBe(33)
    ensure0647(db)
    ensure0647(db)
    initializeDatabase(db)
    const tables = (db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table'`).all() as { name: string }[]).map((r) => r.name)
    expect(tables).toContain('map_scales')
  })

  it('banco antigo sem a tabela: padrão na leitura e salvar funciona', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo antigo' })
    const map = createMap(db, { worldId: world.id, name: 'Mapa', kind: 'drawn' })
    db.exec(`DROP TABLE map_scales`)
    expect(getMapScale(db, map.id).widthValue).toBe(1000)
    ensure0647(db)
    saveMapScale(db, { ...getMapScale(db, map.id), widthValue: 800 })
    expect(getMapScale(db, map.id).widthValue).toBe(800)
  })

  it('tabela antiga de mesmo nome sem colunas e com coluna extra NOT NULL: completa/reconstrói sem apagar', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo antigo' })
    const map = createMap(db, { worldId: world.id, name: 'Mapa', kind: 'drawn' })
    // Formato de outra época: só map_id + width_value e uma coluna
    // extra obrigatória sem padrão bloqueando o INSERT novo (0.6.43).
    db.pragma('foreign_keys = OFF')
    db.exec(`DROP TABLE map_scales`)
    db.exec(`CREATE TABLE map_scales (map_id TEXT PRIMARY KEY, width_value REAL, legado TEXT NOT NULL)`)
    db.prepare(`INSERT INTO map_scales (map_id, width_value, legado) VALUES (?, 640, 'x')`).run(map.id)
    db.pragma('foreign_keys = ON')

    ensure0647(db)
    // O tamanho antigo fica e o cadastro novo entra.
    expect(getMapScale(db, map.id).widthValue).toBe(640)
    saveMapScale(db, { ...getMapScale(db, map.id), widthValue: 800, unit: 'miles' })
    expect(getMapScale(db, map.id)).toMatchObject({ widthValue: 800, unit: 'miles' })
    // Abrir de novo não quebra nem duplica.
    initializeDatabase(db)
    expect((db.prepare(`SELECT COUNT(*) AS n FROM map_scales`).get() as { n: number }).n).toBe(1)
  })
})

describe('0.6.47 — save, backup, cópia do jogador e save antigo', () => {
  function worldWithScale() {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo' })
    const map = createMap(db, { worldId: world.id, name: 'Reino', kind: 'drawn' })
    saveMapScale(db, {
      mapId: map.id, widthValue: 300, unit: 'custom', unitName: 'passos de gigante ||segredo||',
      walkPerDay: 12, horsePerDay: 25, boatCartPerDay: 18,
    })
    return { db, world, map }
  }

  it('save do mundo e backup levam tamanho, unidade e velocidades', () => {
    const { db, world, map } = worldWithScale()
    expect(BACKUP_TABLES).toContain('map_scales')
    expect(readTables(db).map_scales).toHaveLength(1)

    const { manifest } = buildWorldManifest(db, world.id)
    expect(manifest.tables.map_scales).toHaveLength(1)
    const db2 = openTestDb()
    importWorldManifest(db2, manifest)
    expect(getMapScale(db2, map.id)).toMatchObject({
      widthValue: 300, unit: 'custom', walkPerDay: 12, horsePerDay: 25, boatCartPerDay: 18,
    })
  })

  it('cópia do jogador leva a escala (não é segredo), sem o trecho secreto do nome', () => {
    const { db, world } = worldWithScale()
    const player = buildPlayerWorldManifest(db, world.id).manifest
    expect(player.tables.map_scales).toHaveLength(1)
    expect(JSON.stringify(player.tables.map_scales)).not.toContain('segredo')
    expect(JSON.stringify(player.tables.map_scales)).toContain('passos de gigante')
  })

  it('save antigo sem map_scales importa com o padrão', () => {
    const { db, world, map } = worldWithScale()
    const { manifest } = buildWorldManifest(db, world.id)
    const oldManifest = structuredClone(manifest)
    delete oldManifest.tables.map_scales
    const db2 = openTestDb()
    expect(() => importWorldManifest(db2, oldManifest)).not.toThrow()
    expect(getMapScale(db2, map.id)).toMatchObject({ widthValue: 1000, unit: 'km', walkPerDay: 30 })
  })
})

describe('0.6.47 — textos pt/en, tutorial e modo jogador', () => {
  it('textos da escala/régua nos dois idiomas e tutorial dos mapas atualizado', () => {
    expect(translate('pt-BR', 'maps.scale.width')).toBe('Tamanho do mapa')
    expect(translate('en', 'maps.scale.width')).toBe('Map size')
    expect(translate('pt-BR', 'maps.scale.ruler')).toBe('Régua')
    expect(translate('en', 'maps.scale.ruler')).toBe('Ruler')
    expect(translate('pt-BR', 'maps.scale.unit.custom')).toContain('unidade própria')
    expect(translate('en', 'maps.scale.unit.custom')).toContain('custom unit')
    expect(translate('pt-BR', 'maps.scale.walk')).toBe('A pé')
    expect(translate('en', 'maps.scale.boatCart')).toBe('Boat/cart')
    expect(translate('pt-BR', 'tutorial.step.6.text')).toContain('Tamanho do mapa e régua')
    expect(translate('en', 'tutorial.step.6.text')).toContain('Map size and ruler')
  })

  it('main recusa salvar escala no modo jogador, mas ler/medida continua', () => {
    const main = readFileSync(join(ROOT, 'apps/desktop/src/main/index.ts'), 'utf8')
    expect(main).toContain('CHANNELS.scaleSave')
    expect(main).toContain('CHANNELS.scaleGet')
    // 1.0.22 (item 35): scaleSave recusado e scaleGet permitido na
    // classificação única do núcleo.
    const ipc = readFileSync(join(ROOT, 'packages/core/src/ipc.ts'), 'utf8')
    expect(ipc).toContain("scaleSave: 'recusado-no-jogador'")
    expect(ipc).toContain("scaleGet: 'permitido-no-jogador'")
    // 1.0.20 (item 33): o painel de escala mora em components/maps/.
    const view =
      readFileSync(join(ROOT, 'apps/desktop/src/renderer/src/components/MapsView.tsx'), 'utf8') +
      readFileSync(join(ROOT, 'apps/desktop/src/renderer/src/components/maps/MapScalePanel.tsx'), 'utf8')
    expect(view).toContain('data-map-scale-panel')
    expect(view).toContain('data-scale-bar')
    expect(view).toContain('data-measure-distance')
  })
})
