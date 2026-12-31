import fs from 'node:fs';
import path from 'node:path';
import type Database from 'better-sqlite3';

export interface LocalMigrationResult {
  applied: string[];
  skipped: number;
}

export function applyLocalSqliteMigrations(
  db: Database.Database,
  migrationsDir: string,
): LocalMigrationResult {
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  db.exec(`
    CREATE TABLE IF NOT EXISTS it_asset_local_migrations (
      name TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL
    )
  `);

  const appliedRows = db
    .prepare('SELECT name FROM it_asset_local_migrations')
    .all() as Array<{ name: string }>;
  const appliedSet = new Set(appliedRows.map(row => row.name));

  const files = fs
    .readdirSync(migrationsDir)
    .filter(name => name.endsWith('.sql'))
    .sort((a, b) => a.localeCompare(b));

  const applied: string[] = [];
  let skipped = 0;

  for (const file of files) {
    if (appliedSet.has(file)) {
      skipped += 1;
      continue;
    }
    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    const runMigration = db.transaction(() => {
      db.exec(sql);
      db.prepare(
        'INSERT INTO it_asset_local_migrations (name, applied_at) VALUES (?, ?)',
      ).run(file, new Date().toISOString());
    });
    runMigration();
    applied.push(file);
  }

  return { applied, skipped };
}
