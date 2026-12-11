import { describe, expect, it } from 'vitest'
import {
  patchBuildGradle,
  versionCodeFromVersion,
} from '../../scripts/set-android-version.mjs'

/**
 * 0.7.2 — o APK precisa de versionCode maior a cada versão para o
 * Android instalar por cima sem desinstalar (desinstalar apaga os
 * mundos do celular).
 */
describe('versionCodeFromVersion', () => {
  it('deriva o código da versão, sempre crescente', () => {
    expect(versionCodeFromVersion('0.7.0')).toBe(700)
    expect(versionCodeFromVersion('0.7.1')).toBe(701)
    expect(versionCodeFromVersion('0.7.2')).toBe(702)
    expect(versionCodeFromVersion('0.8.0')).toBe(800)
    expect(versionCodeFromVersion('1.0.0')).toBe(10000)
    // Maior que o padrão do Capacitor (1) dos APKs 0.7.0/0.7.1:
    // instalar a 0.7.2 por cima deles não conflita.
    expect(versionCodeFromVersion('0.7.2')).toBeGreaterThan(1)
  })

  it('recusa versão fora do formato', () => {
    expect(() => versionCodeFromVersion('0.7')).toThrow()
    expect(() => versionCodeFromVersion('v0.7.2')).toThrow()
    expect(() => versionCodeFromVersion('0.100.0')).toThrow()
  })
})

describe('patchBuildGradle', () => {
  it('troca versionCode e versionName do projeto gerado', () => {
    const gradle = [
      'android {',
      '    defaultConfig {',
      '        applicationId "local.atlas.worldbuilding"',
      '        versionCode 1',
      '        versionName "1.0"',
      '    }',
      '}',
    ].join('\n')
    const patched = patchBuildGradle(gradle, '0.7.2')
    expect(patched).toContain('versionCode 702')
    expect(patched).toContain('versionName "0.7.2"')
    expect(patched).toContain('applicationId "local.atlas.worldbuilding"')
  })

  it('falha alto se o gradle não tiver os campos', () => {
    expect(() => patchBuildGradle('android {}', '0.7.2')).toThrow()
  })
})
