import Database from 'better-sqlite3'
import AdmZip from 'adm-zip'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { initializeDatabase } from '@atlas/core/db/initialize'
import { PLAYER_MASTER_ONLY_TABLES } from '@atlas/core/db/tableRegistry'
import { CHANNELS, playerChannelAllowed } from '@atlas/core/ipc'
import { enEditor, ptEditor } from '@atlas/core/locales/editorTools'
import { enTutorial, ptTutorial } from '@atlas/core/locales/tutorial'
import { exportWorldZip } from '@atlas/core/services/backup'
import { addMapPin, createMap, listMapPins, listMaps } from '@atlas/core/services/maps'
import { createCard, createFolder, createWorld, getCard, listCards, listFolders } from '@atlas/core/services/store'
import {
  emptyTrash,
  listTrash,
  removeTrashForever,
  restoreTrash,
  trashCard,
  trashFolder,
  trashMap,
} from '@atlas/core/services/trash'

/**
 * 1.0.25 — lixeira de verdade (ideia da análise do Cythera): card,
 * pasta e mapa apagados vão para a lixeira do mundo, com restaurar e
 * apagar de vez. Não vaza no modo jogador nem na cópia do jogador;
 * save antigo abre igual.
 */

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const read = (rel: string) => readFileSync(join(root, rel), 'utf8').replace(/\r\n/g, '\n')

function openTestDb(): Database.Database {
  const db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  initializeDatabase(db)
  return db
}

describe('1.0.25 — card na lixeira', () => {
  it('apaga, lista, restaura com links e busca; apagar de vez some', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo' })
    const hero = createCard(db, { worldId: world.id, title: 'Herói' })
    const villain = createCard(db, { worldId: world.id, title: 'Vilão' })
    db.prepare(`INSERT INTO card_links (source_card_id, target_card_id, relation) VALUES (?, ?, 'inimigo')`).run(hero.id, villain.id)

    const item = trashCard(db, villain.id)!
    expect(item.kind).toBe('card')
    expect(getCard(db, villain.id)).toBeNull()
    expect(listTrash(db, world.id).map((i) => i.name)).toEqual(['Vilão'])

    const restored = restoreTrash(db, item.id)!
    expect(restored.name).toBe('Vilão')
    expect(getCard(db, villain.id)?.title).toBe('Vilão')
    expect(listTrash(db, world.id)).toEqual([])
    const links = db.prepare(`SELECT * FROM card_links`).all() as unknown[]
    expect(links).toHaveLength(1)

    const again = trashCard(db, villain.id)!
    removeTrashForever(db, again.id)
    expect(listTrash(db, world.id)).toEqual([])
    expect(getCard(db, villain.id)).toBeNull()
  })
})

describe('1.0.25 — pasta e mapa na lixeira', () => {
  it('pasta volta com subpasta e cards dentro; mapa volta com pin', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo' })
    const folder = createFolder(db, { worldId: world.id, name: 'Reinos' })
    const sub = createFolder(db, { worldId: world.id, name: 'Norte', parentId: folder.id })
    const card = createCard(db, { worldId: world.id, title: 'Capital', folderId: sub.id })

    const folderItem = trashFolder(db, folder.id)!
    expect(listFolders(db, world.id)).toEqual([])
    expect(getCard(db, card.id)?.folderId).toBeNull()
    restoreTrash(db, folderItem.id)
    expect(listFolders(db, world.id).map((f) => f.name).sort()).toEqual(['Norte', 'Reinos'])
    expect(getCard(db, card.id)?.folderId).toBe(sub.id)

    const map = createMap(db, { worldId: world.id, name: 'Continente', kind: 'drawn' })
    addMapPin(db, { mapId: map.id, cardId: card.id, x: 0.5, y: 0.5 })
    const mapItem = trashMap(db, map.id)!
    expect(listMaps(db, world.id)).toEqual([])
    restoreTrash(db, mapItem.id)
    expect(listMaps(db, world.id).map((m) => m.name)).toEqual(['Continente'])
    expect(listMapPins(db, map.id)).toHaveLength(1)
  })

  it('esvaziar apaga tudo do mundo', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo' })
    const a = createCard(db, { worldId: world.id, title: 'A' })
    const b = createCard(db, { worldId: world.id, title: 'B' })
    trashCard(db, a.id)
    trashCard(db, b.id)
    expect(emptyTrash(db, world.id)).toBe(2)
    expect(listTrash(db, world.id)).toEqual([])
    expect(listCards(db, world.id)).toEqual([])
  })
})

describe('1.0.25 — não vaza para o jogador', () => {
  it('canais recusados no modo jogador e tabela só do mestre', () => {
    for (const channel of [CHANNELS.trashList, CHANNELS.trashRestore, CHANNELS.trashRemove, CHANNELS.trashEmpty]) {
      expect(playerChannelAllowed(channel, true), channel).toBe(false)
      expect(playerChannelAllowed(channel, false), channel).toBe(true)
    }
    expect(PLAYER_MASTER_ONLY_TABLES).toContain('trash_items')
  })

  it('cópia do jogador não leva a lixeira (nem nome de segredo apagado)', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo' })
    const secret = createCard(db, { worldId: world.id, title: 'Segredo Apagado' })
    trashCard(db, secret.id)
    const dir = mkdtempSync(join(tmpdir(), 'atlas-trash-'))
    const zipPath = join(dir, 'jogador.zip')
    exportWorldZip(db, dir, world.id, zipPath, { playerCopy: true })
    const tablesJson = new AdmZip(zipPath).getEntry('tables.json')!.getData().toString('utf-8')
    expect(tablesJson).not.toContain('Segredo Apagado')
    expect(JSON.parse(tablesJson).tables.trash_items ?? []).toEqual([])
    // O save normal do mundo leva a lixeira junto (é parte do mundo).
    const normalPath = join(dir, 'mundo.zip')
    exportWorldZip(db, dir, world.id, normalPath)
    const normalJson = new AdmZip(normalPath).getEntry('tables.json')!.getData().toString('utf-8')
    expect(normalJson).toContain('trash_items')
    expect(normalJson).toContain('Segredo Apagado')
  })

  it('banco antigo sem a tabela abre igual (ensure cria vazia)', () => {
    const db = new Database(':memory:')
    db.pragma('foreign_keys = ON')
    initializeDatabase(db)
    db.exec(`DROP TABLE trash_items`)
    expect(listTrash(db, 'qualquer')).toEqual([])
    initializeDatabase(db)
    expect(listTrash(db, 'qualquer')).toEqual([])
  })
})

describe('1.0.25 — tela, textos e tutorial', () => {
  it('painel em Dados e backup, escondido no modo jogador', () => {
    const panel = read('apps/desktop/src/renderer/src/components/TrashPanel.tsx')
    expect(panel).toContain('data-trash-panel')
    expect(panel).toContain('usePlayerMode')
    expect(read('apps/desktop/src/renderer/src/components/GroupedViews.tsx')).toContain('<TrashPanel />')
    const main = read('apps/desktop/src/main/index.ts')
    expect(main).toContain('trashCard(db, id)')
    expect(main).toContain('trashFolder(db, id)')
    expect(main).toContain('trashMap(db, id)')
    expect(Object.keys(enEditor).sort()).toEqual(Object.keys(ptEditor).sort())
    expect(ptTutorial['tutorial.step.31.text']).toContain('Lixeira do mundo')
    expect(enTutorial['tutorial.step.31.text']).toContain('World trash')
  })
})

describe('1.0.25 — versão', () => {
  it('package, lock, README e CHANGELOG na 1.0.25', () => {
    expect(JSON.parse(read('package.json')).version).toBe('1.0.40')
    const lock = JSON.parse(read('package-lock.json'))
    expect(lock.version).toBe('1.0.40')
    expect(lock.packages[''].version).toBe('1.0.40')
    expect(read('README.md')).toContain('Versão atual: **1.0.40**')
    expect(read('CHANGELOG.md')).toContain('## 1.0.25')
  })
})
