# Riot Integration

## Current desktop policy

RiftPilot is a Discord-first companion. The desktop does **not** ask users to link a Riot identity and does **not** ask for a Riot API key. Its observation surface is local process detection plus policy-safe diagnostics. An optional, off-by-default local autopilot can use Riot's unsupported League Client Update (LCU) API when the user explicitly arms it; see [LCU_AUTOMATION.md](LCU_AUTOMATION.md).

The backend retains official Riot endpoints for an approved future integration. They are not part of the desktop identity flow.

| Surface | Use |
| --- | --- |
| Account-V1 | Resolve a Riot ID (game name + tag line) to a PUUID |
| Summoner-V4 | Summoner level, profile icon, summoner ID |
| League-V4 | Ranked solo queue tier, division, LP, wins, losses |
| Match-V5 | Match ID list, match detail, timeline |
| Champion-Mastery-V4 | Top champion mastery for the linked PUUID |
| Data Dragon | Champions, items, runes, summoner spells, icons, patches |

The API uses regional routes (`americas`, `europe`, `asia`, `sea`) for account and match endpoints and platform routes (`na1`, `euw1`, etc.) for summoner, league, and mastery endpoints.

## Backend linking flow (not exposed in the desktop UI)

The API can resolve a Riot ID through Account-V1, enrich it with Summoner-V4 and League-V4, and store it with `verification_method = public-api` and `verified = false`. This capability is retained for an approved integration but no desktop button, settings tab, or navigation item invokes it.

A public Riot ID lookup proves only that the ID exists. It does not prove ownership. Ownership verification requires Riot Sign-On approval.

## Local detection flow

The desktop bridge reports whether Riot Client or League Client processes are visible, along with install hints. Process presence never produces an account identity or a backend session.

The optional autopilot is a separate local-only path. It reads the League lockfile or the running `LeagueClientUx` command line to obtain the local app port and remoting token, keeps those credentials in the Electron main process, and calls the LCU over `127.0.0.1` with TLS verification disabled only for that loopback connection. It does not inject, hook, or read game memory. Automatic picks, bans, queue start, ready-check acceptance, and post-game process exit are implemented only inside this opt-in path. Rune application is not implemented.

## Sync flow

1. Fetch up to 20 recent Match-V5 IDs for the PUUID.
2. Skip IDs already present for the account.
3. Fetch each new match detail and, when available, its timeline.
4. Normalize champion, role, queue, items, runes, spells, participants, and timeline events using Data Dragon.
5. Store the normalized payload in `riot_matches` with a unique `(account_id, match_id)` constraint.
6. Refresh champion mastery and the account's last-sync timestamp.
7. A single unreadable match does not abort the entire sync.

The sync is idempotent and cached. The UI reads cached data; it does not call Riot directly.

## Configuration

Server environment:

```dotenv
RIOT_API_KEY=your-riot-developer-key
RIOT_REGIONAL_ROUTE=americas
RIOT_PLATFORM_REGION=na1
```

The key is sent only in the server's `X-Riot-Token` header. It is redacted from logs and never included in diagnostics.

## Rate limits and retries

- Requests time out after 15 seconds.
- HTTP 429 is retried up to two times using `Retry-After`, capped at 5 seconds.
- 401/403 are surfaced as a configuration error, not retried.
- 404 is a normal "not found" result.
- A short delay is inserted between match detail requests to remain polite.

## Data Dragon

The server prewarms Data Dragon and caches the resolved version and static maps in PostgreSQL. If the network is unavailable, protected pages fail closed with a retry gate rather than showing invented champion or item data.

## Local client boundary

The desktop can detect whether Riot Client or League Client processes are visible. The observation path and the opt-in autopilot path are separate:

- Observation path: no lockfile reading, no local API calls, no credential extraction, no injection, hooking, or memory access.
- Opt-in autopilot path: local LCU only; reads the local app port and remoting token, calls `127.0.0.1`, keeps credentials in the main process, and performs only the modules the user armed.
- Rune application is not implemented.

The `league-client-local` bridge adapter reports `blocked_policy` until Riot approves a supported integration. The opt-in autopilot is intentionally surfaced outside that adapter with an explicit warning and a master arm switch. Process detection alone never produces `CLIENT_READY`, a session, or an account identity. The AFK guard is OS-level input, not injection/hooking, and is off by default; leaver/dodge restrictions are read from local lobby/session state and shown as a badge.

## Diagnostics

The diagnostics payload includes:

- backend URL and latency;
- SSE connection state and cursor;
- adapter health;
- local process detection and install hints;
- recent normalized events.

It explicitly excludes tokens, cookies, API keys, LCU remoting credentials, and raw Riot responses.

## Testing without a Riot key

Set `riotApiKey` to an empty string in tests. The server must return `503 riot_not_configured` for optional Riot endpoints, and the desktop must not ask the user for a key. This is covered by the server integration test.

## Production checklist

- Riot developer application approved for the requested endpoints.
- Key scoped to the server and rotated on a schedule.
- Riot Sign-On approval before claiming verified ownership.
- Rate-limit budget sized for concurrent users.
- Data Dragon cache warm and monitored.
- No local-client integration enabled without explicit Riot policy approval.
- LCU autopilot remains off by default, local-only, and documented as unsupported.
