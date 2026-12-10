import type Database from 'better-sqlite3'
import { copyFileSync, existsSync, lstatSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { autoBackup } from './backup'
import { extractTags, setTags } from './content'
import { ensureTagsTable } from '../db/migrations'
import { indexCard, normalizeLegacyTypes, normalizeQuantityField, rowToCard, syncCardLinks } from './store'
import { toJson } from '../parseJson'

/**
 * Importação do Atlas antigo — v1 (0.2.3).
 *
 * O conhecido do laderic usa a v1 e tem receio de migrar: o exportar da v1
 * (backup JSON `atlas-backup` versão 1, do menu Exportar dados do Atlas
 * antigo) agora funciona na v2 — e também dá para importar direto o
 * `atlas.db` da v1.
 *
 * A importação é NÃO destrutiva: mundos que já existem na v2 (mesmo id)
 * são pulados, com os dependentes deles; nada do que já está na v2 é
 * apagado. Antes de importar, um checkpoint (backup automático) é feito.
 *
 * Formato v1 (ver `backup.ipc.ts` do Atlas antigo): JSON com
 * `{ format: 'atlas-backup', version: 1, tables: {...}, mediaFiles: { rel: base64 } }`.
 * As tabelas da v1 são praticamente as mesmas da v2, com 3 diferenças:
 * - `cards.image_id` virou `cards.cover_media_id` (a v1 já tinha
 *   `cover_media_id` a partir da migração 5 — vale o que existir);
 * - tags viviam nas tabelas `tags`/`card_tags` (com descrição!); na v2
 *   elas vivem no conteúdo do card (nós `tagMention`) e a descrição vai
 *   para a tabela `tags` (v3);
 * - a v1 tem tabelas que a v2 ainda não tem (mapas, timelines, quill…):
 *   elas são ignoradas por enquanto, e o resumo avisa.
 */

export interface LegacyV1Backup {
  format?: string
  version?: number
  exportedAt?: string
  tables?: Record<string, Record<string, unknown>[]>
  /** v1 real: objeto caminho → base64. Aceita também a forma de lista. */
  mediaFiles?: Record<string, string> | { path: string; data: string }[]
}

export interface ImportV1Summary {
  worldsImported: number
  worldsSkipped: number
  cardsImported: number
  typesImported: number
  foldersImported: number
  mediaImported: number
  tagsImported: number
  ignoredTables: string[]
  /** Mídias que não puderam ser copiadas (link quebrado, sem permissão…) — a importação seguiu sem elas. */
  skippedMedia: { path: string; reason: string }[]
  checkpoint: string
}

const V1_TABLES = ['worlds', 'tags', 'media', 'folders', 'card_types', 'cards', 'card_tags', 'card_links'] as const

function mediaFilesMap(data: LegacyV1Backup): Record<string, string> {
  const files = data.mediaFiles
  if (!files) return {}
  if (Array.isArray(files)) {
    const out: Record<string, string> = {}
    for (const f of files) if (typeof f.path === 'string' && typeof f.data === 'string') out[f.path] = f.data
    return out
  }
  return files
}

/** Caminho relativo seguro dentro da pasta de mídia (nada fora dela). */
function safeJoin(mediaDir: string, rel: string): string | null {
  const full = resolve(mediaDir, rel)
  const check = relative(mediaDir, full)
  if (check.startsWith('..') || isAbsolute(check)) return null
  return full
}

export function verifyLegacyV1Backup(raw: string): { ok: boolean; problems: string[] } {
  const problems: string[] = []
  let data: LegacyV1Backup
  try {
    data = JSON.parse(raw) as LegacyV1Backup
  } catch {
    return { ok: false, problems: ['JSON inválido'] }
  }
  if (data.format !== 'atlas-backup') problems.push('não é um backup do Atlas (formato diferente)')
  if (data.version !== 1) problems.push(`versão não suportada: ${String(data.version)} (esperado 1, o do Atlas antigo)`)
  if (!data.tables || typeof data.tables !== 'object') problems.push('tabelas ausentes')
  else {
    for (const table of ['worlds', 'cards']) {
      if (!Array.isArray(data.tables[table])) problems.push(`tabela ausente: ${table}`)
    }
  }
  return { ok: problems.length === 0, problems }
}

function asJson(value: unknown): string {
  if (typeof value === 'string') return value
  if (value === null || value === undefined) return '{}'
  return JSON.stringify(value)
}

function asText(value: unknown): string | null {
  if (value === null || value === undefined) return null
  return String(value)
}

/** Insere as linhas de uma tabela v1 que ainda não existem (por id). Devolve os ids inseridos. */
function importRows(
  db: Database.Database,
  table: string,
  rows: Record<string, unknown>[],
  pick: (row: Record<string, unknown>) => Record<string, unknown> | null,
): string[] {
  const cols = (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name)
  const inserted: string[] = []
  const exists = db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE id = ?`)
  for (const row of rows) {
    const mapped = pick(row)
    if (!mapped) continue
    const id = mapped.id
    if (typeof id === 'string' && (exists.get(id) as { n: number }).n > 0) continue
    const keys = Object.keys(mapped).filter((k) => cols.includes(k))
    if (keys.length === 0) continue
    const placeholders = keys.map(() => '?').join(', ')
    db.prepare(`INSERT INTO ${table} (${keys.join(', ')}) VALUES (${placeholders})`).run(
      ...keys.map((k) => {
        const v = mapped[k]
        return typeof v === 'object' && v !== null ? JSON.stringify(v) : v
      }),
    )
    if (typeof id === 'string') inserted.push(id)
  }
  return inserted
}

function importLegacyTables(
  db: Database.Database,
  dataDir: string,
  tables: Record<string, Record<string, unknown>[]>,
  mediaFiles: Record<string, string>,
  mediaSourceDir: string | null,
): Omit<ImportV1Summary, 'checkpoint'> {
  ensureTagsTable(db)
  const mediaDir = join(dataDir, 'media')
  const rowsOf = (t: string): Record<string, unknown>[] => (Array.isArray(tables[t]) ? tables[t] : [])
  const ignoredTables = Object.keys(tables).filter((t) => !(V1_TABLES as readonly string[]).includes(t))

  // Mídia física primeiro (fora da transação): arquivos por conteúdo.
  // Resistente (0.6.1): um arquivo problemático não derruba a varredura
  // inteira — ele é ignorado, o motivo vai para `skippedMedia` e a
  // importação segue com o resto (a tela mostra o que foi ignorado).
  let mediaImported = 0
  const skippedMedia: { path: string; reason: string }[] = []
  for (const row of rowsOf('media')) {
    const rel = String(row.file_path ?? '')
    if (!rel) continue
    const dest = safeJoin(mediaDir, rel)
    if (!dest) {
      skippedMedia.push({ path: rel, reason: 'caminho fora da pasta de mídia — ignorado por segurança' })
      continue
    }
    if (existsSync(dest)) continue
    const b64 = mediaFiles[rel]
    try {
      if (b64) {
        mkdirSync(dirname(dest), { recursive: true })
        writeFileSync(dest, Buffer.from(b64, 'base64'))
        mediaImported++
      } else if (mediaSourceDir) {
        const src = safeJoin(mediaSourceDir, rel)
        if (!src) {
          skippedMedia.push({ path: rel, reason: 'caminho fora da pasta de mídia — ignorado por segurança' })
        } else if (!existsSync(src)) {
          // Link quebrado aponta para um arquivo que não existe (o
          // existsSync segue o link e dá falso); arquivo sumido dá o mesmo.
          let reason = 'arquivo não encontrado na pasta de mídia'
          try {
            if (lstatSync(src).isSymbolicLink()) reason = 'link quebrado — aponta para um arquivo que não existe'
          } catch {
            // Sumiu entre a checagem e a leitura: fica o motivo padrão.
          }
          skippedMedia.push({ path: rel, reason })
        } else {
          mkdirSync(dirname(dest), { recursive: true })
          copyFileSync(src, dest)
          mediaImported++
        }
      } else {
        skippedMedia.push({ path: rel, reason: 'arquivo de mídia sem origem (nem no backup, nem na pasta ao lado do banco)' })
      }
    } catch (err) {
      // Sem permissão de leitura/escrita, disco cheio, etc.: ignora só
      // este arquivo e segue com o resto.
      const detail = err instanceof Error ? err.message : String(err)
      skippedMedia.push({ path: rel, reason: `não foi possível copiar: ${detail}` })
    }
  }

  const summary = { worldsImported: 0, worldsSkipped: 0, cardsImported: 0, typesImported: 0, foldersImported: 0, mediaImported, tagsImported: 0, ignoredTables, skippedMedia }
  const existingWorldIds = new Set(
    (db.prepare(`SELECT id FROM worlds`).all() as { id: string }[]).map((r) => String(r.id)),
  )
  const importedWorldIds = new Set<string>()
  for (const row of rowsOf('worlds')) {
    const id = String(row.id ?? '')
    if (!id) continue
    if (existingWorldIds.has(id)) {
      summary.worldsSkipped++
      continue
    }
    importedWorldIds.add(id)
  }
  // Mundos que já existem são pulados junto com tudo que depende deles.
  const keepWorld = (row: Record<string, unknown>): boolean => {
    const wid = String(row.world_id ?? row.id ?? '')
    return importedWorldIds.has(wid) || (row.id !== undefined && importedWorldIds.has(String(row.id)))
  }

  db.transaction(() => {
    summary.worldsImported = importRows(db, 'worlds', rowsOf('worlds').filter((r) => importedWorldIds.has(String(r.id ?? ''))), (row) => ({
      id: row.id,
      name: row.name,
      description: asText(row.description),
      cover_media_id: asText(row.cover_media_id),
      theme: row.theme ?? 'dark',
      settings: asJson(row.settings),
      created_at: row.created_at ?? Date.now(),
      updated_at: row.updated_at ?? Date.now(),
    })).length
    summary.typesImported = importRows(db, 'card_types', rowsOf('card_types').filter(keepWorld), (row) => ({
      id: row.id,
      world_id: row.world_id,
      name: row.name,
      icon: asText(row.icon),
      color: asText(row.color),
      schema: asJson(row.schema),
    })).length
    summary.foldersImported = importRows(db, 'folders', rowsOf('folders').filter(keepWorld), (row) => ({
      id: row.id,
      world_id: row.world_id,
      parent_id: asText(row.parent_id),
      scope: row.scope ?? 'cards',
      name: row.name,
      color: asText(row.color),
      position: row.position ?? 0,
    })).length
    importRows(db, 'media', rowsOf('media').filter(keepWorld), (row) => ({
      id: row.id,
      world_id: row.world_id,
      file_path: row.file_path,
      type: row.type,
      name: row.name,
      hash: asText(row.hash),
      size: row.size ?? null,
      folder_id: asText(row.folder_id),
    }))
    // Tags da v1 (com descrição!) vão para a tabela `tags` da v2.
    const tagById = new Map<string, { name: string; worldId: string; description: string | null; color: string | null }>()
    for (const row of rowsOf('tags').filter(keepWorld)) {
      const id = String(row.id ?? '')
      const name = String(row.name ?? '').trim()
      if (!id || !name) continue
      tagById.set(id, { name, worldId: String(row.world_id), description: asText(row.description), color: asText(row.color) })
      const existing = db.prepare(`SELECT id FROM tags WHERE world_id = ? AND name = ?`).get(row.world_id, name) as { id: string } | undefined
      if (!existing) {
        db.prepare(`INSERT INTO tags (id, world_id, name, color, description) VALUES (?, ?, ?, ?, ?)`).run(
          id, row.world_id, name, asText(row.color) ?? '#9a9cab', asText(row.description),
        )
        summary.tagsImported++
      } else if (!getTagDescriptionRaw(db, existing.id)) {
        db.prepare(`UPDATE tags SET description = ? WHERE id = ?`).run(asText(row.description), existing.id)
      }
    }
    // Cards: image_id da v1 vira cover_media_id; conteúdo Tiptap vai como está.
    const importedCardIds = new Set<string>(
      importRows(db, 'cards', rowsOf('cards').filter(keepWorld), (row) => ({
        id: row.id,
        world_id: row.world_id,
        type_id: asText(row.type_id),
        folder_id: asText(row.folder_id),
        title: row.title,
        content: asJson(row.content),
        properties: asJson(row.properties),
        cover_media_id: asText(row.cover_media_id) ?? asText(row.image_id),
        created_at: row.created_at ?? Date.now(),
        updated_at: row.updated_at ?? Date.now(),
      })),
    )
    summary.cardsImported = importedCardIds.size
    // card_tags → tags no conteúdo do card (nós tagMention).
    const tagsByCard = new Map<string, string[]>()
    for (const row of rowsOf('card_tags')) {
      const tag = tagById.get(String(row.tag_id ?? ''))
      if (!tag) continue
      const list = tagsByCard.get(String(row.card_id ?? '')) ?? []
      list.push(tag.name)
      tagsByCard.set(String(row.card_id ?? ''), list)
    }
    for (const [cardId, tagNames] of tagsByCard) {
      if (!importedCardIds.has(cardId)) continue
      const card = rowToCard(
        db.prepare(`SELECT * FROM cards WHERE id = ?`).get(cardId) as Record<string, unknown>,
      )
      const existing = new Set<string>(extractTags(card.content))
      const merged = [...existing, ...tagNames.map((t) => t.trim().toLowerCase()).filter((t) => t && !existing.has(t))]
      if (merged.length === 0) continue
      const next = setTags(card.content, merged)
      db.prepare(`UPDATE cards SET content = ? WHERE id = ?`).run(toJson(next), cardId)
      const updated = { ...card, content: next }
      indexCard(db, updated)
    }
    // Links de menção entre cards importados (ou para cards que já existem).
    const linkInsert = db.prepare(`INSERT OR IGNORE INTO card_links (source_card_id, target_card_id, relation) VALUES (?, ?, ?)`)
    for (const row of rowsOf('card_links')) {
      const src = String(row.source_card_id ?? '')
      const dst = String(row.target_card_id ?? '')
      if (!src || !dst) continue
      const srcExists = (db.prepare(`SELECT COUNT(*) AS n FROM cards WHERE id = ?`).get(src) as { n: number }).n > 0
      const dstExists = (db.prepare(`SELECT COUNT(*) AS n FROM cards WHERE id = ?`).get(dst) as { n: number }).n > 0
      if (srcExists && dstExists) linkInsert.run(src, dst, String(row.relation ?? 'mention'))
    }
    // Reindexa os cards importados (o índice FTS5 não vem no backup).
    for (const cardId of importedCardIds) {
      const row = db.prepare(`SELECT * FROM cards WHERE id = ?`).get(cardId) as Record<string, unknown> | undefined
      if (row) {
        const card = rowToCard(row)
        indexCard(db, card)
        syncCardLinks(db, card)
      }
    }
  })()

  // Normalizações da v2 nos mundos importados (Desconhecido, Lendas…,
  // quantidade só em Item) — sem apagar dados.
  normalizeLegacyTypes(db)
  normalizeQuantityField(db)
  return summary
}

function getTagDescriptionRaw(db: Database.Database, id: string): string | null {
  const row = db.prepare(`SELECT description FROM tags WHERE id = ?`).get(id) as { description: string | null } | undefined
  return row?.description ?? null
}

/** Importa um backup JSON da v1 (arquivo de exportar do Atlas antigo). */
export async function importLegacyV1Json(db: Database.Database, dataDir: string, raw: string): Promise<ImportV1Summary> {
  const verification = verifyLegacyV1Backup(raw)
  if (!verification.ok) throw new Error(`backup-invalido: ${verification.problems.join('; ')}`)
  const checkpoint = await autoBackup(db, dataDir)
  const data = JSON.parse(raw) as LegacyV1Backup
  const tables = data.tables ?? {}
  const summary = importLegacyTables(db, dataDir, tables, mediaFilesMap(data), null)
  return { ...summary, checkpoint: checkpoint.path }
}

/**
 * Importa direto o `atlas.db` da v1 (ATTACH somente-leitura na prática:
 * só lemos as tabelas dele e copiamos as linhas). A mídia vem da pasta
 * `media/` irmã do arquivo .db, se existir.
 */
export async function importLegacyV1Db(db: Database.Database, dataDir: string, v1DbPath: string): Promise<ImportV1Summary> {
  if (!existsSync(v1DbPath)) throw new Error('arquivo não encontrado')
  const checkpoint = await autoBackup(db, dataDir)
  const mediaSourceDir = join(dirname(v1DbPath), 'media')
  db.exec(`ATTACH DATABASE '${v1DbPath.replace(/'/g, "''")}' AS v1db`)
  try {
    const tables: Record<string, Record<string, unknown>[]> = {}
    const existing = (db.prepare(`SELECT name FROM v1db.sqlite_master WHERE type = 'table'`).all() as { name: string }[]).map((r) => r.name)
    for (const table of [...V1_TABLES, 'maps', 'timelines', 'quill_books', 'wiki_pages']) {
      if (!existing.includes(table)) continue
      tables[table] = db.prepare(`SELECT * FROM v1db."${table}"`).all() as Record<string, unknown>[]
    }
    if (!Array.isArray(tables.worlds) || !Array.isArray(tables.cards)) {
      throw new Error('não é um banco do Atlas (faltam as tabelas worlds/cards)')
    }
    const summary = importLegacyTables(db, dataDir, tables, {}, existsSync(mediaSourceDir) ? mediaSourceDir : null)
    return { ...summary, checkpoint: checkpoint.path }
  } finally {
    db.exec(`DETACH DATABASE v1db`)
  }
}
