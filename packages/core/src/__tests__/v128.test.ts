import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { enEditor, ptEditor } from '@atlas/core/locales/editorTools'
import { enTutorial, ptTutorial } from '@atlas/core/locales/tutorial'
import {
  AMBIENT_EFFECTS,
  AMBIENT_LAYERS,
  ambientActiveCount,
  parseAmbientMix,
  serializeAmbientMix,
} from '@atlas/core/services/ambientMix'

/**
 * 1.0.28 — sons de ambiente em camadas na Mesa (ideia da análise do
 * Cythera): chuva, vento, floresta, taverna, fogueira e rio com
 * volume por camada + efeitos pontuais, gerados no app com WebAudio
 * (nada baixado, nenhuma licença). A mistura fica guardada.
 */

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const read = (rel: string) => readFileSync(join(root, rel), 'utf8').replace(/\r\n/g, '\n')

describe('1.0.28 — mistura guardada', () => {
  it('camadas e efeitos são os combinados', () => {
    expect(AMBIENT_LAYERS).toEqual(['rain', 'wind', 'forest', 'tavern', 'fire', 'river'])
    expect(AMBIENT_EFFECTS).toEqual(['thunder', 'door', 'sword', 'bell', 'roar'])
  })

  it('grava e lê de volta, com volume preso em 0–100', () => {
    const mix = parseAmbientMix(
      serializeAmbientMix({
        on: true,
        volumes: { rain: 60, wind: 0, forest: 25, tavern: 0, fire: 130, river: -5 },
      }),
    )
    expect(mix.on).toBe(true)
    expect(mix.volumes).toEqual({ rain: 60, wind: 0, forest: 25, tavern: 0, fire: 100, river: 0 })
    expect(ambientActiveCount(mix)).toBe(3)
    expect(ambientActiveCount({ ...mix, on: false })).toBe(0)
  })

  it('lixo vira silêncio, sem quebrar', () => {
    expect(parseAmbientMix(null).on).toBe(false)
    expect(parseAmbientMix('não é json').volumes.rain).toBe(0)
    expect(parseAmbientMix('{"on":"sim","volumes":{"rain":"alto"}}').volumes.rain).toBe(0)
  })
})

describe('1.0.28 — painel e motor gerado', () => {
  it('painel na Tela do mestre, som gerado sem arquivo nem rede', () => {
    expect(read('apps/desktop/src/renderer/src/components/MesaView.tsx')).toContain('<AmbientPanel />')
    const panel = read('apps/desktop/src/renderer/src/components/AmbientPanel.tsx')
    expect(panel).toContain('data-ambient-panel')
    expect(panel).toContain('data-ambient-toggle')
    const engine = read('apps/desktop/src/renderer/src/lib/ambientSound.ts')
    expect(engine).toContain('AudioContext')
    expect(engine).not.toContain('fetch(')
    expect(engine).not.toContain('http')
    for (const layer of AMBIENT_LAYERS) expect(engine, layer).toContain(`'${layer}'`)
    for (const effect of AMBIENT_EFFECTS) expect(engine, effect).toContain(`'${effect}'`)
    expect(Object.keys(enEditor).sort()).toEqual(Object.keys(ptEditor).sort())
    expect(ptTutorial['tutorial.step.18.text']).toContain('sons de ambiente')
    expect(enTutorial['tutorial.step.18.text']).toContain('ambient sounds')
  })
})

describe('1.0.28 — versão', () => {
  it('package, lock, README e CHANGELOG na 1.0.28', () => {
    expect(JSON.parse(read('package.json')).version).toBe('1.0.43')
    const lock = JSON.parse(read('package-lock.json'))
    expect(lock.version).toBe('1.0.43')
    expect(lock.packages[''].version).toBe('1.0.43')
    expect(read('README.md')).toContain('Versão atual: **1.0.43**')
    expect(read('README.md')).toContain('Current version: **1.0.43**')
    expect(read('CHANGELOG.md')).toContain('## 1.0.28')
  })
})
