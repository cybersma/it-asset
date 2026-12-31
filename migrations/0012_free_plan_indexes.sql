-- Cloudflare D1 Free Plan index optimizations for IT Asset:
-- 1. Drop redundant duplicate index on auth_sessions.token (column is already UNIQUE).
-- 2. Add index on laptops(workspace_id, rental_contract_id) for rental contract queries.
-- 3. Add index on auth_sessions(expires_at) for bounded expired-session cleanup.

DROP INDEX IF EXISTS idx_auth_sessions_token;
CREATE INDEX IF NOT EXISTS idx_laptops_workspace_contract
  ON laptops (workspace_id, rental_contract_id);
CREATE INDEX IF NOT EXISTS idx_auth_sessions_expires_at
  ON auth_sessions (expires_at);
