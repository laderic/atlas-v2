import type { SqliteDatabase } from '../db/database'
import type { CharacterSheet, CharacterSheetData, CharacterSheetInput, CharacterSheetKind, SheetField, SheetFieldKind, SheetTableColumn, SheetTableColumnKind, SheetTableRow, SimpleSheetData, SpreadsheetSheetData } from '../types'
import type { Locale } from '../locales'
import { translate } from '../locales'
import { normalizeSpreadsheetData } from './sheets'
import { getSheetTemplate, templateDataCopy } from './sheetTemplates'
import { newId } from './store'
import { secretCardIds, stripSecretText, stripSecretValue, type PlayerViewOptions } from './secrets'

/**
 * Fichas de personagem do mundo (0.4.1): a seção "Fichas" da barra
 * lateral. A ficha pode ser:
 * - 'simples': montada como uma parte de card — seções com campos de
 *   rótulo + valor, com adicionar/remover campos e seções;
 * - 'planilha': a grade com as fórmulas em português (mesmo motor da
 *   planilha do card);
 * - 'pdf': uma ficha pronta importada de fora (PDF guardado na mídia).
 *
 * Os dados ficam em JSON na coluna `data`, conforme o `kind`. A ficha
 * pode ser criada a partir de um modelo pré-feito (os campos do modelo
 * são copiados) ou em branco.
 */

export const SHEET_KIND_LABELS: Record<CharacterSheetKind, string> = {
  simples: 'Ficha simples',
  planilha: 'Planilha',
  pdf: 'PDF importado',
}

/** No máximo 20 seções e 200 campos por ficha simples. */
export const SIMPLE_SHEET_MAX_SECTIONS = 20
export const SIMPLE_SHEET_MAX_FIELDS = 200
/** No máximo 200 caracteres no rótulo e 2000 no valor de um campo (10000 em bloco de notas). */
export const SIMPLE_SHEET_MAX_LABEL_LENGTH = 200
export const SIMPLE_SHEET_MAX_VALUE_LENGTH = 2000
export const SIMPLE_SHEET_MAX_NOTES_LENGTH = 10000

/** Tipos de campo válidos (0.4.2); qualquer outro vira 'text'. */
const SHEET_FIELD_KINDS: SheetFieldKind[] = ['text', 'notes', 'dots', 'number', 'date', 'checkbox', 'select', 'resource', 'uses', 'table', 'calculated']

/** Tetos do campo de tabela (0.6.55): colunas e linhas por tabela. */
export const SIMPLE_SHEET_MAX_TABLE_COLUMNS = 8
export const SIMPLE_SHEET_MAX_TABLE_ROWS = 100
const SHEET_TABLE_COLUMN_KINDS: SheetTableColumnKind[] = ['text', 'number', 'checkbox']

/** Colunas padrão de uma tabela nova: Nome + Valor. */
export function defaultSheetTableColumns(): SheetTableColumn[] {
  return [
    { id: newId(), label: 'Nome', kind: 'text' },
    { id: newId(), label: 'Valor', kind: 'number' },
  ]
}

/** Normaliza colunas e linhas de um campo de tabela (0.6.55). */
export function normalizeSheetTable(rawColumns: unknown, rawRows: unknown): { columns: SheetTableColumn[]; rows: SheetTableRow[] } {
  const columns: SheetTableColumn[] = []
  if (Array.isArray(rawColumns)) {
    for (const c of rawColumns as unknown[]) {
      if (columns.length >= SIMPLE_SHEET_MAX_TABLE_COLUMNS) break
      if (typeof c !== 'object' || c === null) continue
      const col = c as Record<string, unknown>
      const label = typeof col.label === 'string' && col.label.trim() !== '' ? col.label.trim().slice(0, 60) : 'Coluna'
      const kind: SheetTableColumnKind =
        typeof col.kind === 'string' && (SHEET_TABLE_COLUMN_KINDS as string[]).includes(col.kind)
          ? (col.kind as SheetTableColumnKind)
          : 'text'
      columns.push({ id: typeof col.id === 'string' && col.id !== '' ? col.id : newId(), label, kind })
    }
  }
  if (columns.length === 0) columns.push(...defaultSheetTableColumns())
  const rows: SheetTableRow[] = []
  if (Array.isArray(rawRows)) {
    for (const r of rawRows as unknown[]) {
      if (rows.length >= SIMPLE_SHEET_MAX_TABLE_ROWS) break
      if (typeof r !== 'object' || r === null) continue
      const row = r as Record<string, unknown>
      const rawCells = typeof row.cells === 'object' && row.cells !== null ? (row.cells as Record<string, unknown>) : {}
      const cells: Record<string, string> = {}
      for (const col of columns) {
        const v = rawCells[col.id]
        if (col.kind === 'checkbox') cells[col.id] = v === 'true' || v === true ? 'true' : 'false'
        else cells[col.id] = typeof v === 'string' ? v.slice(0, 500) : typeof v === 'number' ? String(v) : ''
      }
      rows.push({ id: typeof row.id === 'string' && row.id !== '' ? row.id : newId(), cells })
    }
  }
  return { columns, rows }
}

/** Teto de caixinhas de uso num campo (0.6.54) — provisões, tochas, espaços de magia. */
export const SIMPLE_SHEET_MAX_USES = 60

function rowToCharacterSheet(row: Record<string, unknown>): CharacterSheet {
  let data: CharacterSheetData
  try {
    data = JSON.parse(String(row.data ?? '{}')) as CharacterSheetData
  } catch {
    data = { sections: [] }
  }
  return {
    id: String(row.id),
    worldId: String(row.world_id),
    name: String(row.name),
    kind: (row.kind === 'planilha' || row.kind === 'pdf' ? row.kind : 'simples') as CharacterSheetKind,
    templateId: row.template_id === null || row.template_id === undefined ? null : String(row.template_id),
    cardId: row.card_id === null || row.card_id === undefined ? null : String(row.card_id),
    fileMediaId: row.file_media_id === null || row.file_media_id === undefined ? null : String(row.file_media_id),
    data,
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  }
}

/** Normaliza UM campo da ficha simples: tipo, bolinhas e opções. */
export function normalizeSheetField(
  raw: unknown,
): {
  id: string
  label: string
  kind: SheetFieldKind
  value: string
  dots?: number
  options?: string[]
  max?: number
  temp?: number
  uses?: number
  columns?: SheetTableColumn[]
  rows?: SheetTableRow[]
  formula?: string
  rollDie?: SheetField['rollDie']
  rollBonusColumnId?: string
} | null {
  if (typeof raw !== 'object' || raw === null) return null
  const field = raw as Record<string, unknown>
  const label = typeof field.label === 'string' ? field.label.trim().slice(0, SIMPLE_SHEET_MAX_LABEL_LENGTH) : ''
  if (label === '') return null
  const kind: SheetFieldKind = typeof field.kind === 'string' && (SHEET_FIELD_KINDS as string[]).includes(field.kind) ? (field.kind as SheetFieldKind) : 'text'
  const maxValue = kind === 'notes' ? SIMPLE_SHEET_MAX_NOTES_LENGTH : SIMPLE_SHEET_MAX_VALUE_LENGTH
  const value = typeof field.value === 'string' ? field.value.slice(0, maxValue) : typeof field.value === 'number' ? String(field.value) : ''
  const out: ReturnType<typeof normalizeSheetField> & Record<string, unknown> = {
    id: typeof field.id === 'string' && field.id !== '' ? field.id : newId(),
    label,
    kind,
    value,
  }
  if (kind === 'dots') {
    const n = typeof field.dots === 'number' && Number.isFinite(field.dots) ? Math.floor(field.dots) : 5
    out.dots = Math.max(1, Math.min(10, n))
  }
  if (kind === 'resource') {
    // Atual em `value` (texto numérico, pode passar do máximo — cura
    // temporária e afins); máximo e temporário são números limpos.
    const max = typeof field.max === 'number' && Number.isFinite(field.max) ? Math.floor(field.max) : 10
    out.max = Math.max(0, Math.min(9999, max))
    const temp = typeof field.temp === 'number' && Number.isFinite(field.temp) ? Math.floor(field.temp) : 0
    out.temp = Math.max(0, Math.min(9999, temp))
    const current = Number(String(value).replace(',', '.'))
    out.value = value.trim() === '' || !Number.isFinite(current) ? '' : String(Math.max(-9999, Math.min(9999, Math.floor(current))))
  }
  if (kind === 'uses') {
    const n = typeof field.uses === 'number' && Number.isFinite(field.uses) ? Math.floor(field.uses) : 6
    out.uses = Math.max(1, Math.min(SIMPLE_SHEET_MAX_USES, n))
    const marked = Math.floor(Number(value) || 0)
    out.value = String(Math.max(0, Math.min(out.uses, marked)))
  }
  if (kind === 'table') {
    const table = normalizeSheetTable(field.columns, field.rows)
    out.columns = table.columns
    out.rows = table.rows
    out.value = ''
  }
  if (kind === 'calculated') {
    out.formula = typeof field.formula === 'string' ? field.formula.slice(0, 300) : ''
    out.value = ''
  }
  // Botão de rolar (0.6.56): só em número, calculado e tabela.
  if ((kind === 'number' || kind === 'calculated' || kind === 'table') && typeof field.rollDie === 'string') {
    const dice = ['d20', 'd12', 'd10', 'd8', 'd6', 'd4', 'd100', 'especial-d6', 'especial-d10', 'especial-d12']
    if (dice.includes(field.rollDie)) out.rollDie = field.rollDie as SheetField['rollDie']
  }
  if (kind === 'table' && typeof field.rollBonusColumnId === 'string' && field.rollBonusColumnId !== '') {
    out.rollBonusColumnId = field.rollBonusColumnId
  }
  if (kind === 'select') {
    const options = Array.isArray(field.options)
      ? (field.options as unknown[]).filter((o): o is string => typeof o === 'string' && o.trim() !== '').map((o) => o.trim().slice(0, 100)).slice(0, 20)
      : []
    out.options = options
  }
  return out
}

/** Normaliza os dados da ficha simples: seções com campos de rótulo + valor. */
export function normalizeSimpleSheetData(raw: unknown): SimpleSheetData {
  if (typeof raw !== 'object' || raw === null) return { sections: [] }
  const obj = raw as Record<string, unknown>
  if (!Array.isArray(obj.sections)) return { sections: [] }
  const sections: SimpleSheetData['sections'] = []
  let fieldCount = 0
  for (const s of obj.sections as unknown[]) {
    if (sections.length >= SIMPLE_SHEET_MAX_SECTIONS) break
    if (typeof s !== 'object' || s === null) continue
    const sec = s as Record<string, unknown>
    const title = typeof sec.title === 'string' && sec.title.trim() !== '' ? sec.title.trim().slice(0, SIMPLE_SHEET_MAX_LABEL_LENGTH) : 'Seção'
    const fields: SimpleSheetData['sections'][number]['fields'] = []
    if (Array.isArray(sec.fields)) {
      for (const f of sec.fields as unknown[]) {
        if (fieldCount >= SIMPLE_SHEET_MAX_FIELDS) break
        const clean = normalizeSheetField(f)
        if (!clean) continue
        fields.push(clean)
        fieldCount++
      }
    }
    sections.push({ id: typeof sec.id === 'string' && sec.id !== '' ? sec.id : newId(), title, fields })
  }
  return { sections }
}

/** Normaliza os dados da ficha conforme o kind (planilha reusa o normalizador de planilha, com layout). */
export function normalizeCharacterSheetData(kind: CharacterSheetKind, raw: unknown): CharacterSheetData {
  if (kind === 'planilha') return normalizeSpreadsheetData(raw)
  if (kind === 'pdf') {
    const obj = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {}
    const fields: Record<string, string | boolean> = {}
    if (typeof obj.fields === 'object' && obj.fields !== null) {
      for (const [k, v] of Object.entries(obj.fields as Record<string, unknown>)) {
        if (typeof v === 'string') fields[k] = v.slice(0, SIMPLE_SHEET_MAX_VALUE_LENGTH)
        else if (typeof v === 'boolean') fields[k] = v
      }
    }
    return { fields }
  }
  return normalizeSimpleSheetData(raw)
}

/**
 * Copia uma ficha (0.4.2) — o fluxo "Escolher ficha" do card: a base
 * continua intacta como modelo e a cópia nasce com o nome do card,
 * vinculada a ele, com cópia profunda dos dados (mudar a cópia não
 * mexe na base). Para PDF, `fileMediaId` é a mídia já duplicada (o
 * main duplica o arquivo antes de chamar); sem ele, a cópia aponta
 * para o mesmo arquivo da base.
 */
export function copyCharacterSheet(
  db: SqliteDatabase,
  sourceId: string,
  opts: { name: string; cardId: string; fileMediaId?: string },
): CharacterSheet {
  const source = getCharacterSheet(db, sourceId)
  if (!source) throw new Error('ficha-not-found')
  const name = opts.name.trim()
  if (name === '') throw new Error('ficha-sem-nome')
  const now = Date.now()
  const id = newId()
  const data = JSON.parse(JSON.stringify(source.data)) as CharacterSheetData
  db.prepare(
    'INSERT INTO character_sheets (id, world_id, name, kind, template_id, card_id, file_media_id, data, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  ).run(id, source.worldId, name, source.kind, null, opts.cardId, source.kind === 'pdf' ? (opts.fileMediaId ?? source.fileMediaId) : null, JSON.stringify(data), now, now)
  const created = getCharacterSheet(db, id)
  if (!created) throw new Error('ficha-not-found')
  return created
}

/** Dados vazios para uma ficha nova do kind. A seção inicial nasce no idioma (0.6.7). */
export function emptyCharacterSheetData(kind: CharacterSheetKind, locale: Locale = 'pt-BR'): CharacterSheetData {
  if (kind === 'planilha') return { cells: {} }
  if (kind === 'pdf') return { fields: {} }
  return { sections: [{ id: newId(), title: translate(locale, 'sheets.newSheet.generalSection'), fields: [] }] }
}

function assertWorld(db: SqliteDatabase, worldId: string): void {
  const world = db.prepare(`SELECT id FROM worlds WHERE id = ?`).get(worldId) as { id: string } | undefined
  if (!world) throw new Error('world-not-found')
}

export function listCharacterSheets(db: SqliteDatabase, worldId: string, opts?: PlayerViewOptions): CharacterSheet[] {
  const rows = db.prepare(`SELECT * FROM character_sheets WHERE world_id = ? ORDER BY created_at`).all(worldId) as Record<string, unknown>[]
  const sheets = rows.map(rowToCharacterSheet)
  if (!opts?.playerMode) return sheets
  // Ficha ligada a card secreto some junto (o nome dela denunciaria).
  const secretIds = secretCardIds(db, worldId)
  return sheets
    .filter((s) => !(s.cardId && secretIds.has(s.cardId)))
    .map((s) => ({ ...s, name: stripSecretText(s.name), data: stripSecretValue(s.data) }))
}

export function getCharacterSheet(db: SqliteDatabase, id: string, opts?: PlayerViewOptions): CharacterSheet | null {
  const row = db.prepare(`SELECT * FROM character_sheets WHERE id = ?`).get(id) as Record<string, unknown> | undefined
  if (!row) return null
  const sheet = rowToCharacterSheet(row)
  if (!opts?.playerMode) return sheet
  if (sheet.cardId && secretCardIds(db, sheet.worldId).has(sheet.cardId)) return null
  return { ...sheet, name: stripSecretText(sheet.name), data: stripSecretValue(sheet.data) }
}

export function createCharacterSheet(db: SqliteDatabase, worldId: string, input: CharacterSheetInput): CharacterSheet {
  assertWorld(db, worldId)
  if (typeof input.name !== 'string' || input.name.trim() === '') {
    throw new Error('ficha-sem-nome: a ficha precisa de um nome')
  }
  const locale: Locale = input.locale ?? 'pt-BR'
  let kind: CharacterSheetKind = input.kind === 'planilha' || input.kind === 'pdf' ? input.kind : 'simples'
  let data: CharacterSheetData = emptyCharacterSheetData(kind, locale)
  let templateId: string | null = null
  if (input.templateId) {
    const template = getSheetTemplate(input.templateId)
    if (!template) throw new Error('modelo-not-found')
    kind = template.kind
    data = templateDataCopy(template, locale)
    templateId = template.id
  }
  if (input.data !== undefined) {
    data = normalizeCharacterSheetData(kind, input.data)
  }
  const cardId = input.cardId ?? null
  if (cardId !== null) {
    const card = db.prepare(`SELECT id FROM cards WHERE id = ? AND world_id = ?`).get(cardId, worldId) as { id: string } | undefined
    if (!card) throw new Error('card-not-found')
  }
  const now = Date.now()
  const sheet: CharacterSheet = {
    id: newId(),
    worldId,
    name: input.name.trim(),
    kind,
    templateId,
    cardId,
    fileMediaId: null,
    data,
    createdAt: now,
    updatedAt: now,
  }
  db.prepare(
    `INSERT INTO character_sheets (id, world_id, name, kind, template_id, card_id, file_media_id, data, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(sheet.id, sheet.worldId, sheet.name, sheet.kind, sheet.templateId, sheet.cardId, sheet.fileMediaId, JSON.stringify(sheet.data), sheet.createdAt, sheet.updatedAt)
  return sheet
}

export function updateCharacterSheet(
  db: SqliteDatabase,
  id: string,
  patch: Partial<{ name: string; cardId: string | null; fileMediaId: string | null; data: CharacterSheetData }>,
): CharacterSheet {
  const existing = getCharacterSheet(db, id)
  if (!existing) throw new Error('ficha-not-found')
  const next: CharacterSheet = {
    ...existing,
    name: patch.name !== undefined ? patch.name.trim() : existing.name,
    cardId: patch.cardId !== undefined ? patch.cardId : existing.cardId,
    fileMediaId: patch.fileMediaId !== undefined ? patch.fileMediaId : existing.fileMediaId,
    data: patch.data !== undefined ? normalizeCharacterSheetData(existing.kind, patch.data) : existing.data,
    updatedAt: Date.now(),
  }
  if (next.name === '') throw new Error('ficha-sem-nome: a ficha precisa de um nome')
  if (next.cardId !== null) {
    const card = db.prepare(`SELECT id FROM cards WHERE id = ? AND world_id = ?`).get(next.cardId, next.worldId) as { id: string } | undefined
    if (!card) throw new Error('card-not-found')
  }
  if (next.fileMediaId !== null) {
    const media = db.prepare(`SELECT id FROM media WHERE id = ?`).get(next.fileMediaId) as { id: string } | undefined
    if (!media) throw new Error('media-not-found')
  }
  db.prepare(
    `UPDATE character_sheets SET name = ?, card_id = ?, file_media_id = ?, data = ?, updated_at = ? WHERE id = ?`,
  ).run(next.name, next.cardId, next.fileMediaId, JSON.stringify(next.data), next.updatedAt, next.id)
  return next
}

/**
 * Apaga uma ficha. Devolve o caminho relativo do PDF importado quando ele
 * deve ser apagado do disco junto (só da ficha: nenhuma outra ficha usa
 * a mesma mídia e nenhum outro registro aponta para o arquivo). O main
 * apaga o arquivo físico — o núcleo não conhece a pasta de mídia.
 */
export function removeCharacterSheet(db: SqliteDatabase, id: string): { filePathToDelete: string | null } {
  const existing = getCharacterSheet(db, id)
  if (!existing) return { filePathToDelete: null }
  let filePathToDelete: string | null = null
  if (existing.fileMediaId) {
    const row = db.prepare(`SELECT file_path FROM media WHERE id = ?`).get(existing.fileMediaId) as { file_path: string } | undefined
    const stillUsedBySheet = (db.prepare(`SELECT COUNT(*) AS n FROM character_sheets WHERE file_media_id = ? AND id <> ?`).get(existing.fileMediaId, id) as { n: number }).n
    if (stillUsedBySheet === 0) {
      db.prepare(`DELETE FROM media WHERE id = ?`).run(existing.fileMediaId)
      if (row) {
        const mediaStillUsed = (db.prepare(`SELECT COUNT(*) AS n FROM media WHERE file_path = ?`).get(row.file_path) as { n: number }).n
        if (mediaStillUsed === 0) filePathToDelete = String(row.file_path)
      }
    }
  }
  db.prepare(`DELETE FROM character_sheets WHERE id = ?`).run(id)
  return { filePathToDelete }
}
