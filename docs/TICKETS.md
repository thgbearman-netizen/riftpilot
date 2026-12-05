# RiftPilot Implementation Tickets

Status values: TODO, BLOCKED, IN_PROGRESS, DONE.
Reference docs: `docs/API.md`, `docs/BACKEND_CONFIGURATION.md`, `docs/ARCHITECTURE_ROADMAP.md`.

## Release rule

One ticket at a time, one focused diff, tests green, RUNLOG row, then next ticket.
No ticket is DONE without its acceptance tests and a verifiable artifact.

## Decision register

| ID | Decision | Needed by |
|---|---|---|
| D1 | S3 or Cloudflare R2; bucket/domain; quarantine/public prefixes | RIFT-007 |
| D2 | Virus scanning provider (ClamAV self-host vs managed) | RIFT-007 |
| D3 | LiveKit self-hosted vs LiveKit Cloud; domain/TLS owner | RIFT-006 |
| D4 | TURN strategy: LiveKit built-in TURN first, coturn only if needed | RIFT-006 |
| D5 | Apple Developer ID + notarization credentials | RIFT-008 |
| D6 | Windows signing provider (Azure Trusted Signing / EV cert) | RIFT-008 |
| D7 | Whether to initialize Git and require PR-based commits | RIFT-000 |

---

## RIFT-000 — Repository/CI foundation

Priority: P0 prerequisite for the requested commit/PR/release flow.
Status: BLOCKED — `/Users/abd/riftpilot` is not a Git repository.

Goal: put the project under version control and make every change traceable.

Acceptance criteria:
- `git init` with a documented default branch.
- `.env`, signing material, uploads, release artifacts, and generated files ignored.
- CI can run `pnpm typecheck`, `pnpm test`, and a focused E2E smoke.
- No secret is committed.

Tests:
- `git status` clean after checkout.
- Secret scan of the first commit.
- CI on a pull request.

Decision: D7.

---

## RIFT-001 — Deny-by-default permission registry and can() enforcement

Priority: P0.
Dependencies: RIFT-000 (for traceable delivery), existing `PermissionService`.
Status: TODO — currently only channel view/send/pin are wired; most routes/gateway events are not declared.

Goal: every REST route and gateway event declares a permission resource requirement; undeclared operations are rejected automatically.

Implementation:
- Add a single registry in `apps/server/src/security/registry.ts`:
  - `route(method, path, { perm, resource })`
  - `event(type, { perm, resource })`
  - explicit `public` and `authenticatedOnly` declarations.
- REST middleware resolves the required permission from the registry and checks `can(user, perm, resource)`.
- Gateway dispatcher calls the same resolver before dispatch and before subscription replay.
- Outbound events are filtered per recipient using `VIEW_CHANNEL` and event-specific permissions.
- Re-check permission on role/overwrite/member changes; invalidate cached decisions.
- Deny by default if a route or event has no declaration.

Files likely touched:
- `apps/server/src/lib/permission-service.ts`
- `apps/server/src/lib/permissions.ts`
- new `apps/server/src/security/registry.ts`
- `apps/server/src/app.ts`
- all `modules/*/routes.ts`
- `gateway/ws-server.ts`
- `lib/realtime.ts`
- permission tests.

Acceptance criteria:
- No route or event is unclassified.
- A non-member receives `403/404` on every channel/message resource.
- A member without `VIEW_CHANNEL` receives no SSE/WS message events for that channel.
- A member without `SEND_MESSAGES` is rejected by REST and gateway typing.
- Role/overwrite change takes effect without restart or stale cache.
- Deny-by-default test fails when a declaration is removed.

Tests:
- Registry coverage test enumerating registered routes/events.
- IDOR matrix: owner, admin, moderator, member, outsider × channel private/public × read/send/pin/manage.
- WS outbound leak test for private channel.
- SSE outbound leak test.
- Cache invalidation test.

---

## RIFT-002 — Roles API

Priority: P0 after RIFT-001.
Status: TODO.

Goal: server API for role CRUD, permission updates, ordering, assignments, and channel overwrites.

Endpoints:
- `GET /v1/communities/:communityId/roles`
- `POST /v1/communities/:communityId/roles`
- `PATCH /v1/communities/:communityId/roles/:roleId`
- `DELETE /v1/communities/:communityId/roles/:roleId`
- `PATCH /v1/communities/:communityId/roles/order`
- `POST /v1/communities/:communityId/members/:userId/roles/:roleId`
- `DELETE /v1/communities/:communityId/members/:userId/roles/:roleId`
- `GET/PUT /v1/communities/:communityId/channels/:channelId/overwrites`

Rules:
- Only edit roles below the actor’s highest role.
- Only grant permissions the actor holds.
- Owner role cannot be deleted or assigned away.
- Reorder and overwrite changes invalidate permission cache.
- Audit every mutation.

Acceptance:
- Role CRUD works with owner/admin hierarchy.
- A moderator cannot grant admin/ban/admin bits.
- Role deletion removes assignments and invalidates permissions.
- Channel overwrite changes affect access immediately.

Tests:
- Role CRUD matrix.
- Permission-grant escalation attempts.
- Hierarchy tests.
- Audit assertions.

---

## RIFT-003 — Role-management UI

Priority: P1 after RIFT-002.
Status: TODO.

Goal: finish the community settings role surface.

UI:
- Roles list with drag-to-reorder.
- Permission toggle grid grouped by category, generated from shared enum.
- Members tab with role assignment/removal.
- Channel overrides tab with allow/neutral/deny per role/member.
- Empty/loading/error states.
- Keyboard and screen-reader labels.

Acceptance:
- UI and API enum are generated from the same source.
- Toggles disable permissions the actor cannot grant.
- Reordering is persisted and visually stable.
- Private-channel override changes are reflected in the channel list.

Tests:
- Playwright role create/edit/reorder/assign/remove.
- Accessibility labels.
- 760/1024/1440 no overflow.
- Screenshot before/after.

---

## RIFT-004 — LiveKit + TURN voice path

Priority: P1.
Status: BLOCKED by D3/D4 and infrastructure.
Decision: prefer LiveKit built-in TURN before adding coturn; add coturn only if relay tests require it.

Goal: SFU-backed voice/video with token-minted joins and no ghost participants.

Tasks:
1. Docker Compose/Helm for LiveKit.
2. TLS reverse proxy for `7880`.
3. Open firewall ports: `7880/tcp`, `7881/tcp`, UDP media range, TURN `3478/udp`, `443/tcp` if TURN/TLS enabled.
4. Backend `POST /v1/voice/channels/:id/join` with `CONNECT` check, room cap, 10-minute token, `{url,token,iceServers}`.
5. Redis voice state and `VOICE_STATE_UPDATE`.
6. LiveKit webhooks for join/leave cleanup.
7. Server mute/deafen via SFU permissions.
8. Client device picker, speaking ring, volume, reconnect/ICE restart.
9. DM calls: ring/accept/decline/45s timeout/missed-call message.

Acceptance:
- Two authenticated users join the same room and hear each other.
- TURN-only and TCP-only paths work.
- Webhook removes ghost users after forced client termination.
- Tokens expire and cannot join unauthorized rooms.
- Mute/deafen/server-mute enforced by SFU.

Tests:
- Token/cap/permission tests.
- Trickle ICE relay test.
- macOS/Windows network switch.
- Two-client media test.

---

## RIFT-005 — Presigned uploads + scanning

Priority: P1.
Status: BLOCKED by D1/D2.
Current: base64 upload + local disk; attachment URL signature; Sharp normalizes images.

Goal: direct-to-storage upload with quarantine, magic-byte scanning, metadata stripping, and clean/public promotion.

Flow:
1. Client requests upload.
2. Server checks `ATTACH_FILES`, size, MIME allowlist, rate limit.
3. Server returns presigned PUT for quarantine prefix.
4. Client PUTs directly to S3/R2.
5. Client calls complete or a queue worker observes the object.
6. Worker checks magic bytes, scans (ClamAV or managed), strips EXIF.
7. Worker promotes clean object, marks attachment ready; deletes/flags infected.
8. Serve via CDN/signed GET; non-media uses `Content-Disposition: attachment`.
9. Cleanup abandoned uploads.

Acceptance:
- No large file passes through Fastify.
- SVG/polyglot/MIME mismatch rejected.
- Infected object never becomes publicly readable.
- Signed URL expiry and key ownership enforced.
- Retention removes orphan and expired objects.

Tests:
- Presign validation, expiry, replay.
- Magic-byte mismatch.
- Scan pending/clean/quarantine.
- Path traversal/key ownership.
- Orphan cleanup.

---

## RIFT-006 — Desktop CI, signing, and release validation

Priority: P0 for releases.
Status: BLOCKED by D5/D6 and RIFT-000.

Goal: CI-built Mac/Windows artifacts on every release; no stale local builds.

Tasks:
- GitHub Actions `windows-latest` + `macos-latest`.
- Upload macOS arm64/x64 DMG/ZIP; Windows x64 NSIS/portable.
- macOS sign + notarize + `spctl --assess`.
- Windows code signing.
- Checksums and release notes.
- Install smoke test on clean VMs.

Acceptance:
- A tag produces both OS artifacts from clean runners.
- macOS passes Gatekeeper; Windows SmartScreen warning is removed by signing.
- Install → launch → login → mic/camera permission prompts → uninstall passes.
- Build fails if typecheck/tests fail.

Tests:
- CI run linked in RUNLOG.
- Checksum verification.
- Clean-VM install checklist.

---

## Suggested execution order

1. RIFT-000 repository/CI foundation
2. RIFT-001 permission registry + can() enforcement
3. RIFT-002 roles API
4. RIFT-003 roles UI
5. RIFT-005 uploads (after storage/scanner decisions)
6. RIFT-004 LiveKit
7. RIFT-006 signed desktop release pipeline

## Global definition of done

- Tests/lint/typecheck pass.
- Permission matrix and IDOR tests pass.
- 760/1024/1440 screenshots for UI tickets.
- Installed app check for release tickets.
- RUNLOG row.
- No secret or generated artifact committed.
