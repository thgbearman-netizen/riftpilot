# Debugging

## Start order

1. Docker services
2. Database migrations
3. API
4. Desktop

Most desktop failures are really API or infrastructure failures. Check `/health` first.

## API will not start

### Missing environment

Symptom: Zod error naming `DATABASE_URL`, `REDIS_URL`, or `JWT_SECRET`.

Fix: copy `.env.example` to `.env` and fill the values. `JWT_SECRET` must be at least 32 characters.

### Port in use

Symptom: `EADDRINUSE` on 8787.

Fix: stop the old process with `lsof -nP -iTCP:8787 -sTCP:LISTEN` and terminate it, or set `PORT`.

### Uploads directory error

Symptom: Fastify static reports `root must be an absolute path`.

Fix: `UPLOADS_DIR` is resolved against the server working directory. Keep it relative (`uploads`) or provide an absolute path; configuration resolves it before Fastify starts.

### Database connection refused

Symptom: `ECONNREFUSED 127.0.0.1:55432`.

Fix: start Docker Compose and confirm the container is healthy. The database name must exist; the compose init script creates `riftpilot_test` in addition to `riftpilot`.

### Migration failure

The migration runner wraps each file in a transaction. Read the first failing statement. Do not edit an already-applied migration; add a new SQL file.

## Redis and SSE

Symptom: health is `degraded`, messages work but realtime does not.

Fix: verify Redis on port 56379. Reconnect from Diagnostics. The desktop replays from the last event ID; a cursor beyond retention falls back to live-only delivery.

Symptom: SSE disconnects repeatedly.

Check the API logs and the desktop Diagnostics event log. The client reconnects with backoff. A terminated stream after sleep is normal and should recover.

## Google OAuth

Symptom: sign-in page says Google OAuth is not configured.

Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_REDIRECT_URI` on the API, then restart it. The redirect URI must match the Google console configuration. The desktop opens the system browser; if the browser cannot reach the loopback callback, inspect firewall rules.

Symptom: callback completes but app does not sign in.

Check that the desktop is pointed at the same API origin and that the one-time code was not already consumed. Codes are short-lived and single-use.

## Desktop startup

Symptom: blank window.

Check `~/Library/Logs/RiftPilot/main.log` on macOS or the equivalent userData `logs/main.log`. Open Diagnostics if the shell renders but data fails. Confirm the preload exists in `out/preload/index.js`.

Symptom: backend unreachable.

The desktop only accepts HTTPS for remote hosts. Use a loopback HTTP URL for local development. Check `RIFTPILOT_API_URL`.

Symptom: game data unavailable.

The API prewarms Data Dragon. If the network is blocked, protected pages show the DataGate error. Retry from the gate or check the server log for the Data Dragon request.

## Riot integration

Symptom: Riot API not configured.

This is expected without a server-side `RIOT_API_KEY`. Public Riot ID links cannot be verified without it. Add the key on the server, never in the renderer.

Symptom: Riot API returned 401/403.

The key is invalid, expired, or not approved for the requested endpoints. Check the Riot developer portal and the server logs (the key is redacted).

Symptom: sync adds zero matches.

The account may have no recent matches, all IDs may already be cached, or Riot returned a rate limit. The cache is intentionally idempotent.

Symptom: process detected but no session.

Correct. Process presence is not an authenticated session. The League Client local API is disabled pending Riot approval.

## Electron IPC

Symptom: `Untrusted IPC sender`.

The handler rejects messages not coming from the main window's main frame. Do not add iframes or auxiliary windows without extending the trust rule and CSP deliberately.

Symptom: validation error from a form.

IPC payloads are Zod-validated. The error text is surfaced without stack traces. Inspect the schema in `apps/desktop/src/main/ipc/schemas.ts`.

## Packaging

### macOS app cannot be opened

Local builds are not notarized. For distribution, sign with a Developer ID and notarize. For local testing, use the unpacked `dist:dir` build or approve the app in System Settings.

### Windows cross-build fails on macOS

Use a Windows host or the GitHub Actions Windows job. Wine-based cross builds are not a supported release path.

### Icons missing

The build expects `apps/desktop/resources/icon.icns` for macOS and `icon.ico` for Windows. Regenerate from `icon.png` if they are removed.

## E2E harness

The harness runs a fake Google verifier only inside `scripts/e2e-server.ts`. It is not part of the production server. The desktop token injection requires `RIFTPILOT_E2E=1`, a user-data directory, and a non-packaged build. Never ship a build with those variables enabled.

If the smoke test shows the sign-in page, the refresh token was likely rotated by a previous run. Restart the E2E server or create a fresh session; refresh tokens are single-use by design.
