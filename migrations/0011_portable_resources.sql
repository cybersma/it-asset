CREATE TABLE IF NOT EXISTS network_devices (
  id TEXT PRIMARY KEY NOT NULL,
  device_code TEXT NOT NULL,
  device_name TEXT NOT NULL,
  device_type TEXT NOT NULL,
  brand_name TEXT,
  model TEXT,
  serial_number TEXT,
  ip_address TEXT,
  mac_address TEXT,
  location TEXT,
  purchase_date TEXT,
  warranty_until TEXT,
  price REAL NOT NULL DEFAULT 0 CHECK (price >= 0),
  vendor_name TEXT,
  status TEXT NOT NULL DEFAULT 'IN_USE',
  management_url TEXT,
  notes TEXT,
  company_id TEXT REFERENCES companies(id) ON DELETE RESTRICT,
  site_id TEXT REFERENCES sites(id) ON DELETE RESTRICT,
  workspace_id TEXT NOT NULL DEFAULT 'legacy',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (workspace_id, device_code)
);

CREATE TABLE IF NOT EXISTS software_licenses (
  id TEXT PRIMARY KEY NOT NULL,
  software_name TEXT NOT NULL,
  service_type TEXT,
  pricing_model TEXT,
  service_description TEXT,
  unit_price REAL CHECK (unit_price IS NULL OR unit_price >= 0),
  quantity REAL CHECK (quantity IS NULL OR quantity >= 0),
  contract_number TEXT,
  license_type TEXT NOT NULL DEFAULT 'SUBSCRIPTION',
  billing_cycle TEXT NOT NULL DEFAULT 'ANNUAL',
  seats_total REAL NOT NULL DEFAULT 1 CHECK (seats_total >= 0),
  seats_used REAL NOT NULL DEFAULT 0 CHECK (seats_used >= 0),
  purchase_date TEXT,
  expiration_date TEXT,
  price REAL NOT NULL DEFAULT 0 CHECK (price >= 0),
  vendor_name TEXT,
  assigned_to TEXT,
  license_key TEXT,
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  notes TEXT,
  company_id TEXT REFERENCES companies(id) ON DELETE RESTRICT,
  site_id TEXT REFERENCES sites(id) ON DELETE RESTRICT,
  workspace_id TEXT NOT NULL DEFAULT 'legacy',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (workspace_id, software_name)
);

CREATE TABLE IF NOT EXISTS third_party_vendors (
  id TEXT PRIMARY KEY NOT NULL,
  vendor_code TEXT NOT NULL,
  name TEXT NOT NULL,
  vendor_type TEXT NOT NULL,
  contact_person TEXT,
  phone TEXT,
  email TEXT,
  address TEXT,
  tax_id TEXT,
  contract_number TEXT,
  services_provided TEXT,
  support_hotline TEXT,
  sla TEXT,
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  notes TEXT,
  company_id TEXT REFERENCES companies(id) ON DELETE RESTRICT,
  workspace_id TEXT NOT NULL DEFAULT 'legacy',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (workspace_id, vendor_code)
);

CREATE TABLE IF NOT EXISTS password_credentials (
  id TEXT PRIMARY KEY NOT NULL,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  target_url TEXT,
  username TEXT NOT NULL,
  password TEXT NOT NULL,
  port TEXT,
  associated_device TEXT,
  security_level TEXT NOT NULL DEFAULT 'CONFIDENTIAL',
  expires_at TEXT,
  notes TEXT,
  company_id TEXT REFERENCES companies(id) ON DELETE RESTRICT,
  site_id TEXT REFERENCES sites(id) ON DELETE RESTRICT,
  workspace_id TEXT NOT NULL DEFAULT 'legacy',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (workspace_id, title)
);

CREATE TABLE IF NOT EXISTS it_asset_archive (
  id TEXT PRIMARY KEY NOT NULL,
  source_table TEXT NOT NULL,
  source_record_id TEXT NOT NULL,
  asset_type TEXT NOT NULL,
  asset_code TEXT NOT NULL,
  snapshot_data TEXT NOT NULL,
  archive_reason TEXT,
  archived_at TEXT NOT NULL,
  archived_by TEXT NOT NULL,
  restored_at TEXT,
  restored_by TEXT,
  workspace_id TEXT NOT NULL DEFAULT 'legacy',
  UNIQUE (workspace_id, source_table, source_record_id)
);

CREATE INDEX IF NOT EXISTS idx_network_devices_workspace ON network_devices(workspace_id);
CREATE INDEX IF NOT EXISTS idx_software_licenses_workspace ON software_licenses(workspace_id);
CREATE INDEX IF NOT EXISTS idx_third_party_vendors_workspace ON third_party_vendors(workspace_id);
CREATE INDEX IF NOT EXISTS idx_password_credentials_workspace ON password_credentials(workspace_id);
CREATE INDEX IF NOT EXISTS idx_asset_archive_workspace_date ON it_asset_archive(workspace_id, archived_at);

UPDATE app_meta SET value = '11' WHERE key = 'schema_version';
