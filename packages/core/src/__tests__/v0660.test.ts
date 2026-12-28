import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { translate } from '@atlas/core/locales'

/**
 * 0.6.60 — item 7 da análise: arrumar a barra lateral. Nome curto
 * embaixo de cada ícone, ícones diferentes para os parecidos (Livros,
 * Mídia, Wiki e Linha do tempo), banner só na home do mundo, seletor
 * de mundo fixo na barra do topo (some no modo jogador e no foco) e
 * o Quadro dos Cards virando Colunas, para não confundir com o
 * Quadro (canvas). Ids de seção e o modo 'quadro' persistido não
 * mudam — só rótulos.
 */

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')

function readSource(...parts: string[]): string {
  return readFileSync(join(ROOT, ...parts), 'utf8').replace(/\r\n/g, '\n')
}

const iconNav = readSource('apps', 'desktop', 'src', 'renderer', 'src', 'components', 'IconNav.tsx')
const app = readSource('apps', 'desktop', 'src', 'renderer', 'src', 'App.tsx')

describe('0.6.60 — barra lateral arrumada', () => {
  it('nome curto embaixo do ícone, nos dois idiomas', () => {
    expect(iconNav).toContain('nav.short.${item.id}')
    expect(iconNav).toContain('w-[76px]')
    for (const id of ['mundos', 'timeline', 'escrita', 'biblioteca', 'configuracoes', 'importar']) {
      expect(translate('pt-BR', `nav.short.${id}`)).not.toBe(`nav.short.${id}`)
      expect(translate('en', `nav.short.${id}`)).not.toBe(`nav.short.${id}`)
    }
    expect(translate('pt-BR', 'nav.short.escrita')).toBe('Livros')
    expect(translate('pt-BR', 'nav.short.biblioteca')).toBe('Mídia')
    // Nome cheio continua no title/aria.
    expect(translate('pt-BR', 'nav.biblioteca')).toBe('Biblioteca de mídia')
  })

  it('ícones parecidos ganharam desenho próprio', () => {
    // Pena (Livros), imagem (Mídia), elos (Wiki), linha com pontos (Tempo).
    expect(iconNav).toContain('M20 4c-6 0-12 6-13 13')
    expect(iconNav).toContain('M3 16l5-5 4 4 3-3 6 6')
    expect(iconNav).toContain('M10 14a5 5 0 0 0 7 0l3-3')
    expect(iconNav).toContain('M3 12h18|M6 12h0')
    // O livro repetido três vezes saiu.
    expect(iconNav).not.toContain('M4 19V5a2 2 0 0 1 2-2h13v16H6')
  })

  it('banner só na home; seletor de mundo fixo no topo, fora do modo jogador', () => {
    expect(app).toContain("section === 'mundos' && !selectedCard")
    expect(app).toContain('id="world-select"')
    expect(app).toContain('activeWorld && !focusMode && !playerMode')
    // O seletor que só existia em Cards saiu (um só, no topo).
    expect(app.match(/id="world-select"/g)).toHaveLength(1)
  })

  it('Quadro dos Cards vira Colunas; o canvas continua Quadro', () => {
    expect(translate('pt-BR', 'cards.view.quadro')).toBe('Colunas')
    expect(translate('en', 'cards.view.quadro')).toBe('Columns')
    expect(translate('pt-BR', 'nav.quadros')).toBe('Quadro (canvas)')
    expect(translate('pt-BR', 'cards.view.board.new')).toBe('+ Novo conjunto')
    expect(translate('pt-BR', 'tutorial.step.3.text')).toContain('Colunas')
    expect(translate('pt-BR', 'tutorial.step.3.text')).not.toContain('Quadro (colunas')
  })

  it('versão raiz 1.0.15', () => {
    const pkg = JSON.parse(readSource('package.json')) as { version: string }
    const lock = JSON.parse(readSource('package-lock.json')) as {
      version: string
      packages: Record<string, { version: string }>
    }
    expect(pkg.version).toBe('1.0.15')
    expect(lock.version).toBe('1.0.15')
    expect(lock.packages[''].version).toBe('1.0.15')
  })
})
