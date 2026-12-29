/**
 * Revisão do mundo (0.6.39) — três ajudas sem IA, inspiradas no que os
 * concorrentes fazem, do jeito do Atlas:
 *
 * - **Contradições**: regras honestas e poucas cruzando o que o card
 *   diz com o que o texto/evento diz — morte antes do nascimento,
 *   idade que não bate com nascimento + data atual, evento em que o
 *   personagem participa antes de nascer ou depois de morrer, pai/mãe
 *   jovem demais ou morto antes do filho nascer, e cor de olhos/cabelo
 *   da propriedade citada diferente num texto que menciona o
 *   personagem. Cada aviso tem chave estável e pode ser dispensado
 *   ("foi de propósito") — a dispensa fica guardada no mundo.
 * - **Árvore de família**: gerações a partir dos campos Pai/Mãe/Cônjuge
 *   do card de Personagem (0.6.39), ordem de desenho calculada aqui.
 * - **Palavra repetida**: contagem no texto com lista própria de
 *   sinônimos em português — aviso discreto, nada de popup sozinho.
 *
 * Modo jogador: tudo lê filtrado na origem — card secreto não gera
 * aviso, não entra na árvore e o texto limpo não denuncia segredo.
 */
import type { SqliteDatabase } from '../db/database'
import type { Card, Contradiction, FamilyNode, FamilyTree, FantasyDate, } from '../types'
import { daysPerYear, fantasyDayNumber, isValidFantasyDate, parseBirthdayValue } from './calendar'
import { docText, extractMentions } from './content'
import { type PlayerViewOptions } from './secrets'
import { listBooks, listChapters } from './books'
import { coverAdjustOf } from './coverAdjust'
import { listCards, listCardTypes } from './store'
import { getCalendar, listTimelineEvents } from './timeline'

/* ---------------- datas do personagem ---------------- */

function dateProp(card: Card, key: string): FantasyDate | null {
  const value = parseBirthdayValue(card.properties[key])
  if (!value || value.year === null) return null
  return { day: value.day, month: value.month, year: value.year }
}

function cardProp(card: Card, key: string): string | null {
  const value = card.properties[key]
  return typeof value === 'string' && value ? value : null
}

function fmtDate(d: FantasyDate): string {
  return `${d.day}/${d.month + 1}/${d.year}`
}

/* ---------------- contradições ---------------- */

const COLORS: Record<string, string[]> = {
  verde: ['verde', 'verdes', 'green'],
  azul: ['azul', 'azuis', 'blue'],
  castanho: ['castanho', 'castanhos', 'castanha', 'marrom', 'marrons', 'brown'],
  preto: ['preto', 'pretos', 'preta', 'negro', 'negros', 'black'],
  loiro: ['loiro', 'loiros', 'loira', 'dourado', 'dourados', 'blond', 'blonde', 'golden'],
  ruivo: ['ruivo', 'ruivos', 'ruiva', 'red'],
  cinza: ['cinza', 'cinzento', 'cinzentos', 'gray', 'grey'],
  vermelho: ['vermelho', 'vermelhos', 'vermelha'],
  roxo: ['roxo', 'roxos', 'roxa', 'violeta', 'purple'],
  branco: ['branco', 'brancos', 'branca', 'white'],
}

function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
}

/** A cor citada num valor ("olhos verdes" -> 'verde'), ou null. */
function colorIn(text: string): string | null {
  const words = new Set(normalize(text).split(/[^a-z]+/).filter(Boolean))
  for (const [color, forms] of Object.entries(COLORS)) {
    if (forms.some((f) => words.has(normalize(f)))) return color
  }
  return null
}

/**
 * Cor de olhos/cabelo citada num texto: procura "olhos/cabelo" (ou
 * eyes/hair) com uma cor a até 4 palavras de distância, nos dois
 * sentidos ("olhos verdes", "verdes eram os olhos").
 */
function appearanceColorIn(text: string, part: 'olhos' | 'cabelo'): string | null {
  const words = normalize(text).split(/[^a-z]+/).filter(Boolean)
  const partWords = part === 'olhos' ? ['olhos', 'olho', 'eyes', 'eye'] : ['cabelo', 'cabelos', 'hair']
  for (let i = 0; i < words.length; i++) {
    if (!partWords.includes(words[i])) continue
    for (let j = Math.max(0, i - 4); j <= Math.min(words.length - 1, i + 4); j++) {
      if (j === i) continue
      for (const [color, forms] of Object.entries(COLORS)) {
        if (forms.some((f) => normalize(f) === words[j])) return color
      }
    }
  }
  return null
}

export function listContradictions(
  db: SqliteDatabase,
  worldId: string,
  opts?: PlayerViewOptions,
): Contradiction[] {
  const cards = listCards(db, worldId, undefined, opts)
  const byId = new Map(cards.map((c) => [c.id, c]))
  const calendar = getCalendar(db, worldId)
  const current =
    calendar.currentDate && isValidFantasyDate(calendar, calendar.currentDate) ? calendar.currentDate : null
  const events = listTimelineEvents(db, worldId, opts)
  const out: Contradiction[] = []
  const push = (c: Contradiction) => out.push(c)

  for (const card of cards) {
    const birth = dateProp(card, 'nascimento')
    const death = dateProp(card, 'morte')
    if (birth && death && fantasyDayNumber(calendar, death) < fantasyDayNumber(calendar, birth)) {
      push({
        key: `death-before-birth:${card.id}:${fmtDate(birth)}:${fmtDate(death)}`,
        kind: 'death-before-birth',
        cardId: card.id,
        cardTitle: card.title,
        detail: { birth: fmtDate(birth), death: fmtDate(death) },
      })
    }
    // Idade escrita que não bate com nascimento + data atual do mundo.
    const ageRaw = card.properties.idade
    const age = typeof ageRaw === 'number' ? ageRaw : typeof ageRaw === 'string' ? Number(ageRaw) : NaN
    if (birth && current && Number.isFinite(age) && age >= 0 && !death) {
      const days = fantasyDayNumber(calendar, current) - fantasyDayNumber(calendar, birth)
      const realAge = Math.floor(days / daysPerYear(calendar))
      if (realAge >= 0 && Math.abs(realAge - age) > 1) {
        push({
          key: `age-mismatch:${card.id}:${age}:${realAge}`,
          kind: 'age-mismatch',
          cardId: card.id,
          cardTitle: card.title,
          detail: { written: age, real: realAge, birth: fmtDate(birth) },
        })
      }
    }
    // Pai/mãe jovem demais ou morto antes de o filho nascer.
    if (birth) {
      for (const [field, label] of [['pai', 'pai'], ['mae', 'mãe']] as const) {
        const parentId = cardProp(card, field)
        const parent = parentId ? byId.get(parentId) : undefined
        if (!parent) continue
        const parentBirth = dateProp(parent, 'nascimento')
        const parentDeath = dateProp(parent, 'morte')
        if (parentBirth) {
          const parentAge =
            Math.floor(
              (fantasyDayNumber(calendar, birth) - fantasyDayNumber(calendar, parentBirth)) /
                daysPerYear(calendar),
            )
          if (parentAge < 12) {
            push({
              key: `parent-too-young:${card.id}:${parent.id}:${parentAge}`,
              kind: 'parent-too-young',
              cardId: card.id,
              cardTitle: card.title,
              detail: { parent: parent.title, relation: label, parentAge, birth: fmtDate(birth) },
              targetCardId: parent.id,
            })
          }
        }
        // Mãe morta antes do nascimento é furo; pai pode morrer meses
        // antes — só avisa se morreu mais de um ano antes.
        if (parentDeath) {
          const gapDays = fantasyDayNumber(calendar, birth) - fantasyDayNumber(calendar, parentDeath)
          const limit = field === 'mae' ? 0 : daysPerYear(calendar)
          if (gapDays > limit) {
            push({
              key: `parent-died-before-child:${card.id}:${parent.id}:${fmtDate(parentDeath)}`,
              kind: 'parent-died-before-child',
              cardId: card.id,
              cardTitle: card.title,
              detail: { parent: parent.title, relation: label, death: fmtDate(parentDeath), birth: fmtDate(birth) },
              targetCardId: parent.id,
            })
          }
        }
      }
    }
  }

  // Evento ligado ao personagem antes de nascer / depois de morrer.
  for (const event of events) {
    if (!event.cardId) continue
    const card = byId.get(event.cardId)
    if (!card) continue
    const birth = dateProp(card, 'nascimento')
    const death = dateProp(card, 'morte')
    const when: FantasyDate = { day: event.day, month: event.month, year: event.year }
    const whenNum = fantasyDayNumber(calendar, when)
    if (birth && whenNum < fantasyDayNumber(calendar, birth)) {
      push({
        key: `event-before-birth:${card.id}:${event.id}`,
        kind: 'event-before-birth',
        cardId: card.id,
        cardTitle: card.title,
        detail: { event: event.title, date: fmtDate(when), birth: fmtDate(birth) },
      })
    }
    if (death && whenNum > fantasyDayNumber(calendar, death)) {
      push({
        key: `event-after-death:${card.id}:${event.id}`,
        kind: 'event-after-death',
        cardId: card.id,
        cardTitle: card.title,
        detail: { event: event.title, date: fmtDate(when), death: fmtDate(death) },
      })
    }
  }

  // Aparência: propriedade de olhos/cabelo citada diferente num texto
  // que menciona o personagem (outro card ou capítulo).
  const appearanceCards = cards.filter((c) =>
    Object.entries(c.properties).some(([key, value]) => {
      if (typeof value !== 'string' || !colorIn(value)) return false
      const k = normalize(key)
      return k.includes('olho') || k.includes('cabelo') || k.includes('eye') || k.includes('hair') || k.includes('aparencia') || k.includes('appearance')
    }),
  )
  if (appearanceCards.length > 0) {
    const texts: { text: string; mentions: Set<string>; cardId?: string; chapterId?: string; bookId?: string; where: string }[] = []
    for (const card of cards) {
      texts.push({ text: docText(card.content), mentions: extractMentions(card.content), cardId: card.id, where: card.title })
    }
    for (const book of listBooks(db, worldId, opts)) {
      for (const chapter of listChapters(db, book.id, opts)) {
        texts.push({
          text: chapter.content,
          mentions: new Set(),
          chapterId: chapter.id,
          bookId: book.id,
          where: chapter.title,
        })
      }
    }
    for (const card of appearanceCards) {
      for (const part of ['olhos', 'cabelo'] as const) {
        const propEntry = Object.entries(card.properties).find(([key, value]) => {
          if (typeof value !== 'string') return false
          const k = normalize(key)
          const v = normalize(value)
          return (
            (k.includes(part === 'olhos' ? 'olho' : 'cabelo') || v.includes(part)) && colorIn(value) !== null
          )
        })
        if (!propEntry) continue
        const expected = appearanceColorIn(String(propEntry[1]), part) ?? colorIn(String(propEntry[1]))
        if (!expected) continue
        for (const t of texts) {
          if (t.cardId === card.id) continue
          const mentionsCard = t.mentions.has(card.id) || normalize(t.text).includes(normalize(card.title))
          if (!mentionsCard) continue
          const found = appearanceColorIn(t.text, part)
          if (found && found !== expected) {
            push({
              key: `appearance:${card.id}:${part}:${expected}:${found}:${t.cardId ?? t.chapterId}`,
              kind: 'appearance-mismatch',
              cardId: card.id,
              cardTitle: card.title,
              detail: { part, expected, found, where: t.where },
              targetCardId: t.cardId,
              targetChapterId: t.chapterId,
              targetBookId: t.bookId,
            })
            break // um aviso por parte basta
          }
        }
      }
    }
  }

  // Dispensa guardada ("foi de propósito") some da lista.
  const dismissed = dismissedContradictionKeys(db, worldId)
  return out.filter((c) => !dismissed.has(c.key))
}

export function dismissedContradictionKeys(db: SqliteDatabase, worldId: string): Set<string> {
  const exists =
    (db.prepare(`SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'contradiction_dismissals'`).get() as { n: number }).n > 0
  if (!exists) return new Set()
  const rows = db.prepare(`SELECT key FROM contradiction_dismissals WHERE world_id = ?`).all(worldId) as { key: string }[]
  return new Set(rows.map((r) => String(r.key)))
}

export function dismissContradiction(db: SqliteDatabase, worldId: string, key: string): void {
  db.prepare(
    `INSERT OR IGNORE INTO contradiction_dismissals (world_id, key, created_at) VALUES (?, ?, ?)`,
  ).run(worldId, key, Date.now())
}

export function restoreContradiction(db: SqliteDatabase, worldId: string, key: string): void {
  db.prepare(`DELETE FROM contradiction_dismissals WHERE world_id = ? AND key = ?`).run(worldId, key)
}

/* ---------------- árvore de família ---------------- */

/**
 * Monta a árvore a partir dos campos Pai/Mãe/Cônjuge. Geração = maior
 * profundidade de pais conhecida (ciclo não trava: visita uma vez).
 * Ordem de desenho: raízes e filhos em profundidade, cônjuge ao lado.
 * Personagem sem família nenhuma fica fora (a tela avisa como ligar).
 */
export function buildFamilyTree(db: SqliteDatabase, worldId: string, opts?: PlayerViewOptions): FamilyTree {
  const cards = listCards(db, worldId, undefined, opts)
  const types = listCardTypes(db, worldId)
  const personTypeIds = new Set(types.filter((t) => t.icon === 'user').map((t) => t.id))
  const byId = new Map(cards.map((c) => [c.id, c]))

  const familyOf = (card: Card) => ({
    fatherId: cardProp(card, 'pai'),
    motherId: cardProp(card, 'mae'),
    spouseId: cardProp(card, 'conjuge'),
  })
  const involved = new Set<string>()
  for (const card of cards) {
    const f = familyOf(card)
    const refs = [f.fatherId, f.motherId, f.spouseId].filter((id): id is string => !!id && byId.has(id))
    if (refs.length > 0) {
      involved.add(card.id)
      for (const id of refs) involved.add(id)
    }
  }
  const members = cards.filter((c) => involved.has(c.id) && (personTypeIds.has(c.typeId ?? '') || involved.has(c.id)))

  const generation = new Map<string, number>()
  const genOf = (id: string, seen: Set<string>): number => {
    const memo = generation.get(id)
    if (memo !== undefined) return memo
    if (seen.has(id)) return 0
    seen.add(id)
    const card = byId.get(id)
    if (!card) return 0
    const f = familyOf(card)
    const parents = [f.fatherId, f.motherId].filter((p): p is string => !!p && byId.has(p) && p !== id)
    const gen = parents.length === 0 ? 0 : Math.max(...parents.map((p) => genOf(p, seen))) + 1
    generation.set(id, gen)
    return gen
  }
  for (const card of members) genOf(card.id, new Set())
  // Cônjuges na mesma geração (a maior dos dois).
  for (const card of members) {
    const spouseId = familyOf(card).spouseId
    if (spouseId && generation.has(spouseId)) {
      const g = Math.max(generation.get(card.id) ?? 0, generation.get(spouseId) ?? 0)
      generation.set(card.id, g)
      generation.set(spouseId, g)
    }
  }

  // Ordem: por geração, agrupando filhos depois dos pais (DFS das raízes).
  const childrenOf = new Map<string, string[]>()
  for (const card of members) {
    const f = familyOf(card)
    for (const parentId of [f.fatherId, f.motherId]) {
      if (parentId && byId.has(parentId)) {
        const list = childrenOf.get(parentId) ?? []
        if (!list.includes(card.id)) list.push(card.id)
        childrenOf.set(parentId, list)
      }
    }
  }
  const order = new Map<string, number>()
  let counter = 0
  const visited = new Set<string>()
  const visit = (id: string) => {
    if (visited.has(id)) return
    visited.add(id)
    order.set(id, counter++)
    const card = byId.get(id)
    const spouseId = card ? familyOf(card).spouseId : null
    if (spouseId && byId.has(spouseId) && !visited.has(spouseId)) {
      visited.add(spouseId)
      order.set(spouseId, counter++)
    }
    for (const childId of childrenOf.get(id) ?? []) visit(childId)
    if (spouseId) for (const childId of childrenOf.get(spouseId) ?? []) visit(childId)
  }
  const roots = members
    .filter((c) => (generation.get(c.id) ?? 0) === 0)
    .sort((a, b) => a.title.localeCompare(b.title))
  for (const root of roots) visit(root.id)
  for (const card of members) visit(card.id)

  const nodes: FamilyNode[] = members.map((card) => {
    const f = familyOf(card)
    return {
      cardId: card.id,
      title: card.title,
      coverMediaId: card.coverMediaId,
      coverAdjust: coverAdjustOf(card.properties),
      typeId: card.typeId,
      birthYear: dateProp(card, 'nascimento')?.year ?? null,
      deathYear: dateProp(card, 'morte')?.year ?? null,
      fatherId: f.fatherId && byId.has(f.fatherId) ? f.fatherId : null,
      motherId: f.motherId && byId.has(f.motherId) ? f.motherId : null,
      spouseId: f.spouseId && byId.has(f.spouseId) ? f.spouseId : null,
      generation: generation.get(card.id) ?? 0,
      order: order.get(card.id) ?? 0,
    }
  })
  nodes.sort((a, b) => a.generation - b.generation || a.order - b.order)
  return { nodes }
}

export { repeatedWords, SYNONYMS } from './repeatedWords'
