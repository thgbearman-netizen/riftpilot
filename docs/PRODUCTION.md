# Production Deployment Plan

Use placeholders until DNS and provider credentials are supplied.

- API + WebSocket: Fly.io or Railway
- PostgreSQL: Neon
- Redis: Upstash
- Voice: LiveKit Cloud
- Files: Cloudflare R2
- Firebase Hosting: static status page only

## Domain placeholders

- API/gateway: `https://api-production-ced1b700.up.railway.app`
- Media: `https://<media-domain>`
- Status: `https://<status-domain>`

## API environment

```dotenv
NODE_ENV=production
PORT=8787
HOST=<bind-host>
DATABASE_URL=...
REDIS_URL=...
JWT_SECRET=...
PUBLIC_URL=https://api-production-ced1b700.up.railway.app
PUBLIC_APP_URL=https://api-production-ced1b700.up.railway.app
APP_ORIGIN=https://<app-domain>
REGISTRATION_ACTIVATION_REQUIRED=true
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
GOOGLE_ALLOWED_AUDIENCE=...
GOOGLE_REDIRECT_URI=https://api-production-ced1b700.up.railway.app/v1/auth/google/callback
RESEND_API_KEY=...
EMAIL_FROM=RiftPilot <noreply@<sender-domain>>
```

## Deploy

1. Create Neon Postgres; set `DATABASE_URL` in host secrets.
2. Create Upstash Redis; set `REDIS_URL`.
3. Run `pnpm --filter @riftpilot/server migrate` and `pnpm backfill:snowflakes` from a controlled environment.
4. Deploy the API and `/gateway` on a public TLS domain.
5. Add `https://api-production-ced1b700.up.railway.app/v1/auth/google/callback` to Google Console.
6. Build desktop with `RIFTPILOT_API_URL=https://api-production-ced1b700.up.railway.app`.
7. Keep Firebase Hosting as the static status page.

## LiveKit Cloud

Store `LIVEKIT_URL`, `LIVEKIT_API_KEY`, and `LIVEKIT_API_SECRET` server-side. Mint tokens only after `CONNECT`/`SPEAK` checks. Use LiveKit built-in TURN; defer coturn.

## R2

Use quarantine/public prefixes, presigned PUT, scan worker, EXIF stripping, signed GET/CDN, and abandoned-upload cleanup. Keep credentials server-side only.

## CI/release

Current CI builds unsigned Mac/Windows artifacts. Before public release add Apple Developer ID/notarization and Windows signing, verify `spctl --assess`, and run clean-VM installer smoke tests.

## Local vs production

Local loopback is for development only. Production uses HTTPS/WSS, managed Postgres/Redis, LiveKit Cloud, R2, and signed installers.
