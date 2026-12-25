import Database from 'better-sqlite3'
import AdmZip from 'adm-zip'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { initializeDatabase } from '@atlas/core/db/initialize'
import { LATEST_VERSION, currentVersion, ensure0629, runMigrations } from '@atlas/core/db/migrations'
import { translate } from '@atlas/core/locales'
import { exportWorldZip, importSaveZip } from '@atlas/core/services/backup'
import { wikiArticleInput } from '@atlas/core/services/bookExport'
import { setBodyText } from '@atlas/core/services/content'
import { isMediaInUse, listMedia, storeMedia } from '@atlas/core/services/media'
import { mediaUsage } from '@atlas/core/services/mediaLibrary'
import { createCard, createWorld, removeCard } from '@atlas/core/services/store'
import {
  createWikiBlock,
  deleteWikiBlock,
  listWikiBlocks,
  listWorldWikiBlocks,
  reorderWikiBlocks,
  updateWikiBlock,
} from '@atlas/core/services/wikiBlocks'
import { buildPlayerWorldManifest, buildWorldManifest } from '@atlas/core/services/worldTransfer'

/**
 * 0.6.29 — Wiki no estilo página com caixa de informações (referência
 * do LegendKeeper que o laderic mandou): banner, duas colunas e a
 * caixa lateral montável por blocos (texto com rótulo, imagem da
 * biblioteca, link para outro card). Aqui fica a regra: bloco
 * salvando/editando/removendo/reordenando, save levando os blocos,
 * save antigo sem a tabela importando, e o modo jogador (0.6.28) sem
 * vazar bloco de card secreto, trecho `||…||` nem link para segredo.
 */

const PLAYER = { playerMode: true }

function openTestDb(): Database.Database {
  const db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  initializeDatabase(db)
  return db
}

function doc(text: string) {
  return setBodyText({ type: 'doc', content: [{ type: 'paragraph' }] }, text, [])
}

describe('0.6.29 — Wiki com caixa de informações e blocos', () => {
  it('migração v23 cria wiki_blocks e o ensure é idempotente', () => {
    const db = new Database(':memory:')
    db.pragma('foreign_keys = ON')
    runMigrations(db)
    expect(LATEST_VERSION).toBe(27)
    expect(currentVersion(db)).toBe(27)
    ensure0629(db)
    ensure0629(db)
    const cols = (db.pragma('table_info(wiki_blocks)') as { name: string }[]).map((c) => c.name)
    expect(cols).toEqual(
      expect.arrayContaining(['id', 'card_id', 'kind', 'label', 'text', 'media_id', 'target_card_id', 'position']),
    )
  })

  it('blocos de texto, imagem e link: criar, listar na ordem, editar, reordenar e remover', () => {
    const db = openTestDb()
    const dataDir = mkdtempSync(join(tmpdir(), 'atlas-0629-'))
    const world = createWorld(db, { name: 'Mundo' })
    const hero = createCard(db, { worldId: world.id, title: 'Amryn', content: doc('Biografia longa.') })
    const klass = createCard(db, { worldId: world.id, title: 'Paladina' })
    const portrait = storeMedia(db, join(dataDir, 'media'), {
      worldId: world.id,
      buffer: Buffer.from('retrato'),
      name: 'amryn.png',
      type: 'image/png',
    })

    const phrase = createWikiBlock(db, {
      cardId: hero.id,
      kind: 'text',
      label: 'Frase de efeito',
      text: '"Busque a luz."',
    })
    const image = createWikiBlock(db, {
      cardId: hero.id,
      kind: 'image',
      label: 'Retrato',
      mediaId: portrait.id,
    })
    const link = createWikiBlock(db, {
      cardId: hero.id,
      kind: 'link',
      label: 'Classe',
      targetCardId: klass.id,
    })
    expect([phrase.position, image.position, link.position]).toEqual([0, 1, 2])
    expect(listWikiBlocks(db, hero.id).map((b) => b.label)).toEqual([
      'Frase de efeito',
      'Retrato',
      'Classe',
    ])
    // A imagem do bloco está em uso: a biblioteca não apaga por acidente.
    expect(isMediaInUse(db, portrait.id)).toBe(true)
    expect(mediaUsage(db, portrait.id)).toContain('wiki-block')

    const edited = updateWikiBlock(db, phrase.id, { label: 'Lema', text: '"A luz guia."' })
    expect(edited.label).toBe('Lema')
    expect(edited.text).toBe('"A luz guia."')

    const reordered = reorderWikiBlocks(db, hero.id, [link.id, phrase.id, image.id])
    expect(reordered.map((b) => b.id)).toEqual([link.id, phrase.id, image.id])
    expect(reordered.map((b) => b.position)).toEqual([0, 1, 2])

    deleteWikiBlock(db, phrase.id)
    const after = listWikiBlocks(db, hero.id)
    expect(after.map((b) => b.id)).toEqual([link.id, image.id])
    expect(after.map((b) => b.position)).toEqual([0, 1])

    // Apagar o card apaga os blocos junto (CASCADE).
    removeCard(db, hero.id)
    expect(listWorldWikiBlocks(db, world.id)).toEqual([])
  })

  it('recusas: sem rótulo, texto vazio, imagem de outro mundo, link para si ou outro mundo', () => {
    const db = openTestDb()
    const dataDir = mkdtempSync(join(tmpdir(), 'atlas-0629-'))
    const world = createWorld(db, { name: 'Mundo' })
    const other = createWorld(db, { name: 'Outro' })
    const hero = createCard(db, { worldId: world.id, title: 'Amryn' })
    const foreignCard = createCard(db, { worldId: other.id, title: 'Estranho' })
    const foreignMedia = storeMedia(db, join(dataDir, 'media'), {
      worldId: other.id,
      buffer: Buffer.from('outra'),
      name: 'outra.png',
      type: 'image/png',
    })

    expect(() =>
      createWikiBlock(db, { cardId: hero.id, kind: 'text', label: '  ', text: 'oi' }),
    ).toThrow(/bloco-sem-rotulo/)
    expect(() =>
      createWikiBlock(db, { cardId: hero.id, kind: 'text', label: 'Lema', text: '  ' }),
    ).toThrow(/bloco-sem-texto/)
    expect(() =>
      createWikiBlock(db, { cardId: hero.id, kind: 'image', label: 'Retrato' }),
    ).toThrow(/bloco-sem-imagem/)
    expect(() =>
      createWikiBlock(db, { cardId: hero.id, kind: 'image', label: 'Retrato', mediaId: foreignMedia.id }),
    ).toThrow(/bloco-sem-imagem/)
    expect(() =>
      createWikiBlock(db, { cardId: hero.id, kind: 'link', label: 'Classe', targetCardId: hero.id }),
    ).toThrow(/bloco-sem-destino/)
    expect(() =>
      createWikiBlock(db, { cardId: hero.id, kind: 'link', label: 'Classe', targetCardId: foreignCard.id }),
    ).toThrow(/bloco-sem-destino/)
    expect(listWikiBlocks(db, hero.id)).toEqual([])
  })

  it('modo jogador: bloco de card secreto some, trecho limpa, link para segredo sai, mídia do bloco público fica', () => {
    const db = openTestDb()
    const dataDir = mkdtempSync(join(tmpdir(), 'atlas-0629-'))
    const world = createWorld(db, { name: 'Mundo' })
    const secret = createCard(db, { worldId: world.id, title: 'Vilão Oculto', secret: true })
    const pub = createCard(db, { worldId: world.id, title: 'Amryn', content: doc('Biografia.') })
    const portrait = storeMedia(db, join(dataDir, 'media'), {
      worldId: world.id,
      buffer: Buffer.from('retrato'),
      name: 'amryn.png',
      type: 'image/png',
    })
    createWikiBlock(db, {
      cardId: pub.id,
      kind: 'text',
      label: 'Lema ||segredo do lema||',
      text: 'Busque a luz. ||Ela é filha do Vilão Oculto, zumbido.||',
    })
    createWikiBlock(db, { cardId: pub.id, kind: 'image', label: 'Retrato', mediaId: portrait.id })
    createWikiBlock(db, { cardId: pub.id, kind: 'link', label: 'Mestre', targetCardId: secret.id })
    createWikiBlock(db, { cardId: secret.id, kind: 'text', label: 'Plano', text: 'Plano xablau.' })

    const playerBlocks = listWikiBlocks(db, pub.id, PLAYER)
    expect(playerBlocks.map((b) => b.kind)).toEqual(['text', 'image'])
    expect(JSON.stringify(playerBlocks)).not.toContain('zumbido')
    expect(JSON.stringify(playerBlocks)).not.toContain('Vilão Oculto')
    expect(listWikiBlocks(db, secret.id, PLAYER)).toEqual([])
    expect(listWorldWikiBlocks(db, world.id, PLAYER).map((b) => b.cardId)).toEqual([pub.id, pub.id])
    // A imagem do bloco público continua visível na biblioteca do jogador.
    expect(listMedia(db, world.id, PLAYER).map((m) => m.id)).toContain(portrait.id)
    // Desligar o modo devolve tudo como estava.
    expect(listWikiBlocks(db, pub.id)).toHaveLength(3)
    expect(listWikiBlocks(db, secret.id)).toHaveLength(1)
  })

  it('save do mundo leva os blocos e a importação traz de volta; cópia do jogador não vaza', async () => {
    const db = openTestDb()
    const dataDir = mkdtempSync(join(tmpdir(), 'atlas-0629-save-'))
    const mediaDir = join(dataDir, 'media')
    const world = createWorld(db, { name: 'Mundo' })
    const secret = createCard(db, { worldId: world.id, title: 'Vilão Oculto', secret: true })
    const hero = createCard(db, { worldId: world.id, title: 'Amryn', content: doc('Biografia.') })
    const klass = createCard(db, { worldId: world.id, title: 'Paladina' })
    const portrait = storeMedia(db, mediaDir, {
      worldId: world.id,
      buffer: Buffer.from('retrato'),
      name: 'amryn.png',
      type: 'image/png',
    })
    createWikiBlock(db, { cardId: hero.id, kind: 'text', label: 'Lema', text: 'Busque a luz. ||zumbido||' })
    createWikiBlock(db, { cardId: hero.id, kind: 'image', label: 'Retrato', mediaId: portrait.id })
    createWikiBlock(db, { cardId: hero.id, kind: 'link', label: 'Classe', targetCardId: klass.id })
    createWikiBlock(db, { cardId: hero.id, kind: 'link', label: 'Mestre', targetCardId: secret.id })
    createWikiBlock(db, { cardId: secret.id, kind: 'text', label: 'Plano', text: 'Plano xablau.' })

    const { manifest } = buildWorldManifest(db, world.id)
    expect(manifest.tables.wiki_blocks).toHaveLength(5)

    const zipPath = join(dataDir, 'mundo.zip')
    exportWorldZip(db, mediaDir, world.id, zipPath)
    const db2 = openTestDb()
    const dataDir2 = mkdtempSync(join(tmpdir(), 'atlas-0629-save2-'))
    await importSaveZip(db2, dataDir2, zipPath)
    const imported = listWikiBlocks(db2, hero.id)
    expect(imported.map((b) => b.label)).toEqual(['Lema', 'Retrato', 'Classe', 'Mestre'])
    expect(imported[1].mediaId).toBe(portrait.id)
    expect(imported[2].targetCardId).toBe(klass.id)

    // Cópia do jogador: sem bloco do card secreto, sem link para ele,
    // sem o trecho — mas com a imagem do bloco público no arquivo.
    const player = buildPlayerWorldManifest(db, world.id)
    const raw = JSON.stringify(player.manifest)
    expect(raw).not.toContain('xablau')
    expect(raw).not.toContain('zumbido')
    expect(raw).not.toContain('Vilão Oculto')
    expect(player.manifest.tables.wiki_blocks.map((b) => b.label)).toEqual(['Lema', 'Retrato', 'Classe'])
    expect(player.mediaFilePaths).toContain(portrait.filePath)

    const playerZip = join(dataDir, 'jogadores.zip')
    exportWorldZip(db, mediaDir, world.id, playerZip, { playerCopy: true })
    const tablesJson = new AdmZip(playerZip).getEntry('tables.json')!.getData().toString('utf-8')
    expect(tablesJson).not.toContain('xablau')
    expect(tablesJson).not.toContain('zumbido')
  })

  it('save antigo sem wiki_blocks continua importando', async () => {
    const db = openTestDb()
    const dataDir = mkdtempSync(join(tmpdir(), 'atlas-0629-old-'))
    const world = createWorld(db, { name: 'Mundo' })
    createCard(db, { worldId: world.id, title: 'Amryn', content: doc('Biografia.') })
    const zipPath = join(dataDir, 'mundo.zip')
    exportWorldZip(db, join(dataDir, 'media'), world.id, zipPath)
    // Tira a tabela do manifesto, como um save de antes da 0.6.29.
    const zip = new AdmZip(zipPath)
    const manifest = JSON.parse(zip.getEntry('tables.json')!.getData().toString('utf-8')) as {
      tables: Record<string, unknown>
    }
    delete manifest.tables.wiki_blocks
    zip.updateFile('tables.json', Buffer.from(JSON.stringify(manifest), 'utf-8'))
    const oldZip = join(dataDir, 'antigo.zip')
    zip.writeZip(oldZip)

    const db2 = openTestDb()
    const dataDir2 = mkdtempSync(join(tmpdir(), 'atlas-0629-old2-'))
    await importSaveZip(db2, dataDir2, oldZip)
    expect(listWorldWikiBlocks(db2, world.id)).toEqual([])
  })

  it('wiki em PDF recebe os blocos como rótulo/valor (imagem fica fora)', () => {
    const article = wikiArticleInput(
      { title: 'Amryn', content: doc('Biografia.'), properties: {} },
      'Personagem',
      [],
      'pt-BR',
      [
        { label: 'Lema', value: 'Busque a luz.' },
        { label: 'Retrato', value: '' },
        { label: 'Classe', value: 'Paladina' },
      ],
    )
    expect(article.blocks).toEqual([
      { label: 'Lema', value: 'Busque a luz.' },
      { label: 'Classe', value: 'Paladina' },
    ])
  })

  it('textos dos blocos existem em pt e en', () => {
    for (const key of [
      'wiki.block.add',
      'wiki.block.kind.text',
      'wiki.block.kind.image',
      'wiki.block.kind.link',
      'wiki.block.label',
      'wiki.block.save',
      'wiki.block.removeTitle',
      'wiki.article.back',
      'wiki.infobox.image',
    ] as const) {
      expect(translate('pt-BR', key).length).toBeGreaterThan(0)
      expect(translate('en', key).length).toBeGreaterThan(0)
      expect(translate('en', key)).not.toBe(key)
    }
  })
})
