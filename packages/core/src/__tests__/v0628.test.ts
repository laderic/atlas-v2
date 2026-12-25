import Database from 'better-sqlite3'
import AdmZip from 'adm-zip'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { initializeDatabase } from '@atlas/core/db/initialize'
import { LATEST_VERSION, currentVersion, ensure0628, runMigrations } from '@atlas/core/db/migrations'
import { exportBackupZip, exportWorldZip, importSaveZip } from '@atlas/core/services/backup'
import { addBoardEdge, addBoardNode, createBoard, listBoardEdges, listBoardNodes, setTextNode, addBlankNode } from '@atlas/core/services/boards'
import { listCardVersions } from '@atlas/core/services/cardVersions'
import { addMention, docText, extractMentions, extractTags, setBodyText } from '@atlas/core/services/content'
import { listBacklinks, listMentions, listWorldTags, searchCards } from '@atlas/core/services/links'
import { addMapPin, createMap, listMapPins, listMapSummaries } from '@atlas/core/services/maps'
import { listMedia, storeMedia } from '@atlas/core/services/media'
import { stripSecretText } from '@atlas/core/services/secrets'
import { createCard, createWorld, getCard, getWorldStats, listCards, updateCard } from '@atlas/core/services/store'
import { buildPlayerWorldManifest, buildWorldManifest } from '@atlas/core/services/worldTransfer'

/**
 * 0.6.28 — modo jogador com segredos (escolha do laderic depois da
 * pesquisa de concorrentes): card inteiro secreto e trecho `||…||`
 * dentro do card. Aqui fica a regra que não pode vazar: lista, home,
 * busca, card aberto, menções/backlinks, tags, quadro, pins, mídia,
 * histórico e a cópia exportada para os jogadores — e desligar o modo
 * (ler sem a opção) devolve tudo exatamente como estava.
 */

const PLAYER = { playerMode: true }

function openTestDb(): Database.Database {
  const db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  initializeDatabase(db)
  return db
}

function doc(text: string, extraTags: string[] = []) {
  return setBodyText({ type: 'doc', content: [{ type: 'paragraph' }] }, text, extraTags)
}

describe('0.6.28 — modo jogador com segredos', () => {
  it('migração v22 cria cards.secret e o ensure é idempotente', () => {
    const db = new Database(':memory:')
    db.pragma('foreign_keys = ON')
    runMigrations(db)
    expect(LATEST_VERSION).toBe(25)
    expect(currentVersion(db)).toBe(25)
    ensure0628(db)
    ensure0628(db)
    const cols = (db.pragma('table_info(cards)') as { name: string }[]).map((c) => c.name)
    expect(cols).toContain('secret')
  })

  it('trecho secreto: strip limpa, sem fechamento esconde até o fim', () => {
    expect(stripSecretText('A taverna ||é do vilão|| fica na praça.')).toBe('A taverna fica na praça.')
    expect(stripSecretText('Público ||segredo sem fim')).toBe('Público')
    expect(stripSecretText('Sem segredo.')).toBe('Sem segredo.')
  })

  it('menção e tag dentro de trecho secreto não viram link nem tag', () => {
    const content = doc('Texto público #vivo ||segredo #oculto|| fim', ['vivo', 'oculto'])
    expect(extractTags(content)).toEqual(['vivo'])
    expect(extractMentions(content).size).toBe(0)
  })

  it('modo jogador esconde card secreto e trecho em lista, busca, card, home, menções e tags', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo' })
    const secret = createCard(db, {
      worldId: world.id,
      title: 'Vilão Oculto',
      secret: true,
      content: doc('Plano maligno xablau.'),
    })
    const pub = createCard(db, {
      worldId: world.id,
      title: 'Taverna',
      content: doc('A taverna é acolhedora. ||O dono é o Vilão Oculto, palavra zumbido.|| #local', ['local']),
    })
    // Menção pública ao card secreto (rótulo é o título secreto).
    updateCard(db, pub.id, { content: addMention(pub.content, secret.id, secret.title) })

    // Mestre vê tudo.
    expect(listCards(db, world.id).map((c) => c.title).sort()).toEqual(['Taverna', 'Vilão Oculto'])
    expect(getCard(db, secret.id)?.secret).toBe(true)

    // Jogador: lista, card aberto e contagens sem o segredo.
    const playerCards = listCards(db, world.id, undefined, PLAYER)
    expect(playerCards.map((c) => c.title)).toEqual(['Taverna'])
    expect(docText(playerCards[0].content)).not.toContain('zumbido')
    expect(docText(playerCards[0].content)).not.toContain('Vilão')
    expect(docText(playerCards[0].content)).toContain('acolhedora')
    expect(getCard(db, secret.id, PLAYER)).toBeNull()
    const stats = getWorldStats(db, world.id, PLAYER)
    expect(stats.totalCards).toBe(1)
    expect(stats.recent.map((c) => c.title)).not.toContain('Vilão Oculto')

    // Busca: título secreto e palavra só do trecho não acham nada.
    expect(searchCards(db, world.id, 'Vilão', PLAYER)).toEqual([])
    expect(searchCards(db, world.id, 'zumbido', PLAYER)).toEqual([])
    expect(searchCards(db, world.id, 'xablau', PLAYER)).toEqual([])
    expect(searchCards(db, world.id, 'taverna', PLAYER).map((c) => c.title)).toEqual(['Taverna'])
    // Mestre continua achando.
    expect(searchCards(db, world.id, 'zumbido').length).toBeGreaterThan(0)

    // Menções/backlinks/tags sem vazar.
    expect(listMentions(db, pub.id, PLAYER).map((c) => c.title)).not.toContain('Vilão Oculto')
    expect(listBacklinks(db, secret.id, PLAYER)).toEqual([])
    expect(listWorldTags(db, world.id, PLAYER).map((t) => t.tag)).toContain('local')

    // Desligar restaura exatamente: nada foi apagado do banco.
    expect(getCard(db, secret.id)?.title).toBe('Vilão Oculto')
    expect(docText(getCard(db, pub.id)!.content)).toContain('zumbido')
  })

  it('quadro e mapa: nó, ligação e pin de card secreto somem no modo jogador', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo' })
    const secret = createCard(db, { worldId: world.id, title: 'Covil', secret: true })
    const pub = createCard(db, { worldId: world.id, title: 'Vila' })
    const board = createBoard(db, { worldId: world.id, name: 'Quadro' })
    addBoardNode(db, { boardId: board.id, cardId: secret.id, x: 0, y: 0 })
    addBoardNode(db, { boardId: board.id, cardId: pub.id, x: 10, y: 10 })
    const blank = addBlankNode(db, { boardId: board.id, x: 20, y: 20 })
    setTextNode(db, blank.id, 'Nota pública ||nota secreta||')
    addBoardEdge(db, { boardId: board.id, sourceCardId: pub.id, targetCardId: secret.id, label: 'leva ao covil' })

    const nodes = listBoardNodes(db, board.id, PLAYER)
    expect(nodes.some((n) => n.cardId === secret.id)).toBe(false)
    expect(JSON.stringify(nodes)).not.toContain('nota secreta')
    expect(listBoardEdges(db, board.id, PLAYER)).toEqual([])
    expect(listBoardNodes(db, board.id).some((n) => n.cardId === secret.id)).toBe(true)

    const map = createMap(db, { worldId: world.id, name: 'Mapa', kind: 'drawn' })
    addMapPin(db, { mapId: map.id, cardId: secret.id, x: 0.5, y: 0.5 })
    addMapPin(db, { mapId: map.id, cardId: pub.id, x: 0.2, y: 0.2 })
    expect(listMapPins(db, map.id, PLAYER).map((p) => p.cardId)).toEqual([pub.id])
    expect(listMapSummaries(db, world.id, PLAYER)[0].pinCount).toBe(1)
    expect(listMapPins(db, map.id)).toHaveLength(2)
  })

  it('histórico de versões some no modo jogador e mídia só de segredo também', () => {
    const db = openTestDb()
    const dataDir = mkdtempSync(join(tmpdir(), 'atlas-0628-'))
    const world = createWorld(db, { name: 'Mundo' })
    const secretMedia = storeMedia(db, join(dataDir, 'media'), {
      worldId: world.id,
      buffer: Buffer.from('imagem-secreta'),
      name: 'covil.png',
      type: 'image/png',
    })
    const secret = createCard(db, { worldId: world.id, title: 'Covil', secret: true, coverMediaId: secretMedia.id })
    const pub = createCard(db, { worldId: world.id, title: 'Vila', content: doc('Vila calma. ||segredo antigo||') })
    updateCard(db, pub.id, { content: doc('Vila calma. ||segredo novo||') })

    expect(listCardVersions(db, pub.id).length).toBeGreaterThan(0)
    expect(listCardVersions(db, pub.id, PLAYER)).toEqual([])
    expect(listMedia(db, world.id, PLAYER).map((m) => m.id)).not.toContain(secretMedia.id)
    expect(listMedia(db, world.id).map((m) => m.id)).toContain(secretMedia.id)
    expect(secret.secret).toBe(true)
  })

  it('cópia do jogador: manifesto e ZIP sem card, trecho, mídia nem histórico secretos; save normal leva tudo', async () => {
    const db = openTestDb()
    const dataDir = mkdtempSync(join(tmpdir(), 'atlas-0628-'))
    const mediaDir = join(dataDir, 'media')
    const world = createWorld(db, { name: 'Mundo' })
    const secretMedia = storeMedia(db, mediaDir, {
      worldId: world.id,
      buffer: Buffer.from('imagem-secreta'),
      name: 'covil.png',
      type: 'image/png',
    })
    createCard(db, {
      worldId: world.id,
      title: 'Vilão Oculto',
      secret: true,
      coverMediaId: secretMedia.id,
      content: doc('Plano xablau.'),
    })
    const pub = createCard(db, {
      worldId: world.id,
      title: 'Taverna',
      content: doc('Acolhedora. ||dono é o vilão, zumbido||'),
    })
    updateCard(db, pub.id, { content: doc('Acolhedora demais. ||dono é o vilão, zumbido||') })

    const { manifest, mediaFilePaths } = buildPlayerWorldManifest(db, world.id)
    const raw = JSON.stringify(manifest)
    expect(manifest.playerCopy).toBe(true)
    expect(raw).not.toContain('Vilão Oculto')
    expect(raw).not.toContain('zumbido')
    expect(raw).not.toContain('xablau')
    expect(raw).toContain('Taverna')
    expect(mediaFilePaths).not.toContain(secretMedia.filePath)
    expect((manifest.tables.card_versions ?? [])).toEqual([])

    // Save normal e backup completo continuam com os segredos.
    const normal = buildWorldManifest(db, world.id).manifest
    expect(JSON.stringify(normal)).toContain('Vilão Oculto')
    expect(JSON.stringify(normal)).toContain('zumbido')

    // ZIP da cópia importado num Atlas limpo: busca não acha segredo.
    const zipPath = join(dataDir, 'jogadores.zip')
    exportWorldZip(db, mediaDir, world.id, zipPath, { playerCopy: true })
    const zip = new AdmZip(zipPath)
    const tablesJson = zip.getEntry('tables.json')!.getData().toString('utf-8')
    expect(tablesJson).not.toContain('zumbido')
    expect(zip.getEntries().map((e) => e.entryName).join(' ')).not.toContain(secretMedia.filePath.split('/').pop()!)

    const db2 = openTestDb()
    const dataDir2 = mkdtempSync(join(tmpdir(), 'atlas-0628-import-'))
    await importSaveZip(db2, dataDir2, zipPath)
    expect(listCards(db2, world.id).map((c) => c.title)).toEqual(['Taverna'])
    expect(searchCards(db2, world.id, 'zumbido')).toEqual([])
    expect(searchCards(db2, world.id, 'Vilão')).toEqual([])

    // Backup completo com modo jogador ligado filtra aquele mundo.
    const fullZip = join(dataDir, 'completo-jogador.zip')
    exportBackupZip(db, mediaDir, fullZip, { playerWorldId: world.id })
    const fullTables = new AdmZip(fullZip).getEntry('tables.json')!.getData().toString('utf-8')
    expect(fullTables).not.toContain('zumbido')
    expect(fullTables).not.toContain('Vilão Oculto')
  })
})
