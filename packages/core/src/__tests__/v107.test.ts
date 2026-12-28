import Database from 'better-sqlite3'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { translate } from '@atlas/core/locales'
import { initializeDatabase } from '@atlas/core/db/initialize'
import { setBodyText } from '@atlas/core/services/content'
import { listWorldTags } from '@atlas/core/services/links'
import { createCard, createWorld } from '@atlas/core/services/store'
import { createTag, listTagMeta, setTagDescription } from '@atlas/core/services/tags'

/**
 * 1.0.17 — botão "+ Tag" na visão Tags dos Cards (pedido do laderic no
 * uso real: "na parte de tags tem que ter o +tags para fazer novas").
 * A tag nova nasce sozinha na tabela `tags`, aparece na lista com 0
 * cards e fica pronta para usar num card; nome repetido avisa em vez
 * de duplicar; no modo jogador não cria nem aparece sem card público.
 */
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const readSource = (...parts: string[]) => readFileSync(join(ROOT, ...parts), 'utf8').replace(/\r\n/g, '\n')
const COMPONENTS = 'apps/desktop/src/renderer/src/components'

function openTestDb(): Database.Database {
  const db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  initializeDatabase(db)
  return db
}

function doc(text: string, extraTags: string[] = []) {
  return setBodyText({ type: 'doc', content: [{ type: 'paragraph' }] }, text, extraTags)
}

describe('1.0.17 — criar tag nova sozinha', () => {
  it('tag criada sem card nenhum existe e aparece com 0 cards', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Starm' })
    const meta = createTag(db, world.id, '#Reinos', 'Os reinos do norte.')
    expect(meta).toEqual({ tag: 'reinos', description: 'Os reinos do norte.', color: '#9a9cab' })
    expect(listWorldTags(db, world.id)).toEqual([{ tag: 'reinos', count: 0 }])
    expect(listTagMeta(db, world.id)).toEqual([meta])
    // Usar num card depois conta normal, sem duplicar a tag.
    createCard(db, { worldId: world.id, title: 'Norte', content: doc('Terra fria. #reinos', ['reinos']) })
    expect(listWorldTags(db, world.id)).toEqual([{ tag: 'reinos', count: 1 }])
  })

  it('nome repetido avisa em vez de duplicar (tabela, card, # e caixa)', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Starm' })
    createTag(db, world.id, 'reinos')
    expect(() => createTag(db, world.id, 'REINOS')).toThrow(/tag-already-exists/)
    createCard(db, { worldId: world.id, title: 'Elfo', content: doc('Povo antigo. #elfos', ['elfos']) })
    expect(() => createTag(db, world.id, '#Elfos')).toThrow(/tag-already-exists/)
    setTagDescription(db, world.id, 'magia', 'Força do mundo.')
    expect(() => createTag(db, world.id, 'magia')).toThrow(/tag-already-exists/)
    expect(() => createTag(db, world.id, '  #  ')).toThrow(/tag-name-required/)
    expect(listWorldTags(db, world.id).map((t) => t.tag).sort()).toEqual(['elfos', 'magia', 'reinos'])
  })

  it('modo jogador: tag sozinha não aparece, tag de card público sim', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Starm' })
    createTag(db, world.id, 'reinos', 'Os reinos do norte.')
    createCard(db, { worldId: world.id, title: 'Vila', content: doc('Vila calma. #vila', ['vila']) })
    createCard(db, { worldId: world.id, title: 'Covil', secret: true, content: doc('Escondido. #segredo', ['segredo']) })
    const player = { playerMode: true }
    expect(listWorldTags(db, world.id, player)).toEqual([{ tag: 'vila', count: 1 }])
    expect(listTagMeta(db, world.id, player)).toEqual([])
    // No modo do mestre continua tudo lá.
    expect(listWorldTags(db, world.id).map((t) => t.tag)).toContain('reinos')
  })

  it('banco antigo sem a tabela tags não quebra', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Starm' })
    db.exec('DROP TABLE tags')
    const meta = createTag(db, world.id, 'reinos')
    expect(meta.tag).toBe('reinos')
    expect(listWorldTags(db, world.id)).toEqual([{ tag: 'reinos', count: 0 }])
  })

  it('botão + Tag no topo da visão, caixinha do app e jogador sem criar', () => {
    const view = readSource(COMPONENTS, 'TagsView.tsx')
    expect(view).toContain('data-create-tag')
    expect(view).toContain("t('tags.create')")
    expect(view).toContain('data-create-tag-dialog')
    expect(view).toContain('!readOnly')
    expect(view).toContain("t('tags.duplicate'")
    expect(translate('pt-BR', 'tags.create')).toBe('+ Tag')
    expect(translate('en', 'tags.create')).toBe('+ Tag')
    expect(translate('pt-BR', 'tutorial.step.24.text')).toContain('+ Tag')
    expect(translate('en', 'tutorial.step.24.text')).toContain('+ Tag')
    const main = readSource('apps/desktop/src/main/index.ts')
    expect(main).toContain('CHANNELS.tagsCreate')
    // 1.0.22 (item 35): a recusa mora na classificação única do núcleo.
    expect(readSource('packages/core/src/ipc.ts')).toContain("tagsCreate: 'recusado-no-jogador'")
  })

  it('tutorial não volta ao início em loop ao trocar de seção', () => {
    // Bug visto pelo laderic na 1.0.6: avançava até Mundos e voltava
    // ao início. Causa: o efeito de abertura dependia de
    // `onOpenSection`, recriada a cada renderização do App — trocar
    // de seção reiniciava o passo. Agora só a abertura reinicia, e a
    // função do App tem identidade estável.
    const tutorial = readSource(COMPONENTS, 'Tutorial.tsx')
    expect(tutorial).toContain('wasOpenRef')
    expect(tutorial).toContain('open && !wasOpenRef.current')
    const app = readSource('apps/desktop/src/renderer/src/App.tsx')
    expect(app).toContain('const openSection = useCallback(')
    // Todos os alvos de destaque dos passos existem na barra lateral.
    const nav = readSource(COMPONENTS, 'IconNav.tsx')
    const navIds = [...nav.matchAll(/id: '([a-z]+)',/g)].map((m) => m[1])
    const stepNavs = [...tutorial.matchAll(/step\(\d+, '[^']+', '([a-z]+)'\)/g)].map((m) => m[1])
    expect(stepNavs.length).toBeGreaterThan(20)
    for (const target of stepNavs) expect(navIds).toContain(target)
  })

  it('versão raiz 1.0.17', () => {
    const pkg = JSON.parse(readSource('package.json')) as { version: string }
    const lock = JSON.parse(readSource('package-lock.json')) as { version: string; packages: Record<string, { version: string }> }
    expect(pkg.version).toBe('1.0.31')
    expect(lock.version).toBe('1.0.31')
    expect(lock.packages[''].version).toBe('1.0.31')
    expect(readSource('CHANGELOG.md')).toContain('## 1.0.17')
    expect(readSource('README.md')).toContain('Versão atual: **1.0.31**')
  })
})
