-- Migration 0019: Track Portal SSO role and local IT Asset permission override per workspace account

ALTER TABLE admin_accounts ADD COLUMN portal_role TEXT;
ALTER TABLE admin_accounts ADD COLUMN role_override INTEGER NOT NULL DEFAULT 0;
