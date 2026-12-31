CREATE TABLE IF NOT EXISTS it_tickets (
  id TEXT PRIMARY KEY NOT NULL,
  ticket_code TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  description TEXT,
  category TEXT NOT NULL DEFAULT 'OTHER',
  priority TEXT NOT NULL DEFAULT 'MEDIUM',
  status TEXT NOT NULL DEFAULT 'DRAFT',
  created_by TEXT,
  assigned_to TEXT,
  related_user_id TEXT,
  company_id TEXT REFERENCES companies(id) ON DELETE SET NULL,
  last_working_date TEXT,
  due_date TEXT,
  scheduled_at TEXT,
  started_at TEXT,
  completed_at TEXT,
  archived_at TEXT,
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS it_ticket_tasks (
  id TEXT PRIMARY KEY NOT NULL,
  ticket_id TEXT NOT NULL REFERENCES it_tickets(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  task_type TEXT NOT NULL DEFAULT 'MANUAL',
  status TEXT NOT NULL DEFAULT 'PENDING',
  action TEXT,
  params TEXT,
  result TEXT,
  scheduled_at TEXT,
  executed_at TEXT,
  executed_by TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS it_ticket_audit (
  id TEXT PRIMARY KEY NOT NULL,
  ticket_id TEXT NOT NULL REFERENCES it_tickets(id) ON DELETE CASCADE,
  timestamp TEXT NOT NULL,
  action TEXT NOT NULL,
  performed_by TEXT,
  details TEXT
);

CREATE TABLE IF NOT EXISTS it_ticket_archive (
  id TEXT PRIMARY KEY NOT NULL,
  ticket_id TEXT NOT NULL UNIQUE,
  snapshot_data TEXT NOT NULL,
  archive_reason TEXT,
  archived_at TEXT NOT NULL,
  archived_by TEXT NOT NULL DEFAULT 'SysAdmin'
);

CREATE INDEX IF NOT EXISTS idx_tickets_status ON it_tickets(status);
CREATE INDEX IF NOT EXISTS idx_tickets_category ON it_tickets(category);
CREATE INDEX IF NOT EXISTS idx_tickets_priority ON it_tickets(priority);
CREATE INDEX IF NOT EXISTS idx_tickets_assigned ON it_tickets(assigned_to);
CREATE INDEX IF NOT EXISTS idx_tickets_company ON it_tickets(company_id);
CREATE INDEX IF NOT EXISTS idx_tickets_created_at ON it_tickets(created_at);
CREATE INDEX IF NOT EXISTS idx_ticket_tasks_ticket ON it_ticket_tasks(ticket_id);
CREATE INDEX IF NOT EXISTS idx_ticket_tasks_status ON it_ticket_tasks(status);
CREATE INDEX IF NOT EXISTS idx_ticket_tasks_scheduled ON it_ticket_tasks(scheduled_at);
CREATE INDEX IF NOT EXISTS idx_ticket_audit_ticket ON it_ticket_audit(ticket_id);
CREATE INDEX IF NOT EXISTS idx_ticket_audit_time ON it_ticket_audit(timestamp);
CREATE INDEX IF NOT EXISTS idx_ticket_archive_time ON it_ticket_archive(archived_at);

UPDATE app_meta SET value = '6' WHERE key = 'schema_version';
