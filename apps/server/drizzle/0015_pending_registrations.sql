CREATE TABLE IF NOT EXISTS pending_registrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  google_sub text NOT NULL,
  email text NOT NULL,
  display_name text NOT NULL,
  avatar_url text,
  email_verified boolean NOT NULL DEFAULT false,
  code_hash text NOT NULL,
  expires_at timestamptz NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  sends integer NOT NULL DEFAULT 1,
  last_sent_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS pending_registrations_google_sub_uq ON pending_registrations(google_sub);
CREATE UNIQUE INDEX IF NOT EXISTS pending_registrations_email_uq ON pending_registrations(lower(email));
CREATE TABLE IF NOT EXISTS pending_registration_handoffs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pending_id uuid NOT NULL REFERENCES pending_registrations(id) ON DELETE CASCADE,
  code_hash text NOT NULL UNIQUE,
  ip_hash text NOT NULL DEFAULT '',
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz
);
