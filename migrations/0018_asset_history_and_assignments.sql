-- Migration 0018: Asset lifecycle events, change history, and license assignment history (workspace-scoped)

CREATE TABLE IF NOT EXISTS it_asset_lifecycle_events (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL DEFAULT 'legacy',
    asset_type TEXT NOT NULL,
    asset_id TEXT NOT NULL,
    event_type TEXT NOT NULL,
    from_status TEXT,
    to_status TEXT,
    details_json TEXT NOT NULL DEFAULT '{}',
    performed_by TEXT NOT NULL DEFAULT 'SysAdmin',
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_asset_lifecycle_ws_asset
    ON it_asset_lifecycle_events(workspace_id, asset_type, asset_id, created_at DESC);

CREATE TABLE IF NOT EXISTS asset_change_history (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL DEFAULT 'legacy',
    asset_type TEXT NOT NULL,
    asset_id TEXT NOT NULL,
    effective_date TEXT NOT NULL,
    changed_fields_json TEXT NOT NULL DEFAULT '[]',
    previous_values_json TEXT NOT NULL DEFAULT '{}',
    new_values_json TEXT NOT NULL DEFAULT '{}',
    source TEXT NOT NULL DEFAULT 'update',
    performed_by TEXT NOT NULL DEFAULT 'SysAdmin',
    recorded_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_asset_change_history_ws_asset
    ON asset_change_history(workspace_id, asset_type, asset_id, effective_date DESC, recorded_at DESC);

CREATE INDEX IF NOT EXISTS idx_asset_change_history_ws_type_date
    ON asset_change_history(workspace_id, asset_type, effective_date);

CREATE TABLE IF NOT EXISTS license_assignment_history (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL DEFAULT 'legacy',
    license_id TEXT NOT NULL,
    employee_id TEXT NOT NULL,
    action TEXT NOT NULL DEFAULT 'ASSIGNED',
    started_at TEXT NOT NULL,
    ended_at TEXT,
    department_id TEXT,
    department_name TEXT,
    company_id TEXT,
    site_id TEXT,
    source TEXT NOT NULL DEFAULT 'license_assignment',
    occurred_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_license_assign_hist_ws_lic
    ON license_assignment_history(workspace_id, license_id, started_at DESC, occurred_at DESC);

CREATE INDEX IF NOT EXISTS idx_license_assign_hist_ws_active
    ON license_assignment_history(workspace_id, action, started_at, ended_at);
