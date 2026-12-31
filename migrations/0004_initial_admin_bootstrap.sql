INSERT OR IGNORE INTO app_meta (key, value)
VALUES ('initial_admin_bootstrap', 'pending');

UPDATE app_meta SET value = '4' WHERE key = 'schema_version';
