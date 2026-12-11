/**
 * Versionamento do APK (0.7.2): grava `versionCode`/`versionName` no
 * projeto Android gerado pelo Capacitor a partir da versão do
 * `apps/mobile/package.json`.
 *
 * Por quê: a pasta `android/` nasce no CI a cada build, sempre com o
 * versionCode padrão (1). Com o código igual ao do APK já instalado, o
 * Android recusa/conflita a instalação por cima — o laderic precisou
 * desinstalar a 0.7.0 para instalar a 0.7.1, e desinstalar apaga os
 * dados do app. Com o código derivado da versão (0.7.2 → 702), cada
 * versão nova instala por cima da anterior, sem desinstalar e sem
 * perder os mundos.
 *
 * Uso no workflow: `node scripts/set-android-version.mjs`
 * (a partir de apps/mobile, depois do `cap add android`/`cap sync`).
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

/** "0.7.2" → 702. Crescente enquanto menor/patch ficarem abaixo de 100. */
export function versionCodeFromVersion(version) {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(String(version).trim())
  if (!match) throw new Error(`Versão inválida para o APK: ${version}`)
  const [, major, minor, patch] = match.map(Number)
  if (minor >= 100 || patch >= 100) {
    throw new Error(`Versão fora do esquema de versionCode: ${version}`)
  }
  return major * 10000 + minor * 100 + patch
}

/** Troca versionCode/versionName no texto do build.gradle. */
export function patchBuildGradle(gradle, version) {
  const code = versionCodeFromVersion(version)
  if (!/versionCode\s+\d+/.test(gradle) || !/versionName\s+"[^"]*"/.test(gradle)) {
    throw new Error('build.gradle sem versionCode/versionName para ajustar')
  }
  return gradle
    .replace(/versionCode\s+\d+/, `versionCode ${code}`)
    .replace(/versionName\s+"[^"]*"/, `versionName "${version}"`)
}

const isMain = process.argv[1] === fileURLToPath(import.meta.url)
if (isMain) {
  const mobileDir = join(dirname(fileURLToPath(import.meta.url)), '..')
  const pkg = JSON.parse(readFileSync(join(mobileDir, 'package.json'), 'utf8'))
  const gradlePath = join(mobileDir, 'android', 'app', 'build.gradle')
  const gradle = readFileSync(gradlePath, 'utf8')
  writeFileSync(gradlePath, patchBuildGradle(gradle, pkg.version))
  console.log(
    `APK versionName ${pkg.version}, versionCode ${versionCodeFromVersion(pkg.version)}`,
  )
}
