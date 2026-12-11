import Database from 'better-sqlite3'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { ensureBaseSchema, ensureCharacterSheetsTable, ensure061Tables, ensure062, ensure068, ensure0610, ensure0611, ensureMapPathsTable, ensureMapsTables, ensureMapStampFlipColumn, ensureMediaFolderColumn, ensurePhase3Tables, ensureTagsTable, ensureTerrainGridTable, ensureTerrainTable, runMigrations } from './migrations'
import { ensureDefaultCardTypes, normalizeLegacyTypes, normalizeMentionContent, normalizeQuantityField } from '../services/store'

export class IntegrityError extends Error {
  constructor() {
    super('integrity-check-failed: o banco de dados está corrompido')
    this.name = 'IntegrityError'
  }
}

/**
 * Abre (ou cria) o banco. WAL + FK ligados, migrações rodadas e
 * `integrity_check` na abertura (revisão, gap 5): se o resultado não for
 * 'ok', nada é escrito — o chamador deve oferecer restaurar um backup.
 */
export function openDatabase(dbPath: string): Database.Database {
  mkdirSync(dirname(dbPath), { recursive: true })
  const db = new Database(dbPath)
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  runMigrations(db)
  // Cria as tabelas da v1 que estiverem faltando (ex.: banco do Atlas
  // antigo, sem `meta` — ver ensureBaseSchema). Antes de qualquer uso.
  ensureBaseSchema(db)
  // Tira a quantidade dos tipos que não são Item (0.2.2) — corrige os
  // mundos do Atlas antigo sem apagar dados de cards.
  normalizeQuantityField(db)
  // Tira o tipo "Desconhecido" (vira "Sem tipo") e separa
  // "Lendas/Conhecimentos" em "Lendas" e "Conhecimentos" (0.2.3).
  normalizeLegacyTypes(db)
  // Mundos antigos ganham os tipos padrão atuais que faltam (0.2.4).
  ensureDefaultCardTypes(db)
  // Menções grudadas/duplicadas já salvas nos cards são separadas e
  // desduplicadas (0.2.5) — ex.: "@Mago@Elkasia@Mago" vira "@Mago @Elkasia".
  normalizeMentionContent(db)
  // Tabela de descrições de tags e coluna de pasta da mídia (0.2.3).
  ensureTagsTable(db)
  ensureMediaFolderColumn(db)
  // Tabelas de mapas e quadros (0.3.0, Fase 2).
  ensureMapsTables(db)
  // Traços de pincel de terreno (0.3.2).
  ensureTerrainTable(db)
  // Grade de terreno (0.3.3) e espelho dos carimbos (0.3.3).
  ensureTerrainGridTable(db)
  ensureMapStampFlipColumn(db)
  // Caminhos desenhados à mão livre (0.3.4).
  ensureMapPathsTable(db)
  // Linha do tempo, quests, sessões, livros e revisões (0.4.0, Fase 3).
  ensurePhase3Tables(db)
  // Fichas de personagem (0.4.1): simples, planilha e PDF importado.
  ensureCharacterSheetsTable(db)
  // Metas diárias e músicas do PC no Rádio (0.6.1).
  ensure061Tables(db)
  // Lista de playlists do Rádio e limite de 5 versões/revisões (0.6.2).
  ensure062(db)
  // Nós de texto e imagem no quadro — card em branco que vira texto ou
  // foto (0.6.8). Depois do ensureMapsTables, que cria a tabela nos
  // bancos antigos.
  ensure068(db)
  // Ligações dos nós de texto/imagem/em branco no quadro (0.6.10).
  ensure0610(db)
  // Tamanho dos nós do quadro para redimensionar texto/imagem (0.6.11).
  ensure0611(db)
  if (!checkIntegrity(db)) {
    db.close()
    throw new IntegrityError()
  }
  return db
}

/** `true` quando o banco está íntegro. */
export function checkIntegrity(db: Database.Database): boolean {
  const result = db.pragma('integrity_check', { simple: true }) as unknown
  return result === 'ok'
}

export function getMeta(db: Database.Database, key: string): string | null {
  const row = db.prepare('SELECT value FROM meta WHERE key = ?').get(key) as { value: string } | undefined
  return row ? row.value : null
}

export function setMeta(db: Database.Database, key: string, value: string): void {
  db.prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value)
}
