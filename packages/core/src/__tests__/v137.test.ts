import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { formatCommaList, parseCommaList } from '@atlas/core/services/commaList'

/**
 * 1.0.37 — campo "separados por vírgula" engolia a vírgula: o campo
 * fazia split/trim/filter e re-juntava a lista a cada tecla, então
 * digitar "Deh," voltava para "Deh" e o próximo dia da semana não
 * entrava (print do laderic). O texto agora fica cru enquanto digita
 * (CommaListInput) e só a lista limpa vai para o pai.
 */

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const read = (rel: string) => readFileSync(join(root, rel), 'utf8').replace(/\r\n/g, '\n')

describe('1.0.37 — lista por vírgula', () => {
  it('digitar "Deh, Ronuh, Kel" guarda os três dias', () => {
    expect(parseCommaList('Deh, Ronuh, Kel')).toEqual(['Deh', 'Ronuh', 'Kel'])
  })

  it('vírgula no fim e item vazio no meio não viram item', () => {
    expect(parseCommaList('Deh,')).toEqual(['Deh'])
    expect(parseCommaList('Deh,, Ronuh ,')).toEqual(['Deh', 'Ronuh'])
    expect(parseCommaList('')).toEqual([])
    expect(parseCommaList('  ,  ')).toEqual([])
  })

  it('teto de itens continua valendo (opções da ficha)', () => {
    expect(parseCommaList('a, b, c', 2)).toEqual(['a', 'b'])
  })

  it('formatar volta ao texto do campo', () => {
    expect(formatCommaList(['Deh', 'Ronuh', 'Kel'])).toBe('Deh, Ronuh, Kel')
    expect(formatCommaList([])).toBe('')
  })

  it('os três campos irmãos usam o CommaListInput, sem re-juntar a cada tecla', () => {
    const timeline = read('apps/desktop/src/renderer/src/components/TimelineView.tsx')
    const cardEditor = read('apps/desktop/src/renderer/src/components/CardEditor.tsx')
    const sheet = read('apps/desktop/src/renderer/src/components/sheets/SimpleSheetEditor.tsx')
    for (const source of [timeline, cardEditor, sheet]) {
      expect(source).toContain('CommaListInput')
      expect(source).not.toContain(".join(', ')}\n")
    }
    expect(timeline).not.toContain("weekdays.join(', ')")
    expect(sheet).not.toContain("(field.options ?? []).join(', ')")
  })

  it('versão 1.0.39 no package e no lock (só campos do app)', () => {
    const pkg = JSON.parse(read('package.json'))
    const lock = JSON.parse(read('package-lock.json'))
    expect(pkg.version).toBe('1.0.41')
    expect(lock.version).toBe('1.0.41')
    expect(lock.packages[''].version).toBe('1.0.41')
  })
})
