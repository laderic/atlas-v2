import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  filterChangelogHighlights,
  isChangelogHighlightHeading,
  parseChangelog,
} from '@atlas/core/services/changelog'

/**
 * 0.6.15 — na seção Novidades vão só as novidades: pedido do laderic
 * testando a 0.6.14 ("tire essas partes de limitações e testes, só as
 * novidades"). O `CHANGELOG.md` continua completo no GitHub; o filtro
 * é só na exibição dentro do app.
 */

const SAMPLE = `# Changelog — Atlas (recomeço)

Preâmbulo que não aparece.

## 0.6.15 — Exemplo (2026-12-11)

### Alterado

- A tela Novidades mostra só as novidades.

### Limitações

- Bastidor que não vai para a tela.

### Testes

- Nem isto.

## 0.6.14 — Outra (2026-12-11)

Resumo de abertura da versão antiga.

### Novo

- Coisa nova.

### Não mudou

- Nada mudou aqui.

### Corrigido (empacotamento)

- Correção com variante no título.

### Pendências conhecidas (não são bugs — são as próximas fases)

- Fica para depois.

### Pendências (não coube nesta versão)

- Também fica.

### Pendente (para o usuário decidir)

- Idem.

### Confirmado (já existia, testado de novo)

- Já existia.

## 0.6.13 — Só bastidor (2026-12-11)

### Testes

- Só testes nesta entrada.
`

describe('0.6.15 — Novidades só com as novidades', () => {
  it('títulos de novidade aparecem, inclusive variantes com parêntese', () => {
    for (const heading of [
      'Novo',
      'Adicionado',
      'Corrigido',
      'Corrigido (empacotamento)',
      'Corrigido (na verificação do app empacotado)',
      'Corrigido (após a primeira build Windows da 0.2.0)',
      'Alterado',
      'Confirmado (já existia, testado de novo)',
    ]) {
      expect(isChangelogHighlightHeading(heading), heading).toBe(true)
    }
  })

  it('títulos de bastidor somem da tela', () => {
    for (const heading of [
      'Testes',
      'Limitações',
      'Pendências conhecidas (não são bugs — são as próximas fases)',
      'Pendências (não coube nesta versão)',
      'Pendente (para o usuário decidir)',
      'Não mudou',
      'Notas internas',
    ]) {
      expect(isChangelogHighlightHeading(heading), heading).toBe(false)
    }
  })

  it('filtra os blocos de cada versão, mantendo o resumo de abertura', () => {
    const entries = filterChangelogHighlights(parseChangelog(SAMPLE))
    expect(entries.map((e) => e.version)).toEqual(['0.6.15', '0.6.14', '0.6.13'])

    const texts = entries.map((e) => e.blocks.map((b) => b.text))
    expect(texts[0]).toEqual(['Alterado', 'A tela Novidades mostra só as novidades.'])
    expect(texts[1]).toEqual([
      'Resumo de abertura da versão antiga.',
      'Novo',
      'Coisa nova.',
      'Corrigido (empacotamento)',
      'Correção com variante no título.',
      'Confirmado (já existia, testado de novo)',
      'Já existia.',
    ])
  })

  it('versão só com subseções escondidas fica na lista, só com o título', () => {
    const entries = filterChangelogHighlights(parseChangelog(SAMPLE))
    const onlyBackstage = entries[2]
    expect(onlyBackstage.version).toBe('0.6.13')
    expect(onlyBackstage.title).toBe('Só bastidor')
    expect(onlyBackstage.blocks).toEqual([])
  })

  it('não mexe nas entradas originais (o CHANGELOG segue completo)', () => {
    const original = parseChangelog(SAMPLE)
    const before = original.map((e) => e.blocks.length)
    filterChangelogHighlights(original)
    expect(original.map((e) => e.blocks.length)).toEqual(before)
    const allHeadings = original.flatMap((e) =>
      e.blocks.filter((b) => b.kind === 'heading').map((b) => b.text),
    )
    expect(allHeadings).toContain('Limitações')
    expect(allHeadings).toContain('Testes')
  })

  it('no CHANGELOG de verdade, nenhuma versão mostra Testes ou Limitações', () => {
    const here = dirname(fileURLToPath(import.meta.url))
    const markdown = readFileSync(join(here, '..', '..', '..', '..', 'CHANGELOG.md'), 'utf8')
    const entries = filterChangelogHighlights(parseChangelog(markdown))
    expect(entries.length).toBeGreaterThanOrEqual(30)
    for (const entry of entries) {
      for (const block of entry.blocks) {
        if (block.kind !== 'heading') continue
        expect(isChangelogHighlightHeading(block.text), `${entry.version}: ${block.text}`).toBe(true)
      }
    }
    // E as novidades continuam lá: a 0.6.14 mantém o "Novo" dela.
    const v0614 = entries.find((e) => e.version === '0.6.14')
    expect(v0614?.blocks.some((b) => b.kind === 'heading' && b.text === 'Novo')).toBe(true)
    expect(v0614?.blocks.some((b) => b.text.includes('pausa a música que está tocando'))).toBe(true)
  })
})
