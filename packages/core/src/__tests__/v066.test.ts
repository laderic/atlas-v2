import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import {
  MAX_SPELLCHECK_SUGGESTIONS,
  SPELLCHECK_LANGUAGE,
  buildSpellcheckMenuItems,
  type SpellcheckEditFlags,
} from '@atlas/core/services/spellcheck'
import { missingMediaIds } from '@atlas/core/services/media'
import type { MediaItem } from '@atlas/core'

/**
 * 0.6.6 — corretor ortográfico pt-BR nas áreas de escrita: o dicionário
 * é configurado no processo principal, os campos de texto pedem
 * `spellCheck` + `lang="pt-BR"` e o botão direito mostra as sugestões
 * do dicionário (mais "Adicionar ao dicionário") junto com
 * Recortar/Copiar/Colar/Selecionar tudo. A lógica do menu vive no core
 * (pura, sem Electron) para dar para testar aqui; o processo principal
 * só traduz a lista para itens de `Menu`.
 */

const ALL_FLAGS: SpellcheckEditFlags = { canCut: true, canCopy: true, canPaste: true, canSelectAll: true }
const NO_FLAGS: SpellcheckEditFlags = { canCut: false, canCopy: false, canPaste: false, canSelectAll: false }

describe('0.6.6 — menu do corretor (lógica pura)', () => {
  it('palavra errada vira uma entrada por sugestão, com "Adicionar ao dicionário"', () => {
    const items = buildSpellcheckMenuItems({
      misspelledWord: 'mundp',
      dictionarySuggestions: ['mundo', 'muda', 'mando'],
      editFlags: ALL_FLAGS,
    })
    expect(items.slice(0, 3)).toEqual([
      { kind: 'suggestion', label: 'mundo', suggestion: 'mundo' },
      { kind: 'suggestion', label: 'muda', suggestion: 'muda' },
      { kind: 'suggestion', label: 'mando', suggestion: 'mando' },
    ])
    expect(items[3]).toEqual({ kind: 'add-word', label: 'Adicionar "mundp" ao dicionário', word: 'mundp' })
    expect(items[4]).toEqual({ kind: 'separator' })
  })

  it('no máximo 5 sugestões, sem repetidas e sem a própria palavra', () => {
    expect(MAX_SPELLCHECK_SUGGESTIONS).toBe(5)
    const items = buildSpellcheckMenuItems({
      misspelledWord: 'caza',
      dictionarySuggestions: ['casa', 'casa', 'caza', 'casa', 'caça', 'caso', 'casa', 'cata', 'cara', 'cama'],
      editFlags: ALL_FLAGS,
    })
    expect(items.filter((i) => i.kind === 'suggestion').map((i) => (i.kind === 'suggestion' ? i.suggestion : ''))).toEqual([
      'casa',
      'caça',
      'caso',
      'cata',
      'cara',
    ])
  })

  it('sem palavra errada, só saem as ações de edição — sem separador solto', () => {
    const items = buildSpellcheckMenuItems({ misspelledWord: '', dictionarySuggestions: [], editFlags: ALL_FLAGS })
    expect(items).toEqual([
      { kind: 'cut', label: 'Recortar', enabled: true },
      { kind: 'copy', label: 'Copiar', enabled: true },
      { kind: 'paste', label: 'Colar', enabled: true },
      { kind: 'select-all', label: 'Selecionar tudo', enabled: true },
    ])
  })

  it('palavra errada sem sugestão ainda ganha "Adicionar ao dicionário"', () => {
    const items = buildSpellcheckMenuItems({ misspelledWord: 'Valdoria', dictionarySuggestions: [], editFlags: NO_FLAGS })
    expect(items[0]).toEqual({ kind: 'add-word', label: 'Adicionar "Valdoria" ao dicionário', word: 'Valdoria' })
    expect(items[1]).toEqual({ kind: 'separator' })
  })

  it('as ações de edição seguem o que dá para fazer no campo', () => {
    const items = buildSpellcheckMenuItems({
      misspelledWord: '',
      dictionarySuggestions: [],
      editFlags: { canCut: false, canCopy: true, canPaste: false, canSelectAll: true },
    })
    expect(items).toEqual([
      { kind: 'cut', label: 'Recortar', enabled: false },
      { kind: 'copy', label: 'Copiar', enabled: true },
      { kind: 'paste', label: 'Colar', enabled: false },
      { kind: 'select-all', label: 'Selecionar tudo', enabled: true },
    ])
  })

  it('o idioma do corretor é pt-BR', () => {
    expect(SPELLCHECK_LANGUAGE).toBe('pt-BR')
  })
})

/**
 * Trava de regressão: todo `<textarea>` do app (as áreas de escrita)
 * tem que pedir o corretor em pt-BR, e o processo principal tem que
 * configurar o dicionário e o menu. Os caminhos partem deste arquivo
 * (`packages/core/src/__tests__/`).
 */
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const TEXTAREA_FILES = [
  'apps/desktop/src/renderer/src/components/WritingView.tsx',
  'apps/desktop/src/renderer/src/components/CardEditor.tsx',
  'apps/desktop/src/renderer/src/components/WorldHome.tsx',
  'apps/desktop/src/renderer/src/components/TimelineView.tsx',
  'apps/desktop/src/renderer/src/components/QuestsView.tsx',
  // 1.0.20 (item 33): o textarea da ficha mora no editor simples.
  'apps/desktop/src/renderer/src/components/sheets/SimpleSheetEditor.tsx',
  'apps/desktop/src/renderer/src/components/TagsView.tsx',
]

describe('0.6.6 — áreas de escrita pedem o corretor (idioma segue o locale, 0.6.7)', () => {
  it('todo <textarea> do app tem spellCheck e lang={locale}', () => {
    for (const rel of TEXTAREA_FILES) {
      const src = readFileSync(join(ROOT, rel), 'utf8')
      // 1.0.30: card e capítulo usam o RichTextEditor (texto único),
      // que repassa spellCheck/lang ao contenteditable de dentro.
      const tags = src.match(/<(?:textarea|RichTextEditor)[\s\S]*?>/g) ?? []
      expect(tags.length, `${rel}: nenhum <textarea> achado (o arquivo mudou?)`).toBeGreaterThan(0)
      for (const tag of tags) {
        expect(tag, `${rel}: textarea sem spellCheck`).toContain('spellCheck')
        expect(tag, `${rel}: textarea sem lang={locale}`).toContain('lang={locale}')
      }
    }
  })

  it('o processo principal configura o dicionário e o menu de sugestões (idioma segue o locale, 0.6.7)', () => {
    const main = readFileSync(join(ROOT, 'apps/desktop/src/main/index.ts'), 'utf8')
    expect(main).toContain('setSpellCheckerLanguages([spellcheckLanguage(locale)])')
    expect(main).toContain('applyLocale(readLocaleFromDb(db))')
    expect(main).toContain("if (key === 'locale' && isLocale(value)) applyLocale(value)")
    expect(main).toContain('spellcheck: true')
    expect(main).toContain("webContents.on('context-menu'")
    expect(main).toContain('replaceMisspelling')
    expect(main).toContain('addWordToSpellCheckerDictionary')
    expect(main).toContain('buildSpellcheckMenuItems')
  })
})

/**
 * 0.6.6 — pin do mapa e Destaques sem a foto da capa (bug do laderic):
 * o card "Gali Marborda" tinha capa no banco e na tela do card, mas o
 * pin mostrava só a letra e os Destaques mostravam o texto "map-pin".
 * Causa 1: a capa importada por link virava capa sem entrar na lista
 * de mídias do mundo — o lookup por `mediaById` falhava até o mundo
 * recarregar. Causa 2: sem capa, o `CardObject` imprimia a chave do
 * ícone (`type.icon`, ex. "map-pin") como texto, em vez de desenhar o
 * glifo. A correção busca a capa por id quando ela não está na lista
 * (`ensureMediaItems`) e desenha o glifo do tipo no fallback.
 */
const mediaItem = (id: string): MediaItem => ({
  id,
  worldId: 'mundo-1',
  filePath: `aa/${id}.png`,
  type: 'image',
  name: id,
  hash: null,
  size: 10,
  folderId: null,
})

describe('0.6.6 — capa fora da lista do mundo (missingMediaIds)', () => {
  it('devolve só os ids que não estão na lista, sem repetir e sem nulos', () => {
    expect(missingMediaIds([mediaItem('a'), mediaItem('b')], ['a', 'c', null, undefined, 'c', 'd'])).toEqual(['c', 'd'])
    expect(missingMediaIds([mediaItem('a')], [])).toEqual([])
    expect(missingMediaIds([], ['x'])).toEqual(['x'])
    expect(missingMediaIds([mediaItem('a')], ['a'])).toEqual([])
  })
})

describe('0.6.6 — capa aparece no pin, nos Destaques e na lista', () => {
  it('a capa por link entra na lista de mídias antes de virar capa', () => {
    const editor = readFileSync(join(ROOT, 'apps/desktop/src/renderer/src/components/CardEditor.tsx'), 'utf8')
    // O `onImported` do link tem que somar a mídia à lista (como o
    // envio de arquivo já fazia) e só depois virar capa.
    expect(editor).toMatch(/onImported=\{\(item\) => \{\s*addMediaItem\(item\)\s*setCover\(item\.id\)\s*\}\}/)
  })

  it('o store busca por id as capas que não estão na lista do mundo', () => {
    const store = readFileSync(join(ROOT, 'apps/desktop/src/renderer/src/store/workspace.ts'), 'utf8')
    expect(store).toContain('ensureMediaItems')
    expect(store).toContain('missingMediaIds(get().media, ids)')
    expect(store).toContain('window.atlas.media.get(id)')
  })

  it('Mapas, Home e Lista de cards pedem as capas que faltam', () => {
    for (const rel of [
      'apps/desktop/src/renderer/src/components/MapsView.tsx',
      'apps/desktop/src/renderer/src/components/WorldHome.tsx',
      'apps/desktop/src/renderer/src/components/CardList.tsx',
    ]) {
      const src = readFileSync(join(ROOT, rel), 'utf8')
      expect(src, `${rel}: não chama ensureMediaItems`).toContain('ensureMediaItems')
      expect(src, `${rel}: não passa os coverMediaId`).toContain('coverMediaId')
    }
  })
})

describe('0.6.6 — sem capa, o cartão mostra o desenho do tipo (nunca "map-pin")', () => {
  it('o CardObject desenha o glifo e nunca imprime a chave crua', () => {
    const src = readFileSync(join(ROOT, 'apps/desktop/src/renderer/src/components/CardObject.tsx'), 'utf8')
    expect(src).not.toContain('{type?.icon ?? initial}')
    expect(src).toContain('TypeFallback')
    const lib = readFileSync(join(ROOT, 'apps/desktop/src/renderer/src/lib/typeGlyphs.tsx'), 'utf8')
    expect(lib).toContain('export function typeIconKind')
    expect(lib).toContain('export function TypeFallback')
    // Chave conhecida vira desenho; símbolo próprio (emoji da v1) continua
    // como texto; chave sem desenho cai para a inicial — nunca crua.
    expect(lib).toContain("if (GLYPHS[icon]) return 'glyph'")
    expect(lib).toContain("return 'symbol'")
  })

  it('os glifos vivem num módulo só, usado pelo TypePicker e pelo CardObject', () => {
    const lib = readFileSync(join(ROOT, 'apps/desktop/src/renderer/src/lib/typeGlyphs.tsx'), 'utf8')
    expect(lib).toContain("export const GLYPHS")
    expect(lib).toContain("'map-pin'")
    expect(lib).toContain('export function TypeGlyphIcon')
    const picker = readFileSync(join(ROOT, 'apps/desktop/src/renderer/src/components/TypePicker.tsx'), 'utf8')
    expect(picker).toContain("from '../lib/typeGlyphs'")
    expect(picker).not.toMatch(/const GLYPHS: Record<string, string> = \{/)
  })

  it('a Wiki não imprime a chave do ícone como texto no artigo', () => {
    const src = readFileSync(join(ROOT, 'apps/desktop/src/renderer/src/components/WikiView.tsx'), 'utf8')
    expect(src).not.toContain('` · ${typeIcon} `')
    expect(src).toContain('TypeGlyphIcon')
  })
})
