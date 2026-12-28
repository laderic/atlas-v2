import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { pt } from '@atlas/core/locales'

/**
 * 0.6.59 — o celular sai do projeto (decisão do laderic: "o projeto
 * ficou grande demais para um celular, foco só no PC mesmo"). Sai o
 * app mobile inteiro, o workflow dele, a entrada portátil do núcleo
 * e os textos do celular. O PC não muda: banco, save .zip, backup e
 * importação continuam iguais — mundo exportado pelo antigo app de
 * celular continua importando (provado pelos testes de transferência
 * que ficaram). Quem já tem o app instalado no celular continua com
 * ele como está; só não sai versão nova.
 */

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')

function readSource(...parts: string[]): string {
  return readFileSync(join(ROOT, ...parts), 'utf8').replace(/\r\n/g, '\n')
}

describe('0.6.59 — foco só no PC, celular fora do projeto', () => {
  it('o app de celular e o workflow dele não existem mais', () => {
    expect(existsSync(join(ROOT, 'apps', 'mobile'))).toBe(false)
    expect(existsSync(join(ROOT, '.github', 'workflows', 'build-mobile.yml'))).toBe(false)
    // O desktop continua, sem package.json próprio.
    expect(existsSync(join(ROOT, 'apps', 'desktop', 'src', 'main', 'index.ts'))).toBe(true)
    expect(existsSync(join(ROOT, 'apps', 'desktop', 'package.json'))).toBe(false)
  })

  it('o núcleo não tem mais entrada portátil nem textos do celular', () => {
    expect(existsSync(join(ROOT, 'packages', 'core', 'src', 'portable.ts'))).toBe(false)
    expect(existsSync(join(ROOT, 'packages', 'core', 'src', 'locales', 'mobile.ts'))).toBe(false)
    expect(Object.keys(pt).some((key) => key.startsWith('mobile.'))).toBe(false)
    const localesIndex = readSource('packages', 'core', 'src', 'locales', 'index.ts')
    expect(localesIndex).not.toContain("from './mobile'")
  })

  it('nenhuma dependência do celular sobrou no projeto', () => {
    const pkg = JSON.parse(readSource('package.json')) as {
      workspaces: string[]
      dependencies: Record<string, string>
      devDependencies: Record<string, string>
    }
    expect(pkg.workspaces).toEqual(['packages/*'])
    const lock = readSource('package-lock.json')
    for (const gone of ['@atlas/mobile', '@capacitor/', '@sqlite.org/sqlite-wasm', '"fflate"']) {
      expect(lock, gone).not.toContain(gone)
    }
    const corePkg = readSource('packages', 'core', 'package.json')
    expect(corePkg).not.toMatch(/mobile|celular|Capacitor/i)
  })

  it('README não promete celular; save antigo continua valendo', () => {
    const readme = readSource('README.md')
    expect(readme).not.toMatch(/versão mobile|app de celular vem|no celular, com/i)
    expect(readme).toContain('saiu do projeto na 0.6.59')
    expect(readme).toContain('continua importando normalmente')
    const changelog = readSource('CHANGELOG.md')
    expect(changelog).toContain('## 0.6.59')
  })

  it('versão raiz 1.0.17', () => {
    const pkg = JSON.parse(readSource('package.json')) as { version: string }
    const lock = JSON.parse(readSource('package-lock.json')) as {
      version: string
      packages: Record<string, { version: string }>
    }
    expect(pkg.version).toBe('1.0.23')
    expect(lock.version).toBe('1.0.23')
    expect(lock.packages[''].version).toBe('1.0.23')
  })
})
