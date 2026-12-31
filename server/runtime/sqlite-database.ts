import type Database from 'better-sqlite3';
import type {
  SqlDatabase,
  SqlRunResult,
  SqlStatement,
  SqlValue
} from './sql-database.js';

export class LocalSqliteDatabase implements SqlDatabase {
  constructor(private readonly database: Database.Database) {}

  async first<T>(sql: string, values: readonly SqlValue[] = []): Promise<T | null> {
    return (this.database.prepare(sql).get(...values) as T | undefined) ?? null;
  }

  async all<T>(sql: string, values: readonly SqlValue[] = []): Promise<T[]> {
    return this.database.prepare(sql).all(...values) as T[];
  }

  async run(sql: string, values: readonly SqlValue[] = []): Promise<SqlRunResult> {
    const result = this.database.prepare(sql).run(...values);
    return {
      changes: result.changes,
      lastInsertRowid: result.lastInsertRowid
    };
  }

  async batch(statements: readonly SqlStatement[]): Promise<SqlRunResult[]> {
    return this.database.transaction(() => {
      const results: SqlRunResult[] = [];
      for (const { sql, values = [] } of statements) {
        const result = this.database.prepare(sql).run(...values);
        results.push({
          changes: result.changes,
          lastInsertRowid: result.lastInsertRowid
        });
      }
      return results;
    })();
  }
}
