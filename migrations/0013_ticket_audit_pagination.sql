CREATE INDEX IF NOT EXISTS idx_ticket_audit_ticket_timestamp
ON it_ticket_audit(workspace_id, ticket_id, timestamp DESC, id DESC);
