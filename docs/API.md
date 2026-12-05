# RiftPilot API Reference

Generated from the route registrations in `apps/server/src/modules` and `apps/server/src/app.ts`.
Base local URL: `http://127.0.0.1:8787`.

## Conventions

- Authenticated routes require `Authorization: Bearer <access-token>`.
- IDs are UUIDs unless noted. Message rows also carry a numeric `snowflake` as a string.
- JSON errors use `{ "error": "<code>", "message": "<text>" }`.
- `204 No Content` means success without a body.
- Access tokens default to 15 minutes; refresh tokens default to 30 days.
- Rate limits are per Redis key and return HTTP `429` with `retryAfter` in the error response.
- `clientNonce` is an idempotency key for message sends. Reusing it in the same conversation/sender returns the existing message.
- CORS is disabled in production; development allows configured app origins.

## Public endpoints

| Method | Path | Auth | Purpose |
|---|---|---:|---|
| GET | `/health` | No | Process health, DB/Redis, Google/Riot configuration booleans |
| GET | `/v1/config` | No | Public server config (`googleEnabled`, Riot enablement, environment, SSE heartbeat) |
| GET | `/v1/server-config` | No | Same public config through the app server config route |
| GET | `/v1/game-data` | No | Cached Riot game data/version payload |
| GET | `/v1/invites/:token` | No | Channel invite preview; returns `{communityName,channelName,expiresAt,valid}` |
| GET | `/invite/:token` | No | HTML invite landing page with `riftpilot://invite/:token` link |
| GET | `/v1/attachments/messages/:filename?exp=&sig=` | No, signed URL | Signed private attachment download |
| POST | `/v1/webhooks/:webhookId` | Webhook token | Webhook message post; header `x-webhook-token` |

### Signed attachment URL
The URL must be issued by `/v1/uploads/message`; `exp` and `sig` are enforced. Responses are `private, max-age=86400` with `nosniff`.

## Authentication

| Method | Path | Auth | Body / query |
|---|---|---:|---|
| GET | `/v1/auth/google/start` | No | Query: `return_uri` (loopback or `riftpilot://auth/callback`), `state` |
| GET | `/v1/auth/google/callback` | No | Google callback query: `code`, `state`, `error`, `error_description` |
| POST | `/v1/auth/desktop/exchange` | No | `{code}` desktop handoff; one-use |
| POST | `/v1/auth/google` | No | `{idToken, deviceName?}` direct Google id-token login |
| POST | `/v1/auth/refresh` | No | `{refreshToken, deviceName?}`; rotation with reuse detection |
| POST | `/v1/auth/logout` | Yes | `{allDevices?:boolean}` |
| POST | `/v1/auth/registration/verify` | No | `{pendingId, code}`; creates user/session after 6-digit verification |
| POST | `/v1/auth/registration/resend` | No | `{pendingId}`; rotates the activation code |
| GET | `/v1/auth/sessions` | Yes | List sessions; current session marked |
| DELETE | `/v1/auth/sessions/:sessionId` | Yes | Revoke one owned session |

- New accounts require the 6-digit email activation flow. The legacy invitation endpoints are retired.
- The desktop flow uses a loopback callback as primary and `riftpilot://auth/callback` as a deep-link path.
- Google OAuth uses state, PKCE, nonce/audience validation, one-use desktop handoff codes, and encrypted refresh storage on the client.

## Users and presence

| Method | Path | Auth | Body / query |
|---|---|---:|---|
| GET | `/v1/bootstrap` | Yes | Returns user, sessions, Riot accounts, unread count, online friends |
| GET | `/v1/me` | Yes | Current user profile |
| PATCH | `/v1/me` | Yes | Profile/privacy/preferences body (see below) |
| PATCH | `/v1/me/presence` | Yes | `{status:'online'|'idle'|'dnd'|'offline', customStatus?}` |
| PUT | `/v1/me/avatar` | Yes | `{data:base64,contentType:'image/png'|'image/jpeg'|'image/webp'}` |
| DELETE | `/v1/me` | Yes | Deletes account, revokes sessions, anonymizes identity, queues receipt when email verified |
| GET | `/v1/users/:userId` | Yes | Public profile; hidden profile returns only `{id, private:true}` |

`PATCH /v1/me` body:
```json
{
  "displayName": "string, 1..40",
  "bio": "string, <=280",
  "status": "online|idle|dnd|offline",
  "customStatus": "string, <=80",
  "preferredRoles": ["TOP|JUNGLE|MID|ADC|SUPPORT"],
  "favoriteChampions": ["champion-id"],
  "privacy": {
    "publicProfile": true,
    "showPresence": true,
    "showRiotRank": true,
    "allowFriendRequests": true
  },
  "preferences": {
    "density": "comfortable|compact",
    "reduceMotion": true,
    "showRiotActivity": true,
    "shareMatchHistory": false,
    "desktopNotifications": true,
    "notificationSound": true,
    "mentionsOnly": false,
    "theme": "rift-arcade|rift-dark"
  }
}
```

## Friends and blocks

| Method | Path | Auth | Body / params |
|---|---|---:|---|
| GET | `/v1/friends` | Yes | Friends with presence/activity visibility rules |
| GET | `/v1/users/search?q=` | Yes | Search by handle/display name; private profiles excluded |
| POST | `/v1/friends/requests` | Yes | `{userId}` or `{handle}` (exactly one) |
| POST | `/v1/friends/requests/:id/accept` | Yes | Request UUID |
| POST | `/v1/friends/requests/:id/decline` | Yes | Request UUID; `204` |
| DELETE | `/v1/friends/requests/:id` | Yes | Cancel outgoing request; `204` |
| DELETE | `/v1/friends/:userId` | Yes | Remove friend; `204` |
| POST | `/v1/blocks/:userId` | Yes | Block user; `204` |
| DELETE | `/v1/blocks/:userId` | Yes | Unblock user; `204` |

## Conversations and messages

| Method | Path | Auth | Params/body |
|---|---|---:|---|
| GET | `/v1/conversations?kind=direct|channel` | Yes | Conversation summaries |
| GET | `/v1/conversations/unread-count` | Yes | `{count}` |
| GET | `/v1/conversations/by-channel/:channelId` | Yes | Resolve channel conversation |
| GET | `/v1/conversations/:conversationId` | Yes | Conversation metadata |
| GET | `/v1/conversations/:conversationId/messages` | Yes | `before`, `after`, `around`, `limit` (1..100) |
| POST | `/v1/conversations/:conversationId/messages` | Yes | Message body; see below |
| GET | `/v1/conversations/:conversationId/search?q=` | Yes | Message search; q 2..100 |
| POST | `/v1/conversations/:conversationId/typing` | Yes | `204` ephemeral typing event |
| POST | `/v1/conversations/:conversationId/read` | Yes | Mark read; `204` |
| POST | `/v1/conversations/direct` | Yes | `{userId}` create/open DM |
| POST | `/v1/messages/:messageId/reactions` | Yes | `{emoji}` toggle reaction |
| POST | `/v1/messages/:messageId/pin` | Yes | Pin message |
| POST | `/v1/messages/:messageId/unpin` | Yes | Unpin message |
| PATCH | `/v1/messages/:messageId` | Yes | `{body}` edit own message |
| DELETE | `/v1/messages/:messageId` | Yes | Delete own message; `204` |

Message send body:
```json
{
  "body": "string <=4000 (may be empty when attachment/sticker present)",
  "clientNonce": "8..80 [A-Za-z0-9_-]",
  "attachments": [{
    "id": "string <=80",
    "url": "signed RiftPilot attachment URL",
    "name": "string <=120",
    "contentType": "image/webp",
    "kind": "image|gif|sticker",
    "width": 1,
    "height": 1
  }],
  "replyToId": "uuid",
  "expiresInSeconds": 60,
  "stickerId": "string <=40"
}
```

Message attachments must be normalized WebP files with a valid `exp`/`sig`; external URLs and mismatched content types are rejected. Up to four attachments.

## Uploads

| Method | Path | Auth | Body |
|---|---|---:|---|
| POST | `/v1/uploads/message` | Yes | `{data: base64, contentType:'image/png'|'image/jpeg'|'image/webp'|'image/gif'}` |
| PUT | `/v1/communities/:communityId/channels/:channelId/icon` | Yes | `{data: base64, contentType}`; max 2 MB normalized 256px |
| PUT | `/v1/me/avatar` | Yes | Avatar upload; max 512px normalized |

Image rules: magic-byte sniffing, Sharp normalization, WebP output for message attachments, SVG rejection, animation page/pixel limits, per-user upload rate limits.

## Communities and channels

| Method | Path | Auth | Params/body |
|---|---|---:|---|
| GET | `/v1/communities` | Yes | Member communities and channels |
| POST | `/v1/communities` | Yes | `{name 3..40, tag 2..5 A-Z0-9, description <=160, visibility?:public|private}` |
| GET | `/v1/communities/:communityId` | Yes | Detail; private communities require membership |
| POST | `/v1/communities/:communityId/join` | Yes | Join public community |
| POST | `/v1/communities/:communityId/leave` | Yes | `204`; owner cannot leave |
| GET | `/v1/communities/:communityId/bans` | Yes | Admin/mod list |
| POST | `/v1/communities/:communityId/bans` | Yes | `{userId,reason <=500,expiresInHours?}` |
| DELETE | `/v1/communities/:communityId/bans/:userId` | Yes | `204` |
| GET | `/v1/communities/:communityId/audit` | Yes | Audit log |
| GET | `/v1/communities/:communityId/members` | Yes | Members with roles/presence |
| POST | `/v1/communities/:communityId/channels` | Yes | `{name,topic?,kind?:text|announcement|voice,position?,private?,badge?,badgeColor?}` |
| PATCH | `/v1/communities/:communityId/channels/:channelId` | Yes | Same channel fields, at least one |
| DELETE | `/v1/communities/:communityId/channels/:channelId` | Yes | `204` |
| DELETE | `/v1/communities/:communityId` | Yes | Owner-only delete; `204` |

### Channel members and invites

| Method | Path | Auth | Body |
|---|---|---:|---|
| GET | `/v1/communities/:communityId/channels/:channelId/members` | Yes | Channel member list |
| POST | `/v1/communities/:communityId/channels/:channelId/members` | Yes | `{userId}`; adds channel/conversation membership |
| DELETE | `/v1/communities/:communityId/channels/:channelId/members/:userId` | Yes | `204` |
| GET | `/v1/communities/:communityId/channels/:channelId/invites` | Yes | Invite list |
| POST | `/v1/communities/:communityId/channels/:channelId/invites` | Yes | `{email?,maxUses? 1..100,expiresInHours? 1..168}` |
| DELETE | `/v1/communities/:communityId/channels/:channelId/invites/:inviteId` | Yes | Revoke; `204` |
| POST | `/v1/invites/:token/accept` | Yes | Consume invite atomically; one-use/expiry rules |

Invite responses include `invite`, `token`, `url`, and `emailSent`. Tokens are hashed at rest; email delivery uses Resend when configured. Accepted invites are single-use under concurrency and channel membership is granted to existing community members.

### Webhooks

| Method | Path | Auth | Body |
|---|---|---:|---|
| GET | `/v1/communities/:communityId/channels/:channelId/webhooks` | Yes | List |
| POST | `/v1/communities/:communityId/channels/:channelId/webhooks` | Yes | `{name 1..80}`; returns token once |
| DELETE | `/v1/communities/:communityId/channels/:channelId/webhooks/:webhookId` | Yes | `204` |
| POST | `/v1/webhooks/:webhookId` | `x-webhook-token` | `{content 1..2000}` |

## Realtime

### SSE fallback
`GET /v1/events` requires bearer auth. Supports `Last-Event-ID` or `?lastEventId=`; replay gap larger than retention causes a refetch expectation. Event format:
```
id: <event-number>
event: <event.type>
data: {"id":...,"type":...,"payload":...,"createdAt":...}
```

### WebSocket gateway
`ws(s)://<host>/gateway`

Opcodes:
- `0 DISPATCH`
- `1 HEARTBEAT`
- `2 IDENTIFY` `{token}`
- `3 RESUME` `{token, session_id, seq}`
- `9 INVALID_SESSION`
- `10 HELLO` `{heartbeat_interval}`
- `11 HEARTBEAT_ACK`
- `12 TYPING`, `13 PRESENCE_UPDATE`, `14 VOICE_STATE_UPDATE` (accepted; typing/presence/voice payload handling is not yet fully centralized)

Flow: server HELLO → client IDENTIFY or RESUME → READY with user/session/seq → DISPATCH events. RESUME reads the per-user Redis Stream and rejects out-of-retention/mismatched sessions.

## Voice

Current transport is peer signaling, not an SFU.

| Method | Path | Auth | Body |
|---|---|---:|---|
| GET | `/v1/communities/:communityId/channels/:channelId/voice` | Yes | Participants |
| POST | `/v1/communities/:communityId/channels/:channelId/voice/join` | Yes | Join voice state |
| POST | `/v1/communities/:communityId/channels/:channelId/voice/leave` | Yes | Leave |
| POST | `/v1/communities/:communityId/channels/:channelId/voice/heartbeat` | Yes | Heartbeat; `204` |
| POST | `/v1/voice/signal` | Yes | `{communityId,channelId,toUserId,signalType:'offer'|'answer'|'candidate',data}` |

Voice signaling is rate-limited (240/min/user). LiveKit/coturn and server-side voice state are not deployed.

## Riot, analysis, presets

| Method | Path | Auth | Params/body |
|---|---|---:|---|
| GET | `/v1/riot/accounts` | Yes | Accounts plus `riotEnabled` |
| GET | `/v1/riot/status` | Yes | Riot integration/ownership status |
| POST | `/v1/riot/accounts/link` | Yes | `{gameName 1..32, tagLine 2..8, region}` |
| POST | `/v1/riot/accounts/:accountId/activate` | Yes | Set active account |
| DELETE | `/v1/riot/accounts/:accountId` | Yes | Remove; `204` |
| POST | `/v1/riot/accounts/:accountId/sync` | Yes | Sync Riot data |
| GET | `/v1/riot/accounts/:accountId/matches?limit=&offset=` | Yes | Match list |
| GET | `/v1/riot/accounts/:accountId/champion-performance` | Yes | Aggregates |
| GET | `/v1/riot/accounts/:accountId/champions/:championId/insights` | Yes | Champion insights |
| GET | `/v1/riot/matches/:matchId` | Yes | Match detail |
| GET | `/v1/analysis/report?accountId=&style=concise|detailed` | Yes | Analysis report |
| POST | `/v1/analysis/ask` | Yes | `{accountId,question 1..500}` |
| GET | `/v1/presets` | Yes | User presets |
| POST | `/v1/presets` | Yes | Preset schema: championId, role, name, trees/selections/shards/spells |
| DELETE | `/v1/presets/:presetId` | Yes | `204` |

## Permission model status

Current enforced behavior:
- community membership and role checks in community routes
- private channel membership
- channel view/send/pin through the bitfield `PermissionService`
- message author/admin checks

Added but not yet universally enforced:
- `roles`, `member_roles`, `channel_overwrites`
- bitfields and resolver
- gateway event filtering by full bitfield/overwrite resolution
- role-management UI


## Registration activation

`POST /v1/auth/registration/verify` with `{ pendingId, code }` creates the account and session after a valid 6-digit code.

`POST /v1/auth/registration/resend` with `{ pendingId }` issues a replacement code; the previous code is invalidated.
