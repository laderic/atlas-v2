import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/**
 * 0.6.61 — item 11 da análise: caixinhas do app num jeito só.
 * Confirmação sempre na caixinha do Atlas (nada de window.confirm),
 * cor sempre pelo ColorField, abas sempre pelo Tabs e data de
 * fantasia sempre pelo DateFieldInput (card e Linha do tempo).
 */

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const COMPONENTS = join(ROOT, 'apps', 'desktop', 'src', 'renderer', 'src', 'components')

function readSource(...parts: string[]): string {
  return readFileSync(join(ROOT, ...parts), 'utf8').replace(/\r\n/g, '\n')
}

function component(name: string): string {
  return readFileSync(join(COMPONENTS, name), 'utf8').replace(/\r\n/g, '\n')
}

describe('0.6.61 — caixinhas do app num jeito só', () => {
  it('nenhuma tela usa a confirmação do sistema', () => {
    for (const file of readdirSync(COMPONENTS).filter((f) => f.endsWith('.tsx'))) {
      const src = component(file)
      // O comentário do ConfirmDialog cita o nome antigo; chamada, não.
      expect(src, file).not.toMatch(/window\.(confirm|alert|prompt)\s*\(/)
    }
    const dialog = component('ConfirmDialog.tsx')
    expect(dialog).toContain('export function useConfirm')
    expect(dialog).toContain("e.key === 'Escape'")
    expect(dialog).toContain('data-confirm-dialog')
    for (const file of ['MapsView.tsx', 'BoardView.tsx', 'CardViews.tsx']) {
      expect(component(file), file).toContain('useConfirm()')
    }
  })

  it('cor só pelo ColorField, com amostras e "sem cor" onde havia', () => {
    for (const file of readdirSync(COMPONENTS).filter((f) => f.endsWith('.tsx'))) {
      if (file === 'Fields.tsx') continue
      expect(component(file), file).not.toContain('type="color"')
    }
    expect(component('TimelineView.tsx')).toContain('allowNone')
    expect(component('TimelineView.tsx')).toContain('swatches={EVENT_COLORS}')
    expect(component('SymbolEditorModal.tsx')).toContain('swatches={PALETTE}')
    expect(component('BookDesignView.tsx')).toContain('showHex')
    expect(component('MapsView.tsx')).toContain('onBlur={() => void saveRegionPatch')
  })

  it('abas só pelo Tabs, com os atributos de sempre', () => {
    for (const file of readdirSync(COMPONENTS).filter((f) => f.endsWith('.tsx'))) {
      if (file === 'Fields.tsx') continue
      expect(component(file), file).not.toContain('role="tablist"')
    }
    expect(component('CardViews.tsx')).toContain('dataAttr="data-card-view-tab"')
    expect(component('MesaView.tsx')).toContain('dataAttr="data-mesa-tab"')
    expect(component('SymbolEditorModal.tsx')).toContain('dataAttr="data-symbol-tab"')
    // Revisão ganhou nome para leitor de tela (não tinha).
    expect(component('ReviewView.tsx')).toContain("ariaLabel={t('review.title')}")
  })

  it('data de fantasia só pelo DateFieldInput', () => {
    const timeline = component('TimelineView.tsx')
    expect(timeline.match(/<DateFieldInput/g)).toHaveLength(3)
    expect(timeline).toContain('yearRequired')
    expect(component('CardEditor.tsx')).toContain('<DateFieldInput')
    expect(component('DateFieldInput.tsx')).toContain('yearRequired')
  })

  it('versão raiz 1.0.17', () => {
    const pkg = JSON.parse(readSource('package.json')) as { version: string }
    const lock = JSON.parse(readSource('package-lock.json')) as {
      version: string
      packages: Record<string, { version: string }>
    }
    expect(pkg.version).toBe('1.0.31')
    expect(lock.version).toBe('1.0.31')
    expect(lock.packages[''].version).toBe('1.0.31')
  })
})
