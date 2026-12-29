import Database from 'better-sqlite3'
import AdmZip from 'adm-zip'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { CHANNELS, PLAYER_CHANNEL_CLASS, playerChannelAllowed, playerChannelClass } from '@atlas/core/ipc'
import { initializeDatabase } from '@atlas/core/db/initialize'
import { exportWorldZip } from '@atlas/core/services/backup'
import { setBodyText } from '@atlas/core/services/content'
import { recordDiceRoll } from '@atlas/core/services/dice'
import { searchCards } from '@atlas/core/services/links'
import { createRollTable, rollOnTable } from '@atlas/core/services/rollTables'
import { createCard, createWorld, getCard, listCards } from '@atlas/core/services/store'

/**
 * 1.0.22 — Fase 5 item 35: modo jogador blindado contra esquecimento.
 * Todo canal IPC tem classe explícita (leitura filtrada / recusado /
 * permitido), canal sem classificação é recusado no modo jogador
 * (fail-closed) e o comportamento de hoje continua: dado e tabela
 * rolam, leitura sai sem segredo, escrita e Mesa são recusados.
 */

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const read = (rel: string) => readFileSync(join(root, rel), 'utf8').replace(/\r\n/g, '\n')
const PLAYER = { playerMode: true }

function openTestDb(): Database.Database {
  const db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  initializeDatabase(db)
  return db
}

describe('1.0.22 — classificação exaustiva dos canais', () => {
  it('todo canal em CHANNELS tem exatamente uma classe (canal novo sem classe quebra aqui)', () => {
    const channelKeys = Object.keys(CHANNELS).sort()
    const classifiedKeys = Object.keys(PLAYER_CHANNEL_CLASS).sort()
    expect(classifiedKeys).toEqual(channelKeys)
    const values = Object.values(CHANNELS)
    expect(new Set(values).size).toBe(values.length)
    for (const key of channelKeys as (keyof typeof CHANNELS)[]) {
      expect(playerChannelClass(CHANNELS[key]), key).toBe(PLAYER_CHANNEL_CLASS[key])
    }
  })

  it('contagem por classe', () => {
    const counts = { 'leitura-filtrada': 0, 'recusado-no-jogador': 0, 'permitido-no-jogador': 0 }
    for (const cls of Object.values(PLAYER_CHANNEL_CLASS)) counts[cls] += 1
    expect(counts).toEqual({
      'leitura-filtrada': 65,
      // 1.0.32: +3 canais do renomear (prévia/aplicar/desfazer), recusados no jogador.
      'recusado-no-jogador': 155,
      'permitido-no-jogador': 30,
    })
    expect(Object.keys(CHANNELS)).toHaveLength(250)
  })

  it('fail-closed: canal fictício sem classificação é recusado no modo jogador', () => {
    expect(playerChannelClass('atlas:funcao-nova:segredo')).toBeUndefined()
    expect(playerChannelAllowed('atlas:funcao-nova:segredo', true)).toBe(false)
    expect(playerChannelAllowed('', true)).toBe(false)
    // Fora do modo jogador nada muda: a trava só existe com ele ligado.
    expect(playerChannelAllowed('atlas:funcao-nova:segredo', false)).toBe(true)
    expect(playerChannelAllowed(CHANNELS.cardsCreate, false)).toBe(true)
  })

  it('o que o jogador podia fazer continua podendo; escrita e Mesa continuam recusados', () => {
    const allowed = [
      CHANNELS.playerModeSet, // ligar/desligar o modo
      CHANNELS.diceRoll, // rolar dado
      CHANNELS.tablesRoll, // rolar tabela
      CHANNELS.scaleGet, // medir com a régua
      CHANNELS.cardsList,
      CHANNELS.cardsGet,
      CHANNELS.cardsSearch,
      CHANNELS.backupExportPlayerWorldDialog, // cópia do jogador, filtrada
      CHANNELS.radioState,
      CHANNELS.appSettingsSet,
      CHANNELS.updateCheck,
    ]
    for (const channel of allowed) expect(playerChannelAllowed(channel, true), channel).toBe(true)

    const refused = [
      CHANNELS.cardsCreate,
      CHANNELS.cardsUpdate,
      CHANNELS.cardsRemove,
      CHANNELS.cardsUpdateSync, // autosave síncrono
      CHANNELS.chaptersUpdateSync,
      CHANNELS.mesaCombatGet, // Mesa é só do mestre, nem ler
      CHANNELS.mesaNotesGet,
      CHANNELS.backupImport,
      CHANNELS.markdownImportFilesDialog,
      CHANNELS.searchRebuild, // escreve no banco (1.0.22)
      CHANNELS.dataDirChoose,
      CHANNELS.diceClearHistory,
    ]
    for (const channel of refused) expect(playerChannelAllowed(channel, true), channel).toBe(false)
  })

  it('o main usa a trava única (sem lista paralela) e o updater passa por ela', () => {
    const main = read('apps/desktop/src/main/index.ts')
    expect(main).not.toContain('PLAYER_READONLY')
    expect(main).toContain('playerChannelAllowed(channel, playerWorldId !== null)')
    expect(main).toContain('playerChannelAllowed(CHANNELS.cardsUpdateSync')
    expect(main).toContain('playerChannelAllowed(CHANNELS.chaptersUpdateSync')
    expect(main).toContain('registerUpdaterIpc(() => playerWorldId !== null)')
    const updater = read('apps/desktop/src/main/updater.ts')
    expect(updater).toContain('playerChannelAllowed(channel, isPlayerMode())')
  })
})

describe('1.0.22 — segredo fora de tela, busca e cópia; dado ainda rola', () => {
  it('lista, card aberto e busca do jogador não mostram segredo; mestre continua vendo', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo' })
    const secret = createCard(db, {
      worldId: world.id,
      title: 'Vilão Oculto',
      secret: true,
      content: setBodyText({ type: 'doc', content: [{ type: 'paragraph' }] }, 'Plano xablau.'),
    })
    createCard(db, {
      worldId: world.id,
      title: 'Taverna',
      content: setBodyText(
        { type: 'doc', content: [{ type: 'paragraph' }] },
        'A taverna é acolhedora. ||Palavra zumbido.||',
      ),
    })
    expect(listCards(db, world.id, undefined, PLAYER).map((c) => c.title)).toEqual(['Taverna'])
    expect(getCard(db, secret.id, PLAYER)).toBeNull()
    expect(searchCards(db, world.id, 'zumbido', PLAYER)).toEqual([])
    expect(searchCards(db, world.id, 'xablau', PLAYER)).toEqual([])
    expect(searchCards(db, world.id, 'taverna', PLAYER).map((c) => c.title)).toEqual(['Taverna'])
    expect(getCard(db, secret.id)?.title).toBe('Vilão Oculto')
  })

  it('rolar tabela no modo jogador sai limpo de segredo (antes o item voltava cru)', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo' })
    const table = createRollTable(db, {
      worldId: world.id,
      name: 'Encontros ||do vilão||',
      items: ['Goblin ||servo do Vilão Oculto||'],
    })
    const playerRoll = rollOnTable(db, table.id, () => 0, PLAYER)
    expect(playerRoll.tableName).toBe('Encontros')
    expect(playerRoll.item).toBe('Goblin')
    expect(playerRoll.roll.label).not.toContain('Vilão')
    // Mestre rola e vê o item inteiro, como sempre.
    const gmRoll = rollOnTable(db, table.id, () => 0)
    expect(gmRoll.item).toContain('Vilão Oculto')
  })

  it('dado rola e cópia do jogador sai sem segredo', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo ||zumbido||' })
    createCard(db, {
      worldId: world.id,
      title: 'Vilão Oculto',
      secret: true,
      content: setBodyText({ type: 'doc', content: [{ type: 'paragraph' }] }, 'Plano xablau.'),
    })
    const roll = recordDiceRoll(db, { worldId: world.id, selection: [{ kind: 'd20', count: 1 }] }, () => 0.5)
    expect(roll.total).toBe(11)

    const dir = mkdtempSync(join(tmpdir(), 'atlas-122-'))
    const zipPath = join(dir, 'jogadores.zip')
    exportWorldZip(db, dir, world.id, zipPath, { playerCopy: true })
    const tablesJson = new AdmZip(zipPath).getEntry('tables.json')!.getData().toString('utf-8')
    expect(tablesJson).not.toContain('Vilão Oculto')
    expect(tablesJson).not.toContain('xablau')
    expect(tablesJson).not.toContain('zumbido')
  })
})

describe('1.0.22 — versão', () => {
  it('package, lock, README e CHANGELOG na 1.0.22', () => {
    expect(JSON.parse(read('package.json')).version).toBe('1.0.40')
    const lock = JSON.parse(read('package-lock.json'))
    expect(lock.version).toBe('1.0.40')
    expect(lock.packages[''].version).toBe('1.0.40')
    expect(read('README.md')).toContain('Versão atual: **1.0.40**')
    expect(read('README.md')).toContain('Current version: **1.0.40**')
    expect(read('CHANGELOG.md')).toContain('## 1.0.22')
  })
})
