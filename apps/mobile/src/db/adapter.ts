/**
 * Adaptador SQLite do mobile (0.7.0): implementa a interface
 * `SqliteDatabase` do núcleo sobre o SQLite oficial em WebAssembly
 * (`@sqlite.org/sqlite-wasm`), rodando síncrono dentro do WebView.
 *
 * É o mesmo motor SQLite do desktop (com FTS5, que o índice de busca
 * exige), então migrações, esquema e serviços do core rodam sem nenhuma
 * alteração. O banco vive em memória enquanto o app está aberto; a
 * persistência é serializar os bytes (`exportBytes`) e gravar no arquivo
 * do app — quem cuida disso é `atlasDb.ts`.
 */
import sqlite3InitModule from '@sqlite.org/sqlite-wasm'
import type { SqliteDatabase, SqliteRunResult, SqliteStatement } from '@atlas/core'

type Sqlite3 = Awaited<ReturnType<typeof sqlite3InitModule>>
type Oo1Db = InstanceType<Sqlite3['oo1']['DB']>

let sqlite3Promise: Promise<Sqlite3> | null = null

function loadSqlite3(): Promise<Sqlite3> {
  sqlite3Promise ??= sqlite3InitModule()
  return sqlite3Promise
}

/** Converte um parâmetro ligado para o que o SQLite aceita. */
function bindValue(value: unknown): string | number | bigint | Uint8Array | null {
  if (value === undefined || value === null) return null
  if (typeof value === 'boolean') return value ? 1 : 0
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'bigint') return value
  if (value instanceof Uint8Array) return value
  // Objeto/array aqui é bug de quem chamou (o better-sqlite3 também
  // recusa): os serviços sempre ligam escalares, JSON vai como texto.
  throw new TypeError(`Parâmetro SQL não suportado: ${typeof value}`)
}

export class WasmSqliteDatabase implements SqliteDatabase {
  private txDepth = 0

  private constructor(
    private readonly sqlite3: Sqlite3,
    private readonly db: Oo1Db,
  ) {}

  /**
   * Abre o banco: dos bytes guardados (desserializa) ou novo, vazio.
   * Bytes vazios/corrompidos lançam — quem chama decide o que mostrar,
   * sem apagar o arquivo guardado.
   */
  static async open(bytes?: Uint8Array | null): Promise<WasmSqliteDatabase> {
    const sqlite3 = await loadSqlite3()
    const db = new sqlite3.oo1.DB(':memory:')
    if (bytes && bytes.length > 0) {
      const capi = sqlite3.capi
      const pData = sqlite3.wasm.allocFromTypedArray(bytes)
      const rc = capi.sqlite3_deserialize(
        db.pointer!,
        'main',
        pData,
        bytes.length,
        bytes.length,
        capi.SQLITE_DESERIALIZE_FREEONCLOSE | capi.SQLITE_DESERIALIZE_RESIZEABLE,
      )
      if (rc !== 0) {
        db.close()
        throw new Error(`sqlite3_deserialize falhou (código ${rc})`)
      }
    }
    return new WasmSqliteDatabase(sqlite3, db)
  }

  /** Bytes atuais do banco inteiro, prontos para gravar no arquivo. */
  exportBytes(): Uint8Array {
    return this.sqlite3.capi.sqlite3_js_db_export(this.db.pointer!)
  }

  prepare(sql: string): SqliteStatement {
    const db = this.db
    const runStatement = (params: unknown[], mode: 'get' | 'all' | 'run'): unknown => {
      const stmt = db.prepare(sql)
      try {
        if (params.length > 0) stmt.bind(params.map(bindValue))
        if (mode === 'run') {
          while (stmt.step()) {
            // INSERT/UPDATE/DELETE não devolvem linhas; o laço só
            // garante que o comando roda até o fim.
          }
          const result: SqliteRunResult = {
            changes: db.changes(),
            lastInsertRowid: Number(db.selectValue('SELECT last_insert_rowid()') ?? 0),
          }
          return result
        }
        const names = stmt.getColumnNames()
        const rows: Record<string, unknown>[] = []
        while (stmt.step()) {
          const values = stmt.get([])
          const row: Record<string, unknown> = {}
          names.forEach((name, i) => {
            row[name] = values[i] ?? null
          })
          rows.push(row)
          if (mode === 'get') break
        }
        return mode === 'get' ? rows[0] : rows
      } finally {
        stmt.finalize()
      }
    }
    return {
      get: (...params: unknown[]) => runStatement(params, 'get'),
      all: (...params: unknown[]) => runStatement(params, 'all') as unknown[],
      run: (...params: unknown[]) => runStatement(params, 'run') as SqliteRunResult,
    }
  }

  exec(sql: string): void {
    this.db.exec(sql)
  }

  pragma(source: string, options?: { simple?: boolean }): unknown {
    const rows = this.db.exec({
      sql: `PRAGMA ${source}`,
      returnValue: 'resultRows',
      rowMode: 'object',
    }) as Record<string, unknown>[]
    if (options?.simple) {
      const first = rows[0]
      return first ? Object.values(first)[0] : undefined
    }
    return rows
  }

  transaction<T>(fn: () => T): () => T {
    return () => {
      const depth = this.txDepth
      // Aninhada vira SAVEPOINT, como no better-sqlite3: serviços chamam
      // serviços dentro da mesma transação (ex.: importar mundo reindexa).
      this.db.exec(depth === 0 ? 'BEGIN' : `SAVEPOINT atlas_tx_${depth}`)
      this.txDepth++
      try {
        const result = fn()
        this.db.exec(depth === 0 ? 'COMMIT' : `RELEASE atlas_tx_${depth}`)
        return result
      } catch (err) {
        try {
          this.db.exec(depth === 0 ? 'ROLLBACK' : `ROLLBACK TO atlas_tx_${depth}`)
          if (depth > 0) this.db.exec(`RELEASE atlas_tx_${depth}`)
        } catch {
          // Se o rollback também falhar, o erro original é o que importa.
        }
        throw err
      } finally {
        this.txDepth--
      }
    }
  }

  close(): void {
    this.db.close()
  }
}
