# RiftPilot Backend Architecture Roadmap

Status: planning only. This document does not claim any item below is implemented.

Current baseline:
- REST: Fastify in `apps/server/src/modules`.
- Realtime: authenticated SSE at `/v1/events`, backed by Postgres `stream_events`.
- Persistence: Postgres; UUID primary keys; Redis for presence/rate limits/pub-sub.
- Voice: WebRTC peer signaling today; no SFU/TURN deployment.
- Uploads: base64 API upload, Sharp normalization, private local disk.
- Permissions: current community roles/channel rules; not a Discord-style bigint bitfield.

Rules for every slice:
1. One vertical slice at a time.
2. Ship behind a feature flag.
3. Add migration + rollback note before code.
4. Add focused tests before enabling.
5. Keep the old path readable until the new path has passed an observation window.
6. For UI-affecting slices: screenshots at 760/1024/1440, typecheck, tests, RUNLOG row.

---

## 1. Snowflake IDs and cursor pagination

### Decision
Do not rename or replace UUID primary keys in one migration. Add sortable IDs as additive columns, dual-write them, and move cursor APIs to the new value behind a flag.

### Data model
- `lib/snowflake.ts`: 41-bit timestamp, 10-bit node, 12-bit sequence; BigInt; clock-rollback guard.
- Add nullable `snowflake bigint` to `messages` and `channels` (and only add to other tables when needed).
- Backfill in `created_at,id` order using a deterministic worker.
- Add unique indexes and a non-null constraint only after backfill validation.
- Keep UUID `id` as the public API identifier until clients have migrated.

### REST cursor
- Add opaque cursor `base64url({createdAt,snowflake})`.
- Support `before`, `after`, `around`, `limit<=100`.
- Response: `nextBefore`, `nextAfter`, optional `around`.
- Validate `before` + `after` conflict.
- Existing timestamp cursors remain as a compatibility fallback for one release.

### Migration phases
1. Add columns/indexes; dual-write new rows.
2. Backfill old rows in batches; verify counts and ordering.
3. Switch reads/writes for a test cohort.
4. Enforce non-null; remove fallback after telemetry.

### Tests
- 10k snowflake monotonicity/uniqueness.
- Clock rollback behavior.
- UUID->snowflake backfill order equals `created_at,id`.
- before/after/around boundaries; no duplicate and no gap at equal timestamps.
- query plan uses `(conversation_id, created_at, id)` or new index.
- API backward compatibility for existing timestamp cursor.

### Rollback
- Drop new columns/indexes only after confirming no reader depends on them.
- Keep UUID IDs and old cursor path until cutover commit.

---

## 2. WebSocket gateway

### Decision
Add a gateway alongside SSE. Do not remove SSE until clients have run the gateway path for a full release.

### Server
- Add a WS dependency (for example `ws` or `@fastify/websocket`) and a `/gateway` endpoint.
- Envelope: `{op,t,s,d}` with opcodes:
  - 0 DISPATCH, 1 HEARTBEAT, 2 IDENTIFY, 3 RESUME,
  - 7 RECONNECT, 9 INVALID_SESSION, 10 HELLO, 11 HEARTBEAT_ACK,
  - 12 TYPING, 13 PRESENCE_UPDATE, 14 VOICE_STATE_UPDATE.
- IDENTIFY validates access token, session row, and audience.
- READY sends user, communities, DMs, session id, seq.
- Heartbeat interval 30s; drop after two missed; 15s offline grace.
- Max frame size 64KB; per-user event rate limit 120/min; per-IP connect limit.
- Revalidate token/session on the live socket; close with auth-expired on revoke.

### Fan-out
- Redis pub/sub channels: `ch:{channelId}`, `user:{userId}`, `community:{id}`.
- Gateway subscribes only to authorized scopes; re-check permission on subscribe and on event.
- REST writes publish after commit, never before.

### Client
- Add gateway client with exponential backoff, `RESUME {session_id,seq}`, reconnect UI.
- Keep SSE fallback behind a capability flag.
- Move typing, presence, and voice state to gateway; leave message writes on REST.

### Tests
- HELLO/IDENTIFY/READY.
- heartbeat timeout and 2 missed beat drop.
- duplicate IDENTIFY, invalid token, revoked session mid-stream.
- private-channel subscription leak test.
- RESUME gap / INVALID_SESSION.
- 5k-connection soak; fan-out p95 and event lag recorded in RUNLOG.

### Exit
- Gateway and SSE event IDs agree for 24h in local/staging.
- No message writes added to gateway.
- Only then consider removing SSE.

---

## 3. Redis Streams replay / RESUME

### Current
Use existing Postgres `stream_events` for the SSE cursor; do not delete it.

### Plan
- Add per-user Redis Stream `events:{userId}` with `MAXLEN ~ 10000`.
- Dual-write every durable event to Postgres `stream_events` and Redis.
- Gateway `RESUME` reads the Redis stream after `seq`.
- If the gap is larger than `MAXLEN` or the stream is missing, return `INVALID_SESSION` and force REST refetch.
- Ephemeral typing/presence events are not persisted.
- Add stream trimming worker and retention matching event retention.

### Tests
- replay from cursor returns only newer events.
- gap beyond MAXLEN -> INVALID_SESSION.
- process restart + new gateway node resumes.
- duplicate delivery is idempotent client-side by event id.
- Postgres and Redis event counts converge in dual-write window.

### Rollback
- Continue using Postgres replay; Redis stream is additive.

---

## 4. Role bitfields and channel overwrites

### Decision
Add the permission model behind a feature flag; run it in log-only mode before enforcement.

### Schema
- `roles.permissions bigint`, `roles.position`.
- `member_roles` composite key.
- `channel_overwrites(channel_id,target_type,target_id,allow bigint,deny bigint)`.
- Keep current role rows until migration validates.

### Compute order
1. base = `@everyone` OR member roles
2. owner/admin -> all
3. channel overwrite `@everyone`
4. role overwrites (deny then allow by position)
5. member overwrite
6. cache in Redis for 30s, invalidate on role/overwrite/member change.

### Enforcement
- Every REST route and every gateway subscription calls `can(user, channel, perm)`.
- Log-only mode records expected allow/deny; compare to current behavior.
- Then enforce for test communities; then all.
- Private-channel WS/SSE leak is P0; test it explicitly.

### Tests
- permission matrix: roles × overwrites × actions.
- IDOR sweep on all `:id` routes as non-member.
- subscription leak test for private/overwrite channels.
- cache invalidation after role changes.

---

## 5. LiveKit / coturn voice

### Decision
Keep current peer signaling until the SFU path is proven. Feature-flag voice provider: `webrtc-p2p` -> `livekit`.

### Infrastructure
- `docker-compose` with LiveKit and coturn.
- TURN: `use-auth-secret`, UDP 3478, TCP/TLS 443, fixed media port range.
- TLS certificates and firewall documentation.
- Health checks and smoke endpoint.

### Server
- `POST /v1/voice/channels/:id/join`:
  - check `CONNECT`;
  - enforce room cap;
  - create room lazily;
  - mint 10-minute LiveKit JWT with publish/subscribe grants;
  - return `{url,token,iceServers}`.
- Redis voice state; dispatch `VOICE_STATE_UPDATE`.
- LiveKit webhooks are source of truth for join/leave cleanup (no ghost users).
- Mute/deafen/server-mute; server mute changes SFU publish permission.
- DM calls: create/ring/accept/decline/45s timeout/missed-call message.

### Client
- Device picker, mic test, per-user volume, speaking ring, reconnect/ICE restart.
- Clear connecting/connected/reconnecting/failed states.

### Tests
- token expiry/cap/permission.
- TURN-only and TCP-only paths on macOS and Windows.
- SFU webhook cleanup after crash.
- DM ring timeout.
- join success and packet loss metrics.

### Rollback
- Switch provider flag back to P2P; keep room/token APIs additive.

---

## 6. Presigned S3/R2 uploads and scanning

### Decision
Keep base64 upload as fallback; add presign path behind `uploads.provider=local|s3`.

### Server
- `POST /v1/attachments/presign`: MIME/size limits, per-user rate limit, returns `{uploadUrl,key,headers,expiresAt}`.
- S3/R2 adapter signs PUT; local adapter signs a local PUT for development.
- Finalize endpoint records attachment metadata; message send references `attachmentId`.
- Keep Sharp validation after upload/download; reject SVG and oversized images.
- Worker: scan (ClamAV or provider scan), generate thumbnails, set `scan_state`.
- Only send attachments with `scan_state=clean` (or explicit local dev policy).
- Retention worker deletes unreferenced objects and message attachments.

### Schema
- Add `attachments(id,message_id,key,mime,size,width,height,scan_state)`.
- During migration, continue reading legacy JSON attachments.

### Tests
- MIME/size/content-type mismatch.
- presigned URL expiry and replay.
- path traversal/key ownership.
- polyglot/SVG.
- scan pending/quarantine/clean.
- orphan cleanup and 30-day retention.
- large file does not pass through Fastify body limit.

### Rollback
- Keep base64 path; presign feature flag off.

---

## Order of implementation

1. Snowflake columns/backfill + cursor tokens (no public ID break).
2. Redis Streams dual-write, still SSE.
3. WebSocket gateway + client resume.
4. Permission bitfields in log-only, then enforce.
5. LiveKit/coturn behind provider flag.
6. Presigned uploads behind provider flag.
7. Remove old paths only after observation windows.

Do not run two destructive migrations in the same release.

## Global release gates

- typecheck
- unit tests
- API/business audit
- OAuth replay/state tests
- SSE/gateway cursor tests
- IDOR/permission matrix
- 760/1024/1440 screenshots for UI changes
- installed app check
- RUNLOG row with exact test results
