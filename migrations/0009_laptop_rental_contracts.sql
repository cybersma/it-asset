CREATE TABLE IF NOT EXISTS laptop_rental_contracts (
  id TEXT PRIMARY KEY NOT NULL,
  contract_no TEXT NOT NULL,
  monthly_rental_cost REAL NOT NULL CHECK (monthly_rental_cost > 0),
  rental_start_date TEXT NOT NULL,
  rental_end_date TEXT NOT NULL,
  workspace_id TEXT NOT NULL DEFAULT 'legacy',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (workspace_id, contract_no)
);

CREATE TABLE IF NOT EXISTS laptop_rental_contract_model_rates (
  id TEXT PRIMARY KEY NOT NULL,
  contract_id TEXT NOT NULL REFERENCES laptop_rental_contracts(id) ON DELETE CASCADE,
  model_name TEXT NOT NULL,
  monthly_rental_cost REAL NOT NULL CHECK (monthly_rental_cost > 0),
  workspace_id TEXT NOT NULL DEFAULT 'legacy',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (workspace_id, contract_id, model_name COLLATE NOCASE)
);

CREATE INDEX IF NOT EXISTS idx_laptop_rental_contracts_workspace
  ON laptop_rental_contracts(workspace_id);
CREATE INDEX IF NOT EXISTS idx_laptop_rental_model_rates_contract
  ON laptop_rental_contract_model_rates(workspace_id, contract_id);

UPDATE app_meta SET value = '9' WHERE key = 'schema_version';
