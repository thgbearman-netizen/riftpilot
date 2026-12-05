# Security

## Scope

RiftPilot handles account identity, social messages, Riot identifiers, and cached game data. It does not handle Riot passwords, payment data, or gameplay automation.

## Electron hardening

- `contextIsolation: true`
- `nodeIntegration: false`
- `sandbox: true`
- `webviewTag: false`
- `webSecurity: true`
- `allowRunningInsecureContent: false`
- Window creation denied; external navigation blocked.
- A strict CSP limits scripts, styles, images, fonts, frames, and connect targets.
- `will-navigate` only permits the development renderer URL and local `file:` content.
- Permission requests and permission checks are denied by default.

## Preload and IPC

The preload exposes a typed, narrow API. Every handler:

- checks the sender window and main frame;
- validates its payload with Zod;
- returns a user-safe error without stack traces;
- performs privileged work in the main process only.

There is no generic filesystem, shell, process, or module-loading bridge.

## Sessions and secret storage

- Google ID tokens are verified server-side against Google's keys and the configured audience.
- Desktop authorization uses a one-time code bound to a PKCE transaction.
- Access tokens are short-lived.
- Refresh tokens rotate; reuse revokes the session family.
- Refresh tokens are stored hashed on the server.
- The desktop stores only the refresh token, encrypted by Electron `safeStorage` (OS keychain).
- Tokens are never written to logs or diagnostics.
- `riftpilot` logs redact authorization, cookies, passwords, and Riot keys.

## API controls

- Zod request schemas and explicit response shapes.
- Auth guard on all private routes.
- Object ownership checks on Riot accounts, matches, conversations, and communities.
- Rate limits for friend requests, Riot link/sync, messages, and uploads.
- Helmet security headers; CORS restricted to configured origins.
- Request body limit and timeouts.
- Pino redaction for authorization, cookies, ID tokens, refresh tokens, and passwords.
- SQL access is parameterized through `pg` or Drizzle.
- SSE events are written per audience user; clients cannot subscribe to another user's stream.

## Riot integration boundaries

- The desktop does not request a Riot API key or a Riot identity link. Identity is the RiftPilot/Google profile.
- Optional backend Riot endpoints use official APIs only: Account-V1, Summoner-V4, League-V4, Match-V5, Champion-Mastery-V4, Data Dragon.
- Any server-side Riot key is operator-managed and never sent to the desktop.
- The League Client local API is disabled. No lockfile reads, credential extraction, DLL injection, memory access, certificate bypass, or gameplay automation.
- Local process detection is informational and never claims an authenticated session. Automatic picks, bans, rune application, and other gameplay actions are not implemented.

## Uploads

Avatar and message-attachment uploads validate magic bytes (PNG, JPEG, WebP, GIF), enforce a 5 MB limit, generate server-side filenames, and are served read-only from the uploads origin. The renderer CSP permits images from the local API but never permits scripts or frames from that origin. Do not serve user HTML from the uploads origin.

Message attachment URLs are checked against the configured public uploads prefix before they are attached to a message.

## Logging and diagnostics

The Diagnostics page and copy action include backend reachability, SSE state, process presence, adapter health, and event messages. They never include access tokens, refresh tokens, cookies, Riot API keys, lockfile credentials, or raw Riot responses. API URLs are sanitized where they could contain credentials.

## Known security gaps / release gates

- Google OAuth is configured locally; production still requires the deployed callback URI.
- Channel webhooks are not implemented. Do not add them without hashed per-webhook tokens, scoped send permissions, rate limits, and audit logs.
- macOS notarization and Windows code signing require external certificates.
- Riot Sign-On is not implemented; ownership verification is explicitly unavailable.
- Voice chat is not implemented; adding it requires microphone permissions, DTLS-SRTP, and a privacy review.
- Dependency and container images should be pinned and scanned before a public release.
