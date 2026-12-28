import Database from 'better-sqlite3'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { initializeDatabase } from '@atlas/core/db/initialize'
import { LATEST_VERSION, currentVersion, ensure0646 } from '@atlas/core/db/migrations'
import { translate } from '@atlas/core/locales'
import { DAILY_GOALS } from '@atlas/core/services/dailyGoals'
import { listDiceRolls } from '@atlas/core/services/dice'
import {
  addCombatant,
  addCombatantFromCard,
  applyCombatantHp,
  clearCombat,
  combatantDefaultsFromProperties,
  createQuickMonster,
  gameTableSection,
  gameTableTabForSection,
  getCombatState,
  getGmNotes,
  listQuickMonsters,
  nextCombatTurn,
  removeCombatant,
  removeQuickMonster,
  rollInitiative,
  saveGmNotes,
  sendQuickMonsterToCombat,
  sortCombatants,
  updateCombatant,
  updateQuickMonster,
} from '@atlas/core/services/gameTable'
import { createQuest } from '@atlas/core/services/quests'
import { createCard, createWorld, updateCard } from '@atlas/core/services/store'
import {
  BACKUP_TABLES,
  buildPlayerWorldManifest,
  buildWorldManifest,
  importWorldManifest,
  readTables,
} from '@atlas/core/services/worldTransfer'

/**
 * 0.6.46 — Mesa de RPG numa aba só (pedido do laderic: há abas
 * demais). Fichas, Dados e Eventos saíram da barra lateral e viraram
 * subabas da Mesa (Dados e geradores, Missões e sessões, Fichas),
 * junto dos novos Combate/Iniciativa e Tela do mestre (notas rápidas
 * e fichas rápidas de monstro/NPC). Migração v28 + ensure0646
 * idempotente; save/backup levam a Mesa, a cópia do jogador não.
 */

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')

/** Lê fonte normalizando CRLF: no Windows o checkout vem com \r\n. */
function readSource(...parts: string[]): string {
  return readFileSync(join(ROOT, ...parts), 'utf8').replace(/\r\n/g, '\n')
}

function openTestDb() {
  const db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  initializeDatabase(db)
  return db
}

describe('0.6.46 — iniciativa de combate', () => {
  it('ordem decrescente, empate estável e quem não rolou fica no fim', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo' })
    addCombatant(db, world.id, { name: 'Ana', initiative: 15, hpMax: 20 })
    addCombatant(db, world.id, { name: 'Beto', initiative: 18, hpMax: 12 })
    addCombatant(db, world.id, { name: 'Cida', initiative: 15, hpMax: 9 })
    const state = addCombatant(db, world.id, { name: 'Dino', hpMax: 30 })
    expect(state.combatants.map((c) => c.name)).toEqual(['Beto', 'Ana', 'Cida', 'Dino'])
    expect(state.round).toBe(1)
    expect(state.currentCombatantId).toBeNull()
    // Recarregar devolve igual (estado salvo no mundo).
    expect(getCombatState(db, world.id)).toEqual(state)
    // sortCombatants puro segue a mesma regra.
    expect(sortCombatants(state.combatants).map((c) => c.name)).toEqual(['Beto', 'Ana', 'Cida', 'Dino'])
  })

  it('próximo turno avança, vira a rodada no fim e destaca o atual', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo' })
    addCombatant(db, world.id, { name: 'Ana', initiative: 15 })
    addCombatant(db, world.id, { name: 'Beto', initiative: 18 })
    let state = nextCombatTurn(db, world.id)
    expect(state.combatants.find((c) => c.id === state.currentCombatantId)?.name).toBe('Beto')
    expect(state.round).toBe(1)
    state = nextCombatTurn(db, world.id)
    expect(state.combatants.find((c) => c.id === state.currentCombatantId)?.name).toBe('Ana')
    expect(state.round).toBe(1)
    state = nextCombatTurn(db, world.id)
    expect(state.combatants.find((c) => c.id === state.currentCombatantId)?.name).toBe('Beto')
    expect(state.round).toBe(2)
    // Persiste: recarregar mostra rodada e vez iguais.
    expect(getCombatState(db, world.id).round).toBe(2)
    expect(getCombatState(db, world.id).currentCombatantId).toBe(state.currentCombatantId)
  })

  it('dano não passa de 0, cura não passa do máximo, editar e remover funcionam', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo' })
    let state = addCombatant(db, world.id, { name: 'Ana', initiative: 10, hpCurrent: 20, hpMax: 20 })
    const ana = state.combatants[0]
    state = applyCombatantHp(db, ana.id, -7)
    expect(state.combatants[0].hpCurrent).toBe(13)
    state = applyCombatantHp(db, ana.id, -99)
    expect(state.combatants[0].hpCurrent).toBe(0)
    state = applyCombatantHp(db, ana.id, 5)
    expect(state.combatants[0].hpCurrent).toBe(5)
    state = applyCombatantHp(db, ana.id, 99)
    expect(state.combatants[0].hpCurrent).toBe(20)
    state = updateCombatant(db, ana.id, { initiative: 3, condition: 'envenenada', hpMax: 25 })
    expect(state.combatants[0].initiative).toBe(3)
    expect(state.combatants[0].condition).toBe('envenenada')
    expect(state.combatants[0].hpMax).toBe(25)
    state = removeCombatant(db, ana.id)
    expect(state.combatants).toEqual([])
  })

  it('rolar iniciativa de um e de todos usa o serviço de dados e registra no histórico', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo' })
    addCombatant(db, world.id, { name: 'Ana', initiativeBonus: 2 })
    let state = addCombatant(db, world.id, { name: 'Beto', initiativeBonus: -1 })
    const ana = state.combatants.find((c) => c.name === 'Ana')!
    // random fixo: 0.5 -> d20 = 11; +2 = 13.
    state = rollInitiative(db, world.id, ana.id, () => 0.5)
    expect(state.combatants.find((c) => c.name === 'Ana')?.initiative).toBe(13)
    expect(state.combatants.find((c) => c.name === 'Beto')?.initiative).toBeNull()
    // Rolar todos: rodada volta para 1 e a vez vai para o primeiro.
    nextCombatTurn(db, world.id)
    state = rollInitiative(db, world.id, null, () => 0.5)
    expect(state.round).toBe(1)
    expect(state.combatants[0].name).toBe('Ana')
    expect(state.currentCombatantId).toBe(state.combatants[0].id)
    const history = listDiceRolls(db, world.id)
    expect(history.some((r) => r.label === 'Iniciativa: Ana' && r.total === 13)).toBe(true)
    expect(history.some((r) => r.label === 'Iniciativa: Beto')).toBe(true)
  })

  it('adicionar a partir de card usa nome e vida/iniciativa reconhecíveis, senão padrão editável', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo' })
    const goblin = createCard(db, { worldId: world.id, title: 'Goblin' })
    updateCard(db, goblin.id, { properties: { Vida: 7, Iniciativa: 2 } })
    let state = addCombatantFromCard(db, world.id, goblin.id)
    expect(state.combatants[0].name).toBe('Goblin')
    expect(state.combatants[0].cardId).toBe(goblin.id)
    expect(state.combatants[0].hpCurrent).toBe(7)
    expect(state.combatants[0].hpMax).toBe(7)
    expect(state.combatants[0].initiativeBonus).toBe(2)

    const semVida = createCard(db, { worldId: world.id, title: 'Dragão' })
    state = addCombatantFromCard(db, world.id, semVida.id)
    const dragao = state.combatants.find((c) => c.name === 'Dragão')!
    expect(dragao.hpMax).toBe(10)
    expect(dragao.initiativeBonus).toBe(0)

    expect(combatantDefaultsFromProperties({ 'Pontos de vida': '12/20', 'Bônus de iniciativa': '+3' })).toEqual({
      hpCurrent: 12,
      hpMax: 12,
      initiativeBonus: 3,
    })
    expect(combatantDefaultsFromProperties({})).toEqual({ hpCurrent: 10, hpMax: 10, initiativeBonus: 0 })
  })

  it('limpar combate zera combatentes, rodada e vez', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo' })
    addCombatant(db, world.id, { name: 'Ana', initiative: 10 })
    nextCombatTurn(db, world.id)
    nextCombatTurn(db, world.id)
    const state = clearCombat(db, world.id)
    expect(state.combatants).toEqual([])
    expect(state.round).toBe(1)
    expect(state.currentCombatantId).toBeNull()
    expect(getCombatState(db, world.id).combatants).toEqual([])
  })
})

describe('0.6.46 — tela do mestre: notas e fichas rápidas', () => {
  it('notas rápidas salvam por mundo e recarregam iguais', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo' })
    const outro = createWorld(db, { name: 'Outro' })
    expect(getGmNotes(db, world.id).text).toBe('')
    saveGmNotes(db, world.id, 'O ferreiro se chama Bram. Os jogadores prometeram voltar.')
    expect(getGmNotes(db, world.id).text).toContain('Bram')
    expect(getGmNotes(db, outro.id).text).toBe('')
    saveGmNotes(db, world.id, 'Texto novo')
    expect(getGmNotes(db, world.id).text).toBe('Texto novo')
  })

  it('ficha rápida salva, edita, apaga e manda para a iniciativa com a vida dela', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo' })
    const orc = createQuickMonster(db, world.id, {
      name: 'Orc',
      hp: 15,
      defense: '13',
      attack: 'Machado +5, 1d12+3',
      notes: 'Medo de fogo',
    })
    expect(listQuickMonsters(db, world.id)).toHaveLength(1)
    const edited = updateQuickMonster(db, orc.id, { hp: 18, defense: '14 + escudo' })
    expect(edited.hp).toBe(18)
    expect(edited.defense).toBe('14 + escudo')
    const state = sendQuickMonsterToCombat(db, orc.id)
    expect(state.combatants[0].name).toBe('Orc')
    expect(state.combatants[0].hpCurrent).toBe(18)
    expect(state.combatants[0].hpMax).toBe(18)
    expect(state.combatants[0].condition).toContain('Machado')
    removeQuickMonster(db, orc.id)
    expect(listQuickMonsters(db, world.id)).toEqual([])
    // O combatente continua no combate mesmo sem a ficha rápida.
    expect(getCombatState(db, world.id).combatants).toHaveLength(1)
  })
})

describe('0.6.46 — migração v28 e banco antigo', () => {
  it('banco novo nasce na v28 com as tabelas da Mesa; ensure é idempotente', () => {
    const db = openTestDb()
    expect(LATEST_VERSION).toBe(33)
    expect(currentVersion(db)).toBe(33)
    ensure0646(db)
    ensure0646(db)
    initializeDatabase(db)
    const tables = (db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table'`).all() as { name: string }[]).map(
      (r) => r.name,
    )
    for (const table of ['combatants', 'combat_state', 'gm_notes', 'quick_monsters']) {
      expect(tables).toContain(table)
    }
  })

  it('tabela antiga de mesmo nome sem colunas e com coluna extra NOT NULL: completa/reconstrói sem apagar', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo antigo' })
    // Formato de outra época: sem várias colunas e com coluna extra
    // obrigatória sem padrão bloqueando o INSERT novo (0.6.43).
    db.pragma('foreign_keys = OFF')
    db.exec(`DROP TABLE combatants`)
    db.exec(`CREATE TABLE combatants (id TEXT PRIMARY KEY, world_id TEXT, name TEXT, legado TEXT NOT NULL)`)
    db.prepare(`INSERT INTO combatants (id, world_id, name, legado) VALUES ('velho', ?, 'Veterano', 'x')`).run(world.id)
    db.exec(`DROP TABLE quick_monsters`)
    db.exec(`CREATE TABLE quick_monsters (id TEXT PRIMARY KEY, nome_antigo TEXT NOT NULL)`)
    db.prepare(`INSERT INTO quick_monsters (id, nome_antigo) VALUES ('qm-velho', 'y')`).run()
    db.pragma('foreign_keys = ON')

    ensure0646(db)
    // A linha antiga fica e o cadastro novo entra.
    const state = addCombatant(db, world.id, { name: 'Novo', initiative: 12 })
    expect(state.combatants.map((c) => c.name)).toContain('Veterano')
    expect(state.combatants.map((c) => c.name)).toContain('Novo')
    const monster = createQuickMonster(db, world.id, { name: 'Slime', hp: 5 })
    expect(monster.name).toBe('Slime')
    // Abrir de novo não quebra nem duplica.
    initializeDatabase(db)
    expect(getCombatState(db, world.id).combatants).toHaveLength(2)
  })
})

describe('0.6.46 — save, backup, cópia do jogador e save antigo', () => {
  function worldWithTable() {
    const db = openTestDb()
    const world = createWorld(db, { name: 'Mundo' })
    addCombatant(db, world.id, { name: 'Ana', initiative: 15, hpCurrent: 8, hpMax: 20, condition: 'envenenada' })
    nextCombatTurn(db, world.id)
    saveGmNotes(db, world.id, 'Nota secreta da sessão')
    createQuickMonster(db, world.id, { name: 'Orc', hp: 15, defense: '13', attack: 'Machado +5' })
    createQuest(db, world.id, { title: 'Resgatar o ferreiro', description: '||segredo|| público' })
    return { db, world }
  }

  it('save do mundo e backup levam combate, notas e fichas rápidas', () => {
    const { db, world } = worldWithTable()
    for (const table of ['combatants', 'combat_state', 'gm_notes', 'quick_monsters'] as const) {
      expect(BACKUP_TABLES).toContain(table)
    }
    const tables = readTables(db)
    expect(tables.combatants).toHaveLength(1)
    expect(tables.gm_notes).toHaveLength(1)
    expect(tables.quick_monsters).toHaveLength(1)

    const { manifest } = buildWorldManifest(db, world.id)
    const db2 = openTestDb()
    importWorldManifest(db2, manifest)
    const state = getCombatState(db2, world.id)
    expect(state.combatants[0].name).toBe('Ana')
    expect(state.combatants[0].hpCurrent).toBe(8)
    expect(state.combatants[0].condition).toBe('envenenada')
    expect(state.currentCombatantId).toBe(state.combatants[0].id)
    expect(getGmNotes(db2, world.id).text).toBe('Nota secreta da sessão')
    expect(listQuickMonsters(db2, world.id)[0].name).toBe('Orc')
  })

  it('cópia do jogador NÃO leva a mesa do mestre; missões seguem filtradas', () => {
    const { db, world } = worldWithTable()
    const player = buildPlayerWorldManifest(db, world.id).manifest
    expect(player.tables.combatants).toEqual([])
    expect(player.tables.combat_state).toEqual([])
    expect(player.tables.gm_notes).toEqual([])
    expect(player.tables.quick_monsters).toEqual([])
    expect(JSON.stringify(player.tables)).not.toContain('Nota secreta')
    // Missões continuam indo, com o trecho secreto fora.
    expect(player.tables.quests).toHaveLength(1)
    expect(JSON.stringify(player.tables.quests)).not.toContain('segredo')
  })

  it('save antigo sem as tabelas da Mesa importa com a Mesa vazia', () => {
    const { db, world } = worldWithTable()
    const { manifest } = buildWorldManifest(db, world.id)
    const oldManifest = structuredClone(manifest)
    delete oldManifest.tables.combatants
    delete oldManifest.tables.combat_state
    delete oldManifest.tables.gm_notes
    delete oldManifest.tables.quick_monsters
    const db2 = openTestDb()
    expect(() => importWorldManifest(db2, oldManifest)).not.toThrow()
    expect(getCombatState(db2, world.id).combatants).toEqual([])
    expect(getGmNotes(db2, world.id).text).toBe('')
    expect(listQuickMonsters(db2, world.id)).toEqual([])
  })
})

describe('0.6.46 — navegação, textos e tutorial', () => {
  it('atalhos antigos e metas apontam para a subaba certa da Mesa', () => {
    expect(gameTableTabForSection('dados')).toBe('dados')
    expect(gameTableTabForSection('fichas')).toBe('fichas')
    expect(gameTableTabForSection('eventos')).toBe('missoes')
    expect(gameTableTabForSection('mesa:combate')).toBe('combate')
    expect(gameTableTabForSection('mesa:mestre')).toBe('mestre')
    expect(gameTableTabForSection('cards')).toBeNull()
    expect(gameTableSection('dados')).toBe('mesa:dados')
    for (const goal of DAILY_GOALS) {
      expect(['eventos', 'fichas', 'dados']).not.toContain(goal.section)
    }
    expect(DAILY_GOALS.find((g) => g.id === 'quest-1')?.section).toBe('mesa:missoes')
    expect(DAILY_GOALS.find((g) => g.id === 'ficha-1')?.section).toBe('mesa:fichas')
  })

  it('barra lateral sem Fichas/Dados/Eventos e com Mesa; main recusa a Mesa no modo jogador', () => {
    const nav = readSource('apps/desktop/src/renderer/src/components/IconNav.tsx')
    expect(nav).toContain("id: 'mesa'")
    expect(nav).not.toContain("id: 'fichas'")
    expect(nav).not.toContain("id: 'dados'")
    expect(nav).not.toContain("id: 'eventos'")
    const main = readSource('apps/desktop/src/main/index.ts')
    for (const channel of ['mesaCombatGet', 'mesaNotesGet', 'mesaMonstersList', 'mesaCombatAdd', 'mesaNotesSave']) {
      expect(main).toContain(`CHANNELS.${channel}`)
    }
    // 1.0.22 (item 35): a recusa mora na classificação única do núcleo.
    const ipc = readSource('packages/core/src/ipc.ts')
    expect(ipc).toContain("mesaCombatGet: 'recusado-no-jogador'")
    expect(main).toContain('playerChannelAllowed')
    const app = readSource('apps/desktop/src/renderer/src/App.tsx')
    expect(app).toContain("openSection('mesa:fichas')")
    expect(app).not.toContain("setSection('fichas')")
    expect(app).not.toContain("section === 'dados'")
    expect(app).not.toContain("section === 'eventos'")
    // Aviso do mestre não vaza ao ligar o modo jogador.
    expect(app).toContain('clearToast()\n              void setPlayerWorld(activeWorld.id)')
  })

  it('textos pt/en da Mesa e tutorial com 32 passos apontando as subabas', () => {
    expect(translate('pt-BR', 'nav.mesa')).toBe('Mesa')
    expect(translate('en', 'nav.mesa')).toBe('Game table')
    expect(translate('pt-BR', 'mesa.tab.combate')).toContain('Combate')
    expect(translate('en', 'mesa.tab.mestre')).toBe('GM screen')
    expect(translate('pt-BR', 'mesa.tab.dados')).toBe('Dados e geradores')
    expect(translate('en', 'mesa.tab.missoes')).toBe('Quests and sessions')
    expect(translate('pt-BR', 'tutorial.step.18.title')).toBe('Mesa de RPG')
    expect(translate('en', 'tutorial.step.18.title')).toBe('Game table')
    expect(translate('pt-BR', 'tutorial.step.32.title')).toBe('Pronto!')
    expect(translate('pt-BR', 'tutorial.step.19.text')).toContain('subaba Fichas da Mesa')
    expect(translate('pt-BR', 'tutorial.step.25.text')).toContain('subaba Missões e sessões da Mesa')
    const tutorial = readSource('apps/desktop/src/renderer/src/components/Tutorial.tsx')
    expect(tutorial).toContain("step(18, 'mesa:combate', 'mesa')")
    expect(tutorial).toContain("step(19, 'mesa:fichas', 'mesa')")
    expect(tutorial).toContain("step(25, 'mesa:missoes', 'mesa')")
    expect(tutorial).toContain('step(32)')
  })
})
