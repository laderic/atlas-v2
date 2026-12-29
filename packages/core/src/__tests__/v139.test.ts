import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { findTrigger } from '@atlas/core/services/content'

/**
 * 1.0.39 — depois de escolher o card no @ e apertar Enter, continuar
 * escrevendo reabria a sugestão querendo criar card novo (print do
 * laderic: "Silká, criado pela @A chama ssssss"). A consulta do @ aceita
 * espaços (título com espaços), então ela relia a menção completa mais
 * a frase como se fosse um nome novo. Agora menção conhecida completa
 * seguida de texto comum não é gatilho: o que vem depois é frase.
 */

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const read = (rel: string) => readFileSync(join(root, rel), 'utf8').replace(/\r\n/g, '\n')

describe('1.0.39 — sugestão do @ não reabre depois de aceitar', () => {
  const known = ['A chama', 'A chama forte', 'Torre', 'Chama']

  it('caso do print: menção aceita + continuar escrevendo não reabre', () => {
    const text = 'Silká, criado pela @A chama ssssss'
    expect(findTrigger(text, text.length, known)).toBeNull()
    const short = '@A chama s'
    expect(findTrigger(short, short.length, known)).toBeNull()
    const sentence = '@Torre guarda o vale inteiro'
    expect(findTrigger(sentence, sentence.length, known)).toBeNull()
    // Só o espaço depois do nome completo (aceitou, ou Ctrl+Z voltou
    // até aqui): também não reabre. Sem título mais longo no caminho.
    expect(findTrigger('@Torre ', 7, known)).toBeNull()
  })

  it('apelido completo também não reabre', () => {
    const text = 'criado pela @Chama ontem'
    expect(findTrigger(text, text.length, known)).toBeNull()
  })

  it('digitando o nome, a sugestão continua aberta', () => {
    expect(findTrigger('@A cha', 6, known)).toEqual({
      kind: 'mention',
      query: 'A cha',
      start: 0,
      end: 6,
    })
    // Nome exato ainda pode ser escolhido com Enter/clique/Tab.
    expect(findTrigger('@A chama', 8, known)?.query).toBe('A chama')
    expect(findTrigger('@Tor', 4, known)?.query).toBe('Tor')
    expect(findTrigger('@', 1, known)?.query).toBe('')
  })

  it('título conhecido mais longo ainda sendo digitado mantém aberto', () => {
    expect(findTrigger('@A chama f', 10, known)?.query).toBe('A chama f')
    const done = '@A chama forte s'
    expect(findTrigger(done, done.length, known)).toBeNull()
  })

  it('nome novo com espaços continua podendo criar pelo @', () => {
    // Sem nomes conhecidos (sugestão aberta digitando), nada muda.
    expect(findTrigger('@Novo Nome texto', 16)?.query).toBe('Novo Nome texto')
    // Nome desconhecido também não é fechado pelos conhecidos.
    expect(findTrigger('@Novo Nome texto', 16, known)?.query).toBe('Novo Nome texto')
  })

  it('nova menção ou tag depois da completa abre normalmente', () => {
    const mention = '@A chama e depois @Tor'
    expect(findTrigger(mention, mention.length, known)).toEqual({
      kind: 'mention',
      query: 'Tor',
      start: mention.lastIndexOf('@'),
      end: mention.length,
    })
    const tag = '@A chama #mag'
    expect(findTrigger(tag, tag.length, known)).toEqual({
      kind: 'tag',
      query: 'mag',
      start: tag.lastIndexOf('#'),
      end: tag.length,
    })
  })

  it('tag aceita + continuar escrevendo não reabre', () => {
    const text = '#magia reino inteiro'
    expect(findTrigger(text, text.length, known)).toBeNull()
    expect(findTrigger('#mag', 4, known)?.query).toBe('mag')
  })

  it('card e capítulo passam os nomes conhecidos com a sugestão fechada', () => {
    for (const rel of [
      'apps/desktop/src/renderer/src/components/CardEditor.tsx',
      'apps/desktop/src/renderer/src/components/WritingView.tsx',
    ]) {
      const source = read(rel)
      expect(source).toContain('cards.flatMap((c) => [c.title, ...(c.aliases ?? [])])')
      expect(source).toContain('findTrigger(')
      expect(source).toContain('knownMentions')
      expect(source).toContain('data-trigger-suggestions')
    }
  })

  it('versão 1.0.39 no package e no lock (só campos do app)', () => {
    const pkg = JSON.parse(read('package.json'))
    const lock = JSON.parse(read('package-lock.json'))
    expect(pkg.version).toBe('1.0.41')
    expect(lock.version).toBe('1.0.41')
    expect(lock.packages[''].version).toBe('1.0.41')
  })
})
