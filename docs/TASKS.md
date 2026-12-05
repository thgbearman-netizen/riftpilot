# Tasks

## Completed

- [x] Monorepo foundation (desktop, server, shared)
- [x] Electron hardening, preload contract, IPC validation, CSP
- [x] Google OIDC desktop flow, one-time code exchange, refresh rotation
- [x] PostgreSQL schema and SQL migrations
- [x] Redis presence, rate limiting, and SSE fan-out
- [x] Friends, requests, blocks, DMs, communities, channels, messages
- [x] Realtime query invalidation and unread counts
- [x] Local client process detection and policy-safe diagnostics
- [x] Discord-first navigation: Home, Friends, Messages, Communities, Game Client, Settings
- [x] Image/GIF message attachments with server-side magic-byte validation
- [x] Channel right-click menu with rename/delete and realtime updates
- [x] Riot identity-linking UI removed from the desktop
- [x] Google OAuth credentials configured locally with loopback callback
- [x] macOS arm64 and x64 DMG/ZIP artifacts built
- [x] Authenticated E2E verifies four users, avatars, DMs, SSE reconnect, attachments, channel rename, authz, diagnostics, and client page
- [x] Backend Riot endpoints retained and gated (not exposed in the desktop identity UI)
- [x] Server tests: auth, social, SSE, integrations
- [x] Desktop unit tests: config, backend client, bridge state/diagnostics
- [x] Shared analytics and recommendation tests
- [x] Authenticated Electron E2E smoke harness
- [x] macOS/Windows/Linux electron-builder targets
- [x] GitHub Actions release workflow
- [x] Icons and installer metadata
- [x] Operations documentation

## Requires external credentials or approval

- [ ] Google OAuth client ID/secret for production sign-in
- [ ] Riot developer API key for live Riot data
- [ ] Riot Sign-On approval for verified account ownership
- [ ] Apple Developer ID + notarization credentials
- [ ] Windows code-signing certificate
- [ ] Riot approval for any League Client local integration (currently disabled)

## Verified locally

- `pnpm typecheck` passes for shared, server, and desktop.
- `pnpm test` passes shared, server, and desktop suites.
- `pnpm build` builds the server and Electron bundles.
- Electron E2E reaches authenticated Home, Friends, Messages, Diagnostics, and Riot settings.
- SSE connects and messages persist through the backend.
- Diagnostics reports adapters and redacts secrets.
- Riot endpoints fail closed with `riot_not_configured` without a key.

## Remaining release engineering

- [ ] Run the Windows CI job on a GitHub runner and attach NSIS/portable artifacts.
- [ ] Build signed/notarized macOS artifacts with operator credentials.
- [ ] Verify auto-update channel (not configured in this build).
- [ ] Add dependency/container image scanning to CI.
- [ ] Optional WebRTC voice architecture design.
- [ ] Optional secure channel webhooks (not implemented; see deployment guidance).
- [ ] Add E2E coverage for SSE disconnect/restart under a forced server outage.
