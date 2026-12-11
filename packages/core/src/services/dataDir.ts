import Database from 'better-sqlite3'
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { checkIntegrity } from '../db/connection'

/**
 * Pasta de dados personalizada (Fase 4, 0.5.0): o Atlas guarda tudo em
 * `<pasta>/atlas.db` + `<pasta>/media` (+ `backups`). Por padrão a pasta
 * é `<userData>/dados`. O usuário pode escolher outra — por exemplo
 * dentro do Dropbox ou do Google Drive — e o app migra os dados e passa
 * a usar a nova pasta. A escolha fica em `<userData>/atlas-config.json`
 * (um JSON minúsculo, separado do banco para o app ler antes de abrir
 * o banco). Se a pasta escolhida sumir, o app volta para a padrão e
 * avisa — nunca trava na abertura.
 *
 * Limite conhecido (Dropbox/Drive): o banco usa WAL, que aguenta bem a
 * sincronização de arquivos, mas se a nuvem travar o arquivo no meio de
 * uma escrita o app pode falhar ao abrir; nesse caso basta pausar a
 * sincronização e reabrir. Não há servidor nem conta: é só uma pasta.
 */

export interface DataDirConfig {
  dataDir: string
}

/** Lê a pasta personalizada do config, ou `null` (usar a padrão). */
export function readDataDirConfig(configPath: string): string | null {
  try {
    if (!existsSync(configPath)) return null
    const raw = JSON.parse(readFileSync(configPath, 'utf-8')) as unknown
    if (typeof raw === 'object' && raw !== null && typeof (raw as DataDirConfig).dataDir === 'string') {
      const dir = (raw as DataDirConfig).dataDir.trim()
      return dir === '' ? null : dir
    }
    return null
  } catch {
    return null
  }
}

/** Grava a pasta personalizada (`null` = voltar para a padrão). */
export function writeDataDirConfig(configPath: string, dataDir: string | null): void {
  mkdirSync(dirname(configPath), { recursive: true })
  if (dataDir === null) {
    rmSync(configPath, { force: true })
    return
  }
  writeFileSync(configPath, JSON.stringify({ dataDir }, null, 2), 'utf-8')
}

function samePath(a: string, b: string): boolean {
  const norm = (p: string): string => resolve(p).replace(/[/\\]+$/, '')
  const na = norm(a)
  const nb = norm(b)
  return process.platform === 'win32' ? na.toLowerCase() === nb.toLowerCase() : na === nb
}

function isInside(child: string, parent: string): boolean {
  const rel = relative(resolve(parent), resolve(child))
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel)
}

/**
 * Valida a pasta escolhida. Retorna o CÓDIGO do motivo (0.6.7) ou `null`
 * se ok — o renderer traduz o código pelo `translateError`. A nova pasta
 * não pode ser a atual, nem ficar dentro dela, nem contê-la (mover uma
 * pasta para dentro dela mesma corromperia os dados).
 */
export function validateDataDirTarget(target: string, currentDataDir: string): string | null {
  if (!isAbsolute(target)) return 'pasta-caminho-incompleto'
  if (samePath(target, currentDataDir)) return 'pasta-ja-atual'
  if (isInside(target, currentDataDir)) return 'pasta-dentro-da-atual'
  if (isInside(currentDataDir, target)) return 'pasta-contem-atual'
  return null
}

/** A pasta já tem um banco do Atlas (`atlas.db`)? */
export function dataDirHasDatabase(dir: string): boolean {
  return existsSync(join(dir, 'atlas.db'))
}

function countFiles(dir: string): number {
  let count = 0
  const stack = [dir]
  while (stack.length > 0) {
    const current = stack.pop() as string
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const full = join(current, entry.name)
      if (entry.isDirectory()) stack.push(full)
      else if (entry.isFile()) count++
    }
  }
  return count
}

/**
 * Copia TUDO da pasta atual para a nova (banco, mídia, backups) e
 * verifica o banco copiado antes de considerar a migração pronta.
 * Não apaga a origem — o app só troca a pasta depois que isto retorna
 * sem erro, e a origem fica intacta como reserva.
 */
export function migrateDataDir(sourceDir: string, targetDir: string): { filesCopied: number } {
  if (!existsSync(join(sourceDir, 'atlas.db'))) {
    throw new Error('pasta-atual-sem-banco: a pasta atual não tem um atlas.db para migrar')
  }
  mkdirSync(targetDir, { recursive: true })
  const sourceCount = countFiles(sourceDir)
  cpSync(sourceDir, targetDir, { recursive: true, force: false })
  const copiedDb = join(targetDir, 'atlas.db')
  const db = new Database(copiedDb, { readonly: true })
  try {
    if (!checkIntegrity(db)) throw new Error('pasta-copia-integridade: a cópia do banco não passou na verificação de integridade')
  } finally {
    db.close()
  }
  const copiedCount = countFiles(targetDir)
  if (copiedCount < sourceCount) {
    throw new Error('pasta-copia-incompleta: nem todos os arquivos foram copiados para a nova pasta')
  }
  return { filesCopied: copiedCount }
}

/** Tamanho (bytes) dos arquivos de dados da pasta, para mostrar na tela. */
export function dataDirSize(dir: string): number {
  let size = 0
  const stack = [dir]
  while (stack.length > 0) {
    const current = stack.pop() as string
    let entries
    try {
      entries = readdirSync(current, { withFileTypes: true })
    } catch {
      continue
    }
    for (const entry of entries) {
      const full = join(current, entry.name)
      if (entry.isDirectory()) stack.push(full)
      else if (entry.isFile()) {
        try {
          size += statSync(full).size
        } catch {
          // Arquivo sumiu no meio da contagem: ignora.
        }
      }
    }
  }
  return size
}
