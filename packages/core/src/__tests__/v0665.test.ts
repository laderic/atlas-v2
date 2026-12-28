import { readFileSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { initializeDatabase } from '@atlas/core/db/initialize'
import { createMap } from '@atlas/core/services/maps'
import { deleteMedia, isMediaInUse, listMedia, storeMedia } from '@atlas/core/services/media'
import { playerMediaIds } from '@atlas/core/services/secrets'
import { createCard, createWorld } from '@atlas/core/services/store'
import { createTimelineEvent } from '@atlas/core/services/timeline'

/**
 * 0.6.65 — item 20 da análise: apagar mídia no PC não bloqueava
 * fundo de mapa, imagem do quadro, capa de evento e símbolo da
 * língua (a regra completa existia, mas o PC usava uma lista menor).
 * E a capa de evento público sumia no modo jogador, embora a cópia
 * exportada levasse a capa. Agora: regra única e capa pública
 * visível, capa de evento de card secreto continua escondida.
 */

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')

function readSource(...parts: string[]): string {
  return readFileSync(join(ROOT, ...parts), 'utf8').replace(/\r\n/g, '\n')
}

function openTestDb(): Database.Database {
  const db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  initializeDatabase(db)
  return db
}

describe('0.6.65 — apagar mídia com a regra completa', () => {
  it('fundo de mapa bloqueia apagar a mídia no PC', () => {
    const db = openTestDb()
    const mediaDir = mkdtempSync(join(tmpdir(), 'atlas-media-'))
    const world = createWorld(db, { name: 'Mundo' })
    const item = storeMedia(db, mediaDir, { worldId: world.id, buffer: Buffer.from('fundo'), name: 'mapa.png', type: 'image/png' })
    createMap(db, { worldId: world.id, name: 'Mapa', backgroundMediaId: item.id })
    expect(isMediaInUse(db, item.id)).toBe(true)
    expect(() => deleteMedia(db, mediaDir, item.id)).toThrow('media-in-use')
    expect(listMedia(db, world.id)).toHaveLength(1)
  })

  it('capa de evento bloqueia apagar; sem uso, apaga normal', () => {
    const db = openTestDb()
    const mediaDir = mkdtempSync(join(tmpdir(), 'atlas-media-'))
    const world = createWorld(db, { name: 'Mundo' })
    const cover = storeMedia(db, mediaDir, { worldId: world.id, buffer: Buffer.from('capa'), name: 'evento.png', type: 'image/png' })
    const loose = storeMedia(db, mediaDir, { worldId: world.id, buffer: Buffer.from('solta'), name: 'solta.png', type: 'image/png' })
    createTimelineEvent(db, world.id, { title: 'Festa', day: 1, month: 0, year: 10, coverMediaId: cover.id })
    expect(isMediaInUse(db, cover.id)).toBe(true)
    expect(() => deleteMedia(db, mediaDir, cover.id)).toThrow('media-in-use')
    expect(isMediaInUse(db, loose.id)).toBe(false)
    deleteMedia(db, mediaDir, loose.id)
    expect(listMedia(db, world.id).map((m) => m.id)).toEqual([cover.id])
  })

  it('capa de evento público aparece no jogador; a de card secreto, não', () => {
    const db = openTestDb()
    const mediaDir = mkdtempSync(join(tmpdir(), 'atlas-media-'))
    const world = createWorld(db, { name: 'Mundo' })
    const publicCover = storeMedia(db, mediaDir, { worldId: world.id, buffer: Buffer.from('pub'), name: 'pub.png', type: 'image/png' })
    const secretCover = storeMedia(db, mediaDir, { worldId: world.id, buffer: Buffer.from('sec'), name: 'sec.png', type: 'image/png' })
    const secret = createCard(db, { worldId: world.id, title: 'Oculto', secret: true })
    createTimelineEvent(db, world.id, { title: 'Festa', day: 1, month: 0, year: 10, coverMediaId: publicCover.id })
    createTimelineEvent(db, world.id, { title: 'Ritual', day: 2, month: 0, year: 10, coverMediaId: secretCover.id, cardId: secret.id })
    const visible = playerMediaIds(db, world.id)
    expect(visible.has(publicCover.id)).toBe(true)
    expect(visible.has(secretCover.id)).toBe(false)
  })

  it('regra única: isMediaInUse delega para mediaUsage', () => {
    const media = readSource('packages', 'core', 'src', 'services', 'media.ts')
    expect(media).toContain('return mediaUsage(db, id).length > 0')
  })

  it('versão raiz 1.0.17', () => {
    const pkg = JSON.parse(readSource('package.json')) as { version: string }
    const lock = JSON.parse(readSource('package-lock.json')) as {
      version: string
      packages: Record<string, { version: string }>
    }
    expect(pkg.version).toBe('1.0.23')
    expect(lock.version).toBe('1.0.23')
    expect(lock.packages[''].version).toBe('1.0.23')
  })
})
