import Database from 'better-sqlite3'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { initializeDatabase } from '@atlas/core/db/initialize'
import { translate } from '@atlas/core/locales'
import {
  CARD_VIEW_SETTING_KEY,
  cardBoardGroupFields,
  cardBoardMovePatch,
  cardColumnText,
  cardPropertyText,
  cardShortDetail,
  cardTableColumnKey,
  cardTableColumns,
  filterCardsForView,
  groupCardsForBoard,
  nextCardSort,
  parseCardViewMode,
  sortCardsForView,
} from '@atlas/core/services/cardViews'
import { docFromText, setTags } from '@atlas/core/services/content'
import {
  createCard,
  createCardType,
  createWorld,
  getCard,
  listCards,
  listCardTypes,
  updateCard,
} from '@atlas/core/services/store'

/**
 * 0.6.49 — visão em tabela, quadro e galeria dos cards (item 1
 * aprovado pelo laderic vendo a imagem de referência): abas Lista |
 * Tabela | Quadro | Galeria na seção de Cards, foto circular, colunas
 * das propriedades do tipo escolhido, ordenar pelo título da coluna,
 * filtrar por tipo/tag/status e buscar por nome/apelido, quadro em
 * colunas Canon/Rascunho (ou por propriedade de escolha) com arrastar
 * salvando no banco, galeria em grade de fotos. Sem migração
 * (status/propriedades já existem); modo jogador filtrado na origem e
 * sem arrastar; escolha de visão lembrada.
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
  const types = listCardTypes(db, world.id)
  const personagem = types.find((t) => t.icon === 'user')!
  const lugar = types.find((t) => t.icon === 'map-pin')!
  const guilda = createCardType(db, {
    worldId: world.id,
    name: 'Guilda',
    schema: [
      { key: 'posto', label: 'Posto', kind: 'select', options: ['Novato', 'Veterano', 'Mestre'] },
      { key: 'nivel', label: 'Nível', kind: 'number' },
    ],
  })
  const mae = createCard(db, { worldId: world.id, title: 'Zélia Prado', typeId: personagem.id })
  const ana = createCard(db, {
    worldId: world.id,
    title: 'Ana Prado',
    typeId: personagem.id,
    aliases: ['Aninha'],
    properties: { idade: 9, ocupacao: 'Ferreira', mae: mae.id },
    content: setTags(docFromText('Trabalha na forja.'), ['vila']),
  })
  const borin = createCard(db, {
    worldId: world.id,
    title: 'Borin Ferro',
    typeId: personagem.id,
    properties: { idade: 112, ocupacao: 'Ferreiro' },
    content: setTags(docFromText('Mora na montanha.'), ['montanha']),
  })
  const caio = createCard(db, {
    worldId: world.id,
    title: 'Caio Prado',
    typeId: personagem.id,
    properties: { idade: 10 },
  })
  const semIdade = createCard(db, { worldId: world.id, title: 'Dora Semidade', typeId: personagem.id })
  const taverna = createCard(db, { worldId: world.id, title: 'Taverna do Javali', typeId: lugar.id })
  const solto = createCard(db, { worldId: world.id, title: 'Nota solta' })
  // Canon: Ana e Taverna. O resto nasce Rascunho (card novo).
  updateCard(db, ana.id, { status: 'canon' })
  updateCard(db, taverna.id, { status: 'canon' })
  const cards = listCards(db, world.id)
  return { db, world, personagem, lugar, guilda, mae, ana, borin, caio, semIdade, taverna, solto, cards }
}

describe('0.6.49 — filtrar por tipo, tag, status e busca nome/apelido', () => {
  it('tipo escolhido, sem tipo e todos', () => {
    const { cards, personagem, solto } = worldWithCards()
    expect(filterCardsForView(cards, {})).toHaveLength(cards.length)
    const soPersonagem = filterCardsForView(cards, { typeId: personagem.id })
    expect(soPersonagem.every((c) => c.typeId === personagem.id)).toBe(true)
    expect(soPersonagem).toHaveLength(5)
    expect(filterCardsForView(cards, { typeId: null }).map((c) => c.id)).toEqual([solto.id])
  })

  it('tag e status combinam com o tipo', () => {
    const { cards, ana, borin } = worldWithCards()
    expect(filterCardsForView(cards, { tag: 'vila' }).map((c) => c.id)).toEqual([ana.id])
    expect(filterCardsForView(cards, { tag: 'montanha' }).map((c) => c.id)).toEqual([borin.id])
    const canon = filterCardsForView(cards, { status: 'canon' })
    expect(canon.map((c) => c.title).sort()).toEqual(['Ana Prado', 'Taverna do Javali'])
    expect(filterCardsForView(cards, { status: 'rascunho' }).every((c) => c.status === 'rascunho')).toBe(true)
    expect(filterCardsForView(cards, { status: 'canon', tag: 'montanha' })).toHaveLength(0)
  })

  it('busca acha por nome e por apelido, sem acento', () => {
    const { cards, ana, mae } = worldWithCards()
    expect(filterCardsForView(cards, { query: 'aninha' }).map((c) => c.id)).toEqual([ana.id])
    expect(filterCardsForView(cards, { query: 'zelia' }).map((c) => c.id)).toEqual([mae.id])
    expect(filterCardsForView(cards, { query: 'prado' })).toHaveLength(3)
    expect(filterCardsForView(cards, { query: 'ninguém' })).toHaveLength(0)
  })
})

describe('0.6.49 — colunas da tabela e valores', () => {
  it('com tipo: propriedades do tipo + status; sem tipo: colunas comuns', () => {
    const { personagem } = worldWithCards()
    const columns = cardTableColumns(personagem)
    expect(columns.map(cardTableColumnKey)).toEqual([
      'status',
      'prop:titulo',
      'prop:idade',
      'prop:nascimento',
      'prop:morte',
      'prop:pai',
      'prop:mae',
      'prop:conjuge',
      'prop:ocupacao',
      'prop:aparencia',
      // Campos profundos do Personagem (1.0.36).
      'prop:motivacao',
      'prop:medo',
      'prop:segredo',
      'prop:arco',
      'prop:passado',
      'prop:habitos',
      'prop:comportamento',
    ])
    expect(cardTableColumns(null).map(cardTableColumnKey)).toEqual(['type', 'status', 'tags', 'updated'])
    expect(cardTableColumns(undefined).map(cardTableColumnKey)).toEqual(['type', 'status', 'tags', 'updated'])
  })

  it('propriedade que aponta para card mostra o nome do card ligado', () => {
    const { cards, personagem, ana } = worldWithCards()
    const maeField = personagem.schema.find((f) => f.key === 'mae')!
    const anaCard = cards.find((c) => c.id === ana.id)!
    const cardsById = new Map(cards.map((c) => [c.id, c]))
    expect(cardPropertyText(anaCard, maeField, { cardsById })).toBe('Zélia Prado')
    expect(cardPropertyText(anaCard, maeField)).toBe('')
    const idadeField = personagem.schema.find((f) => f.key === 'idade')!
    expect(cardPropertyText(anaCard, idadeField)).toBe('9')
    expect(cardColumnText(anaCard, { kind: 'tags' })).toBe('#vila')
    expect(cardColumnText(anaCard, { kind: 'type' }, { types: [personagem] })).toBe(personagem.name)
  })

  it('dado curto do cartão é a primeira propriedade com valor', () => {
    const { cards, personagem, ana, semIdade } = worldWithCards()
    const anaCard = cards.find((c) => c.id === ana.id)!
    expect(cardShortDetail(anaCard, personagem)).toBe('Ferreira')
    const dora = cards.find((c) => c.id === semIdade.id)!
    expect(cardShortDetail(dora, personagem)).toBe('')
  })
})

describe('0.6.49 — ordenar clicando no título da coluna', () => {
  it('número ordena como número (9, 10, 112) e vazio fica por último', () => {
    const { cards, personagem } = worldWithCards()
    const columns = cardTableColumns(personagem)
    const personagens = filterCardsForView(cards, { typeId: personagem.id })
    const asc = sortCardsForView(personagens, { key: 'prop:idade', direction: 'asc' }, columns)
    expect(asc.map((c) => c.title)).toEqual([
      'Ana Prado',
      'Caio Prado',
      'Borin Ferro',
      'Dora Semidade',
      'Zélia Prado',
    ])
    const desc = sortCardsForView(personagens, { key: 'prop:idade', direction: 'desc' }, columns)
    expect(desc.map((c) => c.title)).toEqual([
      'Borin Ferro',
      'Caio Prado',
      'Ana Prado',
      'Dora Semidade',
      'Zélia Prado',
    ])
  })

  it('texto ordena sem acento/caixa e pelo nome do card ligado', () => {
    const { cards, personagem } = worldWithCards()
    const columns = cardTableColumns(personagem)
    const personagens = filterCardsForView(cards, { typeId: personagem.id })
    const byName = sortCardsForView(personagens, { key: 'title', direction: 'asc' }, columns)
    expect(byName.map((c) => c.title)).toEqual([
      'Ana Prado',
      'Borin Ferro',
      'Caio Prado',
      'Dora Semidade',
      'Zélia Prado',
    ])
    const cardsById = new Map(cards.map((c) => [c.id, c]))
    const byMae = sortCardsForView(personagens, { key: 'prop:mae', direction: 'asc' }, columns, { cardsById })
    expect(byMae[0].title).toBe('Ana Prado')
  })

  it('clicar na mesma coluna inverte; coluna nova começa crescente', () => {
    expect(nextCardSort(null, 'title')).toEqual({ key: 'title', direction: 'asc' })
    expect(nextCardSort({ key: 'title', direction: 'asc' }, 'title')).toEqual({ key: 'title', direction: 'desc' })
    expect(nextCardSort({ key: 'title', direction: 'desc' }, 'title')).toEqual({ key: 'title', direction: 'asc' })
    expect(nextCardSort({ key: 'title', direction: 'desc' }, 'prop:idade')).toEqual({
      key: 'prop:idade',
      direction: 'asc',
    })
  })
})

describe('0.6.49 — quadro: agrupar e mover salva no banco', () => {
  it('agrupa por status: Rascunho e Canon com contagem certa', () => {
    const { cards } = worldWithCards()
    const columns = groupCardsForBoard(cards, { kind: 'status' })
    expect(columns.map((c) => c.key)).toEqual(['rascunho', 'canon'])
    expect(columns[1].cards.map((c) => c.title).sort()).toEqual(['Ana Prado', 'Taverna do Javali'])
    expect(columns[0].cards).toHaveLength(cards.length - 2)
  })

  it('arrastar de Rascunho para Canon muda o status no banco; mesma coluna não muda', () => {
    const { db, borin } = worldWithCards()
    const card = getCard(db, borin.id)!
    expect(card.status).toBe('rascunho')
    const patch = cardBoardMovePatch(card, { kind: 'status' }, 'canon')
    expect(patch).toEqual({ status: 'canon' })
    updateCard(db, card.id, patch!)
    expect(getCard(db, borin.id)!.status).toBe('canon')
    expect(cardBoardMovePatch(getCard(db, borin.id)!, { kind: 'status' }, 'canon')).toBeNull()
    expect(cardBoardMovePatch(card, { kind: 'status' }, 'outra-coisa')).toBeNull()
  })

  it('agrupa por propriedade de escolha e mover muda a propriedade preservando o resto', () => {
    const { db, world, guilda } = worldWithCards()
    const fields = cardBoardGroupFields(guilda)
    expect(fields.map((f) => f.key)).toEqual(['posto'])
    const novato = createCard(db, {
      worldId: world.id,
      title: 'Eva da Guilda',
      typeId: guilda.id,
      properties: { posto: 'Novato', nivel: 3 },
    })
    const semPosto = createCard(db, { worldId: world.id, title: 'Fio da Guilda', typeId: guilda.id })
    const grouping = { kind: 'property', field: fields[0] } as const
    const columns = groupCardsForBoard(listCards(db, world.id, { typeId: guilda.id }), grouping)
    expect(columns.map((c) => c.key)).toEqual(['Novato', 'Veterano', 'Mestre', ''])
    expect(columns[0].cards.map((c) => c.id)).toEqual([novato.id])
    expect(columns[3].cards.map((c) => c.id)).toEqual([semPosto.id])

    const patch = cardBoardMovePatch(getCard(db, novato.id)!, grouping, 'Mestre')
    expect(patch).toEqual({ properties: { posto: 'Mestre', nivel: 3 } })
    updateCard(db, novato.id, patch!)
    expect(getCard(db, novato.id)!.properties).toEqual({ posto: 'Mestre', nivel: 3 })

    const clear = cardBoardMovePatch(getCard(db, novato.id)!, grouping, '')
    expect(clear).toEqual({ properties: { nivel: 3 } })
    updateCard(db, novato.id, clear!)
    expect(getCard(db, novato.id)!.properties).toEqual({ nivel: 3 })
    expect(cardBoardMovePatch(getCard(db, novato.id)!, grouping, '')).toBeNull()
    expect(cardBoardMovePatch(getCard(db, novato.id)!, grouping, 'Rei')).toBeNull()
  })

  it('tipo sem propriedade de escolha não oferece agrupamento', () => {
    const { personagem } = worldWithCards()
    expect(cardBoardGroupFields(personagem)).toEqual([])
    expect(cardBoardGroupFields(null)).toEqual([])
  })
})

describe('0.6.49 — modo jogador, visão lembrada, textos e tutorial', () => {
  it('modo jogador: card secreto fora da lista que alimenta as visões', () => {
    const { db, world } = worldWithCards()
    const secret = createCard(db, { worldId: world.id, title: 'Vilão Oculto', secret: true })
    updateCard(db, secret.id, { status: 'canon' })
    const playerList = listCards(db, world.id, undefined, PLAYER)
    expect(playerList.map((c) => c.id)).not.toContain(secret.id)
    const columns = groupCardsForBoard(playerList, { kind: 'status' })
    expect(columns.flatMap((c) => c.cards.map((card) => card.title))).not.toContain('Vilão Oculto')
    expect(filterCardsForView(playerList, { query: 'vilão' })).toHaveLength(0)
  })

  it('escolha de visão lembrada: valor guardado válido ou Lista', () => {
    expect(CARD_VIEW_SETTING_KEY).toBe('cards.view')
    expect(parseCardViewMode('tabela')).toBe('tabela')
    expect(parseCardViewMode('quadro')).toBe('quadro')
    expect(parseCardViewMode('galeria')).toBe('galeria')
    expect(parseCardViewMode('lista')).toBe('lista')
    expect(parseCardViewMode(null)).toBe('lista')
    expect(parseCardViewMode('qualquer-coisa')).toBe('lista')
  })

  it('textos das abas, selos e quadro nos dois idiomas', () => {
    expect(translate('pt-BR', 'cards.view.lista')).toBe('Lista')
    expect(translate('pt-BR', 'cards.view.tabela')).toBe('Tabela')
    expect(translate('pt-BR', 'cards.view.quadro')).toBe('Colunas')
    expect(translate('pt-BR', 'cards.view.galeria')).toBe('Galeria')
    expect(translate('en', 'cards.view.lista')).toBe('List')
    expect(translate('en', 'cards.view.tabela')).toBe('Table')
    expect(translate('en', 'cards.view.quadro')).toBe('Columns')
    expect(translate('en', 'cards.view.galeria')).toBe('Gallery')
    expect(translate('pt-BR', 'cards.view.status.canon')).toContain('Canon')
    expect(translate('pt-BR', 'cards.view.status.draft')).toContain('Rascunho')
    expect(translate('en', 'cards.view.status.draft')).toContain('Draft')
    expect(translate('pt-BR', 'cards.view.boardHint')).toContain('Arraste')
    expect(translate('en', 'cards.view.boardHint')).toContain('Drag')
    expect(translate('pt-BR', 'cards.view.searchPlaceholder')).toContain('apelido')
    expect(translate('en', 'cards.view.searchPlaceholder')).toContain('alias')
  })

  it('tutorial dos cards menciona as quatro visões', () => {
    expect(translate('pt-BR', 'tutorial.step.3.text')).toContain('Tabela')
    expect(translate('pt-BR', 'tutorial.step.3.text')).toContain('Colunas')
    expect(translate('pt-BR', 'tutorial.step.3.text')).toContain('Galeria')
    expect(translate('en', 'tutorial.step.3.text')).toContain('Table')
    expect(translate('en', 'tutorial.step.3.text')).toContain('Columns')
    expect(translate('en', 'tutorial.step.3.text')).toContain('Gallery')
  })

  it('superfícies ligadas: abas na seção de Cards, arrasto e trava do jogador', () => {
    const read = (path: string) => readFileSync(join(ROOT, path), 'utf8')
    const app = read('apps/desktop/src/renderer/src/App.tsx')
    // 1.0.1: cardsSplit virou função — dentro da seção o botão
    // "+ Card" mora no topo dela, e a Lista não o repete.
    expect(app).toContain('<CardsSection selectedTag={selectedTag} openTagsSignal={openTagsSignal}>{cardsSplit(true)}</CardsSection>')
    const views = read('apps/desktop/src/renderer/src/components/CardViews.tsx')
    expect(views).toContain('data-card-view-tab')
    expect(views).toContain('data-card-table-row')
    expect(views).toContain('data-board-column')
    expect(views).toContain('data-board-card')
    expect(views).toContain('data-card-gallery-item')
    expect(views).toContain('CARD_VIEW_SETTING_KEY')
    expect(views).toContain('cardBoardMovePatch')
    expect(views).toContain('setPointerCapture')
    expect(views).toContain("e.key === 'Escape'")
    // Modo jogador: sem arrastar na tela…
    expect(views).toContain('readOnly')
    // …e a escrita do quadro (cards.update) já é recusada no main.
    const main = read('apps/desktop/src/main/index.ts')
    expect(main).toContain('CHANNELS.cardsUpdate')
    // 1.0.22 (item 35): a recusa mora na classificação única do núcleo.
    expect(read('packages/core/src/ipc.ts')).toContain("cardsUpdate: 'recusado-no-jogador'")
    expect(main).toContain('playerChannelAllowed')
  })

  it('versão 0.6.49 na raiz e no lock', () => {
    const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'))
    const lock = JSON.parse(readFileSync(join(ROOT, 'package-lock.json'), 'utf8'))
    expect(pkg.version).toBe('1.0.43')
    expect(lock.version).toBe('1.0.43')
    expect(lock.packages[''].version).toBe('1.0.43')
  })
})
