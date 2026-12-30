import Database from 'better-sqlite3'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { initializeDatabase } from '@atlas/core/db/initialize'
import { CHANNELS, playerChannelAllowed } from '@atlas/core/ipc'
import { enFeatures, ptFeatures } from '@atlas/core/locales/features'
import { enTutorial, ptTutorial } from '@atlas/core/locales/tutorial'
import { createBook, createChapter, updateChapter } from '@atlas/core/services/books'
import { addMention, docFromText, docText } from '@atlas/core/services/content'
import { previewRenameCard, renameCard, renameInText, undoRenameCard } from '@atlas/core/services/renameCard'
import { createCard, createWorld, getCard, updateCard } from '@atlas/core/services/store'
import { createWikiBlock, listWikiBlocks } from '@atlas/core/services/wikiBlocks'

/**
 * 1.0.32 — renomear card atualizando as menções (ideia da análise de
 * concorrentes do X): prévia com contagem, menção @ e nome no texto
 * de card/capítulo/Wiki acompanham, nome antigo vira apelido,
 * ambiguidade não mexe em texto comum e desfazer volta tudo.
 */

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const read = (rel: string) => readFileSync(join(root, rel), 'utf8').replace(/\r\n/g, '\n')

function openTestDb(): Database.Database {
  const db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  initializeDatabase(db)
  return db
}

describe('1.0.32 — renomear: texto comum', () => {
  it('frase inteira, caixa ignorada, acento respeitado, @ conta menção', () => {
    const out = renameInText('Hildo chegou. hildo riu. Hildó não. @Hildo! Hildos não.', 'Hildo', 'Breno')
    expect(out.text).toBe('Breno chegou. Breno riu. Hildó não. @Breno! Hildos não.')
    expect(out.count).toBe(3)
    expect(out.mentions).toBe(1)
  })

  it('nome composto troca inteiro', () => {
    expect(renameInText('Casa para Todos abriu', 'Casa para Todos', 'Lar Novo').text).toBe('Lar Novo abriu')
  })
})

describe('1.0.32 — renomear: mundo inteiro', () => {
  it('prévia conta, aplicar propaga e desfazer volta tudo', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo' })
    const hero = createCard(db, { worldId: world.id, title: 'Hildo' })
    const city = createCard(db, { worldId: world.id, title: 'Cidade' })
    updateCard(db, city.id, {
      content: addMention(docFromText('Hildo mora aqui. Hildo de novo.'), hero.id, 'Hildo'),
    })
    const book = createBook(db, world.id, { title: 'Livro' })
    const chapter = createChapter(db, book.id, { title: 'Cap 1' })
    updateChapter(db, chapter.id, { content: '@Hildo entrou. Hildo sorriu.' })
    createWikiBlock(db, { cardId: city.id, kind: 'text', label: 'Morador', text: 'Hildo, o bravo' })

    const preview = previewRenameCard(db, hero.id, 'Breno')
    expect(preview.placeCount).toBe(3)
    expect(preview.mentionCount).toBe(2)
    expect(preview.textCount).toBe(4)
    expect(preview.keepOldAsAlias).toBe(true)
    expect(preview.ambiguous).toBe(false)
    // Prévia não muda nada.
    expect(getCard(db, hero.id)?.title).toBe('Hildo')

    const result = renameCard(db, hero.id, 'Breno')
    expect(result.card.title).toBe('Breno')
    expect(result.card.aliases).toContain('Hildo')
    const cityAfter = getCard(db, city.id)!
    expect(docText(cityAfter.content)).toContain('Breno mora aqui. Breno de novo.')
    expect(docText(cityAfter.content)).toContain('@Breno')
    const chapterAfter = db.prepare(`SELECT content FROM chapters WHERE id = ?`).get(chapter.id) as { content: string }
    expect(chapterAfter.content).toBe('@Breno entrou. Breno sorriu.')
    expect(listWikiBlocks(db, city.id)[0].text).toBe('Breno, o bravo')

    const restored = undoRenameCard(db, result.undo)
    expect(restored.title).toBe('Hildo')
    expect(restored.aliases).not.toContain('Hildo')
    expect(docText(getCard(db, city.id)!.content)).toContain('Hildo mora aqui')
    const chapterBack = db.prepare(`SELECT content FROM chapters WHERE id = ?`).get(chapter.id) as { content: string }
    expect(chapterBack.content).toBe('@Hildo entrou. Hildo sorriu.')
    expect(listWikiBlocks(db, city.id)[0].text).toBe('Hildo, o bravo')
  })

  it('ambiguidade: texto comum fica, menção por id muda, apelido não guarda', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo' })
    const a = createCard(db, { worldId: world.id, title: 'Ana' })
    createCard(db, { worldId: world.id, title: 'Outra', aliases: ['Ana'] })
    const city = createCard(db, { worldId: world.id, title: 'Cidade' })
    updateCard(db, city.id, { content: addMention(docFromText('Ana chegou.'), a.id, 'Ana') })

    const preview = previewRenameCard(db, a.id, 'Bia')
    expect(preview.ambiguous).toBe(true)
    expect(preview.keepOldAsAlias).toBe(false)
    const result = renameCard(db, a.id, 'Bia')
    expect(result.card.aliases).not.toContain('Ana')
    const text = docText(getCard(db, city.id)!.content)
    expect(text).toContain('Ana chegou.')
    expect(text).toContain('@Bia')
  })

  it('canais recusados no modo jogador', () => {
    expect(playerChannelAllowed(CHANNELS.cardsRenamePreview, true)).toBe(false)
    expect(playerChannelAllowed(CHANNELS.cardsRename, true)).toBe(false)
    expect(playerChannelAllowed(CHANNELS.cardsRenameUndo, true)).toBe(false)
    expect(playerChannelAllowed(CHANNELS.cardsRename, false)).toBe(true)
  })
})

describe('1.0.32 — telas, textos e versão', () => {
  it('diálogo de confirmação nos dois editores de título', () => {
    const dialog = read('apps/desktop/src/renderer/src/components/RenameCard.tsx')
    expect(dialog).toContain('data-rename-dialog')
    expect(dialog).toContain('data-rename-confirm')
    expect(read('apps/desktop/src/renderer/src/components/CardEditor.tsx')).toContain('useCardRename')
    expect(read('apps/desktop/src/renderer/src/components/MentionHover.tsx')).toContain('useCardRename')
  })

  it('textos pt/en e tutorial', () => {
    expect(ptFeatures['rename.title']).toBeTruthy()
    expect(enFeatures['rename.title']).toBeTruthy()
    expect(ptTutorial['tutorial.step.4.text']).toContain('renomear')
    expect(enTutorial['tutorial.step.4.text']).toContain('renaming')
  })

  it('versão 1.0.32 no pacote, no lock (só campos do app) e no README', () => {
    const pkg = JSON.parse(read('package.json'))
    const lock = JSON.parse(read('package-lock.json'))
    expect(pkg.version).toBe('1.0.43')
    expect(lock.version).toBe('1.0.43')
    expect(lock.packages[''].version).toBe('1.0.43')
    expect(read('README.md')).toContain('Versão atual: **1.0.43**')
    expect(read('README.md')).toContain('Current version: **1.0.43**')
  })
})
