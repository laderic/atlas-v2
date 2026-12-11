/**
 * Levar e trazer mundos entre o celular e o PC (0.7.0): o mesmo arquivo
 * `.zip` que o Atlas de desktop gera em "Exportar mundo" (manifesto
 * `tables.json` + mídia), montado e lido em memória com o fflate.
 * A regra de mescla é a do núcleo (`worldTransfer.ts`), igual à do PC.
 */
import { Capacitor } from '@capacitor/core'
import { Directory, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate'
import {
  buildWorldManifest,
  importWorldManifest,
  verifyManifest,
  type BackupManifest,
  type SaveImportSummary,
  type SqliteDatabase,
} from '@atlas/core'
import { readMediaFile, writeMediaFile } from '../db/atlasDb'

export class NotWorldSaveError extends Error {
  constructor() {
    super('not-world-save')
    this.name = 'NotWorldSaveError'
  }
}

export interface ImportResult extends Omit<SaveImportSummary, 'checkpoint'> {
  worldName: string
  worldId: string
}

/**
 * Importa o .zip de um mundo exportado pelo Atlas de PC. O mundo entra
 * sem apagar nada; se já estiver no celular, nada é duplicado.
 */
export async function importWorldZip(db: SqliteDatabase, bytes: Uint8Array): Promise<ImportResult> {
  let entries: Record<string, Uint8Array>
  try {
    entries = unzipSync(bytes)
  } catch {
    throw new Error('backup-zip-invalido')
  }
  const manifestEntry = entries['tables.json']
  if (!manifestEntry) throw new Error('backup-manifest-ausente')
  let manifest: BackupManifest
  try {
    manifest = JSON.parse(strFromU8(manifestEntry)) as BackupManifest
  } catch {
    throw new Error('backup-zip-invalido')
  }
  const problems = verifyManifest(manifest)
  if (problems.length > 0) throw new Error(problems[0])
  if (manifest.scope !== 'world') throw new NotWorldSaveError()

  // Mídia física primeiro (só a que falta), como o desktop faz: se a
  // mescla falhar depois, sobram arquivos por conteúdo, sem dano.
  let mediaImported = 0
  for (const [name, data] of Object.entries(entries)) {
    const normalized = name.replace(/\\/g, '/')
    if (!normalized.startsWith('media/') || normalized.endsWith('/')) continue
    const rel = normalized.slice('media/'.length)
    if (await writeMediaFile(rel, data)) mediaImported++
  }

  const summary = importWorldManifest(db, manifest)
  return { ...summary, mediaImported, worldName: manifest.worldName ?? '', worldId: String(manifest.worldId ?? '') }
}

/** Monta os bytes do .zip de um mundo, no formato que o PC importa. */
export async function buildWorldZip(db: SqliteDatabase, worldId: string): Promise<{ fileName: string; bytes: Uint8Array }> {
  const { manifest, mediaFilePaths } = buildWorldManifest(db, worldId)
  const entries: Record<string, Uint8Array> = {
    'tables.json': strToU8(JSON.stringify(manifest)),
  }
  for (const filePath of mediaFilePaths) {
    const bytes = await readMediaFile(filePath)
    // Mídia que não está neste celular fica de fora, como no desktop
    // quando o arquivo sumiu da pasta: o mundo viaja sem ela.
    if (bytes) entries[`media/${filePath}`] = bytes
  }
  const safeName = (manifest.worldName ?? 'mundo').replace(/[\\/:*?"<>|]/g, '').trim() || 'mundo'
  return { fileName: `${safeName} - Atlas.zip`, bytes: zipSync(entries, { level: 6 }) }
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
}

/**
 * Exporta um mundo: no celular, abre a folha de compartilhar do Android
 * com o .zip (mandar para o PC por onde quiser); no navegador, baixa.
 */
export async function exportWorld(db: SqliteDatabase, worldId: string): Promise<void> {
  const { fileName, bytes } = await buildWorldZip(db, worldId)
  if (!Capacitor.isNativePlatform()) {
    const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/zip' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = fileName
    a.click()
    URL.revokeObjectURL(url)
    return
  }
  await Filesystem.writeFile({
    path: fileName,
    data: bytesToBase64(bytes),
    directory: Directory.Cache,
  })
  const { uri } = await Filesystem.getUri({ path: fileName, directory: Directory.Cache })
  await Share.share({ title: fileName, files: [uri] })
}
