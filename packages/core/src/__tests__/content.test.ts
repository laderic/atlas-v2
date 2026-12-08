import { describe, expect, it } from 'vitest'
import {
  addMention,
  docFromText,
  docText,
  extractMentions,
  extractTags,
  findTrigger,
  plainText,
  removeMention,
  replaceRange,
  setBodyText,
  setTags,
} from '@atlas/core/services/content'

const doc = {
  type: 'doc',
  content: [
    { type: 'paragraph', content: [{ type: 'text', text: 'Era uma vez' }] },
    {
      type: 'paragraph',
      content: [
        { type: 'mention', attrs: { id: 'card-1', label: 'Aria' } },
        { type: 'text', text: ' encontrou ' },
        { type: 'mention', attrs: { id: 'card-2', label: 'Bram' } },
      ],
    },
    {
      type: 'paragraph',
      content: [
        { type: 'tagMention', attrs: { label: 'Magia' } },
        { type: 'tagMention', attrs: { label: 'magia' } },
        { type: 'tagMention', attrs: { label: '#Reino' } },
      ],
    },
  ],
}

describe('conteúdo de card (Tiptap JSON)', () => {
  it('extrai menções por id e tags normalizadas sem duplicar', () => {
    expect([...extractMentions(doc)].sort()).toEqual(['card-1', 'card-2'])
    expect(extractTags(doc)).toEqual(['magia', 'reino'])
  })

  it('plainText renderiza menções como @ e tags como #', () => {
    expect(plainText(doc)).toContain('@Aria')
    expect(plainText(doc)).toContain('#magia')
    expect(plainText(doc)).toContain('Era uma vez')
  })

  it('docText edita só o texto; setBodyText preserva menções e tags', () => {
    // O texto entre as menções também é texto digitado — entra no textarea.
    expect(docText(doc)).toBe('Era uma vez\n encontrou ')
    const next = setBodyText(doc, 'Outro começo\nSegunda linha')
    expect(docText(next)).toBe('Outro começo\nSegunda linha')
    expect([...extractMentions(next)].sort()).toEqual(['card-1', 'card-2'])
    expect(extractTags(next)).toEqual(['magia', 'reino'])
  })

  it('setTags substitui as tags e remove o parágrafo quando vazio', () => {
    const tagged = setTags(docFromText('Texto'), ['Aventura', ' aventura ', 'Reino'])
    expect(extractTags(tagged)).toEqual(['aventura', 'reino'])
    const cleared = setTags(tagged, [])
    expect(extractTags(cleared)).toEqual([])
    expect(docText(cleared)).toBe('Texto')
  })

  it('addMention não duplica e removeMention tira sem quebrar o doc', () => {
    const base = docFromText('Olá')
    const withMention = addMention(base, 'card-9', 'Nove')
    expect([...extractMentions(withMention)]).toEqual(['card-9'])
    const again = addMention(withMention, 'card-9', 'Nove')
    expect([...extractMentions(again)]).toEqual(['card-9'])
    const removed = removeMention(withMention, 'card-9')
    expect([...extractMentions(removed)]).toEqual([])
    expect(docText(removed)).toBe('Olá')
  })

  it('doc vazio ou inválido não quebra nada', () => {
    expect(docText(null)).toBe('')
    expect(docText({})).toBe('')
    expect(extractTags(null)).toEqual([])
    expect(extractMentions(undefined)).toEqual(new Set())
  })
})

describe('sugestão ao digitar @ e # (0.2.1)', () => {
  it('detecta @ no início da linha e aceita espaços no nome do card', () => {
    expect(findTrigger('Olá @Aria', 9)).toEqual({ kind: 'mention', query: 'Aria', start: 4, end: 9 })
    expect(findTrigger('@Cristine Mal', 13)).toEqual({ kind: 'mention', query: 'Cristine Mal', start: 0, end: 13 })
    expect(findTrigger('linha1\n@Br', 10)).toEqual({ kind: 'mention', query: 'Br', start: 7, end: 10 })
    expect(findTrigger('@', 1)).toEqual({ kind: 'mention', query: '', start: 0, end: 1 })
  })

  it('detecta # para tag e não dispara com espaço na consulta', () => {
    expect(findTrigger('sobre #mag', 10)).toEqual({ kind: 'tag', query: 'mag', start: 6, end: 10 })
    expect(findTrigger('sobre #magia reino', 17)).toBeNull()
    expect(findTrigger('#', 1)).toEqual({ kind: 'tag', query: '', start: 0, end: 1 })
  })

  it('não dispara no meio de palavra nem em e-mail', () => {
    expect(findTrigger('contato@aria.com', 10)).toBeNull()
    expect(findTrigger('palavra#tag', 11)).toBeNull()
    expect(findTrigger('sem gatilho', 11)).toBeNull()
  })

  it('o último gatilho da linha vence e replaceRange tira o texto digitado', () => {
    const trigger = findTrigger('falo de @Aria e #mag', 20)!
    expect(trigger.kind).toBe('tag')
    expect(trigger.query).toBe('mag')
    expect(replaceRange('falo de @Aria e #mag', trigger.start, trigger.end, '')).toBe('falo de @Aria e ')
    expect(replaceRange('Olá @Aria', 4, 9, '')).toBe('Olá ')
  })
})
