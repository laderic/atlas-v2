import Database from 'better-sqlite3'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { initializeDatabase } from '@atlas/core/db/initialize'
import { LATEST_VERSION, currentVersion, ensure0648 } from '@atlas/core/db/migrations'
import { translate } from '@atlas/core/locales'
import { isAutoLinkEnabled, setAutoLinkEnabled } from '@atlas/core/services/appSettings'
import {
  buildAutoLinkIndex,
  cleanAliases,
  formatAliases,
  matchesCardQuery,
  matchingAlias,
  segmentAutoLinks,
} from '@atlas/core/services/autoLink'
import { addMention, docInlineSegments, docFromText, parseInlineMentions } from '@atlas/core/services/content'
import { searchCards } from '@atlas/core/services/links'
import { createCard, createWorld, getCard, listCards, updateCard } from '@atlas/core/services/store'
import {
  BACKUP_TABLES,
  buildPlayerWorldManifest,
  buildWorldManifest,
  importWorldManifest,
  readTables,
} from '@atlas/core/services/worldTransfer'

/**
 * 0.6.48 — apelidos e ligação automática (item 5 escolhido pelo
 * laderic): o card ganha apelidos (vários, separados por vírgula), a
 * busca e a sugestão do `@` acham pelo apelido e o nome/apelido
 * escrito no texto liga sozinho (sublinhado pontilhado, cartãozinho
 * no hover, clique abre) em card, capítulo e Wiki — sem precisar do
 * `@`. Migração v30 + ensure0648 idempotente; save/backup levam os
 * apelidos, save antigo importa sem, cópia do jogador não vaza
 * apelido de card secreto nem trecho secreto de apelido, e dá para
 * desligar nas Configurações.
 */

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const PLAYER = { playerMode: true }

function openTestDb() {
  const db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  initializeDatabase(db)
  return db
}

function worldWithCards() {
  const db = openTestDb()
  const world = createWorld(db, { name: 'Mundo' })
  const hildo = createCard(db, {
    worldId: world.id,
    title: 'Hildoberto Bravo',
    aliases: ['Hildo', 'o Ferreiro'],
    content: docFromText('Trabalha na forja da vila.'),
  })
  const taverna = createCard(db, {
    worldId: world.id,
    title: 'Taverna do Javali',
    content: docFromText('Onde Hildo bebe depois do trabalho.'),
  })
  return { db, world, hildo, taverna }
}

const linksOf = (text: string, cards: Parameters<typeof buildAutoLinkIndex>[0], excludeCardId?: string) =>
  segmentAutoLinks(text, buildAutoLinkIndex(cards), { excludeCardId }).filter((s) => s.kind === 'autolink')

describe('0.6.48 — apelido salva, busca e sugere', () => {
  it('limpa a lista: vírgula, espaços, duplicado sem acento/caixa', () => {
    expect(cleanAliases(' Hildo , o Ferreiro,, hildo , Hildó ')).toEqual(['Hildo', 'o Ferreiro'])
    expect(cleanAliases(['  Ana  Maria ', 'ana maria', ''])).toEqual(['Ana Maria'])
    expect(cleanAliases(null)).toEqual([])
    expect(formatAliases(['Hildo', 'o Ferreiro'])).toBe('Hildo, o Ferreiro')
  })

  it('salva no card, relê igual e atualizar troca a lista', () => {
    const { db, hildo } = worldWithCards()
    expect(getCard(db, hildo.id)?.aliases).toEqual(['Hildo', 'o Ferreiro'])
    const updated = updateCard(db, hildo.id, { aliases: ['Hildo', 'o Bravo', 'hildo'] })
    expect(updated.aliases).toEqual(['Hildo', 'o Bravo'])
    expect(getCard(db, hildo.id)?.aliases).toEqual(['Hildo', 'o Bravo'])
    // Card sem apelido nasce com lista vazia, não quebra.
    const plain = createCard(db, { worldId: hildo.worldId, title: 'Sem apelido' })
    expect(plain.aliases).toEqual([])
  })

  it('busca acha pelo apelido (FTS, sem acento) e pelo título continua', () => {
    const { db, world, hildo } = worldWithCards()
    expect(searchCards(db, world.id, 'ferreiro').map((c) => c.id)).toContain(hildo.id)
    expect(searchCards(db, world.id, 'hildo').map((c) => c.id)).toContain(hildo.id)
    expect(searchCards(db, world.id, 'hildoberto').map((c) => c.id)).toContain(hildo.id)
    // Apelido novo entra no índice na hora da edição.
    updateCard(db, hildo.id, { aliases: ['Zé das Couves'] })
    expect(searchCards(db, world.id, 'couves').map((c) => c.id)).toContain(hildo.id)
    expect(searchCards(db, world.id, 'ferreiro').map((c) => c.id)).not.toContain(hildo.id)
  })

  it('sugestão do @ casa título ou apelido, sem acento/caixa', () => {
    const card = { id: '1', title: 'Hildoberto Bravo', aliases: ['Hildo', 'o Ferreiro'] }
    expect(matchesCardQuery(card, 'ferreiro')).toBe(true)
    expect(matchesCardQuery(card, 'HILDO')).toBe(true)
    expect(matchesCardQuery(card, 'hildoberto')).toBe(true)
    expect(matchesCardQuery(card, 'javali')).toBe(false)
    expect(matchingAlias(card, 'ferreiro')).toBe('o Ferreiro')
    expect(matchingAlias(card, 'hildoberto')).toBeNull()
  })

  it('@apelido escrito no texto é menção do card certo', () => {
    const cards = [
      { id: '1', title: 'Hildoberto Bravo', aliases: ['Hildo'] },
      { id: '2', title: 'Taverna do Javali', aliases: [] },
    ]
    const segs = parseInlineMentions('O @Hildo chegou na @Taverna do Javali. #vivo', cards)
    expect(segs.filter((s) => s.kind === 'mention')).toEqual([
      { kind: 'mention', text: '@Hildo', cardId: '1', label: 'Hildo' },
      { kind: 'mention', text: '@Taverna do Javali', cardId: '2', label: 'Taverna do Javali' },
    ])
  })
})

describe('0.6.48 — segmentação da ligação automática', () => {
  const cards = [
    { id: 'hildo', title: 'Hildoberto Bravo', aliases: ['Hildo', 'o Ferreiro'] },
    { id: 'taverna', title: 'Taverna do Javali', aliases: ['Javali'] },
  ]

  it('nome e apelido ligam sem @, preservando o texto original', () => {
    const text = 'Hildo foi ao Javali e Hildoberto Bravo voltou.'
    const segs = segmentAutoLinks(text, buildAutoLinkIndex(cards))
    expect(segs.map((s) => s.text).join('')).toBe(text)
    expect(segs.filter((s) => s.kind === 'autolink')).toEqual([
      { kind: 'autolink', text: 'Hildo', cardId: 'hildo', label: 'Hildo' },
      { kind: 'autolink', text: 'Javali', cardId: 'taverna', label: 'Javali' },
      { kind: 'autolink', text: 'Hildoberto Bravo', cardId: 'hildo', label: 'Hildoberto Bravo' },
    ])
  })

  it('só palavra inteira: dentro de outra palavra não liga', () => {
    expect(linksOf('Hildobertozinho e xHildo e Hildos', cards)).toEqual([])
    expect(linksOf('(Hildo), "Javali"!', cards)).toHaveLength(2)
  })

  it('acento e caixa não impedem, e o trecho ligado é o escrito', () => {
    const found = linksOf('hildo e HILDÓ e O FERREIRO', cards)
    expect(found.map((s) => s.text)).toEqual(['hildo', 'HILDÓ', 'O FERREIRO'])
    expect(found.every((s) => s.kind === 'autolink' && s.cardId === 'hildo')).toBe(true)
  })

  it('nome mais longo vence apelido curto sobreposto', () => {
    const overlap = [
      { id: 'a', title: 'Hildo Bravo', aliases: [] },
      { id: 'b', title: 'Outro', aliases: ['Hildo'] },
    ]
    expect(linksOf('Hildo Bravo chegou', overlap)).toEqual([
      { kind: 'autolink', text: 'Hildo Bravo', cardId: 'a', label: 'Hildo Bravo' },
    ])
    expect(linksOf('Hildo chegou', overlap)).toEqual([
      { kind: 'autolink', text: 'Hildo', cardId: 'b', label: 'Hildo' },
    ])
  })

  it('curto demais e palavra comum demais não ligam', () => {
    const short = [
      { id: 'a', title: 'Al', aliases: ['Bo'] },
      { id: 'b', title: 'Para', aliases: ['the'] },
      { id: 'c', title: 'Casa para Todos', aliases: [] },
    ]
    expect(linksOf('Al e Bo foram para the Casa para Todos', short)).toEqual([
      { kind: 'autolink', text: 'Casa para Todos', cardId: 'c', label: 'Casa para Todos' },
    ])
  })

  it('ambíguo não liga errado: mesmo apelido em dois cards não liga', () => {
    const ambiguous = [
      { id: 'a', title: 'Ana Um', aliases: ['Aninha'] },
      { id: 'b', title: 'Ana Dois', aliases: ['aninha'] },
    ]
    expect(linksOf('Aninha chegou', ambiguous)).toEqual([])
    // Os títulos continuam ligando normalmente.
    expect(linksOf('Ana Um chegou', ambiguous)).toHaveLength(1)
  })

  it('o próprio card não liga dentro dele mesmo (e bloqueia o curto sobreposto)', () => {
    expect(linksOf('Hildo trabalha aqui', cards, 'hildo')).toEqual([])
    const overlap = [
      { id: 'a', title: 'Hildo Bravo', aliases: [] },
      { id: 'b', title: 'Outro', aliases: ['Hildo'] },
    ]
    expect(linksOf('Hildo Bravo trabalha', overlap, 'a')).toEqual([])
  })

  it('não liga dentro de @menção/#tag nem dentro de trecho secreto', () => {
    const index = buildAutoLinkIndex(cards)
    const segs = parseInlineMentions('O @Hildo e o #Hildo e o Hildo', cards, { autoLink: index })
    expect(segs.filter((s) => s.kind === 'autolink')).toHaveLength(1)
    expect(segs.filter((s) => s.kind === 'mention')).toHaveLength(1)
    expect(linksOf('Público ||Hildo é o vilão|| e Hildo público', cards)).toEqual([
      { kind: 'autolink', text: 'Hildo', cardId: 'hildo', label: 'Hildo' },
    ])
    // Apelido com marcação de segredo não entra no índice.
    expect(linksOf('Vilão chegou', [{ id: 'x', title: 'Alguém', aliases: ['||Vilão||'] }])).toEqual([])
  })

  it('fundo do editor: docInlineSegments liga no texto e preserva menção/tag', () => {
    const index = buildAutoLinkIndex(cards)
    const doc = addMention(docFromText('Hildo bebe.'), 'hildo', 'Hildoberto Bravo')
    const segs = docInlineSegments(doc, { autoLink: index, excludeCardId: 'taverna' })
    expect(segs.map((s) => s.text).join('')).toContain('Hildo bebe.')
    expect(segs.filter((s) => s.kind === 'autolink')).toHaveLength(1)
    expect(segs.filter((s) => s.kind === 'mention')).toHaveLength(1)
  })

  it('mundo grande: índice pré-computado segmenta sem varrer todos os cards', () => {
    const many = Array.from({ length: 2000 }, (_, i) => ({
      id: `c${i}`,
      title: `Personagem Número ${i}`,
      aliases: [`Apelido${i}`],
    }))
    const index = buildAutoLinkIndex(many)
    expect(index.size).toBe(4000)
    const text = 'Apelido1999 entrou. '.repeat(50)
    const started = Date.now()
    const found = segmentAutoLinks(text, index).filter((s) => s.kind === 'autolink')
    expect(found).toHaveLength(50)
    expect(Date.now() - started).toBeLessThan(1000)
  })
})

describe('0.6.48 — migração v30 e banco antigo', () => {
  it('banco novo nasce na v30 com cards.aliases; ensure é idempotente', () => {
    const db = openTestDb()
    expect(LATEST_VERSION).toBe(31)
    expect(currentVersion(db)).toBe(31)
    ensure0648(db)
    ensure0648(db)
    initializeDatabase(db)
    const cols = (db.pragma('table_info(cards)') as { name: string }[]).map((c) => c.name)
    expect(cols).toContain('aliases')
  })

  it('banco antigo sem a coluna: abre, card antigo sem apelido, salvar funciona', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo antigo' })
    const card = createCard(db, { worldId: world.id, title: 'Antigo' })
    // Simula o banco de antes da v30 (sem a coluna).
    db.exec(`ALTER TABLE cards DROP COLUMN aliases`)
    expect(getCard(db, card.id)?.aliases).toEqual([])
    ensure0648(db)
    const updated = updateCard(db, card.id, { aliases: ['Velho'] })
    expect(updated.aliases).toEqual(['Velho'])
    initializeDatabase(db)
    expect(getCard(db, card.id)?.aliases).toEqual(['Velho'])
  })
})

describe('0.6.48 — save, backup, cópia do jogador e save antigo', () => {
  it('save do mundo e backup levam os apelidos', () => {
    const { db, world, hildo } = worldWithCards()
    expect(BACKUP_TABLES).toContain('cards')
    const row = (readTables(db).cards as Record<string, unknown>[]).find((r) => r.id === hildo.id)
    expect(JSON.parse(String(row?.aliases))).toEqual(['Hildo', 'o Ferreiro'])

    const { manifest } = buildWorldManifest(db, world.id)
    const db2 = openTestDb()
    importWorldManifest(db2, manifest)
    expect(getCard(db2, hildo.id)?.aliases).toEqual(['Hildo', 'o Ferreiro'])
    // E a busca do mundo importado acha pelo apelido (índice refeito).
    expect(searchCards(db2, world.id, 'ferreiro').map((c) => c.id)).toContain(hildo.id)
  })

  it('save antigo sem apelidos importa sem apelido', () => {
    const { db, world, hildo } = worldWithCards()
    const { manifest } = buildWorldManifest(db, world.id)
    const oldManifest = structuredClone(manifest)
    for (const row of oldManifest.tables.cards as Record<string, unknown>[]) delete row.aliases
    const db2 = openTestDb()
    expect(() => importWorldManifest(db2, oldManifest)).not.toThrow()
    expect(getCard(db2, hildo.id)?.aliases).toEqual([])
  })

  it('cópia do jogador: apelido de card secreto não vaza e trecho secreto é limpo', () => {
    const { db, world, hildo } = worldWithCards()
    const secret = createCard(db, {
      worldId: world.id,
      title: 'Vilão Oculto',
      secret: true,
      aliases: ['Sombra', 'o Verdadeiro'],
      content: docFromText('Plano.'),
    })
    updateCard(db, hildo.id, { aliases: ['Hildo', 'o ||Vilão|| Ferreiro', '||só segredo||'] })

    const player = buildPlayerWorldManifest(db, world.id).manifest
    const text = JSON.stringify(player.tables.cards)
    expect(text).not.toContain('Sombra')
    expect(text).not.toContain('Verdadeiro')
    expect(text).not.toContain('Vilão')
    expect(text).toContain('Hildo')
    expect(text).toContain('o Ferreiro')

    // Modo jogador na tela: mesma limpeza na origem.
    const visible = listCards(db, world.id, undefined, PLAYER)
    expect(visible.map((c) => c.id)).not.toContain(secret.id)
    expect(visible.find((c) => c.id === hildo.id)?.aliases).toEqual(['Hildo', 'o Ferreiro'])
    expect(getCard(db, secret.id, PLAYER)).toBeNull()
    // Busca do jogador não acha pelo apelido secreto.
    expect(searchCards(db, world.id, 'sombra', PLAYER)).toEqual([])
    expect(searchCards(db, world.id, 'hildo', PLAYER).map((c) => c.id)).toContain(hildo.id)
  })

  it('modo jogador: nome/apelido de card secreto não liga (lista filtrada na origem)', () => {
    const { db, world } = worldWithCards()
    createCard(db, {
      worldId: world.id,
      title: 'Vilão Oculto',
      secret: true,
      aliases: ['Sombra'],
      content: docFromText('Plano.'),
    })
    const visible = listCards(db, world.id, undefined, PLAYER)
    const index = buildAutoLinkIndex(visible)
    const found = segmentAutoLinks('Sombra e Hildo na praça', index).filter((s) => s.kind === 'autolink')
    expect(found).toEqual([{ kind: 'autolink', text: 'Hildo', cardId: expect.any(String), label: 'Hildo' }])
  })
})

describe('0.6.48 — configuração, textos pt/en e tutorial', () => {
  it('ligação automática ligada por padrão; desligar persiste', () => {
    const db = openTestDb()
    expect(isAutoLinkEnabled(db)).toBe(true)
    setAutoLinkEnabled(db, false)
    expect(isAutoLinkEnabled(db)).toBe(false)
    setAutoLinkEnabled(db, true)
    expect(isAutoLinkEnabled(db)).toBe(true)
  })

  it('textos do campo, da dica e da configuração nos dois idiomas', () => {
    expect(translate('pt-BR', 'cardeditor.aliases')).toBe('Apelidos')
    expect(translate('en', 'cardeditor.aliases')).toBe('Aliases')
    expect(translate('pt-BR', 'cardeditor.aliasesHint')).toContain('separados por vírgula')
    expect(translate('en', 'cardeditor.aliasesHint')).toContain('separated by commas')
    expect(translate('pt-BR', 'settings.autolink.title')).toBe('Ligação automática de nomes')
    expect(translate('en', 'settings.autolink.title')).toBe('Automatic name linking')
    expect(translate('pt-BR', 'settings.autolink.description')).toContain('sublinhado pontilhado')
    expect(translate('en', 'settings.autolink.description')).toContain('dotted underline')
    expect(translate('pt-BR', 'mention.aliases', { aliases: 'Hildo' })).toBe('Apelidos: Hildo')
    expect(translate('en', 'mention.aliases', { aliases: 'Hildo' })).toBe('Aliases: Hildo')
  })

  it('tutorial dos cards/menções atualizado', () => {
    expect(translate('pt-BR', 'tutorial.step.3.text')).toContain('Apelidos')
    expect(translate('en', 'tutorial.step.3.text')).toContain('Aliases')
    expect(translate('pt-BR', 'tutorial.step.4.text')).toContain('sublinhado pontilhado')
    expect(translate('en', 'tutorial.step.4.text')).toContain('dotted underline')
    expect(translate('pt-BR', 'tutorial.step.4.text')).toContain('Configurações')
  })

  it('superfícies ligadas: editor, capítulo, Wiki, configurações e cartãozinho', () => {
    const read = (path: string) => readFileSync(join(ROOT, path), 'utf8')
    const editor = read('apps/desktop/src/renderer/src/components/CardEditor.tsx')
    expect(editor).toContain('data-card-aliases')
    expect(editor).toContain('matchesCardQuery')
    expect(editor).toContain('docInlineSegments(doc, { autoLink')
    const writing = read('apps/desktop/src/renderer/src/components/WritingView.tsx')
    expect(writing).toContain('backdropFromPlainText(text, cards, { autoLink })')
    expect(writing).toContain('matchesCardQuery')
    const wiki = read('apps/desktop/src/renderer/src/components/WikiView.tsx')
    expect(wiki).toContain('segmentAutoLinks')
    expect(wiki).toContain('data-wiki-aliases')
    const settings = read('apps/desktop/src/renderer/src/components/SettingsView.tsx')
    expect(settings).toContain('data-autolink-toggle-settings')
    const hover = read('apps/desktop/src/renderer/src/components/MentionHover.tsx')
    expect(hover).toContain('data-autolink')
    expect(hover).toContain('decoration-dotted')
    expect(hover).toContain('data-mention-aliases')
  })
})
