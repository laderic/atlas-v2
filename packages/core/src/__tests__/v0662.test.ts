import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { autoLinkSignature, buildAutoLinkIndex, segmentAutoLinks } from '../services/autoLink'

/**
 * 0.6.62 — item 14 da análise: digitar não reconstrói o índice de
 * ligação automática do mundo inteiro. A assinatura só olha id,
 * título e apelidos; texto/propriedade mudando a cada tecla não
 * muda a assinatura, nome/apelido mudando muda.
 */

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')

function readSource(...parts: string[]): string {
  return readFileSync(join(ROOT, ...parts), 'utf8').replace(/\r\n/g, '\n')
}

describe('0.6.62 — índice de ligação não reconstrói ao digitar', () => {
  it('assinatura ignora o resto do card (texto, status…)', () => {
    const before = [{ id: 'a', title: 'Ana', aliases: ['Aninha'], content: 'texto um', status: 'canon' }]
    const afterTyping = [{ id: 'a', title: 'Ana', aliases: ['Aninha'], content: 'texto um digitado a mais', status: 'rascunho' }]
    expect(autoLinkSignature(afterTyping)).toBe(autoLinkSignature(before))
  })

  it('assinatura muda com título, apelido, card novo ou removido', () => {
    const base = [{ id: 'a', title: 'Ana', aliases: ['Aninha'] }]
    expect(autoLinkSignature([{ id: 'a', title: 'Ana Maria', aliases: ['Aninha'] }])).not.toBe(autoLinkSignature(base))
    expect(autoLinkSignature([{ id: 'a', title: 'Ana', aliases: ['Ninha'] }])).not.toBe(autoLinkSignature(base))
    expect(autoLinkSignature([...base, { id: 'b', title: 'Bruno' }])).not.toBe(autoLinkSignature(base))
    expect(autoLinkSignature([])).not.toBe(autoLinkSignature(base))
    expect(autoLinkSignature([{ id: 'b', title: 'Ana', aliases: ['Aninha'] }])).not.toBe(autoLinkSignature(base))
  })

  it('índice reusado continua ligando igual', () => {
    const cards = [
      { id: 'a', title: 'Ana', aliases: ['Aninha'] },
      { id: 'b', title: 'Bruno' },
    ]
    const index = buildAutoLinkIndex(cards)
    const links = segmentAutoLinks('Aninha chegou com Bruno.', index).filter((s) => s.kind === 'autolink')
    expect(links.map((s) => (s.kind === 'autolink' ? s.cardId : ''))).toEqual(['a', 'b'])
  })

  it('renderer memoiza pela assinatura, não pela lista', () => {
    const store = readSource('apps', 'desktop', 'src', 'renderer', 'src', 'store', 'autoLink.ts')
    expect(store).toContain('autoLinkSignature(cards)')
    expect(store).toContain('[enabled, signature]')
    expect(store).not.toContain('[enabled, cards]')
  })

  it('versão raiz 1.0.14', () => {
    const pkg = JSON.parse(readSource('package.json')) as { version: string }
    const lock = JSON.parse(readSource('package-lock.json')) as {
      version: string
      packages: Record<string, { version: string }>
    }
    expect(pkg.version).toBe('1.0.14')
    expect(lock.version).toBe('1.0.14')
    expect(lock.packages[''].version).toBe('1.0.14')
  })
})
