import type {
  D1DatabaseBinding,
  SqlDatabase,
  SqlRunResult,
  SqlStatement,
  SqlValue
} from './sql-database.js';

export type D1MetricsListener = (metrics: { d1ReadRows: number; d1WriteRows: number }) => void;

export class D1SqlDatabase implements SqlDatabase {
  private metricsListener: D1MetricsListener | null = null;

  constructor(private readonly database: D1DatabaseBinding) {}

  setMetricsListener(listener: D1MetricsListener | null): void {
    this.metricsListener = listener;
  }

  private emitMetrics(d1ReadRows: number, d1WriteRows: number): void {
    if (this.metricsListener && (d1ReadRows > 0 || d1WriteRows > 0)) {
      this.metricsListener({ d1ReadRows, d1WriteRows });
    }
  }

  async first<T>(sql: string, values: readonly SqlValue[] = []): Promise<T | null> {
    const result = await this.database.prepare(sql).bind(...values).first<T>();
    this.emitMetrics(1, 0);
    return result;
  }

  async all<T>(sql: string, values: readonly SqlValue[] = []): Promise<T[]> {
    const result = await this.database.prepare(sql).bind(...values).all<T>();
    this.emitMetrics(result.meta?.rows_read ?? result.results.length, result.meta?.rows_written ?? 0);
    return result.results;
  }

  async run(sql: string, values: readonly SqlValue[] = []): Promise<SqlRunResult> {
    const result = await this.database.prepare(sql).bind(...values).run();
    this.emitMetrics(result.meta?.rows_read ?? 0, result.meta?.rows_written ?? result.meta?.changes ?? 0);
    return {
      changes: result.meta?.changes ?? 0,
      lastInsertRowid: result.meta?.last_row_id ?? null
    };
  }

  async batch(statements: readonly SqlStatement[]): Promise<SqlRunResult[]> {
    const results = await this.database.batch(statements.map(({ sql, values = [] }) =>
      this.database.prepare(sql).bind(...values)
    ));
    let totalRead = 0;
    let totalWritten = 0;
    for (const result of results) {
      totalRead += result.meta?.rows_read ?? 0;
      totalWritten += result.meta?.rows_written ?? result.meta?.changes ?? 0;
    }
    this.emitMetrics(totalRead, totalWritten);
    return results.map(result => ({
      changes: result.meta?.changes ?? 0,
      lastInsertRowid: result.meta?.last_row_id ?? null
    }));
  }
}
