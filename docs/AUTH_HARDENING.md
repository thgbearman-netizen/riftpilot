# Authentication hardening

RiftPilot uses verified Google identity, a short-lived access JWT, and a rotating opaque refresh token. Desktop refresh tokens are stored by Electron `safeStorage`; the API stores only the SHA-256 refresh hash.

## Registration

1. The desktop opens Google OAuth with browser state and PKCE.
2. The API verifies the ID token signature, issuer, audience, algorithms, and `email_verified`.
3. Identity lookup is by Google `sub`, then case-insensitive normalized email.
4. A new email gets a pending registration and a 6-digit code. No `users` row exists until verification.
5. Verification is one transaction: lock the pending row, validate the code, create the user and session, and delete the pending row.
6. Codes expire in 10 minutes, allow five attempts, and are compared in constant time. Resend has a 60-second cooldown and five sends per hour.
7. Verified emails link an existing account even when casing or whitespace differs.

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
- The old registration-invite routes, desktop IPC, Settings card, and email template are retired. The historical table/migration remains only for data compatibility.
- Automatic Riot pick/ban/spell actions are not part of this auth change.
