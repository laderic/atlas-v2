import { describe, expect, it } from 'vitest'
import { createWorld, listWorldMedia } from '@atlas/core'
import { WasmSqliteDatabase } from '../db/adapter'
import { imageExtension, importImageBytes, sha256Hex } from './mediaImport'

/**
 * 0.7.5 — imagem que nasce no celular: extensão pelo nome/tipo, hash
 * de conteúdo e registro na biblioteca do mundo pelo mesmo modelo do
 * PC (arquivo por hash, dedup). O arquivo em si, no teste, cai no
 * localStorage simulado pelo ambiente — o que importa aqui é a linha
 * no banco e o caminho por conteúdo.
 */

describe('imageExtension', () => {
  it('aceita imagens pelo tipo e pelo nome, recusa o resto', () => {
    expect(imageExtension('foto.jpg', 'image/jpeg')).toBe('.jpg')
    expect(imageExtension('foto', 'image/png')).toBe('.png')
    expect(imageExtension('mapa.WEBP', '')).toBe('.webp')
    expect(imageExtension('foto.jpeg', '')).toBe('.jpg')
    expect(imageExtension('documento.pdf', 'application/pdf')).toBeNull()
    expect(imageExtension('sem-extensao', '')).toBeNull()
  })
})

describe('importImageBytes no SQLite WASM do celular', () => {
  it('registra a imagem por hash e não duplica a mesma foto', async () => {
    // localStorage mínimo para o caminho web de writeMediaFile.
    const store = new Map<string, string>()
    ;(globalThis as Record<string, unknown>).localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    }
    const db = await WasmSqliteDatabase.open(null)
    db.pragma('foreign_keys = ON')
    const { initializeDatabase } = await import('@atlas/core')
    initializeDatabase(db)
    const world = createWorld(db, { name: 'Asthalia' })

    // PNG mínimo válido (1x1 transparente).
    const png = Uint8Array.from(
      atob(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=',
      ),
      (c) => c.charCodeAt(0),
    )
    const hash = await sha256Hex(png)
    expect(hash).toMatch(/^[0-9a-f]{64}$/)

    const first = await importImageBytes(db, world.id, {
      bytes: png,
      name: 'porto.png',
      mime: 'image/png',
    })
    expect(first.alreadyThere).toBe(false)
    expect(first.media.filePath).toBe(`${hash.slice(0, 2)}/${hash}.png`)
    // No Node não há createImageBitmap: tamanho vem null e o mapa usa
    // o padrão; no celular/navegador ele vem da imagem de verdade.
    expect(first.width === null || first.width === 1).toBe(true)

    const second = await importImageBytes(db, world.id, {
      bytes: png,
      name: 'porto-de-novo.png',
      mime: 'image/png',
    })
    expect(second.alreadyThere).toBe(true)
    expect(second.media.id).toBe(first.media.id)
    expect(listWorldMedia(db, world.id)).toHaveLength(1)

    await expect(
      importImageBytes(db, world.id, {
        bytes: new Uint8Array([1, 2, 3]),
        name: 'nota.txt',
        mime: 'text/plain',
      }),
    ).rejects.toThrow(/media-nao-e-imagem/)
    db.close()
  })
})
