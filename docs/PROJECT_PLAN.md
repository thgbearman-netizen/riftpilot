# RiftPilot Project Plan

## Product goal

Build a premium, Discord-inspired League of Legends companion that is useful without lying about what it can see. The product combines a secure Electron client, a real backend, social messaging and presence, official Riot data, explainable draft recommendations, match review, and diagnostics.

## Principles

1. **Evidence over decoration.** Every connection state, rank, match, and recommendation is backed by stored data or explicitly marked unavailable.
2. **Separate identities.** RiftPilot accounts, linked Riot identities, and a local League client session are distinct records.
3. **Policy-safe Riot integration.** Use the official Riot API and Data Dragon. Do not ship lockfile scraping, injection, memory reading, or unsupported client automation.
4. **Player control.** Draft and rune surfaces recommend; they do not execute gameplay actions.
5. **Local secrets are narrow.** Google and Riot keys stay server-side. The desktop stores only a rotated refresh token in OS encryption.

## Milestones

| Milestone | Status |
| --- | --- |
| 1. Electron foundation and premium UI | Complete |
| 2. Secure Google OIDC auth and profiles | Complete when Google OAuth is configured |
| 3. Official Riot link, cache, and match sync | Implemented; needs `RIOT_API_KEY` for live data |
| 4. RiotBridge diagnostics and local process detection | Complete; unsupported client API disabled |
| 5. Manual champion select assistant | Complete |
| 6. Rune and build recommendations/presets | Complete |
| 7. Ten-match history and match viewer | Complete |
| 8. AI analyst grounded in stored statistics | Complete (deterministic local analysis) |
| 9. Friends, communities, messaging, presence | Complete |
| 10. Packaging, tests, security review | In progress |

## Delivery definition

A release is shippable when:

- `pnpm typecheck`, `pnpm test`, and `pnpm build` pass.
- The API starts against PostgreSQL and Redis and reports healthy.
- The desktop authenticates, restores a session, survives restart, and shows a live SSE indicator.
- The E2E smoke test exercises login, friends, messaging, diagnostics, and Riot configuration boundaries.
- At least one real conversation message round-trips through the backend.
- Diagnostics copy contains no tokens, cookies, API keys, or lockfile credentials.
- macOS and Windows installers are produced by CI from a tagged commit.

## Out of scope for this release

- Riot Sign-On account ownership verification (requires Riot approval).
- League Client local API integration (unsupported public integration; disabled).
- Automated picks, bans, or rune application.
- Voice channels (WebRTC architecture reserved but not implemented).
- Real-money or game-account trading features.

## Risks

| Risk | Mitigation |
| --- | --- |
| No Riot production key | Demo is removed; live surfaces show a clear configuration state |
| Google OAuth missing | Sign-in page explains the exact environment variables and never falls back to a password |
| Refresh token rotation loses session | Token store persists rotated tokens; expired sessions return to sign-in |
| API unavailable | Bridge reports OFFLINE with actionable diagnostics; no invented data |
| Unsigned installers | CI artifacts are built; signing/notarization credentials are a release-operator task |
