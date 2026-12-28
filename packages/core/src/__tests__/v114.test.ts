import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { translate } from '@atlas/core/locales'

/** 1.0.17 — Fase 3, item 25: gesto escondido ganha botão visível. */
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const readSource = (...parts: string[]) => readFileSync(join(ROOT, ...parts), 'utf8').replace(/\r\n/g, '\n')
const COMPONENTS = 'apps/desktop/src/renderer/src/components'

describe('1.0.17 — botões para os gestos escondidos', () => {
  it('textos nos dois idiomas', () => {
    expect(translate('pt-BR', 'common.moveTo')).toBe('Mover para…')
    expect(translate('en', 'common.moveTo')).toBe('Move to…')
    expect(translate('pt-BR', 'maps.stamps.selectMany')).toContain('Selecionar vários')
    expect(translate('pt-BR', 'board.nodeBigger')).toContain('Aumentar')
  })

  it('Colunas: mover card sem arrastar', () => {
    const views = readSource(COMPONENTS, 'CardViews.tsx')
    expect(views).toContain('data-card-move-to')
    expect(views).toContain("t('common.moveTo')")
  })

  it('Mapas: selecionar vários carimbos sem Shift', () => {
    // 1.0.20 (item 33): a paleta de carimbos mora em components/maps/.
    const maps = readSource(COMPONENTS, 'MapsView.tsx') + readSource(COMPONENTS, 'maps/MapsToolPanels.tsx')
    expect(maps).toContain('data-stamp-select-many')
    expect(maps).toContain('stampMultiSelect')
    expect(maps).toContain('data-stamp-select-many')
  })

  it('Quadro: tamanho do item por botão, sem arrastar a borda', () => {
    const board = readSource(COMPONENTS, 'BoardView.tsx')
    expect(board).toContain('data-board-node-bigger')
    expect(board).toContain('data-board-node-smaller')
    expect(board).toContain('resizeNodeBy')
  })

  it('versão raiz 1.0.17', () => {
    const pkg = JSON.parse(readSource('package.json')) as { version: string }
    const lock = JSON.parse(readSource('package-lock.json')) as { version: string; packages: Record<string, { version: string }> }
    expect(pkg.version).toBe('1.0.36')
    expect(lock.version).toBe('1.0.36')
    expect(lock.packages[''].version).toBe('1.0.36')
    expect(readSource('CHANGELOG.md')).toContain('## 1.0.17')
    expect(readSource('README.md')).toContain('Versão atual: **1.0.36**')
  })
})
