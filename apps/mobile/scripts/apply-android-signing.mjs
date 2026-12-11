/**
 * Assinatura fixa do APK de teste (0.7.6).
 *
 * Por quê: o APK debug era assinado com a chave que o Gradle gera na
 * máquina da build — no GitHub Actions, uma chave nova a cada run.
 * Assinatura diferente da instalada = o Android recusa atualizar por
 * cima ("o pacote tem um conflito com um pacote já existente"), mesmo
 * com versionCode maior. Foi o que voltou a acontecer na 0.7.5.
 *
 * Correção: uma chave de teste fixa, versionada no repositório em
 * `resources/android-signing/atlas-debug.p12` (senha padrão de debug,
 * "android" — é chave de teste, não protege nada). Toda build assina
 * com ela, então toda versão futura instala por cima sem desinstalar
 * e sem perder os mundos. Uma futura publicação em loja usaria uma
 * chave oficial guardada fora do repositório.
 *
 * Uso no workflow: `node scripts/apply-android-signing.mjs`
 * (a partir de apps/mobile, depois do `cap add android`/`cap sync`).
 */
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const SIGNING_BLOCK = `    signingConfigs {
        debug {
            storeFile file('atlas-debug.p12')
            storePassword 'android'
            keyAlias 'androiddebugkey'
            keyPassword 'android'
            storeType 'PKCS12'
        }
    }
`

/** Insere a signingConfig debug no texto do build.gradle. */
export function patchBuildGradleSigning(gradle) {
  if (gradle.includes('atlas-debug.p12')) return gradle
  if (!/^android\s*\{/m.test(gradle)) {
    throw new Error('build.gradle sem bloco android { para a assinatura')
  }
  return gradle.replace(/^android\s*\{\n/m, (match) => `${match}${SIGNING_BLOCK}`)
}

const isMain = process.argv[1] === fileURLToPath(import.meta.url)
if (isMain) {
  const mobileDir = join(dirname(fileURLToPath(import.meta.url)), '..')
  const keystore = join(mobileDir, 'resources', 'android-signing', 'atlas-debug.p12')
  if (!existsSync(keystore)) {
    throw new Error(`Chave de assinatura de teste não encontrada: ${keystore}`)
  }
  const appDir = join(mobileDir, 'android', 'app')
  copyFileSync(keystore, join(appDir, 'atlas-debug.p12'))
  const gradlePath = join(appDir, 'build.gradle')
  const gradle = readFileSync(gradlePath, 'utf8')
  writeFileSync(gradlePath, patchBuildGradleSigning(gradle))
  console.log('APK de teste assinado com a chave fixa atlas-debug.p12')
}
