CREATE TABLE IF NOT EXISTS oauth_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  desktop_state text NOT NULL,
  browser_state text NOT NULL,
  return_uri text NOT NULL,
  code_verifier text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS oauth_transactions_browser_state_uq ON oauth_transactions(browser_state);
CREATE INDEX IF NOT EXISTS oauth_transactions_expiry_idx ON oauth_transactions(expires_at);

CREATE TABLE IF NOT EXISTS desktop_auth_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_hash text NOT NULL,
  ip_hash text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS desktop_auth_codes_hash_uq ON desktop_auth_codes(code_hash);
CREATE INDEX IF NOT EXISTS desktop_auth_codes_expiry_idx ON desktop_auth_codes(expires_at);
