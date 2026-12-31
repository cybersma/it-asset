-- Change system_settings uniqueness from global setting_key to per-workspace (workspace_id, setting_key)
-- so each tenant workspace can independently persist organization toggles, AI keys, and preferences.

CREATE TABLE system_settings_new (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL DEFAULT 'legacy',
  setting_key TEXT NOT NULL,
  setting_value TEXT,
  category TEXT NOT NULL DEFAULT 'GENERAL',
  label TEXT,
  description TEXT,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(workspace_id, setting_key)
);

INSERT OR IGNORE INTO system_settings_new (
  id, workspace_id, setting_key, setting_value, category, label, description, updated_at
)
SELECT
  id, workspace_id, setting_key, setting_value, category, label, description, updated_at
FROM system_settings;

DROP TABLE system_settings;
ALTER TABLE system_settings_new RENAME TO system_settings;

CREATE INDEX IF NOT EXISTS idx_system_settings_workspace ON system_settings(workspace_id);
