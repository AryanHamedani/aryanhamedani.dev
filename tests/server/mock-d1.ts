import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const INIT_SQL_PATH = resolve(process.cwd(), 'migrations/0001_init.sql');

class SqlitePreparedStatement {
  private readonly db: DatabaseSync;
  private readonly sql: string;
  private params: unknown[] = [];

  constructor(db: DatabaseSync, sql: string) {
    this.db = db;
    this.sql = sql;
  }

  bind(...values: unknown[]): D1PreparedStatement {
    this.params = values;
    return this as unknown as D1PreparedStatement;
  }

  async first<T = Record<string, unknown>>(colName?: string): Promise<T | null> {
    const stmt = this.db.prepare(this.sql);
    const row = stmt.get(...(this.params as never[])) as Record<string, unknown> | undefined;
    if (!row) return null;
    if (colName) {
      return (row[colName] as T) ?? null;
    }
    return { ...row } as T;
  }

  async all<T = Record<string, unknown>>(): Promise<D1Result<T>> {
    const stmt = this.db.prepare(this.sql);
    const rows = stmt.all(...(this.params as never[])) as Record<string, unknown>[];
    return {
      success: true,
      results: rows.map((r) => ({ ...r })) as T[],
      meta: {
        duration: 0,
        size_after: 0,
        rows_read: rows.length,
        rows_written: 0,
        last_row_id: 0,
        changed_db: false,
        changes: 0,
      },
    };
  }

  async run<T = Record<string, unknown>>(): Promise<D1Result<T>> {
    const stmt = this.db.prepare(this.sql);
    const info = stmt.run(...(this.params as never[]));
    return {
      success: true,
      results: [] as T[],
      meta: {
        duration: 0,
        size_after: 0,
        rows_read: 0,
        rows_written: Number(info.changes ?? 0),
        last_row_id: Number(info.lastInsertRowid ?? 0),
        changed_db: Number(info.changes ?? 0) > 0,
        changes: Number(info.changes ?? 0),
      },
    };
  }

  async raw<T = unknown[]>(): Promise<T[]> {
    const { results } = await this.all<Record<string, unknown>>();
    return results.map((row) => Object.values(row)) as T[];
  }
}

export function createMockD1(options: { applyMigrations?: boolean } = {}): {
  db: D1Database;
  close: () => void;
} {
  const sqlite = new DatabaseSync(':memory:');
  if (options.applyMigrations !== false) {
    const migrationSql = readFileSync(INIT_SQL_PATH, 'utf8');
    sqlite.exec(migrationSql);
  }

  const db = {
    prepare(query: string): D1PreparedStatement {
      return new SqlitePreparedStatement(sqlite, query) as unknown as D1PreparedStatement;
    },
    async batch<T = unknown>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]> {
      const results: D1Result<T>[] = [];
      for (const stmt of statements) {
        results.push(await stmt.run<T>());
      }
      return results;
    },
    async exec(query: string): Promise<D1ExecResult> {
      sqlite.exec(query);
      return { count: 1, duration: 0 };
    },
    async dump(): Promise<ArrayBuffer> {
      return new ArrayBuffer(0);
    },
  } as unknown as D1Database;

  return {
    db,
    close: () => sqlite.close(),
  };
}

export function createMockKV(): KVNamespace {
  const store = new Map<string, { value: string; expiresAt: number | null }>();

  const kv = {
    async get(key: string, type?: string): Promise<unknown> {
      const entry = store.get(key);
      if (!entry) return null;
      if (entry.expiresAt !== null && Date.now() > entry.expiresAt) {
        store.delete(key);
        return null;
      }
      if (type === 'json') {
        return JSON.parse(entry.value);
      }
      return entry.value;
    },
    async put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void> {
      const expiresAt = options?.expirationTtl
        ? Date.now() + options.expirationTtl * 1000
        : null;
      store.set(key, { value, expiresAt });
    },
    async delete(key: string): Promise<void> {
      store.delete(key);
    },
  };

  return kv as unknown as KVNamespace;
}
