import assert from 'node:assert/strict';
import { test } from 'node:test';
import Database from 'better-sqlite3';
import { createPortableApp } from './portable-app.ts';
import { D1SqlDatabase } from './d1-database.ts';
import { LocalSqliteDatabase } from './sqlite-database.ts';
import { applyLocalSqliteMigrations } from './local-sqlite-migrations.ts';
import path from 'node:path';

function createSchema(database) {
  database.exec(`
    CREATE TABLE app_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    INSERT INTO app_meta (key, value) VALUES ('schema_version', '1');
  `);
}

test('portable health route uses the local SQLite adapter', async () => {
  const sqlite = new Database(':memory:');
  createSchema(sqlite);

  try {
    const app = createPortableApp(() => new LocalSqliteDatabase(sqlite));
    const response = await app.request('/api/health');

    assert.equal(response.status, 200);
    assert.equal((await response.json()).status, 'ok');
  } finally {
    sqlite.close();
  }
});

test('local SQLite adapter batches statements atomically', async () => {
  const sqlite = new Database(':memory:');
  sqlite.exec('CREATE TABLE sample (value TEXT UNIQUE NOT NULL)');
  const database = new LocalSqliteDatabase(sqlite);

  try {
    await assert.rejects(database.batch([
      { sql: 'INSERT INTO sample (value) VALUES (?)', values: ['duplicate'] },
      { sql: 'INSERT INTO sample (value) VALUES (?)', values: ['duplicate'] }
    ]));
    assert.deepEqual(await database.all('SELECT value FROM sample'), []);
  } finally {
    sqlite.close();
  }
});

test('portable health route uses the D1 adapter', async () => {
  const statements = [];
  const binding = {
    prepare(sql) {
      return {
        bind(...values) {
          statements.push({ sql, values });
          return this;
        },
        async first() {
          return { value: '1' };
        },
        async all() {
          return { results: [] };
        },
        async run() {
          return { meta: { changes: 0 } };
        }
      };
    },
    async batch() {
      return [];
    }
  };
  const app = createPortableApp(() => new D1SqlDatabase(binding));
  const response = await app.request('/api/health');

  assert.equal(response.status, 200);
  assert.equal((await response.json()).status, 'ok');
  assert.equal(statements[0].sql, "SELECT value FROM app_meta WHERE key = 'schema_version'");
});

test('applyLocalSqliteMigrations applies all migrations cleanly and is idempotent', async () => {
  const sqlite = new Database(':memory:');
  const migrationsDir = path.resolve(process.cwd(), 'migrations');

  try {
    const first = applyLocalSqliteMigrations(sqlite, migrationsDir);
    assert.ok(first.applied.length >= 20);
    assert.equal(first.skipped, 0);

    const second = applyLocalSqliteMigrations(sqlite, migrationsDir);
    assert.equal(second.applied.length, 0);
    assert.equal(second.skipped, first.applied.length);

    const app = createPortableApp(() => new LocalSqliteDatabase(sqlite), { AUTH_MODE: 'local', STORAGE_MODE: 'sqlite' });
    const modeRes = await app.request('/api/auth/mode');
    assert.equal(modeRes.status, 200);
    assert.deepEqual(await modeRes.json(), { mode: 'local' });
  } finally {
    sqlite.close();
  }
});
