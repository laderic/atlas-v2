/**
 * Imagens nascem no celular (0.7.5): escolher da galeria ou tirar foto
 * e guardar na biblioteca do mundo, no mesmo modelo do PC — arquivo
 * por hash em `media/<hh>/<hash><ext>`, linha na tabela `media`.
 *
 * A escolha usa o seletor de arquivos do próprio Android (o WebView
 * do Capacitor abre galeria/arquivos, e com `capture` a câmera): é o
 * caminho padrão, sem plugin novo e sem permissão extra no manifesto
 * — quem entrega a foto é o sistema, com o consentimento da pessoa.
 * No navegador (desenvolvimento/sonda) o mesmo seletor funciona.
 */
import { insertWorldMedia, listWorldMedia, type MediaItem, type SqliteDatabase } from '@atlas/core'
import { writeMediaFile } from '../db/atlasDb'

export const MAX_IMAGE_BYTES = 20 * 1024 * 1024

const EXT_BY_MIME: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/gif': '.gif',
  'image/webp': '.webp',
  'image/avif': '.avif',
}
const IMAGE_EXTS = new Set(Object.values(EXT_BY_MIME).concat('.jpeg'))

/** Extensão da imagem pelo nome ou pelo tipo; null se não for imagem. */
export function imageExtension(name: string, mime: string): string | null {
  const fromMime = EXT_BY_MIME[mime.split(';')[0].trim().toLowerCase()]
  if (fromMime) return fromMime
  const dot = name.lastIndexOf('.')
  if (dot < 0) return null
  const ext = name.slice(dot).toLowerCase()
  if (!IMAGE_EXTS.has(ext)) return null
  return ext === '.jpeg' ? '.jpg' : ext
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes as BufferSource)
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/**
 * Abre o seletor do sistema (galeria ou câmera) e devolve o arquivo
 * escolhido, ou null se a pessoa cancelou. O clique fantasma da
 * folha de baixo não interfere: quem chama fecha a folha depois.
 */
export function pickImageFile(source: 'gallery' | 'camera'): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = 'image/*'
    if (source === 'camera') input.setAttribute('capture', 'environment')
    input.style.display = 'none'
    let settled = false
    const done = (file: File | null) => {
      if (settled) return
      settled = true
      input.remove()
      resolve(file)
    }
    input.addEventListener('change', () => done(input.files?.[0] ?? null))
    input.addEventListener('cancel', () => done(null))
    // Alguns WebViews não disparam 'cancel': voltar o foco sem arquivo
    // escolhido também encerra (com uma folga para o change chegar).
    window.addEventListener(
      'focus',
      () => setTimeout(() => done(input.files?.[0] ?? null), 600),
      { once: true },
    )
    document.body.appendChild(input)
    input.click()
  })
}

export interface ImportedImage {
  media: MediaItem
  /** true quando a foto já estava na biblioteca (dedup por conteúdo). */
  alreadyThere: boolean
  width: number | null
  height: number | null
}

/** Tamanho natural da imagem (para o mapa nascer com a proporção certa). */
export async function imageSize(bytes: Uint8Array, mime: string): Promise<{ width: number; height: number } | null> {
  try {
    const blob = new Blob([bytes as BlobPart], { type: mime || 'image/png' })
    if (typeof createImageBitmap === 'function') {
      const bitmap = await createImageBitmap(blob)
      const size = { width: bitmap.width, height: bitmap.height }
      bitmap.close()
      return size.width > 0 && size.height > 0 ? size : null
    }
    if (typeof Image === 'undefined' || typeof URL.createObjectURL !== 'function') return null
    const url = URL.createObjectURL(blob)
    try {
      return await new Promise((resolve) => {
        const img = new Image()
        img.onload = () =>
          resolve(
            img.naturalWidth > 0
              ? { width: img.naturalWidth, height: img.naturalHeight }
              : null,
          )
        img.onerror = () => resolve(null)
        img.src = url
      })
    } finally {
      URL.revokeObjectURL(url)
    }
  } catch {
    return null
  }
}

/**
 * Guarda os bytes como imagem da biblioteca do mundo: hash, arquivo
 * por conteúdo (só grava se ainda não existir) e linha no banco.
 */
export async function importImageBytes(
  db: SqliteDatabase,
  worldId: string,
  input: { bytes: Uint8Array; name: string; mime: string },
): Promise<ImportedImage> {
  if (input.bytes.length > MAX_IMAGE_BYTES) {
    throw new Error('media-too-large: a imagem passa de 20 MB')
  }
  const ext = imageExtension(input.name, input.mime)
  if (!ext) throw new Error('media-nao-e-imagem: escolha uma imagem (PNG, JPG, GIF, WebP ou AVIF)')
  const hash = await sha256Hex(input.bytes)
  const alreadyThere = listWorldMedia(db, worldId).some((m) => m.hash === hash)
  const before = insertWorldMedia(db, {
    worldId,
    hash,
    ext,
    name: input.name || `imagem${ext}`,
    size: input.bytes.length,
  })
  await writeMediaFile(before.filePath, input.bytes)
  const size = await imageSize(input.bytes, input.mime)
  return {
    media: before,
    alreadyThere,
    width: size?.width ?? null,
    height: size?.height ?? null,
  }
}

export async function importImageFile(
  db: SqliteDatabase,
  worldId: string,
  file: File,
): Promise<ImportedImage> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  return importImageBytes(db, worldId, { bytes, name: file.name, mime: file.type })
}
