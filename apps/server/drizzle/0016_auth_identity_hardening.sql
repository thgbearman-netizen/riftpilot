ALTER TABLE users ADD COLUMN IF NOT EXISTS account_status text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login_at timestamptz;

UPDATE users SET account_status = 'active' WHERE account_status IS NULL;
ALTER TABLE users ALTER COLUMN account_status SET DEFAULT 'active';
ALTER TABLE users ALTER COLUMN account_status SET NOT NULL;
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_account_status_chk;
ALTER TABLE users ADD CONSTRAINT users_account_status_chk CHECK (account_status IN ('pending', 'active', 'disabled'));

DO $$
DECLARE duplicate_email text;
BEGIN
  SELECT lower(btrim(email)) INTO duplicate_email
  FROM users
  WHERE email IS NOT NULL AND deleted_at IS NULL
  GROUP BY lower(btrim(email))
  HAVING count(*) > 1
  LIMIT 1;
  IF duplicate_email IS NOT NULL THEN
    RAISE EXCEPTION 'Cannot normalize user emails: duplicate normalized address %', duplicate_email;
  END IF;
END $$;

UPDATE users SET email = lower(btrim(email)) WHERE email IS NOT NULL AND email <> lower(btrim(email));
CREATE UNIQUE INDEX IF NOT EXISTS users_email_normalized_uq ON users (lower(btrim(email))) WHERE email IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS users_account_status_idx ON users(account_status) WHERE deleted_at IS NULL;
