export type SqlValue = string | number | bigint | Buffer | null;

export interface SqlStatement {
  sql: string;
  values?: readonly SqlValue[];
}

export interface SqlRunResult {
  changes: number;
  lastInsertRowid: number | bigint | null;
}

export interface D1BatchResult {
  meta?: {
    changes?: number;
    last_row_id?: number | bigint;
    rows_read?: number;
    rows_written?: number;
  };
}

export interface SqlDatabase {
  first<T>(sql: string, values?: readonly SqlValue[]): Promise<T | null>;
  all<T>(sql: string, values?: readonly SqlValue[]): Promise<T[]>;
  run(sql: string, values?: readonly SqlValue[]): Promise<SqlRunResult>;
  batch(statements: readonly SqlStatement[]): Promise<SqlRunResult[]>;
}

export interface D1PreparedStatement {
  bind(...values: SqlValue[]): D1PreparedStatement;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<{
    results: T[];
    meta?: {
      rows_read?: number;
      rows_written?: number;
    };
  }>;
  run(): Promise<{
    meta?: {
      changes?: number;
      last_row_id?: number | bigint;
      rows_read?: number;
      rows_written?: number;
    };
  }>;
}

export interface D1DatabaseBinding {
  prepare(sql: string): D1PreparedStatement;
  batch(statements: D1PreparedStatement[]): Promise<D1BatchResult[]>;
}

export interface PortableBindings {
  DB?: D1DatabaseBinding;
  STORAGE_MODE?: 'd1' | 'sqlite';
  AUTH_MODE?: 'sso' | 'local';
  PORTABLE_INITIAL_ADMIN_USERNAME?: string;
  PORTABLE_INITIAL_ADMIN_PASSWORD?: string;
  EXTERNAL_API_KEY?: string;
  CREDENTIALS_ENCRYPTION_KEY?: string;
  MAIL_CREDENTIALS_KEY?: string;
  PORTAL_SERVICE_TOKEN?: string;
  PLATFORM_SSO_START_URL?: string;
  PLATFORM_SSO_VERIFY_URL?: string;
  PLATFORM_SSO_SERVICE_TOKEN?: string;
  PLATFORM_USAGE_INGEST_URL?: string;
  PORTAL_USAGE_INGEST_TOKEN?: string;
  BYOC_MODE?: string;
  BYOC_WORKSPACE_ID?: string;
  QUOTA_MAX_ASSETS?: string;
  QUOTA_MAX_USERS?: string;
  QUOTA_MAX_LICENSES?: string;
  QUOTA_MAX_TICKETS?: string;
  QUOTA_MAX_IMPORT_ROWS?: string;
}
