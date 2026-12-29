import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { translate } from '@atlas/core/locales'
import { filterCardsForView } from '@atlas/core/services/cardViews'
import type { Card } from '@atlas/core'

/** 1.0.17 — Fase 3, item 10: busca e filtros preservados entre visões. */
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const readSource = (...parts: string[]) => readFileSync(join(ROOT, ...parts), 'utf8').replace(/\r\n/g, '\n')
const COMPONENTS = 'apps/desktop/src/renderer/src/components'

const card = (id: string, folderId: string | null): Card =>
  ({ id, title: id, folderId, typeId: null, status: 'canon', content: { type: 'doc', content: [] }, aliases: [] }) as unknown as Card

describe('1.0.17 — filtros dos Cards em todas as visões', () => {
  it('filtro de pasta entra no filtro das visões', () => {
    const cards = [card('a', 'p1'), card('b', null), card('c', 'p2')]
    expect(filterCardsForView(cards, {}).map((c) => c.id)).toEqual(['a', 'b', 'c'])
    expect(filterCardsForView(cards, { folderId: 'p1' }).map((c) => c.id)).toEqual(['a'])
    expect(filterCardsForView(cards, { folderId: null }).map((c) => c.id)).toEqual(['b'])
  })

  it('Tabela/Colunas/Galeria leem o mesmo estado da Lista', () => {
    const views = readSource(COMPONENTS, 'CardViews.tsx')
    expect(views).toContain('searchQuery: query')
    expect(views).toContain('clearCardFilters')
    expect(views).toContain('data-card-view-folder')
    expect(views).toContain('data-card-view-clear')
    expect(views).not.toContain("const [query, setQuery] = useState('')")
    const store = readSource('apps/desktop/src/renderer/src/store/workspace.ts')
    expect(store).toContain('clearCardFilters')
  })

  it('Lista e Tags mostram a mesma busca e o limpar', () => {
    expect(readSource(COMPONENTS, 'CardList.tsx')).toContain('data-card-list-clear')
    const tags = readSource(COMPONENTS, 'TagsView.tsx')
    expect(tags).toContain('data-tags-search')
    expect(tags).toContain('visibleTags')
    expect(translate('pt-BR', 'cards.view.clearFilters')).toBe('Limpar filtros')
    expect(translate('en', 'cards.view.clearFilters')).toBe('Clear filters')
  })

  it('tutorial diz a regra nos dois idiomas', () => {
    expect(translate('pt-BR', 'tutorial.step.3.text')).toContain('trocar de aba não perde')
    expect(translate('en', 'tutorial.step.3.text')).toContain('switching tabs keeps')
  })

  it('versão raiz 1.0.17', () => {
    const pkg = JSON.parse(readSource('package.json')) as { version: string }
    const lock = JSON.parse(readSource('package-lock.json')) as { version: string; packages: Record<string, { version: string }> }
    expect(pkg.version).toBe('1.0.39')
    expect(lock.version).toBe('1.0.39')
    expect(lock.packages[''].version).toBe('1.0.39')
    expect(readSource('CHANGELOG.md')).toContain('## 1.0.17')
    expect(readSource('README.md')).toContain('Versão atual: **1.0.39**')
  })
})
