CREATE TABLE IF NOT EXISTS admin_accounts (
  id TEXT PRIMARY KEY NOT NULL,
  company_id TEXT REFERENCES companies(id) ON DELETE SET NULL,
  username TEXT NOT NULL COLLATE NOCASE UNIQUE,
  full_name TEXT,
  email TEXT,
  phone TEXT,
  role TEXT NOT NULL DEFAULT 'user',
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  password_hash TEXT,
  must_change_password INTEGER NOT NULL DEFAULT 0 CHECK (must_change_password IN (0, 1)),
  last_login TEXT,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS auth_sessions (
  id TEXT PRIMARY KEY NOT NULL,
  token TEXT NOT NULL UNIQUE,
  account_id TEXT NOT NULL REFERENCES admin_accounts(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_auth_sessions_token ON auth_sessions(token);
CREATE INDEX IF NOT EXISTS idx_auth_sessions_account ON auth_sessions(account_id);

CREATE TABLE IF NOT EXISTS system_settings (
  id TEXT PRIMARY KEY NOT NULL,
  setting_key TEXT NOT NULL UNIQUE,
  setting_value TEXT,
  category TEXT NOT NULL DEFAULT 'GENERAL',
  label TEXT,
  description TEXT,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT OR IGNORE INTO system_settings
  (id, setting_key, setting_value, category, label, description)
VALUES
  ('portable-session-timeout', 'session_timeout_minutes', '60', 'SECURITY',
   'Session timeout', 'Inactive session timeout in minutes'),
  ('portable-password-min-length', 'password_min_length', '8', 'SECURITY',
   'Minimum password length', 'Minimum account password length');

UPDATE app_meta SET value = '3' WHERE key = 'schema_version';
