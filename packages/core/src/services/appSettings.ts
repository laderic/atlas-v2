import type Database from 'better-sqlite3'

/**
 * Configurações do app (0.6.1): chave/valor na tabela `meta` (a mesma da
 * fundação), para escolhas que não são dados de mundo — "tutorial já
 * visto", URL da playlist do YouTube, volume do Rádio, última coisa
 * tocada. Viajam no backup completo (a tabela `meta` já entra nele) e
 * NÃO viajam no save de um mundo só (que é só o mundo).
 *
 * A tabela `meta` é garantida na abertura (`ensureBaseSchema`), então
 * estas funções não quebram em bancos antigos.
 */

export function getAppSetting(db: Database.Database, key: string): string | null {
  try {
    const row = db.prepare(`SELECT value FROM meta WHERE key = ?`).get(key) as { value: string } | undefined
    return row ? row.value : null
  } catch {
    return null
  }
}

export function setAppSetting(db: Database.Database, key: string, value: string): void {
  db.prepare(`INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`).run(key, value)
}

/** Apaga uma configuração (voltar ao valor padrão). */
export function deleteAppSetting(db: Database.Database, key: string): void {
  db.prepare(`DELETE FROM meta WHERE key = ?`).run(key)
}

/** O tutorial já foi visto ou pulado (nunca aparece sozinho de novo). */
export function isTutorialSeen(db: Database.Database): boolean {
  return getAppSetting(db, 'tutorial.seen') === '1'
}

export function markTutorialSeen(db: Database.Database): void {
  setAppSetting(db, 'tutorial.seen', '1')
}
