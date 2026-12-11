import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { initializeDatabase } from '@atlas/core/db/initialize'
import {
  createBook,
  createChapter,
  getChapter,
  listRevisions,
  updateChapter,
} from '@atlas/core/services/books'
import { createWorld } from '@atlas/core/services/store'
import { translate } from '@atlas/core/locales'

/**
 * 0.7.2 — mobile: atualizar por cima sem desinstalar e o app não
 * fechar escrevendo capítulo. No núcleo, só textos novos; o resto é
 * do app mobile (versionCode no workflow, agenda de gravação do banco
 * e autosave mais espaçado). Aqui fica a garantia de que autosaves
 * repetidos num capítulo grande não fazem o banco crescer sem limite:
 * as revisões continuam no máximo 5.
 */

function freshDb(): Database.Database {
  const db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  initializeDatabase(db)
  return db
}

describe('0.7.2 — textos do aviso de dados e do erro de tela', () => {
  it('existem em pt e en', () => {
    for (const key of [
      'mobile.more.backupWarning',
      'mobile.error.title',
      'mobile.error.hint',
      'mobile.error.back',
      'mobile.error.generic',
    ]) {
      expect(translate('pt-BR', key)).not.toBe(key)
      expect(translate('en', key)).not.toBe(key)
    }
  })
})

describe('0.7.2 — autosave repetido em capítulo grande', () => {
  it('30 autosaves crescendo o texto mantêm no máximo 5 revisões', () => {
    const db = freshDb()
    const world = createWorld(db, { name: 'Asthalia' })
    const book = createBook(db, world.id, { title: 'Livro' })
    const chapter = createChapter(db, book.id, { title: 'Capítulo 1' })

    // Capítulo grande (~20 mil palavras) crescendo a cada autosave,
    // como escrever com pausas: o conteúdo final é o último texto e
    // as revisões não acumulam cópias sem fim.
    let text = 'palavra '.repeat(20000)
    for (let i = 0; i < 30; i++) {
      text += ` trecho novo número ${i} com mais algumas palavras aqui.`
      updateChapter(db, chapter.id, { content: text })
    }

    expect(getChapter(db, chapter.id)?.content).toBe(text)
    expect(listRevisions(db, chapter.id).length).toBeLessThanOrEqual(5)
  })
})
