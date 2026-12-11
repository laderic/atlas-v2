/**
 * O banco do Atlas no celular (0.7.0): abertura, persistência e mídia.
 *
 * O banco roda em memória (SQLite WASM) e é gravado como um arquivo
 * `atlas.db` na pasta privada do app a cada mudança (com uma pequena
 * espera para juntar escritas seguidas) e quando o app vai para segundo
 * plano. A mídia (capas e imagens dos mundos) mora em `media/<hh>/<hash>`
 * — o mesmo caminho por conteúdo do desktop, para o .zip do mundo ir e
 * voltar sem tradução.
 *
 * Fora do Android (navegador, durante o desenvolvimento), cai para
 * localStorage: serve para testar a interface, não é o caminho real.
 */
import { Capacitor } from '@capacitor/core'
import { Directory, Filesystem } from '@capacitor/filesystem'
import { App } from '@capacitor/app'
import { initializeDatabase, type SqliteDatabase } from '@atlas/core'
import { WasmSqliteDatabase } from './adapter'

const DB_PATH = 'atlas.db'
const WEB_DB_KEY = 'atlas-mobile-db-v1'
const WEB_MEDIA_PREFIX = 'atlas-mobile-media:'

export interface AtlasDb {
  db: SqliteDatabase
  /** Agenda a gravação do banco (junta escritas seguidas numa só). */
  scheduleSave: () => void
  /** Grava agora e espera terminar. */
  flush: () => Promise<void>
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

const isNative = (): boolean => Capacitor.isNativePlatform()

async function readDbBytes(): Promise<Uint8Array | null> {
  if (!isNative()) {
    const saved = localStorage.getItem(WEB_DB_KEY)
    return saved ? base64ToBytes(saved) : null
  }
  try {
    const file = await Filesystem.readFile({ path: DB_PATH, directory: Directory.Data })
    return typeof file.data === 'string' ? base64ToBytes(file.data) : null
  } catch {
    return null // primeira abertura: ainda não há arquivo
  }
}

async function writeDbBytes(bytes: Uint8Array): Promise<void> {
  const data = bytesToBase64(bytes)
  if (!isNative()) {
    localStorage.setItem(WEB_DB_KEY, data)
    return
  }
  await Filesystem.writeFile({ path: DB_PATH, data, directory: Directory.Data })
}

/**
 * Abre o Atlas: lê os bytes guardados, sobe o SQLite, roda a mesma
 * preparação do desktop (`initializeDatabase`: migrações, tabelas,
 * integridade) e devolve o banco pronto com a gravação automática.
 */
export async function openAtlasDb(): Promise<AtlasDb> {
  const bytes = await readDbBytes()
  const wasm = await WasmSqliteDatabase.open(bytes)
  wasm.pragma('foreign_keys = ON')
  try {
    initializeDatabase(wasm)
  } catch (err) {
    wasm.close()
    throw err
  }

  let saveTimer: ReturnType<typeof setTimeout> | null = null
  let saving: Promise<void> = Promise.resolve()
  let dirty = bytes === null // banco novo já nasce gravado

  const flush = (): Promise<void> => {
    if (saveTimer) {
      clearTimeout(saveTimer)
      saveTimer = null
    }
    if (!dirty) return saving
    dirty = false
    const snapshot = wasm.exportBytes()
    saving = saving.then(() => writeDbBytes(snapshot)).catch((err) => {
      dirty = true // tenta de novo na próxima mudança/pausa
      console.error('Atlas: falha ao gravar o banco', err)
    })
    return saving
  }

  const scheduleSave = (): void => {
    dirty = true
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = setTimeout(() => void flush(), 400)
  }

  // O Android pode encerrar o app em segundo plano sem avisar de novo:
  // gravar ao pausar/esconder é o que garante que nada se perde.
  if (isNative()) {
    void App.addListener('pause', () => void flush())
    void App.addListener('appStateChange', ({ isActive }) => {
      if (!isActive) void flush()
    })
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void flush()
  })
  window.addEventListener('pagehide', () => void flush())

  if (dirty) await flush()
  return { db: wasm, scheduleSave, flush }
}

/* ---------------- mídia (capas e imagens) ---------------- */

const mediaDataUrlCache = new Map<string, string>()

function mimeFromPath(path: string): string {
  const ext = path.split('.').pop()?.toLowerCase() ?? ''
  const mimes: Record<string, string> = {
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    webp: 'image/webp',
    gif: 'image/gif',
    svg: 'image/svg+xml',
    avif: 'image/avif',
    mp4: 'video/mp4',
    webm: 'video/webm',
    pdf: 'application/pdf',
  }
  return mimes[ext] ?? 'application/octet-stream'
}

/** Grava um arquivo de mídia se ele ainda não existir. Devolve se gravou. */
export async function writeMediaFile(filePath: string, bytes: Uint8Array): Promise<boolean> {
  const path = `media/${filePath}`
  if (!isNative()) {
    const key = WEB_MEDIA_PREFIX + path
    if (localStorage.getItem(key)) return false
    localStorage.setItem(key, bytesToBase64(bytes))
    return true
  }
  try {
    await Filesystem.stat({ path, directory: Directory.Data })
    return false
  } catch {
    await Filesystem.writeFile({
      path,
      data: bytesToBase64(bytes),
      directory: Directory.Data,
      recursive: true,
    })
    return true
  }
}

/** Lê um arquivo de mídia; `null` se não existir neste celular. */
export async function readMediaFile(filePath: string): Promise<Uint8Array | null> {
  const path = `media/${filePath}`
  if (!isNative()) {
    const saved = localStorage.getItem(WEB_MEDIA_PREFIX + path)
    return saved ? base64ToBytes(saved) : null
  }
  try {
    const file = await Filesystem.readFile({ path, directory: Directory.Data })
    return typeof file.data === 'string' ? base64ToBytes(file.data) : null
  } catch {
    return null
  }
}

/** Data URL da mídia para mostrar na tela (com cache); `null` se faltar. */
export async function mediaDataUrl(filePath: string): Promise<string | null> {
  const cached = mediaDataUrlCache.get(filePath)
  if (cached) return cached
  const bytes = await readMediaFile(filePath)
  if (!bytes) return null
  const url = `data:${mimeFromPath(filePath)};base64,${bytesToBase64(bytes)}`
  mediaDataUrlCache.set(filePath, url)
  return url
}
