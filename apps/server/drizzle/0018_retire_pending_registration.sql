DROP TABLE IF EXISTS pending_registration_handoffs;
DROP TABLE IF EXISTS pending_registrations;
ALTER TABLE oauth_transactions DROP COLUMN IF EXISTS registration_invite_hash;
DROP TABLE IF EXISTS registration_invites;
