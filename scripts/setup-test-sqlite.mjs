#!/usr/bin/env node
/**
 * Garante uma cópia do better-sqlite3 compilada para o Node do sistema
 * (para o Vitest), separada do binário do Electron.
 *
 * O problema: o better-sqlite3 é nativo e tem uma ABI por runtime. O binário
 * que o Electron usa (NODE_MODULE_VERSION 130, Node 20) não carrega no Node
 * 24 (v137) e vice-versa — e os dois vivem no mesmo `build/Release/`.
 * O electron-rebuild (rodado no `predev` e no build do instalador) gerencia
 * o binário do Electron; este script gerencia o binário dos testes, em
 * `node_modules/.cache/better-sqlite3-node24/`, apontado pelo alias do
 * `vitest.config.ts`. Se o cache sumir (ex.: `npm install` limpou), o
 * `pretest` o regenera sozinho.
 */
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const src = join(root, 'node_modules', 'better-sqlite3')
const dest = join(root, 'node_modules', '.cache', 'better-sqlite3-node24')
const nodeVersion = process.versions.node

function binaryWorks() {
  const probe = join(dest, 'lib', 'index.js')
  if (!existsSync(probe)) return false
  const result = spawnSync(process.execPath, ['-e', `new (require(${JSON.stringify(probe)}))(':memory:'); console.log('ok')`], {
    encoding: 'utf-8',
  })
  return result.status === 0 && result.stdout.includes('ok')
}

if (binaryWorks()) {
  console.log(`[test-sqlite] binário Node ${nodeVersion} já pronto em ${dest}`)
  process.exit(0)
}

console.log(`[test-sqlite] preparando better-sqlite3 para Node ${nodeVersion} em ${dest}…`)
rmSync(dest, { recursive: true, force: true })
mkdirSync(dest, { recursive: true })
cpSync(join(src, 'package.json'), join(dest, 'package.json'))
cpSync(join(src, 'lib'), join(dest, 'lib'), { recursive: true })

// Baixa o pré-compilado oficial para o Node do sistema (sem compilar).
const prebuild = spawnSync(
  join(root, 'node_modules', '.bin', 'prebuild-install'),
  ['--runtime', 'node', '--target', nodeVersion],
  { cwd: dest, stdio: 'inherit' },
)
if (prebuild.status !== 0) {
  console.error('[test-sqlite] prebuild-install falhou; tentando compilar do fonte…')
  const build = spawnSync('npx', ['node-gyp', 'rebuild', '--release'], { cwd: dest, stdio: 'inherit' })
  if (build.status !== 0) {
    console.error('[test-sqlite] não foi possível obter o binário do better-sqlite3 para testes.')
    process.exit(1)
  }
}

if (!binaryWorks()) {
  console.error('[test-sqlite] o binário preparado não carrega neste Node.')
  process.exit(1)
}
console.log('[test-sqlite] pronto.')
