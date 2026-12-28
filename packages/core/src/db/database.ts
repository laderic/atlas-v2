/**
 * Interface de acesso ao SQLite do núcleo.
 *
 * Os serviços do core são SÍNCRONOS e falam com o banco só por esta
 * superfície mínima — exatamente o que eles já usavam do better-sqlite3:
 * `prepare` (get/all/run), `exec`, `pragma`, `transaction` e `close`.
 * Quem implementa é o próprio better-sqlite3 (o objeto real satisfaz a
 * interface estruturalmente; nada muda de comportamento). A interface
 * nasceu na época do app de celular (removido na 0.6.59) e fica porque
 * mantém os serviços testáveis sem amarrar cada um ao driver.
 */

/** Valores que podem ser ligados num parâmetro `?`. */
export type SqliteValue = string | number | bigint | Uint8Array | null

export interface SqliteRunResult {
  changes: number
  lastInsertRowid: number | bigint
}

export interface SqliteStatement {
  /**
   * Primeira linha como objeto, ou `undefined` se não houver linha.
   * Os parâmetros são `unknown` como no better-sqlite3: os serviços
   * ligam valores vindos de linhas do banco; quem implementa converte
   * para `SqliteValue` (undefined vira null, boolean vira 0/1).
   */
  get(...params: unknown[]): unknown
  /** Todas as linhas como objetos. */
  all(...params: unknown[]): unknown[]
  /** Executa (INSERT/UPDATE/DELETE/DDL) e devolve o resumo. */
  run(...params: unknown[]): SqliteRunResult
}

export interface SqliteDatabase {
  prepare(sql: string): SqliteStatement
  /** Executa um ou mais comandos SQL sem parâmetros nem retorno. */
  exec(sql: string): void
  /**
   * `PRAGMA <source>`. Sem `simple`, devolve as linhas (array de objetos);
   * com `{ simple: true }`, devolve só o primeiro valor da primeira linha.
   * É o comportamento do better-sqlite3 que as migrações já esperam.
   */
  pragma(source: string, options?: { simple?: boolean }): unknown
  /**
   * Devolve uma função que roda `fn` dentro de uma transação: COMMIT no
   * sucesso, ROLLBACK se `fn` lançar. Transações aninhadas viram
   * SAVEPOINTs (como no better-sqlite3).
   */
  transaction<T>(fn: () => T): () => T
  close(): void
}
