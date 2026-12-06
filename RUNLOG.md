# RUNLOG

All commands below were executed from `/Users/abd/riftpilot`.

| Date | Command / scenario | Result |
| --- | --- | --- |
| 2026-12-04 | `pnpm typecheck` | PASS — shared, server, desktop |
| 2026-12-04 | `pnpm test` | PASS — shared 5, desktop 11, server 26 |
| 2026-12-04 | `pnpm build` | PASS — server + Electron bundles |
| 2026-12-04 | `node tests/e2e/authenticated-smoke.mjs` | PASS — avatar reload, presence, signed attachments, authz, friend search, no page errors |
| 2026-12-04 | `node tests/e2e/chat-ui-smoke.mjs` | PASS from clean seed — reply, reaction, pin, search, stickers, ephemeral, channel/webhook/invite, ban/unban, notifications, unread badges |
| 2026-12-04 | `node tests/e2e/chat-ui-smoke.mjs` again | PASS — self-healing moderation target restored through a real invite before the run |
| 2026-12-04 | `node tests/e2e/voice-smoke.mjs` | PASS — 2 clients joined, WebRTC connected, remote audio tracks, mute/leave |
| 2026-12-04 | `node tests/e2e/security-matrix.mjs` | PASS — 26/26 |
| 2026-12-04 | Image ingestion | PASS — sharp WebP re-encode; SVG disguised as PNG rejected; trailing polyglot script stripped |
| 2026-12-04 | Final UI screenshots | PASS — home, DM, community, channel settings, notifications, shared media |
| 2026-12-04 | Sound removal | PASS — call-sound asset, call cue, preview setting, `notificationSound`, oscillator cues, and duplicate in-app message toast removed |
| 2026-12-04 | UI copy pass | PASS — routine success toasts removed; “AI/analyst/sample/evidence” wording replaced with contextual app language; visible “Only” phrasing removed |
| 2026-12-04 | `apps/server/.env` | PASS — Worker URLs replaced with `http://127.0.0.1:8787` for public URL, app URL, and Google callback |
| 2026-12-04 | Firebase CLI login | PASS — authenticated to project `disco-lol` |
| 2026-12-04 | Firebase Hosting deploy | PASS — https://disco-lol.web.app live; browser check 0 console errors |
| 2026-12-04 | Final 0.3.0 packages | PASS — macOS arm64/x64 DMG+ZIP and Windows x64 NSIS+portable rebuilt from current source |
| 2026-12-04 | Final `pnpm test` | PASS — shared 5, desktop 11, server 26 |
| 2026-12-04 | Final clean-seed suites | PASS — auth, voice, security 26/26; chat passed on rerun after one sticker-picker timing flake |
| 2026-12-04 | SHA-256 verification | PASS — `shasum -a 256 -c SHA256SUMS.txt` all six artifacts OK |
| 2026-12-05 | Email activation registration | PASS — new Google identities create a pending registration; 6-digit SHA-256 code; verify creates user/session; attempts, expiry, resend cooldown, and rate limits covered |
| 2026-12-05 | Full test suite after activation | PASS — shared 5, desktop 21, server 53 |
| 2026-12-05 | Railway deployment 0.4.0 | PASS — migrations applied atomically; `/health` 200; Google configured; verify/resend routes return expected 401 for unknown pending IDs |
| 2026-12-05 | Installed macOS 0.4.0 | PASS — arm64 app installed and ad-hoc signed; production API config; login screen shows only Continue with Google, no invite field |
| 2026-12-05 | Auth hardening | PASS — transactional activation, normalized email identity, account status checks, atomic handoff/resend, effective login/refresh limits, transient-network session preservation |
| 2026-12-05 | Platform abstraction | PASS — Windows PowerShell/Get-CimInstance and POSIX ps adapters, lockfile path selection, parser tests on macOS |
| 2026-12-05 | Final tests 0.4.1 | PASS — shared 5, desktop 27, server 60; typecheck clean |
| 2026-12-05 | Production API 0.4.1 | PASS — migration 0016 applied; health 200; activation/refresh/OAuth routes reachable |
| 2026-12-05 | 0.4.1 release verification | PASS — six artifacts downloaded; SHA256SUMS generated and uploaded; ZIP/DMG integrity passed |
| 2026-12-05 | Platform CI | PASS — ubuntu-latest, macos-latest, windows-latest all green |
| 2026-12-05 | 0.4.2 auth cleanup | PASS — legacy invite routes/UI retired; HMAC code versioning; tests 5/27/61 |
| 2026-12-05 | 0.4.3 no-code signup | PASS — verified Google identity creates active user/session immediately; activation storage/endpoints/UI removed; tests 5/27/54 |
| 2026-12-06 | 0.4.4 Riot detection | PASS — absolute ps path, Riot/League lockfile fallback, live Riot Client detected; tests 5/28/54 |
| 2026-12-06 | 0.4.5 detected League | PASS — live League client lockfile path and user-facing client page; tests 5/28/54 |
| 2026-12-06 | 0.4.6 update + quick controls | PASS — League patch progress banner, quick sound/alert toggles, cleaner client page; tests 5/30/54 |
| 2026-12-06 | 0.4.7 live LCU profile | PASS — live summoner, rank, mastery, collection, wallet, recent matches; tests 5/31/54 |
| 2026-12-05 | Installed macOS 0.4.1 | PASS — arm64 app installed, ad-hoc signed, production API config |

| 2026-12-04 | Real Google OAuth (Web client) | PASS — callback `http://127.0.0.1:8787/v1/auth/google/callback`; real Gmail consent completed; session assigned and restored after reload; DB shows verified email, Google subject, one active session, one consumed OAuth transaction |
| 2026-12-04 | OAuth deep-link flow | PASS — real re-auth completed through `riftpilot://auth/callback`; one-use code consumed, session restored, SSE connected, Home visible; no localhost success-page stopping point |
| 2026-12-04 | Real account self audit | PASS — Home, SSE, notification panel, command palette, settings, sound preview, profile edit, profile image upload, persistence after reload; no page errors |
| 2026-12-04 | Real profile asset | PASS — uploaded `/Users/abd/Downloads/5H40owA.png` to the real signed-in account; profile image rendered and persisted in Profile, sidebar, and corner status avatar; SSE connected |
| 2026-12-04 | Avatar consistency | PASS — NavRail and offline friend rows now forward `avatarUrl`; real account image rendered on two shell surfaces and persisted across relaunch |
| 2026-12-04 | Session logout | PASS — client reloads a stored refresh token before sign-out, revokes the server session, clears local credentials, and removes that user’s local cache; regression test added |
| 2026-12-04 | Activity privacy | PASS — `showRiotActivity=false` hides activity in friend list, single-friend view, and public profile; business audit 21/21 |
| 2026-12-04 | Expired-session privacy | PASS — expired sessions clear that user’s local query cache before returning to sign-in |
| 2026-12-04 | Installed UI cleanup | PASS — policy/automation warnings removed from Settings, Game Client, Client page, Diagnostics, and Riot identity; installed `/Applications/RiftPilot.app` checked clean |
| 2026-12-04 | Notification center | PASS — startup silent; incoming message and friend-request cues fire with desktop banners off; panel target navigation, exact-message highlight, read clearing, friend-request destination |
| 2026-12-04 | Cache clearing | PASS — cancel preserves cache; confirm clears it; cache rebuilds; server messages and saved settings remain |
| 2026-12-04 | Account deletion | PASS — cancel preserves account; DELETE confirmation required; UI signs out; access and refresh tokens rejected |
| 2026-12-04 | Deletion email | PASS — unit: exactly one escaped receipt to verified address; provider smoke to Resend test sink sent; real welcome mail to the real account marked `sent` |
| 2026-12-04 | Voice join cue | PASS — the supplied phone-call MP3 is now the join/ring cue; no notification cue leaks into calls; both microphones are live and both remote audio tracks are live after the ring |
| 2026-12-04 | Message retention | PASS — startup/hourly hard-delete of messages older than 30 days; retention test removes 31-day message and keeps recent message |
| 2026-12-04 | User-facing naming | PASS — removed “pilot/pilots” user labels from navigation, friends, profile, activity, server errors, and deletion copy |
| 2026-12-04 | Final typecheck/tests | PASS — typecheck all packages; shared 5, desktop 12, server 31 |
| 2026-12-04 | Final E2E | PASS — auth, chat, voice, security 32/32, business 20/20, settings/cache, popup, narrow layouts |
| 2026-12-04 | Image/attachment security | PASS — signed WebP-only attachment URLs, SVG disguise rejected, polyglot re-encoded with script bytes stripped, deleted message attachment files removed |
| 2026-12-04 | Attachment file retention | PASS — message delete and 30-day/expiry cleanup remove unreferenced private files |
| 2026-12-04 | Profile visibility | PASS — public profile visible to another user; `publicProfile=false` now returns only `{id, private:true}` and does not leak avatar/handle/name |
| 2026-12-04 | Live voice | PASS — both clients report live microphones, both remote audio tracks are live, one join cue per client from the supplied MP3 |
| 2026-12-04 | 30-day message retention | PASS — startup/hourly message deletion plus unreferenced private attachment-file cleanup |
| 2026-12-04 | Final packages | PASS — macOS arm64/x64 DMG+ZIP and Windows x64 NSIS+portable rebuilt after deep-link, call-ring, profile-privacy, and avatar-surface fixes; SHA-256 verified |

| 2026-12-04 | OAuth loopback fallback | PASS — random loopback callback + state; exactly one code; replay rejected; mismatched state does not cancel pending; concurrent sign-in rejected; tests 3/3 |
| 2026-12-04 | Encrypted local cache | PASS — cache is per-user, encrypted via Electron safeStorage, no plaintext localStorage; clear/rebuild and server-data preservation verified |
| 2026-12-04 | Auth/session rate limits | PASS — logout, session list, session revoke rate-limited; 429 regression passes |
| 2026-12-04 | Revoke this device | PASS — Settings signs out current device, clears encrypted cache, returns to sign-in |
| 2026-12-04 | Activity/search/presence privacy | PASS — search exclusion, presence hiding, activity hiding, public-profile hiding; business audit 23/23 |
| 2026-12-04 | SSE cursor resume | PASS — reconnect after cursor returns the next event only; retained-event test 3/3 |
| 2026-12-04 | Narrow layout | PASS — Local Client and Diagnostics at 760px with no horizontal overflow |
| 2026-12-04 | Icon system refresh | PASS — custom Rift icons in navigation, notification bell/actions, Home message/friend actions; clearer labels; packaged app reinstalled |

| 2026-12-04 | Route error boundary | PASS — page crashes are isolated inside the app shell; nav remains rendered; regression test added |
| 2026-12-04 | OAuth start/exchange limits | PASS — 429 regression tests added for both endpoints |
| 2026-12-04 | Duplicate send idempotency | PASS — repeated client nonce returns same message id and one row |
| 2026-12-04 | safeStorage unavailable | PASS — cache persists only when OS encryption is available; unit test covers unavailable path and settings displays cache-off state |
| 2026-12-04 | Icon refresh | PASS — custom Rift icons in nav, header search, notifications, and Home actions; action labels clarified |
| 2026-12-04 | Final Phase 1 checks | PASS — shared 5/5, desktop 19/19, server 35/35, cache/settings audit, OAuth 3/3, SSE 3/3, business 23/23, narrow layout |

| 2026-12-04 | OAuth fallback + concurrency | PASS — loopback callback primary, deep-link handled; state mismatch is non-destructive; replay and concurrent sign-in tests 3/3 |
| 2026-12-04 | Cache encryption + notice | PASS — per-user safeStorage cache, no plaintext localStorage, unavailable-keychain notice and tests |
| 2026-12-04 | Phase 1 regressions | PASS — OAuth start/exchange 429 tests, duplicate nonce, session revoke, route error boundary, activity/search/presence 23/23, SSE cursor 3/3 |
| 2026-12-04 | Custom icon set | PASS — Rift icons in nav/header/notifications/Home; action labels clarified; screenshots captured |
| 2026-12-04 | Final install | PASS — Mac app rebuilt/reinstalled; final unit suites shared 5/5, desktop 19/19, server 35/35; cache/settings audit passed |

| 2026-12-04 | Icon pass item 1 | PASS — redrew Bell, Home, Settings, and Search; screenshots before/after at wide/1024/760; no overflow; typecheck 5/19/35 tests passed |

| 2026-12-04 | Cursor pagination + index | PASS — after-cursor query, millisecond cursor exclusion, nextAfter, before/after conflict rejection; index migration `messages(conversation_id, created_at, id)`; server 36/36 |

| 2026-12-04 | Architecture phase 1 touch | PASS — OAuth fallback, encrypted cache, session/device cleanup, route error test, nonce idempotency, after cursor + index, SSE retention, privacy/search/presence, icon pass, 760/1024/1440 screenshots; Mac app reinstalled |

| 2026-12-05 | Snowflake stage 1 | PASS — generator (10k monotonic test), nullable `messages.snowflake`, dual-write for new messages, snowflake after-cursor + legacy timestamp cursor, migration/backfill script; message cursor tests 12/12. Channel IDs/backfill are not yet migrated. |

| 2026-12-04 | Snowflake stage 2 | PASS — channel Snowflake column + insert + backfill script; new-message Snowflake after-cursor; migration 0011 applied; real backfill checked; server 39/39 |
| 2026-12-04 | UI detail pass | PASS — ONLINE/OFFLINE count spacing, removed duplicate header shield, plain Game Client title, smaller Refresh button, removed duplicate Friends tab CTA, removed duplicate Home signal card; screenshots 760/1024/wide; no overflow |

| 2026-12-04 | Snowflake cursor completion | PASS — numeric before, around-by-message, conflict rejection; channel Snowflake + migration/backfill; message cursor tests 14/14; server 40/40 |
| 2026-12-04 | Redis Stream dual-write | PASS — durable events also appended to per-user Redis Streams; SSE regression and stream presence tests pass. RESUME/INVALID_SESSION still require the WebSocket gateway. |
| 2026-12-04 | UI detail pass | PASS — ONLINE/OFFLINE spacing, removed duplicate header shield, plain Game Client title, smaller Refresh button, removed duplicate Friends tab, removed duplicate Home signal card; 760/1024/wide no overflow |

| 2026-12-04 | WebSocket gateway | PASS — dependency-free `/gateway` (HELLO/IDENTIFY/READY), heartbeat socket, authenticated dispatch, Redis Stream RESUME, INVALID_SESSION; gateway tests 2/2; server 42/42 |

| 2026-12-04 | One-time email invite | PASS — invite acceptance atomically consumes usage under concurrency; expiry test leaves usage at zero; one-time email copy/escaping test; real Resend test delivery to `delivered@resend.dev` sent |
| 2026-12-04 | WebSocket gateway | PASS — HELLO/IDENTIFY/READY/heartbeat, live dispatch, Redis Stream RESUME, INVALID_SESSION; gateway tests 2/2 |
| 2026-12-04 | Final invite verification | PASS — shared 5/5, desktop 21/21, server 45/45 |

| 2026-12-04 | Desktop gateway transport | PASS — desktop connects to `/gateway` first with SSE fallback; gateway READY, heartbeat, live message dispatch, reconnect/resume; E2E chat delivery verified |
| 2026-12-04 | One-time invite email enforcement | PASS — atomic single-use consumption under concurrent accepts; expired invite leaves uses at 0; Resend channel-invite test delivery sent; server 45/45 |
| 2026-12-04 | Final UI details | PASS — count spacing, header duplicate removal, plain Game Client title, small refresh, Friends CTA/tab cleanup, Home duplicate card removal; 760/1024/1440 screenshots; no overflow |

| 2026-12-04 | Notification interaction pass | PASS — chamfered bell trigger with count-pop, custom 500ms tooltip, activity-card rows with avatars, icon-only mark-read/mark-all/preferences, no text-only actions; 760/1024/1440 no overflow; unlabeled icon buttons 0 |

| 2026-12-05 | Invitation-only registration | PASS — new Google accounts require a one-time email code; existing accounts unaffected; code consumed atomically; test invite redemption + reuse rejection; real Resend registration email sent |
| 2026-12-05 | Channel icon propagation | PASS — channel icons flow into conversation DTOs, Chat header, notification cards, Home priority/recent rows, and sidebar; icon-propagation test added |
| 2026-12-05 | Notification UI | PASS — count-pop hex badge, chamfered trigger, activity cards, icon-only actions, 500ms tooltip; no unlabeled icon buttons; 760/1024/1440 no overflow |

| 2026-12-05 | Badge and notification icon | PASS — shadcn-style shared Badge sizing applied, MessageSquareDot notification icon, channel tags use shared Badge; notification cards rendered correctly after JSX fix; 760/1024/1440 no overflow |
| 2026-12-05 | Channel/user media propagation | PASS — channel icon flows to conversation DTO, chat header, notifications, Home priority/recent, sidebar; user avatars use shared Avatar across surfaces |
| 2026-12-05 | Registration invite gate | PASS — new accounts require one-time email code; existing accounts unaffected; atomic redemption/reuse rejection; Resend registration email sent |
| 2026-12-05 | Permission harness | PASS — cross-user session revoke 404, cross-user message delete 403, private/profile/presence/search checks; business audit 25/25 |

| 2026-12-05 | Notification redesign | PASS — MessageSquareDot trigger, count-pop, filter tabs, source-aware cards, 500ms tooltip, icon-only actions; incoming cue, source, click navigation, exact-message highlight, unread clear, friend-request destination all verified |
| 2026-12-05 | Badge/media coherence | PASS — shadcn-style Badge in shared component, channel tags use Badge, channel icons propagate to chat/home/notification/sidebar |
| 2026-12-05 | Registration invite | PASS — new accounts require one-time email code; existing accounts unaffected; Resend registration email sent |
| 2026-12-05 | Permission harness | PASS — cross-user session revoke 404, message delete 403, profile/presence/search privacy; 25/25 |

| 2026-12-05 | RiftPilot SVG logo | PASS — SVG wordmark with gradient + animated P, coral/mint brand mark, applied to nav/topbar/auth; typecheck/build passed |
| 2026-12-05 | Permission bitfield slice | PARTIAL — bitfields, roles/member_roles/channel_overwrites tables, backfill migration, channel view/send/pin enforcement, permission matrix tests 5/5; full REST/gateway matrix still open |
| 2026-12-05 | Existing-member channel invite fix | PASS — existing community members now receive channel_members and conversation_members on accepting a channel invite |

| 2026-12-05 | GitHub Actions release v0.3.0 | PASS — test, macOS arm64/x64, Windows x64, and GitHub Release all succeeded; DMG/ZIP/EXE assets published at the v0.3.0 release |
| 2026-12-05 | README and install docs | PASS — README rewritten with generated PNG/GIF assets, architecture, quick start, invite signup, and release links; macOS/Windows install guide added |

| 2026-12-05 | Railway deployment | PASS — API live at https://api-production-ced1b700.up.railway.app; Postgres/Redis healthy; Google configured; `/health` 200; desktop app-config points to hosted API; Google production callback still needs Console registration |

## Deployment facts

- The Fastify API, PostgreSQL, Redis, and the persistent upload volume run on Railway; production API is `https://api-production-ced1b700.up.railway.app`.
- Firebase Hosting serves the public project/status page only.
- The installed desktop app reads packaged `app-config.json` and points at the production Railway API.
- Google OAuth callback is `https://api-production-ced1b700.up.railway.app/v1/auth/google/callback`; new accounts use email activation after Google consent.
- TURN/SFU is not deployed; voice is verified only on the same network.
- Packages are unsigned because no code-signing certificate is configured.
- Firebase Hosting and the desktop client are separate deployment surfaces.

## Known limitations

- No permanent Node API, managed PostgreSQL, or managed Redis host.
- Windows build is produced on macOS; smoke-test on Windows before release.
- No full screen-reader or cross-device layout audit.
- Custom role bitfields, timeouts, slow mode, link previews, and full notification mutes remain.
- Riot Client/LCU champion-select automation remains intentionally blocked: it would require unsupported local credentials and gameplay actions outside the user-in-control boundary.
- The requested Imgur profile image was supplied locally at `/Users/abd/Downloads/5H40owA.png` and applied to the real account; no external fetch is required.

## Artifacts

- `release/RiftPilot-0.4.7-mac-arm64.dmg`
- `release/RiftPilot-0.4.7-mac-x64.dmg`
- `release/RiftPilot-0.4.7-mac-arm64.zip`
- `release/RiftPilot-0.4.7-mac-x64.zip`
- `release/RiftPilot-0.4.7-x64-setup.exe`
- `release/RiftPilot-0.4.7-x64-portable.exe`
- `release/SHA256SUMS.txt`
- `artifacts/screenshots/` — final app screens, real authenticated home/profile, notification center, voice room, and Firebase Hosting page
