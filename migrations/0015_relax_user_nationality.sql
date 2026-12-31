-- Relax users.nationality from hardcoded ('VN', 'KR', 'IN') to any international
-- country code or name up to 64 characters for multi-company SaaS onboarding.
-- Temporarily detach assigned_user_id links so DROP TABLE users works safely
-- under strict ON DELETE RESTRICT foreign keys in both SQLite and Cloudflare D1.

CREATE TABLE _tmp_0015_user_links (
  asset_table TEXT NOT NULL,
  asset_id TEXT NOT NULL,
  assigned_user_id TEXT NOT NULL
);

INSERT INTO _tmp_0015_user_links (asset_table, asset_id, assigned_user_id)
SELECT 'laptops', id, assigned_user_id FROM laptops WHERE assigned_user_id IS NOT NULL;
INSERT INTO _tmp_0015_user_links (asset_table, asset_id, assigned_user_id)
SELECT 'desktop_pcs', id, assigned_user_id FROM desktop_pcs WHERE assigned_user_id IS NOT NULL;
INSERT INTO _tmp_0015_user_links (asset_table, asset_id, assigned_user_id)
SELECT 'monitors', id, assigned_user_id FROM monitors WHERE assigned_user_id IS NOT NULL;
INSERT INTO _tmp_0015_user_links (asset_table, asset_id, assigned_user_id)
SELECT 'desk_phones', id, assigned_user_id FROM desk_phones WHERE assigned_user_id IS NOT NULL;

UPDATE laptops SET assigned_user_id = NULL WHERE assigned_user_id IS NOT NULL;
UPDATE desktop_pcs SET assigned_user_id = NULL WHERE assigned_user_id IS NOT NULL;
UPDATE monitors SET assigned_user_id = NULL WHERE assigned_user_id IS NOT NULL;
UPDATE desk_phones SET assigned_user_id = NULL WHERE assigned_user_id IS NOT NULL;

CREATE TABLE users_new (
  id TEXT PRIMARY KEY NOT NULL,
  employee_id TEXT NOT NULL UNIQUE,
  username TEXT,
  full_name TEXT,
  email TEXT,
  phone TEXT,
  job_title TEXT,
  department TEXT,
  nationality TEXT CHECK (nationality IS NULL OR length(nationality) <= 64),
  start_date TEXT,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE', 'ON_LEAVE')),
  notes TEXT,
  company_id TEXT REFERENCES companies(id) ON DELETE RESTRICT,
  site_id TEXT REFERENCES sites(id) ON DELETE RESTRICT,
  department_id TEXT REFERENCES departments(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  workspace_id TEXT NOT NULL DEFAULT 'legacy'
);

INSERT INTO users_new (
  id, employee_id, username, full_name, email, phone, job_title, department,
  nationality, start_date, status, notes, company_id, site_id, department_id,
  created_at, updated_at, workspace_id
)
SELECT
  id, employee_id, username, full_name, email, phone, job_title, department,
  nationality, start_date, status, notes, company_id, site_id, department_id,
  created_at, updated_at, workspace_id
FROM users;

DROP TABLE users;
ALTER TABLE users_new RENAME TO users;

CREATE INDEX IF NOT EXISTS idx_inventory_users_company ON users(company_id);
CREATE INDEX IF NOT EXISTS idx_inventory_users_site ON users(site_id);
CREATE INDEX IF NOT EXISTS idx_inventory_users_department ON users(department_id);
CREATE INDEX IF NOT EXISTS idx_users_workspace ON users(workspace_id);

UPDATE laptops
SET assigned_user_id = (
  SELECT assigned_user_id FROM _tmp_0015_user_links
  WHERE asset_table = 'laptops' AND asset_id = laptops.id
)
WHERE id IN (SELECT asset_id FROM _tmp_0015_user_links WHERE asset_table = 'laptops');

UPDATE desktop_pcs
SET assigned_user_id = (
  SELECT assigned_user_id FROM _tmp_0015_user_links
  WHERE asset_table = 'desktop_pcs' AND asset_id = desktop_pcs.id
)
WHERE id IN (SELECT asset_id FROM _tmp_0015_user_links WHERE asset_table = 'desktop_pcs');

UPDATE monitors
SET assigned_user_id = (
  SELECT assigned_user_id FROM _tmp_0015_user_links
  WHERE asset_table = 'monitors' AND asset_id = monitors.id
)
WHERE id IN (SELECT asset_id FROM _tmp_0015_user_links WHERE asset_table = 'monitors');

UPDATE desk_phones
SET assigned_user_id = (
  SELECT assigned_user_id FROM _tmp_0015_user_links
  WHERE asset_table = 'desk_phones' AND asset_id = desk_phones.id
)
WHERE id IN (SELECT asset_id FROM _tmp_0015_user_links WHERE asset_table = 'desk_phones');

DROP TABLE _tmp_0015_user_links;
