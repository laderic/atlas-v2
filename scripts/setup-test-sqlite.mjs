#!/usr/bin/env node
/**
 * Garante uma cópia do better-sqlite3 compilada para o Node do sistema
 * (para o Vitest), separada do binário do Electron.
 *
 * O problema: o better-sqlite3 é nativo e tem uma ABI por runtime. O binário
 * que o Electron usa (NODE_MODULE_VERSION 130, Node 20) não carrega no Node
 * do sistema (ex.: v127 no Node 22, v137 no Node 24) e vice-versa — e os
 * dois vivem no mesmo `build/Release/`. O electron-rebuild (rodado no
 * `predev` e no build do instalador) gerencia o binário do Electron; este
 * script gerencia o binário dos testes, em
 * `node_modules/.cache/better-sqlite3-node/`, apontado pelo alias do
 * `vitest.config.ts`. Se o cache sumir (ex.: `npm install` limpou), o
 * `pretest` o regenera sozinho.
 *
 * Como o binário é obtido, nesta ordem (sem compilar, salvo último recurso):
 * 1. Reutiliza o pré-compilado que o `npm ci` / `npm install` já baixou
 *    para o Node do sistema em `node_modules/better-sqlite3/build/Release/`.
 *    É o caso do GitHub Actions no Windows (Node 22, ABI 127): o install
 *    do better-sqlite3 já traz o pré-compilado oficial.
 * 2. Baixa o pré-compilado oficial com o prebuild-install.
 * 3. Só então tenta compilar do fonte com o node-gyp.
 *
 * Detalhe importante (foi o que quebrou a build Windows da 0.2.0, run
 * 48165771167): a versão anterior chamava `node_modules/.bin/prebuild-install`
 * e `npx node-gyp` direto via spawnSync. No Linux isso funciona, mas no
 * Windows não — `.bin/prebuild-install` é um script shell com shebang e
 * `npx` é um `.cmd`; o Windows não executa nenhum dos dois sem um shell.
 * Por isso os dois passos falhavam no Windows e o script desistia. Aqui
 * tudo é invocado através do próprio Node (`process.execPath` +
 * `.../bin.js`), que funciona igual no Windows, no Linux e no macOS.
 */
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const src = join(root, 'node_modules', 'better-sqlite3')
const dest = join(root, 'node_modules', '.cache', 'better-sqlite3-node')
const nodeVersion = process.versions.node
const BINARY_REL = join('build', 'Release', 'better_sqlite3.node')

/** Roda um script JS de ferramenta através do Node — funciona no Windows e no Linux. */
function runNode(script, args, cwd) {
  return spawnSync(process.execPath, [script, ...args], { cwd, stdio: 'inherit' })
}

function binaryWorks() {
  const probe = join(dest, 'lib', 'index.js')
  if (!existsSync(probe)) return false
  const result = spawnSync(process.execPath, ['-e', `new (require(${JSON.stringify(probe)}))(':memory:'); console.log('ok')`], {
    encoding: 'utf-8',
  })
  return result.status === 0 && result.stdout.includes('ok')
}

/** Copia o binário já instalado pelo npm e testa se ele carrega neste Node. */
function tryInstalledBinary() {
  const installed = join(src, BINARY_REL)
  if (!existsSync(installed)) {
    console.log('[test-sqlite] sem binário instalado em node_modules/better-sqlite3/build/Release/.')
    return false
  }
  mkdirSync(join(dest, 'build', 'Release'), { recursive: true })
  cpSync(installed, join(dest, BINARY_REL))
  if (binaryWorks()) {
    console.log('[test-sqlite] reutilizando o pré-compilado instalado pelo npm (Node ' + nodeVersion + ').')
    return true
  }
  console.log('[test-sqlite] o binário instalado não carrega neste Node (provavelmente é o do Electron).')
  return false
}

/** Baixa o pré-compilado oficial para o Node do sistema (sem compilar). */
function tryPrebuildInstall() {
  const bin = join(root, 'node_modules', 'prebuild-install', 'bin.js')
  if (!existsSync(bin)) {
    console.log('[test-sqlite] prebuild-install não encontrado em node_modules.')
    return false
  }
  console.log('[test-sqlite] baixando o pré-compilado oficial para Node ' + nodeVersion + '…')
  const result = runNode(bin, ['--runtime', 'node', '--target', nodeVersion], dest)
  return result.status === 0 && binaryWorks()
}

/** Último recurso: compila do fonte com o node-gyp. */
function tryBuildFromSource() {
  console.log('[test-sqlite] compilando do fonte com o node-gyp…')
  const bin = join(root, 'node_modules', 'node-gyp', 'bin', 'node-gyp.js')
  let result
  if (existsSync(bin)) {
    result = runNode(bin, ['rebuild', '--release'], dest)
  } else {
    // npx é um .cmd no Windows: só funciona com shell.
    const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx'
    result = spawnSync(npx, ['node-gyp', 'rebuild', '--release'], {
      cwd: dest,
      stdio: 'inherit',
      shell: process.platform === 'win32',
    })
  }
  return result.status === 0 && binaryWorks()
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

if (tryInstalledBinary()) {
  console.log('[test-sqlite] pronto.')
  process.exit(0)
}

if (tryPrebuildInstall()) {
  console.log('[test-sqlite] pronto.')
  process.exit(0)
}
console.error('[test-sqlite] prebuild-install falhou; tentando compilar do fonte…')

if (tryBuildFromSource()) {
  console.log('[test-sqlite] pronto.')
  process.exit(0)
}

console.error('[test-sqlite] não foi possível obter o binário do better-sqlite3 para testes.')
process.exit(1)
