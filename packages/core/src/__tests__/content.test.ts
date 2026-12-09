import { describe, expect, it } from 'vitest'
import {
  addMention,
  docFromText,
  docText,
  extractMentions,
  extractTags,
  findTrigger,
  normalizeContentDoc,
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

  it('docText mostra menções em linha; setBodyText as reconhece de volta', () => {
    // A menção aparece no textarea como @Rótulo, em linha (0.2.2).
    expect(docText(doc)).toBe('Era uma vez\n@Aria encontrou @Bram')
    // Trocar o texto inteiro por outro sem os @rótulos tira as menções —
    // é o comportamento certo: apagar o @ do texto desfaz a menção.
    const next = setBodyText(doc, 'Outro começo\nSegunda linha')
    expect(docText(next)).toBe('Outro começo\nSegunda linha')
    expect([...extractMentions(next)]).toEqual([])
    expect(extractTags(next)).toEqual(['magia', 'reino'])
    // E reescrever o texto mantendo os @rótulos mantém as menções em linha.
    const kept = setBodyText(doc, 'Era uma vez\n@Aria encontrou @Bram!')
    expect([...extractMentions(kept)].sort()).toEqual(['card-1', 'card-2'])
    expect(plainText(kept)).toBe('Era uma vez\n@Aria encontrou @Bram!\n#Magia#magia##Reino\n')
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

describe('menção @ fica no texto ao apertar Enter (0.2.2)', () => {
  // Reproduz o bug do laderic: ele digitava "O @mago dos .", escolhia
  // "@Mago" na sugestão e apertava Enter — e a menção não ficava no texto.
  // O fluxo do editor é: tira o "@mago" digitado, põe "@Mago " no texto e
  // guarda o nó em linha (é o que `insertTriggerMention` faz).
  it('Enter na sugestão deixa "@Mago" visível no texto e com backlink', () => {
    // O cursor estava logo depois de "@mago" (o " dos ." já estava escrito
    // depois dele, como no print do laderic) — o gatilho cobre só "@mago".
    const typed = 'O @mago dos .'
    const cursor = 7
    const trigger = findTrigger(typed, cursor)!
    expect(trigger.kind).toBe('mention')
    expect(trigger.query).toBe('mago')
    // Depois do cursor já há um espaço (" dos ."), então a inserção não
    // põe outro — senão ficariam dois espaços.
    const after = typed[trigger.end]
    const replacement = after === ' ' || after === '\n' ? '@Mago' : '@Mago '
    const text = replaceRange(typed, trigger.start, trigger.end, replacement)
    const next = setBodyText(addMention(docFromText(typed), 'card-mago', 'Mago'), text)
    // O texto que o textarea mostra tem a menção, em linha, uma só vez.
    expect(docText(next)).toBe('O @Mago dos .')
    expect(plainText(next)).toBe('O @Mago dos .\n')
    // E a menção existe de verdade (backlink): o id está no doc.
    expect([...extractMentions(next)]).toEqual(['card-mago'])
    // Ao reabrir o card, continua lá — e digitar mais texto não a perde.
    const edited = setBodyText(next, 'O @Mago dos . E mais texto')
    expect(docText(edited)).toBe('O @Mago dos . E mais texto')
    expect([...extractMentions(edited)]).toEqual(['card-mago'])
  })

  it('apagar o @rótulo do texto desfaz a menção', () => {
    const base = setBodyText(addMention(docFromText('Olá'), 'card-9', 'Nove'), 'Olá @Nove')
    expect(docText(base)).toBe('Olá @Nove')
    const edited = setBodyText(base, 'Olá')
    expect([...extractMentions(edited)]).toEqual([])
  })

  it('rótulo mais longo vence quando um é prefixo do outro', () => {
    const withBoth = setBodyText(
      addMention(addMention(docFromText(''), 'card-1', 'Aria'), 'card-2', 'Ariane'),
      '@Ariane e @Aria',
    )
    expect([...extractMentions(withBoth)].sort()).toEqual(['card-1', 'card-2'])
    expect(docText(withBoth)).toBe('@Ariane e @Aria')
  })
})

describe('tag # fica no texto ao apertar Enter (0.2.2)', () => {
  // Mesmo bug da menção @: ele digitava "#vivo", escolhia a tag na
  // sugestão e apertava Enter — e a tag sumia do texto (ia só para o
  // parágrafo final, que o textarea não mostra). O fluxo do editor é:
  // tira o "#viv" digitado, põe "#vivo " no texto e guarda o nó em linha.
  it('Enter na sugestão deixa "#vivo" visível no texto e na lista de tags', () => {
    const typed = 'Ele é #viv'
    const cursor = 10
    const trigger = findTrigger(typed, cursor)!
    expect(trigger.kind).toBe('tag')
    expect(trigger.query).toBe('viv')
    const after = typed[trigger.end]
    const replacement = after === ' ' || after === '\n' ? '#vivo' : '#vivo '
    const text = replaceRange(typed, trigger.start, trigger.end, replacement)
    const next = setBodyText(docFromText(typed), text, ['vivo'])
    // O texto que o textarea mostra tem a tag, em linha, uma só vez.
    expect(docText(next)).toBe('Ele é #vivo ')
    // E a tag existe de verdade (aparece nos chips): está no doc.
    expect(extractTags(next)).toEqual(['vivo'])
    // Ao reabrir o card, continua lá — e digitar mais texto não a perde.
    const edited = setBodyText(next, 'Ele é #vivo e forte')
    expect(docText(edited)).toBe('Ele é #vivo e forte')
    expect(extractTags(edited)).toEqual(['vivo'])
  })

  it('apagar o #rótulo do texto tira a tag', () => {
    const base = setBodyText(docFromText('Ele é #viv'), 'Ele é #vivo ', ['vivo'])
    expect(extractTags(base)).toEqual(['vivo'])
    const edited = setBodyText(base, 'Ele é forte')
    expect(extractTags(edited)).toEqual([])
    expect(docText(edited)).not.toContain('#vivo')
  })

  it('tag que já estava na área de tags não duplica ao ir para o texto', () => {
    const tagged = setTags(docFromText('Ele é forte'), ['vivo'])
    expect(extractTags(tagged)).toEqual(['vivo'])
    const next = setBodyText(tagged, 'Ele é #vivo e forte', ['vivo'])
    expect(extractTags(next)).toEqual(['vivo'])
    expect(docText(next)).toBe('Ele é #vivo e forte')
    // A tag saiu do parágrafo final (fonte única) — aparece uma só vez.
    expect(plainText(next)).toBe('Ele é #vivo e forte\n')
  })

  it('tirar a tag pelos chips tira ela do texto também', () => {
    const base = setBodyText(docFromText('Ele é #viv'), 'Ele é #vivo ', ['vivo'])
    expect(docText(base)).toContain('#vivo')
    const cleared = setTags(base, [])
    expect(extractTags(cleared)).toEqual([])
    expect(docText(cleared)).not.toContain('#vivo')
  })
})

describe('menções grudadas e duplicadas (0.2.5)', () => {
  // Reproduz o print do laderic no card "Vicente Viscond": as menções
  // estavam grudadas numa linha só no fim do texto, e repetidas.
  const glued = {
    type: 'doc',
    content: [
      { type: 'paragraph', content: [{ type: 'text', text: 'O ' }] },
      {
        type: 'paragraph',
        content: [
          { type: 'mention', attrs: { id: 'mago', label: 'Mago' } },
          { type: 'mention', attrs: { id: 'elkasia', label: 'Elkasia' } },
          { type: 'mention', attrs: { id: 'mago', label: 'Mago' } },
          { type: 'mention', attrs: { id: 'runica', label: 'Magia Runica' } },
          { type: 'mention', attrs: { id: 'runica', label: 'Magia Runica' } },
          { type: 'mention', attrs: { id: 'blanka', label: 'Blanka glavo' } },
        ],
      },
    ],
  }

  it('menções grudadas são separadas por espaço e as repetidas somem', () => {
    // Antes da correção, o texto era "@Mago@Elkasia@Mago@Magia Runica@Magia Runica@Blanka glavo".
    expect(docText(glued)).toBe('O \n@Mago@Elkasia@Mago@Magia Runica@Magia Runica@Blanka glavo')
    const next = normalizeContentDoc(glued)
    expect(docText(next)).toBe('O \n@Mago @Elkasia @Magia Runica @Blanka glavo')
    expect([...extractMentions(next)]).toEqual(['mago', 'elkasia', 'runica', 'blanka'])
    // Idempotente: normalizar de novo não muda nada.
    expect(normalizeContentDoc(next)).toEqual(next)
  })

  it('addMention separa a menção da anterior quando já há uma menção no fim', () => {
    const one = addMention(docFromText('Heróis'), 'mago', 'Mago')
    const two = addMention(one, 'elkasia', 'Elkasia')
    expect(docText(two)).toBe('Heróis @Mago @Elkasia')
  })

  it('menção digitada em minúsculo reconhece o nó e fica em linha, não no fim', () => {
    // O texto era "O @mago dos ." e a menção ia parar grudada no fim: o
    // "@mago" digitado não casava com o nó "Mago" (maiúscula exata), o nó
    // caía, e a menção só voltava pelo botão — anexada no fim.
    const withNode = addMention(docFromText('O @mago dos .'), 'mago', 'Mago')
    const next = setBodyText(withNode, 'O @mago dos .')
    expect(docText(next)).toBe('O @Mago dos .')
    expect([...extractMentions(next)]).toEqual(['mago'])
  })

  it('editar o texto com menções grudadas separa elas na hora', () => {
    const next = setBodyText(glued, docText(glued))
    expect(docText(next)).not.toContain('@Mago@')
    expect(docText(next)).toContain('@Mago @Elkasia')
    expect(docText(next)).toContain('@Magia Runica @Blanka glavo')
  })
})
