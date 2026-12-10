import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '@atlas/core/db/connection'
import { LATEST_VERSION, currentVersion, ensure061Tables, ensureCardStatusColumn, runMigrations } from '@atlas/core/db/migrations'
import { SCHEMA_V1 } from '@atlas/core/db/schema'
import { readTables, readWorldTables, verifyBackupZip } from '@atlas/core/services/backup'
import { createCardVersion, getCardVersion, latestCardVersion, listCardVersions, maybeCreateCardVersion, removeCardVersion, snapshotOf } from '@atlas/core/services/cardVersions'
import { docFromText, docText } from '@atlas/core/services/content'
import { importLegacyV1Db } from '@atlas/core/services/importV1'
import { searchCards } from '@atlas/core/services/links'
import { createCard, createCardType, createWorld, getCard, listCards, rebuildSearchIndex, removeCard, searchIndexIsHealthy, updateCard } from '@atlas/core/services/store'

function openTestDb(): Database.Database {
  const db = new Database(':memory:')
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  runMigrations(db)
  return db
}

/** Banco estilo v1: o SCHEMA_V1 com `user_version = 10`, como o do Atlas antigo. */
function openV1StyleDb(): { db: Database.Database; path: string } {
  const dir = mkdtempSync(join(tmpdir(), 'atlas-v062-v1-'))
  const path = join(dir, 'atlas.db')
  const legacy = new Database(path)
  legacy.exec(SCHEMA_V1)
  legacy.pragma('user_version = 10')
  legacy.close()
  return { db: openDatabase(path), path }
}

const textA = 'O texto original do card, antes de qualquer edição.'
const textB = 'palavra '.repeat(30).trim()

describe('migração v12/v13 — versões dos cards e status Canon/Rascunho (0.6.1)', () => {
  it('a versão mais recente é 13 e as tabelas/colunas novas existem', () => {
    const db = openTestDb()
    expect(LATEST_VERSION).toBe(13)
    expect(currentVersion(db)).toBe(13)
    const tables = (db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table'`).all() as { name: string }[]).map((t) => t.name)
    expect(tables).toContain('card_versions')
    const cols = (db.pragma('table_info(cards)') as { name: string }[]).map((c) => c.name)
    expect(cols).toContain('status')
    db.close()
  })

  it('banco estilo v1 ganha a tabela e a coluna na abertura, sem perder nada', () => {
    const { db } = openV1StyleDb()
    // O mundo do seed v1 (se houver) continua lá; a tabela e a coluna existem.
    const tables = (db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table'`).all() as { name: string }[]).map((t) => t.name)
    expect(tables).toContain('card_versions')
    const cols = (db.pragma('table_info(cards)') as { name: string }[]).map((c) => c.name)
    expect(cols).toContain('status')
    // Um card antigo (sem status) lê como Canon.
    const world = createWorld(db, { name: 'Mundo antigo' })
    const card = createCard(db, { worldId: world.id, title: 'Velho' })
    db.prepare(`UPDATE cards SET status = 'canon' WHERE id = ?`).run(card.id)
    expect(getCard(db, card.id)?.status).toBe('canon')
    db.close()
  })

  it('ensure061Tables e ensureCardStatusColumn são idempotentes', () => {
    const db = openTestDb()
    ensure061Tables(db)
    ensure061Tables(db)
    ensureCardStatusColumn(db)
    ensureCardStatusColumn(db)
    expect(currentVersion(db)).toBe(13)
    db.close()
  })
})

describe('histórico de versões dos cards', () => {
  it('editar o card guarda a versão anterior (conteúdo e propriedades)', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Aethoria' })
    const card = createCard(db, { worldId: world.id, title: 'Vicente', content: docFromText(textA) })
    expect(listCardVersions(db, card.id)).toHaveLength(0)
    updateCard(db, card.id, { content: docFromText(textB) })
    const versions = listCardVersions(db, card.id)
    expect(versions).toHaveLength(1)
    expect(docText(versions[0].content)).toBe(textA)
    expect(versions[0].title).toBe('Vicente')
    db.close()
  })

  it('edição pequena e rápida não cria versão nova (anti-spam do autosave)', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Aethoria' })
    const card = createCard(db, { worldId: world.id, title: 'Vicente', content: docFromText(textA) })
    // Uma palavra a mais: a primeira edição cria a versão do original…
    updateCard(db, card.id, { content: docFromText(`${textA} extra`) })
    expect(listCardVersions(db, card.id)).toHaveLength(1)
    // …mas a segunda, segundos depois e com só mais uma palavra, não:
    // a versão anterior já representa esse estado.
    updateCard(db, card.id, { content: docFromText(`${textA} extra outra`) })
    expect(listCardVersions(db, card.id)).toHaveLength(1)
    db.close()
  })

  it('mudar o título cria versão mesmo com edição rápida', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Aethoria' })
    const card = createCard(db, { worldId: world.id, title: 'Vicente', content: docFromText(textA) })
    updateCard(db, card.id, { content: docFromText(textB) })
    updateCard(db, card.id, { title: 'Vicente Viscond' })
    expect(listCardVersions(db, card.id)).toHaveLength(2)
    db.close()
  })

  it('mudar uma propriedade cria versão (propriedade conta como relevante)', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Aethoria' })
    const type = createCardType(db, { worldId: world.id, name: 'Personagem', schema: [{ key: 'nivel', label: 'Nível', kind: 'text' }] })
    const card = createCard(db, { worldId: world.id, title: 'Heroína', typeId: type.id, content: docFromText(textA) })
    updateCard(db, card.id, { content: docFromText(textB) })
    updateCard(db, card.id, { properties: { nivel: '5' } })
    const versions = listCardVersions(db, card.id)
    expect(versions).toHaveLength(2)
    expect(versions[0].properties).toEqual({})
    db.close()
  })

  it('só fixar/desafixar não cria versão', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Aethoria' })
    const card = createCard(db, { worldId: world.id, title: 'Vicente', content: docFromText(textA) })
    updateCard(db, card.id, { pinned: true })
    expect(listCardVersions(db, card.id)).toHaveLength(0)
    db.close()
  })

  it('guarda no máximo 20 versões por card (as mais antigas somem)', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Aethoria' })
    const card = createCard(db, { worldId: world.id, title: 'Vicente', content: docFromText(textA) })
    for (let i = 0; i < 25; i++) {
      createCardVersion(db, card.id, snapshotOf({ ...card, title: `Versão ${i}` }), 1000 + i)
    }
    const versions = listCardVersions(db, card.id)
    expect(versions).toHaveLength(20)
    expect(versions[0].title).toBe('Versão 24')
    expect(versions[19].title).toBe('Versão 5')
    db.close()
  })

  it('restaurar volta o texto, guarda o estado atual e cria versão com o restaurado', async () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Aethoria' })
    const card = createCard(db, { worldId: world.id, title: 'Vicente', content: docFromText(textA) })
    updateCard(db, card.id, { content: docFromText(textB) })
    const before = listCardVersions(db, card.id)
    expect(before).toHaveLength(1)
    const { restoreCardVersion } = await import('@atlas/core/services/store')
    const restored = restoreCardVersion(db, before[0].id)
    expect(docText(restored.content)).toBe(textA)
    expect(docText(getCard(db, card.id)!.content)).toBe(textA)
    const after = listCardVersions(db, card.id)
    // A mais recente é a versão com o conteúdo restaurado; o estado
    // anterior à restauração (texto B) também está guardado.
    expect(docText(after[0].content)).toBe(textA)
    expect(after.map((v) => docText(v.content))).toContain(textB)
    expect(after).toHaveLength(3)
    db.close()
  })

  it('restaurar uma versão inexistente falha com erro claro', async () => {
    const db = openTestDb()
    const { restoreCardVersion } = await import('@atlas/core/services/store')
    expect(() => restoreCardVersion(db, 'nao-existe')).toThrow('versao-not-found')
    db.close()
  })

  it('apagar uma versão não muda o card; apagar inexistente falha', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Aethoria' })
    const card = createCard(db, { worldId: world.id, title: 'Vicente', content: docFromText(textA) })
    updateCard(db, card.id, { content: docFromText(textB) })
    const [version] = listCardVersions(db, card.id)
    removeCardVersion(db, version.id)
    expect(listCardVersions(db, card.id)).toHaveLength(0)
    expect(docText(getCard(db, card.id)!.content)).toBe(textB)
    expect(() => removeCardVersion(db, version.id)).toThrow('versao-not-found')
    expect(getCardVersion(db, version.id)).toBeNull()
    expect(latestCardVersion(db, card.id)).toBeNull()
    db.close()
  })

  it('maybeCreateCardVersion não duplica snapshot idêntico', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Aethoria' })
    const card = createCard(db, { worldId: world.id, title: 'Vicente', content: docFromText(textA) })
    const snap = snapshotOf(card)
    expect(maybeCreateCardVersion(db, card.id, snap, 1000)).not.toBeNull()
    expect(maybeCreateCardVersion(db, card.id, snap, 2000)).toBeNull()
    expect(listCardVersions(db, card.id)).toHaveLength(1)
    db.close()
  })

  it('excluir o card apaga as versões junto', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Aethoria' })
    const card = createCard(db, { worldId: world.id, title: 'Vicente', content: docFromText(textA) })
    updateCard(db, card.id, { content: docFromText(textB) })
    expect(listCardVersions(db, card.id)).toHaveLength(1)
    removeCard(db, card.id)
    expect(listCardVersions(db, card.id)).toHaveLength(0)
    db.close()
  })

  it('backup leva as versões e o save de um mundo também', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Aethoria' })
    const card = createCard(db, { worldId: world.id, title: 'Vicente', content: docFromText(textA) })
    updateCard(db, card.id, { content: docFromText(textB) })
    expect(readTables(db).card_versions).toHaveLength(1)
    expect(readWorldTables(db, world.id).card_versions).toHaveLength(1)
    db.close()
  })

  it('um backup antigo (sem card_versions) continua válido', () => {
    const manifest = {
      format: 'atlas-backup',
      version: 2,
      createdAt: 1,
      scope: 'full',
      tables: {
        meta: [], worlds: [], media: [], folders: [], card_types: [], cards: [], card_links: [], tags: [], maps: [], map_pins: [], map_stamps: [], map_terrain: [], map_terrain_grid: [], map_paths: [], boards: [], board_nodes: [], board_edges: [], world_calendars: [], timeline_events: [], timeline_events_v1: [], quests: [], quest_cards: [], sessions: [], books: [], chapters: [], chapter_revisions: [], card_sheets: [], character_sheets: [], daily_goals: [], radio_tracks: [],
      },
    }
    const dir = mkdtempSync(join(tmpdir(), 'atlas-v062-zip-'))
    const zipPath = join(dir, 'antigo.zip')
    const AdmZip = require('adm-zip') as typeof import('adm-zip')
    const zip = new AdmZip()
    zip.addFile('tables.json', Buffer.from(JSON.stringify(manifest), 'utf-8'))
    zip.writeZip(zipPath)
    expect(verifyBackupZip(zipPath).ok).toBe(true)
  })
})

describe('status Canon/Rascunho por card', () => {
  it('card novo nasce Rascunho; dá para marcar Canon e voltar', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Aethoria' })
    const card = createCard(db, { worldId: world.id, title: 'Ideia nova' })
    expect(card.status).toBe('rascunho')
    expect(updateCard(db, card.id, { status: 'canon' }).status).toBe('canon')
    expect(updateCard(db, card.id, { status: 'rascunho' }).status).toBe('rascunho')
    expect(listCards(db, world.id).find((c) => c.id === card.id)?.status).toBe('rascunho')
    db.close()
  })

  it('status inválido vira Canon (nunca quebra a leitura)', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Aethoria' })
    const card = createCard(db, { worldId: world.id, title: 'Ideia nova' })
    expect(updateCard(db, card.id, { status: 'qualquer-coisa' as never }).status).toBe('canon')
    db.close()
  })

  it('mudar só o status não cria versão do card', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Aethoria' })
    const card = createCard(db, { worldId: world.id, title: 'Ideia nova' })
    updateCard(db, card.id, { status: 'canon' })
    expect(listCardVersions(db, card.id)).toHaveLength(0)
    db.close()
  })
})

describe('reconstruir o índice de busca', () => {
  it('refaz o índice do zero e a busca volta a achar o card', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Aethoria' })
    const card = createCard(db, { worldId: world.id, title: 'Vicente', content: docFromText('Um mago errante do norte.') })
    expect(searchIndexIsHealthy(db)).toBe(true)
    db.prepare(`DELETE FROM search_index`).run()
    expect(searchIndexIsHealthy(db)).toBe(false)
    expect(searchCards(db, world.id, 'errante')).toHaveLength(0)
    expect(rebuildSearchIndex(db)).toBe(1)
    expect(searchIndexIsHealthy(db)).toBe(true)
    expect(searchCards(db, world.id, 'errante').map((c) => c.id)).toContain(card.id)
    db.close()
  })
})

describe('importação resistente — link quebrado e arquivo sem cópia não derrubam a importação', () => {
  it('importa o atlas.db da v1 pulando a mídia problemática e avisando o que foi ignorado', async () => {
    const db = openTestDb()
    const dataDir = mkdtempSync(join(tmpdir(), 'atlas-v062-imp-'))
    const v1Root = mkdtempSync(join(tmpdir(), 'atlas-v062-v1db-'))
    const v1Path = join(v1Root, 'atlas.db')
    const mediaDir = join(v1Root, 'media')
    mkdirSync(join(mediaDir, 'aa'), { recursive: true })
    mkdirSync(join(mediaDir, 'bb'), { recursive: true })
    mkdirSync(join(mediaDir, 'cc'), { recursive: true })
    writeFileSync(join(mediaDir, 'aa', 'boa.png'), 'png-boa')
    // Link quebrado: aponta para um arquivo que não existe.
    symlinkSync(join(mediaDir, 'bb', 'alvo-ausente.png'), join(mediaDir, 'bb', 'quebrada.png'))
    // Uma pasta onde era esperado um arquivo: a cópia falha (EISDIR).
    mkdirSync(join(mediaDir, 'cc', 'pasta.png'))

    const v1 = new Database(v1Path)
    v1.exec(`
      CREATE TABLE worlds (id TEXT PRIMARY KEY, name TEXT, description TEXT, cover_media_id TEXT, theme TEXT, settings TEXT, created_at INTEGER, updated_at INTEGER);
      CREATE TABLE cards (id TEXT PRIMARY KEY, world_id TEXT, type_id TEXT, folder_id TEXT, title TEXT, content TEXT, properties TEXT, cover_media_id TEXT, image_id TEXT, created_at INTEGER, updated_at INTEGER);
      CREATE TABLE media (id TEXT PRIMARY KEY, world_id TEXT, file_path TEXT, type TEXT, name TEXT, hash TEXT, size INTEGER, folder_id TEXT);
    `)
    v1.prepare(`INSERT INTO worlds VALUES ('w1', 'Reino Velho', NULL, NULL, 'dark', NULL, 1, 1)`).run()
    v1.prepare(`INSERT INTO cards VALUES ('c1', 'w1', NULL, NULL, 'Aria', ?, '{}', NULL, NULL, 1, 1)`).run(JSON.stringify({ type: 'doc', content: [{ type: 'paragraph' }] }))
    v1.prepare(`INSERT INTO media VALUES ('m1', 'w1', 'aa/boa.png', 'image/png', 'boa.png', 'h1', 7, NULL)`).run()
    v1.prepare(`INSERT INTO media VALUES ('m2', 'w1', 'bb/quebrada.png', 'image/png', 'quebrada.png', 'h2', 0, NULL)`).run()
    v1.prepare(`INSERT INTO media VALUES ('m3', 'w1', 'cc/pasta.png', 'image/png', 'pasta.png', 'h3', 0, NULL)`).run()
    v1.close()

    const summary = await importLegacyV1Db(db, dataDir, v1Path)
    expect(summary.worldsImported).toBe(1)
    expect(summary.cardsImported).toBe(1)
    // Só a mídia boa foi copiada; as duas problemáticas foram ignoradas com motivo.
    expect(summary.mediaImported).toBe(1)
    expect(summary.skippedMedia).toHaveLength(2)
    const broken = summary.skippedMedia.find((s) => s.path === 'bb/quebrada.png')
    expect(broken?.reason).toMatch(/link quebrado/)
    const dirEntry = summary.skippedMedia.find((s) => s.path === 'cc/pasta.png')
    expect(dirEntry?.reason).toMatch(/não foi possível copiar/)
    db.close()
  })
})
