# Deployment

## Topology

```text
Internet / desktop client
        |
   TLS reverse proxy
        |
Fastify API (Node 22)
   |            |
PostgreSQL    Redis
   |
uploads volume (avatars, message attachments)
```

The desktop must talk to a TLS API outside loopback. The desktop refuses insecure remote URLs by design.

## Local production-like stack

1. Docker Compose for PostgreSQL and Redis.
2. API from `pnpm --filter @riftpilot/server build` then `pnpm --filter @riftpilot/server start:prod`.
3. Desktop from the packaged installer or `pnpm --filter @riftpilot/desktop dev`.

## Google OAuth

Create an OAuth client in Google Cloud Console. For local desktop development use:

- Authorized redirect URI: http://127.0.0.1:8787/v1/auth/google/callback
- Authorized JavaScript origin: not required for this server-side flow.

For production, register the deployed callback URI (`PRODUCTION_CALLBACK` below).

Set server environment:

```dotenv
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
GOOGLE_ALLOWED_AUDIENCE=...
GOOGLE_REDIRECT_URI=http://127.0.0.1:8787/v1/auth/google/callback
PUBLIC_URL=http://127.0.0.1:8787
```

Use the same values as `GOOGLE_ALLOWED_AUDIENCE` and the OAuth client ID. The desktop opens the system browser, receives a loopback callback, exchanges a one-time code, and stores only the rotated refresh token in the OS keychain.

The current local setup uses:

- Client ID: configured in `apps/server/.env`
- Redirect URI: http://127.0.0.1:8787/v1/auth/google/callback
- Client secret: stored only in the gitignored server environment

Add that redirect URI to the Google console before testing sign-in. Do not paste the client secret into the desktop app or a renderer setting.

Production callback: `PRODUCTION_CALLBACK` must be the public API origin plus `/v1/auth/google/callback`.

## Production environment

```dotenv
NODE_ENV=production
HOST=127.0.0.1
PORT=8787
DATABASE_URL=postgres://user:pass@db:5432/riftpilot
REDIS_URL=redis://redis:6379
JWT_SECRET=<32+ random bytes>
PUBLIC_URL=<PUBLIC_API_ORIGIN>
APP_ORIGIN=<PUBLIC_APP_ORIGIN>
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
GOOGLE_REDIRECT_URI=<PUBLIC_CALLBACK_URI>
RIOT_API_KEY=
UPLOADS_DIR=/var/lib/riftpilot/uploads
LOG_LEVEL=info
```

Run migrations before starting the new API version:

```bash
pnpm --filter @riftpilot/server migrate
```

## Reverse proxy and TLS

Terminate TLS at Caddy, nginx, or a cloud load balancer. Requirements:

- Forward the original host and client IP.
- Keep SSE connections open; disable proxy buffering for `/v1/events`.
- Allow `GET`, `POST`, `PATCH`, `DELETE`.
- Set a generous read timeout for SSE (at least 60 seconds).
- Serve uploads only through the API origin.

Example nginx behavior:

- proxy_buffering off for `/v1/events`
- proxy_read_timeout 3600s for `/v1/events`
- client_max_body_size 8m for avatar and attachment uploads

Do not expose PostgreSQL or Redis publicly.

## Data and backups

Back up PostgreSQL daily and retain at least seven days. Back up the uploads volume alongside the database; message attachments reference upload URLs. Redis is operational state and may be recreated, but presence and SSE replay cursors are lost if Redis is wiped.

Retention: server cleanup removes expired sessions, OAuth transactions, desktop codes, presence rows, and retained SSE events. Message deletion is a soft delete; physical retention should be defined by the operator.

## Packaging and release

Local:

```bash
pnpm dist:mac
pnpm dist:win
```

GitHub Actions:

- `.github/workflows/release.yml` runs typecheck and tests with PostgreSQL and Redis services.
- macOS arm64 and x64 jobs build DMG and ZIP artifacts.
- Windows x64 builds NSIS and portable artifacts.
- A tag matching `v*` attaches artifacts to a GitHub release.

Signing is operator-supplied:

- macOS: Developer ID Application certificate and notarization credentials.
- Windows: code-signing certificate.

Unsigned artifacts are suitable for internal testing only.

## Health and monitoring

- `GET /health` reports database, Redis, integrations, and uptime.
- Monitor 5xx rate, SSE disconnect rate, Riot API 429s, and upload storage.
- Diagnostics in the desktop expose backend latency, SSE cursor, adapter state, and local process detection without secrets.

## Riot and local client policy

The desktop currently exposes local process detection only. Automatic picks, bans, rune application, and local-client credential access are not deployed. Any approved integration must be implemented as a separate adapter with explicit Riot policy approval and a visible user consent step.

## Webhooks

Channel webhooks use hashed one-time tokens, channel-scoped send permissions, rate limits, and audit logging. Rotate or revoke them from channel settings. Never reuse user refresh tokens as webhook credentials.

## Current deployment status — 2026-12-04

| Component | Host | Status | Reason |
|---|---|---|---|
| Firebase Hosting | disco-lol | DEPLOYED | https://disco-lol.web.app — public project/status page only |
| Node API | local only | NOT DEPLOYED | no permanent Node host or managed Postgres/Redis |
| Desktop downloads | local release | NOT PUBLISHED | client still uses a configured local API and is not publicly distributable |
| Firebase Storage | disco-lol bucket | NOT CONFIGURED | no media/download bucket or rules deployed |
| TURN | — | NOT DEPLOYED | no TURN provider credentials |
| Google OAuth | Google Cloud | CONFIGURED LOCALLY / UNVERIFIED | real consent login still needs one successful browser round-trip |
