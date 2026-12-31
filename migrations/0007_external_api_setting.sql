INSERT OR IGNORE INTO system_settings
  (id, setting_key, setting_value, category, label, description)
VALUES
  ('portable-external-api-enabled', 'external_api_enabled', 'false', 'GENERAL',
   'External API', 'Allow authenticated integrations to use the external API');

UPDATE app_meta SET value = '7' WHERE key = 'schema_version';
