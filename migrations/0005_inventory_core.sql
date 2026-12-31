CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY NOT NULL,
  employee_id TEXT NOT NULL UNIQUE,
  username TEXT,
  full_name TEXT,
  email TEXT,
  phone TEXT,
  job_title TEXT,
  department TEXT,
  nationality TEXT CHECK (nationality IS NULL OR nationality IN ('VN', 'KR', 'IN')),
  start_date TEXT,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE', 'ON_LEAVE')),
  notes TEXT,
  company_id TEXT REFERENCES companies(id) ON DELETE RESTRICT,
  site_id TEXT REFERENCES sites(id) ON DELETE RESTRICT,
  department_id TEXT REFERENCES departments(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS laptops (
  id TEXT PRIMARY KEY NOT NULL,
  serial_number TEXT NOT NULL UNIQUE,
  contract_no TEXT,
  rental_contract_id TEXT,
  asset_type TEXT,
  ownership_type TEXT NOT NULL DEFAULT 'PURCHASED' CHECK (ownership_type IN ('PURCHASED', 'RENTED')),
  purchase_date TEXT,
  purchase_cost REAL CHECK (purchase_cost IS NULL OR purchase_cost >= 0),
  monthly_rental_cost REAL CHECK (monthly_rental_cost IS NULL OR monthly_rental_cost >= 0),
  rental_price_override INTEGER NOT NULL DEFAULT 0 CHECK (rental_price_override IN (0, 1)),
  rental_end_date TEXT,
  warranty_until TEXT,
  model TEXT,
  brand_name TEXT,
  cpu TEXT,
  storage TEXT,
  ram TEXT,
  mac_address TEXT,
  current_os TEXT,
  office_ver TEXT,
  ho_date TEXT,
  return_date TEXT,
  employee_name TEXT,
  department TEXT,
  status TEXT NOT NULL DEFAULT 'IN_STOCK' CHECK (status IN ('IN_USE', 'IN_STOCK', 'MAINTENANCE', 'BROKEN', 'DISPOSED')),
  notes TEXT,
  company_id TEXT REFERENCES companies(id) ON DELETE RESTRICT,
  site_id TEXT REFERENCES sites(id) ON DELETE RESTRICT,
  department_id TEXT REFERENCES departments(id) ON DELETE RESTRICT,
  assigned_user_id TEXT REFERENCES users(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS desktop_pcs (
  id TEXT PRIMARY KEY NOT NULL,
  pc_number TEXT NOT NULL UNIQUE,
  asset_type TEXT,
  purchase_date TEXT,
  warranty_until TEXT,
  mainboard TEXT,
  cpu TEXT,
  storage TEXT,
  ram TEXT,
  mac_address TEXT,
  current_os TEXT,
  office_ver TEXT,
  ho_date TEXT,
  return_date TEXT,
  employee_name TEXT,
  shared_name TEXT,
  department TEXT,
  status TEXT NOT NULL DEFAULT 'IN_STOCK' CHECK (status IN ('IN_USE', 'IN_STOCK', 'MAINTENANCE', 'BROKEN', 'DISPOSED')),
  notes TEXT,
  company_id TEXT REFERENCES companies(id) ON DELETE RESTRICT,
  site_id TEXT REFERENCES sites(id) ON DELETE RESTRICT,
  department_id TEXT REFERENCES departments(id) ON DELETE RESTRICT,
  assigned_user_id TEXT REFERENCES users(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS monitors (
  id TEXT PRIMARY KEY NOT NULL,
  monitor_number TEXT NOT NULL UNIQUE,
  serial_number TEXT,
  asset_type TEXT,
  purchase_date TEXT,
  warranty_until TEXT,
  model TEXT,
  brand_name TEXT,
  size TEXT,
  resolution TEXT,
  status TEXT NOT NULL DEFAULT 'IN_STOCK' CHECK (status IN ('IN_USE', 'IN_STOCK', 'MAINTENANCE', 'BROKEN', 'DISPOSED')),
  employee_name TEXT,
  shared_name TEXT,
  department TEXT,
  department_managed INTEGER NOT NULL DEFAULT 0 CHECK (department_managed IN (0, 1)),
  notes TEXT,
  company_id TEXT REFERENCES companies(id) ON DELETE RESTRICT,
  site_id TEXT REFERENCES sites(id) ON DELETE RESTRICT,
  department_id TEXT REFERENCES departments(id) ON DELETE RESTRICT,
  assigned_user_id TEXT REFERENCES users(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS desk_phones (
  id TEXT PRIMARY KEY NOT NULL,
  device_code TEXT NOT NULL UNIQUE,
  model TEXT,
  purchase_date TEXT,
  warranty_until TEXT,
  mac_address TEXT,
  phone_number TEXT,
  employee_name TEXT,
  shared_name TEXT,
  department TEXT,
  department_managed INTEGER NOT NULL DEFAULT 0 CHECK (department_managed IN (0, 1)),
  status TEXT NOT NULL DEFAULT 'IN_STOCK' CHECK (status IN ('IN_USE', 'IN_STOCK', 'MAINTENANCE', 'BROKEN', 'DISPOSED')),
  notes TEXT,
  company_id TEXT REFERENCES companies(id) ON DELETE RESTRICT,
  site_id TEXT REFERENCES sites(id) ON DELETE RESTRICT,
  department_id TEXT REFERENCES departments(id) ON DELETE RESTRICT,
  assigned_user_id TEXT REFERENCES users(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS monitor_id_sequences (
  prefix TEXT PRIMARY KEY NOT NULL,
  last_number INTEGER NOT NULL CHECK (last_number >= 0)
);

CREATE TABLE IF NOT EXISTS desk_phone_id_sequences (
  prefix TEXT PRIMARY KEY NOT NULL,
  last_number INTEGER NOT NULL CHECK (last_number >= 0)
);

CREATE INDEX IF NOT EXISTS idx_inventory_users_company ON users(company_id);
CREATE INDEX IF NOT EXISTS idx_inventory_users_site ON users(site_id);
CREATE INDEX IF NOT EXISTS idx_inventory_users_department ON users(department_id);
CREATE INDEX IF NOT EXISTS idx_inventory_laptops_company ON laptops(company_id);
CREATE INDEX IF NOT EXISTS idx_inventory_laptops_assignment ON laptops(assigned_user_id);
CREATE INDEX IF NOT EXISTS idx_inventory_pcs_company ON desktop_pcs(company_id);
CREATE INDEX IF NOT EXISTS idx_inventory_pcs_assignment ON desktop_pcs(assigned_user_id);
CREATE INDEX IF NOT EXISTS idx_inventory_monitors_company ON monitors(company_id);
CREATE INDEX IF NOT EXISTS idx_inventory_monitors_assignment ON monitors(assigned_user_id);
CREATE INDEX IF NOT EXISTS idx_inventory_desk_phones_company ON desk_phones(company_id);
CREATE INDEX IF NOT EXISTS idx_inventory_desk_phones_assignment ON desk_phones(assigned_user_id);

UPDATE app_meta SET value = '5' WHERE key = 'schema_version';
