import Database from 'better-sqlite3'
import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { runMigrations } from '@atlas/core/db/migrations'
import {
  DEFAULT_LOCALE,
  dictFor,
  en,
  errorCode,
  isLocale,
  pt,
  spellcheckLanguage,
  translate,
  translateError,
} from '@atlas/core/locales'
import { enErrors, ptErrors } from '@atlas/core/locales/errors'
import { DAILY_GOALS, goalText } from '@atlas/core/services/dailyGoals'
import { createCharacterSheet, emptyCharacterSheetData } from '@atlas/core/services/characterSheets'
import { ensureBoard } from '@atlas/core/services/boards'
import { moonPhase } from '@atlas/core/services/calendar'
import { questStatusLabel } from '@atlas/core/services/quests'
import { cardTypeKeyFromName, createWorld, defaultCardTypes, listCardTypes } from '@atlas/core/services/store'
import { getSheetTemplate, templateAppliesToCardType, templateCardTypeNames } from '@atlas/core/services/sheetTemplates'
import { currentYouTubeTitle, youtubeDisplayName, youtubePlayerErrorAction } from '@atlas/core/services/youtube'

/**
 * 0.6.7 — interface em dois idiomas (pt-BR e en): paridade total das
 * chaves, troca de idioma, textos principais nos dois idiomas e varredura
 * do código-fonte — toda chave `t('...')` usada no renderer e todo código
 * de erro lançado no núcleo precisam existir no dicionário, senão o teste
 * falha. Conteúdo escrito pelo usuário NÃO entra aqui: só a interface.
 */

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')

function openTestDb(): Database.Database {
  const db = new Database(':memory:')
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  runMigrations(db)
  return db
}

/** Todos os arquivos .ts/.tsx de uma pasta (recursivo). */
function sourceFiles(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...sourceFiles(full))
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full)
  }
  return out
}

describe('0.6.7 — paridade pt-BR/en do dicionário', () => {
  it('pt e en têm exatamente as mesmas chaves, nenhuma vazia', () => {
    const ptKeys = Object.keys(pt).sort()
    const enKeys = Object.keys(en).sort()
    expect(ptKeys.length).toBeGreaterThan(1400)
    expect(enKeys).toEqual(ptKeys)
    const ptDict = pt as Record<string, string>
    const enDict = en as Record<string, string>
    for (const key of ptKeys) {
      expect(ptDict[key].trim(), `pt[${key}] vazio`).not.toBe('')
      expect(enDict[key].trim(), `en[${key}] vazio`).not.toBe('')
    }
  })

  it('translate devolve o texto no idioma, com interpolação, e cai para pt quando falta a chave', () => {
    expect(translate('pt-BR', 'common.save')).toBe('Salvar')
    expect(translate('en', 'common.save')).toBe('Save')
    expect(translate('en', 'settings.dataDir.migrated', { count: 5 })).toContain('5')
    expect(translate('pt-BR', 'settings.dataDir.migrated', { count: 5 })).toContain('5')
    expect(translate('en', 'chave.que.nao.existe')).toBe('chave.que.nao.existe')
  })

  it('troca de idioma: locales válidos, padrão pt-BR e dicionário do corretor por idioma', () => {
    expect(DEFAULT_LOCALE).toBe('pt-BR')
    expect(isLocale('pt-BR')).toBe(true)
    expect(isLocale('en')).toBe(true)
    expect(isLocale('es')).toBe(false)
    expect(isLocale(null)).toBe(false)
    expect(spellcheckLanguage('pt-BR')).toBe('pt-BR')
    expect(spellcheckLanguage('en')).toBe('en-US')
    expect(dictFor('en')).toBe(en)
    expect(dictFor('pt-BR')).toBe(pt)
  })
})

describe('0.6.7 — textos principais nos dois idiomas', () => {
  it('as 30 metas diárias têm título e descrição em inglês', () => {
    expect(DAILY_GOALS).toHaveLength(30)
    let different = 0
    for (const def of DAILY_GOALS) {
      const ptText = goalText('pt-BR', def)
      const enText = goalText('en', def)
      expect(ptText.title.trim()).not.toBe('')
      expect(ptText.description.trim()).not.toBe('')
      expect(enText.title.trim()).not.toBe('')
      expect(enText.description.trim()).not.toBe('')
      expect(enText.title).not.toContain('cardtype.')
      if (enText.title !== ptText.title) different += 1
    }
    expect(different).toBeGreaterThanOrEqual(25)
  })

  it('tipos de card nascem no idioma do mundo novo; mundos antigos mantêm os nomes', () => {
    const enTypes = defaultCardTypes('en')
    const byKey = new Map(enTypes.map((t) => [t.key, t.name]))
    expect(byKey.get('personagem')).toBe('Character')
    expect(byKey.get('lugar')).toBe('Place')
    expect(byKey.get('faccao')).toBe('Faction')
    expect(byKey.get('criatura')).toBe('Creature')
    expect(byKey.get('lendas')).toBe('Legends')
    expect(byKey.get('conhecimentos')).toBe('Lore')
    expect(byKey.get('magia')).toBe('Magic')
    expect(byKey.get('doenca')).toBe('Disease')
    expect(byKey.get('idioma')).toBe('Language')
    expect(byKey.get('artefatos')).toBe('Artifacts')
    expect(byKey.get('profissao')).toBe('Profession')
    expect(byKey.get('religiao')).toBe('Religion')
    // Rótulos dos campos também: nenhum mostra a chave crua.
    for (const t of enTypes) {
      for (const f of t.schema) expect(f.label).not.toContain('cardtype.')
    }

    const db = openTestDb()
    const enWorld = createWorld(db, { name: 'New World', locale: 'en' })
    expect(listCardTypes(db, enWorld.id).map((t) => t.name)).toContain('Character')
    const ptWorld = createWorld(db, { name: 'Mundo Novo' })
    expect(listCardTypes(db, ptWorld.id).map((t) => t.name)).toContain('Personagem')
    db.close()
  })

  it('chave do tipo resolve pelo nome em pt-BR e em en; tipo de usuário não tem chave', () => {
    expect(cardTypeKeyFromName('Personagem')).toBe('personagem')
    expect(cardTypeKeyFromName('Character')).toBe('personagem')
    expect(cardTypeKeyFromName('Lugar')).toBe('lugar')
    expect(cardTypeKeyFromName('Place')).toBe('lugar')
    expect(cardTypeKeyFromName('Tipo Inventado')).toBeNull()
  })

  it('modelos de ficha servem para o tipo em qualquer idioma e mostram os tipos traduzidos', () => {
    const tpl = getSheetTemplate('personagem-rpg')!
    expect(templateAppliesToCardType(tpl, 'Personagem')).toBe(true)
    expect(templateAppliesToCardType(tpl, 'Character')).toBe(true)
    expect(templateAppliesToCardType(tpl, 'Lugar')).toBe(false)
    expect(templateAppliesToCardType(tpl, 'Place')).toBe(false)
    expect(templateCardTypeNames('en', tpl)).toEqual(['Character'])
    expect(templateCardTypeNames('pt-BR', tpl)).toEqual(['Personagem'])
  })

  it('nomes padrão de itens novos nascem no idioma (card e primeiro quadro)', () => {
    expect(translate('en', 'cards.newCardTitle')).toBe('New card')
    expect(translate('pt-BR', 'cards.newCardTitle')).toBe('Novo card')
    const db = openTestDb()
    const world = createWorld(db, { name: 'World', locale: 'en' })
    expect(ensureBoard(db, world.id, 'en').name).toBe('Board')
    db.close()
    const db2 = openTestDb()
    const world2 = createWorld(db2, { name: 'Mundo' })
    expect(ensureBoard(db2, world2.id).name).toBe('Quadro')
    db2.close()
  })

  it('ficha a partir de modelo nasce com os rótulos no idioma; ficha vazia também', () => {
    const db = openTestDb()
    const world = createWorld(db, { name: 'World', locale: 'en' })
    const sheet = createCharacterSheet(db, world.id, { name: 'Aria', templateId: 'personagem-rpg', locale: 'en' })
    const data = sheet.data as { sections: { title: string; fields: { label: string }[] }[] }
    expect(data.sections[0].title).toBe('Identity')
    expect(data.sections[0].fields[0].label).toBe('Name')
    const empty = emptyCharacterSheetData('simples', 'en')
    expect((empty as { sections: { title: string }[] }).sections[0].title).toBe('General')
    const emptyPt = emptyCharacterSheetData('simples', 'pt-BR')
    expect((emptyPt as { sections: { title: string }[] }).sections[0].title).toBe('Geral')
    db.close()
  })

  it('erros do YouTube, fases da lua e status de quest saem no idioma', () => {
    const skip = youtubePlayerErrorAction(100, 'playlist', 'en')
    expect(skip.action).toBe('skip')
    if (skip.action === 'skip') expect(skip.notice).toContain('skipping to the next one')
    const stop = youtubePlayerErrorAction(153, 'video', 'en')
    expect(stop.action).toBe('stop')
    if (stop.action === 'stop') expect(stop.message).toContain('error 153')
    expect(currentYouTubeTitle(null, null, 'playlist', 'en')).toBe('YouTube playlist')
    expect(currentYouTubeTitle(null, null, 'video', 'pt-BR')).toBe('Vídeo do YouTube')
    expect(youtubeDisplayName({ kind: 'playlist', listId: 'PLx' }, 'en')).toBe('Playlist PLx')
    expect(youtubeDisplayName({ kind: 'video', videoId: 'abc' }, 'en')).toBe('Video abc')
    expect(moonPhase({ name: 'Lua', cycleDays: 28 }, 0, 'en')).toBe('New')
    expect(moonPhase({ name: 'Lua', cycleDays: 28 }, 14, 'en')).toBe('Full')
    expect(moonPhase({ name: 'Lua', cycleDays: 28 }, 0)).toBe('Nova')
    expect(questStatusLabel('concluida', 'en')).toBe('Completed')
    expect(questStatusLabel('falhada', 'en')).toBe('Failed')
    expect(questStatusLabel('ativa', 'en')).toBe('Active')
  })

  it('translateError traduz os códigos novos da 0.6.7 nos dois idiomas', () => {
    const codes = [
      'backup-invalido',
      'backup-json-invalido',
      'backup-manifest-ausente',
      'backup-formato-invalido',
      'backup-versao-nao-suportada',
      'backup-escopo-invalido',
      'backup-mundo-sem-id',
      'backup-tabelas-ausentes',
      'backup-tabela-ausente',
      'backup-midia-base64-invalido',
      'backup-zip-invalido',
      'midia-fora-da-pasta',
      'midia-arquivo-nao-encontrado',
      'midia-link-quebrado',
      'midia-sem-origem',
      'midia-copia-falhou',
      'pasta-caminho-incompleto',
      'pasta-ja-atual',
      'pasta-dentro-da-atual',
      'pasta-contem-atual',
      'pasta-ja-tem-banco',
      'pasta-backup-falhou',
      'ponte-app-ausente',
    ]
    for (const code of codes) {
      expect(ptErrors[`errors.${code}` as keyof typeof ptErrors], `pt sem errors.${code}`).toBeDefined()
      expect(enErrors[`errors.${code}` as keyof typeof enErrors], `en sem errors.${code}`).toBeDefined()
      expect(translateError('en', code)).not.toBe(code)
      expect(translateError('pt-BR', code)).not.toBe(code)
      expect(errorCode(`${code}: detalhe`)).toBe(code)
    }
    // Mensagem sem código volta como veio.
    expect(translateError('en', 'texto livre sem código')).toBe('texto livre sem código')
  })
})

describe('0.6.7 — varredura do código-fonte', () => {
  it('toda chave t()/tNow()/mainT() usada no renderer e no main existe em pt', () => {
    const dirs = [
      join(ROOT, 'apps/desktop/src/renderer/src'),
      join(ROOT, 'apps/desktop/src/main'),
    ]
    const missing = new Map<string, string>()
    const used = new Set<string>()
    for (const dir of dirs) {
      for (const file of sourceFiles(dir)) {
        const src = readFileSync(file, 'utf8')
        for (const m of src.matchAll(/\b(?:t|tNow|mainT)\('([^']+)'\)/g)) {
          used.add(m[1])
          if (!(m[1] in pt)) missing.set(m[1], file)
        }
        // translate(...) estático no main/renderer (chaves literais).
        for (const m of src.matchAll(/translate\([^,]+,\s*'([^']+)'\)/g)) {
          used.add(m[1])
          if (!(m[1] in pt)) missing.set(m[1], file)
        }
      }
    }
    expect(used.size).toBeGreaterThan(900)
    expect([...missing.entries()]).toEqual([])
  })

  it('toda chave translate() estática usada no core existe em pt', () => {
    const missing = new Map<string, string>()
    const used = new Set<string>()
    for (const file of sourceFiles(join(ROOT, 'packages/core/src/services'))) {
      const src = readFileSync(file, 'utf8')
      for (const m of src.matchAll(/translate\([^,]+,\s*'([^']+)'\)/g)) {
        used.add(m[1])
        if (!(m[1] in pt)) missing.set(m[1], file)
      }
    }
    expect(used.size).toBeGreaterThan(20)
    expect([...missing.entries()]).toEqual([])
  })

  it('chaves dinâmicas por variável também existem (modos, filtros, estilos de caminho, passos do tutorial)', () => {
    for (const mode of ['focus', 'short', 'long']) expect(`pomodoro.mode.${mode}` in pt).toBe(true)
    for (const f of ['all', 'image', 'gif', 'video', 'pdf']) expect(`media.filter.${f}` in pt).toBe(true)
    for (let n = 1; n <= 16; n += 1) {
      expect(`tutorial.step.${n}.title` in pt).toBe(true)
      expect(`tutorial.step.${n}.text` in pt).toBe(true)
    }
    const styleIds = Object.keys(pt)
      .filter((k) => /^maps\.pathStyle\.[a-z]+$/.test(k))
      // 'draw' é o botão de desenhar, não um estilo de caminho.
      .filter((k) => k !== 'maps.pathStyle.draw')
      .map((k) => k.replace('maps.pathStyle.', ''))
    expect(styleIds.length).toBeGreaterThan(0)
    for (const id of styleIds) expect(`maps.pathStyle.${id}.hint` in pt).toBe(true)
    // Cada chave cardtype.* usada por defaultCardTypes existe.
    for (const t of defaultCardTypes('en')) {
      expect(`cardtype.${t.key}.name` in pt).toBe(true)
    }
  })

  it('todo código de erro lançado no núcleo ou no main existe em errors.ts', () => {
    // Códigos que NÃO passam por translateError: tratados por chave própria.
    const allowedElsewhere = new Set(['pasta-dados-nao-encontrada'])
    const dirs = [
      join(ROOT, 'packages/core/src/services'),
      join(ROOT, 'apps/desktop/src/main'),
      join(ROOT, 'apps/desktop/src/renderer/src/store'),
    ]
    const missing = new Map<string, string>()
    const used = new Set<string>()
    const patterns = [
      /throw new Error\(['"`]([a-z0-9-]+)(?::|['"`])/g,
      /problems\.push\(['"`]([a-z0-9-]+)['"`]/g,
      /problems:\s*\['"`]([a-z0-9-]+)['"`]/g,
      /reason:\s*['"`]([a-z0-9-]+)['"`]/g,
      /reason\s*=\s*['"`]([a-z0-9-]+)['"`]/g,
      /error:\s*['"`]([a-z0-9-]+)['"`]/g,
    ]
    for (const dir of dirs) {
      for (const file of sourceFiles(dir)) {
        const src = readFileSync(file, 'utf8')
        for (const re of patterns) {
          for (const m of src.matchAll(re)) {
            const code = m[1]
            used.add(code)
            if (allowedElsewhere.has(code)) continue
            if (!(`errors.${code}` in ptErrors)) missing.set(code, file)
          }
        }
      }
    }
    // validateDataDirTarget devolve o código por `return` — varredura
    // dirigida só nesse arquivo (o `return '...'` genérico pegaria
    // literais que não são erro, como modos de ponteiro e tipos de terreno).
    const dataDirSrc = readFileSync(join(ROOT, 'packages/core/src/services/dataDir.ts'), 'utf8')
    for (const m of dataDirSrc.matchAll(/return\s+'([a-z0-9-]+)'/g)) {
      used.add(m[1])
      if (!(`errors.${m[1]}` in ptErrors)) missing.set(m[1], 'dataDir.ts')
    }
    expect(used.size).toBeGreaterThan(40)
    expect([...missing.entries()]).toEqual([])
  })
})
