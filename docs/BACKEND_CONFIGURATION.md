# RiftPilot Backend Configuration

Source of truth: `apps/server/src/config.ts`, `apps/server/src/app.ts`, `.env.example`, and `apps/server/scripts/e2e-server.ts`.

## Runtime topology

- Fastify API: `http://127.0.0.1:8787` by default.
- Postgres: source of truth; local compose port is `55432` in the example env.
- Redis: presence, rate limits, pub/sub, and event stream dual-write; local compose port is `56379`.
- Desktop Electron: talks to the API over HTTPS/HTTP REST and connects to `/gateway` first, with SSE `/v1/events` fallback.
- Static uploads: `UPLOADS_DIR`; message attachments live in `private-uploads/messages`, avatars in `uploads/avatars`, channel icons in `uploads/channel-icons`.
- Email: Resend via `RESEND_API_KEY` and `EMAIL_FROM`.
- Riot: official API via `RIOT_API_KEY`; local client/LCU credentials are not read.

## Environment variables

| Variable | Required | Default | Purpose |
|---|---:|---|---|
| `NODE_ENV` | No | `development` | `development`, `test`, `production`; production CORS is closed |
| `PORT` | No | `8787` | Fastify listen port |
| `HOST` | No | `127.0.0.1` | Fastify bind address |
| `DATABASE_URL` | Yes | — | PostgreSQL connection string |
| `REDIS_URL` | Yes | — | Redis connection string |
| `JWT_SECRET` | Yes | — | At least 32 bytes; signs access tokens/attachment signatures |
| `ACCESS_TOKEN_TTL_SECONDS` | No | `900` | Access token lifetime |
| `REFRESH_TOKEN_TTL_DAYS` | No | `30` | Refresh token lifetime |
| `APP_ORIGIN` | No | `http://127.0.0.1:5173` | Dev CORS origin |
| `PUBLIC_URL` | No | `http://127.0.0.1:<port>` | API public URL used in upload/signature URLs |
| `PUBLIC_APP_URL` | No | `http://127.0.0.1:8787` | App URL used in outbound links |
| `UPLOADS_DIR` | No | `uploads` | Public/static upload root |
| `RESEND_API_KEY` | No | empty | Enables Resend email |
| `EMAIL_FROM` | No | `RiftPilot <onboarding@resend.dev>` | Verified sender |
| `GOOGLE_CLIENT_ID` | OAuth | empty | Google Web OAuth client ID |
| `GOOGLE_CLIENT_SECRET` | OAuth | empty | Google Web OAuth secret |
| `GOOGLE_ALLOWED_AUDIENCE` | OAuth | empty | Expected ID-token audience |
| `REGISTRATION_ACTIVATION_REQUIRED` | Registration | `true` | New accounts must verify a 6-digit email code; `REGISTRATION_INVITE_REQUIRED` is accepted as a legacy fallback |
| `GOOGLE_REDIRECT_URI` | OAuth | `http://127.0.0.1:8787/v1/auth/google/callback` | Must exactly match Google Console |
| `RIOT_API_KEY` | Riot | empty | Official Riot API key; never send to renderer |
| `RIOT_REGIONAL_ROUTE` | No | `americas` | Riot regional routing |
| `RIOT_PLATFORM_REGION` | No | `na1` | Riot platform routing |
| `LOG_LEVEL` | No | `info` | Fastify/Pino log level |
| `TRUST_PROXY` | No | false | Trust proxy headers; only behind a trusted proxy |
| `SSE_HEARTBEAT_MS` | No | `20000` | SSE keepalive interval |
| `SSE_EVENT_RETENTION_DAYS` | No | `7` | Durable event replay retention |
| `REGISTRATION_ACTIVATION_REQUIRED` | No | true | Require the 6-digit email activation code for new accounts |

Do not commit real secrets. `.env` is mode `600` locally and is not part of reports.

## Google OAuth setup

Google Cloud Console → Credentials → OAuth client type **Web application**:

- Authorized redirect URI: `http://127.0.0.1:8787/v1/auth/google/callback`
- Authorized JavaScript origin (optional for server flow): `http://127.0.0.1:8787`
- Scopes: `openid email profile`
- Add the Gmail account as a test user while the app is in Testing.

The desktop loopback URL (`http://127.0.0.1:<random>/callback`) is internal and must not be registered with Google. The backend redirects to that loopback or `riftpilot://auth/callback`.

## Database migrations

Migrations live in `apps/server/drizzle/` and are applied in lexical order by `pnpm migrate`.

Current latest migrations include:

- `0009_messages_cursor_index.sql`
- `0010_snowflake_message_cursor.sql`
- `0011_snowflake_channels.sql`
- `0012_registration_invites.sql`
- `0013_permission_bitfields.sql`
- `0014_permission_backfill.sql`

Commands:
```bash
cd apps/server
pnpm migrate
pnpm backfill:snowflakes
```

Backfill should be run once after the Snowflake columns exist. It is safe to re-run for rows still null.

## Production/security defaults

- JWT access tokens default to 15m and refresh tokens to 30d.
- Refresh rotation has reuse detection; a reused refresh token revokes the session family.
- New Google identities receive a 6-digit activation code by email; only verification creates the user/session. Codes are SHA-256 hashed, constant-time compared, expire in 10 minutes, allow five attempts, and resend is limited to 60 seconds / five sends per hour.
- Cache is encrypted with Electron `safeStorage`; when unavailable, persistence is disabled.
- Attachment URLs are signed; MIME/size/magic checks and Sharp normalization apply.
- Message retention deletes database messages older than 30 days and unreferenced private attachment files.
- `GET /v1/me`, private profiles, presence hiding, activity hiding, and friend-request permissions are server-enforced.
- `REGISTRATION_ACTIVATION_REQUIRED=true` gates new account creation only, not existing sign-in.

## Tests

```bash
pnpm typecheck
pnpm test
```

Current suites:
- shared unit tests
- desktop tests (auth/cache/error boundary/OAuth)
- server tests (auth/session/SSE/gateway/permissions/features)
- Playwright E2E: auth, chat, voice, security matrix, business/privacy, settings/cache, notification, layout

E2E server:
```bash
cd apps/server
pnpm exec tsx scripts/e2e-server.ts
```
It uses a separate database and resets/truncates fixture tables.

## Local startup

1. Start PostgreSQL and Redis at the configured URLs.
2. Copy `.env.example` to `.env` and fill secrets.
3. `cd apps/server && pnpm migrate`
4. `cd apps/server && pnpm start`
5. `cd /Users/abd/riftpilot && pnpm dev` for the desktop dev app, or install the packaged app.
6. Google Console redirect must match `GOOGLE_REDIRECT_URI`.

## macOS install

1. Start the backend and confirm `curl -sS http://127.0.0.1:8787/health`.
2. Install `release/RiftPilot-0.4.2-mac-arm64.dmg` or copy `release/mac-arm64/RiftPilot.app` to `/Applications`.
3. The local build is unsigned; arm64/x64 artifacts are architecture-specific.
4. Launch and sign in with Google. Existing accounts open directly; new accounts see the activation screen and enter the emailed 6-digit code.
5. If Google returns to the browser with no app focus, verify `riftpilot://` registration and the loopback callback are reachable.

## Windows install

1. Start the backend and confirm the API URL is reachable from the Windows host.
2. Run `RiftPilot-0.4.2-x64-setup.exe` (NSIS) or `RiftPilot-0.4.2-x64-portable.exe`.
3. If the API is not on `127.0.0.1:8787`, set `RIFTPILOT_API_URL` for the app/process.
4. Windows Firewall must allow the API/WebSocket port.
5. The Windows installer is not code-signed; SmartScreen may warn.
6. Google OAuth must use a callback reachable by the backend; the guest browser’s own loopback is not the backend callback.

## Known gaps

- Production deployment of Fastify/Postgres/Redis/WebSocket gateway is not provisioned.
- LiveKit/coturn SFU and TURN credentials are not provisioned.
- S3/R2 presigned uploads and virus scanning are not implemented; current uploads are base64 + local disk.
- Full role/overwrite enforcement across every REST route, gateway event, role-management UI, and the complete IDOR matrix remains open.
- Windows installers are not validated against the latest bitfield/permission changes.
