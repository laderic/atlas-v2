import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { applyAndroidIcon, ICON_FILES } from '../../scripts/apply-android-icon.mjs'

/**
 * 0.7.3 — o APK sai com o ícone pena-e-bússola, não o padrão do
 * Capacitor. O projeto Android nasce no CI; o script copia os ícones
 * versionados em resources/ para ele e falha alto se faltar algum.
 */
describe('applyAndroidIcon', () => {
  function fakeRes(withAll: boolean): string {
    const root = mkdtempSync(join(tmpdir(), 'atlas-icon-'))
    for (const relative of ICON_FILES) {
      if (!withAll && relative.endsWith('ic_launcher_round.png')) continue
      const path = join(root, relative)
      mkdirSync(dirname(path), { recursive: true })
      writeFileSync(path, `icone:${relative}`)
    }
    return root
  }

  it('copia os 16 arquivos para o projeto Android gerado', () => {
    const source = fakeRes(true)
    const target = mkdtempSync(join(tmpdir(), 'atlas-android-'))
    expect(applyAndroidIcon(source, target)).toBe(16)
    for (const relative of ICON_FILES) {
      expect(existsSync(join(target, relative))).toBe(true)
      expect(readFileSync(join(target, relative), 'utf8')).toBe(`icone:${relative}`)
    }
  })

  it('falha alto se faltar ícone (APK nunca sai com o padrão sem aviso)', () => {
    const source = fakeRes(false)
    const target = mkdtempSync(join(tmpdir(), 'atlas-android-'))
    expect(() => applyAndroidIcon(source, target)).toThrow(/faltando/)
  })

  it('os ícones versionados no repositório estão completos', () => {
    const source = join(__dirname, '..', '..', 'resources', 'android', 'res')
    const target = mkdtempSync(join(tmpdir(), 'atlas-android-'))
    expect(applyAndroidIcon(source, target)).toBe(16)
  })
})
