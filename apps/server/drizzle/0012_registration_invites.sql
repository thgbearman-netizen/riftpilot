ALTER TABLE oauth_transactions ADD COLUMN IF NOT EXISTS registration_invite_hash text;
CREATE TABLE IF NOT EXISTS registration_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  code_hash text NOT NULL UNIQUE,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS registration_invites_email_idx ON registration_invites(email);
