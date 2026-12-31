CREATE TABLE IF NOT EXISTS workspace_backups (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL DEFAULT 'legacy',
  name TEXT NOT NULL,
  schema_version INTEGER NOT NULL,
  checksum TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  payload_json TEXT NOT NULL,
  created_by TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (workspace_id, name)
);

CREATE TABLE IF NOT EXISTS backup_audit_logs (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL DEFAULT 'legacy',
  backup_file TEXT,
  status TEXT NOT NULL,
  triggered_by TEXT NOT NULL DEFAULT 'manual',
  size_bytes INTEGER,
  error_message TEXT,
  started_at TEXT NOT NULL,
  completed_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_workspace_backups_workspace_created
  ON workspace_backups(workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_backup_audit_workspace_started
  ON backup_audit_logs(workspace_id, started_at DESC);

UPDATE app_meta SET value = '14' WHERE key = 'schema_version';
