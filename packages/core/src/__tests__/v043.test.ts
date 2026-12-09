import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ensurePhase3Tables, runMigrations } from '@atlas/core/db/migrations'
import { BACKUP_TABLES, exportWorldZip, importSaveZip } from '@atlas/core/services/backup'
import { copyCharacterSheet, createCharacterSheet, listCharacterSheets, updateCharacterSheet } from '@atlas/core/services/characterSheets'
import { getSheet, hasSheet, saveSheet } from '@atlas/core/services/sheets'
import { createCard, createWorld } from '@atlas/core/services/store'

function openTestDb(): Database.Database {
  const db = new Database(':memory:')
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  runMigrations(db)
  return db
}

function seedWorld(db: Database.Database) {
  const world = createWorld(db, { name: 'Mundo Teste' })
  const hero = createCard(db, { worldId: world.id, title: 'Vicente Viscond' })
  const creatureCard = createCard(db, { worldId: world.id, title: 'Dragão' })
  return { world, hero, creatureCard }
}

describe('planilha antiga do card continua no banco (0.4.3)', () => {
  it('a aba saiu da tela, mas get/save da planilha do card funcionam e o ensure não apaga nada', () => {
    const db = openTestDb()
    const { hero } = seedWorld(db)
    const saved = saveSheet(db, hero.id, { A1: '10', B1: '=SOMA(A1:A1)', C3: 'texto' })
    expect(saved.cells).toEqual({ A1: '10', B1: '=SOMA(A1:A1)', C3: 'texto' })
    expect(hasSheet(db, hero.id)).toBe(true)
    // Reabrir o app (ensure de novo) não apaga a planilha antiga.
    ensurePhase3Tables(db)
    expect(getSheet(db, hero.id).cells).toEqual({ A1: '10', B1: '=SOMA(A1:A1)', C3: 'texto' })
    expect(hasSheet(db, hero.id)).toBe(true)
    db.close()
  })

  it('o save de mundo (backup) continua levando a planilha antiga do card', async () => {
    expect(BACKUP_TABLES).toContain('card_sheets')
    const db = openTestDb()
    const dataDir = mkdtempSync(join(tmpdir(), 'atlas-data-'))
    const { world, hero } = seedWorld(db)
    saveSheet(db, hero.id, { A1: '555', B2: '=SOMA(A1:A1)' })
    const zipPath = join(dataDir, 'save.zip')
    exportWorldZip(db, join(dataDir, 'media'), world.id, zipPath)
    expect(existsSync(zipPath)).toBe(true)
    const db2 = openTestDb()
    const summary = await importSaveZip(db2, join(dataDir, 'media2'), zipPath)
    expect(summary.worldsImported).toBe(1)
    expect(getSheet(db2, hero.id).cells).toEqual({ A1: '555', B2: '=SOMA(A1:A1)' })
    db.close()
    db2.close()
  })
})

describe('pasta "Fichas de cards" (0.4.3)', () => {
  it('a base fica fora da pasta (cardId null) e a cópia vai para dentro (cardId ligado)', () => {
    const db = openTestDb()
    const { world, hero, creatureCard } = seedWorld(db)
    const base = createCharacterSheet(db, world.id, { name: 'Ficha de Personagem RPG', templateId: 'personagem-rpg' })
    const imported = createCharacterSheet(db, world.id, { name: 'Ficha PDF', kind: 'pdf', data: { fields: {} } })
    const copyHero = copyCharacterSheet(db, base.id, { name: `Ficha de ${hero.title}`, cardId: hero.id })
    const copyCreature = copyCharacterSheet(db, imported.id, { name: `Ficha de ${creatureCard.title}`, cardId: creatureCard.id })
    const list = listCharacterSheets(db, world.id)
    // O agrupamento da pasta deriva do vínculo com o card: base fora, cópia dentro.
    const bases = list.filter((s) => s.cardId === null)
    const copies = list.filter((s) => s.cardId !== null)
    expect(bases.map((s) => s.id).sort()).toEqual([base.id, imported.id].sort())
    expect(copies.map((s) => s.id).sort()).toEqual([copyHero.id, copyCreature.id].sort())
    expect(copies.find((s) => s.id === copyHero.id)?.cardId).toBe(hero.id)
    expect(copies.find((s) => s.id === copyCreature.id)?.cardId).toBe(creatureCard.id)
    // A base continua intacta: não ganhou cardId nem mudou de nome.
    const baseAgain = list.find((s) => s.id === base.id)!
    expect(baseAgain.cardId).toBeNull()
    expect(baseAgain.name).toBe('Ficha de Personagem RPG')
    db.close()
  })

  it('ligar uma base a um card a leva para a pasta; desligar a traz de volta', () => {
    const db = openTestDb()
    const { world, hero } = seedWorld(db)
    const base = createCharacterSheet(db, world.id, { name: 'Ficha de NPC', templateId: 'npc-simples' })
    expect(listCharacterSheets(db, world.id).filter((s) => s.cardId !== null)).toHaveLength(0)
    updateCharacterSheet(db, base.id, { cardId: hero.id })
    expect(listCharacterSheets(db, world.id).filter((s) => s.cardId !== null).map((s) => s.id)).toEqual([base.id])
    updateCharacterSheet(db, base.id, { cardId: null })
    expect(listCharacterSheets(db, world.id).filter((s) => s.cardId !== null)).toHaveLength(0)
    expect(listCharacterSheets(db, world.id).filter((s) => s.cardId === null).map((s) => s.id)).toEqual([base.id])
    db.close()
  })
})
