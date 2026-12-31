-- Portable D1/SQLite schema for Mailing Lists, Seat Maps, Audit Logs,
-- Notifications/Alerts, and AI Chat Sessions (strictly workspace_id isolated).

CREATE TABLE IF NOT EXISTS mailing_lists (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL DEFAULT 'legacy',
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  email_address TEXT NOT NULL,
  scope TEXT NOT NULL CHECK (scope IN ('COMPANY', 'DEPARTMENT')),
  department_id TEXT REFERENCES departments(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK ((scope = 'DEPARTMENT' AND department_id IS NOT NULL) OR (scope = 'COMPANY' AND department_id IS NULL))
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_mailing_lists_workspace_email
  ON mailing_lists (workspace_id, lower(email_address));
CREATE INDEX IF NOT EXISTS idx_mailing_lists_workspace_company
  ON mailing_lists (workspace_id, company_id);
CREATE INDEX IF NOT EXISTS idx_mailing_lists_workspace_department
  ON mailing_lists (workspace_id, department_id);

CREATE TABLE IF NOT EXISTS mailing_external_emails (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL DEFAULT 'legacy',
  email TEXT NOT NULL,
  display_name TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_mailing_external_emails_workspace_email
  ON mailing_external_emails (workspace_id, lower(email));

CREATE TABLE IF NOT EXISTS mailing_list_members (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL DEFAULT 'legacy',
  mailing_list_id TEXT NOT NULL REFERENCES mailing_lists(id) ON DELETE CASCADE,
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  external_email_id TEXT REFERENCES mailing_external_emails(id) ON DELETE CASCADE,
  added_at TEXT NOT NULL,
  CHECK ((user_id IS NOT NULL AND external_email_id IS NULL) OR (user_id IS NULL AND external_email_id IS NOT NULL))
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_mailing_list_user_member
  ON mailing_list_members (mailing_list_id, user_id)
  WHERE user_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_mailing_list_external_member
  ON mailing_list_members (mailing_list_id, external_email_id)
  WHERE external_email_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_mailing_list_members_workspace_list
  ON mailing_list_members (workspace_id, mailing_list_id);

CREATE TABLE IF NOT EXISTS seat_maps (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL DEFAULT 'legacy',
  company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  floor TEXT NOT NULL,
  rows INTEGER NOT NULL CHECK (rows BETWEEN 1 AND 50),
  columns INTEGER NOT NULL CHECK (columns BETWEEN 1 AND 50),
  seat_cells_json TEXT NOT NULL DEFAULT '[]',
  seat_spans_json TEXT NOT NULL DEFAULT '{}',
  map_labels_json TEXT NOT NULL DEFAULT '[]',
  assignments_json TEXT NOT NULL DEFAULT '{}',
  pc_assignments_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_seat_maps_workspace_company_floor
  ON seat_maps (workspace_id, company_id, lower(floor));
CREATE INDEX IF NOT EXISTS idx_seat_maps_workspace_company
  ON seat_maps (workspace_id, company_id);

CREATE TABLE IF NOT EXISTS it_audit_logs (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL DEFAULT 'legacy',
  timestamp TEXT NOT NULL,
  action TEXT NOT NULL,
  table_name TEXT NOT NULL,
  record_id TEXT,
  details TEXT NOT NULL DEFAULT '',
  performed_by TEXT NOT NULL DEFAULT 'SysAdmin'
);

CREATE INDEX IF NOT EXISTS idx_it_audit_logs_workspace_ts
  ON it_audit_logs (workspace_id, timestamp DESC);

CREATE TABLE IF NOT EXISTS it_notification_events (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL DEFAULT 'legacy',
  fingerprint TEXT NOT NULL,
  notification_type TEXT NOT NULL,
  payload_json TEXT NOT NULL DEFAULT '{}',
  delivered_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_notification_events_workspace_fp
  ON it_notification_events (workspace_id, fingerprint);
CREATE INDEX IF NOT EXISTS idx_notification_events_workspace_delivered
  ON it_notification_events (workspace_id, delivered_at DESC);

CREATE TABLE IF NOT EXISTS it_alert_events (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL DEFAULT 'legacy',
  fingerprint TEXT NOT NULL,
  category TEXT NOT NULL,
  alert_type TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'WARNING',
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  source TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'OPEN',
  payload_json TEXT NOT NULL DEFAULT '{}',
  detected_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  resolved_at TEXT
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_alert_events_workspace_fp
  ON it_alert_events (workspace_id, fingerprint);
CREATE INDEX IF NOT EXISTS idx_alert_events_workspace_status
  ON it_alert_events (workspace_id, status, last_seen_at DESC);

CREATE TABLE IF NOT EXISTS ai_chat_sessions (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL DEFAULT 'legacy',
  session_code TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT 'Cuộc trò chuyện mới',
  created_by TEXT NOT NULL DEFAULT 'SysAdmin',
  message_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_ai_chat_sessions_workspace_code
  ON ai_chat_sessions (workspace_id, session_code);
CREATE INDEX IF NOT EXISTS idx_ai_chat_sessions_workspace_updated
  ON ai_chat_sessions (workspace_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS ai_chat_messages (
  id TEXT PRIMARY KEY NOT NULL,
  workspace_id TEXT NOT NULL DEFAULT 'legacy',
  session_id TEXT NOT NULL REFERENCES ai_chat_sessions(id) ON DELETE CASCADE,
  role TEXT NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  tool_calls_json TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ai_chat_messages_workspace_session
  ON ai_chat_messages (workspace_id, session_id, created_at ASC);
