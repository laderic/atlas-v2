import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { patchBuildGradleSigning } from '../../scripts/apply-android-signing.mjs'
import { versionCodeFromVersion } from '../../scripts/set-android-version.mjs'

/**
 * 0.7.6 — assinatura fixa do APK de teste. Sem ela, cada build no CI
 * assinava com uma chave gerada na hora e o Android recusava instalar
 * por cima da versão anterior (conflito de pacote), mesmo com o
 * versionCode crescente da 0.7.2.
 */
describe('assinatura fixa do APK de teste', () => {
  const gradle = `android {
    namespace = "local.atlas.worldbuilding"
    defaultConfig {
        versionCode 1
        versionName "1.0"
    }
    buildTypes {
        release {
            minifyEnabled false
        }
    }
}
`

  it('insere a signingConfig debug com a chave versionada', () => {
    const patched = patchBuildGradleSigning(gradle)
    expect(patched).toContain("storeFile file('atlas-debug.p12')")
    expect(patched).toContain("keyAlias 'androiddebugkey'")
    expect(patched).toContain("storeType 'PKCS12'")
    // Dentro do bloco android {, antes do defaultConfig.
    expect(patched.indexOf('signingConfigs')).toBeLessThan(patched.indexOf('defaultConfig'))
  })

  it('rodar duas vezes não duplica o bloco', () => {
    const once = patchBuildGradleSigning(gradle)
    expect(patchBuildGradleSigning(once)).toBe(once)
  })

  it('falha alto se o build.gradle não tiver bloco android', () => {
    expect(() => patchBuildGradleSigning('plugins {}')).toThrow(/android/)
  })

  it('a chave de teste está versionada no repositório', () => {
    const keystore = join(
      __dirname,
      '..',
      '..',
      'resources',
      'android-signing',
      'atlas-debug.p12',
    )
    expect(existsSync(keystore)).toBe(true)
    // PKCS12 de verdade (ASN.1 SEQUENCE), não um arquivo qualquer.
    expect(readFileSync(keystore)[0]).toBe(0x30)
  })

  it('versionCode da 0.7.6 é 706, maior que o da 0.7.5', () => {
    expect(versionCodeFromVersion('0.7.6')).toBe(706)
    expect(versionCodeFromVersion('0.7.6')).toBeGreaterThan(versionCodeFromVersion('0.7.5'))
  })
})
