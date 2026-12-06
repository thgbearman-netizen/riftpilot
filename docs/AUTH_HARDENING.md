# Authentication hardening

RiftPilot uses verified Google identity, a short-lived access JWT, and a rotating opaque refresh token. Desktop refresh tokens are stored by Electron `safeStorage`; the API stores only the SHA-256 refresh hash.

## Registration

1. The desktop opens Google OAuth with browser state and PKCE.
2. The API verifies the ID token signature, issuer, audience, algorithms, and `email_verified`.
3. Identity lookup is by Google `sub`, then case-insensitive normalized email.
4. A verified email that has no account is inserted as an active user immediately; no pending record or email code is required.
5. If the verified email already belongs to an account, the Google subject is linked to it and the user signs in.
6. Disabled accounts are rejected. Deleted accounts are never reused.
7. The pending-registration storage was removed by `0018_retire_pending_registration.sql`; no login path creates or reads it.

## Sessions

- Access tokens: 15 minutes by default, issuer/audience checked.
- Refresh tokens: 30 days by default, rotated on every refresh; reuse revokes the session family.
- Every protected route checks that the session is not revoked, not expired, the user is not deleted, and `account_status = 'active'`.
- Transient refresh/network failures preserve the stored refresh token. Only 401/403 responses clear it.
- Logout revokes the session server-side before local credentials are removed.

## Database

- `users.email` is normalized on write and protected by `lower(btrim(email))` uniqueness for active rows.
- `users.account_status` is `active`, `pending`, or `disabled`; it is separate from presence `status`.
- Pending registrations and handoffs are separate tables with expiry and one-use semantics.
- `0016_auth_identity_hardening.sql` fails loudly if existing active emails collide after normalization; it does not delete or merge user data.

## Deliberate boundaries

- The desktop keeps bearer tokens in the OS secure store rather than browser cookies. CSRF cookies are therefore not part of this design.
- The registration-invite and activation-code routes, desktop IPC, Settings card, email template, storage tables, and UI are retired.
- Automatic Riot pick/ban/spell actions are not part of this auth change.
