import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { createServer } from 'node:http'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ensureCardCoverColumn, runMigrations } from '@atlas/core/db/migrations'
import { SCHEMA_V1 } from '@atlas/core/db/schema'
import { deleteMedia, importMediaFromUrl, isMediaInUse, listMedia, renameMedia, storeMedia } from '@atlas/core/services/media'
import { createCard, createWorld, getCard, updateCard } from '@atlas/core/services/store'

function openTestDb(): Database.Database {
  const db = new Database(':memory:')
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  runMigrations(db)
  return db
}

function seed(db: Database.Database, mediaDir: string) {
  const world = createWorld(db, { name: 'Mundo Mídia' })
  const item = storeMedia(db, mediaDir, { worldId: world.id, buffer: Buffer.from('bytes-da-imagem'), name: 'espada.png', type: 'image/png' })
  return { world, item }
}

describe('biblioteca de mídia (0.2.2)', () => {
  it('dedup por hash: o mesmo arquivo duas vezes usa o mesmo caminho', () => {
    const db = openTestDb()
    const mediaDir = mkdtempSync(join(tmpdir(), 'atlas-media-'))
    const { world } = seed(db, mediaDir)
    const again = storeMedia(db, mediaDir, { worldId: world.id, buffer: Buffer.from('bytes-da-imagem'), name: 'espada-copia.png', type: 'image/png' })
    expect(again.filePath).toBe(listMedia(db, world.id)[0].filePath)
    expect(again.hash).toBe(listMedia(db, world.id)[0].hash)
    expect(listMedia(db, world.id)).toHaveLength(2)
    db.close()
  })

  it('lista as mídias do mundo e exclui as que não estão em uso', () => {
    const db = openTestDb()
    const mediaDir = mkdtempSync(join(tmpdir(), 'atlas-media-'))
    const { world, item } = seed(db, mediaDir)
    expect(listMedia(db, world.id)).toHaveLength(1)
    expect(isMediaInUse(db, item.id)).toBe(false)
    deleteMedia(db, mediaDir, item.id)
    expect(listMedia(db, world.id)).toHaveLength(0)
    db.close()
  })

  it('não deixa excluir mídia que é capa de um card', () => {
    const db = openTestDb()
    const mediaDir = mkdtempSync(join(tmpdir(), 'atlas-media-'))
    const { world, item } = seed(db, mediaDir)
    const card = createCard(db, { worldId: world.id, title: 'Espada', coverMediaId: item.id })
    expect(isMediaInUse(db, item.id)).toBe(true)
    expect(() => deleteMedia(db, mediaDir, item.id)).toThrow('media-in-use')
    expect(listMedia(db, world.id)).toHaveLength(1)
    // Ao tirar a capa, a exclusão volta a funcionar.
    updateCard(db, card.id, { coverMediaId: null })
    deleteMedia(db, mediaDir, item.id)
    expect(listMedia(db, world.id)).toHaveLength(0)
    db.close()
  })

  it('capa do card: grava, lê de volta e recusa mídia inexistente', () => {
    const db = openTestDb()
    const mediaDir = mkdtempSync(join(tmpdir(), 'atlas-media-'))
    const { world, item } = seed(db, mediaDir)
    const card = createCard(db, { worldId: world.id, title: 'Escudo', coverMediaId: item.id })
    expect(getCard(db, card.id)?.coverMediaId).toBe(item.id)
    const updated = updateCard(db, card.id, { coverMediaId: null })
    expect(updated.coverMediaId).toBeNull()
    expect(() => updateCard(db, card.id, { coverMediaId: 'inexistente' })).toThrow('cover-media-not-found')
    expect(() => createCard(db, { worldId: world.id, title: 'X', coverMediaId: 'inexistente' })).toThrow('cover-media-not-found')
    db.close()
  })

  it('a coluna cover_media_id existe mesmo num banco só com a v1', () => {
    // Banco criado só com a v1 (sem rodar a migração v2): a abertura tem
    // que criar a coluna — é o caso do banco do Atlas antigo.
    const db = new Database(':memory:')
    db.pragma('foreign_keys = ON')
    db.exec(SCHEMA_V1)
    ensureCardCoverColumn(db)
    const cols = db.pragma('table_info(cards)') as { name: string }[]
    expect(cols.some((c) => c.name === 'cover_media_id')).toBe(true)
    ensureCardCoverColumn(db)
    db.close()
  })
})

describe('importar mídia por link (0.2.4)', () => {
  // Servidor local fingindo ser a internet: uma imagem, um gif, um vídeo,
  // um texto (não é mídia) e um 404.
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')
  const gif = Buffer.from('R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==', 'base64')
  const mp4 = Buffer.from('AAAAIGZ0eXBpc29tAAAAAGlzb21pc28yYXZjMQAAAAhmcmVlAAAAGG1kYXQ=', 'base64')

  async function withServer(fn: (base: string) => Promise<void>): Promise<void> {
    const server = createServer((req, res) => {
      if (req.url === '/espada.png') {
        res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Length': String(png.length) })
        res.end(png)
      } else if (req.url === '/danca.gif') {
        res.writeHead(200, { 'Content-Type': 'image/gif', 'Content-Length': String(gif.length) })
        res.end(gif)
      } else if (req.url === '/cena.mp4') {
        res.writeHead(200, { 'Content-Type': 'video/mp4', 'Content-Length': String(mp4.length) })
        res.end(mp4)
      } else if (req.url === '/texto.txt') {
        res.writeHead(200, { 'Content-Type': 'text/plain' })
        res.end('não sou uma imagem')
      } else {
        res.writeHead(404)
        res.end()
      }
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    try {
      const port = (server.address() as { port: number }).port
      await fn(`http://127.0.0.1:${port}`)
    } finally {
      server.close()
    }
  }

  it('baixa imagem, GIF e vídeo e salva local com o tipo certo', async () => {
    const db = openTestDb()
    const mediaDir = mkdtempSync(join(tmpdir(), 'atlas-media-'))
    const world = createWorld(db, { name: 'Mundo Link' })
    await withServer(async (base) => {
      const img = await importMediaFromUrl(db, mediaDir, world.id, `${base}/espada.png`)
      expect(img.name).toBe('espada.png')
      expect(img.filePath.endsWith('.png')).toBe(true)
      const g = await importMediaFromUrl(db, mediaDir, world.id, `${base}/danca.gif`)
      expect(g.filePath.endsWith('.gif')).toBe(true)
      const v = await importMediaFromUrl(db, mediaDir, world.id, `${base}/cena.mp4`)
      expect(v.type).toBe('video')
      expect(v.filePath.endsWith('.mp4')).toBe(true)
      expect(listMedia(db, world.id)).toHaveLength(3)
    })
    db.close()
  })

  it('o mesmo link duas vezes usa o mesmo arquivo (dedup por hash)', async () => {
    const db = openTestDb()
    const mediaDir = mkdtempSync(join(tmpdir(), 'atlas-media-'))
    const world = createWorld(db, { name: 'Mundo Link' })
    await withServer(async (base) => {
      const a = await importMediaFromUrl(db, mediaDir, world.id, `${base}/espada.png`)
      const b = await importMediaFromUrl(db, mediaDir, world.id, `${base}/espada.png`)
      expect(b.hash).toBe(a.hash)
      expect(b.filePath).toBe(a.filePath)
    })
    db.close()
  })

  it('aceita um fetch próprio (o main passa o net.fetch do Chromium)', async () => {
    const db = openTestDb()
    const mediaDir = mkdtempSync(join(tmpdir(), 'atlas-media-'))
    const world = createWorld(db, { name: 'Mundo Link' })
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
    const stub = (async () => {
      return {
        ok: true,
        headers: { get: (name: string) => (name.toLowerCase() === 'content-type' ? 'image/png' : name.toLowerCase() === 'content-length' ? String(png.length) : null) },
        arrayBuffer: async () => png.buffer.slice(png.byteOffset, png.byteOffset + png.byteLength),
      } as unknown as Response
    }) as unknown as typeof fetch
    const item = await importMediaFromUrl(db, mediaDir, world.id, 'https://exemplo.com/foto.png', stub)
    expect(item.name).toBe('foto.png')
    expect(item.filePath.endsWith('.png')).toBe(true)
    const failing = (async () => {
      throw new Error('sem rota')
    }) as unknown as typeof fetch
    await expect(importMediaFromUrl(db, mediaDir, world.id, 'https://exemplo.com/outra.png', failing)).rejects.toThrow('download-falhou')
    db.close()
  })

  it('erros claros: link inválido, 404, arquivo que não é mídia', async () => {
    const db = openTestDb()
    const mediaDir = mkdtempSync(join(tmpdir(), 'atlas-media-'))
    const world = createWorld(db, { name: 'Mundo Link' })
    await expect(importMediaFromUrl(db, mediaDir, world.id, 'não é um link')).rejects.toThrow('link-invalido')
    await expect(importMediaFromUrl(db, mediaDir, world.id, 'ftp://exemplo.com/a.png')).rejects.toThrow('link-invalido')
    await withServer(async (base) => {
      await expect(importMediaFromUrl(db, mediaDir, world.id, `${base}/sumiu.png`)).rejects.toThrow('download-falhou')
      await expect(importMediaFromUrl(db, mediaDir, world.id, `${base}/texto.txt`)).rejects.toThrow('nao-e-midia')
    })
    db.close()
  })
})

describe('renomear mídia na biblioteca (0.4.2)', () => {
  it('muda só o nome exibido: arquivo, hash e pasta continuam iguais', () => {
    const db = openTestDb()
    const mediaDir = mkdtempSync(join(tmpdir(), 'atlas-media-'))
    const { world, item } = seed(db, mediaDir)
    const renamed = renameMedia(db, item.id, 'Montanha do Norte')
    expect(renamed.name).toBe('Montanha do Norte')
    expect(renamed.filePath).toBe(item.filePath)
    expect(renamed.hash).toBe(item.hash)
    expect(renamed.size).toBe(item.size)
    expect(renamed.folderId).toBe(item.folderId)
    // O nome novo é o que a biblioteca e o seletor de capa passam a mostrar.
    expect(listMedia(db, world.id)[0].name).toBe('Montanha do Norte')
    db.close()
  })

  it('remove espaços nas pontas e recusa nome vazio, muito longo ou mídia inexistente', () => {
    const db = openTestDb()
    const mediaDir = mkdtempSync(join(tmpdir(), 'atlas-media-'))
    const { item } = seed(db, mediaDir)
    expect(renameMedia(db, item.id, '  Espada Lendária  ').name).toBe('Espada Lendária')
    expect(() => renameMedia(db, item.id, '   ')).toThrow('media-name-empty')
    expect(() => renameMedia(db, item.id, 'x'.repeat(201))).toThrow('media-name-too-long')
    expect(() => renameMedia(db, 'nao-existe', 'Novo')).toThrow('media-not-found')
    db.close()
  })

  it('renomear não quebra o vínculo de capa do card', () => {
    const db = openTestDb()
    const mediaDir = mkdtempSync(join(tmpdir(), 'atlas-media-'))
    const { world, item } = seed(db, mediaDir)
    const card = createCard(db, { worldId: world.id, title: 'Espada', coverMediaId: item.id })
    renameMedia(db, item.id, 'Espada Ancestral')
    expect(getCard(db, card.id)?.coverMediaId).toBe(item.id)
    expect(isMediaInUse(db, item.id)).toBe(true)
    db.close()
  })
})
