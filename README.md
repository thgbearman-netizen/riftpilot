# RiftPilot

RiftPilot is a Discord-inspired League of Legends desktop companion built with Electron, React, TypeScript, Fastify, PostgreSQL, Redis, and the official Riot APIs.

The project is a working, tested desktop client plus API. It is intentionally honest about the integration boundary:

- Google OIDC is the only production sign-in method. RiftPilot never handles a Riot password.
- Your RiftPilot profile is your identity. The desktop does not ask you to link a Riot identity or enter a Riot API key.
- The unsupported League Client local API is disabled. RiftPilot only detects local processes and never reads lockfile credentials, injects, hooks, or reads game memory.
- Automatic picks, bans, rune application, and other gameplay actions are intentionally not implemented. They require Riot approval and explicit user control.
- Messages support image and GIF attachments, live presence, channel context menus, and SSE reconnection.

## Current status

| Area | Status |
| --- | --- |
| Electron shell, secure preload, CSP, IPC validation | Working |
| Google OIDC desktop login (loopback + PKCE) | Working when configured |
| Server sessions, refresh rotation, logout | Working |
| Friends, requests, DMs, communities, channels | Working |
| SSE realtime events and presence | Working |
| Attachment uploads (image/GIF) and rendering | Working |
| Channel rename/delete context menu | Working |
| Riot backend endpoints (optional/gated) | Implemented; not exposed as desktop identity UI |
| Local Riot/League process detection | Working; read-only |
| Ten-match cache, match detail, champion insights | Backend capability; hidden from the Discord-first UI |
| Match review and Q&A | Working from cached match statistics |
| Rune/build presets | Working |
| RiotBridge diagnostics and sanitized copy | Working |
| macOS package | Built and checksummed (private preview) |
| Windows NSIS/portable package | Built locally; verify on Windows before public release |
| Voice chat | Working on the local network; TURN/SFU not deployed |
| Firebase Hosting | https://disco-lol.web.app — project/status page |
| Riot Sign-On, local League Client API | Not enabled; blocked by policy/approval |
| Hosted API | Not deployed; desktop defaults to a local API |

## Quick start

### Prerequisites

- Node.js 22+
- pnpm 12+
- Docker Desktop (for PostgreSQL and Redis)

### 1. Install dependencies

```bash
pnpm install
```

### 2. Start infrastructure

```bash
docker compose -f infrastructure/docker-compose.yml up -d
```

PostgreSQL listens on `127.0.0.1:55432` and Redis on `127.0.0.1:56379`.

### 3. Configure environment

```bash
cp .env.example .env
```

For sign-in, set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_REDIRECT_URI` in the server environment. Local Google OAuth is already configured in this workspace; the redirect URI to register in Google Console is http://127.0.0.1:8787/v1/auth/google/callback. The desktop never asks for a Riot API key. Backend Riot endpoints remain disabled unless an operator explicitly configures a server key; they are not part of the desktop identity flow.

### 4. Migrate and start the API

```bash
pnpm --filter @riftpilot/server migrate
pnpm --filter @riftpilot/server dev
```

The API runs on `127.0.0.1:8787` by default.

### 5. Start the desktop app

```bash
pnpm --filter @riftpilot/desktop dev
```


## Validation

```bash
pnpm typecheck
pnpm test
pnpm build
```

The server test suite needs the Docker services and the `riftpilot_test` database from `infrastructure/postgres-init.sql`.

### End-to-end smoke test

The local harness uses a fake Google verifier and a real backend database. It does not enable a production auth bypass.

```bash
cd apps/server
pnpm exec tsx scripts/e2e-server.ts
```

In another terminal:

```bash
cd apps/desktop
pnpm exec electron-vite build
node tests/e2e/authenticated-smoke.mjs
```

The harness writes a short-lived refresh token to `/tmp/riftpilot-e2e-session.json` and injects it only when `RIFTPILOT_E2E=1` and the app is not packaged.

## Packaging

```bash
pnpm dist:mac          # current macOS architecture
pnpm dist:mac:arm64    # Apple Silicon
pnpm dist:mac:x64      # Intel
pnpm dist:win          # Windows (requires Windows or Wine)
pnpm dist:dir          # unpacked directory build
```

Artifacts are written to `release/`. The GitHub Actions workflow at `.github/workflows/release.yml` builds macOS arm64/x64 and Windows x64, then attaches the artifacts to a tag release.

Unsigned local macOS builds are ad-hoc signed. Production distribution should provide Apple Developer ID credentials and notarization secrets; Windows distribution should provide a code-signing certificate.

## Documentation

- `docs/PROJECT_PLAN.md`
- `docs/ARCHITECTURE.md`
- `docs/DEVELOPMENT.md`
- `docs/DEBUGGING.md`
- `docs/SECURITY.md`
- `docs/RIOT_INTEGRATION.md`
- `docs/DEPLOYMENT.md`
- `docs/TASKS.md`

## License

MIT. RiftPilot is not endorsed by Riot Games. League of Legends and Riot Games are trademarks of Riot Games, Inc.
