/**
 * Interface de acesso ao SQLite do núcleo (0.7.0, fundação do mobile).
 *
 * Os serviços do core são SÍNCRONOS e falam com o banco só por esta
 * superfície mínima — exatamente o que eles já usavam do better-sqlite3:
 * `prepare` (get/all/run), `exec`, `pragma`, `transaction` e `close`.
 *
 * - No desktop, quem implementa é o próprio better-sqlite3 (o objeto real
 *   satisfaz a interface estruturalmente; nada muda de comportamento).
 * - No mobile (Capacitor), quem implementa é um adaptador sobre o SQLite
 *   oficial compilado para WebAssembly (`@sqlite.org/sqlite-wasm`), que
 *   roda dentro do WebView de forma síncrona e tem FTS5 — o mesmo motor
 *   SQLite, o mesmo esquema, as mesmas migrações e os mesmos serviços.
 *
 * Por que não o plugin `@capacitor-community/sqlite`? Ele é assíncrono
 * (toda consulta devolve Promise). Adotá-lo exigiria reescrever todos os
 * serviços do core para async — risco alto para o desktop aprovado, sem
 * ganho de regra de negócio. Com o WASM síncrono, a regra de negócio é
 * literalmente o mesmo código nos dois lados; o que muda é só onde os
 * bytes do banco moram (arquivo no PC; arquivo do app no celular, gravado
 * a partir da serialização do banco em memória).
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
