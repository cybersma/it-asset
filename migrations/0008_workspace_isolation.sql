-- Every product record is owned by one CyberSMA workspace.
-- Existing rows are temporarily assigned to legacy and are remapped by the
-- deployment migration for the original workspace before multi-tenant access.
ALTER TABLE companies ADD COLUMN workspace_id TEXT NOT NULL DEFAULT 'legacy';
ALTER TABLE sites ADD COLUMN workspace_id TEXT NOT NULL DEFAULT 'legacy';
ALTER TABLE departments ADD COLUMN workspace_id TEXT NOT NULL DEFAULT 'legacy';
ALTER TABLE admin_accounts ADD COLUMN workspace_id TEXT NOT NULL DEFAULT 'legacy';
ALTER TABLE system_settings ADD COLUMN workspace_id TEXT NOT NULL DEFAULT 'legacy';
ALTER TABLE users ADD COLUMN workspace_id TEXT NOT NULL DEFAULT 'legacy';
ALTER TABLE laptops ADD COLUMN workspace_id TEXT NOT NULL DEFAULT 'legacy';
ALTER TABLE desktop_pcs ADD COLUMN workspace_id TEXT NOT NULL DEFAULT 'legacy';
ALTER TABLE monitors ADD COLUMN workspace_id TEXT NOT NULL DEFAULT 'legacy';
ALTER TABLE desk_phones ADD COLUMN workspace_id TEXT NOT NULL DEFAULT 'legacy';
ALTER TABLE monitor_id_sequences ADD COLUMN workspace_id TEXT NOT NULL DEFAULT 'legacy';
ALTER TABLE desk_phone_id_sequences ADD COLUMN workspace_id TEXT NOT NULL DEFAULT 'legacy';
ALTER TABLE it_tickets ADD COLUMN workspace_id TEXT NOT NULL DEFAULT 'legacy';
ALTER TABLE it_ticket_tasks ADD COLUMN workspace_id TEXT NOT NULL DEFAULT 'legacy';
ALTER TABLE it_ticket_audit ADD COLUMN workspace_id TEXT NOT NULL DEFAULT 'legacy';
ALTER TABLE it_ticket_archive ADD COLUMN workspace_id TEXT NOT NULL DEFAULT 'legacy';

CREATE INDEX IF NOT EXISTS idx_companies_workspace ON companies(workspace_id);
CREATE INDEX IF NOT EXISTS idx_sites_workspace ON sites(workspace_id);
CREATE INDEX IF NOT EXISTS idx_departments_workspace ON departments(workspace_id);
CREATE INDEX IF NOT EXISTS idx_admin_accounts_workspace ON admin_accounts(workspace_id);
CREATE INDEX IF NOT EXISTS idx_system_settings_workspace ON system_settings(workspace_id);
CREATE INDEX IF NOT EXISTS idx_users_workspace ON users(workspace_id);
CREATE INDEX IF NOT EXISTS idx_laptops_workspace ON laptops(workspace_id);
CREATE INDEX IF NOT EXISTS idx_desktop_pcs_workspace ON desktop_pcs(workspace_id);
CREATE INDEX IF NOT EXISTS idx_monitors_workspace ON monitors(workspace_id);
CREATE INDEX IF NOT EXISTS idx_desk_phones_workspace ON desk_phones(workspace_id);
CREATE INDEX IF NOT EXISTS idx_tickets_workspace ON it_tickets(workspace_id);
CREATE INDEX IF NOT EXISTS idx_ticket_tasks_workspace ON it_ticket_tasks(workspace_id);
CREATE INDEX IF NOT EXISTS idx_ticket_audit_workspace ON it_ticket_audit(workspace_id);
CREATE INDEX IF NOT EXISTS idx_ticket_archive_workspace ON it_ticket_archive(workspace_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_monitor_sequences_workspace_prefix ON monitor_id_sequences(workspace_id, prefix);
CREATE UNIQUE INDEX IF NOT EXISTS uq_desk_phone_sequences_workspace_prefix ON desk_phone_id_sequences(workspace_id, prefix);

UPDATE app_meta SET value = '8' WHERE key = 'schema_version';
