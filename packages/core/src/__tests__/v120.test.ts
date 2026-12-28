import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const read = (rel: string) => readFileSync(join(root, rel), 'utf8').replace(/\r\n/g, '\n')
const lines = (rel: string) => read(rel).split('\n').length
const COMPONENTS = 'apps/desktop/src/renderer/src/components'

describe('1.0.20 — Fase 5 item 33: telas gigantes quebradas em partes menores', () => {
  it('Mapas saiu de um arquivo só: partes em components/maps/', () => {
    for (const file of [
      'mapsTypes.ts',
      'MapPathShape.tsx',
      'MapsToolPanels.tsx',
      'MapScalePanel.tsx',
      'useMapScale.ts',
      'useMapRegionEdit.ts',
      'useMapPinsStamps.ts',
      'mapExport.ts',
    ]) {
      expect(existsSync(join(root, COMPONENTS, 'maps', file)), file).toBe(true)
    }
    // Era 3630 linhas; a tela em si ficou bem menor, sem perder as partes.
    expect(lines(`${COMPONENTS}/MapsView.tsx`)).toBeLessThan(2600)
    const view = read(`${COMPONENTS}/MapsView.tsx`)
    expect(view).toContain("from './maps/useMapScale'")
    expect(view).toContain("from './maps/useMapRegionEdit'")
    expect(view).toContain("from './maps/useMapPinsStamps'")
    expect(view).toContain("from './maps/MapsToolPanels'")
    expect(view).toContain("from './maps/MapScalePanel'")
  })

  it('a superfície de Mapas continua a mesma (atributos e textos nas partes)', () => {
    const panels = read(`${COMPONENTS}/maps/MapsToolPanels.tsx`)
    expect(panels).toContain('data-stamp-thumb')
    expect(panels).toContain('data-stamp-select-many')
    expect(panels).toContain("t('maps.terrain.title')")
    expect(panels).toContain("t('maps.paths.title')")
    const scale = read(`${COMPONENTS}/maps/MapScalePanel.tsx`)
    expect(scale).toContain('data-map-scale-panel')
    expect(scale).toContain('data-scale-ruler')
    expect(scale).toContain('data-measure-distance')
    const pinsStamps = read(`${COMPONENTS}/maps/useMapPinsStamps.ts`)
    expect(pinsStamps).toContain('window.atlas.maps.addPin')
    expect(pinsStamps).toContain('window.atlas.maps.updateStamp')
    const region = read(`${COMPONENTS}/maps/useMapRegionEdit.ts`)
    expect(region).toContain('window.atlas.maps.updateRegion')
  })

  it('Fichas saiu de um arquivo só: partes em components/sheets/', () => {
    for (const file of ['sheetFieldInputs.tsx', 'SimpleSheetEditor.tsx', 'PdfSheetPanel.tsx', 'PrintCharacterSheet.tsx']) {
      expect(existsSync(join(root, COMPONENTS, 'sheets', file)), file).toBe(true)
    }
    // Era 1534 linhas.
    expect(lines(`${COMPONENTS}/CharacterSheetsView.tsx`)).toBeLessThan(600)
    const view = read(`${COMPONENTS}/CharacterSheetsView.tsx`)
    expect(view).toContain("from './sheets/SimpleSheetEditor'")
    expect(view).toContain("from './sheets/PdfSheetPanel'")
    expect(view).toContain("from './sheets/PrintCharacterSheet'")
  })

  it('versão 1.0.20 nos campos do app', () => {
    expect(JSON.parse(read('package.json')).version).toBe('1.0.29')
    const lock = JSON.parse(read('package-lock.json'))
    expect(lock.version).toBe('1.0.29')
    expect(lock.packages[''].version).toBe('1.0.29')
    expect(read('README.md')).toContain('Versão atual: **1.0.29**')
    expect(read('README.md')).toContain('Current version: **1.0.29**')
    expect(read('CHANGELOG.md')).toContain('## 1.0.21')
    expect(existsSync(join(root, 'apps/desktop/package.json'))).toBe(false)
  })
})
