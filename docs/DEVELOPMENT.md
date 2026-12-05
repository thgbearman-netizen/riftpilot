# Development

## Prerequisites

- Node.js 22 or newer
- pnpm 12
- Docker Desktop with Compose
- macOS, Windows, or Linux

## Install

```bash
pnpm install
cp .env.example .env
```

`pnpm install` uses the committed lockfile. The desktop package runs `electron-builder install-app-deps` after install.

## Infrastructure

```bash
docker compose -f infrastructure/docker-compose.yml up -d
docker compose -f infrastructure/docker-compose.yml ps
```

The compose file creates PostgreSQL on port 55432 and Redis on port 56379, with a persistent volume for each.

## Environment

Edit `.env`:

- `DATABASE_URL` and `REDIS_URL`
- `JWT_SECRET` (at least 32 random bytes)
- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`
- `RIOT_API_KEY`, `RIOT_REGIONAL_ROUTE`, `RIOT_PLATFORM_REGION` (optional)
- `RIFTPILOT_API_URL` for the desktop main process

The desktop rejects insecure non-loopback backend URLs.

## Database

```bash
pnpm --filter @riftpilot/server migrate
```

Migrations are ordered SQL files in `apps/server/drizzle/` and tracked in `_migrations`. The test harness and E2E harness use separate databases.

## Run

```bash
# terminal 1
pnpm --filter @riftpilot/server dev

# terminal 2
pnpm --filter @riftpilot/desktop dev
```

The API binds `127.0.0.1:8787` by default. Electron loads the Vite renderer in development and the built files in production.

## Typecheck, lint, test

```bash
pnpm typecheck
pnpm test
pnpm build
```

The desktop typecheck covers the main, preload, and renderer projects. Server tests require the Docker services and a `riftpilot_test` database.

## End-to-end

```bash
# terminal 1
cd apps/server
pnpm exec tsx scripts/e2e-server.ts

# terminal 2
cd apps/desktop
pnpm exec electron-vite build
node tests/e2e/authenticated-smoke.mjs
```

The harness creates four real backend users, friendships, a community with channels, avatars, and seeded messages. The desktop launch uses a fresh user-data directory and a one-time refresh token injection that is disabled in packaged builds.

## Packaging

```bash
pnpm dist:dir
pnpm dist:mac
pnpm dist:mac:arm64
pnpm dist:mac:x64
pnpm dist:win
```

`electron-builder.yml` defines DMG/ZIP for macOS, NSIS/portable for Windows, AppImage for Linux, and the shared icon and artifact naming. Output goes to `release/`.

macOS local builds are ad-hoc signed. Production signing requires Developer ID credentials; notarization is a release-operator step. Windows builds on macOS need Wine, so use the GitHub Actions workflow or a Windows host for reliable installer output.

## Dependency notes

- React 19 with Radix UI, Tailwind 3, Framer Motion, Recharts, Zustand, and TanStack Query.
- Fastify 5 with PostgreSQL and Redis; Drizzle schema plus plain SQL migrations.
- No runtime SQLite dependency is used by the current backend-connected client.
