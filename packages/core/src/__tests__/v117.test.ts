import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/** 1.0.17 — Fase 4, item 18: miniaturas e listas virtuais. */
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const readSource = (...parts: string[]) => readFileSync(join(ROOT, ...parts), 'utf8').replace(/\r\n/g, '\n')
const COMPONENTS = 'apps/desktop/src/renderer/src/components'

describe('1.0.17 — miniatura nas grades e só o visível desenhado', () => {
  it('thumbUrl pede a versão pequena pelo protocolo', () => {
    const media = readSource('apps/desktop/src/renderer/src/lib/media.ts')
    expect(media).toContain('export function thumbUrl')
    expect(media).toContain('?thumb=${width}')
  })

  it('o processo principal gera a miniatura uma vez e guarda em cache fora da mídia', () => {
    const main = readSource('apps/desktop/src/main/index.ts')
    expect(main).toContain("url.searchParams.get('thumb')")
    expect(main).toContain("join(dataDir(), 'thumbs'")
    expect(main).toContain('nativeImage.createFromBuffer')
    expect(main).toContain('image.resize({ width: bucket')
    // GIF/vídeo/PDF não entram na miniatura: voltam como estão.
    expect(main).toContain("['.png', '.jpg', '.jpeg', '.webp', '.avif', '.bmp']")
  })

  it('grades e listas usam miniatura, não a imagem cheia', () => {
    expect(readSource(COMPONENTS, 'MediaLibrary.tsx')).toContain('thumbUrl(item.filePath, 512)')
    expect(readSource(COMPONENTS, 'CardViews.tsx')).toContain('thumbUrl(cover.filePath, 512)')
    expect(readSource(COMPONENTS, 'CardViews.tsx')).toContain('thumbUrl(cover.filePath, 128)')
    expect(readSource(COMPONENTS, 'CardObject.tsx')).toContain('thumbUrl(cover.filePath, 128)')
    expect(readSource(COMPONENTS, 'DocumentsView.tsx')).toContain('thumbUrl(doc.filePath, 512)')
    expect(readSource(COMPONENTS, 'CardPicker.tsx')).toContain('thumbUrl(cover.filePath, 128)')
  })

  it('lista virtual desenha só a janela visível, com altura medida', () => {
    const virtual = readSource(COMPONENTS, 'VirtualList.tsx')
    expect(virtual).toContain('export function VirtualList')
    expect(virtual).toContain('export function VirtualGrid')
    expect(virtual).toContain('items.slice(start, end)')
    expect(virtual).toContain('data-virtual-total')
    expect(virtual).toContain('heightsRef')
  })

  it('cards, mídia e documentos virtualizados; galeria/tabela sem paginação', () => {
    expect(readSource(COMPONENTS, 'CardList.tsx')).toContain('dataVirtualList="cards"')
    expect(readSource(COMPONENTS, 'MediaLibrary.tsx')).toContain('dataVirtualList="media"')
    expect(readSource(COMPONENTS, 'DocumentsView.tsx')).toContain('dataVirtualList="documents-grid"')
    expect(readSource(COMPONENTS, 'DocumentsView.tsx')).toContain('dataVirtualList="documents-list"')
    const views = readSource(COMPONENTS, 'CardViews.tsx')
    expect(views).toContain('dataVirtualList="cards-gallery"')
    expect(views).toContain('data-virtual-list="cards-table"')
    expect(views).not.toContain('setShown')
    // Árvore de pastas achatada em linhas, sem perder pasta nem contagem.
    expect(readSource(COMPONENTS, 'CardList.tsx')).toContain('listRows')
    expect(readSource(COMPONENTS, 'CardList.tsx')).toContain('subtreeCounts')
  })

  it('versão raiz 1.0.17', () => {
    const pkg = JSON.parse(readSource('package.json')) as { version: string }
    const lock = JSON.parse(readSource('package-lock.json')) as {
      version: string
      packages: Record<string, { version: string }>
    }
    expect(pkg.version).toBe('1.0.38')
    expect(lock.version).toBe('1.0.38')
    expect(lock.packages[''].version).toBe('1.0.38')
    expect(readSource('CHANGELOG.md')).toContain('## 1.0.17')
    expect(readSource('README.md')).toContain('Versão atual: **1.0.38**')
    expect(readSource('README.md')).toContain('Current version: **1.0.38**')
  })
})
