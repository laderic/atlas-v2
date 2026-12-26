import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { translate } from '@atlas/core/locales'

/**
 * 0.6.53 — Tags e Documentos compactos (pedido do laderic vendo o
 * print das Tags: "elas pegam muito espaço ficando vazio"; escolheu
 * as opções 2 e 3 das imagens de exemplo e pediu o mesmo para a aba
 * dos documentos): como nos Cards, as duas telas têm opções de
 * visualização — Grade de cartõezinhos e Lista enxuta — com a
 * escolha lembrada. Sem migração (preferência no localStorage, como
 * as outras visões).
 */

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')

function readSource(...parts: string[]): string {
  return readFileSync(join(ROOT, ...parts), 'utf8').replace(/\r\n/g, '\n')
}

describe('0.6.53 — Tags em Grade/Lista compactas', () => {
  it('grade de cartõezinhos e lista em duas colunas, sem o blocozão', () => {
    const tags = readSource('apps/desktop/src/renderer/src/components/TagsView.tsx')
    // Grade: cartões baixos em colunas, com Ver cards dentro.
    expect(tags).toContain('minmax(230px,1fr)')
    expect(tags).not.toContain('aspect-square')
    // Lista: linhas fininhas em duas colunas (uma em tela estreita).
    expect(tags).toContain('xl:grid-cols-2')
    expect(tags).not.toContain('flex flex-col gap-3')
    // Ver cards não seleciona a tag junto; clicar seleciona e o
    // painel de cima mostra/edita a descrição.
    expect(tags).toContain('e.stopPropagation()')
    expect(tags).toContain('descriptionEditor(selectedInfo.tag)')
    // A escolha continua lembrada na mesma chave de sempre.
    expect(tags).toContain("localStorage.getItem('atlas-tags-view')")
    expect(tags).toContain("localStorage.setItem('atlas-tags-view', next)")
  })
})

describe('0.6.53 — Documentos em Grade/Lista', () => {
  it('alternância Lista/Grade lembrada, miniatura na grade e ações nos dois modos', () => {
    const docs = readSource('apps/desktop/src/renderer/src/components/DocumentsView.tsx')
    expect(docs).toContain("localStorage.getItem('atlas-documents-view')")
    expect(docs).toContain("localStorage.setItem('atlas-documents-view', next)")
    expect(docs).toContain("t('documents.viewModeAria')")
    expect(docs).toContain("mode === 'grid'")
    // Grade com miniatura da imagem; lista fininha.
    expect(docs).toContain('minmax(220px,1fr)')
    expect(docs).toContain('object-cover')
    expect(docs).toContain('gap-1.5')
    // As ações de sempre (consultar, renomear, apagar) vêm do mesmo
    // bloco nos dois modos, e o modo jogador continua sem escrever.
    expect(docs.match(/\{actions\(doc\)\}/g)).toHaveLength(2)
    expect(docs).toContain('!readOnly')
    expect(docs).toContain('renameForm(doc)')
  })

  it('textos pt/en das visões e do tutorial (Tags e Documentos)', () => {
    expect(translate('pt-BR', 'documents.list')).toBe('Lista')
    expect(translate('pt-BR', 'documents.grid')).toBe('Grade')
    expect(translate('en', 'documents.list')).toBe('List')
    expect(translate('en', 'documents.grid')).toBe('Grid')
    expect(translate('pt-BR', 'tags.list')).toBe('Lista')
    expect(translate('pt-BR', 'tags.grid')).toBe('Grade')
    expect(translate('pt-BR', 'tutorial.step.20.text')).toContain('Lista (linhas fininhas) ou em Grade')
    expect(translate('en', 'tutorial.step.20.text')).toContain('List (thin rows) or a Grid')
    expect(translate('pt-BR', 'tutorial.step.24.text')).toContain('Grade (cartõezinhos em colunas) ou em Lista')
    expect(translate('en', 'tutorial.step.24.text')).toContain('Grid (little cards in columns) or a List')
  })

  it('versão raiz 0.6.53', () => {
    const pkg = JSON.parse(readSource('package.json'))
    const lock = JSON.parse(readSource('package-lock.json'))
    expect(pkg.version).toBe('0.6.53')
    expect(lock.version).toBe('0.6.53')
    expect(lock.packages[''].version).toBe('0.6.53')
  })
})
