/**
 * Abertura lógica do banco (0.7.0): migrações, tabelas garantidas,
 * normalizações de bancos antigos e verificação de integridade — sem
 * depender de Node nem de better-sqlite3.
 *
 * No desktop, `openDatabase` (db/connection.ts) cria o arquivo com o
 * better-sqlite3 e chama `initializeDatabase`. No mobile, o adaptador
 * WASM abre o banco em memória (a partir dos bytes guardados no celular)
 * e chama a mesma função. O resultado é o mesmo esquema nos dois lados.
 */
import type { SqliteDatabase } from './database'
import {
  ensure0610,
  ensure0611,
  ensure0617,
  ensure0621,
  ensure0624,
  ensure0627,
  ensure0628,
  ensure0629,
  ensure0634,
  ensure0639,
  ensure0642,
  ensure0643,
  ensure0646,
  ensure0647,
  ensure0648,
  ensure0650,
  ensure0652,
  ensure061Tables,
  ensure062,
  ensure068,
  ensureBaseSchema,
  ensureCharacterSheetsTable,
  ensureMapPathsTable,
  ensureMapsTables,
  ensureMapStampFlipColumn,
  ensureMediaFolderColumn,
  ensurePhase3Tables,
  ensureTagsTable,
  ensureTerrainGridTable,
  ensureTerrainTable,
  runMigrations,
} from './migrations'
import {
  ensureDefaultCardTypes,
  normalizeLegacyTypes,
  normalizeMentionContent,
  normalizeQuantityField,
} from '../services/store'

export class IntegrityError extends Error {
  constructor() {
    super('integrity-check-failed: o banco de dados está corrompido')
    this.name = 'IntegrityError'
  }
}

/**
 * Prepara um banco já aberto para uso: `integrity_check` ANTES de
 * qualquer escrita (0.6.16 — banco corrompido não recebe migração nem
 * normalização antes de o usuário decidir restaurar), migrações,
 * tabelas que faltam criadas, dados antigos normalizados e
 * `integrity_check` de novo no fim (revisão, gap 5): se o resultado
 * não for 'ok', lança `IntegrityError` — o chamador oferece restaurar
 * um backup.
 *
 * Idempotente: pode rodar em toda abertura, num banco novo ou antigo.
 */
export function initializeDatabase(db: SqliteDatabase): void {
  if (!checkIntegrity(db)) {
    throw new IntegrityError()
  }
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
  // Livro diagramado: capa/contracapa, design e imagens no capítulo (0.6.17).
  ensure0617(db)
  // Documentos do mundo para consultar (0.6.21).
  ensure0621(db)
  // Histórico do sistema de dados (0.6.24).
  ensure0624(db)
  // Tabelas próprias dos geradores (0.6.27).
  ensure0627(db)
  // Card secreto do modo jogador (0.6.28).
  ensure0628(db)
  // Blocos da caixa de informações da Wiki (0.6.29).
  ensure0629(db)
  // Evento com duração, cor e capa na linha do tempo (0.6.34).
  ensure0634(db)
  // Contradições, regiões/névoa do mapa e língua inventada (0.6.39).
  ensure0639(db)
  // Símbolo próprio da palavra do dicionário (0.6.42).
  ensure0642(db)
  ensure0643(db)
  // Mesa de RPG: combate/iniciativa, notas e fichas rápidas (0.6.46).
  ensure0646(db)
  // Escala customizável do mapa, régua e tempo de viagem (0.6.47).
  ensure0647(db)
  // Apelidos do card e ligação automática (0.6.48).
  ensure0648(db)
  // Editorial do livro: ISBN e ficha catalográfica (0.6.50).
  ensure0650(db)
  // Quadros livres dos cards (0.6.52).
  ensure0652(db)
  ensure0652(db)
  if (!checkIntegrity(db)) {
    throw new IntegrityError()
  }
}

/** `true` quando o banco está íntegro. */
export function checkIntegrity(db: SqliteDatabase): boolean {
  try {
    const result = db.pragma('integrity_check', { simple: true }) as unknown
    return result === 'ok'
  } catch {
    // Arquivo muito danificado: o próprio integrity_check lança
    // (SQLITE_CORRUPT / "file is not a database") — é corrupção igual.
    return false
  }
}

export function getMeta(db: SqliteDatabase, key: string): string | null {
  const row = db.prepare('SELECT value FROM meta WHERE key = ?').get(key) as { value: string } | undefined
  return row ? row.value : null
}

export function setMeta(db: SqliteDatabase, key: string, value: string): void {
  db.prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value)
}
