ALTER TABLE pending_registrations ADD COLUMN IF NOT EXISTS code_version integer NOT NULL DEFAULT 1;
CREATE INDEX IF NOT EXISTS pending_registrations_expiry_idx ON pending_registrations(expires_at);
