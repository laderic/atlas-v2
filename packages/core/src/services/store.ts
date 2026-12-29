import type { SqliteDatabase } from '../db/database'
import { translate, type Locale } from '../locales'
import { extractMentions, extractTags, normalizeContentDoc, normalizeTag } from './content'
import { cleanAliases } from './autoLink'
import { playerCard, playerCards, secretCardIds, type PlayerViewOptions } from './secrets'
import { isUniqueItem } from './inventory'
import { parseJson, toJson } from '../parseJson'
import { parseBirthdayValue } from './calendar'
import { createCardVersion, getCardVersion, latestCardVersion, maybeCreateCardVersion, snapshotOf, snapshotsEqual } from './cardVersions'
import type { Card, CardContent, CardField, CardFilters, CardPatch, CardSummary, CardType, CardTypeInput, Folder, FolderInput, World, WorldStats, WorldTheme } from '../types'
import { cardsToSummaries } from './cardSummary'
import { cleanCardDecor, hasDecor } from './cardDecor'
import { cleanCoverAdjust, hasCoverAdjust } from './coverAdjust'

export function newId(): string {
  return crypto.randomUUID()
}

function now(): number {
  return Date.now()
}

/* ---------------- busca (FTS5) ---------------- */

/**
 * O índice é mantido DENTRO da mesma transação da escrita do card
 * (revisão, item 6). Nunca fora dela.
 */
/**
 * Tabelas virtuais FTS5 não suportam UPSERT (`ON CONFLICT`) nem têm UNIQUE
 * em `entity_id` para o `OR REPLACE` detectar conflito. O padrão é
 * delete + insert — sempre dentro da mesma transação da escrita do card.
 */
export function indexCard(db: SqliteDatabase, card: Card): void {
  const body = JSON.stringify(card.content) + ' ' + JSON.stringify(card.properties) + ' ' + (card.aliases ?? []).join(' ')
  db.prepare(`DELETE FROM search_index WHERE entity_type = 'card' AND entity_id = ?`).run(card.id)
  db.prepare(
    `INSERT INTO search_index (entity_type, entity_id, world_id, title, body)
     VALUES ('card', ?, ?, ?, ?)`,
  ).run(card.id, card.worldId, card.title, body)
}

export function removeFromIndex(db: SqliteDatabase, cardId: string): void {
  db.prepare(`DELETE FROM search_index WHERE entity_id = ?`).run(cardId)
}

/** Reconstrói o índice do zero; usado na abertura se órfãos/faltantes forem detectados. Devolve quantos cards foram indexados. */
export function rebuildSearchIndex(db: SqliteDatabase): number {
  let indexed = 0
  db.transaction(() => {
    db.exec(`DELETE FROM search_index`)
    const rows = db.prepare(`SELECT * FROM cards`).all() as Record<string, unknown>[]
    for (const row of rows) {
      indexCard(db, rowToCard(row))
      indexed++
    }
  })()
  return indexed
}

/** Verifica órfãos e faltantes por conteúdo, não só por contagem (revisão, item 6). */
export function searchIndexIsHealthy(db: SqliteDatabase): boolean {
  const missing = (
    db.prepare(
      `SELECT COUNT(*) AS n FROM cards c LEFT JOIN search_index s ON s.entity_id = c.id WHERE s.entity_id IS NULL`,
    ).get() as { n: number }
  ).n
  const orphan = (
    db.prepare(
      `SELECT COUNT(*) AS n FROM search_index s LEFT JOIN cards c ON c.id = s.entity_id WHERE c.id IS NULL`,
    ).get() as { n: number }
  ).n
  return missing === 0 && orphan === 0
}

/* ---------------- mundos ---------------- */

export function listWorlds(db: SqliteDatabase): World[] {
  const rows = db.prepare(`SELECT * FROM worlds ORDER BY updated_at DESC`).all() as Record<string, unknown>[]
  return rows.map(rowToWorld)
}

export function getWorld(db: SqliteDatabase, id: string): World | null {
  const row = db.prepare(`SELECT * FROM worlds WHERE id = ?`).get(id) as Record<string, unknown> | undefined
  return row ? rowToWorld(row) : null
}

/** Propriedade dos itens: Único (um dono por vez) ou Muitos (podem ser de vários). */
export const QTY_FIELD: CardField = { key: 'quantidade', label: 'Quantidade', kind: 'select', options: ['Único', 'Muitos'] }

/** `true` quando o nome do tipo é Item (ignora maiúsculas e espaços). */
export function isItemTypeName(name: string): boolean {
  return name.trim().toLowerCase() === 'item'
}

/**
 * Regra da quantidade (0.2.2): o campo `quantidade` só existe no tipo Item.
 * Em qualquer outro tipo ele é removido do schema; no Item, é acrescentado
 * se faltar. O dado antigo de um card que não é Item continua no banco
 * (ver `cleanProperties`), só não aparece mais no editor.
 */
export function applyQuantityRule(name: string, schema: CardType['schema']): CardType['schema'] {
  const without = schema.filter((f) => f.key !== QTY_FIELD.key)
  if (!isItemTypeName(name)) return without
  if (without.some((f) => f.key === QTY_FIELD.key)) return without
  return [...without, QTY_FIELD]
}

/**
 * Normaliza os schemas de todos os tipos de um banco já existente: tira a
 * quantidade dos tipos que não são Item e põe no Item se faltar. É o que
 * corrige os mundos do Atlas antigo, cujos tipos ganharam a quantidade em
 * todos eles. Idempotente e sem apagar dados de cards.
 */
export function normalizeQuantityField(db: SqliteDatabase): void {
  const rows = db.prepare(`SELECT id, name, schema FROM card_types`).all() as Record<string, unknown>[]
  const update = db.prepare(`UPDATE card_types SET schema = ? WHERE id = ?`)
  for (const row of rows) {
    const schema = parseJson<CardType['schema']>(row.schema as string, [])
    const next = applyQuantityRule(String(row.name), schema)
    if (JSON.stringify(next) !== JSON.stringify(schema)) {
      update.run(toJson(next), row.id)
    }
  }
}

/**
 * Normaliza os tipos vindos do Atlas antigo (0.2.3), sem apagar dados:
 * - "Desconhecido" some: os cards dele passam a "Sem tipo" (type_id NULL).
 *   Era o tipo que o antigo usava para cards criados a partir de menções —
 *   na v2 ele é igual ao "Sem tipo", então não faz sentido existir.
 * - "Lendas/Conhecimentos" vira DOIS tipos: "Lendas" e "Conhecimentos".
 *   Cada card vai para um deles pelo que ele já diz de si: tag "lenda" ou
 *   título/texto com "lenda" → Lendas; tag "conhecimento" ou título/texto
 *   com "conhecimento" → Conhecimentos; sem nenhum sinal, vai para Lendas
 *   (o usuário pode trocar o tipo depois, dentro do editor do card).
 * Idempotente: rodar de novo não faz nada (os tipos antigos já sumiram).
 */
export function normalizeLegacyTypes(db: SqliteDatabase): void {
  const rows = db.prepare(`SELECT id, world_id, name, icon, color, schema FROM card_types`).all() as Record<string, unknown>[]
  for (const row of rows) {
    const name = String(row.name)
    const lower = name.trim().toLowerCase()
    if (lower === 'desconhecido') {
      db.transaction(() => {
        db.prepare(`UPDATE cards SET type_id = NULL WHERE type_id = ?`).run(row.id)
        db.prepare(`DELETE FROM card_types WHERE id = ?`).run(row.id)
      })()
      continue
    }
    if (lower === 'lendas/conhecimentos' || lower === 'lendas e conhecimentos' || lower === 'lendas & conhecimentos') {
      const worldId = String(row.world_id)
      const schema = parseJson<CardType['schema']>(row.schema as string, [])
      const findOrCreate = (typeName: string, icon: string): string => {
        const existing = db.prepare(`SELECT id FROM card_types WHERE world_id = ? AND LOWER(TRIM(name)) = ?`).get(worldId, typeName.toLowerCase()) as { id: string } | undefined
        if (existing) return String(existing.id)
        const id = newId()
        db.prepare(`INSERT INTO card_types (id, world_id, name, icon, color, schema) VALUES (?, ?, ?, ?, ?, ?)`).run(
          id, worldId, typeName, icon, (row.color as string | null) ?? '#9a9cab', toJson(applyQuantityRule(typeName, schema)),
        )
        return id
      }
      db.transaction(() => {
        const lendasId = findOrCreate('Lendas', 'book-open')
        const conhecimentosId = findOrCreate('Conhecimentos', 'scroll')
        const cards = db.prepare(`SELECT id, title, content FROM cards WHERE type_id = ?`).all(row.id) as Record<string, unknown>[]
        const update = db.prepare(`UPDATE cards SET type_id = ? WHERE id = ?`)
        for (const card of cards) {
          const tags = extractTags(parseJson<Record<string, unknown>>(card.content as string, {}))
          const text = `${String(card.title)} ${tags.join(' ')}`.toLowerCase()
          const isLenda = tags.some((t) => t.startsWith('lenda')) || /\blenda/.test(text)
          const isConhecimento = tags.some((t) => t.startsWith('conhecimento')) || /\bconhecimento/.test(text)
          update.run(isConhecimento && !isLenda ? conhecimentosId : lendasId, card.id)
        }
        db.prepare(`DELETE FROM card_types WHERE id = ?`).run(row.id)
      })()
    }
  }
}

/**
 * Normaliza as menções já salvas nos cards (0.2.5): separa menções grudadas
 * ("@Mago@Elkasia" → "@Mago @Elkasia") e tira as duplicadas do mesmo
 * parágrafo, sem apagar texto digitado. Corrige os cards que já nasceram
 * com o bug (ex.: "Vicente Viscond") na abertura do app. Idempotente.
 * Também resincroniza os links, caso uma duplicata removida fosse de um
 * card diferente com o mesmo título.
 */
export function normalizeMentionContent(db: SqliteDatabase): void {
  const rows = db.prepare(`SELECT id, content FROM cards`).all() as Record<string, unknown>[]
  const update = db.prepare(`UPDATE cards SET content = ? WHERE id = ?`)
  for (const row of rows) {
    const parsed = parseJson<CardContent | null>(String(row.content ?? ''), null)
    if (!parsed) continue
    const next = normalizeContentDoc(parsed)
    if (JSON.stringify(next) !== JSON.stringify(parsed)) {
      db.transaction(() => {
        update.run(toJson(next), row.id)
        const card = getCard(db, String(row.id))
        if (card) syncCardLinks(db, card)
      })()
    }
  }
}

/**
 * Garante os tipos padrão atuais em TODOS os mundos (0.2.4): os tipos
 * padrão só eram criados em mundos novos, então mundos antigos (da v1 ou
 * de versões anteriores) nunca ganhavam os tipos novos (Magia, Doença,
 * Idioma, Flora, Artefatos, Profissão, Religião, Lendas e Conhecimentos
 * separados). Adiciona os que faltam — com ícone, cor e campos — sem
 * duplicar os que já existem (comparação por nome, sem
 * maiúsculas/minúsculas) e sem apagar tipos customizados nem cards.
 * Idempotente: rodar de novo não faz nada.
 */
export function ensureDefaultCardTypes(db: SqliteDatabase): void {
  const worlds = db.prepare(`SELECT id FROM worlds`).all() as { id: string }[]
  // Casa pelo ÍCONE (0.6.7), nunca pelo nome: mundos criados em inglês
  // têm os tipos com o nome em inglês, e casar por nome duplicaria os
  // tipos. Cada tipo padrão tem um ícone único.
  const find = db.prepare(`SELECT id FROM card_types WHERE world_id = ? AND icon = ?`)
  const ins = db.prepare(
    `INSERT INTO card_types (id, world_id, name, icon, color, schema) VALUES (?, ?, ?, ?, ?, ?)`,
  )
  for (const world of worlds) {
    for (const t of DEFAULT_CARD_TYPES) {
      if (find.get(world.id, t.icon)) continue
      ins.run(newId(), world.id, t.name, t.icon, t.color, toJson(applyQuantityRule(t.name, t.schema)))
    }
  }
  // 0.4.4: mundos antigos JÁ TÊM os tipos — mas o schema deles não ganha
  // os campos novos sozinho (ex.: 'nascimento' no Personagem, que só
  // existia em mundos criados depois). Completa os campos que faltam em
  // cada tipo padrão existente, sem apagar os campos que já estão lá nem
  // os tipos customizados. Idempotente: rodar de novo não faz nada.
  const existing = db.prepare(`SELECT id, name, icon, schema FROM card_types`).all() as Record<string, unknown>[]
  const update = db.prepare(`UPDATE card_types SET schema = ? WHERE id = ?`)
  for (const row of existing) {
    const def = DEFAULT_CARD_TYPES.find((t) => t.icon === String(row.icon))
    if (!def) continue
    const schema = parseJson<CardType['schema']>(String(row.schema ?? '[]'), [])
    const keys = new Set(schema.map((f) => f.key))
    // Campo novo entra no idioma do mundo (1.0.36): tipo nomeado em
    // inglês ganha o rótulo em inglês, não em português.
    const locale: Locale = String(row.name) === translate('en', `cardtype.${def.key}.name`) ? 'en' : 'pt-BR'
    const missing = def.schema
      .filter((f) => !keys.has(f.key))
      .map((f) =>
        f.key === QTY_FIELD.key
          ? f
          : { ...f, label: translate(locale, `cardtype.${def.key}.field.${f.key}`) },
      )
    if (missing.length === 0) continue
    update.run(toJson([...schema, ...missing]), row.id)
  }
}

/** Tipos padrão de um mundo novo — os mesmos do Atlas antigo. */
export const DEFAULT_CARD_TYPES: { key: string; name: string; icon: string; color: string; schema: CardType['schema'] }[] = [
  { key: 'personagem', name: 'Personagem', icon: 'user', color: '#e0a96d', schema: [
    { key: 'titulo', label: 'Título', kind: 'text' },
    { key: 'idade', label: 'Idade', kind: 'number' },
    { key: 'nascimento', label: 'Nascimento', kind: 'date' },
    { key: 'morte', label: 'Morte', kind: 'date' },
    { key: 'pai', label: 'Pai', kind: 'card' },
    { key: 'mae', label: 'Mãe', kind: 'card' },
    { key: 'conjuge', label: 'Cônjuge', kind: 'card' },
    { key: 'ocupacao', label: 'Ocupação', kind: 'text' },
    { key: 'aparencia', label: 'Aparência', kind: 'text' },
    // Personagem profundo (1.0.36): o que move, o que trava e para
    // onde ele vai — mundos antigos ganham os campos pelo ensure.
    { key: 'motivacao', label: 'Motivação', kind: 'text' },
    { key: 'medo', label: 'Medo', kind: 'text' },
    { key: 'segredo', label: 'Segredo do personagem', kind: 'text' },
    { key: 'arco', label: 'Arco', kind: 'text' },
    { key: 'passado', label: 'Passado', kind: 'text' },
    { key: 'habitos', label: 'Hábitos', kind: 'text' },
    { key: 'comportamento', label: 'Comportamento', kind: 'text' },
  ] },
  { key: 'lugar', name: 'Lugar', icon: 'map-pin', color: '#7fb7a4', schema: [
    { key: 'regiao', label: 'Região', kind: 'text' },
    { key: 'populacao', label: 'População', kind: 'number' },
  ] },
  { key: 'faccao', name: 'Facção', icon: 'flag', color: '#b58ad6', schema: [
    { key: 'lider', label: 'Líder', kind: 'text' },
    { key: 'sede', label: 'Sede', kind: 'text' },
  ] },
  { key: 'item', name: 'Item', icon: 'gem', color: '#e0c76d', schema: [
    { key: 'raridade', label: 'Raridade', kind: 'text' },
    { key: 'valor', label: 'Valor', kind: 'number' },
    QTY_FIELD,
  ] },
  { key: 'criatura', name: 'Criatura', icon: 'paw-print', color: '#e07a6b', schema: [
    { key: 'habitat', label: 'Habitat', kind: 'text' },
    { key: 'perigo', label: 'Nível de perigo', kind: 'number' },
  ] },
  { key: 'lendas', name: 'Lendas', icon: 'book-open', color: '#c9a86a', schema: [
    { key: 'origem', label: 'Origem', kind: 'text' },
  ] },
  { key: 'conhecimentos', name: 'Conhecimentos', icon: 'scroll', color: '#8fb7d6', schema: [
    { key: 'fonte', label: 'Fonte', kind: 'text' },
  ] },
  { key: 'magia', name: 'Magia', icon: 'sparkles', color: '#a78bfa', schema: [
    { key: 'tipo', label: 'Tipo', kind: 'text' },
    { key: 'elemento', label: 'Elemento', kind: 'text' },
    { key: 'efeito', label: 'Efeito', kind: 'text' },
    { key: 'custo', label: 'Custo', kind: 'text' },
    { key: 'dificuldade', label: 'Dificuldade', kind: 'text' },
  ] },
  { key: 'doenca', name: 'Doença', icon: 'pill', color: '#e8a33d', schema: [
    { key: 'sintomas', label: 'Sintomas', kind: 'text' },
    { key: 'transmissao', label: 'Transmissão', kind: 'text' },
    { key: 'cura', label: 'Cura', kind: 'text' },
    { key: 'letalidade', label: 'Letalidade', kind: 'text' },
  ] },
  { key: 'idioma', name: 'Idioma', icon: 'languages', color: '#6ea8d8', schema: [
    { key: 'alfabeto', label: 'Alfabeto', kind: 'text' },
    { key: 'falado_por', label: 'Falado por', kind: 'text' },
    { key: 'origem', label: 'Origem', kind: 'text' },
  ] },
  { key: 'flora', name: 'Flora', icon: 'leaf', color: '#7fb069', schema: [
    { key: 'habitat', label: 'Habitat', kind: 'text' },
    { key: 'uso', label: 'Uso', kind: 'text' },
    { key: 'efeito', label: 'Efeito', kind: 'text' },
    { key: 'raridade', label: 'Raridade', kind: 'text' },
  ] },
  { key: 'artefatos', name: 'Artefatos', icon: 'shield', color: '#d4af37', schema: [
    { key: 'poder', label: 'Poder', kind: 'text' },
    { key: 'origem', label: 'Origem', kind: 'text' },
    { key: 'dono_atual', label: 'Dono atual', kind: 'text' },
    { key: 'estado', label: 'Estado', kind: 'text' },
  ] },
  { key: 'profissao', name: 'Profissão', icon: 'briefcase', color: '#b08968', schema: [
    { key: 'funcao', label: 'Função', kind: 'text' },
    { key: 'ferramentas', label: 'Ferramentas', kind: 'text' },
    { key: 'requisitos', label: 'Requisitos', kind: 'text' },
  ] },
  { key: 'religiao', name: 'Religião', icon: 'temple', color: '#e5d3a1', schema: [
    { key: 'divindade', label: 'Divindade', kind: 'text' },
    { key: 'crenca', label: 'Crença', kind: 'text' },
    { key: 'rituais', label: 'Rituais', kind: 'text' },
    { key: 'simbolo', label: 'Símbolo', kind: 'text' },
  ] },
]

/**
 * Chave estável do tipo de card a partir do nome dele, em pt-BR ou en
 * (0.6.7): os modelos de ficha guardam os tipos em português, mas o tipo
 * do card pode estar nomeado em inglês (mundos novos). Tipo criado pelo
 * usuário (sem chave) devolve `null`.
 */
export function cardTypeKeyFromName(name: string): string | null {
  for (const t of DEFAULT_CARD_TYPES) {
    if (t.name === name) return t.key
    if (translate('en', `cardtype.${t.key}.name`) === name) return t.key
  }
  return null
}

/**
 * Tipos padrão no idioma (0.6.7): mesmo `key`/ícone/cor/schema do
 * `DEFAULT_CARD_TYPES`, mas com nome e rótulos dos campos traduzidos.
 * Usado só na criação de mundos NOVOS — mundos que já existem mantêm os
 * nomes que já têm gravados.
 */
export function defaultCardTypes(locale: Locale): { key: string; name: string; icon: string; color: string; schema: CardType['schema'] }[] {
  return DEFAULT_CARD_TYPES.map((t) => ({
    key: t.key,
    name: translate(locale, `cardtype.${t.key}.name`),
    icon: t.icon,
    color: t.color,
    schema: t.schema.map((f) => {
      if (f.key === QTY_FIELD.key) {
        return {
          ...f,
          label: translate(locale, 'cardtype.item.field.quantidade'),
          options: [
            translate(locale, 'cardtype.item.field.quantidade.option.single'),
            translate(locale, 'cardtype.item.field.quantidade.option.many'),
          ],
        }
      }
      return { ...f, label: translate(locale, `cardtype.${t.key}.field.${f.key}`) }
    }),
  }))
}

export function createWorld(db: SqliteDatabase, input: { name: string; description?: string; theme?: WorldTheme; locale?: Locale }): World {
  const world: World = {
    id: newId(),
    name: input.name.trim(),
    description: input.description ?? null,
    coverMediaId: null,
    theme: input.theme ?? 'dark',
    settings: {},
    createdAt: now(),
    updatedAt: now(),
  }
  if (!world.name) throw new Error('world-name-required')
  db.transaction(() => {
    db.prepare(
      `INSERT INTO worlds (id, name, description, theme, settings, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(world.id, world.name, world.description, world.theme, toJson(world.settings), world.createdAt, world.updatedAt)
    // Mundo novo já nasce com os tipos padrão — sem eles, o criador teria
    // que configurar tudo antes do primeiro card. No idioma escolhido
    // (0.6.7): mundos novos em inglês nascem com os tipos em inglês.
    const ins = db.prepare(
      `INSERT INTO card_types (id, world_id, name, icon, color, schema) VALUES (?, ?, ?, ?, ?, ?)`,
    )
    for (const t of defaultCardTypes(input.locale ?? 'pt-BR')) {
      ins.run(newId(), world.id, t.name, t.icon, t.color, toJson(t.schema))
    }
  })()
  return world
}

export function updateWorld(db: SqliteDatabase, id: string, patch: Partial<Pick<World, 'name' | 'description' | 'theme' | 'coverMediaId'>>): World {
  const existing = db.prepare(`SELECT * FROM worlds WHERE id = ?`).get(id) as Record<string, unknown> | undefined
  if (!existing) throw new Error('world-not-found')
  const world = { ...rowToWorld(existing), ...patch, updatedAt: now() }
  if (!world.name.trim()) throw new Error('world-name-required')
  world.name = world.name.trim()
  // A capa referencia a mídia: recusar um id que não existe, em vez de
  // deixar o SQLite estourar com "FOREIGN KEY constraint failed".
  if (world.coverMediaId) {
    const media = db.prepare(`SELECT id FROM media WHERE id = ?`).get(world.coverMediaId)
    if (!media) throw new Error('cover-media-not-found')
  }
  db.prepare(`UPDATE worlds SET name = ?, description = ?, cover_media_id = ?, theme = ?, updated_at = ? WHERE id = ?`).run(
    world.name, world.description, world.coverMediaId, world.theme, world.updatedAt, id,
  )
  return world
}

export function removeWorld(db: SqliteDatabase, id: string): void {
  // Excluir o mundo apaga a mídia junto (FK CASCADE) — sem órfãos.
  db.prepare(`DELETE FROM worlds WHERE id = ?`).run(id)
}

/** Contagens por tipo e cards recentes — o painel da home do mundo. */
export function getWorldStats(db: SqliteDatabase, worldId: string, opts?: PlayerViewOptions): WorldStats {
  const world = getWorld(db, worldId)
  if (!world) throw new Error('world-not-found')
  // No modo jogador (0.6.28) as contagens também escondem os cards
  // secretos — nem o número total pode denunciar quantos existem.
  const secretClause = opts?.playerMode ? ' AND secret = 0' : ''
  const totalCards = (db.prepare(`SELECT COUNT(*) AS n FROM cards WHERE world_id = ?${secretClause}`).get(worldId) as { n: number }).n
  const totalTypes = (db.prepare(`SELECT COUNT(*) AS n FROM card_types WHERE world_id = ?`).get(worldId) as { n: number }).n
  const totalFolders = (db.prepare(`SELECT COUNT(*) AS n FROM folders WHERE world_id = ?`).get(worldId) as { n: number }).n
  const byTypeRows = db
    .prepare(
      `SELECT c.type_id AS type_id, t.name AS name, t.color AS color, COUNT(*) AS n
       FROM cards c LEFT JOIN card_types t ON t.id = c.type_id
       WHERE c.world_id = ?${opts?.playerMode ? ' AND c.secret = 0' : ''} GROUP BY c.type_id ORDER BY n DESC`,
    )
    .all(worldId) as { type_id: string | null; name: string | null; color: string | null; n: number }[]
  // Uma leitura só para recentes/fixados/destaques (0.6.63, item 15):
  // antes eram três leituras de todos os cards, com texto inteiro.
  const cards = listCardSummaries(db, worldId, undefined, opts)
  return {
    worldId,
    totalCards,
    totalTypes,
    totalFolders,
    byType: byTypeRows.map((r) => ({
      typeId: r.type_id,
      name: r.name ?? 'Sem tipo',
      color: r.color,
      count: r.n,
    })),
    recent: cards.slice(0, 5),
    // Fixados primeiro por atualização; destaques são os cards com capa.
    pinned: cards.filter((c) => c.pinned).slice(0, 8),
    featured: cards.filter((c) => c.coverMediaId !== null).slice(0, 6),
  }
}

/* ---------------- tipos de card ---------------- */

export function rowToCardType(row: Record<string, unknown>): CardType {
  return {
    id: String(row.id),
    worldId: String(row.world_id),
    name: String(row.name),
    icon: (row.icon as string | null) ?? null,
    color: (row.color as string | null) ?? null,
    schema: parseJson<CardType['schema']>(row.schema as string, []),
  }
}

const FIELD_KINDS = new Set(['text', 'number', 'select', 'card', 'chips'])

function cleanSchema(schema: CardType['schema'] | undefined): CardType['schema'] {
  if (!schema) return []
  const out: CardType['schema'] = []
  const seen = new Set<string>()
  for (const f of schema) {
    if (!f || typeof f.key !== 'string' || !f.key.trim() || typeof f.label !== 'string' || !f.label.trim()) continue
    if (!FIELD_KINDS.has(f.kind)) continue
    if (seen.has(f.key)) continue
    seen.add(f.key)
    out.push({ key: f.key.trim(), label: f.label.trim(), kind: f.kind, options: f.kind === 'select' ? (f.options ?? []) : undefined })
  }
  return out
}

export function listCardTypes(db: SqliteDatabase, worldId: string): CardType[] {
  // Mundos antigos ganham os tipos padrão que faltam (0.2.4) — a lista
  // se autocura, então a UI sempre mostra os tipos atuais.
  ensureDefaultCardTypes(db)
  const rows = db.prepare(`SELECT * FROM card_types WHERE world_id = ? ORDER BY name COLLATE NOCASE`).all(worldId) as Record<string, unknown>[]
  return rows.map(rowToCardType)
}

export function createCardType(db: SqliteDatabase, input: { worldId: string } & CardTypeInput): CardType {
  const name = input.name.trim()
  if (!name) throw new Error('card-type-name-required')
  const world = getWorld(db, input.worldId)
  if (!world) throw new Error('world-not-found')
  const type: CardType = {
    id: newId(),
    worldId: input.worldId,
    name,
    icon: input.icon ?? null,
    color: input.color ?? null,
    // A quantidade só existe no tipo Item (0.2.2).
    schema: applyQuantityRule(name, cleanSchema(input.schema)),
  }
  db.prepare(`INSERT INTO card_types (id, world_id, name, icon, color, schema) VALUES (?, ?, ?, ?, ?, ?)`).run(
    type.id, type.worldId, type.name, type.icon, type.color, toJson(type.schema),
  )
  return type
}

export function updateCardType(db: SqliteDatabase, id: string, patch: Partial<CardTypeInput>): CardType {
  const row = db.prepare(`SELECT * FROM card_types WHERE id = ?`).get(id) as Record<string, unknown> | undefined
  if (!row) throw new Error('card-type-not-found')
  const type = rowToCardType(row)
  if (patch.name !== undefined) {
    type.name = patch.name.trim()
    if (!type.name) throw new Error('card-type-name-required')
  }
  if (patch.icon !== undefined) type.icon = patch.icon
  if (patch.color !== undefined) type.color = patch.color
  if (patch.schema !== undefined) type.schema = applyQuantityRule(type.name, cleanSchema(patch.schema))
  else if (patch.name !== undefined) type.schema = applyQuantityRule(type.name, type.schema)
  db.prepare(`UPDATE card_types SET name = ?, icon = ?, color = ?, schema = ? WHERE id = ?`).run(
    type.name, type.icon, type.color, toJson(type.schema), id,
  )
  return type
}

export function removeCardType(db: SqliteDatabase, id: string): void {
  // Cards com esse tipo ficam "Sem tipo" (FK ON DELETE SET NULL).
  db.prepare(`DELETE FROM card_types WHERE id = ?`).run(id)
}

/* ---------------- pastas ---------------- */

export function rowToFolder(row: Record<string, unknown>): Folder {
  return {
    id: String(row.id),
    worldId: String(row.world_id),
    parentId: (row.parent_id as string | null) ?? null,
    scope: String(row.scope),
    name: String(row.name),
    color: (row.color as string | null) ?? null,
    position: Number(row.position),
  }
}

export function listFolders(db: SqliteDatabase, worldId: string, scope = 'cards'): Folder[] {
  const rows = db.prepare(`SELECT * FROM folders WHERE world_id = ? AND scope = ? ORDER BY position, name COLLATE NOCASE`).all(worldId, scope) as Record<string, unknown>[]
  return rows.map(rowToFolder)
}

export function createFolder(db: SqliteDatabase, input: { worldId: string; scope?: string } & FolderInput): Folder {
  const name = input.name.trim()
  if (!name) throw new Error('folder-name-required')
  const world = getWorld(db, input.worldId)
  if (!world) throw new Error('world-not-found')
  const scope = input.scope ?? 'cards'
  if (input.parentId) {
    const parent = db.prepare(`SELECT * FROM folders WHERE id = ? AND world_id = ?`).get(input.parentId, input.worldId)
    if (!parent) throw new Error('folder-parent-not-found')
  }
  const maxPos = (db.prepare(`SELECT MAX(position) AS m FROM folders WHERE world_id = ? AND scope = ?`).get(input.worldId, scope) as { m: number | null }).m
  const folder: Folder = {
    id: newId(),
    worldId: input.worldId,
    parentId: input.parentId ?? null,
    scope,
    name,
    color: input.color ?? null,
    position: (maxPos ?? -1) + 1,
  }
  db.prepare(`INSERT INTO folders (id, world_id, parent_id, scope, name, color, position) VALUES (?, ?, ?, ?, ?, ?, ?)`).run(
    folder.id, folder.worldId, folder.parentId, folder.scope, folder.name, folder.color, folder.position,
  )
  return folder
}

export function updateFolder(db: SqliteDatabase, id: string, patch: Partial<FolderInput & { position?: number }>): Folder {
  const row = db.prepare(`SELECT * FROM folders WHERE id = ?`).get(id) as Record<string, unknown> | undefined
  if (!row) throw new Error('folder-not-found')
  const folder = rowToFolder(row)
  if (patch.name !== undefined) {
    folder.name = patch.name.trim()
    if (!folder.name) throw new Error('folder-name-required')
  }
  if (patch.parentId !== undefined) {
    if (patch.parentId === id) throw new Error('folder-parent-self')
    if (patch.parentId) {
      const parent = db.prepare(`SELECT * FROM folders WHERE id = ? AND world_id = ?`).get(patch.parentId, folder.worldId)
      if (!parent) throw new Error('folder-parent-not-found')
    }
    folder.parentId = patch.parentId
  }
  if (patch.color !== undefined) folder.color = patch.color
  if (patch.position !== undefined) folder.position = patch.position
  db.prepare(`UPDATE folders SET parent_id = ?, name = ?, color = ?, position = ? WHERE id = ?`).run(
    folder.parentId, folder.name, folder.color, folder.position, id,
  )
  return folder
}

export function removeFolder(db: SqliteDatabase, id: string): void {
  // Cards na pasta ficam sem pasta (FK ON DELETE SET NULL); subpastas somem junto (CASCADE).
  db.prepare(`DELETE FROM folders WHERE id = ?`).run(id)
}

/**
 * Move uma pasta para cima ou para baixo dentro do mesmo nível (mesmo pai
 * e mesmo scope), trocando a posição com a vizinha (0.2.3). A ordem é
 * persistida no `position` — a árvore lista por `position`. Nas pontas,
 * não faz nada (devolve a pasta como está).
 */
export function moveFolder(db: SqliteDatabase, id: string, direction: 'up' | 'down'): Folder {
  const row = db.prepare(`SELECT * FROM folders WHERE id = ?`).get(id) as Record<string, unknown> | undefined
  if (!row) throw new Error('folder-not-found')
  const folder = rowToFolder(row)
  const siblings = listFolders(db, folder.worldId, folder.scope).filter((f) => f.parentId === folder.parentId)
  const idx = siblings.findIndex((f) => f.id === id)
  const other = direction === 'up' ? siblings[idx - 1] : siblings[idx + 1]
  if (!other) return folder
  db.transaction(() => {
    db.prepare(`UPDATE folders SET position = ? WHERE id = ?`).run(other.position, folder.id)
    db.prepare(`UPDATE folders SET position = ? WHERE id = ?`).run(folder.position, other.id)
  })()
  return { ...folder, position: other.position }
}

/* ---------------- cards ---------------- */

export function listCards(db: SqliteDatabase, worldId: string, filters?: CardFilters, opts?: PlayerViewOptions): Card[] {
  let sql = `SELECT * FROM cards WHERE world_id = ?`
  const params: unknown[] = [worldId]
  if (filters?.typeId !== undefined) {
    if (filters.typeId === null) sql += ` AND type_id IS NULL`
    else {
      sql += ` AND type_id = ?`
      params.push(filters.typeId)
    }
  }
  if (filters?.folderId !== undefined) {
    if (filters.folderId === null) sql += ` AND folder_id IS NULL`
    else {
      sql += ` AND folder_id = ?`
      params.push(filters.folderId)
    }
  }
  sql += ` ORDER BY updated_at DESC, rowid DESC`
  const rows = db.prepare(sql).all(...params) as Record<string, unknown>[]
  let cards = rows.map(rowToCard)
  // Tag vive no conteúdo (nós `tagMention`): filtrar em JS, após o SQL.
  if (filters?.tag) {
    const wanted = normalizeTag(filters.tag)
    cards = cards.filter((c) => extractTags(c.content).includes(wanted))
  }
  // Modo jogador (0.6.28): card secreto fora, trecho secreto fora.
  if (opts?.playerMode) cards = playerCards(cards, secretCardIds(db, worldId))
  return cards
}

/**
 * Lista leve de cards (1.0.18, Fase 4 item 19): mesmo filtro e mesma
 * ordem de `listCards`, mas devolve o resumo — sem o texto inteiro.
 * É esta lista que vai para a tela ao abrir o mundo.
 */
export function listCardSummaries(
  db: SqliteDatabase,
  worldId: string,
  filters?: CardFilters,
  opts?: PlayerViewOptions,
): CardSummary[] {
  return cardsToSummaries(listCards(db, worldId, filters, opts))
}

export function getCard(db: SqliteDatabase, id: string, opts?: PlayerViewOptions): Card | null {
  const row = db.prepare(`SELECT * FROM cards WHERE id = ?`).get(id) as Record<string, unknown> | undefined
  if (!row) return null
  const card = rowToCard(row)
  // Modo jogador (0.6.28): card secreto é como se não existisse.
  if (opts?.playerMode) return playerCard(card, secretCardIds(db, card.worldId))
  return card
}

export function createCard(
  db: SqliteDatabase,
  input: { worldId: string; title: string; typeId?: string | null; folderId?: string | null; content?: Record<string, unknown>; properties?: Record<string, unknown>; coverMediaId?: string | null; secret?: boolean; aliases?: string[] },
): Card {
  const card: Card = {
    id: newId(),
    worldId: input.worldId,
    typeId: input.typeId ?? null,
    folderId: input.folderId ?? null,
    title: input.title.trim(),
    content: input.content ?? { type: 'doc', content: [{ type: 'paragraph' }] },
    properties: input.properties ?? {},
    coverMediaId: input.coverMediaId ?? null,
    pinned: false,
    // Card novo nasce Rascunho (ainda é ideia); o usuário marca Canon
    // quando vira oficial no mundo. Cards antigos nascem Canon (v13).
    status: 'rascunho',
    aliases: cleanAliases(input.aliases),
    secret: input.secret ?? false,
    createdAt: now(),
    updatedAt: now(),
  }
  if (!card.title) throw new Error('card-title-required')
  if (card.coverMediaId) {
    const media = db.prepare(`SELECT id FROM media WHERE id = ?`).get(card.coverMediaId)
    if (!media) throw new Error('cover-media-not-found')
  }
  // Validação de `properties` contra o schema do tipo — igual ao update.
  card.properties = cleanProperties(db, card, card.properties)
  db.transaction(() => {
    db.prepare(
      `INSERT INTO cards (id, world_id, type_id, folder_id, title, content, properties, cover_media_id, pinned, status, secret, aliases, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(card.id, card.worldId, card.typeId, card.folderId, card.title, toJson(card.content), toJson(card.properties), card.coverMediaId, 0, card.status, card.secret ? 1 : 0, toJson(card.aliases), card.createdAt, card.updatedAt)
    indexCard(db, card)
    syncCardLinks(db, card)
  })()
  return card
}

/**
 * Sincroniza os links de menção de um card com o conteúdo atual.
 * Fica aqui (e não em links.ts) para não criar import circular: links.ts
 * importa o store. Sempre dentro da transação da escrita do card.
 */
export function syncCardLinks(db: SqliteDatabase, card: Card): void {
  const mentioned = extractMentions(card.content)
  db.prepare(`DELETE FROM card_links WHERE source_card_id = ? AND relation = 'mention'`).run(card.id)
  const insert = db.prepare(
    `INSERT OR IGNORE INTO card_links (source_card_id, target_card_id, relation) VALUES (?, ?, 'mention')`,
  )
  for (const targetId of mentioned) {
    if (targetId === card.id) continue
    const exists = db.prepare(`SELECT id FROM cards WHERE id = ?`).get(targetId)
    if (!exists) continue
    insert.run(card.id, targetId)
  }
}

/**
 * Atualiza um card e devolve o resumo. A validação de `properties` contra o
 * schema do tipo (revisão, item 10) é feita antes da transação.
 */
export function updateCard(db: SqliteDatabase, id: string, patch: CardPatch): Card {
  const existing = getCard(db, id)
  if (!existing) throw new Error('card-not-found')
  // O tipo efetivo pode mudar no mesmo patch das properties: validar contra
  // ele, não contra o tipo antigo (senão o campo novo seria descartado).
  const effectiveTypeId = patch.typeId !== undefined ? patch.typeId : existing.typeId
  const cleaned = cleanProperties(db, existing, patch.properties, effectiveTypeId)
  const updated: Card = {
    ...existing,
    title: patch.title !== undefined ? patch.title.trim() : existing.title,
    content: patch.content !== undefined ? patch.content : existing.content,
    properties: cleaned,
    typeId: effectiveTypeId,
    folderId: patch.folderId !== undefined ? patch.folderId : existing.folderId,
    coverMediaId: patch.coverMediaId !== undefined ? patch.coverMediaId : existing.coverMediaId,
    pinned: patch.pinned !== undefined ? patch.pinned : existing.pinned,
    status: patch.status !== undefined ? (patch.status === 'rascunho' ? 'rascunho' : 'canon') : existing.status,
    aliases: patch.aliases !== undefined ? cleanAliases(patch.aliases) : existing.aliases,
    secret: patch.secret !== undefined ? patch.secret === true : existing.secret,
    updatedAt: now(),
  }
  if (!updated.title) throw new Error('card-title-required')
  if (updated.coverMediaId) {
    const media = db.prepare(`SELECT id FROM media WHERE id = ?`).get(updated.coverMediaId)
    if (!media) throw new Error('cover-media-not-found')
  }
  db.transaction(() => {
    // Histórico de versões (0.6.1): quando o que importa mudou (título,
    // texto, propriedades ou tipo), guarda o estado ANTERIOR como versão
    // antes de aplicar a edição — com a regra anti-spam do autosave
    // (nada de uma versão por tecla).
    if (
      updated.title !== existing.title ||
      JSON.stringify(updated.content) !== JSON.stringify(existing.content) ||
      JSON.stringify(updated.properties) !== JSON.stringify(existing.properties) ||
      updated.typeId !== existing.typeId
    ) {
      maybeCreateCardVersion(db, id, snapshotOf(existing), updated.updatedAt)
    }
    db.prepare(
      `UPDATE cards SET title = ?, content = ?, properties = ?, type_id = ?, folder_id = ?, cover_media_id = ?, pinned = ?, status = ?, secret = ?, aliases = ?, updated_at = ? WHERE id = ?`,
    ).run(updated.title, toJson(updated.content), toJson(updated.properties), updated.typeId, updated.folderId, updated.coverMediaId, updated.pinned ? 1 : 0, updated.status, updated.secret ? 1 : 0, toJson(updated.aliases), updated.updatedAt, updated.id)
    indexCard(db, updated)
    syncCardLinks(db, updated)
  })()
  return updated
}

/**
 * Restaura o título, o texto, as propriedades e o tipo de uma versão num
 * card. O estado atual é guardado como versão antes (para dar para voltar
 * atrás) e a restauração cria uma versão nova com o conteúdo restaurado —
 * o histórico nunca é apagado. Pasta, capa e fixado não mudam.
 */
export function restoreCardVersion(db: SqliteDatabase, versionId: string): Card {
  const version = getCardVersion(db, versionId)
  if (!version) throw new Error('versao-not-found')
  const card = getCard(db, version.cardId)
  if (!card) throw new Error('card-not-found')
  const target = { title: version.title, content: version.content, properties: version.properties, typeId: version.typeId }
  // Já está nesse estado: nada a fazer, sem versão nova.
  if (snapshotsEqual(snapshotOf(card), target)) return card
  // O estado atual vira versão antes de ser substituído.
  const latest = latestCardVersion(db, card.id)
  if (!latest || !snapshotsEqual(latest, snapshotOf(card))) {
    createCardVersion(db, card.id, snapshotOf(card), Date.now())
  }
  const restored = updateCard(db, card.id, { title: target.title, content: target.content, properties: target.properties, typeId: target.typeId })
  // A restauração cria uma versão nova com o conteúdo restaurado.
  createCardVersion(db, card.id, snapshotOf(restored), Date.now())
  return restored
}

export function removeCard(db: SqliteDatabase, id: string): void {
  db.transaction(() => {
    db.prepare(`DELETE FROM cards WHERE id = ?`).run(id)
    // As versões morrem com o card (o card não existe mais para voltar).
    db.prepare(`DELETE FROM card_versions WHERE card_id = ?`).run(id)
    removeFromIndex(db, id)
  })()
}

// Reexportado para quem importa do store (o renderer usa o browser.ts).
export { inventoryCandidates, inventoryOf } from './inventory'

/** Valida um inventário: só ids de cards Item existentes (e a regra do único). */
function cleanInventory(db: SqliteDatabase, card: Card, ids: unknown): string[] {
  if (!Array.isArray(ids)) return []
  const out: string[] = []
  for (const id of ids) {
    if (typeof id !== 'string' || out.includes(id)) continue
    const row = db.prepare(`SELECT c.*, t.name AS type_name FROM cards c LEFT JOIN card_types t ON t.id = c.type_id WHERE c.id = ?`).get(id) as
      | Record<string, unknown>
      | undefined
    if (!row || !isItemTypeName(String(row.type_name ?? ''))) continue
    // Item único já no inventário de outro card não entra aqui.
    const owners = db.prepare(`SELECT properties FROM cards WHERE id != ? AND world_id = ?`).all(card.id, card.worldId) as { properties: string }[]
    let taken = false
    for (const o of owners) {
      const props = parseJson<Record<string, unknown>>(o.properties, {})
      if (Array.isArray(props.inventario) && (props.inventario as unknown[]).includes(id)) {
        const itemProps = parseJson<Record<string, unknown>>(String(row.properties ?? '{}'), {})
        if (isUniqueItem(itemProps)) taken = true
        break
      }
    }
    if (!taken) out.push(id)
  }
  return out
}

/** Descarta chaves fora do schema do tipo e valida valores por tipo. */
export function cleanProperties(db: SqliteDatabase, card: Card, properties: Record<string, unknown> | undefined, typeIdOverride?: string | null): Record<string, unknown> {
  if (properties === undefined) return card.properties
  const typeId = typeIdOverride !== undefined ? typeIdOverride : card.typeId
  const out: Record<string, unknown> = {}
  // A quantidade antiga de um card que não é Item continua no banco, mesmo
  // sem aparecer no editor (0.2.2) — não apagar o dado do usuário.
  if (properties.quantidade !== undefined) out.quantidade = properties.quantidade
  // Inventário (0.2.2): lista de ids de Itens, validada — só Itens, e Item
  // único já usado por outro card não entra.
  if (properties.inventario !== undefined) {
    const inv = cleanInventory(db, card, properties.inventario)
    if (inv.length > 0) out.inventario = inv
  }
  // Decoração do card (1.0.35): ids de catálogo validados; tudo
  // "nenhum" não ocupa o save.
  if (properties.decor !== undefined) {
    const decor = cleanCardDecor(properties.decor)
    if (hasDecor(decor)) out.decor = decor
  }
  // Enquadramento da capa (1.0.41): foco e zoom validados; no
  // padrão (centro, sem zoom) não ocupa o save.
  if (properties.coverAdjust !== undefined) {
    const adjust = cleanCoverAdjust(properties.coverAdjust)
    if (hasCoverAdjust(adjust)) out.coverAdjust = adjust
  }
  // Sem tipo (ou tipo sumido): as chaves do usuário ficam, mas decor
  // e enquadramento só entram validados (em `out`), nunca crus.
  const { decor: _decor, coverAdjust: _coverAdjust, ...userProps } = properties
  if (!typeId) return { ...userProps, ...out }
  const row = db.prepare(`SELECT schema FROM card_types WHERE id = ?`).get(typeId) as { schema: string } | undefined
  if (!row) return { ...userProps, ...out }
  const schema = parseJson<CardType['schema']>(row.schema, [])
  for (const field of schema) {
    const value = properties[field.key]
    if (value === undefined) continue
    if (field.kind === 'number' && typeof value !== 'number') continue
    if (field.kind === 'select' && field.options && !field.options.includes(String(value))) continue
    if (field.kind === 'date') {
      // Data de fantasia (0.4.4, ex.: Nascimento): só entra o objeto válido
      // {day, month, year?} — qualquer outro formato é descartado.
      const parsed = parseBirthdayValue(value)
      if (!parsed) continue
      out[field.key] = parsed
      continue
    }
    if (field.kind === 'card' && typeof value === 'string') {
      const target = db.prepare(`SELECT id FROM cards WHERE id = ?`).get(value)
      if (!target) continue
    }
    out[field.key] = value
  }
  return out
}

export function rowToWorld(row: Record<string, unknown>): World {
  return {
    id: String(row.id),
    name: String(row.name),
    description: (row.description as string | null) ?? null,
    coverMediaId: (row.cover_media_id as string | null) ?? null,
    theme: (row.theme as WorldTheme) ?? 'dark',
    settings: parseJson<Record<string, unknown>>(row.settings as string, {}),
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  }
}

export function rowToCard(row: Record<string, unknown>): Card {
  return {
    id: String(row.id),
    worldId: String(row.world_id),
    typeId: (row.type_id as string | null) ?? null,
    folderId: (row.folder_id as string | null) ?? null,
    title: String(row.title),
    content: parseJson<Record<string, unknown>>(row.content as string, {}),
    properties: parseJson<Record<string, unknown>>(row.properties as string, {}),
    coverMediaId: (row.cover_media_id as string | null) ?? null,
    // Bancos antigos ainda sem a coluna (antes da abertura completar):
    // o card nasce desafixado, nunca quebra a leitura.
    pinned: Number(row.pinned ?? 0) === 1,
    // Mesma ideia: sem a coluna, o card é Canon (já era o mundo).
    status: row.status === 'rascunho' ? 'rascunho' : 'canon',
    // Sem a coluna (banco anterior à v22), o card não é secreto.
    secret: Number(row.secret ?? 0) === 1,
    // Sem a coluna (banco anterior à v30) ou JSON quebrado: sem apelido.
    aliases: cleanAliases(parseJson<string[]>(row.aliases as string, [])),
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  }
}
