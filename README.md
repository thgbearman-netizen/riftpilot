# RiftPilot

**A Discord-style desktop space for League of Legends players.** Chat with friends, share moments, join voice rooms, and keep your Riot match context close — without injecting into the game.

![RiftPilot signal desk](docs/assets/home.png)

RiftPilot is a working Electron desktop client and stateless Fastify backend. It is built as a real product, not a mockup: authenticated Google sessions, encrypted local cache, WebSocket events with SSE fallback, image attachments, communities, channels, presence, notifications, and voice signaling.

## What you can do

- Sign in with Google using desktop loopback OAuth and OS-encrypted session storage.
- Find people, send friend requests, block users, and manage presence.
- Create direct messages and communities with text/voice channels.
- Share images and GIFs with validated, normalized uploads.
- Receive live messages, typing/presence events, notifications, and reconnect safely.
- Join voice rooms on the local network with a two-way WebRTC path.
- Review Riot match data and saved rune presets when a backend Riot key is configured.
- Opt in to the local LCU autopilot for auto accept, priority pick/ban, champion runes, queue start, post-game exit, and an OS-level AFK guard. Leaver/dodge penalties are surfaced as badges.
- Use one unified Client surface for live profile, recent matches, friends, mastery, champion picker, queue control, and the autopilot controls.
- Inspect backend, gateway, local process, and live-feed status in one place.

## Product tour

| Signal desk | Notifications |
| --- | --- |
| ![Home](docs/assets/home.png) | ![Notifications](docs/assets/notifications.png) |

| Game client status | Status menu |
| --- | --- |
| ![Game client](docs/assets/client.png) | ![Status menu](docs/assets/status-menu.png) |

![RiftPilot interaction demo](docs/assets/riftpilot-demo.gif)

## Architecture

```text
Electron desktop
  ├─ REST/JSON over HTTPS  → commands, queries, uploads
  ├─ WebSocket /gateway    → live events, presence, resume
  ├─ SSE /v1/events        → fallback transport
  └─ WebRTC               → voice/video signaling (SFU not deployed)

Fastify API (stateless)
  ├─ PostgreSQL            → source of truth
  ├─ Redis                 → presence, rate limits, pub/sub, event streams
  ├─ Resend                → account notifications
  └─ Local upload storage  → validated WebP images (S3/R2 pending)
```

Writes stay on REST for validation/idempotency. Realtime is event delivery only. Message sends use `clientNonce` idempotency. Access tokens are short-lived; refresh rotation has reuse detection.

## Quick start

### Requirements

- Node.js 22+
- pnpm 12+
- Docker Desktop
- Google OAuth Web client for real sign-in

```bash
pnpm install
docker compose -f infrastructure/docker-compose.yml up -d
cp .env.example .env
```

Edit `.env` and set at minimum `DATABASE_URL`, `REDIS_URL`, and `JWT_SECRET`. For Google sign-in, set:

```dotenv
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
GOOGLE_ALLOWED_AUDIENCE=...
GOOGLE_REDIRECT_URI=http://127.0.0.1:8787/v1/auth/google/callback
```

Google Cloud Console → Credentials → OAuth **Web application**:

- Authorized redirect URI: `http://127.0.0.1:8787/v1/auth/google/callback`
- Authorized JavaScript origin: `http://127.0.0.1:8787` (optional for server flow)
- Scopes: `openid email profile`
- Add your Gmail as a test user while the OAuth app is in Testing

The desktop loopback URL is internal and must not be added to Google Console.

### Start the backend

```bash
pnpm --filter @riftpilot/server migrate
pnpm --filter @riftpilot/server start
curl -sS http://127.0.0.1:8787/health
```

### Start the desktop client

```bash
pnpm --filter @riftpilot/desktop dev
```

### Invitation-only signup

A verified Google sign-in creates a RiftPilot account immediately the first time and logs the same account in on later visits. There is no email verification code, invitation code, or extra confirmation step. The refresh token stays in the OS secure store for quick return.

## Hosted API (Railway)

- API: `https://api-production-ced1b700.up.railway.app`
- Health: `https://api-production-ced1b700.up.railway.app/health`
- WebSocket gateway: `wss://api-production-ced1b700.up.railway.app/gateway`
- Google callback to register: `https://api-production-ced1b700.up.railway.app/v1/auth/google/callback`

The packaged Mac app at `/Applications/RiftPilot.app` includes `Resources/app-config.json` pointing to this API. Google sign-in remains unavailable until the callback above is added to the Google OAuth client.

## Installers

Download the latest build from [GitHub Releases](https://github.com/thgbearman-netizen/riftpilot/releases/tag/v0.4.7):

- macOS: `RiftPilot-0.4.7-mac-arm64.dmg`, `RiftPilot-0.4.7-mac-x64.dmg`
- Windows: `RiftPilot-0.4.7-x64-setup.exe`, `RiftPilot-0.4.7-x64-portable.exe`
- Release assets also include ZIP/DMG blockmaps and checksums are generated in CI.

Local builds are unsigned. macOS distribution needs Developer ID + notarization; Windows needs code signing. See [docs/INSTALL.md](docs/INSTALL.md) for full macOS/Windows steps and the backend dependency requirements.

## Documentation

- [API reference](docs/API.md)
- [Backend configuration](docs/BACKEND_CONFIGURATION.md)
- [Production deployment](docs/PRODUCTION.md)
- [Installation: macOS and Windows](docs/INSTALL.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Security](docs/SECURITY.md)
- [Riot integration boundary](docs/RIOT_INTEGRATION.md)
- [LCU autopilot](docs/LCU_AUTOMATION.md)
- [Implementation tickets](docs/TICKETS.md)
- [Roadmap](docs/ARCHITECTURE_ROADMAP.md)

## Validation

```bash
pnpm typecheck
pnpm test
pnpm build
```

The desktop checks can also run directly from the local toolchain when the workspace pnpm install is blocked by `ERR_PNPM_EXOTIC_SUBDEP`:

```bash
cd apps/desktop
./node_modules/.bin/tsc --noEmit -p tsconfig.node.json
./node_modules/.bin/tsc --noEmit -p tsconfig.web.json
./node_modules/.bin/electron-vite build
```

Real local-client smoke check (client must be running):

```bash
node --experimental-transform-types scripts/live-lcu-check.mjs
node --experimental-transform-types scripts/live-lcu-check.mjs --nudge
```

The second command performs a real AFK cursor/right-click attempt only while the League game process is in progress. It is not part of CI.

The server tests use the Docker test database. E2E uses a separate local server and a fake Google verifier only in test mode; production sign-in remains Google OIDC.

## Current boundaries

- Voice is local-network WebRTC; LiveKit/coturn is not deployed.
- Uploads use base64 + local disk; S3/R2 presigned uploads and scanning are pending.
- Full bitfield/overwrite enforcement, role-management UI, and the full permission matrix are still in progress.
- Riot's unsupported local League Client API is used only for the optional, local-only autopilot. The master arm is off by default; auto accept, pick, ban, queue, and post-game exit are opt-in. Rune application is not implemented. See [docs/LCU_AUTOMATION.md](docs/LCU_AUTOMATION.md).
- Firebase Hosting is a static status page only; backend is not hosted there.

## Contributing

Read [docs/TICKETS.md](docs/TICKETS.md). One ticket per change, tests green, RUNLOG updated. Do not commit `.env`, signing material, uploads, releases, or generated caches.

## License

MIT. RiftPilot is not endorsed by Riot Games. League of Legends and Riot Games are trademarks of Riot Games, Inc.
