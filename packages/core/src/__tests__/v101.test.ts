import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { translate } from '@atlas/core/locales'

/**
 * 1.0.1 — criar card em todas as visões (uso real do laderic: "nos
 * cards apenas na parte de lista tem a opção de criar card, tem que
 * ter para todas"). O botão "+ Card" saiu de dentro da Lista e foi
 * para o topo da seção Cards, ao lado das abas Lista | Tabela |
 * Colunas | Galeria — mesmo lugar de destaque nas quatro visões,
 * criando e abrindo o editor igual. Tags e Documentos foram
 * conferidos: a ação principal já aparece nas duas visões deles
 * (Ver cards nas Tags; Adicionar no topo dos Documentos).
 */

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')

function readSource(...parts: string[]): string {
  return readFileSync(join(ROOT, ...parts), 'utf8').replace(/\r\n/g, '\n')
}

const COMPONENTS = 'apps/desktop/src/renderer/src/components'

describe('1.0.1 — botão + Card em todas as visões dos Cards', () => {
  it('o botão mora no topo da seção, ao lado das abas de visão', () => {
    const views = readSource(COMPONENTS, 'CardViews.tsx')
    expect(views).toContain("import { CreateCardButton } from './CreateCardButton'")
    expect(views).toContain('<CreateCardButton />')
    // O botão fica fora do corpo das visões (vale para Lista também):
    // aparece antes de escolher entre Lista e as outras visões.
    expect(views.indexOf('<CreateCardButton />')).toBeLessThan(views.indexOf("effective === 'lista'"))
  })

  it('criar abre a grade de tipos, cria e abre o editor; jogador não cria', () => {
    const button = readSource(COMPONENTS, 'CreateCardButton.tsx')
    expect(button).toContain('data-create-card')
    expect(button).toContain('<TypePicker')
    expect(button).toContain('createCard({')
    expect(button).toContain('selectCard(card.id)')
    // Modo jogador: o botão nem aparece.
    expect(button).toContain('if (readOnly) return null')
  })

  it('a Lista não repete o botão dentro da seção, mas mantém fora dela', () => {
    const list = readSource(COMPONENTS, 'CardList.tsx')
    expect(list).toContain('hideCreateButton')
    expect(list).toContain('{!hideCreateButton && <CreateCardButton')
    const app = readSource('apps/desktop/src/renderer/src/App.tsx')
    expect(app).toContain('<CardsSection selectedTag={selectedTag} openTagsSignal={openTagsSignal}>{cardsSplit(true)}</CardsSection>')
    expect(app).toContain('cardsSplit(false)')
    expect(app).toContain('<CardList hideCreateButton={inCardsSection} />')
  })

  it('Tags e Documentos: ação principal nas duas visões, sem o mesmo problema', () => {
    const tags = readSource(COMPONENTS, 'TagsView.tsx')
    // Ver cards existe na lista e na grade (e no painel da tag).
    expect(tags.match(/tags\.viewCards/g)?.length).toBeGreaterThanOrEqual(2)
    const docs = readSource(COMPONENTS, 'DocumentsView.tsx')
    // Adicionar fica no cabeçalho, antes da alternância Lista/Grade.
    expect(docs.indexOf("t('documents.add')")).toBeLessThan(docs.indexOf("t('documents.viewModeAria')"))
    expect(docs).toContain('!readOnly')
  })

  it('tutorial conta o botão no topo, em pt e en', () => {
    expect(translate('pt-BR', 'tutorial.step.3.text')).toContain('botão + Card fica no topo da seção')
    expect(translate('en', 'tutorial.step.3.text')).toContain('+ Card button sits at the top of the section')
  })

  it('versão raiz 1.0.17', () => {
    const pkg = JSON.parse(readSource('package.json')) as { version: string }
    const lock = JSON.parse(readSource('package-lock.json')) as {
      version: string
      packages: Record<string, { version: string }>
    }
    expect(pkg.version).toBe('1.0.36')
    expect(lock.version).toBe('1.0.36')
    expect(lock.packages[''].version).toBe('1.0.36')
    expect(readSource('CHANGELOG.md')).toContain('## 1.0.1')
    expect(readSource('README.md')).toContain('Versão atual: **1.0.36**')
  })
})
