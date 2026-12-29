import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { compareVersions, isNewerVersion } from '@atlas/core/services/updater'

/**
 * 1.0.0 — o Atlas vira 1.0 (decisão do laderic: com o celular fora do
 * projeto e o foco só no PC, a versão certa é 1.0, não mais 0.6.x).
 * A virada é só o número: quem está na 0.6.58 precisa enxergar a
 * 1.0.0 como mais nova na atualização dentro do app, e o workflow de
 * instaladores precisa aceitar a tag v1.0.0.
 */

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')

function readSource(...parts: string[]): string {
  return readFileSync(join(ROOT, ...parts), 'utf8').replace(/\r\n/g, '\n')
}

describe('1.0.0 — Atlas 1.0, foco só no PC', () => {
  it('versão raiz 1.0.17', () => {
    const pkg = JSON.parse(readSource('package.json')) as { version: string }
    const lock = JSON.parse(readSource('package-lock.json')) as {
      version: string
      packages: Record<string, { version: string }>
    }
    expect(pkg.version).toBe('1.0.42')
    expect(lock.version).toBe('1.0.42')
    expect(lock.packages[''].version).toBe('1.0.42')
  })

  it('quem está na 0.6.58 enxerga a 1.0.0 como mais nova', () => {
    expect(compareVersions('1.0.0', '0.6.58')).toBeGreaterThan(0)
    expect(isNewerVersion('1.0.0', '0.6.58')).toBe(true)
    expect(isNewerVersion('v1.0.0', '0.6.66')).toBe(true)
    expect(isNewerVersion('0.6.66', '1.0.0')).toBe(false)
  })

  it('o workflow de instaladores aceita tag v1.*', () => {
    const workflow = readSource('.github', 'workflows', 'build-windows.yml')
    expect(workflow).toContain('- "v1.*"')
    expect(workflow).toContain("startsWith(github.ref, 'refs/tags/v')")
    expect(workflow).not.toContain("startsWith(github.ref, 'refs/tags/v0.')")
  })

  it('CHANGELOG e README contam a virada, sem prometer celular', () => {
    const changelog = readSource('CHANGELOG.md')
    expect(changelog).toContain('## 1.0.0')
    const readme = readSource('README.md')
    expect(readme).toContain('Versão atual: **1.0.42**')
    expect(readme).toContain('Current version: **1.0.42**')
    expect(readme).not.toMatch(/versão mobile|app de celular vem|no celular, com/i)
  })
})
