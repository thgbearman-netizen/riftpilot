# Architecture

## Runtime topology

```text
Electron main process
  - secure BrowserWindow and CSP
  - preload bridge with narrow IPC
  - ServerClient -> Fastify API over HTTPS or loopback HTTP
  - RealtimeClient -> SSE event stream with cursor replay
  - GoogleOAuthClient -> system browser + loopback + PKCE
  - LocalBridge -> backend health + local process detection
  - TokenStore -> OS-encrypted refresh token and SSE cursor

Fastify API
  - Auth (Google ID token verification, desktop codes, refresh rotation)
  - Users, friends, conversations, communities, presence
  - Riot accounts, Match-V5 cache, champion insights
  - Analysis and rune presets
  - Data Dragon cache
  - PostgreSQL (Drizzle schema and SQL migrations)
  - Redis (rate limits, presence, SSE fan-out)
  - SSE event retention and replay

Desktop renderer
  - React 19, TypeScript, Vite, Tailwind, Radix, Zustand, TanStack Query
  - Hash-based routing inside the Electron file URL
  - Pages share AppShell, sidebar, command palette, and query cache
```

## Identity model

The desktop identity is the RiftPilot profile created from Google OIDC. The current Discord-first UI does not ask users to link a Riot identity and does not accept a Riot API key.

Two records remain deliberately separate:

1. **RiftPilot user** — Google subject, display name, handle, profile, preferences.
2. **Local client process** — evidence that a Riot or League process is running. It never implies a signed-in account or a gameplay session.

Optional backend Riot account tables and endpoints remain in the codebase for future approved integrations, but they are not part of the desktop identity flow and are hidden from navigation.

## Authentication flow

1. Desktop starts a loopback callback and opens the system browser.
2. Backend creates a short-lived OAuth transaction with PKCE and state.
3. Google redirects to the backend callback.
4. Backend verifies the Google ID token and creates a one-time desktop code.
5. Desktop exchanges the code for an access/refresh token pair.
6. Refresh tokens rotate in a family; reuse revokes the family.
7. The desktop stores only the refresh token, encrypted by Electron `safeStorage`.

There is no password login and no Riot password handling.

## Realtime flow

- The API writes an event to `stream_events` for each audience user.
- Redis pub/sub fans the event to connected SSE clients.
- Desktop persists the last event ID and sends `Last-Event-ID` on reconnect.
- React Query invalidates messages, friends, presence, communities, and unread counts from event types.

## Riot data flow

Backend Riot endpoints exist for an approved future workflow: Account-V1 lookup, Summoner-V4/League-V4 enrichment, Match-V5 sync, mastery caching, and Data Dragon normalization. They are not exposed in the current desktop UI, and the desktop never asks for a Riot key.

The visible Riot surface is local process detection. The bridge reports whether a Riot or League process is visible and never reads lockfile credentials or calls the unsupported local client API. Gameplay automation is intentionally absent.

## Attachments and channel management

- Message attachments are uploaded through the authenticated API, validated by magic bytes, size-capped, and served from the API uploads origin.
- Attachments are channel-scoped by the message membership checks and are stored as structured JSON on the message row.
- Community owners/admins can rename or delete channels from a right-click context menu. Renames and deletes publish realtime community events.

## Data model

Core PostgreSQL tables include `users`, `sessions`, `friendships`, `communities`, `community_members`, `channels`, `conversations`, `conversation_members`, `messages`, `stream_events`, `riot_accounts`, `riot_matches`, `cache_entries`, `oauth_transactions`, and `desktop_auth_codes`. SQL migrations live in `apps/server/drizzle/`.

## Security boundaries

- Renderer: no Node integration, context isolation, sandbox, strict CSP, denied navigation/window creation.
- Preload: explicit IPC methods only; no arbitrary filesystem or shell access.
- Main: validates IPC payloads with Zod; allowlists external hosts; bounds diagnostics.
- API: Zod validation, auth guards, ownership checks, rate limits, Helmet, CORS restrictions, redacted logs.
- Data: refresh tokens hashed server-side; desktop token encrypted by the OS; no Riot credentials stored.
